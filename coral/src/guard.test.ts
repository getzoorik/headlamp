import { describe, expect, it } from 'vitest';
import { AppRef } from './apps';
import {
  blockingRows,
  blockingRules,
  containedId,
  coveredPods,
  cutOffByPolicy,
  learnedRoutes,
  needsSensor,
  patchedRows,
  replacedImages,
  routesSummary,
  routeText,
  sensorCoverage,
  trafficId,
  trafficPolicy,
  unwatchedReason,
  ZOORIK_POLICY_SELECTOR,
} from './guard';
import { NetworkPolicyData, NodeData, PodData } from './kube';

const web: AppRef = { namespace: 'shop', kind: 'Deployment', name: 'web' };

function pod(name: string, metadata: Partial<PodData['metadata']> = {}, spec = {}): PodData {
  return { metadata: { name, namespace: 'shop', ...metadata }, spec };
}

const patchedPod = pod(
  'web-1',
  {
    annotations: {
      'coral.zoorik.com/guard-patched-from':
        'app=shop.azurecr.io/web:1.4,proxy=docker.io/library/nginx:1.25',
    },
  },
  {
    containers: [
      { name: 'app', image: 'shop.azurecr.io/guard/web@sha256:aaa' },
      { name: 'proxy', image: 'docker.io/library/nginx@sha256:bbb' },
    ],
  }
);

describe('replacedImages', () => {
  it('tells a patched image from a tag pinned to its digest', () => {
    expect(replacedImages(patchedPod)).toEqual([
      {
        container: 'app',
        was: 'shop.azurecr.io/web:1.4',
        now: 'shop.azurecr.io/guard/web@sha256:aaa',
        change: 'patched',
      },
      {
        container: 'proxy',
        was: 'docker.io/library/nginx:1.25',
        now: 'docker.io/library/nginx@sha256:bbb',
        change: 'pinned',
      },
    ]);
  });

  it('finds init containers and keeps a registry port out of the tag', () => {
    const withPort = pod(
      'a',
      { annotations: { 'coral.zoorik.com/guard-patched-from': 'init=reg:5000/tools:2' } },
      { initContainers: [{ name: 'init', image: 'reg:5000/tools@sha256:ccc' }] }
    );
    expect(replacedImages(withPort)[0]).toMatchObject({ container: 'init', change: 'pinned' });
  });

  it('reads nothing from a pod without the mark, and skips broken pairs', () => {
    expect(replacedImages(pod('a'))).toEqual([]);
    const broken = pod('a', { annotations: { 'coral.zoorik.com/guard-patched-from': '=x,app' } });
    expect(replacedImages(broken)).toEqual([]);
  });

  it('says only replaced when the container is gone', () => {
    const gone = pod('a', { annotations: { 'coral.zoorik.com/guard-patched-from': 'old=img:1' } });
    expect(replacedImages(gone)[0]).toMatchObject({ now: undefined, change: 'replaced' });
  });

  it('says only replaced for a new repository outside guard/, or a same tag with no digest', () => {
    const moved = pod(
      'a',
      { annotations: { 'coral.zoorik.com/guard-patched-from': 'app=reg/web:1,side=reg/side:1' } },
      {
        containers: [
          { name: 'app', image: 'other/web@sha256:aaa' },
          { name: 'side', image: 'reg/side:2' },
        ],
      }
    );
    expect(replacedImages(moved).map(image => image.change)).toEqual(['replaced', 'replaced']);
  });
});

describe('pod marks', () => {
  it('reads the contained id and the traffic id', () => {
    const marked = pod('a', {
      labels: { 'coral.zoorik.com/contained': '1a2b3c4d', 'coral.zoorik.com/traffic': 'deadbeef' },
    });
    expect(containedId(marked)).toBe('1a2b3c4d');
    expect(trafficId(marked)).toBe('deadbeef');
    expect(containedId(pod('a'))).toBeUndefined();
    expect(trafficId(pod('a', { labels: { 'coral.zoorik.com/traffic': '' } }))).toBeUndefined();
  });

  it('reads the blocking rules that are on, in Zoorik’s words', () => {
    const blocked = pod('a', {
      labels: {
        'coral.zoorik.com/block-miner': 'on',
        'coral.zoorik.com/block-metadata': 'on',
        'coral.zoorik.com/block-setuid': 'off',
        'coral.zoorik.com/block-newrule': 'on',
        app: 'web',
      },
    });
    expect(blockingRules(blocked)).toEqual([
      'Call to the cloud metadata address',
      'Crypto miner starts',
      'newrule',
    ]);
    expect(blockingRules(pod('a'))).toEqual([]);
  });
});

