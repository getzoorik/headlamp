import { appKey, AppRef, groupByApp, parseAppKey } from './apps';
import { NetworkPolicyData, NodeData, PodData } from './kube';

/*
 * Zoorik's security marks, as the agent writes them. The agent's webhook writes them on pods when they
 * are created, the agent relabels running pods for blocking and traffic, and it writes its own network
 * policies. Nothing here reads the agent's ConfigMaps or Secrets.
 */

export const MARK = {
  patchedFrom: 'coral.zoorik.com/guard-patched-from',
  contained: 'coral.zoorik.com/contained',
  blockPrefix: 'coral.zoorik.com/block-',
  traffic: 'coral.zoorik.com/traffic',
  app: 'coral.zoorik.com/app',
  learned: 'coral.zoorik.com/learned',
  partOf: 'app.kubernetes.io/part-of',
} as const;

const PART_OF_AGENT = 'zoorik-agent';
/** The label selector of every network policy Zoorik writes. */
export const ZOORIK_POLICY_SELECTOR = `${MARK.partOf}=${PART_OF_AGENT}`;
const BLOCK_ON = 'on';
const CONTAINED_PREFIX = 'zoorik-contained-';
const TRAFFIC_PREFIX = 'zoorik-traffic-';
const GUARD_PATH = '/guard/';
const DIGEST = '@sha256:';

export const SENSOR = { namespace: 'zoorik-threat-sensor', name: 'zoorik-threat-sensor' } as const;

/** Each blocking label's rule, in the words Zoorik shows for it. */
const BLOCK_RULES: Record<string, string> = {
  miner: 'Crypto miner starts',
  setuid: 'Setuid or setgid bit set on a file',
  sysdir: 'Write to a system program folder',
  metadata: 'Call to the cloud metadata address',
};

export type ImageChange = 'patched' | 'pinned' | 'replaced';

export interface ReplacedImage {
  container: string;
  was: string;
  now?: string;
  change: ImageChange;
}

function repositoryOf(image: string): string {
  const name = image.split('@')[0];
  const slash = name.lastIndexOf('/');
  const colon = name.lastIndexOf(':');
  return colon > slash ? name.slice(0, colon) : name;
}

/**
 * A patched image moves to Zoorik's guard/ path in the registry; an image whose tag Zoorik pinned
 * keeps its repository and names a digest. Any other change, or a container the pod no longer runs,
 * is only known to be replaced.
 */
function changeOf(was: string, now?: string): ImageChange {
  if (now === undefined) {
    return 'replaced';
  }
  if (repositoryOf(now) === repositoryOf(was)) {
    return now.includes(DIGEST) ? 'pinned' : 'replaced';
  }
  return now.includes(GUARD_PATH) ? 'patched' : 'replaced';
}

/**
 * The images Zoorik replaced in a pod, from its patched-from annotation ("container=old image",
 * comma-joined).
 */
export function replacedImages(pod: PodData): ReplacedImage[] {
  const written = pod.metadata.annotations?.[MARK.patchedFrom] ?? '';
  const containers = [...(pod.spec?.initContainers ?? []), ...(pod.spec?.containers ?? [])];
  return written
    .split(',')
    .map(pair => pair.trim())
    .filter(pair => pair.indexOf('=') > 0)
    .map(pair => {
      const at = pair.indexOf('=');
      const container = pair.slice(0, at);
      const was = pair.slice(at + 1);
      const now = containers.find(c => c.name === container)?.image;
      return { container, was, now, change: changeOf(was, now) };
    });
}

export const CHANGE_WORDS: Record<ImageChange, string> = {
  patched: 'Patched',
  pinned: 'Tag pinned to its digest',
  replaced: 'Replaced',
};

/** The id Zoorik gave a pod it cut off during an attack, or undefined. */
export function containedId(pod: PodData): string | undefined {
  return pod.metadata.labels?.[MARK.contained] || undefined;
}

/** The blocking rules on for a pod, in Zoorik's words, sorted. */
export function blockingRules(pod: PodData): string[] {
  return Object.entries(pod.metadata.labels ?? {})
    .filter(([key, value]) => key.startsWith(MARK.blockPrefix) && value === BLOCK_ON)
    .map(([key]) => key.slice(MARK.blockPrefix.length))
    .map(label => BLOCK_RULES[label] ?? label)
    .sort();
}

/** The id of the Zoorik network policy a pod is under, or undefined. */
export function trafficId(pod: PodData): string | undefined {
  return pod.metadata.labels?.[MARK.traffic] || undefined;
}

export interface Route {
  direction: 'IN' | 'OUT';
  /** namespace/Kind/name, "machines" for the cluster's nodes, or undefined for anywhere. */
  peer?: string;
  port: number;
}

/** The traffic Zoorik learned for an app, from its policy's learned annotation; [] if unreadable. */
export function learnedRoutes(written?: string): Route[] {
  try {
    const routes = (JSON.parse(written ?? '') as { routes?: unknown }).routes;
    return Array.isArray(routes)
      ? routes.filter(
          (route): route is Route =>
            (route?.direction === 'IN' || route?.direction === 'OUT') &&
            typeof route.port === 'number'
        )
      : [];
  } catch {
    return [];
  }
}

function peerText(peer?: string): string {
  if (peer === undefined || peer === null || peer === '') {
    return 'anywhere';
  }
  return peer === 'machines' ? "the cluster's nodes" : peer;
}

export function routeText(route: Route): string {
  return route.direction === 'IN'
    ? `In on port ${route.port} from ${peerText(route.peer)}`
    : `Out to port ${route.port} on ${peerText(route.peer)}`;
}

export interface TrafficPolicy {
  name: string;
  namespace: string;
  id: string;
  app?: AppRef;
  routes: Route[];
}

