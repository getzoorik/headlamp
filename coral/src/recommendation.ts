import { AppRef } from './apps';
import { Container, Quantity } from './kube';
import { quantityText } from './quantity';

/* The Recommendation objects (recommendations.coral.zoorik.com) the agent keeps, and their words. */

export interface ContainerRecommendation {
  containerName: string;
  requests?: { cpu?: Quantity; memory?: Quantity };
}

export interface RecommendationSpec {
  targetRef?: { apiVersion?: string; kind?: string; name?: string };
  policyName?: string;
  applyPolicy?: { readonly?: boolean; reason?: string; frozen?: boolean };
  excludedContainers?: string[];
  recommendation?: ContainerRecommendation[];
}

export interface RecommendationStatus {
  totalPods?: number;
  matchingPods?: number;
  rollout?: { phase?: string; blockedReason?: string; blockedUntil?: string };
  hpa?: { state?: string; name?: string };
  nativeVpa?: { state?: string; name?: string };
}

export interface RecommendationData {
  metadata: { name: string; namespace?: string };
  spec?: RecommendationSpec;
  status?: RecommendationStatus;
}

/** Why a recommendation is only shown, not applied (applyPolicy.reason). */
const READONLY_REASONS: Record<string, string> = {
  AUTOMATION_OFF: 'Automatic optimization is off',
  READONLY_POLICY: 'Its policy only recommends',
  PLATFORM_MANAGED: 'Managed by the cluster platform',
  ENGINE_SWITCHED_OFF: 'Workload optimization is off for this cluster',
  WAITING_FOR_CONFIDENCE: 'Waiting for enough usage history',
  UNSUPPORTED: 'Zoorik does not support this workload',
  RIVAL_VPA_MANAGED: 'Its VPA is managed by GitOps, Helm or a controller',
  RIVAL_VPA_REVERTED: 'Its VPA was switched back on',
};

/** Where the rollout of a new size stands (status.rollout.phase). */
const ROLLOUT_PHASES: Record<string, string> = {
  IDLE: 'Nothing to change',
  IN_PLACE: 'Resizing pods in place',
  EVICTING: 'Restarting pods one by one',
  SURGING: 'Adding a temporary pod',
  ZERO_DOWNTIME: 'Starting a new pod before the old one stops',
  PENDING_RESTART: 'At the next restart',
  WAITING: 'Waiting',
  BLOCKED: 'Blocked',
  UNSUPPORTED: 'Not supported',
  READONLY: 'Recommendation only',
};

