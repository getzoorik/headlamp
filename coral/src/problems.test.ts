import { describe, expect, it } from 'vitest';
import { metricsProblem, readProblem } from './problems';

describe('readProblem', () => {
  it('says the account cannot read, or passes the error on', () => {
    expect(readProblem({ status: 403 }, 'pods')).toBe(
      'Your account cannot read pods in this cluster.'
    );
    expect(readProblem({ status: 500, message: 'etcd timeout' }, 'pods')).toBe('etcd timeout');
    expect(readProblem({ status: 500 }, 'pods')).toBe('Headlamp could not read pods.');
  });

  it('is null when the read did not fail', () => {
    expect(readProblem(null, 'pods')).toBeNull();
    expect(readProblem(undefined, 'pods')).toBeNull();
  });
});

describe('metricsProblem', () => {
  it('tells a missing metrics-server from one that is down or not readable', () => {
    expect(metricsProblem({ status: 404 })).toBe(
      'metrics-server is not installed in this cluster, so usage is not shown.'
    );
    expect(metricsProblem({ status: 503 })).toBe(
      'metrics-server is not answering, so usage is not shown.'
    );
    expect(metricsProblem({ status: 403 })).toBe(
      'Your account cannot read metrics.k8s.io, so usage is not shown.'
    );
    expect(metricsProblem({ status: 500, message: 'boom' })).toBe('Usage could not be read: boom.');
    expect(metricsProblem({})).toBe('Usage could not be read: no reason given.');
  });

  it('is null when usage was read', () => {
    expect(metricsProblem(null)).toBeNull();
  });
});
