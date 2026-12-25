import { Loader, SectionBox, SimpleTable } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import { Link } from '@mui/material';
import { pageHref, ZoorikCluster } from './links';
import { readProblem } from './problems';
import {
  modeText,
  podsText,
  RecommendationData,
  rolloutText,
  targetOf,
  targetText,
} from './recommendation';
import { Recommendation } from './resources';
import { useZoorikCluster } from './settings';
import { NotInstalled, zoorikLinks } from './states';

const TITLE = 'Workload optimization';

function OpenLink({ cluster, row }: { cluster: ZoorikCluster; row: RecommendationData }) {
  const app = targetOf(row);
  if (!app) {
    return null;
  }
  return (
    <Link href={pageHref(cluster, 'optimization', app)} target="_blank" rel="noopener noreferrer">
      Open in Zoorik
    </Link>
  );
}

export function RecommendationList() {
  const [items, error] = Recommendation.useList();
  const cluster = useZoorikCluster();

  if (error?.status === 404) {
    return (
      <SectionBox title={TITLE}>
        <NotInstalled />
      </SectionBox>
    );
  }
  if (!items && !error) {
    return <Loader title="Reading Zoorik's recommendations" />;
  }

  const rows = (items ?? []).map(item => item.jsonData as RecommendationData);

  return (
    <SectionBox title={TITLE} headerProps={{ actions: zoorikLinks(cluster, ['savings']) }}>
      <SimpleTable
        errorMessage={readProblem(error, 'recommendations.coral.zoorik.com')}
        emptyMessage="No recommendations yet. Zoorik writes the first ones about 30 to 40 minutes after the cluster connects."
        defaultSortingColumn={1}
        columns={[
          { label: 'Workload', getter: (row: RecommendationData) => targetText(row.spec) },
          { label: 'Namespace', getter: (row: RecommendationData) => row.metadata.namespace },
          {
            label: 'Policy',
            getter: (row: RecommendationData) => row.spec?.policyName ?? 'Not available',
          },
          { label: 'Mode', getter: (row: RecommendationData) => modeText(row.spec) },
          {
            label: 'Pods at the new size',
            getter: (row: RecommendationData) => podsText(row.status),
          },
          { label: 'Rollout', getter: (row: RecommendationData) => rolloutText(row.status) },
          ...(cluster
            ? [
                {
                  label: 'Zoorik',
                  getter: (row: RecommendationData) => <OpenLink cluster={cluster} row={row} />,
                },
              ]
            : []),
        ]}
        data={rows}
      />
    </SectionBox>
  );
}
