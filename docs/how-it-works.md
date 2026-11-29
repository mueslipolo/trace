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

<sub>From [CI/CD with canary releases](#examples-cases-simple-cicd-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Home network](#examples-cases-home-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [System landscape: Widgets Limited](#examples-holdout-enterprise-context-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Payment lifecycle](#examples-cases-simple-payment-trace), the clearest case among the diagrams in `examples/`.</sub>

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

A link through or along a node, or on top of another link, is routed again on a grid.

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

<sub>From [Order processing on Kafka](#examples-cases-simple-kafka-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Payment lifecycle](#examples-cases-simple-payment-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Branch office LAN with dual ISPs](#examples-cases-simple-office-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Containers: Internet Banking System](#examples-holdout-bigbank-container-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Three-tier network behind a DMZ](#examples-cases-simple-dmz-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Order processing on Kafka](#examples-cases-simple-kafka-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<sub>From [Build graph of a monorepo](#examples-cases-simple-monorepo-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<!-- step: placeLabels -->
### 20. Labels placed

Each label goes beside its link where it covers nothing.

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

<sub>From [Microservices sharing one identity provider](#examples-cases-simple-hub-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: roomForTitles -->
### 21. Room for titles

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

<sub>From [Zero-trust access to internal apps](#examples-cases-simple-zerotrust-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: alignTitleEdges -->
### 22. Titles in line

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
### 23. Titles alike at each depth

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
### 24. Cut to size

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

<a id="examples-cases-simple-office-trace"></a>
**Branch office LAN with dual ISPs** (`examples/cases/simple/office.trace`)

<!-- source examples/cases/simple/office.trace -->
<details><summary>Trace source</summary>

```
title "Branch office LAN with dual ISPs"
direction down

pill isp1: ISP A | fiber 1 Gb
pill isp2: ISP B | LTE backup

frame edge "edge" [orange] {
  r1: Edge router A
  r2: Edge router B
  fw: Firewall HA pair | active / passive
}

frame core "core" [blue] {
  coresw: Core switch stack | L3, inter-VLAN routing
}

frame access "access layer" [green] {
  staff: VLAN 10 | staff
  voip: VLAN 20 | VoIP phones
  iot: VLAN 40 | printers, cameras
  guest [dashed]: VLAN 30 | guest, internet only
}

frame sec "security services" [purple] {
  proxy: Web proxy | TLS inspection, category filter
  nac: NAC | 802.1X, RADIUS
}

isp1 -> r1 : BGP 179/tcp, 1 Gb
isp2 --> r2 : LTE, IPsec 4500/udp
r1 -> fw : VLAN 100
r2 --> fw : VLAN 101
fw -> coresw : 802.1Q trunk
coresw -> staff : VLAN 10
coresw -> voip : VLAN 20, SIP 5060/udp
coresw -> guest : VLAN 30
coresw -> iot : VLAN 40
staff -> proxy : 3128/tcp web traffic
proxy -> fw : 443/tcp inspected egress
guest -> fw [dashed] : 80/tcp, 443/tcp straight out, isolated
nac -> staff [muted] : RADIUS 1812/udp, assigns VLAN

key box [dashed] : isolated VLAN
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

<a id="examples-cases-simple-monorepo-trace"></a>
**Build graph of a monorepo** (`examples/cases/simple/monorepo.trace`)

<!-- source examples/cases/simple/monorepo.trace -->
<details><summary>Trace source</summary>

```
title "Build graph of a monorepo"

app-web: app-web
app-mobile: app-mobile
app-admin: app-admin
ui: ui-kit
forms: forms
charts: charts
auth: auth-client
api: api-client
http: http
logger: logger
config: config
types: types
utils: utils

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
```

</details>
<!-- /source -->

<a id="examples-cases-simple-cicd-trace"></a>
**CI/CD with canary releases** (`examples/cases/simple/cicd.trace`)

<!-- source examples/cases/simple/cicd.trace -->
<details><summary>Trace source</summary>

```
title "CI/CD with canary releases"

dev: Developer push
frame ci "CI, every commit" [blue] {
  build: Build | cached Docker layers
  unit: Unit tests
  lint: Lint + typecheck
  sast: SAST + dependency scan
  ask gate: all green?
}
store registry: Image registry | signed with cosign
frame staging "staging" [green] {
  deploy: Deploy | Helm
  e2e: E2E + smoke tests
}
ask approve: release approved?
frame prod "production" [orange] {
  canary: Canary 5%
  ask slo: SLOs held 30 min?
  full [ok]: Roll out 100%
}
rollback [bad]: Automatic rollback

dev -> build
build -> unit
build -> lint
build -> sast
unit -> gate
lint -> gate
sast -> gate
gate -> dev [bad] : no, PR blocked
gate -> registry [ok] : yes, push
registry -> deploy -> e2e -> approve
approve -> canary [ok] : yes
canary -> slo
slo -> full [ok] : yes
slo -> rollback [bad] : no

align registry deploy e2e approve
align slo rollback
```

</details>
<!-- /source -->

<a id="examples-holdout-bigbank-container-trace"></a>
**Containers: Internet Banking System** (`examples/holdout/bigbank-container.trace`)

<!-- source examples/holdout/bigbank-container.trace -->
<details><summary>Trace source</summary>

```
# Adapted from C4-PlantUML, samples/C4_Container Diagram Sample - bigbankplc.puml (MIT)
direction down
title "Containers: Internet Banking System"

pill customer [user]: Customer | personal bank accounts

frame c1 "Internet Banking" [blue] {
  web [browser]: Web Application | Java, Spring MVC
  spa: Single-Page App | JavaScript, Angular
  mobile [mobile]: Mobile App | C#, Xamarin
  store database [database]: Database | SQL Database
  api [api]: API Application | Java, Docker Container
}

engine email [mail]: E-Mail System | Microsoft Exchange
engine banking: Mainframe Banking System | core banking information

customer -> web : uses, HTTPS
customer -> spa : uses, HTTPS
customer -> mobile : uses
web -> spa : delivers
spa -> api : async, JSON/HTTPS
mobile -> api : async, JSON/HTTPS
api -> database : reads and writes, JDBC
email -> customer : sends e-mails to
api -> email : sends e-mails, SMTP
api -> banking : sync/async, XML/HTTPS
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

<a id="examples-cases-simple-hub-trace"></a>
**Microservices sharing one identity provider** (`examples/cases/simple/hub.trace`)

<!-- source examples/cases/simple/hub.trace -->
<details><summary>Trace source</summary>

```
title "Microservices sharing one identity provider"

web: Web app
mobile: Mobile app
gw: API gateway | routing, rate limits

frame services "services" [blue] {
  orders: Orders
  catalog: Catalog
  search: Search
  billing: Billing
  shipping: Shipping
  notify: Notifications
  reports: Reports
}

idp: Identity provider | OIDC, tokens, roles

web -> gw
mobile -> gw
gw -> orders
gw -> catalog
gw -> search
gw -> billing
gw -> reports
web -> idp : login
mobile -> idp : login
gw -> idp : validate token
orders -> idp : validate token
catalog -> idp : validate token
search -> idp : validate token
billing -> idp : validate token
shipping -> idp : validate token
notify -> idp : validate token
reports -> idp : validate token
orders -> shipping
orders -> notify
billing -> orders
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

<a id="examples-cases-simple-kafka-trace"></a>
**Order processing on Kafka** (`examples/cases/simple/kafka.trace`)

<!-- source examples/cases/simple/kafka.trace -->
<details><summary>Trace source</summary>

```
title "Order processing on Kafka"

checkout: Checkout API
frame orders "order service" [blue] {
  store odb: orders DB | with outbox table
  relay: Outbox relay | Debezium
}

frame kafka "Kafka" [grey] {
  store tOrders: orders.created
  store tPay: payments.settled
  store tShip: shipments.updated
}

inventory: Inventory service
payment: Payment service
notify: Notification service
shipping: Shipping service
engine psp: Payment provider
store dlq [bad]: Dead-letter topic

checkout -> odb : one transaction
odb -> relay : change stream
relay -> tOrders
tOrders -> payment
tOrders -> inventory
tOrders -> notify
payment -> tPay [dashed] : publishes
tPay -> shipping : ship when paid
shipping -> tShip [dashed] : publishes
tShip -> notify
payment -> psp
payment -> dlq [bad] : after 5 retries
```

</details>
<!-- /source -->

<a id="examples-cases-simple-payment-trace"></a>
**Payment lifecycle** (`examples/cases/simple/payment.trace`)

<!-- source examples/cases/simple/payment.trace -->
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
disputed -> captured [ok] : dispute won
disputed -> lost [bad] : dispute lost

key final : terminal state
key -> [bad] : money at risk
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

<a id="examples-holdout-enterprise-context-trace"></a>
**System landscape: Widgets Limited** (`examples/holdout/enterprise-context.trace`)

<!-- source examples/holdout/enterprise-context.trace -->
<details><summary>Trace source</summary>

```
# Adapted from C4-PlantUML, samples/C4_Context Diagram Sample - enterprise.puml (MIT)
direction down
title "System landscape: Widgets Limited"

pill customer [user]: Customer | of Widgets Limited

frame c0 "Widgets Limited" [grey] {
  pill csa [user]: Customer Service Agent | deals with enquiries
  ecommerce: E-commerce System | widgets.com
  fulfillment [package]: Fulfillment System | processing and shipping
}

engine taxamo: Taxamo | local tax, front-end for Braintree
engine braintree [credit-card]: Braintree Payments | credit card payments
engine post: Jersey Post | shipping costs

customer -> csa : asks questions, telephone
customer -> ecommerce : places orders using
csa -> ecommerce : looks up order information
ecommerce -> fulfillment : sends order information
fulfillment -> post : gets shipping charges
ecommerce -> taxamo : delegates card processing
taxamo -> braintree : credit card processing
```

</details>
<!-- /source -->

<a id="examples-cases-simple-dmz-trace"></a>
**Three-tier network behind a DMZ** (`examples/cases/simple/dmz.trace`)

<!-- source examples/cases/simple/dmz.trace -->
<details><summary>Trace source</summary>

```
direction down
title "Three-tier network behind a DMZ"

pill users: Internet users
pill partners: Partner APIs
frame edge "edge, provider managed" [grey] {
  ddos: DDoS scrubbing
  cdn: CDN + WAF | TLS termination, bot rules
}
frame dmz "DMZ, 10.0.1.0/24" [orange] {
  fw1: Edge firewall | stateful, geo-block
  lb: Load balancer pair | VRRP, health checks
  rp: Reverse proxy | nginx, mTLS to partners
  bastion: Bastion host | SSH via SSO only
}
frame app "app zone, 10.0.2.0/24" [blue] {
  fw2: Internal firewall | allow 443/tcp, 8443/tcp only
  web1: web-01
  web2: web-02
  api1: api-01
}
frame data "data zone, 10.0.3.0/24" [purple] {
  fw3: DB firewall | 5432/tcp, 6379/tcp from app only
  store pgp: Postgres primary
  store pgr: Postgres replica
  store redis: Redis | sessions, cache
}

frame mgmt "management VLAN, 10.0.9.0/24" [grey] {
  siem: SIEM | log collection, alerts
}

users -> ddos : 443/tcp
partners -> ddos : 443/tcp
ddos -> cdn : 443/tcp, clean traffic
cdn -> fw1 : 443/tcp
fw1 -> lb : 443/tcp, 80/tcp
fw1 -> rp : 8443/tcp, mTLS
fw1 -> bastion [dashed] : 22/tcp, VPN only
lb -> fw2 : 443/tcp
rp -> fw2 : 8443/tcp
fw2 -> web1 : 443/tcp
fw2 -> web2 : 443/tcp
fw2 -> api1 : 8443/tcp
web1 -> fw3 : 5432/tcp, 6379/tcp
web2 -> fw3 : 5432/tcp, 6379/tcp
api1 -> fw3 : 5432/tcp, 6379/tcp
fw3 -> pgp : 5432/tcp
fw3 -> redis : 6379/tcp
pgp -> pgr : 5432/tcp, streaming replication

key frame [orange] : DMZ
fw1 -> siem [dashed] : 514/udp
fw2 -> siem [dashed] : 514/udp
fw3 -> siem [dashed] : 514/udp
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
