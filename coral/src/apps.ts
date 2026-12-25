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

/** The ReplicaSets' and Jobs' own controllers, by namespace/Kind/name. */
export type Parents = Map<string, OwnerReference | undefined>;

export function parentsOf(objects: { kind: string; metadata: Meta }[]): Parents {
  return new Map(
    objects.map(object => [
      appKey({
        namespace: object.metadata.namespace ?? '',
        kind: object.kind,
        name: object.metadata.name,
      }),
      controllerOf(object.metadata.ownerReferences),
    ])
  );
}

export function appOf(pod: { metadata: Meta }, parents: Parents): AppRef {
  const namespace = pod.metadata.namespace ?? '';
  const controller = controllerOf(pod.metadata.ownerReferences);
  if (!controller) {
    return { namespace, kind: 'Pod', name: pod.metadata.name };
  }
  if (!PARENT_KINDS.has(controller.kind)) {
    return { namespace, kind: controller.kind, name: controller.name };
  }
  const grandparent = parents.get(
    appKey({ namespace, kind: controller.kind, name: controller.name })
  );
  return grandparent
    ? { namespace, kind: grandparent.kind, name: grandparent.name }
    : { namespace, kind: controller.kind, name: controller.name };
}

export function sameApp(a: AppRef, b: AppRef): boolean {
  return appKey(a) === appKey(b);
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
