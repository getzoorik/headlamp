import { describe, expect, it } from 'vitest';
import {
  containerRows,
  hpaText,
  modeText,
  podsText,
  RecommendationData,
  rolloutText,
  sentence,
  targetOf,
  targetText,
  vpaText,
} from './recommendation';

describe('modeText', () => {
  it('says whether Zoorik applies the recommendation, and why not', () => {
    expect(modeText({ applyPolicy: { readonly: false } })).toBe('Automatic');
    expect(modeText({ applyPolicy: { readonly: true, reason: 'AUTOMATION_OFF' } })).toBe(
      'Recommendation only: Automatic optimization is off'
    );
    expect(modeText({ applyPolicy: { readonly: true, reason: 'RIVAL_VPA_REVERTED' } })).toBe(
      'Recommendation only: Its VPA was switched back on'
    );
    expect(modeText({ applyPolicy: { readonly: true } })).toBe(
      'Recommendation only: no reason given'
    );
    expect(modeText(undefined)).toBe('Not available');
  });

  it('says when a safety hold froze an automatic recommendation', () => {
    expect(modeText({ applyPolicy: { readonly: false, frozen: true } })).toBe(
      'Automatic, held after repeated out-of-memory kills'
    );
  });
});

describe('rolloutText', () => {
  it('words the phase and the reason', () => {
    expect(rolloutText({ rollout: { phase: 'IDLE' } })).toBe('Nothing to change');
    expect(rolloutText({ rollout: { phase: 'WAITING', blockedReason: 'FROZEN' } })).toBe(
      'Waiting: Held after repeated out-of-memory kills'
    );
    expect(rolloutText({ rollout: { phase: 'BLOCKED', blockedReason: 'QUOTA_EXCEEDED' } })).toBe(
      'Blocked: The namespace quota has no room for the new size'
    );
    expect(
      rolloutText({ rollout: { phase: 'PENDING_RESTART', blockedReason: 'DEFERRED_KIND' } })
    ).toBe('At the next restart: Job and CronJob pods change on their next run');
  });

  it('falls back to plain words for a code it does not know', () => {
    expect(rolloutText({ rollout: { phase: 'BLOCKED', blockedReason: 'NEW_HPA_OOM_CODE' } })).toBe(
      'Blocked: New HPA OOM code'
    );
  });

  it('says when the agent has not reported yet', () => {
    expect(rolloutText(undefined)).toBe('Not reported yet');
    expect(rolloutText({ rollout: {} })).toBe('Not reported yet');
  });
});

describe('sentence', () => {
  it('sentence-cases a code and keeps acronyms', () => {
    expect(sentence('OOM_KILLED')).toBe('OOM killed');
    expect(sentence('QOS_CHANGE')).toBe('QOS change');
    expect(sentence('SOMETHING__ODD')).toBe('Something odd');
  });
});

describe('podsText', () => {
  it('counts pods at the new size', () => {
    expect(podsText({ totalPods: 3, matchingPods: 2 })).toBe('2 of 3');
    expect(podsText({ totalPods: 3 })).toBe('Not reported yet');
    expect(podsText(undefined)).toBe('Not reported yet');
  });
});

describe('hpaText and vpaText', () => {
  it('word the agent’s autoscaler states, with the object’s name', () => {
    expect(hpaText({ hpa: { state: 'COORDINATED', name: 'web' } })).toBe(
      'Your HPA, left as is (web)'
    );
    expect(hpaText({ hpa: { state: 'MANAGED_CREATED' } })).toBe('An HPA Zoorik created');
    expect(vpaText({ nativeVpa: { state: 'TAKEN_OVER', name: 'web-vpa' } })).toBe(
      'Your VPA, set to Off by Zoorik (web-vpa)'
    );
  });

  it('show nothing when no autoscaler is involved', () => {
    expect(hpaText({ hpa: { state: 'NONE' } })).toBeUndefined();
    expect(hpaText(undefined)).toBeUndefined();
    expect(vpaText({ nativeVpa: { state: 'NONE' } })).toBeUndefined();
    expect(vpaText({})).toBeUndefined();
  });
});

const recommendation: RecommendationData = {
  metadata: { name: 'deployment-web', namespace: 'shop' },
  spec: {
    targetRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: 'web' },
    excludedContainers: ['sidecar'],
    recommendation: [{ containerName: 'app', requests: { cpu: '250m', memory: '384Mi' } }],
  },
};

describe('targetOf and targetText', () => {
  it('read the workload a recommendation sizes', () => {
    expect(targetOf(recommendation)).toEqual({
      namespace: 'shop',
      kind: 'Deployment',
      name: 'web',
    });
    expect(targetText(recommendation.spec)).toBe('Deployment/web');
    expect(targetOf({ metadata: { name: 'x', namespace: 'shop' }, spec: {} })).toBeUndefined();
    expect(targetText({})).toBe('Not available');
  });
});

describe('containerRows', () => {
  it('sets each container’s request next to the recommendation, in one form', () => {
    const workload = {
      kind: 'Deployment',
      metadata: { name: 'web', namespace: 'shop' },
      spec: {
        template: {
          spec: {
            containers: [
              { name: 'app', resources: { requests: { cpu: '0.5', memory: '512Mi' } } },
              { name: 'sidecar', resources: { requests: { cpu: '10m' } } },
              { name: 'new' },
            ],
          },
        },
      },
    };
    expect(containerRows(workload, recommendation)).toEqual([
      {
        name: 'app',
        cpuNow: '500m',
        cpuRecommended: '250m',
        memoryNow: '512Mi',
        memoryRecommended: '384Mi',
      },
      {
        name: 'sidecar',
        cpuNow: '10m',
        cpuRecommended: 'Excluded',
        memoryNow: 'Not set',
        memoryRecommended: 'Excluded',
      },
      {
        name: 'new',
        cpuNow: 'Not set',
        cpuRecommended: 'Not available',
        memoryNow: 'Not set',
        memoryRecommended: 'Not available',
      },
    ]);
  });

  it('reads a CronJob’s job template', () => {
    const cronJob = {
      kind: 'CronJob',
      metadata: { name: 'report' },
      spec: { jobTemplate: { spec: { template: { spec: { containers: [{ name: 'app' }] } } } } },
    };
    expect(containerRows(cronJob, recommendation).map(row => row.name)).toEqual(['app']);
    expect(containerRows({ kind: 'Deployment', metadata: { name: 'x' } }, recommendation)).toEqual(
      []
    );
  });
});
