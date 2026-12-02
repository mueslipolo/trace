# How Trace lays out a diagram

Pictures first: every picture below is drawn by the engine itself (`npm run build:docs`). In each step, what changed is in orange. Where the engine draws a diagram more than one way, it keeps the drawing with the lowest cost ([how the score works](how-scoring-works.md)).

## The journey

<table>
<tr><th>1. You write text</th><th>2. ELK places the parts</th><th>3. Trace tidies up</th></tr>
<tr>
<td valign="top">

```
title "CQRS with event sourcing"

client: Client
frame write "write side" [blue] {
  cmd: Command API
  agg: Order aggregate | validates rules
  store events: Event store | append only
}
bus: Event bus
frame read "read side" [green] {
  proj: Projector
  store view: Read model | denormalised
  query: Query API
}
…
```

</td>
<td valign="top"><img src="images/algo/overview-elk.png" alt="The diagram as ELK leaves it" width="100%"></td>
<td valign="top"><img src="images/algo/overview-end.png" alt="The finished drawing" width="100%"></td>
</tr>
</table>

<!-- source examples/cases/simple/cqrs.trace "Trace source of this diagram" -->
<details><summary>Trace source of this diagram</summary>

```
title "CQRS with event sourcing"

client: Client
frame write "write side" [blue] {
  cmd: Command API
  agg: Order aggregate | validates rules
  store events: Event store | append only
}
bus: Event bus
frame read "read side" [green] {
  proj: Projector
  store view: Read model | denormalised
  query: Query API
}
frame side "side effects" [purple] {
  mail: Email sender
  search: Search indexer
  bill: Invoicing
}

client -> cmd : place order
cmd -> agg
agg -> events : append OrderPlaced
events -> bus : publish
bus -> proj
proj -> view : update
query -> client : orders
query -> view : read
bus -> mail
bus -> search
bus -> bill
events -> agg [dashed] : rebuild state
```

</details>
<!-- /source -->

## Inside ELK

ELK (the Eclipse Layout Kernel, layered algorithm) does the first placement, in five phases:

<table>
<tr>
<th>1. Cycles broken</th>
<th>2. Layers</th>
<th>3. Order in each layer</th>
<th>4. Positions</th>
<th>5. Routes</th>
</tr>
<tr>
<td valign="top"><img src="images/algo/elk-1.png" alt="Cycles broken" width="100%"></td>
<td valign="top"><img src="images/algo/elk-2.png" alt="Layers" width="100%"></td>
<td valign="top"><img src="images/algo/elk-3.png" alt="Order in each layer" width="100%"></td>
<td valign="top"><img src="images/algo/elk-4.png" alt="Positions" width="100%"></td>
<td valign="top"><img src="images/algo/elk-5.png" alt="Routes" width="100%"></td>
</tr>
<tr>
<td valign="top"><sub>A link that closes a loop is turned round for the layout (its arrow is kept).</sub></td>
<td valign="top"><sub>Every node gets a column, in the order of the flow.</sub></td>
<td valign="top"><sub>Nodes in one column are reordered until links cross least.</sub></td>
<td valign="top"><sub>Nodes are placed so as many links as possible run straight.</sub></td>
<td valign="top"><sub>Links are drawn with right angles between the nodes.</sub></td>
</tr>
</table>

Before ELK, Trace sets the scene: sizes every node, and turns zones, rows and columns into nested boxes for it.

## Trace's tidy-up, step by step

After ELK, the drawing goes through these steps, in this order. Each step is sketched, then shown in a real diagram drawn by the engine.

<!-- step: centreParents -->
### 1. Parents over their children

With `tree`, each parent moves over the middle of its children.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/centreParents.sketch-before.png" alt="Parents over their children, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/centreParents.sketch-after.png" alt="Parents over their children, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/centreParents.before.png" alt="Parents over their children: before" width="100%"></td>
<td valign="top"><img src="images/algo/centreParents.after.png" alt="Parents over their children: after" width="100%"></td>
</tr>
</table>

