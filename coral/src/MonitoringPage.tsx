import { K8s } from '@kinvolk/headlamp-plugin/lib';
import {
  Link as HeadlampLink,
  Loader,
  SectionBox,
  SimpleTable,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import type { KubeObject } from '@kinvolk/headlamp-plugin/lib/K8s/KubeObject';
import { Typography } from '@mui/material';
import { useMemo } from 'react';
import { AppRef, groupByApp } from './apps';
import { usePodsWithApps, usePodUsage } from './data';
import { MetricsData, NodeData } from './kube';
import { metricsProblem, readProblem } from './problems';
import { METRICS_REFRESH_MS, NodeMetrics } from './resources';
import { AppLink } from './states';
import {
  AppUsage,
  appUsage,
  NodeFullness,
  nodeFullness,
  outOfMemoryText,
  Resource,
  shareText,
  usedText,
} from './usage';

const { Node } = K8s.ResourceClasses;

interface NodeRow {
  node: KubeObject;
  fullness: NodeFullness;
}

interface AppRow {
  app: AppRef;
  usage: AppUsage;
}

function usedOnNode(row: NodeRow, resource: Resource): string {
  const used = row.fullness.used;
  return used
    ? shareText(used[resource], row.fullness.allocatable[resource], resource)
    : 'Not measured';
}

function requestedOnNode(row: NodeRow, resource: Resource): string {
  const requested = row.fullness.requested;
  return requested
    ? shareText(requested[resource], row.fullness.allocatable[resource], resource)
    : 'Not known';
}

export function MonitoringPage() {
  const { pods, podData, appOf, problem: podProblem } = usePodsWithApps();
  const { usage, problem: usageProblem } = usePodUsage();
  const [nodes, nodeError] = Node.useList();
  const [nodeMetrics, nodeMetricsError] = NodeMetrics.useList({
    refetchInterval: METRICS_REFRESH_MS,
  });

  const nodeRows = useMemo<NodeRow[]>(() => {
    const measured = new Map(
      (nodeMetrics ?? []).map(item => [item.jsonData.metadata.name, item.jsonData as MetricsData])
    );
    return (nodes ?? []).map(node => ({
      node,
      fullness: nodeFullness(
        node.jsonData as NodeData,
        podProblem ? undefined : podData,
        measured.get(node.jsonData.metadata.name)
      ),
    }));
  }, [nodes, nodeMetrics, podData, podProblem]);
  const appRows = useMemo<AppRow[]>(
    () =>
      [...groupByApp(podData, appOf).values()]
        .map(group => ({ app: appOf(group[0]), usage: appUsage(group, usage) }))
        .filter(row => row.usage.pods > 0),
    [podData, appOf, usage]
  );

  if ((!pods && !podProblem) || (!nodes && !nodeError)) {
    return <Loader title="Reading the cluster's pods and nodes" />;
  }

  const metricsNote = usageProblem ?? metricsProblem(nodeMetricsError);

  return (
    <>
      <SectionBox title="Nodes">
        {podProblem && <Typography sx={{ mb: 2 }}>{podProblem}</Typography>}
        {metricsNote && <Typography sx={{ mb: 2 }}>{metricsNote}</Typography>}
        <SimpleTable
          errorMessage={readProblem(nodeError, 'nodes')}
          emptyMessage="This cluster has no nodes."
          columns={[
            {
              label: 'Node',
              getter: (row: NodeRow) => <HeadlampLink kubeObject={row.node} />,
            },
            { label: 'CPU requested', getter: (row: NodeRow) => requestedOnNode(row, 'cpu') },
            { label: 'CPU used', getter: (row: NodeRow) => usedOnNode(row, 'cpu') },
            {
              label: 'Memory requested',
              getter: (row: NodeRow) => requestedOnNode(row, 'memory'),
            },
            { label: 'Memory used', getter: (row: NodeRow) => usedOnNode(row, 'memory') },
          ]}
          data={nodeRows}
        />
      </SectionBox>
      <SectionBox title="Apps">
        <SimpleTable
          errorMessage={podProblem}
          emptyMessage="No pods are running in this cluster."
          columns={[
            {
              label: 'App',
              getter: (row: AppRow) => (
                <AppLink app={row.app}>
                  {row.app.kind}/{row.app.name}
                </AppLink>
              ),
            },
            { label: 'Namespace', getter: (row: AppRow) => row.app.namespace },
            { label: 'Pods', getter: (row: AppRow) => row.usage.pods },
            { label: 'CPU used of requested', getter: (row: AppRow) => usedText(row.usage, 'cpu') },
            {
              label: 'Memory used of requested',
              getter: (row: AppRow) => usedText(row.usage, 'memory'),
            },
            { label: 'Restarts', getter: (row: AppRow) => row.usage.restarts },
            {
              label: 'Last stopped out of memory',
              getter: (row: AppRow) => outOfMemoryText(row.usage.oomKilled),
            },
          ]}
          data={appRows}
        />
      </SectionBox>
    </>
  );
}
