import { K8s } from '@kinvolk/headlamp-plugin/lib';
import {
  Link as HeadlampLink,
  Loader,
  NameValueTable,
  SectionBox,
  SimpleTable,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import type { KubeObject } from '@kinvolk/headlamp-plugin/lib/K8s/KubeObject';
import { useMemo } from 'react';
import { appKey, AppRef } from './apps';
import { usePodsWithApps } from './data';
import {
  BlockingRow,
  blockingRows,
  CHANGE_WORDS,
  containedId,
  coveredPods,
  cutOffByPolicy,
  PatchedRow,
  patchedRows,
  routesSummary,
  SENSOR,
  sensorCoverage,
  TrafficPolicy,
  trafficPolicy,
  ZOORIK_POLICY_SELECTOR,
} from './guard';
import { NetworkPolicyData, NodeData, PodData } from './kube';
import { readProblem } from './problems';
import { Recommendation } from './resources';
import { useZoorikCluster } from './settings';
import { AppLink, NotInstalled, zoorikLinks } from './states';
import { isLive } from './usage';

const { DaemonSet, NetworkPolicy, Node, Pod } = K8s.ResourceClasses;

function AppCell({ app }: { app?: AppRef }) {
  return app ? <AppLink app={app}>{appKey(app)}</AppLink> : <>Not known</>;
}

function SensorSection() {
  const cluster = useZoorikCluster();
  const [sensor, sensorError] = DaemonSet.useGet(SENSOR.name, SENSOR.namespace);
  const [nodes, nodeError] = Node.useList();
  const [sensorPods, podError] = Pod.useList({ namespace: SENSOR.namespace });
  const title = 'Threat sensor';
  const links = { actions: zoorikLinks(cluster, ['threats']) };

  if ((!sensor && !sensorError) || (!nodes && !nodeError) || (!sensorPods && !podError)) {
    return <Loader title="Reading the threat sensor" />;
  }
  if (sensorError?.status === 404) {
    return (
      <SectionBox title={title} headerProps={links}>
        The threat sensor is not installed in this cluster.
      </SectionBox>
    );
  }
  const problem =
    readProblem(sensorError, 'DaemonSets') ??
    readProblem(nodeError, 'nodes') ??
    readProblem(podError, `pods in ${SENSOR.namespace}`);
  if (problem) {
    return (
      <SectionBox title={title} headerProps={links}>
        {problem}
      </SectionBox>
    );
  }
  const coverage = sensorCoverage(
    (nodes ?? []).map(node => node.jsonData as NodeData),
    (sensorPods ?? []).map(pod => pod.jsonData as PodData)
  );
  return (
    <SectionBox title={title} headerProps={links}>
      <NameValueTable
        rows={[{ name: 'Nodes watched', value: `${coverage.watched} of ${coverage.needed}` }]}
      />
      {coverage.unwatched.length > 0 && (
        <SimpleTable
          columns={[
            { label: 'Node not watched', getter: (row: { node: string }) => row.node },
            { label: 'Reason', getter: (row: { reason: string }) => row.reason },
          ]}
          data={coverage.unwatched}
        />
      )}
    </SectionBox>
  );
}

interface PolicyRow {
  object: KubeObject;
  policy: TrafficPolicy;
}

interface ContainedRow {
  pod: KubeObject;
  data: PodData;
  id: string;
}

export function SecurityPage() {
  const cluster = useZoorikCluster();
  const [recommendations, agentError] = Recommendation.useList();
  const { pods, podData, appOf, problem } = usePodsWithApps();
  const [policies, policyError] = NetworkPolicy.useList({ labelSelector: ZOORIK_POLICY_SELECTOR });

  const policyData = useMemo(
    () => (policies ?? []).map(item => item.jsonData as NetworkPolicyData),
    [policies]
  );
  const live = useMemo(() => podData.filter(isLive), [podData]);
  const patched = useMemo(() => patchedRows(live, appOf), [live, appOf]);
  const blocking = useMemo(() => blockingRows(live, appOf), [live, appOf]);
  const traffic = useMemo<PolicyRow[]>(
    () =>
      (policies ?? []).flatMap(object => {
        const policy = trafficPolicy(object.jsonData as NetworkPolicyData);
        return policy ? [{ object, policy }] : [];
      }),
    [policies]
  );
  const contained = useMemo<ContainedRow[]>(
    () =>
      (pods ?? []).flatMap(pod => {
        const data = pod.jsonData as PodData;
        const id = containedId(data);
        return id && isLive(data) ? [{ pod, data, id }] : [];
      }),
    [pods]
  );

  if (agentError?.status === 404) {
    return (
      <SectionBox title="Security">
        <NotInstalled />
      </SectionBox>
    );
  }
  if ((!recommendations && !agentError) || (!pods && !problem) || (!policies && !policyError)) {
    return <Loader title="Reading Zoorik's security marks" />;
  }
  const policyProblem = readProblem(policyError, 'network policies');

  return (
    <>
      <SensorSection />
      <SectionBox
        title="Images Zoorik replaced"
        headerProps={{ actions: zoorikLinks(cluster, ['vulnerabilities', 'risks']) }}
      >
        <SimpleTable
          errorMessage={problem}
          emptyMessage="No running pod has an image Zoorik replaced."
          columns={[
            { label: 'App', getter: (row: PatchedRow) => <AppCell app={row.app} /> },
            { label: 'Container', getter: (row: PatchedRow) => row.container },
            { label: 'Change', getter: (row: PatchedRow) => CHANGE_WORDS[row.change] },
            { label: 'Was', getter: (row: PatchedRow) => row.was },
            { label: 'Now', getter: (row: PatchedRow) => row.now ?? 'Not known' },
            { label: 'Pods', getter: (row: PatchedRow) => row.pods },
          ]}
          data={patched}
        />
      </SectionBox>
      <SectionBox
        title="Pods Zoorik isolated"
        headerProps={{ actions: zoorikLinks(cluster, ['contained']) }}
      >
        <SimpleTable
          errorMessage={problem ?? policyProblem}
          emptyMessage="No pod is isolated now."
          columns={[
            {
              label: 'Pod',
              getter: (row: ContainedRow) => (
                <HeadlampLink kubeObject={row.pod}>{row.data.metadata.name}</HeadlampLink>
              ),
            },
            { label: 'Namespace', getter: (row: ContainedRow) => row.data.metadata.namespace },
            { label: 'Node', getter: (row: ContainedRow) => row.data.spec?.nodeName ?? 'None' },
            {
              label: 'Cut off from',
              getter: (row: ContainedRow) =>
                cutOffByPolicy(row.data.metadata.namespace ?? '', row.id, policyData)
                  ? 'Its Services and all traffic'
                  : 'Its Services',
            },
          ]}
          data={contained}
        />
      </SectionBox>
      <SectionBox title="Blocking" headerProps={{ actions: zoorikLinks(cluster, ['blocking']) }}>
        <SimpleTable
          errorMessage={problem}
          emptyMessage="No app has blocking on."
          columns={[
            { label: 'App', getter: (row: BlockingRow) => <AppCell app={row.app} /> },
            { label: 'Blocked', getter: (row: BlockingRow) => row.rules.join(', ') },
            { label: 'Pods', getter: (row: BlockingRow) => row.pods },
          ]}
          data={blocking}
        />
      </SectionBox>
      <SectionBox title="Network policies Zoorik wrote">
        <SimpleTable
          errorMessage={policyProblem}
          emptyMessage="Zoorik has written no network policy from this cluster's traffic."
          columns={[
            {
              label: 'Policy',
              getter: (row: PolicyRow) => (
                <HeadlampLink kubeObject={row.object}>{row.policy.name}</HeadlampLink>
              ),
            },
            { label: 'Namespace', getter: (row: PolicyRow) => row.policy.namespace },
            { label: 'App', getter: (row: PolicyRow) => <AppCell app={row.policy.app} /> },
            {
              label: 'Traffic learned',
              getter: (row: PolicyRow) => routesSummary(row.policy.routes),
            },
            {
              label: 'Pods under it',
              getter: (row: PolicyRow) => coveredPods(row.policy, live),
            },
          ]}
          data={traffic}
        />
      </SectionBox>
    </>
  );
}
