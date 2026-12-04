# How Trace scores a drawing

Trace often draws a diagram several ways (going down or going right, zones side by side or stacked, and the tuner's many tries) and keeps the clearest one. "Clearest" is one number, the drawing's **cost** (`drawingCost` in `src/trace.js`): every fault adds to it, and the lowest cost wins. The same number judges a change to the engine: on the held-out diagrams (`npm run metrics`), a change may not raise the total.

A rail, and the boxes in it, stand outside the layout: they take no part in the cost. The cost is the sum of the faults below. A crossing, 5, is the fault priced highest of the common ones; most others are priced against it. Links are scored as they are drawn: the links of one bus share stretches (the bus line, the trunk, a zone's line), drawn once, so a shared bend, length or crossing is counted once. In each picture, the fault is in orange; the dashed orange lines are only there to show what is counted.

## Links

### How much line is drawn: 1 for every 100px

Less line reads calmer. A crossing (5) is worth a detour of 500px. The links of one bus share their bus line and trunk, drawn once and counted once.

<table><tr>
<td valign="top" width="50%"><img src="images/score/ink.costly.png" alt="How much line is drawn: the fault" width="100%"><br><sub>three lines all the way, about 500px: costs 5</sub></td>
<td valign="top" width="50%"><img src="images/score/ink.clear.png" alt="How much line is drawn: without it" width="100%"><br><sub>one bus, about 330px: costs 3</sub></td>
</tr></table>

### A bend: 1 for each bend

Every turn is one more thing for the eye to follow.

<table><tr>
<td valign="top" width="50%"><img src="images/score/bend.costly.png" alt="A bend: the fault" width="100%"><br><sub>2 bends: costs 2</sub></td>
<td valign="top" width="50%"><img src="images/score/bend.clear.png" alt="A bend: without it" width="100%"><br><sub>straight: costs 0</sub></td>
</tr></table>

### Two links crossing: 5 for each crossing

The fault people notice first, and the one that most often makes a drawing worse than its numbers say. Links that share a box are not counted: they meet there anyway.

<table><tr>
<td valign="top" width="50%"><img src="images/score/crossing.costly.png" alt="Two links crossing: the fault" width="100%"><br><sub>1 crossing: costs 5 (and 6 for the bends)</sub></td>
<td valign="top" width="50%"><img src="images/score/crossing.clear.png" alt="Two links crossing: without it" width="100%"><br><sub>no crossing: costs 0</sub></td>
</tr></table>

### A link through a box: 10

The box hides where the link goes, and the link seems to start or end at that box.

<table><tr>
<td valign="top" width="50%"><img src="images/score/through.costly.png" alt="A link through a box: the fault" width="100%"><br><sub>A to C through B: costs 10</sub></td>
<td valign="top" width="50%"><img src="images/score/through.clear.png" alt="A link through a box: without it" width="100%"><br><sub>round B: costs 2 (its bends)</sub></td>
</tr></table>

### A link along a zone border: 5

Closer than 8px to the border for over 20px, the link reads as part of the border.

<table><tr>
<td valign="top" width="50%"><img src="images/score/border.costly.png" alt="A link along a zone border: the fault" width="100%"><br><sub>along the bottom border: costs 5</sub></td>
<td valign="top" width="50%"><img src="images/score/border.clear.png" alt="A link along a zone border: without it" width="100%"><br><sub>inside the zone: costs 0</sub></td>
</tr></table>

### Two links on top of each other: 5

Closer than 8px for over 8px, two links read as one. Branches of one bus, and two links between the same boxes, are not counted.

<table><tr>
<td valign="top" width="50%"><img src="images/score/overlap.costly.png" alt="Two links on top of each other: the fault" width="100%"><br><sub>one shared stretch: costs 5</sub></td>
<td valign="top" width="50%"><img src="images/score/overlap.clear.png" alt="Two links on top of each other: without it" width="100%"><br><sub>apart: costs 0</sub></td>
</tr></table>

### Two links at one point of a box: 5

Two links leaving or reaching a box at the same point read as one line. A bus, and links meeting a table row on purpose, are not counted.

<table><tr>
<td valign="top" width="50%"><img src="images/score/point.costly.png" alt="Two links at one point of a box: the fault" width="100%"><br><sub>one arrowhead for two links: costs 5</sub></td>
<td valign="top" width="50%"><img src="images/score/point.clear.png" alt="Two links at one point of a box: without it" width="100%"><br><sub>two arrowheads: costs 0</sub></td>
</tr></table>

### A link longer than half the drawing: 3

Longer than half the drawing's width plus height, a link sent round the whole drawing is hard to follow.

<table><tr>
<td valign="top" width="50%"><img src="images/score/long.costly.png" alt="A link longer than half the drawing: the fault" width="100%"><br><sub>C back to D round everything: costs 3</sub></td>
<td valign="top" width="50%"><img src="images/score/long.clear.png" alt="A link longer than half the drawing: without it" width="100%"><br><sub>D next to C: costs 0</sub></td>
</tr></table>

### A label crossed by a link: 3

A label with a line through it can no longer be read cleanly, its own link included (a label lying across its own line). When the engine chooses between drawings, the one with the fewest crossed labels comes first, whatever the rest costs. A label with no room beside its link goes on it instead, its ground breaking the line: that is not a crossing, but it reads less easily than a label beside its link, so it has a price of its own: turned along an upright stretch, 1; a number on the link, its text listed under the drawing, 2.

<table><tr>
<td valign="top" width="50%"><img src="images/score/label.costly.png" alt="A label crossed by a link: the fault" width="100%"><br><sub>the label under the line: costs 3</sub></td>
<td valign="top" width="50%"><img src="images/score/label.clear.png" alt="A label crossed by a link: without it" width="100%"><br><sub>the label beside it: costs 0</sub></td>
</tr></table>

### A link against the written order: 10

You write the boxes in an order, and a reader expects the drawing to read the same way. A link from a box written earlier to one written later that the drawing runs backwards (up, going down; left, going right) stops the reader as much as a link through a box. A strip folded into rows reads row by row, like lines of text.

<table><tr>
<td valign="top" width="50%"><img src="images/score/backward.costly.png" alt="A link against the written order: the fault" width="100%"><br><sub>drawn bottom to top, going down: costs 20</sub></td>
<td valign="top" width="50%"><img src="images/score/backward.clear.png" alt="A link against the written order: without it" width="100%"><br><sub>top to bottom, as written: costs 0</sub></td>
</tr></table>

## Order

### Boxes lined up: 3 for each line

Count the different places where boxes start: their left edges, and their top edges. Boxes that share a left edge (or a top edge) share one line. Each line costs as much as a crossing, so a drawing whose boxes stand in a few rows and columns, like a grid, costs less than one whose boxes are scattered.

<table><tr>
<td valign="top" width="50%"><img src="images/score/lines.costly.png" alt="Boxes lined up: the fault" width="100%"><br><sub>4 different left edges (and 4 tops): costs 24</sub></td>
<td valign="top" width="50%"><img src="images/score/lines.clear.png" alt="Boxes lined up: without it" width="100%"><br><sub>2 left edges (and 2 tops): costs 12</sub></td>
</tr></table>

### Boxes evenly spread: 1.5 × the boxes × how uneven the gaps are

For each box, measure the gap to its nearest neighbour. When every box has about the same gap the drawing reads calm; when some boxes huddle and others stand far off, it looks careless. The cost grows with how much those gaps differ (their standard deviation divided by their average) and with the number of boxes.

<table><tr>
<td valign="top" width="50%"><img src="images/score/spread.costly.png" alt="Boxes evenly spread: the fault" width="100%"><br><sub>gaps of 7, 7 and 103: costs about 5</sub></td>
<td valign="top" width="50%"><img src="images/score/spread.clear.png" alt="Boxes evenly spread: without it" width="100%"><br><sub>gaps of 40, 40 and 40: costs 0</sub></td>
</tr></table>

## Zone titles

### A zone title with no place with room: 3

A title stands in a corner, or turned up the zone's side, never in between: a title along an edge with a link between it and the border reads as that link's label. Its place keeps 8px from boxes and links, 6px from labels and 14px from a box standing on the border. Zones at one depth of nesting take the same orientation and, where they can, the same place. A title with no such place is squeezed (3), or, with no place at all, drawn over the links on its own ground (5, as a crossing).

<table><tr>
<td valign="top" width="50%"><img src="images/score/title.costly.png" alt="A zone title with no place with room: the fault" width="100%"><br><sub>beside the link, as if its label: costs 3</sub></td>
<td valign="top" width="50%"><img src="images/score/title.clear.png" alt="A zone title with no place with room: without it" width="100%"><br><sub>turned up the side: costs 0</sub></td>
</tr></table>

### A drawing bigger than its boxes need: 8 each time the area doubles

Compare the drawing's area with the area its boxes take. A drawing that spreads its boxes far apart, or leaves large empty corners, reads as scattered: each time its area doubles against its boxes, it costs 8 more (priced like the shape below).

<table><tr>
<td valign="top" width="50%"><img src="images/score/size.costly.png" alt="A drawing bigger than its boxes need: the fault" width="100%"><br><sub>a staircase, its corners empty: costs more</sub></td>
<td valign="top" width="50%"><img src="images/score/size.clear.png" alt="A drawing bigger than its boxes need: without it" width="100%"><br><sub>the same boxes close together: costs less</sub></td>
</tr></table>

## Shape

### A drawing too wide or too tall: 8 × log2(width ÷ height ÷ 3) when wider than 3:1; 8 × log2(0.8 ÷ (width ÷ height)) when taller than 1:1.25

A long strip fits neither a page nor a screen.

<table><tr>
<td valign="top" width="50%"><img src="images/score/shape.costly.png" alt="A drawing too wide or too tall: the fault" width="100%"><br><sub>about 6:1: costs 8</sub></td>
<td valign="top" width="50%"><img src="images/score/shape.clear.png" alt="A drawing too wide or too tall: without it" width="100%"><br><sub>about 2:1: costs 0</sub></td>
</tr></table>

## Where the score is used

- **Choosing a layout.** When nothing written decides it (the direction, zones side by side, how cycles are broken), the engine draws the diagram more than one way and keeps the lowest cost. Going down is kept unless going right costs over 3 less.
- **Tuning.** `npm run tune` and the playground's Tune button search the layout knobs for the lowest cost (see [how tuning works](how-tuning-works.md)).
- **Judging a change.** `npm run metrics -- --check` fails when the held-out set's total cost, or any hard fault, is higher than the saved baseline. When the score itself changes, the baseline's drawings are scored again with the new one (`TRACE_SCORER`), so the totals compare like with like.
- **Comparing with Mermaid.** See below.

## Trace and Mermaid scored alike

`npm run score:mermaid` has Mermaid (the version the comparison page loads) draw every held-out flowchart in a headless
browser, reads its drawing back (boxes, zones, links, labels) and scores it with the same `drawingCost`. The results
are kept in `metrics/mermaid.json`; `npm run metrics` prints both totals over the same diagrams, and the comparison page
gives both scores under each diagram.

So that both are judged alike:

- Mermaid draws its links as curves. They are scored as Trace scores its own curves (a data model's links): no bends,
  a crossing wherever two lines meet.
- Mermaid's labels sit on their link, and are scored as Trace's own labels on a link.
- A flow written bottom to top or right to left is mirrored first, so a link against the written order counts the same.
- Zone titles are not judged on either side: Mermaid always puts its own at the top centre.

Left out: sequence and architecture diagrams (only flowcharts are read back). Text widths come from the fonts of the
machine's browser, so the numbers can move a little from one machine to another. The tool needs Playwright and a
Chromium (dev dependencies only; `--chromium <path>` names one).

Over the 55 held-out flowcharts (Mermaid 11.17.2): Trace's drawings cost 7045 in all, Mermaid's 9187; Trace's have no
link through a box and no crossed label, Mermaid's 34 and 45; Trace's costs less on 45 of the 55.
