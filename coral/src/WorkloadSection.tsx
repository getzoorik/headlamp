import { K8s } from '@kinvolk/headlamp-plugin/lib';
import {
  DateLabel,
  Loader,
  NameValueTable,
  SectionBox,
  SimpleTable,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import type { KubeObject } from '@kinvolk/headlamp-plugin/lib/K8s/KubeObject';
import { Typography } from '@mui/material';
import { useMemo } from 'react';
import { appOfWorkload, AppRef, podsOf, sameApp } from './apps';
import { usePodsWithApps, usePodUsage } from './data';
import {
  blockingRows,
  CHANGE_WORDS,
  coveredPods,
  patchedRows,
  routeText,
  TrafficPolicy,
  trafficPolicy,
  ZOORIK_POLICY_SELECTOR,
} from './guard';
import { NetworkPolicyData, PodData } from './kube';
import { ReadError, readProblem } from './problems';
import {
  ContainerRow,
  containerRows,
  hpaText,
  modeText,
  podsText,
  RecommendationData,
  rolloutText,
  vpaText,
  WorkloadData,
} from './recommendation';
import { Recommendation } from './resources';
import { useZoorikCluster } from './settings';
import { AppLink, zoorikLinks } from './states';
import { appUsage, isLive, outOfMemoryText, usedText } from './usage';

const { NetworkPolicy } = K8s.ResourceClasses;

interface OptimizationProps {
  workload: WorkloadData;
  app: AppRef;
  items: KubeObject[] | null;
  error: ReadError | null;
}

function OptimizationSection({ workload, app, items, error }: OptimizationProps) {
  const cluster = useZoorikCluster();
  const title = 'Zoorik optimization';
  const links = { actions: zoorikLinks(cluster, ['optimization'], app) };

  if (error) {
    return (
      <SectionBox title={title}>
        {readProblem(error, 'recommendations.coral.zoorik.com')}
      </SectionBox>
    );
  }
  const recommendation = (items ?? [])
    .map(item => item.jsonData as RecommendationData)
    .find(
      item => item.spec?.targetRef?.kind === app.kind && item.spec?.targetRef?.name === app.name
    );
  if (!recommendation) {
    return (
      <SectionBox title={title} headerProps={links}>
        Zoorik has no recommendation for this {app.kind} yet.
      </SectionBox>
    );
  }
  const status = recommendation.status;
  const pausedUntil = status?.rollout?.blockedUntil;
  return (
    <SectionBox title={title} headerProps={links}>
      <NameValueTable
        rows={[
          { name: 'Policy', value: recommendation.spec?.policyName ?? 'Not available' },
          { name: 'Mode', value: modeText(recommendation.spec) },
          { name: 'Pods at the new size', value: podsText(status) },
          { name: 'Rollout', value: rolloutText(status) },
          ...(pausedUntil
            ? [{ name: 'Paused until', value: <DateLabel date={pausedUntil} /> }]
            : []),
          { name: 'HPA', value: hpaText(status), hide: v => !v },
          { name: 'VPA', value: vpaText(status), hide: v => !v },
        ]}
      />
      <SimpleTable
        columns={[
          { label: 'Container', getter: (row: ContainerRow) => row.name },
          { label: 'CPU request now', getter: (row: ContainerRow) => row.cpuNow },
          { label: 'CPU recommended', getter: (row: ContainerRow) => row.cpuRecommended },
          { label: 'Memory request now', getter: (row: ContainerRow) => row.memoryNow },
          { label: 'Memory recommended', getter: (row: ContainerRow) => row.memoryRecommended },
        ]}
        data={containerRows(workload, recommendation)}
      />
    </SectionBox>
  );
}

interface UsageProps {
  namespace: string;
  pods: PodData[];
  problem: string | null;
}

function UsageSection({ namespace, pods, problem }: UsageProps) {
  const { usage, problem: usageProblem } = usePodUsage(namespace);
  const app = appUsage(pods, usage);
  return (
    <SectionBox title="Usage">
      {usageProblem && <Typography sx={{ mb: 2 }}>{usageProblem}</Typography>}
      {problem ?? (
        <NameValueTable
          rows={[
            { name: 'Pods', value: app.pods },
            { name: 'CPU used of requested', value: usedText(app, 'cpu') },
            { name: 'Memory used of requested', value: usedText(app, 'memory') },
            { name: 'Restarts', value: app.restarts },
            { name: 'Last stopped out of memory', value: outOfMemoryText(app.oomKilled) },
          ]}
        />
      )}
    </SectionBox>
  );
}

function SecuritySection({ app, pods }: { app: AppRef; pods: PodData[] }) {
  const cluster = useZoorikCluster();
  const [policies, policyError] = NetworkPolicy.useList({
    namespace: app.namespace,
    labelSelector: ZOORIK_POLICY_SELECTOR,
  });
  const ownApp = () => app;
  const replaced = patchedRows(pods, ownApp);
  const rules = blockingRows(pods, ownApp)[0]?.rules ?? [];
  const policy = useMemo(
    () =>
      (policies ?? [])
        .map(item => trafficPolicy(item.jsonData as NetworkPolicyData))
        .find(
          (p): p is TrafficPolicy => p !== undefined && p.app !== undefined && sameApp(p.app, app)
        ),
    [policies, app]
  );
  const links = { actions: zoorikLinks(cluster, ['vulnerabilities', 'risks', 'threats'], app) };
  const title = 'Zoorik security';

  if (!policies && !policyError) {
    return <Loader title="Reading Zoorik's security marks" />;
  }
  const rows = [
    ...replaced.map(row => ({
      name: `Image of ${row.container}`,
      value: `${CHANGE_WORDS[row.change]}: ${row.was} → ${row.now ?? 'not known'} (${row.pods} ${
        row.pods === 1 ? 'pod' : 'pods'
      })`,
    })),
    ...(rules.length > 0 ? [{ name: 'Blocked', value: rules.join(', ') }] : []),
    ...(policy
      ? [
          {
            name: 'Network policy',
            value: `${policy.name}, applies to ${coveredPods(policy, pods)} of ${pods.length} pods`,
          },
          ...policy.routes.map(route => ({ name: 'Traffic learned', value: routeText(route) })),
        ]
      : []),
  ];
  return (
    <SectionBox title={title} headerProps={links}>
      {readProblem(policyError, 'network policies')}
      {rows.length > 0 ? (
        <NameValueTable rows={rows} />
      ) : (
        "Zoorik has made no security change to this app's running pods."
      )}
    </SectionBox>
  );
}

export function WorkloadSection({ resource }: { resource: { jsonData: WorkloadData } }) {
  const workload = resource.jsonData;
  const { kind } = workload;
  const { name, namespace = '' } = workload.metadata;
  const self = useMemo<AppRef>(() => ({ namespace, kind, name }), [namespace, kind, name]);
  const [recommendations, crdError] = Recommendation.useList({ namespace });
  const { pods, podData, appOf, problem } = usePodsWithApps(namespace);
  const own = useMemo(() => podsOf(podData.filter(isLive), self, appOf), [podData, self, appOf]);
  const zoorik = crdError?.status !== 404;
  const app = appOfWorkload(workload);
  const counted = sameApp(app, self);

  if ((!pods && !problem) || (!recommendations && !crdError)) {
    return <Loader title="Reading this workload's pods" />;
  }
  return (
    <>
      {zoorik && counted && (
        <OptimizationSection
          workload={workload}
          app={self}
          items={recommendations}
          error={crdError}
        />
      )}
      {zoorik && !counted && (
        <SectionBox title="Zoorik">
          Zoorik counts this {kind} in{' '}
          <AppLink app={app}>
            {app.kind} {app.name}
          </AppLink>
          .
        </SectionBox>
      )}
      <UsageSection namespace={namespace} pods={own} problem={problem} />
      {zoorik && counted && <SecuritySection app={self} pods={own} />}
    </>
  );
}
