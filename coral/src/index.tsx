import {
  registerDetailsViewSection,
  registerPluginSettings,
  registerRoute,
  registerSidebarEntry,
} from '@kinvolk/headlamp-plugin/lib';
import { WORKLOAD_KINDS } from './apps';
import { MonitoringPage } from './MonitoringPage';
import { RecommendationList } from './RecommendationList';
import { SecurityPage } from './SecurityPage';
import { PLUGIN_NAME, SettingsView } from './settings';
import { WorkloadSection } from './WorkloadSection';

registerSidebarEntry({
  parent: null,
  name: 'coral',
  label: 'Zoorik',
  url: '/coral',
  icon: 'mdi:chart-timeline-variant',
});

/* Each page: its sidebar entry, its path, and its route's name, which Headlamp shows as the tab title. */
const PAGES = [
  {
    sidebar: 'coral-optimization',
    label: 'Workload optimization',
    title: 'Zoorik workload optimization',
    path: '/coral',
    page: RecommendationList,
  },
  {
    sidebar: 'coral-monitoring',
    label: 'Monitoring',
    title: 'Zoorik monitoring',
    path: '/coral/monitoring',
    page: MonitoringPage,
  },
  {
    sidebar: 'coral-security',
    label: 'Security',
    title: 'Zoorik security',
    path: '/coral/security',
    page: SecurityPage,
  },
];

for (const { sidebar, label, title, path, page: Page } of PAGES) {
  registerSidebarEntry({ parent: 'coral', name: sidebar, label, url: path });
  registerRoute({ path, sidebar, name: title, exact: true, component: () => <Page /> });
}

registerDetailsViewSection(({ resource }) => {
  if (!resource || !WORKLOAD_KINDS.has(resource.kind)) {
    return null;
  }
  return <WorkloadSection resource={resource} />;
});

registerPluginSettings(PLUGIN_NAME, SettingsView, true);
