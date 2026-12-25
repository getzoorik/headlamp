import { describe, expect, it } from 'vitest';
import {
  appKey,
  appOf,
  appOfWorkload,
  controllerOf,
  groupByApp,
  parentsOf,
  parseAppKey,
  podsOf,
  sameApp,
  WORKLOAD_KINDS,
} from './apps';

function owned(name: string, kind?: string, owner?: string) {
  return {
    metadata: {
      name,
      namespace: 'shop',
      ownerReferences: kind && owner ? [{ kind, name: owner, controller: true }] : undefined,
    },
  };
}

const parents = parentsOf([
  { kind: 'ReplicaSet', ...owned('web-7d9f', 'Deployment', 'web') },
  { kind: 'ReplicaSet', ...owned('canary-5b4c', 'Rollout', 'canary') },
  { kind: 'ReplicaSet', ...owned('bare-rs') },
  { kind: 'Job', ...owned('report-28911', 'CronJob', 'report') },
  { kind: 'Job', ...owned('report-28912', 'CronJob', 'report') },
  { kind: 'Job', ...owned('once') },
]);

describe('appKey and parseAppKey', () => {
  it('write and read namespace/Kind/name', () => {
    const app = { namespace: 'shop', kind: 'Deployment', name: 'web' };
    expect(appKey(app)).toBe('shop/Deployment/web');
    expect(parseAppKey('shop/Deployment/web')).toEqual(app);
  });

  it('read nothing from an incomplete key', () => {
    expect(parseAppKey('shop/web')).toBeUndefined();
    expect(parseAppKey('shop//web')).toBeUndefined();
    expect(parseAppKey('')).toBeUndefined();
    expect(parseAppKey(undefined)).toBeUndefined();
  });
});

describe('controllerOf', () => {
  it('picks the controller among the owners', () => {
    const owners = [
      { kind: 'ConfigMap', name: 'x' },
      { kind: 'ReplicaSet', name: 'web-7d9f', controller: true },
    ];
    expect(controllerOf(owners)?.name).toBe('web-7d9f');
    expect(controllerOf([{ kind: 'ConfigMap', name: 'x' }])).toBeUndefined();
    expect(controllerOf(undefined)).toBeUndefined();
  });
});

describe('appOf', () => {
  it('follows a ReplicaSet to its Deployment or Argo Rollout', () => {
    expect(appKey(appOf(owned('web-7d9f-abcde', 'ReplicaSet', 'web-7d9f'), parents))).toBe(
      'shop/Deployment/web'
    );
    expect(appKey(appOf(owned('canary-5b4c-x', 'ReplicaSet', 'canary-5b4c'), parents))).toBe(
      'shop/Rollout/canary'
    );
  });

  it('follows a Job to its CronJob', () => {
    expect(appKey(appOf(owned('report-28911-q', 'Job', 'report-28911'), parents))).toBe(
      'shop/CronJob/report'
    );
  });

  it('keeps a ReplicaSet or Job with no controller of its own, or one it cannot read', () => {
    expect(appKey(appOf(owned('bare-rs-x', 'ReplicaSet', 'bare-rs'), parents))).toBe(
      'shop/ReplicaSet/bare-rs'
    );
    expect(appKey(appOf(owned('once-x', 'Job', 'once'), parents))).toBe('shop/Job/once');
    expect(appKey(appOf(owned('ghost-x', 'ReplicaSet', 'ghost'), new Map()))).toBe(
      'shop/ReplicaSet/ghost'
    );
  });

  it('takes any other controller as the app, and a bare pod as its own app', () => {
    expect(appKey(appOf(owned('db-0', 'StatefulSet', 'db'), parents))).toBe('shop/StatefulSet/db');
    expect(appKey(appOf(owned('agent-x', 'DaemonSet', 'agent'), parents))).toBe(
      'shop/DaemonSet/agent'
    );
    expect(appKey(appOf(owned('debug'), parents))).toBe('shop/Pod/debug');
  });
});

describe('appOfWorkload', () => {
  it('counts a Job a CronJob runs in the CronJob, and any other workload in itself', () => {
    expect(appKey(appOfWorkload({ kind: 'Job', ...owned('report-1', 'CronJob', 'report') }))).toBe(
      'shop/CronJob/report'
    );
    expect(appKey(appOfWorkload({ kind: 'Job', ...owned('once') }))).toBe('shop/Job/once');
    expect(
      appKey(appOfWorkload({ kind: 'Deployment', ...owned('web', 'Operator', 'stack') }))
    ).toBe('shop/Deployment/web');
  });
});

describe('podsOf', () => {
  const app = (pod: ReturnType<typeof owned>) => appOf(pod, parents);
  const pods = [
    owned('report-28911-q', 'Job', 'report-28911'),
    owned('report-28912-r', 'Job', 'report-28912'),
    owned('web-7d9f-abcde', 'ReplicaSet', 'web-7d9f'),
    owned('db-0', 'StatefulSet', 'db'),
  ];
  const names = (found: ReturnType<typeof owned>[]) => found.map(pod => pod.metadata.name);

  it('gives a Job a CronJob runs only the pods it controls', () => {
    const job = { namespace: 'shop', kind: 'Job', name: 'report-28911' };
    expect(names(podsOf(pods, job, app))).toEqual(['report-28911-q']);
  });

  it('gives a CronJob or a Deployment the pods of its app', () => {
    const cronJob = { namespace: 'shop', kind: 'CronJob', name: 'report' };
    expect(names(podsOf(pods, cronJob, app))).toEqual(['report-28911-q', 'report-28912-r']);
    const web = { namespace: 'shop', kind: 'Deployment', name: 'web' };
    expect(names(podsOf(pods, web, app))).toEqual(['web-7d9f-abcde']);
    const db = { namespace: 'other', kind: 'StatefulSet', name: 'db' };
    expect(podsOf(pods, db, app)).toEqual([]);
  });
});

describe('sameApp and groupByApp', () => {
  it('group items by app in the order first met', () => {
    const items = [
      { app: { namespace: 'a', kind: 'Deployment', name: 'x' }, n: 1 },
      { app: { namespace: 'a', kind: 'Deployment', name: 'y' }, n: 2 },
      { app: { namespace: 'a', kind: 'Deployment', name: 'x' }, n: 3 },
    ];
    const groups = groupByApp(items, item => item.app);
    expect([...groups.keys()]).toEqual(['a/Deployment/x', 'a/Deployment/y']);
    expect(groups.get('a/Deployment/x')?.map(item => item.n)).toEqual([1, 3]);
    expect(sameApp(items[0].app, items[2].app)).toBe(true);
    expect(sameApp(items[0].app, items[1].app)).toBe(false);
  });
});

describe('WORKLOAD_KINDS', () => {
  it('names the kinds the agent sizes', () => {
    expect([...WORKLOAD_KINDS].sort()).toEqual(
      ['CronJob', 'DaemonSet', 'Deployment', 'Job', 'Rollout', 'StatefulSet'].sort()
    );
  });
});