describe('learned traffic', () => {
  const learned = JSON.stringify({
    images: ['sha256:aaa'],
    routes: [
      { direction: 'IN', peer: 'shop/Deployment/front', port: 8080 },
      { direction: 'OUT', peer: 'shop/StatefulSet/db', port: 5432 },
      { direction: 'OUT', port: 443 },
      { direction: 'IN', peer: 'machines', port: 9100 },
      { direction: 'SIDEWAYS', port: 1 },
    ],
  });

  it('reads the routes and drops what it cannot read', () => {
    expect(learnedRoutes(learned)).toHaveLength(4);
    expect(learnedRoutes('not json')).toEqual([]);
    expect(learnedRoutes(undefined)).toEqual([]);
    expect(learnedRoutes('{"routes":"x"}')).toEqual([]);
  });

  it('words each route and the whole', () => {
    const routes = learnedRoutes(learned);
    expect(routes.map(routeText)).toEqual([
      'In on port 8080 from shop/Deployment/front',
      'Out to port 5432 on shop/StatefulSet/db',
      'Out to port 443 on anywhere',
      "In on port 9100 from the cluster's nodes",
    ]);
    expect(routesSummary(routes)).toBe('2 in, 2 out');
    expect(routesSummary([])).toBe('None learned');
  });
});

describe('Zoorik network policies', () => {
  function policy(name: string, owned = true, extra: Partial<NetworkPolicyData> = {}) {
    return {
      metadata: {
        name,
        namespace: 'shop',
        labels: owned ? { 'app.kubernetes.io/part-of': 'zoorik-agent' } : {},
        annotations: {
          'coral.zoorik.com/app': 'shop/Deployment/web',
          'coral.zoorik.com/learned': '{"routes":[{"direction":"IN","port":80}]}',
        },
      },
      spec: { podSelector: { matchLabels: { 'coral.zoorik.com/traffic': 'deadbeef' } } },
      ...extra,
    } as NetworkPolicyData;
  }

  it('selects the policies the agent labels as its own', () => {
    expect(ZOORIK_POLICY_SELECTOR).toBe('app.kubernetes.io/part-of=zoorik-agent');
  });

  it('reads a policy Zoorik wrote from traffic', () => {
    expect(trafficPolicy(policy('zoorik-traffic-deadbeef'))).toEqual({
      name: 'zoorik-traffic-deadbeef',
      namespace: 'shop',
      id: 'deadbeef',
      app: web,
      routes: [{ direction: 'IN', port: 80 }],
    });
  });

  it('ignores policies Zoorik did not write, and containment policies', () => {
    expect(trafficPolicy(policy('zoorik-traffic-deadbeef', false))).toBeUndefined();
    expect(trafficPolicy(policy('zoorik-contained-1a2b3c4d'))).toBeUndefined();
    expect(trafficPolicy(policy('zoorik-traffic-x', true, { spec: {} }))).toBeUndefined();
  });

  it('counts the pods under a traffic policy', () => {
    const found = trafficPolicy(policy('zoorik-traffic-deadbeef'))!;
    const pods = [
      pod('a', { labels: { 'coral.zoorik.com/traffic': 'deadbeef' } }),
      pod('b', { labels: { 'coral.zoorik.com/traffic': 'other' } }),
      pod('c', { namespace: 'elsewhere', labels: { 'coral.zoorik.com/traffic': 'deadbeef' } }),
    ];
    expect(coveredPods(found, pods)).toBe(1);
  });

  it('tells whether a contained pod is also cut off by a policy', () => {
    const policies = [policy('zoorik-contained-1a2b3c4d'), policy('zoorik-contained-99', false)];
    expect(cutOffByPolicy('shop', '1a2b3c4d', policies)).toBe(true);
    expect(cutOffByPolicy('shop', '99', policies)).toBe(false);
    expect(cutOffByPolicy('other', '1a2b3c4d', policies)).toBe(false);
  });
});

