import { Container, MetricsData, NodeData, PodData, PodSpec, Resources } from './kube';
import { cpuText, memoryText, parseQuantity } from './quantity';

/* Every usage sum the plugin shows: pod requests, app usage, node fullness, restarts and kills. */

export interface Amount {
  cpu: number;
  memory: number;
}

export type Resource = keyof Amount;

const ZERO: Amount = { cpu: 0, memory: 0 };

function amountOf(resources?: Resources): Amount {
  return {
    cpu: parseQuantity(resources?.cpu) ?? 0,
    memory: parseQuantity(resources?.memory) ?? 0,
  };
}

function plus(a: Amount, b: Amount): Amount {
  return { cpu: a.cpu + b.cpu, memory: a.memory + b.memory };
}

function larger(a: Amount, b: Amount): Amount {
  return { cpu: Math.max(a.cpu, b.cpu), memory: Math.max(a.memory, b.memory) };
}

function requestOf(container: Container): Amount {
  return amountOf(container.resources?.requests);
}

/**
 * What a pod asks of its node, counted as the scheduler counts it: its containers plus native
 * sidecars, or its largest init step if that is larger; a pod-level request replaces that sum for the
 * resource it names; then the runtime's overhead.
 */
export function podRequests(spec?: PodSpec): Amount {
  const containers = containerRequests(spec);
  const pod = spec?.resources?.requests;
  const chosen = {
    cpu: parseQuantity(pod?.cpu) ?? containers.cpu,
    memory: parseQuantity(pod?.memory) ?? containers.memory,
  };
  return plus(chosen, amountOf(spec?.overhead));
}

function containerRequests(spec?: PodSpec): Amount {
  let sidecars = ZERO;
  let initPeak = ZERO;
  for (const init of spec?.initContainers ?? []) {
    if (init.restartPolicy === 'Always') {
      sidecars = plus(sidecars, requestOf(init));
      initPeak = larger(initPeak, sidecars);
    } else {
      initPeak = larger(initPeak, plus(sidecars, requestOf(init)));
    }
  }
  const running = (spec?.containers ?? []).reduce((sum, c) => plus(sum, requestOf(c)), sidecars);
  return larger(running, initPeak);
}

/** A pod that still holds its place on a node: neither Succeeded nor Failed. */
export function isLive(pod: PodData): boolean {
  const phase = pod.status?.phase;
  return phase !== 'Succeeded' && phase !== 'Failed';
}

function statusesOf(pod: PodData) {
  return [...(pod.status?.initContainerStatuses ?? []), ...(pod.status?.containerStatuses ?? [])];
}

/** Container restarts the pod's status counts. */
export function restartsOf(pod: PodData): number {
  return statusesOf(pod).reduce((sum, status) => sum + (status.restartCount ?? 0), 0);
}

/** Containers whose current or last run ended in an out-of-memory kill: all pod status keeps. */
export function oomKilledOf(pod: PodData): number {
  return statusesOf(pod).filter(
    status =>
      status.state?.terminated?.reason === 'OOMKilled' ||
      status.lastState?.terminated?.reason === 'OOMKilled'
  ).length;
}

/** What metrics-server measured for one pod: the sum of its containers. */
export function podUsage(metrics: MetricsData): Amount {
  return (metrics.containers ?? []).reduce((sum, c) => plus(sum, amountOf(c.usage)), ZERO);
}

function podKey(namespace: string | undefined, name: string): string {
  return `${namespace ?? ''}/${name}`;
}

/** Pod metrics by namespace/name, for looking a pod up. */
export function usageByPod(items: MetricsData[]): Map<string, Amount> {
  return new Map(
    items.map(item => [podKey(item.metadata.namespace, item.metadata.name), podUsage(item)])
  );
}

export interface AppUsage {
  /** Live pods. */
  pods: number;
  /** Live pods metrics-server has a reading for. */
  measured: number;
  requested: Amount;
  /** What the measured pods request: the base "used" is read against. */
  measuredRequested: Amount;
  used: Amount;
  restarts: number;
  oomKilled: number;
}

/** One app's live pods summed: requests, measured use, restarts and out-of-memory kills. */
export function appUsage(pods: PodData[], usage: Map<string, Amount>): AppUsage {
  const total: AppUsage = {
    pods: 0,
    measured: 0,
    requested: ZERO,
    measuredRequested: ZERO,
    used: ZERO,
    restarts: 0,
    oomKilled: 0,
  };
  for (const pod of pods.filter(isLive)) {
    const requested = podRequests(pod.spec);
    const used = usage.get(podKey(pod.metadata.namespace, pod.metadata.name));
    total.pods += 1;
    total.requested = plus(total.requested, requested);
    total.restarts += restartsOf(pod);
    total.oomKilled += oomKilledOf(pod);
    if (used) {
      total.measured += 1;
      total.used = plus(total.used, used);
      total.measuredRequested = plus(total.measuredRequested, requested);
    }
  }
  return total;
}

export interface NodeFullness {
  allocatable: Amount;
  /** Undefined when the cluster's pods could not be read. */
  requested?: Amount;
  /** Undefined when metrics-server has no reading for the node. */
  used?: Amount;
}

/**
 * How full a node is: its live pods' requests and its measured use, against what it can allocate.
 * Pods are undefined when they could not be read.
 */
export function nodeFullness(
  node: NodeData,
  pods: PodData[] | undefined,
  metrics?: MetricsData
): NodeFullness {
  const name = node.metadata.name;
  const requested = pods
    ?.filter(pod => pod.spec?.nodeName === name && isLive(pod))
    .reduce((sum, pod) => plus(sum, podRequests(pod.spec)), ZERO);
  return {
    allocatable: amountOf(node.status?.allocatable),
    requested,
    used: metrics?.usage ? amountOf(metrics.usage) : undefined,
  };
}

function amountText(value: number, resource: Resource): string {
  return resource === 'cpu' ? cpuText(value) : memoryText(value);
}

/** "250m of 1000m (25%)"; the share is left out when the whole is zero. */
export function shareText(part: number, whole: number, resource: Resource): string {
  const text = `${amountText(part, resource)} of ${amountText(whole, resource)}`;
  return whole > 0 ? `${text} (${Math.round((part / whole) * 100)}%)` : text;
}

/** An app's use of what its measured pods request, with how many of its pods metrics-server measured. */
export function usedText(app: AppUsage, resource: Resource): string {
  if (app.measured === 0) {
    const requested = app.requested[resource];
    return requested > 0
      ? `Not measured · ${amountText(requested, resource)} requested`
      : 'Not measured';
  }
  const used = app.used[resource];
  const base = app.measuredRequested[resource];
  const text =
    base > 0 ? shareText(used, base, resource) : `${amountText(used, resource)} · no request set`;
  return app.measured < app.pods ? `${text} · ${app.measured} of ${app.pods} pods measured` : text;
}

/** How many containers last stopped in an out-of-memory kill. */
export function outOfMemoryText(containers: number): string {
  if (containers === 0) {
    return 'None';
  }
  return containers === 1 ? '1 container' : `${containers} containers`;
}
