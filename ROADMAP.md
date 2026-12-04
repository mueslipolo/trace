# Roadmap

What is left to do, by theme, the most wanted first. What is done is described in `docs/manual.md` and
`docs/how-it-works.md`, and its history is in git.

## The plan from the project review (December 2026)

The owner asked for every improvement of the review, one step at a time, each with its tests and docs, the engine
byte-identical unless the step says otherwise (decisions: MIT licence; a Markdown plugin and a VS Code preview; fonts
embedded in standalone SVGs; Playwright to lay out Mermaid and score it as Trace is scored).

1. Done (December 2026). Benchmark (`npm run bench`) and picture diff (`npm run diff -- <ref>`): every later step proves it changed
   nothing, or shows what it changed.
2. Done (December 2026). Visual-defect rules: an arrowhead on a straight at least as long as the head; a merged line
   unbroken at its joints. They found heads on hops and on data-model curves and in the hand style, and the white
   gap at a joint (a tree's bars and a straight-through branch had no joints), all mended.
3. Done (December 2026). Fuzzing (`npm run fuzz`): seeded random diagrams through `drawingFaults`, the safety net and
   the drawing checks; each cause found has a fixture (`test/fixtures/fuzz-<seed>.trace`). Mended: `alignJogs` moving
   one link of a tree's bar, joints closer than two switch curves, `sameSizeLines` growing a box over a zone not its
   own, `alignTierColumns` sliding a box into a zone it touched or leaving a link turning at a box, `simplifyPts`
   leaving a slanted stretch, a 10px stretch read as 9.99999. Seed 215 was mended in step 12; some diagrams of 18
   boxes take 50 to 85s.
4. Done (December 2026). `src/trace.js` split into modules (parser, model, layout, one file per tidy-up step, router, score, renderer,
   sheet, hand style), bundled into one script for the pages; output byte-identical.
5. Done (December 2026). JSDoc types for the model and the drawing (`src/engine/types.d.ts`, checked by `npm run types`)
   and a linter (`npm run lint`, ESLint's recommended rules), both in `npm test`. They found unused variables and
   dead code (removed), no bug; output identical.
6. Done (December 2026). The renderer builds shapes (`el` in `src/engine/svg-util.mjs`: an element, its attributes in
   order, what it holds) and prints them as SVG once (`printSVG`); the hand style redraws the shapes (`sketchShapes`)
   instead of rewriting the SVG text with regular expressions. Output byte-identical, plain and hand.
7. Done in part (December 2026). Measured first: ELK is a tenth of the time and is never asked the same graph twice in
   one compile (a cache would not hit); the tidy-up is the rest, two thirds of it in the router. The winning candidate
   is now put back as its tidy-up left it instead of being placed and tidied again (`tidy.reuse`), and rip-up-and-reroute
   no longer routes each link alone twice: about 20% faster on the slowest diagrams (event-driven-orders 30s to 24s),
   output identical. The 4s target needs the router (step 8).
8. Done in part (December 2026). The router's search without maps or an array per heap entry, each grid point's
   boxes looked up once, the box and link lookups without sorting where only a yes or a count is wanted: twice as
   fast again (event-driven-orders 24s to 12s), output identical. Compared with Mermaid 11.17.2 on the held-out set:
   44ms against 419ms for the median diagram, 40 to 110 times on 20 boxes or more; Trace tries about 150 layouts
   where Mermaid makes one. The 2s target needs a smaller search (what each try and tidy-up step is worth, measured).
   Then (the owner's analysis, December 2026: every tidy-up step and layout try switched off in turn over the held-out
   and showcase diagrams): the try putting an external service at the top changed no drawing and went; the router no
   longer searches for a detour or a second look that could not be short enough to be kept. Held-out set 60s to 48s,
   output identical. Left to decide: alignJogs, reorderEnds and spreadEnds lower the held-out cost when switched off;
   squareUp and alignTitleEdges change pictures the score does not see.
   Then, output identical again: mergeHubs checks its bus paths against an index of the other links, and tests a
   lane's first step once; reorderEnds costs each moved end and each pair once, not once per order; the router's
   search stops once no cheaper route can come. Held-out set 48s to 37s (Mermaid: 2.2s). ELK is now a third of the
   time; Trace's own placing under 1%. Judging tries before tidying them (before any tidy-up, or after the cheap steps
   only) raised the held-out cost at every margin, and was dropped.
9. Done for the playground (December 2026). `compile(..., { quick: true })` makes one drawing: the first valid way of
   placing the zones, tidied up, none of the other tries (held-out set: median 40ms, at most 0.25s, in Node; the full
   search 0.5s median, 7.5s at most). Speed is not a goal in itself: drawings are often made in a pipeline, pretty
   comes first, and a run only has to stay reasonable in time and resources (the owner, December 2026). The playground shows it at once, then the full search's drawing
   from a Web Worker (stopped and started again when the text changes). The final drawing is the same as before. ELK
   lesson: elk.bundled.js in a worker needs a stand-in `document` until the first `new ELK()`. Left: the showcase and
   features pages (they still draw on the page). Found on the way: a detour round a zone in a row from the row's last
   box went out to infinity (only the router hid it), and simplifySnakes turned 8px from a box where 10 is the rule.
10. Done (December 2026). The held-out set grown from 36 to 59: 23 Mermaid diagrams from the GitLab, OpenTelemetry,
   Kubernetes and Linkerd documentation, converted and committed before being drawn (examples/holdout/README.md).
   Drawn once, they showed one fault, in the OpenTelemetry collector diagram (a held-out diagram, looked into to find
   the cause): a link that ends on a zone itself was left off the zone's border when a step moved or resized the
   zone. Mended at the source, each with its fixture (`test/fixtures/zone-end-*.trace`) and a test over every drawing
   (a link that ends on a zone ends on its border): `alignRows` slides such an end with its zone; `fitFrames` and
   `sameTitleCorners` carry it to the zone's new border (`followZones`); a link laid out to what a zone holds (the flat
   layout) is cut where it meets the zone's border (`endOnZoneBorders`). Two drawings changed (otel-agent-team cheaper,
   collector deployments 0.5 dearer for its mended end); baseline saved with the new set (held-out cost 7425).
   Left: `layoutOnce` hands over the ends of such links on the inner edge of the zone's padding; later steps put them
   on the border, so no drawing shows it.