/** Why a rollout waits, is blocked or restarts pods (status.rollout.blockedReason): every code the agent writes. */
const ROLLOUT_REASONS: Record<string, string> = {
  ROLLOUT_IN_PROGRESS: 'Your own rollout is running',
  WEBHOOK_NOT_EFFECTIVE: 'The Zoorik sizing webhook is not working, so restarts are paused',
  DISRUPTION_BUDGET: 'Its disruption budget allows no restart now',
  MULTIPLE_DISRUPTION_BUDGETS: 'More than one disruption budget selects its pods',
  CIRCUIT_BREAKER_OPEN: 'Paused after repeated failures',
  UNSCHEDULABLE: 'Pods at the new size could not be scheduled',
  QUOTA_EXCEEDED: 'The namespace quota has no room for the new size',
  NAMESPACE_REQUIRES_LIMITS: "The namespace's limit rules refuse the new size",
  ADMISSION_REJECTED: 'The cluster refused pods at the new size',
  ADMISSION_DENIED: "A cluster policy denied Zoorik's change",
  ADMISSION_PASSTHROUGH: "Another admission layer changed Zoorik's values",
  EVICTION_NOT_GRANTED: 'The agent has no permission to evict pods',
  ZERO_DOWNTIME_NOT_GRANTED:
    'The agent has no permission to scale the workload for a zero-downtime swap',
  NO_OUTAGE_FREE_PATH: 'It cannot change without an outage, so it waits for its next restart',
  SINGLE_REPLICA_STATEFUL: 'A single-copy StatefulSet changes only at its next restart',
  DO_NOT_DISRUPT: 'Its pods are marked do-not-disrupt',
  JOB_RUN_IN_PROGRESS: 'A Job run is in progress; the next run gets the new size',
  DEFERRED_KIND: 'Job and CronJob pods change on their next run',
  DEFERRED_TIMING: 'Its policy or annotation applies changes at restart',
  DEFERRED_NODE_CRITICAL: 'Pods critical to their node are never restarted by Zoorik',
  DEFERRED_BY_ANTI_AFFINITY: 'Its policy waits for restarts on pods with anti-affinity',
  IN_PLACE_UNSUPPORTED: 'The cluster cannot resize pods in place',
  IN_PLACE_UNRESPONSIVE: 'A node did not answer an in-place resize',
  IN_PLACE_INFEASIBLE: 'A node has no room to resize in place',
  IN_PLACE_STUCK: 'An earlier in-place resize is stuck',
  IN_PLACE_REFUSED: 'The cluster refused an in-place resize',
  VIRTUAL_NODE: 'It runs on a virtual node',
  SWAP_NODE: 'Its node uses swap',
  STATIC_CPU_PINNED: 'It has pinned CPUs or memory',
  QOS_CHANGE: 'The new size changes its QoS class',
  ZERO_DOWNTIME_UNSAFE_RECREATE: 'Its update strategy is Recreate',
  ZERO_DOWNTIME_UNSAFE_RWO_VOLUME: 'It mounts a single-writer volume',
  ZERO_DOWNTIME_UNSAFE_HOST_PORT: 'It uses a host port',
  ZERO_DOWNTIME_UNSAFE_HPA: 'An autoscaler sets its copies',
  ZERO_DOWNTIME_UNSAFE_REPLICAS_OWNED: 'GitOps, Helm or a controller sets its copies',
  ZERO_DOWNTIME_OFF: 'Zero-downtime swaps are off in its policy',
  ZERO_DOWNTIME_TIMEOUT: 'A zero-downtime swap timed out',
  SURGE_TIMEOUT: 'The temporary pod did not become ready in time',
  REPLICAS_REVERTED: 'Its copy count was changed back during a zero-downtime swap',
  REPLACEMENT_NOT_READY: 'Waiting for the replacement pod to become ready',
  UNAVAILABLE_BUDGET_SPENT: 'As many pods are unavailable as its rollout allows',
  THROTTLED: 'The cluster asked Zoorik to slow down evictions',
  BARE_POD: 'A pod without a controller',
  IGNORED_BY_LABEL: 'It carries coral.zoorik.com/ignore',
  WORKLOAD_TYPE: 'Zoorik does not size this kind of workload',
  POD_LEVEL_RESOURCES: 'The pod sets its own total resources',
  REPLACEMENT_NOT_MUTATED: 'A new pod started without the new size',
  IN_PLACE_RESTARTS: 'Its containers restart when resized',
  NATIVE_VPA_ACTIVE: 'Its own VPA sizes the pods',
  WORKLOAD_ABSENT: 'The workload no longer exists',
  READONLY: 'Zoorik only recommends for it',
  FROZEN: 'Held after repeated out-of-memory kills',
  ENGINE_OFF: 'Workload optimization is off for this cluster',
  CRASH_LOOP_BACK_OFF: 'A pod is crash-looping',
  OOM_KILLED: 'A pod was killed for running out of memory',
};

/** The agent's horizontal-scaling state (status.hpa.state); NONE shows nothing. */
const HPA_STATES: Record<string, string> = {
  COORDINATED: 'Your HPA, left as is',
  CONVERTED: 'Your HPA, with its targets set as absolute values',
  MANAGED_CREATED: 'An HPA Zoorik created',
  MANAGED_TAKEN_OVER: 'Your HPA, managed by Zoorik',
  RELEASING: 'Handing the HPA back',
};

/** The agent's view of a VPA on the workload (status.nativeVpa.state); NONE shows nothing. */
const VPA_STATES: Record<string, string> = {
  OFF: 'Your VPA is off',
  ACTIVE: 'Your VPA is active and sizes the pods',
  TAKING_OVER: 'Taking over your VPA',
  TAKEN_OVER: 'Your VPA, set to Off by Zoorik',
  HELD: 'Your VPA, left alone: GitOps, Helm or a controller manages it',
  REVERTED: 'Your VPA was switched back on',
};

const ACRONYMS = new Set(['cpu', 'hpa', 'oom', 'vpa', 'qos']);

