import { ConfigStore, K8s, PluginSettingsDetailsProps } from '@kinvolk/headlamp-plugin/lib';
import { Box, TextField, Typography } from '@mui/material';
import { parseZoorikLink, savedCluster, settingHelp, Settings } from './links';

/* The plugin's one setting, kept by Headlamp under the plugin's package name. */

export const PLUGIN_NAME = 'coral';

const useSettings = new ConfigStore<Settings>(PLUGIN_NAME).useConfig();

/** The Zoorik cluster saved for the Headlamp cluster in view, if any. */
export function useZoorikCluster() {
  return savedCluster(useSettings(), K8s.useCluster());
}

export function SettingsView({ data, onDataChange }: PluginSettingsDetailsProps) {
  const clusters = Object.keys(K8s.useClustersConf() ?? {}).sort();
  const saved = (data as Settings | undefined)?.clusters ?? {};

  return (
    <Box display="flex" flexDirection="column" gap={2} maxWidth={720}>
      <Typography>
        For each cluster, paste its address from Zoorik, or its cluster ID, so links open that
        cluster in Zoorik.
      </Typography>
      {clusters.map(cluster => {
        const pasted = saved[cluster] ?? '';
        return (
          <TextField
            key={cluster}
            label={cluster}
            value={pasted}
            placeholder="Cluster address or ID"
            error={pasted.trim() !== '' && !parseZoorikLink(pasted)}
            helperText={settingHelp(pasted)}
            onChange={event =>
              onDataChange?.({ clusters: { ...saved, [cluster]: event.target.value } })
            }
            fullWidth
          />
        );
      })}
    </Box>
  );
}