<sub>From [Engineering organisation](#examples-cases-orgchart-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: placeOnConcentrators -->
### 2. Junctions inside zones

Five or more alike links from one zone meet one line inside it; each runs straight across to it.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/placeOnConcentrators.sketch-before.png" alt="Junctions inside zones, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/placeOnConcentrators.sketch-after.png" alt="Junctions inside zones, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/placeOnConcentrators.before.png" alt="Junctions inside zones: before" width="100%"></td>
<td valign="top"><img src="images/algo/placeOnConcentrators.after.png" alt="Junctions inside zones: after" width="100%"></td>
</tr>
</table>

<sub>From [Home network](#examples-cases-home-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: splitDecisions -->
### 3. Decisions part at the box

A question's yes and no leave from different sides.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/splitDecisions.sketch-before.png" alt="Decisions part at the box, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/splitDecisions.sketch-after.png" alt="Decisions part at the box, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/splitDecisions.before.png" alt="Decisions part at the box: before" width="100%"></td>
<td valign="top"><img src="images/algo/splitDecisions.after.png" alt="Decisions part at the box: after" width="100%"></td>
</tr>
</table>

<sub>From [DRA admin access](#examples-holdout-kep-dra-admin-access-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: spanSides -->
### 4. Side zones line up

A side zone stretches along the zones it serves; its nodes move level with their links.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/spanSides.sketch-before.png" alt="Side zones line up, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/spanSides.sketch-after.png" alt="Side zones line up, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/spanSides.before.png" alt="Side zones line up: before" width="100%"></td>
<td valign="top"><img src="images/algo/spanSides.after.png" alt="Side zones line up: after" width="100%"></td>
</tr>
</table>

<sub>From [Analytics platform, sources to dashboards](#examples-cases-data-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: alignTierColumns -->
### 5. Columns through the tiers

A box slides to share its centre with the box in the next tier, so the columns carry on.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/alignTierColumns.sketch-before.png" alt="Columns through the tiers, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/alignTierColumns.sketch-after.png" alt="Columns through the tiers, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/alignTierColumns.before.png" alt="Columns through the tiers: before" width="100%"></td>
<td valign="top"><img src="images/algo/alignTierColumns.after.png" alt="Columns through the tiers: after" width="100%"></td>
</tr>
</table>

<sub>From [Resource metrics pipeline](#examples-holdout-k8s-metrics-pipeline-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: alignJogs -->
### 6. Steps at one height

Links into one node take their step at the same height.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/alignJogs.sketch-before.png" alt="Steps at one height, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/alignJogs.sketch-after.png" alt="Steps at one height, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/alignJogs.before.png" alt="Steps at one height: before" width="100%"></td>
<td valign="top"><img src="images/algo/alignJogs.after.png" alt="Steps at one height: after" width="100%"></td>
</tr>
</table>

<sub>From [Job states](#examples-playground-job-states-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: simplifySnakes -->
### 7. No snakes

A link that zigzags more than it needs takes the shorter route.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/simplifySnakes.sketch-before.png" alt="No snakes, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/simplifySnakes.sketch-after.png" alt="No snakes, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/simplifySnakes.before.png" alt="No snakes: before" width="100%"></td>
<td valign="top"><img src="images/algo/simplifySnakes.after.png" alt="No snakes: after" width="100%"></td>
</tr>
</table>

<sub>From [eShop reference application](#examples-holdout-eshop-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: mergeHubs -->
### 8. Gathered links

Five or more alike links into one node (`gather N` changes the number) become one bus, the label written once.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/mergeHubs.sketch-before.png" alt="Gathered links, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/mergeHubs.sketch-after.png" alt="Gathered links, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/mergeHubs.before.png" alt="Gathered links: before" width="100%"></td>
<td valign="top"><img src="images/algo/mergeHubs.after.png" alt="Gathered links: after" width="100%"></td>
</tr>
</table>

<sub>From [Build graph of a monorepo](#examples-cases-monorepo-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: rerouteBlocked -->
### 9. Around, never through

A link through or along a node, or on top of another link, is routed again on a grid; a link held off its way by others gets it back, and they go round it.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/rerouteBlocked.sketch-before.png" alt="Around, never through, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/rerouteBlocked.sketch-after.png" alt="Around, never through, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/rerouteBlocked.before.png" alt="Around, never through: before" width="100%"></td>
<td valign="top"><img src="images/algo/rerouteBlocked.after.png" alt="Around, never through: after" width="100%"></td>
</tr>
</table>

<sub>From [Resource metrics pipeline](#examples-holdout-k8s-metrics-pipeline-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: straightenSmallJogs -->
### 10. Small steps removed

A step of a few pixels is not worth a bend: the end slides and the link is straight.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/straightenSmallJogs.sketch-before.png" alt="Small steps removed, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/straightenSmallJogs.sketch-after.png" alt="Small steps removed, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/straightenSmallJogs.before.png" alt="Small steps removed: before" width="100%"></td>
<td valign="top"><img src="images/algo/straightenSmallJogs.after.png" alt="Small steps removed: after" width="100%"></td>
</tr>
</table>

<sub>From [CQRS with event sourcing](#examples-cases-simple-cqrs-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: reorderEnds -->
### 11. Ends that do not cross

Links leaving one side of a node take the order that crosses least.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/reorderEnds.sketch-before.png" alt="Ends that do not cross, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/reorderEnds.sketch-after.png" alt="Ends that do not cross, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/reorderEnds.before.png" alt="Ends that do not cross: before" width="100%"></td>
<td valign="top"><img src="images/algo/reorderEnds.after.png" alt="Ends that do not cross: after" width="100%"></td>
</tr>
</table>

<sub>From [GitLab, simplified components](#examples-holdout-gitlab-simple-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: spreadEnds -->
### 12. Arrowheads apart

Ends on one side of a node are pushed apart, in the order their links go.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/spreadEnds.sketch-before.png" alt="Arrowheads apart, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/spreadEnds.sketch-after.png" alt="Arrowheads apart, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/spreadEnds.before.png" alt="Arrowheads apart: before" width="100%"></td>
<td valign="top"><img src="images/algo/spreadEnds.after.png" alt="Arrowheads apart: after" width="100%"></td>
</tr>
</table>

<sub>From [Network boundaries](#examples-playground-network-boundaries-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: separateParallels -->
### 13. Parallel links apart

Two links running side by side too close are pulled apart.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/separateParallels.sketch-before.png" alt="Parallel links apart, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/separateParallels.sketch-after.png" alt="Parallel links apart, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/separateParallels.before.png" alt="Parallel links apart: before" width="100%"></td>
<td valign="top"><img src="images/algo/separateParallels.after.png" alt="Parallel links apart: after" width="100%"></td>
</tr>
</table>

<sub>From [Payment lifecycle](#examples-cases-payment-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: uncrossSteps -->
### 14. Steps swapped

Two links that cross twice swap their steps and cross no more.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/uncrossSteps.sketch-before.png" alt="Steps swapped, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/uncrossSteps.sketch-after.png" alt="Steps swapped, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/uncrossSteps.before.png" alt="Steps swapped: before" width="100%"></td>
<td valign="top"><img src="images/algo/uncrossSteps.after.png" alt="Steps swapped: after" width="100%"></td>
</tr>
</table>

<sub>From [Payment lifecycle](#examples-cases-payment-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: resolveOverlaps -->
### 15. Nothing on top

Links still lying on top of each other are separated.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/resolveOverlaps.sketch-before.png" alt="Nothing on top, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/resolveOverlaps.sketch-after.png" alt="Nothing on top, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/resolveOverlaps.before.png" alt="Nothing on top: before" width="100%"></td>
<td valign="top"><img src="images/algo/resolveOverlaps.after.png" alt="Nothing on top: after" width="100%"></td>
</tr>
</table>

<sub>From [Zero-trust access to internal apps](#examples-cases-simple-zerotrust-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: slideToStraighten -->
### 16. Nodes slide to their links

A node whose links all arrive with a short step slides so they arrive straight.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/slideToStraighten.sketch-before.png" alt="Nodes slide to their links, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/slideToStraighten.sketch-after.png" alt="Nodes slide to their links, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/slideToStraighten.before.png" alt="Nodes slide to their links: before" width="100%"></td>
<td valign="top"><img src="images/algo/slideToStraighten.after.png" alt="Nodes slide to their links: after" width="100%"></td>
</tr>
</table>

<sub>From [Resource metrics pipeline](#examples-holdout-k8s-metrics-pipeline-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: rerouteSiblings -->
### 17. A second look

A link crossing a sibling of its own node is routed again, kept only if it crosses less.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/rerouteSiblings.sketch-before.png" alt="A second look, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/rerouteSiblings.sketch-after.png" alt="A second look, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/rerouteSiblings.before.png" alt="A second look: before" width="100%"></td>
<td valign="top"><img src="images/algo/rerouteSiblings.after.png" alt="A second look: after" width="100%"></td>
</tr>
</table>

<sub>From [CQRS with event sourcing](#examples-cases-cqrs-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: squareUp -->
### 18. Square

Every stretch is made exactly horizontal or vertical.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/squareUp.sketch-before.png" alt="Square, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/squareUp.sketch-after.png" alt="Square, sketched: after" width="100%"></td>
</tr>
</table>

<sub>No diagram in `examples/` shows it visibly at the moment.</sub>

<!-- step: sameSizeLines -->
### 19. Lined-up boxes the same size

Boxes side by side take the height of the tallest, boxes one above the other the width of the widest.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/sameSizeLines.sketch-before.png" alt="Lined-up boxes the same size, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/sameSizeLines.sketch-after.png" alt="Lined-up boxes the same size, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/sameSizeLines.before.png" alt="Lined-up boxes the same size: before" width="100%"></td>
<td valign="top"><img src="images/algo/sameSizeLines.after.png" alt="Lined-up boxes the same size: after" width="100%"></td>
</tr>
</table>

<sub>From [Sources, storage and output](#examples-holdout-mermaid-groups-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: rerouteCurves -->
### 20. Curves round the tables

In a data model, a curve through a table goes round it; references to one key share a short straight stretch before it and part from it smoothly, as tracks at a switch; every curve comes into its row level; a column pointing into its own table is a bracket on its freer side.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/rerouteCurves.sketch-before.png" alt="Curves round the tables, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/rerouteCurves.sketch-after.png" alt="Curves round the tables, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/rerouteCurves.before.png" alt="Curves round the tables: before" width="100%"></td>
<td valign="top"><img src="images/algo/rerouteCurves.after.png" alt="Curves round the tables: after" width="100%"></td>
</tr>
</table>

<sub>From [Orders data model](#examples-playground-data-model-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: placeLabels -->
### 21. Labels placed

Each label goes beside its link where it covers nothing; with no room there, on its link, turned along it, or as a number listed under the drawing.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/placeLabels.sketch-before.png" alt="Labels placed, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/placeLabels.sketch-after.png" alt="Labels placed, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/placeLabels.before.png" alt="Labels placed: before" width="100%"></td>
<td valign="top"><img src="images/algo/placeLabels.after.png" alt="Labels placed: after" width="100%"></td>
</tr>
</table>

<sub>From [SOCKS5 proxy to the Kubernetes API](#examples-holdout-k8s-socks5-proxy-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: roomForTitles -->
### 22. Room for titles

A link through the title corner slides along its box; failing that, the zone grows a band for its title; when nothing makes room, the title turns up the zone's side.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/roomForTitles.sketch-before.png" alt="Room for titles, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/roomForTitles.sketch-after.png" alt="Room for titles, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/roomForTitles.before.png" alt="Room for titles: before" width="100%"></td>
<td valign="top"><img src="images/algo/roomForTitles.after.png" alt="Room for titles: after" width="100%"></td>
</tr>
</table>

<sub>From [HorizontalPodAutoscaler](#examples-holdout-k8s-hpa-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: alignTitleEdges -->
### 23. Titles in line

Zones side by side put their titles on the same edge.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/alignTitleEdges.sketch-before.png" alt="Titles in line, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/alignTitleEdges.sketch-after.png" alt="Titles in line, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/alignTitleEdges.before.png" alt="Titles in line: before" width="100%"></td>
<td valign="top"><img src="images/algo/alignTitleEdges.after.png" alt="Titles in line: after" width="100%"></td>
</tr>
</table>

<sub>From [Network boundaries](#examples-playground-network-boundaries-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: sameTitleCorners -->
### 24. Titles alike at each depth

The zones at one depth of nesting take the same orientation and place: one corner for all, else all turned up the side.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/sameTitleCorners.sketch-before.png" alt="Titles alike at each depth, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/sameTitleCorners.sketch-after.png" alt="Titles alike at each depth, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/sameTitleCorners.before.png" alt="Titles alike at each depth: before" width="100%"></td>
<td valign="top"><img src="images/algo/sameTitleCorners.after.png" alt="Titles alike at each depth: after" width="100%"></td>
</tr>
</table>

<sub>From [OpenTelemetry demo: telemetry data flow](#examples-holdout-otel-telemetry-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: fitCanvas -->
### 25. Cut to size

The drawing is cut to what it holds, with a margin.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/fitCanvas.sketch-before.png" alt="Cut to size, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/fitCanvas.sketch-after.png" alt="Cut to size, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/fitCanvas.before.png" alt="Cut to size: before" width="100%"></td>
<td valign="top"><img src="images/algo/fitCanvas.after.png" alt="Cut to size: after" width="100%"></td>
</tr>
</table>

<sub>From [Ingress: one service](#examples-holdout-k8s-ingress-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

## The diagrams used

<a id="examples-cases-data-trace"></a>
**Analytics platform, sources to dashboards** (`examples/cases/data.trace`)

<!-- source examples/cases/data.trace -->
<details><summary>Trace source</summary>

```
title "Analytics platform, sources to dashboards"

column "sources" {
  store app [database]: App Postgres
  logs [mouse-pointer-click]: Clickstream | via Kafka
  saas [cloud]: SaaS tools | Salesforce, Stripe, Zendesk
}

column "ingestion" {
  debezium [database-zap]: Debezium | CDC
  flink [waves]: Flink | streaming
  fivetran [refresh-cw]: Fivetran | hourly syncs
}

frame lake "lakehouse, Iceberg on S3" [blue] {
  store bronze [span]: bronze | raw, append-only
  store silver: silver | cleaned, deduplicated
  store gold [span]: gold | business marts
}

column "consumers" {
  bi [chart]: BI dashboards | Looker
  ml [brain]: ML features | Feast
  rev [send]: Reverse ETL | to CRM
}

frame ops "orchestration and quality" [grey side span] {
  airflow [muted calendar-clock]: Airflow | schedules dbt runs
  dq [list-checks]: Data quality checks | Great Expectations
  alert [bad bell]: Alert data on-call
}

app -> debezium
logs -> flink
saas -> fivetran
debezium -> bronze
flink -> bronze
fivetran -> bronze
bronze -> silver : dbt
silver -> gold : dbt
gold -> bi
gold -> ml
gold -> rev
silver -> dq
dq -> alert [bad] : fail
airflow --> silver [muted]
airflow --> gold [muted]
```

</details>
<!-- /source -->

<a id="examples-cases-monorepo-trace"></a>
**Build graph of a monorepo** (`examples/cases/monorepo.trace`)

<!-- source examples/cases/monorepo.trace -->
<details><summary>Trace source</summary>

```
title "Build graph of a monorepo"
gather 4

app-web [globe]: app-web
app-mobile [smartphone]: app-mobile
app-admin [shield]: app-admin
ui [palette]: ui-kit
forms [list-checks]: forms
charts [chart-bar]: charts
auth [key]: auth-client
api [api]: api-client
http [arrow-right-left]: http
logger [file-text]: logger
config [settings]: config
types [code]: types
utils [wrench]: utils

app-web -> ui
app-web -> forms
app-web -> charts
app-web -> auth
app-mobile -> ui
app-mobile -> auth
app-mobile -> api
app-admin -> ui
app-admin -> forms
app-admin -> charts
app-admin -> api
ui -> utils
ui -> types
forms -> ui
forms -> utils
charts -> utils
charts -> types
auth -> api
auth -> logger
api -> http
api -> types
http -> logger
http -> config
logger -> config
logger -> utils

mark utils "depends on utils"
mark types "depends on types"
```

</details>
<!-- /source -->

<a id="examples-cases-simple-cqrs-trace"></a>
**CQRS with event sourcing** (`examples/cases/simple/cqrs.trace`)

<!-- source examples/cases/simple/cqrs.trace -->
<details><summary>Trace source</summary>

```
title "CQRS with event sourcing"

client: Client
frame write "write side" [blue] {
  cmd: Command API
  agg: Order aggregate | validates rules
  store events: Event store | append only
}
bus: Event bus
frame read "read side" [green] {
  proj: Projector
  store view: Read model | denormalised
  query: Query API
}
frame side "side effects" [purple] {
  mail: Email sender
  search: Search indexer
  bill: Invoicing
}

client -> cmd : place order
cmd -> agg
agg -> events : append OrderPlaced
events -> bus : publish
bus -> proj
proj -> view : update
query -> client : orders
query -> view : read
bus -> mail
bus -> search
bus -> bill
events -> agg [dashed] : rebuild state
```

</details>
<!-- /source -->

<a id="examples-cases-cqrs-trace"></a>
**CQRS with event sourcing** (`examples/cases/cqrs.trace`)

<!-- source examples/cases/cqrs.trace -->
<details><summary>Trace source</summary>

```
title "CQRS with event sourcing"

client [user]: Client
frame write "write side" [blue] {
  cmd [terminal]: Command API
  agg [box]: Order aggregate | validates rules
  store events [database]: Event store | append only
}
bus [arrow-right-left]: Event bus
frame read "read side" [green] {
  proj [wand-sparkles]: Projector
  store view [database]: Read model | denormalised
  query [search]: Query API
}
frame side "side effects" [purple] {
  mail [mail]: Email sender
  search [search]: Search indexer
  bill [credit-card]: Invoicing
}

client -> cmd : place order
cmd -> agg
agg -> events : append OrderPlaced
events -> bus : publish
bus -> proj
proj -> view : update
client <- query : orders
query -> view : read
bus -> mail
bus -> search
bus -> bill
agg <- events [dashed] : rebuild state
```

</details>
<!-- /source -->

<a id="examples-holdout-kep-dra-admin-access-trace"></a>
**DRA admin access** (`examples/holdout/kep-dra-admin-access.trace`)

<!-- source examples/holdout/kep-dra-admin-access.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from kubernetes/enhancements, keps/sig-auth/5018-dra-adminaccess/README.md (Apache 2.0); original in kep-dra-admin-access.mmd
title "DRA admin access"
direction down

AA: Pod needs ResourceClaim for ResourceClaimTemplate
ask AB: adminAccess: true?
A: Request to API server to Create/Update ResourceClaim or ResourceClaimTemplate
ask AC: feature enabled?
AY: refuse to create ResourceClaim, Pod remains pending
ask B: adminAccess: true and feature enabled?
E: Request Allowed
D: Check Namespace Label
F: Request Rejected
G: Resource Created/Updated
H: Kubernetes Scheduler evaluates ResourceClaim
I: Skip allocation checks; Device is not allocated
J: Proceed with standard allocation checks
K: kubelet asks DRA driver to prepare the ResourceClaim
L: DRA driver reads full ResourceClaim
M: DRA driver may grant additional permissions for devices with admin access

AA -> AB
AB -> A : No
AB -> AC : Yes
AC -> AY : No
AC -> A : Yes
A -> B
B -> E : No
B -> D : Yes
D -> E : Label Present
D -> F : No Label
E -> G
G -> H
H -> I : Admin Access Devices
H -> J : Standard Claims
J -> K
I -> K
K -> L
L -> M
```

</details>
<!-- /source -->

<a id="examples-cases-orgchart-trace"></a>
**Engineering organisation** (`examples/cases/orgchart.trace`)

<!-- source examples/cases/orgchart.trace -->
<details><summary>Trace source</summary>

```
direction down
tree
title "Engineering organisation"

ceo [user]: CEO | Mira Okafor
cto [user]: CTO | Jonas Weber
cfo [user]: CFO | Lena Duarte
coo [user]: COO | Samir Haddad

platform [users]: Platform | 14 people
product [users]: Product | 22 people
data [users]: Data | 9 people
security [shield]: Security | 6 people
finance [users]: Finance | 8 people
legal [users]: Legal | 4 people
support [users]: Support | 18 people
ops [users]: Operations | 11 people

infra [server]: Infrastructure
dev [code]: Developer experience
web [globe]: Web
mobile [smartphone]: Mobile
ml [brain]: Machine learning
bi [chart-bar]: Analytics

ceo -> cto
ceo -> cfo
ceo -> coo
cto -> platform
cto -> product
cto -> data
cto -> security
cfo -> finance
cfo -> legal
coo -> support
coo -> ops
platform -> infra
platform -> dev
product -> web
product -> mobile
data -> ml
data -> bi
```

</details>
<!-- /source -->

<a id="examples-holdout-eshop-trace"></a>
**eShop reference application** (`examples/holdout/eshop.trace`)

<!-- source examples/holdout/eshop.trace -->
<details><summary>Trace source</summary>

```
# Adapted from the architecture diagram of dotnet/eShop (eShop reference application), README, img/eshop_architecture.png (MIT)
title "eShop reference application"

frame clients "Client Apps" [blue] {
  mobileapp [mobile]: Mobile App
  browser [browser]: Browser
}

frame cloud "Cloud Services: Aspire orchestration" [purple] {
  frame bff "Mobile BFF" [grey] {
    mobileapi: Mobile API
  }
  frame web "Web App" [grey] {
    blazor: Blazor App
  }
  frame identity "Identity Service" {
    identityapi: Identity API
    store identitydb [database]: PostgreSQL
  }
  frame catalog "Catalog Service" {
    catalogapi: Catalog API
    store catalogdb [database]: PostgreSQL
  }
  frame order "Order Service" {
    orderingapi: Ordering API
    orderprocessor: Order Processor
    store orderingdb [database]: PostgreSQL
  }
  frame basket "Basket Service" {
    basketapi: Basket API | gRPC
    store redis [cache]: Redis
  }
  frame payment "Payment Service" {
    paymentprocessor: Payment Processor
  }
  store eventbus [queue]: Event Bus | RabbitMQ
  frame admin "Admin Services" [grey] {
    webhookclient: Webhook Client
    frame webhooks "Webhooks Service" {
      webhooksapi: Webhooks API
      store webhooksdb [database]: PostgreSQL
    }
    observability: Observability
  }
}

engine openai: OpenAI

mobileapp -> mobileapi
browser -> blazor
mobileapi -> identityapi
mobileapi -> catalogapi
mobileapi -> orderingapi
mobileapi -> basketapi
blazor -> identityapi
blazor -> catalogapi
blazor -> orderingapi
blazor -> basketapi
identityapi -> identitydb
catalogapi -> catalogdb
orderingapi -> orderingdb
orderprocessor -> orderingdb
basketapi -> redis
basketapi <-> eventbus [dashed]
catalogapi <-> eventbus [dashed]
orderingapi <-> eventbus [dashed]
paymentprocessor <-> eventbus [dashed]
eventbus --> blazor
eventbus --> webhooksapi
catalogapi --> openai
blazor --> openai
webhookclient -> webhooksapi
webhooksapi -> webhooksdb
```

</details>
<!-- /source -->

<a id="examples-holdout-gitlab-simple-trace"></a>
**GitLab, simplified components** (`examples/holdout/gitlab-simple.trace`)

<!-- source examples/holdout/gitlab-simple.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from GitLab documentation, doc/development/architecture.md (CC BY-SA 4.0); original in gitlab-simple.mmd
title "GitLab, simplified components"
direction down

pill HTTP: HTTP/HTTPS
pill SSH: SSH
GitLabPages: GitLab Pages
GitLabWorkhorse: GitLab Workhorse
GitLabShell: GitLab Shell
Gitaly: Gitaly
Puma: Puma (Gitlab Rails)
Sidekiq: Sidekiq (GitLab Rails)
PostgreSQL: PostgreSQL
Redis: Redis
NGINX: NGINX

HTTP -> NGINX : TCP 80,443
SSH -> GitLabShell : TCP 22
NGINX -> GitLabPages : TCP 8090
NGINX -> GitLabWorkhorse
GitLabShell -> Gitaly
GitLabShell -> GitLabWorkhorse
GitLabWorkhorse -> Gitaly
GitLabWorkhorse -> Puma
GitLabWorkhorse -> Redis
Sidekiq -> PostgreSQL
Sidekiq -> Redis
Puma -> PostgreSQL
Puma -> Redis
Puma -> Gitaly
Gitaly -> GitLabWorkhorse
```

</details>
<!-- /source -->

<a id="examples-cases-home-trace"></a>
**Home network** (`examples/cases/home.trace`)

<!-- source examples/cases/home.trace -->
<details><summary>Trace source</summary>

```
direction down
title "Home network"

pill isp [internet]: Fiber ISP | 1 Gb
router [router]: Router | firewall, DHCP, DNS
switch [network]: Switch | 8 ports
ap [wifi]: Access point
frame wired "wired" [grey] {
  row {
    printer [printer]: Printer
    tv [tv]: Living room TV
    console [gamepad-2]: Game console
    pc [monitor]: Desktop PC
    nas [hard-drive]: NAS
  }
}
laptop [laptop]: Laptop
phone [smartphone]: Phones
cam [camera]: Cameras
lamp [lightbulb]: Smart lights
pihole [shield]: Pi-hole | ad blocking

isp -> router
router -> switch
router -> ap
router -> pihole : DNS 53/udp
switch -> nas
switch -> printer
switch -> tv
switch -> console
switch -> pc
ap -> laptop
ap -> phone
ap -> cam
ap -> lamp
pc -> nas [dashed] : backup
laptop -> nas [dashed] : backup
```

</details>
<!-- /source -->

<a id="examples-holdout-k8s-hpa-trace"></a>
**HorizontalPodAutoscaler** (`examples/holdout/k8s-hpa.trace`)

<!-- source examples/holdout/k8s-hpa.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from kubernetes/website, content/en/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale.md (CC BY 4.0); original in k8s-hpa.mmd
title "HorizontalPodAutoscaler"
direction down

hpa: HorizontalPodAutoscaler
pod1: Pod 1
pod2: Pod 2
pod3: Pod N
frame rc "Deployment" {
  scale: Scale
}

hpa -> scale
scale --> pod1
scale --> pod2
scale --> pod3
```

</details>
<!-- /source -->

<a id="examples-holdout-k8s-ingress-trace"></a>
**Ingress: one service** (`examples/holdout/k8s-ingress.trace`)

<!-- source examples/holdout/k8s-ingress.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from kubernetes/website, content/en/docs/concepts/services-networking/ingress.md (CC BY 4.0); original in k8s-ingress.mmd
title "Ingress: one service"

pill client: client
frame g0 "cluster" {
  ingress: Ingress
  service: Service
  pod1: Pod
  pod2: Pod
}

client --> ingress : Ingress-managed load balancer
ingress -> service : routing rule
service -> pod1
service -> pod2
```

</details>
<!-- /source -->

<a id="examples-playground-job-states-trace"></a>
**Job states** (`examples/playground/job-states.trace`)

<!-- source examples/playground/job-states.trace -->
<details><summary>Trace source</summary>

```
title "Job states"
direction down

start begin
state queued: queued
state running: running
final cancelled: cancelled
final succeeded [ok]: succeeded
final failed [bad]: failed

begin -> queued : created with attempt 1
queued -> running : first attempt claimed
queued -> cancelled : cancel
queued -> failed : backend unavailable, no alternative after the grace
running -> running : attempt failed, next attempt queued
running -> succeeded [ok] : attempt succeeded
running -> failed [bad] : last attempt failed, no next backend
running -> cancelled : cancel

key final : terminal state
```

</details>
<!-- /source -->

<a id="examples-playground-network-boundaries-trace"></a>
**Network boundaries** (`examples/playground/network-boundaries.trace`)

<!-- source examples/playground/network-boundaries.trace -->
<details><summary>Trace source</summary>

```
title "Network boundaries"
direction down

# [bridge] sets a node on the border between its frame and the one feeding it

client: API client
ops: operator

frame defaultnet "network default, routes out" [blue] {
  api: api, console, fake-ok | purge, migrate, s3-init
}
frame workersnet "network workers, internal" [green] {
  row {
    store pg [bridge]: postgres
    store s3 [bridge]: s3 | forwarder, 8333/tcp only
  }
  workers: engine workers | local engines inside: no socket
}
frame storenet "network store, internal" [purple] {
  column {
    gateway: s3-gateway | S3 API, checks the keys
    store store: s3-store | filer, master, volume; no key check
  }
}
frame converter "network converter, internal" [orange] {
  engine gotenberg: gotenberg | 3000/tcp
}

client -> api : HTTP 8000, Bearer key
ops --> api : management ports, no auth
api -> pg : postgres and s3 are on both networks
api -> s3 : signed; the console holds no S3 keys
pg <- workers
s3 <- workers
s3 -> gateway : also on store
gateway -> store
workers -> gotenberg : only worker-gotenberg is on converter
```

</details>
<!-- /source -->

<a id="examples-holdout-otel-telemetry-trace"></a>
**OpenTelemetry demo: telemetry data flow** (`examples/holdout/otel-telemetry.trace`)

<!-- source examples/holdout/otel-telemetry.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from opentelemetry.io, content/en/docs/demo/architecture.md (CC BY 4.0); original in otel-telemetry.mmd
title "OpenTelemetry demo: telemetry data flow"
direction down

frame tdf "Telemetry Data Flow" {
  engine op-b: Browser | OpAMP UI
  engine pr-b: Browser | Prometheus UI
  engine ja-b: Browser | Jaeger UI
  engine gr-b: Browser | Grafana UI
  frame od "OpenTelemetry Demo" {
    ms: Microservice
  }
  frame oc "OTel Collector" {
    oc-grpc: OTLP Receiver | listening on grpc://localhost:4317
    oc-http: OTLP Receiver | listening on localhost:4318
    oc-proc: Processors
    oc-spanmetrics: Span Metrics Connector
    oc-prom: OTLP HTTP Exporter
    oc-otlp: OTLP Exporter
    oc-opensearch: OpenSearch Exporter
    oc-opamp: OpAMP Extension
  }
  frame op "OpAMP Server" {
    op-srv: OpAMP Server
    op-http: OpAMP HTTP | listening on localhost:8080/opamp/
  }
  frame pr "Prometheus" {
    pr-sc: Prometheus OTLP Write Receiver
    store pr-tsdb: Prometheus TSDB
    pr-http: Prometheus HTTP | listening on localhost:9090
  }
  frame ja "Jaeger" {
    ja-col: Jaeger Collector | listening on grpc://jaeger:4317
    store ja-db: Jaeger DB
    ja-http: Jaeger HTTP | listening on localhost:16686
  }
  frame os "OpenSearch" {
    os-http: OpenSearch | listening on localhost:9200
    store os-db: OpenSearch Index
  }
  frame gr "Grafana" {
    gr-srv: Grafana Server
    gr-http: Grafana HTTP | listening on localhost:3000
  }
}

ms --> oc-grpc : OTLP gRPC
ms --> oc-http : OTLP HTTP POST
oc-grpc -> oc-proc
oc-http -> oc-proc
oc-proc -> oc-prom
oc-proc -> oc-otlp
oc-proc -> oc-opensearch
oc-proc -> oc-spanmetrics
oc-spanmetrics -> oc-prom
oc-prom -> pr-sc : localhost:9090/api/v1/otlp
oc-otlp -> ja-col : gRPC
oc-opensearch -> os-http : HTTP
op-srv -> op-http
oc-opamp -> op-srv : reports status over WebSocket
op-http -> op-b : localhost:8080/opamp/
pr-sc -> pr-tsdb
pr-tsdb -> pr-http
pr-http -> pr-b : localhost:9090/graph
ja-col -> ja-db
ja-db -> ja-http
os-http -> os-db
gr-srv -> gr-http
pr-http -> gr-srv : localhost:9090/api
ja-http -> gr-srv : localhost:16686/api
os-http -> gr-srv : localhost:9200/api
ja-http -> ja-b : localhost:16686/search
gr-http -> gr-b : localhost:3000/dashboard
```

</details>
<!-- /source -->

<a id="examples-playground-data-model-trace"></a>
**Orders data model** (`examples/playground/data-model.trace`)

<!-- source examples/playground/data-model.trace -->
<details><summary>Trace source</summary>

```
title "Orders data model"

table customers "Customers" {
  id uuid pk
  email text unique
  name text
  deleted_at timestamptz null
}

table orders "Orders" {
  id uuid pk
  customer_id uuid fk
  placed_at timestamptz
  status text
  total numeric(10,2)
}

table order_items "Order items" {
  order_id uuid pk fk
  line int pk
  product_id uuid fk
  qty int
  unit_price numeric(10,2)
}

table products "Products" {
  id uuid pk
  sku text unique
  name text
  price numeric(10,2)
}

table payments "Payments" {
  id uuid pk
  order_id uuid fk
  amount numeric(10,2)
  provider_ref text null
}

orders.customer_id -> customers.id [n-1] : placed by
order_items.order_id -> orders.id [n-1] : part of
order_items.product_id -> products.id [n-1] : sells
payments.order_id -> orders.id [0n-1] : pays for
audit_log --> orders.id : refers to, no foreign key
```

</details>
<!-- /source -->

<a id="examples-cases-payment-trace"></a>
**Payment lifecycle** (`examples/cases/payment.trace`)

<!-- source examples/cases/payment.trace -->
<details><summary>Trace source</summary>

```
title "Payment lifecycle"
direction down

start s
state created: created
state authorized: authorized
state captured: captured
state partial: partially refunded
state disputed [bad]: disputed
final failed [bad]: failed
final voided: voided
final refunded: refunded
final lost [bad]: chargeback

s -> created : PaymentIntent created
created -> authorized : card authorized
created -> failed [bad] : declined or 3DS failed
authorized -> captured [ok] : captured
authorized -> voided : voided or auth expired
captured -> partial : partial refund
partial -> partial : another partial refund
partial -> refunded : rest refunded
captured -> refunded : full refund
captured -> disputed [bad] : customer disputes
captured <- disputed [ok] : dispute won
disputed -> lost [bad] : dispute lost

key final : terminal state
key -> [bad] : money at risk
```

</details>
<!-- /source -->

<a id="examples-holdout-k8s-metrics-pipeline-trace"></a>
**Resource metrics pipeline** (`examples/holdout/k8s-metrics-pipeline.trace`)

<!-- source examples/holdout/k8s-metrics-pipeline.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from kubernetes/website, content/en/docs/tasks/debug/debug-cluster/resource-metrics-pipeline.md (CC BY 4.0); original in k8s-metrics-pipeline.mmd
title "Resource metrics pipeline"

K: kubectl | top
frame cluster "Cluster" {
  A: Metrics- | Server
  L: API | server
  W: HPA
  frame B "Nodes" {
    D: cAdvisor
    C: kubelet
    E: Container | runtime
    E1: Container | runtime
    P: pod data
  }
}

D -> C
E -> D
E1 -> D
P -- C
C -> A : node level resource metrics
A -> L : metrics API
L -> W
L -> K
```

</details>
<!-- /source -->

<a id="examples-holdout-k8s-socks5-proxy-trace"></a>
**SOCKS5 proxy to the Kubernetes API** (`examples/holdout/k8s-socks5-proxy.trace`)

<!-- source examples/holdout/k8s-socks5-proxy.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from kubernetes/website, content/en/docs/tasks/extend-kubernetes/socks5-proxy-access-api.md (CC BY 4.0); original in k8s-socks5-proxy.mmd
title "SOCKS5 proxy to the Kubernetes API"

frame local "Local client machine" {
  pill client: client
  local_ssh: SSH | SOCKS5 proxy
}
frame remote "Remote server" {
  sshd: SSH | server
  service1: Kubernetes API
}

client --> local_ssh : local traffic
local_ssh -> sshd : SSH Tunnel
sshd -> service1 : local traffic
client --> service1 : proxied HTTPs traffic going through the proxy
```

</details>
<!-- /source -->

<a id="examples-holdout-mermaid-groups-trace"></a>
**Sources, storage and output** (`examples/holdout/mermaid-groups.trace`)

<!-- source examples/holdout/mermaid-groups.trace -->
<details><summary>Trace source</summary>

```
# Adapted from the Mermaid documentation, syntax/architecture.md, the sources, storage and output example (MIT)
direction down
title "Sources, storage and output"

frame sources "Sources" [blue] {
  srca [server]: Source A
  srcb [server]: Source B
  srcc [server]: Source C
}
frame storage "Storage" [purple] {
  store dbone [database]: DB One
  store dbtwo [database]: DB Two
  store dbthree [database]: DB Three
}
frame output "Output" [green] {
  brief: Brief
  analyst [server]: Analyst
  delivery [cloud]: Delivery
}

srca -> dbone
srcb -> dbtwo
srcc -> dbthree
dbtwo -> brief
brief -> analyst
analyst -> delivery
```

</details>
<!-- /source -->

<a id="examples-cases-simple-zerotrust-trace"></a>
**Zero-trust access to internal apps** (`examples/cases/simple/zerotrust.trace`)

<!-- source examples/cases/simple/zerotrust.trace -->
<details><summary>Trace source</summary>

```
title "Zero-trust access to internal apps"

pill emp: Employee laptop | managed device
pill contractor: Contractor | browser only

frame edge "access edge" [orange] {
  proxy: Identity-aware proxy | per-request policy
}

frame idp "identity" [purple] {
  sso: SSO / IdP | SAML, OIDC
  mfa: MFA | WebAuthn
  posture: Device posture | MDM signals
}

frame private "private network, no inbound ports" [blue] {
  connector: App connector | dials out to the edge
  wiki: Wiki
  git: Git server
  admin [bad]: Admin console
}

vpn [dashed]: Legacy VPN | being retired

emp -> proxy : 443/tcp mTLS
contractor -> proxy : 443/tcp
proxy -> sso : 443 SAML/OIDC redirect
sso -> mfa : 443 WebAuthn
posture -> proxy [muted] : 443 device health
proxy -> connector : 443 over the tunnel
connector -> wiki : 443/tcp
connector -> git : 22/tcp, 443/tcp
connector -> admin [bad] : 8443/tcp admins only
emp --> vpn : IPsec UDP 500/4500, until Q3
vpn --> git : 22/tcp

key -> [bad] : restricted
key box [dashed] : being retired
```

</details>
<!-- /source -->
