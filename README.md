<p align="center">
  <img alt="Zoorik. Reduce cloud cost, autonomously." src=".github/brand/zoorik-reveal-tagline-banner-on-navy-960x240.gif" width="100%">
</p>

# Zoorik's plugins for Headlamp

[![Artifact Hub](https://img.shields.io/endpoint?url=https://artifacthub.io/badge/repository/zoorik-headlamp)](https://artifacthub.io/packages/search?repo=zoorik-headlamp)

Plugins for [Headlamp](https://headlamp.dev), the Kubernetes web UI, from Zoorik. This repository holds
plugins, not Headlamp itself.

## Zoorik

[`coral/`](coral) shows what [Zoorik](https://zoorik.com) does in your cluster, inside Headlamp:

- **Workload optimization**: each workload's CPU and memory requests next to the ones Zoorik
  recommends, whether Zoorik applies them or only recommends them (and why), and where the rollout
  stands.
- **Monitoring**: how full each node is, and each app's CPU and memory used against what it requests,
  with restarts and out-of-memory stops.
- **Security**: whether the threat sensor runs on every node, the images Zoorik patched, the pods it
  isolated during an attack, where blocking is on, and the network policies it wrote from real traffic.
- **Links into Zoorik** on each app and on the cluster, to its savings, optimization, vulnerabilities,
  risky settings and threats.

It needs the Zoorik agent in the cluster for Zoorik's views and metrics-server for usage. It reads with
your own Kubernetes permissions, changes nothing in the cluster and sends nothing anywhere: every action
happens in Zoorik. One setting, each cluster's address or ID in Zoorik, lets its links open that cluster.
[`coral/README.md`](coral/README.md) has the details.

## Build and install

You need Node.js 24 or later.

```sh
git clone https://github.com/getzoorik/headlamp.git
cd headlamp/coral
npm ci
npm run build
```

Headlamp loads a plugin from its plugins folder. Copy `dist/main.js` and `package.json` into a folder
named `coral` there, or run `npm run package` and extract the tarball into it. Headlamp's
[plugin documentation](https://headlamp.dev/docs/latest/development/plugins/) says where the folder is
for the desktop app and for Headlamp in a cluster.

## Contributing

Issues and pull requests are welcome. Our [contributing guide](https://github.com/getzoorik/.github/blob/main/CONTRIBUTING.md)
says how. Before you open a pull request, run the checks CI runs, in `coral/`:

```sh
npm ci
npm run lint
npm run tsc
npm test
npm run build
npm run package
```

## Security

Please report a vulnerability privately: use **Report a vulnerability** on this repository's
**Security** tab, or write to [founders@zoorik.com](mailto:founders@zoorik.com). Please do not open a
public issue. Our [security policy](https://github.com/getzoorik/.github/blob/main/SECURITY.md) has the
details.

## License

Apache-2.0, see [LICENSE](LICENSE). Copyright 2026 Zoorik Private Limited.

---

<p align="center"><sub><a href="https://zoorik.com">zoorik.com</a> · <a href="https://zoorik.com/docs">Docs</a> · <a href="https://zoorik.com/security">Security</a> · <a href="https://github.com/getzoorik">Zoorik on GitHub</a></sub></p>
<p align="center"><sub>The Zoorik name and logo belong to Zoorik Private Limited. Headlamp is a Kubernetes SIG UI project.</sub></p>
