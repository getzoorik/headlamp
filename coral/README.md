# Zoorik for Headlamp

Shows what [Zoorik](https://zoorik.com) does in your cluster, inside [Headlamp](https://headlamp.dev).
A **Zoorik** entry in the sidebar has three pages:

- **Workload optimization**: every workload Zoorik has a recommendation for, its policy, whether Zoorik
  applies it automatically or only recommends it (and why), how many pods already run at the new size,
  and where the rollout stands.
- **Monitoring**: how full each node is (CPU and memory requested and used, against what the node can
  allocate) and, for each app, CPU and memory used against what its pods request, restarts, and
  containers that last stopped out of memory.
- **Security**: whether the threat sensor runs on every node that needs it, the images Zoorik patched or
  pinned to a digest (with the image each replaced), the pods Zoorik isolated during an attack, the apps
  where blocking is on, and the network policies Zoorik wrote from each app's real traffic.

On a Deployment, StatefulSet, DaemonSet, Job, CronJob or Argo Rollout page, Zoorik's sections show the
same for that workload: each container's request next to the one Zoorik recommends, the app's usage, and
Zoorik's security changes to its pods. A Job that a CronJob runs shows its own pods' usage, and Zoorik's
sections are on the CronJob's page.

The plugin shows only what the cluster holds: Kubernetes objects, metrics-server's readings and the marks
the Zoorik agent writes. It shows no costs or estimates.

## What it needs

- **The Zoorik agent** in the cluster, for Zoorik's views. In a cluster without it, the Workload
  optimization and Security pages say so, and workload pages show only usage.
- **metrics-server**, for usage. Without it, the plugin says so and still shows requests, restarts and
  out-of-memory stops.
- **Read access** with your own Kubernetes account: pods, ReplicaSets, Jobs, nodes, network policies,
  DaemonSets in `zoorik-threat-sensor`, `recommendations.coral.zoorik.com`, and `pods` and `nodes` in
  `metrics.k8s.io`. The plugin never reads Secrets or ConfigMaps.

## The one setting

Zoorik's links open the right cluster only if the plugin knows the cluster's ID in Zoorik, which the
cluster does not tell. In Headlamp, open **Settings**, then **Plugins**, then the plugin named `coral`, and
for each cluster paste the address your browser shows while you look at that cluster in Zoorik, or the
cluster ID that the cluster's Zoorik dashboard copies. Headlamp keeps the setting in your browser.

With it, links open that cluster's savings, a workload's optimization, an app's vulnerabilities and risky
settings, and the cluster's threats. Without it, links open [app.zoorik.com](https://app.zoorik.com).

## Actions happen in Zoorik

The plugin changes nothing in the cluster and sends nothing anywhere. To act, for example to turn on
automatic optimization, patch an image or turn blocking on, follow its links to Zoorik.

See the [repository README](../README.md) to build and install it.
