# Roadmap

What is left to do, by theme, the most wanted first. What is done is described in `docs/manual.md` and
`docs/how-it-works.md`, and its history is in git.

## Release

- Publish the npm package `trace-diagrams` (`npm publish`, the owner's to do).
- The VS Code extension (`vscode/`): try it inside VS Code itself (it was checked in Chromium only), then put it on
  the Marketplace (`npm run build:vscode`, then `vsce package`).
- The pictures of how it works (`docs/how-it-works.md`) were last drawn at the first step of the December plan; drawn
  again, they would take some held-out diagrams as the clearest examples (the tool looks at every diagram under
  `examples/`): decide whether the held-out set is left out, then draw them again.

## Next (wanted by the owner)

1. **User journeys, design B**: screens as wireframes with links leaving from their buttons (built like tables).
   Left in design A: a long link going back can zigzag when its route is rebuilt (going down).
2. **A smarter automatic layout** (the owner: rather than recommend hints, find them). Target: close the gap between
   each held-out diagram and its `full/` version. A placement solver (an exact model of positions, given ELK's order)
   stays an idea for later (the owner: not now).
3. **One language, fewer names**: named gathered sets (`[gather tokens]`) and `[apart]`, only if a real diagram needs
   them.

## Layout quality: open problems

- Where Mermaid's drawing scores clearer than Trace's (`npm run metrics`): bigbank-deployment, unifi-home-vlans,
  otel-collector-deployments (held-out diagrams: look into them only to find a cause, and say so).
- The stress gallery's last two faults: a hub whose 36px side has no room for one more end (in-and-out, 12) and a
  span box whose links ELK sends from one point (mix-network, 9).
- A bridge between rows (a firewall on a horizontal border while the diagram flows right).
- The per-zone layout gives up when even the margin route is blocked; a short jogged stub would let more through.
- Links along a zone border: Kafka in the flat layout, the margin stub in zero trust, a `[join]` link in the full
  event-driven orders.
- A link label crossed by a link through a narrow gap (office network, full: backup to NAS).
- Dense publish/subscribe and log fan-ins stay tangled even with rows (event-driven orders, security operations); a
  bus joined zone by zone exists, but no held-out diagram takes it yet (a zone's line must run clear of the other
  zones on its way to the bus).
- Lanes (a row or column holding a zone) still force the per-zone layout, since compound cannot draw them.
- Boxes linked across a gap between zones lined up, so the links drop straight and the gap closes (the owner liked the
  mock-up of the hybrid case: 114px shorter); and AWS's 63px above its VPC, more than its title needs.
- The OpenTelemetry held-out diagram stays busy (one node used by most of the diagram, no zones in the source).
- The hub case is busy: Orders' links cross inside the zone, the login links run round the whole drawing.
- Members of a gathered set in several columns of a zone reach its line round each other (hub: Search, Catalog).
- ELK sometimes puts a label below a horizontal link.
- `layoutOnce` hands over the ends of links to a zone on the inner edge of the zone's padding; later steps put them
  on the border, so no drawing shows it.

## Features, smaller

- Rails: taps routed round the nodes in their way (today they cross and warn); labels on the bus; several rails
  on one side, or between two parts of the diagram; the rail's nodes level with their main source.
- `align` across stacks in different zones with a bridge between.
- Links to zones: a link from a zone to something inside it makes the layout fall back; `mark` takes no links from
  zones; `[span]` ignores a node beside a column of zones; side zones refuse links to zones.
- Side zones: a bus along the gutter for many collectors; an `[agent]` dot on nodes.
- Gathering: links with different labels gathered under one line.
- `mark` for only the links with a given label (`mark idp : validate token`).
- Sequence diagrams: activation bars, the participants repeated at the bottom of a long diagram, numbering,
  `create` and `destroy`; a message across several lifelines passes over the ones between.
- Tables: a table inside a row or column of nodes loses the row-level attachment; a table read from SQL.
- Logos: a way to bring your own (Oracle has none).

## Engineering

- Speed on large diagrams, pretty first (the owner: not a goal in itself, only reasonable in time and resources): the
  full GitLab component diagram (about 80 links) to measure again; some fuzzed diagrams of 18 boxes take 50 to 85s.
  What is left is ELK itself (up to 16 different graphs per diagram, one per way of placing the zones tried) and the
  number of tries (what each try is worth, measured).
- The showcase and features pages draw on the page; the playground's Web Worker would keep them responsive.
- Simplify the layouts: make the per-zone layout as good as the flat one where both are valid, then drop the flat
  layout and `straightenSpans`.
- Playground: share a diagram by link, syntax highlighting.