11. Tidy-up steps that no longer earn their place proposed for removal (`TRACE_SKIP`), each approved by the owner.
   Done (December 2026): every step switched off in turn over the 59 held-out diagrams and the cases. Twenty earn
   their place by the score; five it does not settle (reorderEnds, alignJogs, spreadEnds, squareUp, alignTitleEdges)
   were shown before and after (https://claude.ai/artifact/ETeU4wLqXeKPMegD2MUKnw), and the owner kept all five:
   they make the drawing nicer. The score does not see what squareUp and alignTitleEdges do (same cost either way).
12. The stress gallery's faults and the fuzzer's seed 215, mended at their source (the white gap at a joint was
   mended in step 2). Done (December 2026): the gallery went from six drawings with a fault to two, and now counts
   slanted links too. Mended, each with its fixture (`test/fixtures/stress-*.trace`, `fuzz-215`, `fuzz-255`) and a test:
   the router, when the route it finds lies on another link, searches again with lanes 10px beside the other links
   and may set off from a free place on a side where another link already leaves or arrives; on a side crowded with
   ends it may arrive in the middle of the widest gap (it found no place at all before); `spreadEnds` slides an end only
   when the stretch after it runs along the side (seed 215: ELK hands over a link half a pixel off at a zone border it
   crosses, and the slide slanted it by the whole slide); a concentrator's trunk leaving its bar along it stays straight
   when its end is put on the bar's middle line; `uncrossSteps` keeps every leg 10px long (seed 255, beyond the 100
   seeds run before). Tried and dropped, as no test showed the fault they prevent and the held-out set did not gain:
   squaring ELK's half pixel when its points are read back, `alignJogs` giving a step back, `spreadEnds` refusing a
   slide onto another link. Held-out cost 7420 (−5), cases −7. Left: a hub whose 36px side has no room for one more end
   (in-and-out, 12) and a span box whose links ELK sends from one point (mix-network, 9).
