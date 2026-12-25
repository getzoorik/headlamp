import { Link, Typography } from '@mui/material';
import { AppRef } from './apps';
import { actions, Page, ZOORIK_HOME, ZoorikCluster } from './links';

/** A section header's links into Zoorik, opening in a new tab. */
export function zoorikLinks(cluster: ZoorikCluster | undefined, pages: Page[], app?: AppRef) {
  const links = actions(cluster, pages, app).map(action => (
    <Link key={action.href} href={action.href} target="_blank" rel="noopener noreferrer">
      {action.label}
    </Link>
  ));
  return cluster
    ? [
        <Typography key="lead" variant="body2" color="text.secondary">
          Open in Zoorik:
        </Typography>,
        ...links,
      ]
    : links;
}

export function NotInstalled() {
  return (
    <>
      The Zoorik agent is not installed in this cluster. To connect the cluster, open{' '}
      <Link href={ZOORIK_HOME} target="_blank" rel="noopener noreferrer">
        Zoorik
      </Link>
      .
    </>
  );
}
