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

<sub>From [Home network](#examples-cases-simple-home-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<!-- step: pullSides -->
### 5. Side zones come close

A side zone slides back beside the zones level with it, whatever sticks out elsewhere.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/pullSides.sketch-before.png" alt="Side zones come close, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/pullSides.sketch-after.png" alt="Side zones come close, sketched: after" width="100%"></td>
</tr>
</table>

<sub>No diagram in `examples/` shows it visibly at the moment.</sub>

<!-- step: alignTierColumns -->
### 6. Columns through the tiers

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

<sub>From [Event-driven order processing](#examples-holdout-event-driven-orders-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: fitSpans -->
### 7. Spans cover what they feed

A span box grows over every box it feeds, in one zone or several, and its links drop straight.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/fitSpans.sketch-before.png" alt="Spans cover what they feed, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/fitSpans.sketch-after.png" alt="Spans cover what they feed, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/fitSpans.before.png" alt="Spans cover what they feed: before" width="100%"></td>
<td valign="top"><img src="images/algo/fitSpans.after.png" alt="Spans cover what they feed: after" width="100%"></td>
</tr>
</table>

<sub>From [Online shop, production](#examples-playground-online-shop-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: clearFrames -->
### 8. Off the borders

A link running along a zone border moves off it.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/clearFrames.sketch-before.png" alt="Off the borders, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/clearFrames.sketch-after.png" alt="Off the borders, sketched: after" width="100%"></td>
</tr>
</table>

<details><summary>In a real diagram</summary>

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/clearFrames.before.png" alt="Off the borders: before" width="100%"></td>
<td valign="top"><img src="images/algo/clearFrames.after.png" alt="Off the borders: after" width="100%"></td>
</tr>
</table>

<sub>From [eShopOnContainers reference application](#examples-holdout-eshop-containers-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: alignJogs -->
### 9. Steps at one height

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

<sub>From [Ingress: fan-out by path](#examples-holdout-k8s-ingress-fanout-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: simplifySnakes -->
### 10. No snakes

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

<sub>From [CQRS with event sourcing](#examples-cases-simple-cqrs-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: mergeHubs -->
### 11. Gathered links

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

<sub>From [CI/CD with canary releases](#examples-cases-cicd-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: rerouteBlocked -->
### 12. Around, never through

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

<sub>From [Containers: techtribes.js](#examples-holdout-techtribes-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: straightenSmallJogs -->
### 13. Small steps removed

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

<sub>From [eShop reference application](#examples-holdout-eshop-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: reorderEnds -->
### 14. Ends that do not cross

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
### 15. Arrowheads apart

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
### 16. Parallel links apart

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

<sub>From [Three-tier network behind a DMZ](#examples-cases-simple-dmz-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: uncrossSteps -->
### 17. Steps swapped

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
### 18. Nothing on top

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

<sub>From [Home network: UniFi, four VLANs](#examples-holdout-unifi-home-vlans-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: slideToStraighten -->
### 19. Nodes slide to their links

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

<sub>From [Incident response](#examples-cases-incident-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: rerouteSiblings -->
### 20. A second look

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

<sub>From [Deployment: Internet Banking System, live](#examples-holdout-bigbank-deployment-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: squareUp -->
### 21. Square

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
### 22. Lined-up boxes the same size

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

<sub>From [Hybrid cloud: datacenter to AWS](#examples-cases-hybrid-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: placeLabels -->
### 23. Labels placed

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

<sub>From [Who may delete audit rows](#examples-playground-who-may-delete-audit-rows-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: roomForTitles -->
### 24. Room for titles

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

<sub>From [CI/CD with canary releases](#examples-cases-simple-cicd-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: alignTitleEdges -->
### 25. Titles in line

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

<sub>From [Zero trust and security operations](#examples-holdout-security-operations-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: sameTitleCorners -->
### 26. Titles alike at each depth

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

<sub>From [eShop reference application](#examples-holdout-eshop-trace), the clearest case among the diagrams in `examples/`.</sub>

</details>

<!-- step: sameSizeFrames -->
### 27. Same size

Zones written `same-width` or `same-height` grow to one size.

<table>
<tr><th>Before</th><th>After</th></tr>
<tr>
<td valign="top"><img src="images/algo/sameSizeFrames.sketch-before.png" alt="Same size, sketched: before" width="100%"></td>
<td valign="top"><img src="images/algo/sameSizeFrames.sketch-after.png" alt="Same size, sketched: after" width="100%"></td>
</tr>
</table>

<sub>No diagram in `examples/` shows it visibly at the moment.</sub>

<!-- step: fitCanvas -->
### 28. Cut to size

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

<sub>From [Components: API Application](#examples-holdout-bigbank-components-trace), the clearest case among the diagrams in `examples/`.</sub>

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

<a id="examples-cases-cicd-trace"></a>
**CI/CD with canary releases** (`examples/cases/cicd.trace`)

<!-- source examples/cases/cicd.trace -->
<details><summary>Trace source</summary>

```
title "CI/CD with canary releases"

column {
  row {
    dev [user]: Developer push
    frame ci "CI, every commit" [blue] {
      build [span container]: Build | cached Docker layers
      column {
        unit [flask-conical]: Unit tests
        lint [list-checks]: Lint + typecheck
        sast [shield]: SAST + dependency scan
      }
      ask gate [gather]: all green?
    }
  }
  row {
    store registry [package]: Image registry | signed with cosign
    frame staging "staging" [green] {
      deploy [rocket]: Deploy | Helm
      e2e [monitor-check]: E2E + smoke tests
    }
    ask approve: release approved?
  }
  column {
    frame prod "production" [orange] {
      canary [bird]: Canary 5%
      ask slo: SLOs held 30 min?
      full [ok server]: Roll out 100%
    }
    rollback [bad undo-2]: Automatic rollback
  }
}

dev -> build
build -> unit
build -> lint
build -> sast
unit -> gate
lint -> gate
sast -> gate
dev <- gate [bad] : no, PR blocked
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

<a id="examples-holdout-bigbank-components-trace"></a>
**Components: API Application** (`examples/holdout/bigbank-components.trace`)

<!-- source examples/holdout/bigbank-components.trace -->
<details><summary>Trace source</summary>

```
# Adapted from C4-PlantUML, samples/C4_Component Diagram Sample - bigbankplc.puml (MIT)
direction down
title "Components: API Application"

spa: Single Page Application | JavaScript, Angular
ma [mobile]: Mobile App | Xamarin
store db [database]: Database | relational schema
engine mbs: Mainframe Banking System | core banking information

frame api "API Application" [blue] {
  sign: Sign In Controller | MVC Rest Controller
  accounts: Accounts Summary Controller | MVC Rest Controller
  security [lock]: Security Component | Spring Bean
  facade: Mainframe Banking System Facade | Spring Bean
}

sign -> security : uses
accounts -> facade : uses
security -> db : read and write, JDBC
facade -> mbs : uses, XML/HTTPS
spa -> sign : uses, JSON/HTTPS
spa -> accounts : uses, JSON/HTTPS
ma -> sign : uses, JSON/HTTPS
ma -> accounts : uses, JSON/HTTPS
```

</details>
<!-- /source -->

<a id="examples-holdout-techtribes-trace"></a>
**Containers: techtribes.js** (`examples/holdout/techtribes.trace`)

<!-- source examples/holdout/techtribes.trace -->
<details><summary>Trace source</summary>

```
# Adapted from C4-PlantUML, samples/C4_Container Diagram Sample - techtribesjs.puml (MIT)
direction down
title "Containers: techtribes.js"

pill anon [user]: Anonymous User
pill aggregated [user]: Aggregated User
pill admin [user]: Administration User

frame c1 "techtribes.js" [blue] {
  web [server]: Web Application | Java, Spring MVC, Tomcat 7
  store reldb [database]: Relational Database | MySQL 5.5
  store fs: File System | search indexes
  store nosql [database]: NoSQL Data Store | MongoDB 2.2
  updater [clock]: Updater | Java 7 console app
}

engine twitter: Twitter
engine github: GitHub
engine blogs: Blogs

anon -> web : uses, HTTPS
aggregated -> web : uses, HTTPS
admin -> web : uses, HTTPS
web -> reldb : reads and writes, SQL/JDBC 3306
web -> fs : reads from
web -> nosql : reads from, MongoDB 27017
updater -> reldb : reads and writes, SQL/JDBC 3306
updater -> fs : writes to
updater -> nosql : reads and writes, MongoDB 27017
updater -> twitter : profiles and tweets, HTTPS
updater -> github : public repositories, HTTPS
updater -> blogs : RSS and Atom feeds, HTTP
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

<a id="examples-holdout-bigbank-deployment-trace"></a>
**Deployment: Internet Banking System, live** (`examples/holdout/bigbank-deployment.trace`)

<!-- source examples/holdout/bigbank-deployment.trace -->
<details><summary>Trace source</summary>

```
# Adapted from C4-PlantUML, samples/C4_Deployment Diagram Sample - bigbankplc.puml (MIT)
direction down
title "Deployment: Internet Banking System, live"

frame plc "Big Bank plc data center" [grey] {
  frame dn "bigbank-api x8, Ubuntu 16.04" [blue] {
    api [api]: API Application | Java, Spring MVC, Tomcat 8
  }
  frame db01 "bigbank-db01, Oracle primary" [purple] {
    store db [database]: Database | relational schema
  }
  frame db02 "bigbank-db02, Oracle secondary" [purple dashed] {
    store db2 [muted database]: Database | relational schema
  }
  frame bb2 "bigbank-web x4, Ubuntu 16.04" [blue] {
    web [server]: Web Application | Java, Spring MVC, Tomcat 8
  }
}
frame mob "Customer's mobile device" [grey] {
  mobile [mobile]: Mobile App | Xamarin
}
frame comp "Customer's computer, web browser" [grey] {
  spa [browser]: Single Page Application | JavaScript, Angular
}

mobile -> api : API calls, json/HTTPS
spa -> api : API calls, json/HTTPS
web -> spa : delivers to the browser
api -> db : reads and writes, JDBC
api --> db2 [muted] : reads and writes, JDBC
db -> db2 : replicates data to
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

<a id="examples-holdout-eshop-containers-trace"></a>
**eShopOnContainers reference application** (`examples/holdout/eshop-containers.trace`)

<!-- source examples/holdout/eshop-containers.trace -->
<details><summary>Trace source</summary>

```
# Adapted from the architecture diagram of dotnet-architecture/eShopOnContainers, README, img/eShopOnContainers-architecture.png (MIT)
title "eShopOnContainers reference application"

frame clients "Client apps" [blue dashed] {
  mobile [mobile]: eShop mobile app | Xamarin.Forms, C#
  mvcweb [browser]: eShop traditional Web app | HTML
  spa [browser]: eShop SPA Web app | TypeScript/Angular 2
}

frame host "Docker Host" [blue dashed] {
  frame mvcframe "eShop WebApp MVC" [grey dashed] {
    mvc: WebApp MVC | ASP.NET Core MVC
  }
  frame gateways "API Gateways/BFF" [grey dashed] {
    mobileshopping [api]: Mobile-Shopping
    webshopping [api]: Web-Shopping
  }
  frame identity "Identity microservice (STS+users)" [dashed] {
    identityapi: Identity.API
    store identitydb [database]: SQL Server database
  }
  frame catalog "Catalog microservice" [dashed] {
    catalogapi: Catalog.API
    store catalogdb [database]: SQL Server database
  }
  frame ordering "Ordering microservice" [dashed] {
    orderingapi: Ordering.API
    orderingtasks: Ordering.BackgroundTasks
    store orderingdb [database]: SQL Server database
  }
  frame basket "Basket microservice" [dashed] {
    basketapi: Basket.API
    store redis [cache]: Redis cache
  }
  store eventbus [queue]: Event Bus | Publish/Subscribe Channel, RabbitMQ or Azure Service Bus
  frame admin "Admin Services" [grey dashed] {
    webstatus [monitor]: Web Status
    seq [document]: Seq Logging
    webhooks [api]: Webhooks API
  }
}

mobile -> mobileshopping
spa -> webshopping
mvc -> webshopping
mvc -> mvcweb
mobileshopping -> catalogapi
mobileshopping -> orderingapi
mobileshopping -> basketapi
webshopping -> catalogapi
webshopping -> orderingapi
webshopping -> basketapi
webstatus -> catalogapi
webstatus -> orderingapi
webstatus -> basketapi
identityapi -> identitydb
catalogapi -> catalogdb
orderingapi -> orderingdb
orderingtasks -> orderingdb
basketapi -> redis
identityapi <-> eventbus
catalogapi <-> eventbus
orderingapi <-> eventbus
basketapi <-> eventbus
```

</details>
<!-- /source -->

<a id="examples-holdout-event-driven-orders-trace"></a>
**Event-driven order processing** (`examples/holdout/event-driven-orders.trace`)

<!-- source examples/holdout/event-driven-orders.trace -->
<details><summary>Trace source</summary>

```
# Written for Trace, modelled on a common event-driven order system (API gateway, identity provider, Kafka topics, transactional outbox, dead-letter queue, warehouse sink); frozen at its first draft
title "Event-driven order processing"

pill web [globe]: Web shop
pill mobile [smartphone]: Mobile app
pill partner [handshake]: Partner API clients

gw [kong]: API gateway | Kong
idp [keycloak]: Identity provider | Keycloak, OIDC

frame services "Services" [blue] {
  orders [package]: Order service
  payments [credit-card]: Payment service
  inventory [boxes]: Inventory service
  shipping [truck]: Shipping service
  notify [bell]: Notification service
}

frame data "Databases" [orange] {
  store ordersdb [database postgresql]: Orders DB | with outbox table
  store paydb [database postgresql]: Payments DB
  store invdb [database]: Inventory DB
}

relay [refresh-cw]: Outbox relay | Debezium

frame kafka "Kafka" [purple kafka] {
  store placed [list]: order.placed
  store paid [list]: payment.completed
  store reserved [list]: stock.reserved
  store shipped [list]: shipment.created
  store dlq [list]: dead letters
}

psp [landmark]: Payment provider | Stripe
carrier [truck]: Carrier API
email [mail]: Email / SMS provider
connect [plug]: Kafka Connect
store dwh [warehouse]: Data warehouse

web -> gw : HTTPS
mobile -> gw : HTTPS
partner -> gw : HTTPS, API key
gw -> idp : validate token
gw -> orders : REST
orders -> ordersdb : write order + outbox
relay -> ordersdb : read outbox
relay -> placed : publish
payments -> placed [dashed] : consume
payments -> psp : charge
payments -> paydb
payments -> paid : publish
inventory -> paid [dashed] : consume
inventory -> invdb
inventory -> reserved : publish
shipping -> reserved [dashed] : consume
shipping -> carrier : book
shipping -> shipped : publish
notify -> shipped [dashed] : consume
notify -> paid [dashed] : consume
notify -> email : send
payments -> dlq [dashed] : failed
shipping -> dlq [dashed] : failed
connect -> placed [dashed] : consume all
connect -> dwh : load
```

</details>
<!-- /source -->

<a id="examples-cases-simple-home-trace"></a>
**Home network** (`examples/cases/simple/home.trace`)

<!-- source examples/cases/simple/home.trace -->
<details><summary>Trace source</summary>

```
direction down
title "Home network"

pill isp: Fiber ISP | 1 Gb
router: Router | firewall, DHCP, DNS
switch: Switch | 8 ports
ap: Access point
frame wired "wired" [grey] {
  printer: Printer
  tv: Living room TV
  console: Game console
  pc: Desktop PC
  nas: NAS
}
laptop: Laptop
phone: Phones
cam: Cameras
lamp: Smart lights
pihole: Pi-hole | ad blocking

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

<a id="examples-holdout-unifi-home-vlans-trace"></a>
**Home network: UniFi, four VLANs** (`examples/holdout/unifi-home-vlans.trace`)

<!-- source examples/holdout/unifi-home-vlans.trace -->
<details><summary>Trace source</summary>

```
# Adapted from romvek/home-network-diagram, diagrams/network.mmd (MIT); converted with tools/mermaid-to-trace.js, original in unifi-home-vlans.mmd
title "Home network: UniFi, four VLANs"
direction down

pill ISP [internet]: ISP Fiber Modem / ONT | WAN handoff
UDM [router]: UniFi Dream Machine SE | Router · Firewall · IDS/IPS · Controller\nVLAN_TRUSTED · YOUR_TRUSTED_SUBNET
frame CORE "Core switching" [blue] {
  USW [switch]: USW-24-G2 | 24-port · PoE+ · VLAN trunk
  FM1 [switch]: "Flex Mini #1" | 5-port cluster A
  FM2 [switch]: "Flex Mini #2" | 5-port cluster B
}
frame WIFI "Wi-Fi — 2× U7 Pro (Wi-Fi 7 · 2.4 / 5 / 6 GHz)" [blue] {
  SSID1 [wifi]: Trusted 2.4 GHz | VLAN_TRUSTED · YOUR_TRUSTED_SUBNET
  SSID2 [wifi]: Trusted 5 GHz | VLAN_TRUSTED · YOUR_TRUSTED_SUBNET
  SSID3 [wifi]: IoT SSID | VLAN_IOT · YOUR_IOT_SUBNET
  SSID4 [wifi]: Kids SSID | VLAN_KIDS · YOUR_KIDS_SUBNET
}
frame VLAN1W "VLAN_TRUSTED — wireless" [purple] {
  PH [smartphone]: Phones
  LAP [laptop]: Laptops
}
frame VLAN65W "VLAN_IOT — IoT wireless" [orange] {
  ECH [speaker]: Echo speakers
  WLED [lightbulb]: WLED strips
  CAM [camera]: IP cameras
  PLUG [plug]: Smart plugs
}
frame VLAN64W "VLAN_KIDS — Kids" [orange] {
  KIDS [tablet]: Kids devices
}
frame VLAN1W2 "VLAN_TRUSTED — wired" [purple] {
  PC [monitor]: Desktop PC
  ATV [tv]: Apple TV
  CON [gamepad-2]: Gaming console
  TV [tv]: Smart TV
}
frame VLAN62 "VLAN_SERVERS — Secure Server Net · YOUR_SERVER_SUBNET" [green] {
  NAS [hard-drive]: NAS / home server
}
frame VLAN65W2 "VLAN_IOT — IoT wired" [orange] {
  HUE [lightbulb]: Philips Hue bridge
}

ISP -> UDM : WAN
USW -> FM1 : trunk
USW -> FM2 : trunk
UDM -> USW : trunk all VLANs
UDM -> WIFI : VLAN-tagged SSIDs
SSID1 -> PH
SSID2 -> LAP
SSID3 -> ECH
SSID3 -> WLED
SSID3 -> CAM
SSID3 -> PLUG
SSID4 -> KIDS
FM1 -> PC
FM1 -> NAS
FM2 -> ATV
FM2 -> CON
FM2 -> TV
USW -> HUE
```

</details>
<!-- /source -->

<a id="examples-cases-hybrid-trace"></a>
**Hybrid cloud: datacenter to AWS** (`examples/cases/hybrid.trace`)

<!-- source examples/cases/hybrid.trace -->
<details><summary>Trace source</summary>

```
title "Hybrid cloud: datacenter to AWS"

frame dc "on-prem datacenter" [grey] {
  column {
    row {
      ad [users]: Active Directory
      erp [database]: ERP | Oracle
    }
    core [switch]: Core switch
    dcfw [firewall]: Datacenter firewall | IPsec peer
  }
}

column {
  pill users [user]: Internet users
  frame aws "AWS eu-west-1" [orange] {
    tgw [bridge router]: Transit gateway
    frame vpc "VPC 10.20.0.0/16" [blue] {
     column {
      frame pub "public subnets" [green] {
        igw [internet]: Internet gateway
        alb [loadbalancer]: Application load balancer
      }
      frame priv "private subnets" [green] {
        row {
          app1 [server]: app ASG | az-a
          app2 [server]: app ASG | az-b
        }
        nat [arrow-right-left]: NAT gateway
      }
      frame dbs "database subnets" [purple] {
        row {
          store rds [database]: RDS primary
          store rdss [database]: RDS standby
        }
      }
     }
    }
  }
}
pill internet [internet]: Internet | egress

ad -> core : 389/tcp, 636/tcp LDAP(S)
erp -> core : 1521/tcp
core -> dcfw : 802.1Q trunk
dcfw -> tgw : BGP 179/tcp, Direct Connect 10 Gb
dcfw --> tgw : IPsec 500/udp, 4500/udp, backup
users -> igw : 443/tcp
igw -> alb : 443/tcp
alb -> app1 : 8080/tcp
alb -> app2 : 8080/tcp
app1 -> rds : 5432/tcp
app2 -> rds : 5432/tcp
rds -> rdss : 5432/tcp, sync replication
tgw <- app1 [muted] : LDAPS 636/tcp to AD
app1 -> nat : any/tcp
app2 -> nat : any/tcp
nat -> internet : 443/tcp egress

same-width pub priv dbs
same-height dc aws
```

</details>
<!-- /source -->

<a id="examples-cases-incident-trace"></a>
**Incident response** (`examples/cases/incident.trace`)

<!-- source examples/cases/incident.trace -->
<details><summary>Trace source</summary>

```
title "Incident response"
direction down

alert [bell]: Alert fires | SLO burn rate
ask real: actionable?
tune [muted bell-off]: Tune or silence the alert
ask sev: customer impact?
sev3 [ticket]: SEV-3 | fix in business hours
page [phone-call]: Page on-call | PagerDuty, 5 min ack
ask ack: acknowledged?
escalate [bad arrow-up-right]: Escalate | secondary, then manager
ic [siren]: Declare incident | commander, Slack channel
status [muted megaphone]: Status page | every 30 min
mitigate [wrench]: Mitigate | rollback, failover, flag
ask fixed: impact over?
review [ok document]: Postmortem | within 5 days, blameless

alert -> real
real -> tune [muted] : no
real -> sev : yes
sev -> sev3 : none
sev -> page : yes
page -> ack
ack -> escalate [bad] : no
escalate -> ic
ack -> ic : yes
ic -> status [muted dashed]
ic -> mitigate
mitigate -> fixed
mitigate <- fixed : no, next option
fixed -> review [ok] : yes
```

</details>
<!-- /source -->

<a id="examples-holdout-k8s-ingress-fanout-trace"></a>
**Ingress: fan-out by path** (`examples/holdout/k8s-ingress-fanout.trace`)

<!-- source examples/holdout/k8s-ingress-fanout.trace -->
<details><summary>Trace source</summary>

```
# Converted with tools/mermaid-to-trace.js from kubernetes/website, content/en/docs/concepts/services-networking/ingress.md (CC BY 4.0); original in k8s-ingress-fanout.mmd
title "Ingress: fan-out by path"

pill client: client
frame g0 "cluster" {
  ingress: Ingress, 178.91.123.132
  service1: Service service1:4200
  pod1: Pod
  pod2: Pod
  service2: Service service2:8080
  pod3: Pod
  pod4: Pod
}

client --> ingress : Ingress-managed load balancer
ingress -> service1 : /foo
ingress -> service2 : /bar
service1 -> pod1
service1 -> pod2
service2 -> pod3
service2 -> pod4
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

<a id="examples-playground-online-shop-trace"></a>
**Online shop, production** (`examples/playground/online-shop.trace`)

<!-- source examples/playground/online-shop.trace -->
<details><summary>Trace source</summary>

```
direction down
title "Online shop, production"
caption "One text file, laid out by Trace. The numbered notes say which hint does what."
notes numbered

column {
  row {
    pill users [user]: Customers | web and mobile
    pill partners [handshake]: Partners | order API
  }
  frame edge "edge" [grey] {
    cdn [span cloud]: CDN + WAF | TLS, bot rules
  }
}
frame dmz "DMZ" [orange] {
  fw1 [bridge span firewall]: Edge firewall | stateful, geo-block
  row {
    relay [mail]: Mail relay
    lb [loadbalancer]: Load balancer
    gw [arrow-right-left]: API gateway | partners
    bastion [terminal]: Bastion host | SSH via SSO
  }
}
frame app "services" [blue] {
  fw2 [bridge span firewall]: Internal firewall | 443/tcp, 8443/tcp only
  row {
    pay [credit-card]: Payments
    orders [package]: Orders
    web [browser]: Storefront
    search [search]: Search
  }
}
frame data "data" [purple] {
  fw3 [bridge span firewall]: DB firewall | from services only
  row {
    store ledger [database postgresql]: Ledger
    store pg [database postgresql]: Orders DB
    store redis [zap redis]: Cache | sessions
    store os [database opensearch]: Search index
  }
}
frame third "third parties" [grey side left span] {
  engine mailer [mail]: E-mail provider
  engine stripe [credit-card stripe]: Stripe | card payments
}
frame obs "observability" [green side span] {
  otel [gather activity]: OTel collector | logs, traces
}

users -> cdn : 443/tcp
partners -> cdn : 443/tcp
cdn -> fw1 : 443/tcp, clean traffic
fw1 -> relay : 25/tcp
fw1 -> lb : 443/tcp
fw1 -> gw : 8443/tcp, mTLS
fw1 -> bastion [dashed] : 22/tcp, VPN only
relay -> fw2
lb -> fw2
gw -> fw2
bastion -> fw2 [dashed]
fw2 -> pay
fw2 -> orders
fw2 -> web
fw2 -> search
pay -> fw3
orders -> fw3
web -> fw3
search -> fw3
fw3 -> ledger : 5432/tcp
fw3 -> pg : 5432/tcp
fw3 -> redis : 6379/tcp
fw3 -> os : 9200/tcp
pay <- orders
orders <- web
web -> search
pg --> os : change data
relay -> mailer : 587/tcp
pay -> stripe : 443/tcp, mTLS
fw1 --> otel : logs
fw2 --> otel : logs
fw3 --> otel : logs

same-width relay lb gw bastion pay orders web search ledger pg redis os

note fw1 : [bridge] and [span]: each firewall sits on the border it guards, as wide as the row it feeds, so every link drops straight
note pay : row and same-width: each service stands over its data store, in four straight columns
note stripe : [side span]: third parties and monitoring stand beside the tiers, level with what they talk to; the log links meet one line ([gather])
note pg : logos: [database postgresql] keeps the role icon and names the technology
note otel [margin] : a short note stands beside its subject; longer ones are numbered and listed below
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

<a id="examples-playground-who-may-delete-audit-rows-trace"></a>
**Who may delete audit rows** (`examples/playground/who-may-delete-audit-rows.trace`)

<!-- source examples/playground/who-may-delete-audit-rows.trace -->
<details><summary>Trace source</summary>

```
title "Who may delete audit rows"
direction down

stmt: statement on audit_event
ask who: connected as?
app: SELECT and INSERT only | UPDATE, DELETE, TRUNCATE, DDL refused by privilege
purge: SELECT, INSERT and DELETE
ask trig: row trigger? | DELETE and habeas.audit_purge = on in this transaction
deleted [ok]: row deleted | any row
refuse [bad]: RAISE | audit_event is append-only
owner [dashed]: outside the guarantee | can drop or disable the triggers, skip them with session_replication_role

stmt -> who
who -> app : habeas_app: api, worker, console
who -> purge : habeas_purge: habeas purge
who -> owner [dashed] : owner or superuser
purge -> trig
trig -> deleted [ok] : yes
trig -> refuse [bad] : no
```

</details>
<!-- /source -->

<a id="examples-holdout-security-operations-trace"></a>
**Zero trust and security operations** (`examples/holdout/security-operations.trace`)

<!-- source examples/holdout/security-operations.trace -->
<details><summary>Trace source</summary>

```
# Written for Trace, modelled on a common zero-trust and security-operations setup (MDM and EDR on devices, SSO with MFA, access proxy, log pipeline, SIEM, SOAR, privileged access); frozen at its first draft
title "Zero trust and security operations"
direction down

frame endpoints "Endpoints" [blue] {
  laptops [laptop]: Staff laptops | MDM enrolled
  phones [smartphone]: Mobile phones
  edr [shield]: EDR agent | on every device
}

frame identity "Identity" [purple] {
  idp [key]: SSO / IdP | SAML, OIDC
  mfa [fingerprint]: MFA | push, FIDO2
  mdm [tablet-smartphone]: MDM | device posture
}

ztna [lock]: Zero-trust access proxy
waf [shield]: WAF | public apps

frame apps "Applications" [green] {
  hr [users]: HR system
  crm [contact]: CRM
  git [git-branch]: Git hosting
  wiki [book-open]: Wiki
}

frame admin "Privileged access" [orange] {
  pam [vault]: PAM vault | session recording
  bastion [terminal]: Jump host
  prod [server]: Production servers
}

frame soc "Security operations" [grey] {
  collector [funnel]: Log collector
  siem [monitor]: SIEM | correlation, detections
  soar [workflow]: SOAR | playbooks
  ti [radar]: Threat intelligence feed
  vuln [scan]: Vulnerability scanner
  tickets [ticket]: Ticketing
}

analysts [user]: SOC analysts

laptops -> ztna : every request
phones -> ztna : every request
ztna -> idp : who is it?
idp -> mfa : second factor
ztna -> mdm : device healthy?
ztna -> hr
ztna -> crm
ztna -> git
ztna -> wiki
waf -> crm
pam -> bastion : brokered session
bastion -> prod : SSH
idp -> pam : SSO
edr -> collector [dashed] : telemetry
idp -> collector [dashed] : sign-in logs
ztna -> collector [dashed] : access logs
waf -> collector [dashed] : WAF logs
pam -> collector [dashed] : session logs
collector -> siem
ti -> siem : indicators
vuln -> prod : weekly scan
vuln -> siem : findings
siem -> soar : alerts
soar -> tickets : cases
soar -> edr : isolate device
analysts -> tickets : triage
```

</details>
<!-- /source -->