/** The words for a code this plugin has no text for: sentence case, acronyms kept. */
export function sentence(code: string): string {
  const words = code
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map(word => (ACRONYMS.has(word) ? word.toUpperCase() : word))
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function lookup(table: Record<string, string>, code?: string): string | undefined {
  if (!code) {
    return undefined;
  }
  return table[code] ?? sentence(code);
}

export function modeText(spec?: RecommendationSpec): string {
  const policy = spec?.applyPolicy;
  if (!policy) {
    return 'Not available';
  }
  if (policy.readonly) {
    return `Recommendation only: ${lookup(READONLY_REASONS, policy.reason) ?? 'no reason given'}`;
  }
  return policy.frozen ? 'Automatic, held after repeated out-of-memory kills' : 'Automatic';
}

export function rolloutText(status?: RecommendationStatus): string {
  const phase = lookup(ROLLOUT_PHASES, status?.rollout?.phase);
  const reason = lookup(ROLLOUT_REASONS, status?.rollout?.blockedReason);
  if (!phase && !reason) {
    return 'Not reported yet';
  }
  return [phase, reason].filter(Boolean).join(': ');
}

export function podsText(status?: RecommendationStatus): string {
  if (status?.totalPods === undefined || status?.matchingPods === undefined) {
    return 'Not reported yet';
  }
  return `${status.matchingPods} of ${status.totalPods}`;
}

function withName(text: string | undefined, name?: string): string | undefined {
  return text && name ? `${text} (${name})` : text;
}

/** The agent's HPA state, or undefined when no HPA is involved. */
export function hpaText(status?: RecommendationStatus): string | undefined {
  const state = status?.hpa?.state;
  return state === 'NONE' ? undefined : withName(lookup(HPA_STATES, state), status?.hpa?.name);
}

/** The agent's view of a VPA on the workload, or undefined when there is none. */
export function vpaText(status?: RecommendationStatus): string | undefined {
  const state = status?.nativeVpa?.state;
  return state === 'NONE'
    ? undefined
    : withName(lookup(VPA_STATES, state), status?.nativeVpa?.name);
}

/** The app a recommendation sizes, or undefined when its target is incomplete. */
export function targetOf(item: RecommendationData): AppRef | undefined {
  const kind = item.spec?.targetRef?.kind;
  const name = item.spec?.targetRef?.name;
  const namespace = item.metadata.namespace;
  return kind && name && namespace ? { namespace, kind, name } : undefined;
}

export interface WorkloadData {
  kind: string;
  metadata: { name: string; namespace?: string };
  spec?: {
    template?: { spec?: { containers?: Container[] } };
    jobTemplate?: { spec?: { template?: { spec?: { containers?: Container[] } } } };
  };
}

export interface ContainerRow {
  name: string;
  cpuNow: string;
  cpuRecommended: string;
  memoryNow: string;
  memoryRecommended: string;
}

/** Each container's request in the workload's pod template next to the one Zoorik recommends. */
export function containerRows(workload: WorkloadData, item: RecommendationData): ContainerRow[] {
  const recommended = new Map(
    (item.spec?.recommendation ?? []).map(entry => [entry.containerName, entry.requests])
  );
  const excluded = new Set(item.spec?.excludedContainers ?? []);
  const containers =
    workload.spec?.template?.spec?.containers ??
    workload.spec?.jobTemplate?.spec?.template?.spec?.containers ??
    [];
  const suggested = (name: string, value: Quantity | undefined, resource: 'cpu' | 'memory') =>
    excluded.has(name) ? 'Excluded' : quantityText(value, resource) ?? 'Not available';
  return containers.map(container => ({
    name: container.name,
    cpuNow: quantityText(container.resources?.requests?.cpu, 'cpu') ?? 'Not set',
    cpuRecommended: suggested(container.name, recommended.get(container.name)?.cpu, 'cpu'),
    memoryNow: quantityText(container.resources?.requests?.memory, 'memory') ?? 'Not set',
    memoryRecommended: suggested(container.name, recommended.get(container.name)?.memory, 'memory'),
  }));
}

export function targetText(spec?: RecommendationSpec): string {
  const kind = spec?.targetRef?.kind;
  const name = spec?.targetRef?.name;
  if (!kind || !name) {
    return 'Not available';
  }
  return `${kind}/${name}`;
}
