/* The parts of Kubernetes objects the plugin reads. Types only, so the pure modules stay free of Headlamp. */

export type Quantity = string | number;

export interface Resources {
  cpu?: Quantity;
  memory?: Quantity;
}

export interface OwnerReference {
  kind: string;
  name: string;
  controller?: boolean;
}

export interface Meta {
  name: string;
  namespace?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  ownerReferences?: OwnerReference[];
  creationTimestamp?: string;
  deletionTimestamp?: string;
}

export interface Container {
  name: string;
  image?: string;
  restartPolicy?: string;
  resources?: { requests?: Resources; limits?: Resources };
}

export interface PodSpec {
  nodeName?: string;
  containers?: Container[];
  initContainers?: Container[];
  overhead?: Resources;
  resources?: { requests?: Resources };
}

export interface ContainerStatus {
  name: string;
  restartCount?: number;
  state?: { terminated?: { reason?: string } };
  lastState?: { terminated?: { reason?: string } };
}

export interface PodData {
  metadata: Meta;
  spec?: PodSpec;
  status?: {
    phase?: string;
    conditions?: { type: string; status: string }[];
    containerStatuses?: ContainerStatus[];
    initContainerStatuses?: ContainerStatus[];
  };
}

export interface NodeData {
  metadata: Meta;
  status?: {
    allocatable?: Resources;
    nodeInfo?: { operatingSystem?: string; architecture?: string; kernelVersion?: string };
  };
}

export interface NetworkPolicyData {
  metadata: Meta;
  spec?: { podSelector?: { matchLabels?: Record<string, string> } };
}

/** An item of metrics.k8s.io: a pod's containers, or a node's own usage. */
export interface MetricsData {
  metadata: Meta;
  usage?: Resources;
  containers?: { name: string; usage?: Resources }[];
}
