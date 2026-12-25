/* What a view says when a read fails. Headlamp's errors carry the HTTP status. */

export interface ReadError {
  status?: number;
  message?: string;
}

/** A failed read of `what` (for example "pods"), or null when the read did not fail. */
export function readProblem(error: ReadError | null | undefined, what: string): string | null {
  if (!error) {
    return null;
  }
  if (error.status === 403) {
    return `Your account cannot read ${what} in this cluster.`;
  }
  return error.message || `Headlamp could not read ${what}.`;
}

/**
 * Why usage is missing: metrics.k8s.io is not served (no metrics-server), served but not answering,
 * or not readable with this account. Null when usage was read.
 */
export function metricsProblem(error: ReadError | null | undefined): string | null {
  if (!error) {
    return null;
  }
  switch (error.status) {
    case 404:
      return 'metrics-server is not installed in this cluster, so usage is not shown.';
    case 503:
      return 'metrics-server is not answering, so usage is not shown.';
    case 403:
      return 'Your account cannot read metrics.k8s.io, so usage is not shown.';
    default:
      return `Usage could not be read: ${error.message || 'no reason given'}.`;
  }
}
