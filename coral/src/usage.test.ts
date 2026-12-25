import { describe, expect, it } from 'vitest';
import { MetricsData, NodeData, PodData, PodSpec } from './kube';
import {
  appUsage,
  isLive,
  nodeFullness,
  oomKilledOf,
  outOfMemoryText,
  podRequests,
  podUsage,
  restartsOf,
  shareText,
  usageByPod,
  usedText,
} from './usage';

const Mi = 2 ** 20;

function container(name: string, cpu?: string, memory?: string, restartPolicy?: string) {
  return { name, restartPolicy, resources: { requests: { cpu, memory } } };
}

function pod(
  name: string,
  spec: PodSpec,
  status: PodData['status'] = { phase: 'Running' }
): PodData {
  return { metadata: { name, namespace: 'shop' }, spec, status };
}

function metrics(name: string, cpu: string, memory: string): MetricsData {
  return {
    metadata: { name, namespace: 'shop' },
    containers: [{ name: 'app', usage: { cpu, memory } }],
  };
}

describe('podRequests', () => {
  it('sums the containers', () => {
    const spec = { containers: [container('a', '100m', '64Mi'), container('b', '0.2', '128Mi')] };
    expect(podRequests(spec).cpu).toBeCloseTo(0.3);
    expect(podRequests(spec).memory).toBe(192 * Mi);
  });

  it('takes the largest init step when it is larger than the running containers', () => {
    const spec = {
      initContainers: [container('migrate', '1', '1Gi')],
      containers: [container('app', '250m', '256Mi')],
    };
    expect(podRequests(spec)).toEqual({ cpu: 1, memory: 1024 * Mi });
  });

  it('counts native sidecars with the running containers and under later init steps', () => {
    const spec = {
      initContainers: [
        container('proxy', '100m', '64Mi', 'Always'),
        container('migrate', '500m', '128Mi'),
      ],
      containers: [container('app', '200m', '256Mi')],
    };
    const requests = podRequests(spec);
    expect(requests.cpu).toBeCloseTo(0.6);
    expect(requests.memory).toBe(320 * Mi);
  });

  it('lets a pod-level request replace the sum for the resource it names, then adds overhead', () => {
    const spec = {
      resources: { requests: { cpu: '2' } },
      overhead: { cpu: '50m', memory: '10Mi' },
      containers: [container('app', '200m', '256Mi')],
    };
    const requests = podRequests(spec);
    expect(requests.cpu).toBeCloseTo(2.05);
    expect(requests.memory).toBe(266 * Mi);
  });

  it('is zero for a pod with no requests', () => {
    expect(podRequests({ containers: [{ name: 'app' }] })).toEqual({ cpu: 0, memory: 0 });
    expect(podRequests(undefined)).toEqual({ cpu: 0, memory: 0 });
  });
});

describe('isLive', () => {
  it('leaves out pods that finished', () => {
    expect(isLive(pod('a', {}, { phase: 'Running' }))).toBe(true);
    expect(isLive(pod('a', {}, { phase: 'Pending' }))).toBe(true);
    expect(isLive(pod('a', {}, { phase: 'Succeeded' }))).toBe(false);
    expect(isLive(pod('a', {}, { phase: 'Failed' }))).toBe(false);
  });
});

describe('restarts and out-of-memory kills', () => {
  const status = {
    phase: 'Running',
    initContainerStatuses: [{ name: 'init', restartCount: 1 }],
    containerStatuses: [
      { name: 'app', restartCount: 3, lastState: { terminated: { reason: 'OOMKilled' } } },
      { name: 'worker', restartCount: 0, state: { terminated: { reason: 'OOMKilled' } } },
      { name: 'proxy', restartCount: 2, lastState: { terminated: { reason: 'Error' } } },
    ],
  };

  it('counts every container restart', () => {
    expect(restartsOf(pod('a', {}, status))).toBe(6);
    expect(restartsOf(pod('a', {}, {}))).toBe(0);
  });

  it('counts containers whose current or last run ended out of memory', () => {
    expect(oomKilledOf(pod('a', {}, status))).toBe(2);
    expect(oomKilledOf(pod('a', {}, {}))).toBe(0);
  });

  it('words the count', () => {
    expect(outOfMemoryText(0)).toBe('None');
    expect(outOfMemoryText(1)).toBe('1 container');
    expect(outOfMemoryText(2)).toBe('2 containers');
  });
});