function zoorikOwned(policy: NetworkPolicyData): boolean {
  return policy.metadata.labels?.[MARK.partOf] === PART_OF_AGENT;
}

/** A network policy Zoorik wrote from an app's real traffic, or undefined for any other policy. */
export function trafficPolicy(policy: NetworkPolicyData): TrafficPolicy | undefined {
  const id = policy.spec?.podSelector?.matchLabels?.[MARK.traffic];
  if (!zoorikOwned(policy) || !policy.metadata.name.startsWith(TRAFFIC_PREFIX) || !id) {
    return undefined;
  }
  return {
    name: policy.metadata.name,
    namespace: policy.metadata.namespace ?? '',
    id,
    app: parseAppKey(policy.metadata.annotations?.[MARK.app]),
    routes: learnedRoutes(policy.metadata.annotations?.[MARK.learned]),
  };
}

/** "3 in, 2 out", or that nothing was learned. */
export function routesSummary(routes: Route[]): string {
  if (routes.length === 0) {
    return 'None learned';
  }
  const inbound = routes.filter(route => route.direction === 'IN').length;
  return `${inbound} in, ${routes.length - inbound} out`;
}

/** Whether Zoorik also cut a contained pod off with a network policy, not only from its Services. */
export function cutOffByPolicy(namespace: string, id: string, policies: NetworkPolicyData[]) {
  return policies.some(
    policy =>
      zoorikOwned(policy) &&
      policy.metadata.namespace === namespace &&
      policy.metadata.name === `${CONTAINED_PREFIX}${id}`
  );
}

export interface PatchedRow {
  app: AppRef;
  container: string;
  was: string;
  now?: string;
  change: ImageChange;
  pods: number;
}

/** Each image Zoorik replaced, per app and container, with how many live pods run the new one. */
export function patchedRows(pods: PodData[], appOf: (pod: PodData) => AppRef): PatchedRow[] {
  const rows = new Map<string, PatchedRow>();
  for (const pod of pods) {
    for (const image of replacedImages(pod)) {
      const app = appOf(pod);
      const key = [appKey(app), image.container, image.was, image.now].join('|');
      const row = rows.get(key) ?? { app, ...image, pods: 0 };
      rows.set(key, { ...row, pods: row.pods + 1 });
    }
  }
  return [...rows.values()];
}

export interface BlockingRow {
  app: AppRef;
  rules: string[];
  pods: number;
}

/** The apps whose pods carry blocking rules, with every rule any of their pods carries. */
export function blockingRows(pods: PodData[], appOf: (pod: PodData) => AppRef): BlockingRow[] {
  const blocked = pods.filter(pod => blockingRules(pod).length > 0);
  return [...groupByApp(blocked, appOf).values()].map(group => ({
    app: appOf(group[0]),
    rules: [...new Set(group.flatMap(blockingRules))].sort(),
    pods: group.length,
  }));
}

/** How many pods a Zoorik traffic policy applies to: those carrying its id in their traffic label. */
export function coveredPods(policy: TrafficPolicy, pods: PodData[]): number {
  return pods.filter(
    pod => pod.metadata.namespace === policy.namespace && trafficId(pod) === policy.id
  ).length;
}

function isReady(pod: PodData): boolean {
  return (pod.status?.conditions ?? []).some(c => c.type === 'Ready' && c.status === 'True');
}

/** A node the threat sensor must watch, by the agent's rule: Linux, not Fargate, not virtual-kubelet. */
export function needsSensor(node: NodeData): boolean {
  const labels = node.metadata.labels ?? {};
  return (
    node.status?.nodeInfo?.operatingSystem === 'linux' &&
    labels['eks.amazonaws.com/compute-type'] !== 'fargate' &&
    labels['type'] !== 'virtual-kubelet'
  );
}

function olderThan(kernel: string | undefined, major: number, minor: number): boolean {
  const version = /^(\d+)\.(\d+)/.exec(kernel ?? '');
  if (!version) {
    return false;
  }
  const [found, foundMinor] = [Number(version[1]), Number(version[2])];
  return found < major || (found === major && foundMinor < minor);
}

/** Why the sensor cannot watch a node, as far as the node itself tells. */
export function unwatchedReason(node: NodeData): string {
  const info = node.status?.nodeInfo;
  if (olderThan(info?.kernelVersion, 4, 19)) {
    return 'Kernel older than 4.19';
  }
  if (info?.architecture === 'arm64' && olderThan(info?.kernelVersion, 5, 10)) {
    return 'ARM kernel older than 5.10';
  }
  return 'No ready sensor pod';
}

export interface Coverage {
  needed: number;
  watched: number;
  unwatched: { node: string; reason: string }[];
}

/**
 * Whether the sensor runs on every node, by the agent's rule: each node that needs it is watched
 * when the newest sensor pod on it is Ready.
 */
export function sensorCoverage(nodes: NodeData[], sensorPods: PodData[]): Coverage {
  const newest = new Map<string, PodData>();
  for (const pod of sensorPods) {
    const node = pod.spec?.nodeName;
    const held = node ? newest.get(node) : undefined;
    if (
      node &&
      (!held || (held.metadata.creationTimestamp ?? '') < (pod.metadata.creationTimestamp ?? ''))
    ) {
      newest.set(node, pod);
    }
  }
  const needed = nodes.filter(needsSensor);
  const unwatched = needed
    .filter(node => {
      const pod = newest.get(node.metadata.name);
      return !pod || !isReady(pod);
    })
    .map(node => ({ node: node.metadata.name, reason: unwatchedReason(node) }))
    .sort((a, b) => a.node.localeCompare(b.node));
  return { needed: needed.length, watched: needed.length - unwatched.length, unwatched };
}
