import { Meta, OwnerReference } from './kube';

/*
 * Apps as Zoorik names them: the pod's top-level controller, written namespace/Kind/name. A pod
 * owned by a ReplicaSet or a Job belongs to that object's own controller (a Deployment, an Argo
 * Rollout, a CronJob) when it has one, as the agent resolves it. A pod with no controller is its own app.
 */

export interface AppRef {
  namespace: string;
  kind: string;
  name: string;
}

export const WORKLOAD_KINDS = new Set([
  'Deployment',
  'StatefulSet',
  'DaemonSet',
  'Job',
  'CronJob',
  'Rollout',
]);

const PARENT_KINDS = new Set(['ReplicaSet', 'Job']);

export function appKey(app: AppRef): string {
  return `${app.namespace}/${app.kind}/${app.name}`;
}

/** namespace/Kind/name back into its parts; undefined unless all three are there. */
export function parseAppKey(key?: string | null): AppRef | undefined {
  const parts = (key ?? '').split('/');
  if (parts.length !== 3 || parts.some(part => part === '')) {
    return undefined;
  }
  const [namespace, kind, name] = parts;
  return { namespace, kind, name };
}

export function controllerOf(owners?: OwnerReference[]): OwnerReference | undefined {
  return owners?.find(owner => owner.controller === true);
}

/**
 * The app Zoorik counts a workload in: a ReplicaSet's or Job's own controller (a Deployment, an Argo
 * Rollout, a CronJob) when it has one, else the workload itself.
 */
export function appOfWorkload(workload: { kind: string; metadata: Meta }): AppRef {
  const namespace = workload.metadata.namespace ?? '';
  const controller = PARENT_KINDS.has(workload.kind)
    ? controllerOf(workload.metadata.ownerReferences)
    : undefined;
  return controller
    ? { namespace, kind: controller.kind, name: controller.name }
    : { namespace, kind: workload.kind, name: workload.metadata.name };
}

/** The ReplicaSets' and Jobs' apps, by their own namespace/Kind/name. */
export type Parents = Map<string, AppRef>;

export function parentsOf(objects: { kind: string; metadata: Meta }[]): Parents {
  return new Map(
    objects.map(object => [
      appKey({
        namespace: object.metadata.namespace ?? '',
        kind: object.kind,
        name: object.metadata.name,
      }),
      appOfWorkload(object),
    ])
  );
}

export function appOf(pod: { metadata: Meta }, parents: Parents): AppRef {
  const namespace = pod.metadata.namespace ?? '';
  const controller = controllerOf(pod.metadata.ownerReferences);
  if (!controller) {
    return { namespace, kind: 'Pod', name: pod.metadata.name };
  }
  const owner = { namespace, kind: controller.kind, name: controller.name };
  return parents.get(appKey(owner)) ?? owner;
}

export function sameApp(a: AppRef, b: AppRef): boolean {
  return appKey(a) === appKey(b);
}

/**
 * A workload's own pods: those it controls, and those whose app it is (a Deployment's, through its
 * ReplicaSets). A Job a CronJob runs owns its pods, though Zoorik counts them in the CronJob.
 */
export function podsOf<T extends { metadata: Meta }>(
  pods: T[],
  workload: AppRef,
  app: (pod: T) => AppRef
): T[] {
  return pods.filter(pod => {
    const controller = controllerOf(pod.metadata.ownerReferences);
    const controlled =
      (pod.metadata.namespace ?? '') === workload.namespace &&
      controller?.kind === workload.kind &&
      controller.name === workload.name;
    return controlled || sameApp(app(pod), workload);
  });
}

/** Items grouped by their app, in the order each app is first met. */
export function groupByApp<T>(items: T[], app: (item: T) => AppRef): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = appKey(app(item));
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}