describe('pod usage', () => {
  it('sums a pod’s containers and finds pods by namespace and name', () => {
    const item: MetricsData = {
      metadata: { name: 'web-1', namespace: 'shop' },
      containers: [
        { name: 'app', usage: { cpu: '120m', memory: '100Mi' } },
        { name: 'proxy', usage: { cpu: '30m', memory: '20Mi' } },
      ],
    };
    expect(podUsage(item).cpu).toBeCloseTo(0.15);
    expect(usageByPod([item]).get('shop/web-1')?.memory).toBe(120 * Mi);
    expect(podUsage({ metadata: { name: 'x' } })).toEqual({ cpu: 0, memory: 0 });
  });
});

describe('appUsage', () => {
  const spec = { containers: [container('app', '500m', '256Mi')] };
  const pods = [
    pod('web-1', spec, { phase: 'Running', containerStatuses: [{ name: 'app', restartCount: 2 }] }),
    pod('web-2', spec),
    pod('web-old', spec, { phase: 'Succeeded' }),
  ];

  it('sums live pods and reads use against what the measured pods request', () => {
    const usage = usageByPod([metrics('web-1', '100m', '128Mi')]);
    const app = appUsage(pods, usage);
    expect(app.pods).toBe(2);
    expect(app.measured).toBe(1);
    expect(app.requested.cpu).toBeCloseTo(1);
    expect(app.measuredRequested.cpu).toBeCloseTo(0.5);
    expect(app.used.cpu).toBeCloseTo(0.1);
    expect(app.restarts).toBe(2);
    expect(usedText(app, 'cpu')).toBe('100m of 500m (20%) · 1 of 2 pods measured');
    expect(usedText(app, 'memory')).toBe('128Mi of 256Mi (50%) · 1 of 2 pods measured');
  });

  it('says when nothing was measured, with what is requested', () => {
    const app = appUsage(pods, new Map());
    expect(usedText(app, 'cpu')).toBe('Not measured · 1000m requested');
    expect(usedText(appUsage([pod('a', {})], new Map()), 'cpu')).toBe('Not measured');
  });

  it('says when the measured pods request nothing', () => {
    const bare = [pod('web-1', { containers: [{ name: 'app' }] })];
    const app = appUsage(bare, usageByPod([metrics('web-1', '40m', '10Mi')]));
    expect(usedText(app, 'cpu')).toBe('40m · no request set');
  });
});

describe('nodeFullness', () => {
  const node: NodeData = {
    metadata: { name: 'node-1' },
    status: { allocatable: { cpu: '3860m', memory: '12Gi' } },
  };
  const pods = [
    { ...pod('a', { nodeName: 'node-1', containers: [container('app', '1', '2Gi')] }) },
    { ...pod('b', { nodeName: 'node-1', containers: [container('app', '500m', '1Gi')] }) },
    pod(
      'done',
      { nodeName: 'node-1', containers: [container('app', '2', '4Gi')] },
      { phase: 'Failed' }
    ),
    pod('elsewhere', { nodeName: 'node-2', containers: [container('app', '2', '4Gi')] }),
  ];

  it('sums the live pods on the node against what it can allocate', () => {
    const full = nodeFullness(node, pods, {
      metadata: { name: 'node-1' },
      usage: { cpu: '900m', memory: '6Gi' },
    });
    expect(full.allocatable.cpu).toBeCloseTo(3.86);
    expect(full.requested?.cpu).toBeCloseTo(1.5);
    expect(full.requested?.memory).toBe(3 * 2 ** 30);
    expect(full.used?.cpu).toBeCloseTo(0.9);
    expect(shareText(full.requested!.cpu, full.allocatable.cpu, 'cpu')).toBe(
      '1500m of 3860m (39%)'
    );
    expect(shareText(full.used!.memory, full.allocatable.memory, 'memory')).toBe(
      '6Gi of 12Gi (50%)'
    );
  });

  it('has no use when metrics-server has no reading for the node', () => {
    expect(nodeFullness(node, pods).used).toBeUndefined();
  });

  it('keeps what the node can allocate, with requests unknown, when pods could not be read', () => {
    const full = nodeFullness(node, undefined);
    expect(full.allocatable.cpu).toBeCloseTo(3.86);
    expect(full.requested).toBeUndefined();
  });
});

describe('shareText', () => {
  it('leaves the share out when the whole is zero', () => {
    expect(shareText(0.1, 0, 'cpu')).toBe('100m of 0m');
  });
});