describe('patchedRows and blockingRows', () => {
  const appOf = (): AppRef => web;

  it('group replaced images per app and container, counting pods', () => {
    const rows = patchedRows([patchedPod, { ...patchedPod }, pod('plain')], appOf);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ app: web, container: 'app', change: 'patched', pods: 2 });
  });

  it('gather every rule an app’s pods carry', () => {
    const rows = blockingRows(
      [
        pod('a', { labels: { 'coral.zoorik.com/block-miner': 'on' } }),
        pod('b', { labels: { 'coral.zoorik.com/block-sysdir': 'on' } }),
        pod('c'),
      ],
      appOf
    );
    expect(rows).toEqual([
      {
        app: web,
        rules: ['Crypto miner starts', 'Write to a system program folder'],
        pods: 2,
      },
    ]);
    expect(blockingRows([pod('c')], appOf)).toEqual([]);
  });
});

describe('threat sensor coverage', () => {
  function node(name: string, info: NonNullable<NodeData['status']>['nodeInfo'], labels = {}) {
    return { metadata: { name, labels }, status: { nodeInfo: info } } as NodeData;
  }
  const linux = { operatingSystem: 'linux', architecture: 'amd64', kernelVersion: '5.15.0-1' };

  function sensorPod(nodeName: string, ready: boolean, created: string): PodData {
    return {
      metadata: {
        name: `s-${nodeName}-${created}`,
        namespace: 'zoorik-threat-sensor',
        creationTimestamp: created,
      },
      spec: { nodeName },
      status: { conditions: [{ type: 'Ready', status: ready ? 'True' : 'False' }] },
    };
  }

  it('needs the sensor on Linux nodes that are not Fargate or virtual-kubelet', () => {
    expect(needsSensor(node('a', linux))).toBe(true);
    expect(needsSensor(node('b', { ...linux, operatingSystem: 'windows' }))).toBe(false);
    expect(needsSensor(node('c', linux, { 'eks.amazonaws.com/compute-type': 'fargate' }))).toBe(
      false
    );
    expect(needsSensor(node('d', linux, { type: 'virtual-kubelet' }))).toBe(false);
    expect(needsSensor({ metadata: { name: 'e' } })).toBe(false);
  });

  it('says why a node is not watched, as far as the node tells', () => {
    expect(unwatchedReason(node('a', { ...linux, kernelVersion: '4.14.1' }))).toBe(
      'Kernel older than 4.19'
    );
    expect(
      unwatchedReason(node('b', { ...linux, architecture: 'arm64', kernelVersion: '5.4.0' }))
    ).toBe('ARM kernel older than 5.10');
    expect(unwatchedReason(node('c', { ...linux, architecture: 'arm64' }))).toBe(
      'No ready sensor pod'
    );
    expect(unwatchedReason(node('d', { ...linux, kernelVersion: 'unknown' }))).toBe(
      'No ready sensor pod'
    );
  });

  it('watches a node when the newest sensor pod on it is Ready', () => {
    const nodes = [
      node('a', linux),
      node('b', linux),
      node('c', linux),
      node('win', { ...linux, operatingSystem: 'windows' }),
    ];
    const pods = [
      sensorPod('a', true, '2026-12-01T00:00:00Z'),
      sensorPod('b', true, '2026-12-01T00:00:00Z'),
      sensorPod('b', false, '2026-12-02T00:00:00Z'),
    ];
    expect(sensorCoverage(nodes, pods)).toEqual({
      needed: 3,
      watched: 1,
      unwatched: [
        { node: 'b', reason: 'No ready sensor pod' },
        { node: 'c', reason: 'No ready sensor pod' },
      ],
    });
  });
});
