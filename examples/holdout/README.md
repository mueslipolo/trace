# Held-out diagrams

Real diagrams from public sources (C4 samples, documentation, reference architectures, homelab networks), written in Trace **as a user would write them first: no layout
help** (no rows, columns, align, span or side zones). They are never used to tune the layout rules: a rule is
generic when it improves the showcase cases without making these worse (`npm run metrics`).

Every `<name>.trace` has a `<name>.mmd` next to it, its Mermaid version: the original for diagrams that came
from Mermaid (converted with `tools/mermaid-to-trace.js`, untouched since), a flowchart written from the same
nodes and links for the C4 ones. `npm run build:compare` draws both side by side in `dist/compare.html`.

`full/<name>.trace` is the same diagram written the way a skilled user would, with every feature that helps (icons,
rows and columns, span, mark, join...): same nodes, links and labels. The comparison page shows it between the plain
version and Mermaid. It is never measured (`npm run metrics` reads only this folder's top level) and may be
reworked freely; the plain version may not.

Some are written for Trace instead, modelled on common real-world setups (the owner asked for realistic
infrastructure diagrams rather than resource maps found online). They follow the same rule, made checkable: each
is written as an engineer would first sketch it, checked only for errors, and committed before it is drawn even
once; from then on it is never changed to suit the engine (git history shows the first draft). Their Mermaid
version is generated from the same model with `tools/trace-to-mermaid.js`.

Added in November 2026, when the set had steered many decisions (CLAUDE.md: the held-out set grows when it starts to
steer them): five diagrams from the Kubernetes documentation and four from its enhancement proposals, converted and
committed before being drawn.

Grown again in December 2026 (plan step 10), from 36 to 59: eleven from the GitLab documentation, seven from the
OpenTelemetry documentation and blog, two from the Kubernetes documentation and blog, two Kubernetes enhancement
proposals and one from the Linkerd blog, chosen among every Mermaid flowchart of those sources for being
architecture, deployment or network diagrams (decision flows and straight lines left out, but for Linkerd's protocol
detection, a network flow). Each `.mmd` is the block as published; each `.trace` is the converter's output, checked
only by the parser and committed before being drawn. The converter learnt what these sources write: accessible titles and
descriptions (left out), entity codes, markdown strings, `\n` breaks, a quoted label with no spaces round it, a link
going on to the next line, a link to a subgraph named by its title only.

When adding one: take a real diagram from a public source with a permissive licence, keep its nodes, links and
labels, note the source and licence on the first line, and do not change it afterwards to suit the engine.

| File | Source | Licence |
|---|---|---|
| bigbank-context, bigbank-container, bigbank-components, bigbank-deployment, message-bus, techtribes, enterprise-context | C4-PlantUML samples (github.com/plantuml-stdlib/C4-PlantUML, `samples/`) | MIT |
| online-boutique | Google Cloud Online Boutique architecture (github.com/GoogleCloudPlatform/microservices-demo) | Apache 2.0 |
| mermaid-groups, mermaid-fan-in | Mermaid documentation, syntax/architecture.md (github.com/mermaid-js/mermaid) | MIT |
| k8s-ingress, k8s-ingress-fanout | Kubernetes documentation, concepts/services-networking/ingress.md (github.com/kubernetes/website) | CC BY 4.0 |
| gitlab-simple, gitlab-http-fetch, gitlab-ssh-fetch | GitLab documentation, doc/development/architecture.md (gitlab.com/gitlab-org/gitlab) | CC BY-SA 4.0 |
| otel-services, otel-telemetry | OpenTelemetry demo documentation, docs/demo/architecture.md (github.com/open-telemetry/opentelemetry.io) | CC BY 4.0 |
| eshop | .NET eShop reference application (github.com/dotnet/eShop, README, `img/eshop_architecture.png`) | MIT |
| eshop-containers | eShopOnContainers (github.com/dotnet-architecture/eShopOnContainers, README, `img/eShopOnContainers-architecture.png`); two arrows into Identity that come from nowhere left out | MIT |
| unifi-home-vlans | romvek/home-network-diagram (github.com/romvek/home-network-diagram, `diagrams/network.mmd`); converted, false nodes from links to subgraphs removed, emoji as icons | MIT (stated in its README; the repository has no LICENSE file) |
| proxmox-homelab-vlans | idrisschen/homelab (github.com/idrisschen/homelab, README, first Mermaid diagram); converted, same hand edits | MIT |
| k8s-socks5-proxy, k8s-metrics-pipeline, k8s-hpa, k8s-log-pipeline, k8s-trace-pipeline | Kubernetes documentation (github.com/kubernetes/website): tasks/extend-kubernetes/socks5-proxy-access-api.md, tasks/debug/debug-cluster/resource-metrics-pipeline.md (the empty box Mermaid uses as a spacer left out), concepts/workloads/autoscaling/horizontal-pod-autoscale.md, concepts/cluster-administration/observability.md (third and fourth diagrams) | CC BY 4.0 |
| kep-composite-podgroup, kep-gang-scheduling, kep-dra-admin-access, kep-constrained-impersonation | Kubernetes enhancement proposals (github.com/kubernetes/enhancements, keps/): sig-scheduling/6012, sig-scheduling/4671, sig-auth/5018, sig-auth/5284 | Apache 2.0 |
| gitlab-geo-sites, gitlab-shell-fleet, gitaly-clients, registry-geo, dedicated-geo-migration, internal-analytics, as-if-jh-pipeline, autodevops-v2-chart, runner-node-segregation, runner-manager-pod, aws-hybrid-lb | GitLab documentation (gitlab.com/gitlab-org/gitlab, `doc/`): development/geo.md, development/gitlab_shell/_index.md, administration/gitaly/_index.md, administration/packages/container_registry_metadata_database.md, administration/dedicated/migrate_with_geo/process.md, development/internal_analytics/_index.md, development/pipelines/_index.md, topics/autodevops/upgrading_auto_deploy_dependencies.md, topics/runner_fleet_design_guides/gitlab_runner_manager_performance.md (two), install/aws/_index.md (each file's first line names the diagram) | CC BY-SA 4.0 |
| otel-agent-gateway, otel-tail-sampling, otel-opamp-hosts, otel-site-gateways, otel-collector-deployments, otel-agent-team, otel-dual-metrics | OpenTelemetry documentation and blog (github.com/open-telemetry/opentelemetry.io): docs/collector/deploy/other/agent-to-gateway (two), docs/guidance/blueprints/instrumenting-applications-and-processes-on-nonk8s-environments.md (two), docs/collector/architecture.md, blog/2026/agent-harness-genai-instrumentation, blog/2026/dual-dotnet-metrics-export-with-otlp-and-prometheus.md | CC BY 4.0 |
| k8s-topology-spread, k8s-scheduling-gates | Kubernetes documentation and blog (github.com/kubernetes/website): concepts/scheduling-eviction/topology-spread-constraints.md, blog/_posts/2022/pod-scheduling-readiness.md | CC BY 4.0 |
| kep-hugepages-reserved, kep-placement-decision | Kubernetes enhancement proposals (github.com/kubernetes/enhancements, keps/): sig-node/6252, sig-multicluster/5313 | Apache 2.0 |
| linkerd-protocol-detection | Linkerd blog (github.com/linkerd/website, linkerd.io/content/blog/2026/0209-protocol-detection) | Apache 2.0 |
| k8s-platform, office-network, event-driven-orders, security-operations, file-backup, multi-region-saas | Written for Trace, modelled on common production setups (see each file's first line); frozen at the first draft | this repository's licence |

Left out: the full GitLab component diagram from the same page (about 80 links). It draws, but takes over four
minutes to lay out, too slow for the metrics run; see the roadmap.