13. Done: Mermaid's drawings scored with `drawingCost` (Playwright, dev only). `npm run score:mermaid`
   (`tools/mermaid-score.js`) has Mermaid 11.17.2 draw each held-out flowchart in headless Chromium, reads the drawing
   back (boxes, zones, links sampled every 6px, labels; the parser gives the written order and what each zone holds) and
   scores it as Trace's: curves with no bends, labels on their link, bottom-to-top and right-to-left mirrored, zone
   titles not judged on either side. Kept in `metrics/mermaid.json` (a test fails when the held-out set or the Mermaid
   version changes without it); `npm run metrics` prints both totals, the comparison page both scores under each
   diagram. Over 55 flowcharts (2 sequence and 2 architecture diagrams skipped): Trace 7045, Mermaid 9187; links
   through a box 0 against 34, crossed labels 0 against 45; Trace cheaper on 45. README and how-scoring-works say so.
   `npm audit`: two low-severity advisories in KaTeX, through Mermaid, dev only.
14. Done: a standalone SVG carries its fonts. `embedFonts` (`src/engine/fonts.mjs`) finds the faces it draws with
   (Inter at each weight, italic runs, the hand font, JetBrains Mono for code) and the characters in each; the caller
   gives the font data: `tools/fonts.js` cuts the font files to those characters with opentype.js and writes them as
   WOFF, the dates fixed so one diagram gives the same bytes (`render.js`, `render-all.js`; `--no-embed-fonts`); the
   playground's Copy SVG and Download ask Google Fonts for just those characters (`text=`), and give the SVG without
   them where they cannot (the site built for a closed network never asks). About 10 to 20 KB a drawing. The eleven
   hand fonts are dev dependencies, so PNGs are lettered in the font named (not Inter). `compile(..., { lineOffset })`
   takes the lines a page puts first off every line number (the features page's Hand-drawn toggle; the showcase shows
   the line it adds, so its numbers already match). A tuned line starts with the version of Trace that found it
   (`tuned v0.1.0, ...`, `TRACE_VERSION`, kept equal to package.json's): another version draws it with a note to tune
   again; a line with no version draws as before. The scoring page's Mermaid section moved into its generator
   (`tools/build-scoring.js`: written by hand in step 13, the build would have wiped it). The tuning page is drawn
   again (its line now has the version; its pictures follow the engine of steps 2 to 13). Left: the pictures of how
   it works were last drawn at step 1, and drawn again they would take some held-out diagrams as the clearest
   examples (it looks at every diagram under `examples/`).
15. Done: MIT (`LICENSE`); the npm package `trace-diagrams`, ready and not published (`npm publish` is the owner's):
   `require('trace-diagrams')` and `import` give the engine (`src/trace.d.ts` types it), `trace-diagrams/node` one call
   from text to SVG (its fonts in it), PNG or `<img>`, `dist-npm/trace.browser.js` the engine for a page (made by
   `npm pack`); a test follows every require from the entry points into the shipped files. The fonts an SVG carries
   come from optional dependencies (opentype.js, Inter, JetBrains Mono, Kalam), PNGs from resvg as before; the other
   hand fonts stay dev dependencies (an SVG in one of them asks Google Fonts as before, a PNG is lettered in Inter).
   The command line: `trace-diagrams a.trace a.svg` and `trace-diagrams render-all --root docs`. Markdown:
   `trace-diagrams/markdown-it` (`md.renderAsync`, as markdown-it renders synchronously) and `trace-diagrams/remark`
   draw ```` ```trace ```` blocks as an `<img>` each (an inline SVG's style would reach the whole page), or the text
   and what to write instead. VS Code (`vscode/`): the blocks drawn in the Markdown preview, in the preview itself,
   offline, in the fonts it carries, and a preview beside a `.trace` file that keeps the last good drawing while the
   text has a mistake; checked in Chromium, not yet in VS Code itself; not on the Marketplace (`npm run build:vscode`,
   then `vsce package`). A clean install from the packed `.tgz` was tried: the command line, `require`, `import`, the
   Node API and markdown-it work.

## Next (wanted by the owner)

0. **User journeys ("parcours utilisateurs"), drawn as a flow in lanes** (the owner chose design A of three, December
   2026; mock-ups: https://claude.ai/artifact/N1yxvcdWjLX3hTb4WCLJkJ). Done: `lane id "Title" [colour] { ... }`, a band
   the whole length of the diagram per actor, in the order written, the flow across them (going right or down);
   `journey` numbers the steps in reading order (from the start, the main path first; a link that closes a loop goes
   back), `[no-number]`; the `screen` and `system` kinds. ELK lays out the whole flow in reading order, each box is
   then given its lane's band and ELK routes the links with its interactive strategies (`place/placeLanes.mjs`); a box
   ELK does not keep in its band is put back and its links rerouted by the router. Left: a long link going back can
   zigzag when its route is rebuilt (going down); B, screens as wireframes with links leaving from their buttons (a
   later step, built like tables); C, a journey map (a grid, not a diagram), not chosen.
1. **One language, fewer names** (from the review of the language, November 2026). Done: `[gather]` on links and
   nodes (`[join]` its older name), `[icon-top]` (`top` its older name), side zones written with `side` in the docs,
   zone titles with a colon, a warning for an arrow inside a link label, dotted names kept for table columns. Left:
   named gathered sets (`[gather tokens]`) and `[apart]`, only if a real diagram needs them. Not done: a warning for
   a name that is both a tag and an icon (it would fire on every `[bridge]`, a Lucide icon too).
2. **From Mermaid** (the owner's picks). Done: link styles (`==>` or `[main]` thick, `-x` or `[refused]` a cross
   end) and text formatting (`**bold**`, `*italic*`, `` `code` ``), code drawn in JetBrains Mono in the PNGs on every
   system (a font devDependency, 0.6 em a glyph as the engine measures code).
3. **A smarter automatic layout** (the owner, November 2026: rather than recommend hints, find them). Hints that
   only place things are tried by the engine and kept when the drawing is clearer (`drawingCost`); hints that carry
   meaning stay opt-in; what the author writes wins. Done: the direction (a diagram with no direction and no placement
   written is also drawn going down), unlinked members of a zone side by side going down, link labels beside their
   link going down (a row only when there is no room). Tried and dropped: zones fed by one node side by side
   (rows alone, without span and bridge, help as often as they hurt; kept only when clearer, only one diagram
   changed). The score sees order (boxes on few edge lines, evenly spread: what the full versions win). Tuning:
   `npm run tune` runs a genetic search over the layout parameters and saves the winner as a `tuned` line (k8s-platform:
   cost 229 to 175). The playground has a Tune button (30 seconds,
   Stop keeps the best so far, the line goes into the source). The tuner also tries structure
   (rows of boxes or zones fed by one node, span for the node that feeds a chosen row, bridge for a box between two
   zones): online-boutique 26%, multi-region-saas 19%, office-network 17% clearer. Tried and dropped: the order of
   siblings as a gene (swap two siblings): with the same budget it helped three held-out diagrams (multi-region-saas
   up to 10 points) and hurt two more (office-network up to 33: the search spreads thinner); and `align` for linked pairs as
   a gene (every linked pair in different containers): no measurable gain (1327 against 1328 over six diagrams, two
   runs each; the spread between runs is larger than the effect). A placement solver (an exact model of positions,
   given ELK's order) stays an idea for later (the owner: not now).
   Target: close the gap between each held-out diagram and its `full/` version.

## Layout quality: open problems

- A bridge between rows (a firewall on a horizontal border while the diagram flows right).
- The per-zone layout gives up when even the margin route is blocked; a short jogged stub would let more through.
- Links along a zone border: Kafka in the flat layout, the margin stub in zero trust, a `[join]` link in the full
  event-driven orders.
- A link label crossed by a link through a narrow gap (office network, full: backup to NAS).
- Dense publish/subscribe and log fan-ins stay tangled even with rows (event-driven orders, security operations).
  Tried and dropped (November 2026): gathering links of one style whatever their labels (each label on its branch):
  it made buses where none were needed (a proxy's fan-out, its labels on the shared trunk) and missed the log links
  (held-out cost +40). Done: a bus joined zone by zone (the members of a zone meet on a line just outside it, every
  zone on one side, kept when clearer), now that the score counts how much line is drawn; no held-out diagram takes
  it yet, a zone's line must run clear of the other zones on its way to the bus.
- Two links leaving one box that cross once (their ends already swapped on the box) could swap their steps and their
  places on the box: tried (hybrid, the load balancer to the app servers), it made one held-out diagram 4 worse.
- The way of placing the zones is chosen by the drawing's cost once tidied up (it counted bends): held-out 162
  better, 23 fewer crossings. The compound layout as the default was measured and dropped (November 2026, 36
  held-out diagrams): compound alone costs 8% more than the choice by cost (4885 against 4523), the per-zone layout
  alone 9% more (4931); compound wins on 16 diagrams (k8s-platform, office-network, security operations) and loses
  most where many zones stand side by side (eshop-containers, bigbank-deployment, techtribes), with no fault either
  way. The choice takes the best of both; the per-zone layout and the steps that mend it stay. Left: lanes (a row or
  column holding a zone) still force the per-zone layout, since compound cannot draw them; and the time this costs (the metrics run went from 46s to 57s, the largest diagrams
  about twice as slow: the candidates' trial tidy-ups, mostly the router).
- Boxes linked across a gap between zones lined up, so the links drop straight and the gap closes (the owner liked the
  mock-up of the hybrid case: 114px shorter); and AWS's 63px above its VPC, more than its title needs.
- The OpenTelemetry held-out diagram stays busy (one node used by most of the diagram, no zones in the source).
- The hub case is busy: Orders' links cross inside the zone, the login links run round the whole drawing.
- Members of a gathered set in several columns of a zone reach its line round each other (hub: Search, Catalog).
- ELK sometimes puts a label below a horizontal link.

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

- Every tidy-up step was measured (November 2026, `TRACE_SKIP`): four that did nothing went (pullSides,
  sameSizeFrames, clearFrames, fitSpans). Left to look at: slideToStraighten earns nothing on the held-out set alone
  or with the other jog steps; it is kept by a test on the full eShop (a full version, never measured: fair to test
  on). It mends what the per-zone layout leaves (a link from deep inside nested zones to a box outside them; a small
  fixture does not need it, ELK draws such a link straight), so it goes if the compound layout becomes the default;
  alignJogs helps the held-out set (38) and hurts the examples (33), perhaps
  against their rows and columns.

- Simplify the layouts: make the per-zone layout as good as the flat one where both are valid, then drop the flat
  layout and `straightenSpans`.
- Speed on large diagrams: the full GitLab component diagram (about 80 links) took over four minutes in Node; the
  router is now about 4 times faster (cells, a heap, each move costed once) and ELK is asked once per graph (1818
  runs over the examples down to 1027), to measure again. What is left is ELK itself (up to 16 different graphs per
  diagram, one per way of placing the zones tried); skipping some would mean guessing the loser before trying it.
- Playground: share a diagram by link, syntax highlighting.

## Decided against, or tried and not kept (so they are not redone)

- Ordering each zone's boxes by where their neighbours outside it stand (a second layout pass, the zone laid out alone
  being blind to them): measured alone, held-out 1 better with one crossing more, examples unchanged (November 2026).
  It only helped a grid of zones through the lane layout's choice, and choosing lane layouts by the drawing's cost
  slid rows written by the author into a staircase (CI/CD) and made the README diagram taller: rows written in a
  column keep their grid placement, chosen as before.

- Placement statements (`place app below dmz`, `proxy beside fw`): where a node stands is written with rows,
  columns and zones (owner, November 2026).
- A snake (rows flowing alternately right and left), as a feature or automatically: write a row right to left, or
  use one column (owner, November 2026).
- Mermaid's thirty node shapes: kinds and icons say what a node is. Mermaid's diagram types that are not boxes and
  links (class, Gantt, pie, quadrant, XY chart, sankey, radar, git graph, timeline, user journey, requirement,
  kanban, packet, block, treemap): out of scope (owner, November 2026). Its sequence and state extras (activation
  bars aside) are not picked for now.
- A fixed pixel width (`width 200`): breaks when a label changes; `same-width` says the relation instead.
- An "opener" mark or link style for a connection opened one way while traffic flows the other: the label says it.
- A "call back" style for links running back into the previous column (k8s): mocked as a loop and as a return
  lane; today's routing kept (owner, November 2026).
- A grid of tables: zones by domain already work, and no arrangement beat the automatic layout.
- Routing links that go against the flow through the gaps between zones: shorter, but many more crossings (head
  office network: 7 instead of 1).
- Centring the head of a drawing over the widest row: ELK already centres it over what it feeds; moving it cost
  crossings and bends (held-out +4 bends, examples +28).
- Link labels made to take no room in the layout (ELK's `edgeLabels.inline`, or labels given to ELK at 1 px): no
  effect, or 7 more crossings and 10 more bends on the held-out set.
