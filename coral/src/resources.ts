import { makeCustomResourceClass } from '@kinvolk/headlamp-plugin/lib/Crd';

/* The API objects the plugin reads that Headlamp has no class for (Headlamp keeps PodMetrics to itself). */

export const Recommendation = makeCustomResourceClass({
  apiInfo: [{ group: 'coral.zoorik.com', version: 'v1' }],
  kind: 'Recommendation',
  pluralName: 'recommendations',
  singularName: 'recommendation',
  isNamespaced: true,
});

export const PodMetrics = makeCustomResourceClass({
  apiInfo: [{ group: 'metrics.k8s.io', version: 'v1beta1' }],
  kind: 'PodMetrics',
  pluralName: 'pods',
  singularName: 'pod',
  isNamespaced: true,
});

export const NodeMetrics = makeCustomResourceClass({
  apiInfo: [{ group: 'metrics.k8s.io', version: 'v1beta1' }],
  kind: 'NodeMetrics',
  pluralName: 'nodes',
  singularName: 'node',
  isNamespaced: false,
});

/** metrics.k8s.io cannot be watched, so its lists are read again on this interval. */
export const METRICS_REFRESH_MS = 10000;
