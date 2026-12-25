import { K8s } from '@kinvolk/headlamp-plugin/lib';
import type { KubeObject } from '@kinvolk/headlamp-plugin/lib/K8s/KubeObject';
import { useMemo } from 'react';
import { appOf, AppRef, parentsOf } from './apps';
import { MetricsData, PodData } from './kube';
import { metricsProblem, readProblem } from './problems';
import { METRICS_REFRESH_MS, PodMetrics } from './resources';
import { Amount, usageByPod } from './usage';

const { Job, Pod, ReplicaSet } = K8s.ResourceClasses;

export interface PodsWithApps {
  /** Null while loading. */
  pods: KubeObject[] | null;
  /** The same pods' objects, for the pure readers. */
  podData: PodData[];
  appOf: (pod: PodData) => AppRef;
  problem: string | null;
}

/**
 * Pods (in one namespace, or all) with the app each belongs to. ReplicaSets and Jobs are read to find
 * their controllers; if they cannot be read, a pod's app is its ReplicaSet or Job.
 */
export function usePodsWithApps(namespace?: string): PodsWithApps {
  const [pods, podError] = Pod.useList({ namespace });
  const [replicaSets, replicaSetError] = ReplicaSet.useList({ namespace });
  const [jobs, jobError] = Job.useList({ namespace });
  const parents = useMemo(
    () =>
      parentsOf([
        ...(replicaSets ?? []).map(item => ({
          kind: 'ReplicaSet',
          metadata: item.jsonData.metadata,
        })),
        ...(jobs ?? []).map(item => ({ kind: 'Job', metadata: item.jsonData.metadata })),
      ]),
    [replicaSets, jobs]
  );
  const appOfPod = useMemo(() => (pod: PodData) => appOf(pod, parents), [parents]);
  const podData = useMemo(() => (pods ?? []).map(pod => pod.jsonData as PodData), [pods]);
  const ownersRead = (replicaSets || replicaSetError) && (jobs || jobError);
  return {
    pods: ownersRead ? pods : null,
    podData,
    appOf: appOfPod,
    problem: readProblem(podError, 'pods'),
  };
}

export interface PodUsage {
  usage: Map<string, Amount>;
  problem: string | null;
}

/** metrics-server's reading of each pod, read again every few seconds. */
export function usePodUsage(namespace?: string): PodUsage {
  const [items, error] = PodMetrics.useList({ namespace, refetchInterval: METRICS_REFRESH_MS });
  const usage = useMemo(
    () => usageByPod((items ?? []).map(item => item.jsonData as MetricsData)),
    [items]
  );
  return { usage, problem: metricsProblem(error) };
}
