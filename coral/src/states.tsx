import { Link as HeadlampLink } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import { Link, Typography } from '@mui/material';
import { ReactNode } from 'react';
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

/* The app kinds Headlamp has a details page for, each under a route named after the kind. */
const HEADLAMP_PAGES = new Set([
  'Deployment',
  'StatefulSet',
  'DaemonSet',
  'Job',
  'CronJob',
  'ReplicaSet',
  'Pod',
]);

/** An app's name, linked to its page in Headlamp where Headlamp has one. */
export function AppLink({ app, children }: { app: AppRef; children: ReactNode }) {
  if (!HEADLAMP_PAGES.has(app.kind)) {
    return <>{children}</>;
  }
  return (
    <HeadlampLink routeName={app.kind} params={{ namespace: app.namespace, name: app.name }}>
      {children}
    </HeadlampLink>
  );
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
