import { appKey, AppRef } from './apps';

/*
 * Links into Zoorik. The plugin cannot learn a cluster's Zoorik id from the cluster, so the user pastes
 * the cluster's Zoorik link (or its id) once per Headlamp cluster in the plugin's settings.
 */

export const ZOORIK_HOME = 'https://app.zoorik.com';
const CONSOLE_BASE = `${ZOORIK_HOME}/coral`;
const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const BARE_ID = new RegExp(`^${ID}$`, 'i');
const CLUSTER_PATH = new RegExp(`^(.*)/clusters/(${ID})(?:/|$)`, 'i');

/** The plugin's one setting: each Headlamp cluster's pasted Zoorik link, by Headlamp cluster name. */
export interface Settings {
  clusters?: Record<string, string>;
}

/** A cluster in Zoorik: the console's address and the cluster's id there. */
export interface ZoorikCluster {
  base: string;
  clusterId: string;
}

function zoorikHost(hostname: string): boolean {
  return hostname === 'zoorik.com' || hostname.endsWith('.zoorik.com');
}

/**
 * A pasted cluster link (https://app.zoorik.com/coral/clusters/<id>/...) or a bare cluster id, read
 * into the console's address and the id. Anything else, or a link to a host outside zoorik.com, is
 * undefined.
 */
export function parseZoorikLink(pasted?: string | null): ZoorikCluster | undefined {
  const text = (pasted ?? '').trim();
  if (BARE_ID.test(text)) {
    return { base: CONSOLE_BASE, clusterId: text.toLowerCase() };
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  const match = CLUSTER_PATH.exec(url.pathname);
  if (url.protocol !== 'https:' || !zoorikHost(url.hostname) || !match) {
    return undefined;
  }
  return { base: `${url.origin}${match[1]}`, clusterId: match[2].toLowerCase() };
}

/** What the setting says under a pasted value. */
export function settingHelp(pasted: string): string {
  if (pasted.trim() === '') {
    return 'Without it, links open Zoorik’s home page.';
  }
  const cluster = parseZoorikLink(pasted);
  return cluster
    ? `Opens cluster ${cluster.clusterId} in Zoorik.`
    : 'Not a Zoorik cluster address or ID.';
}

/** The Zoorik cluster saved for a Headlamp cluster, if its link reads. */
export function savedCluster(settings?: Settings | null, cluster?: string | null) {
  return cluster ? parseZoorikLink(settings?.clusters?.[cluster]) : undefined;
}

export type Page =
  | 'savings'
  | 'optimization'
  | 'vulnerabilities'
  | 'risks'
  | 'threats'
  | 'contained'
  | 'blocking';

export const PAGE_WORDS: Record<Page, string> = {
  savings: 'Savings',
  optimization: 'Optimization',
  vulnerabilities: 'Vulnerabilities',
  risks: 'Risky settings',
  threats: 'Threats',
  contained: 'Threats',
  blocking: 'Blocking',
};

function search(query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([name, value]) => value && params.set(name, value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** A page of one cluster in Zoorik, for the cluster or for one app on it; threats are cluster-wide. */
export function pageHref(cluster: ZoorikCluster, page: Page, app?: AppRef): string {
  const root = `${cluster.base}/clusters/${encodeURIComponent(cluster.clusterId)}`;
  const key = app ? appKey(app) : undefined;
  switch (page) {
    case 'savings':
      return `${root}/impact`;
    case 'optimization':
      return key ? `${root}/workloads/detail${search({ workload: key })}` : `${root}/workloads`;
    case 'vulnerabilities':
      return key
        ? `${root}/guard/vulnerabilities/app${search({ app: key })}`
        : `${root}/guard/vulnerabilities`;
    case 'risks':
      return `${root}/guard/risks${search(key ? { tab: 'apps', app: key } : {})}`;
    case 'threats':
      return `${root}/guard/threats`;
    case 'contained':
    case 'blocking':
      return `${root}/guard/threats${search({ tab: page })}`;
  }
}

export interface Action {
  label: string;
  href: string;
}

/**
 * The links a view offers. Without a saved cluster every page would open the same place, so the view
 * offers one link to Zoorik instead.
 */
export function actions(cluster: ZoorikCluster | undefined, pages: Page[], app?: AppRef): Action[] {
  if (!cluster) {
    return [{ label: 'Open Zoorik', href: ZOORIK_HOME }];
  }
  return pages.map(page => ({ label: PAGE_WORDS[page], href: pageHref(cluster, page, app) }));
}
