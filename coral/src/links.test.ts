import { describe, expect, it } from 'vitest';
import {
  actions,
  pageHref,
  parseZoorikLink,
  savedCluster,
  settingHelp,
  ZOORIK_HOME,
} from './links';

const ID = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';
const prod = { base: 'https://app.zoorik.com', clusterId: ID };
const web = { namespace: 'shop', kind: 'Deployment', name: 'web' };

describe('parseZoorikLink', () => {
  it('reads a pasted cluster address, from any page of the cluster', () => {
    expect(parseZoorikLink(`https://app.zoorik.com/clusters/${ID}`)).toEqual(prod);
    expect(parseZoorikLink(`https://app.zoorik.com/clusters/${ID}/guard/risks?tab=apps`)).toEqual(
      prod
    );
    expect(parseZoorikLink(`  https://app.zoorik.com/clusters/${ID.toUpperCase()}/  `)).toEqual(
      prod
    );
  });

  it('reads a bare cluster id as a cluster on app.zoorik.com', () => {
    expect(parseZoorikLink(ID)).toEqual(prod);
    expect(parseZoorikLink(ID.toUpperCase())).toEqual(prod);
  });

  it('keeps another Zoorik host the address was pasted from', () => {
    expect(parseZoorikLink(`https://lab.zoorik.com/clusters/${ID}/impact`)).toEqual({
      base: 'https://lab.zoorik.com',
      clusterId: ID,
    });
  });

  it('refuses anything that is not a Zoorik cluster address', () => {
    expect(parseZoorikLink(`https://example.com/clusters/${ID}`)).toBeUndefined();
    expect(parseZoorikLink(`https://zoorik.com.evil.io/clusters/${ID}`)).toBeUndefined();
    expect(parseZoorikLink(`http://app.zoorik.com/clusters/${ID}`)).toBeUndefined();
    expect(parseZoorikLink(`https://app.zoorik.com/elsewhere/clusters/${ID}`)).toBeUndefined();
    expect(parseZoorikLink('https://app.zoorik.com/clusters/not-an-id')).toBeUndefined();
    expect(parseZoorikLink(`https://app.zoorik.com/clusters/${ID}x`)).toBeUndefined();
    expect(parseZoorikLink('https://app.zoorik.com/clusters')).toBeUndefined();
    expect(parseZoorikLink('just words')).toBeUndefined();
    expect(parseZoorikLink('')).toBeUndefined();
    expect(parseZoorikLink(undefined)).toBeUndefined();
  });
});

describe('savedCluster and settingHelp', () => {
  it('picks the link saved for the Headlamp cluster in view', () => {
    const settings = { clusters: { prod: ID, lab: 'nonsense' } };
    expect(savedCluster(settings, 'prod')).toEqual(prod);
    expect(savedCluster(settings, 'lab')).toBeUndefined();
    expect(savedCluster(settings, 'other')).toBeUndefined();
    expect(savedCluster(settings, null)).toBeUndefined();
    expect(savedCluster(undefined, 'prod')).toBeUndefined();
  });

  it('says what a pasted value does', () => {
    expect(settingHelp('')).toBe('Without it, links open Zoorik’s home page.');
    expect(settingHelp(ID)).toBe(`Opens cluster ${ID} in Zoorik.`);
    expect(settingHelp('nope')).toBe('Not a Zoorik cluster address or ID.');
  });
});

describe('pageHref', () => {
  const root = `https://app.zoorik.com/clusters/${ID}`;

  it('opens an app’s pages, its key encoded', () => {
    expect(pageHref(prod, 'optimization', web)).toBe(
      `${root}/workloads/detail?workload=shop%2FDeployment%2Fweb`
    );
    expect(pageHref(prod, 'vulnerabilities', web)).toBe(
      `${root}/guard/vulnerabilities/app?app=shop%2FDeployment%2Fweb`
    );
    expect(pageHref(prod, 'risks', web)).toBe(
      `${root}/guard/risks?tab=apps&app=shop%2FDeployment%2Fweb`
    );
  });

  it('opens the cluster’s pages', () => {
    expect(pageHref(prod, 'savings')).toBe(`${root}/impact`);
    expect(pageHref(prod, 'optimization')).toBe(`${root}/workloads`);
    expect(pageHref(prod, 'vulnerabilities')).toBe(`${root}/guard/vulnerabilities`);
    expect(pageHref(prod, 'risks')).toBe(`${root}/guard/risks`);
    expect(pageHref(prod, 'threats')).toBe(`${root}/guard/threats`);
    expect(pageHref(prod, 'contained')).toBe(`${root}/guard/threats?tab=contained`);
    expect(pageHref(prod, 'blocking')).toBe(`${root}/guard/threats?tab=blocking`);
  });

  it('opens threats cluster-wide, even from an app', () => {
    expect(pageHref(prod, 'threats', web)).toBe(`${root}/guard/threats`);
  });
});

describe('actions', () => {
  it('offers each page for a saved cluster', () => {
    expect(actions(prod, ['vulnerabilities', 'risks'], web)).toEqual([
      { label: 'Vulnerabilities', href: pageHref(prod, 'vulnerabilities', web) },
      { label: 'Risky settings', href: pageHref(prod, 'risks', web) },
    ]);
  });

  it('offers one link to Zoorik when no cluster is saved', () => {
    expect(actions(undefined, ['vulnerabilities', 'risks'], web)).toEqual([
      { label: 'Open Zoorik', href: ZOORIK_HOME },
    ]);
    expect(ZOORIK_HOME).toBe('https://app.zoorik.com');
  });
});
