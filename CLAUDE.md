# Trace

Trace draws architecture and network diagrams from plain text. It is diagram as code inspired by Mermaid: you write
nodes, links and zones, it lays them out, and hints let you say where things go when it matters.

The core idea (the owner's): take what people love in Mermaid (diagram as code, easy to write, automatic
layout) and add what makes the drawing look good. Two rules follow, and every change is judged by them:

- **Full auto layout comes first.** A diagram written with no help (nodes, links, zones) must read at least as
  well as Mermaid's. That is what the held-out set measures (`examples/holdout/`, `npm run metrics`). An engine
  change may not raise its total drawing cost (`drawingCost`, which also counts order: boxes on few edge lines,
  evenly spread) nor any hard fault (a diagram that fails, a link through a box, boxes on top of each other, a zone
  over a box not its own, a crossed label); the other counts may trade (two bends for better order) and are
  reported (the owner, November 2026). `npm run metrics -- --check` applies the rule;
  `npm run diff` lists every drawing a change alters and draws them before and after (`dist/diff.html`), the page
  the owner reviews, and a change meant to alter nothing passes `npm run diff -- --check`. When the score itself changes,
  the baseline's drawings are scored with the new one (`TRACE_SCORER`), and the owner reviews every drawing the change
  alters, before and after, before it is committed (the owner, November 2026). A hint must never be needed for a
  drawing to be correct.
- **Hints take it to the next level.** Every layout feature is optional and says something the engine cannot
  guess (these links are one, this is a hierarchy, this is the main path). A hint that carries meaning is never
  turned on by default (`tree`, `gather`, `[main]`, a reversed link; the owner turned the org-chart drawing into the
  `tree` line for that reason). A hint that only places things (a direction, rows and columns, `align`, a side
  zone, `span`, `bridge`) is what the engine should find by itself: it tries it, and keeps it when the drawing is
  clearer by its own cost (`drawingCost`). What the author writes always wins over what the engine guesses
  (decided by the owner, November 2026). The `full/` versions of the held-out diagrams show what the hints add.
- **Every rule is general.** A layout rule states a principle that holds for any diagram; it is never shaped to
  improve the diagrams in the repository (no threshold, special case or tie-break chosen because it fixes one of
  them). Fitting the rules to the test diagrams is the worst thing this project can do: they would look better on
  the diagrams we know and worse on everyone else's (the owner, November 2026). Design and debug on
  `examples/cases/` and `test/fixtures/`; the held-out set only measures, and when a held-out diagram had to be
  looked into to find a cause, say so.
- **ELK first; a tidy-up step only for what ELK cannot know.** ELK does the layering, the order, the placement and
  the routing. A step after it is right for what is Trace's own (boxes on a zone border, spans, buses, zone titles,
  notes, rails, tables). Before adding a step that moves boxes or reroutes links, ask why ELK did not do it: most
  often Trace hid something from it (each zone laid out alone, so ELK never sees the links between zones; rows and
  columns handed over as fixed blocks) or did not use one of its options. Fix that input first; patch the drawing
  only when ELK cannot be told. A decision between ELK's results is made by the drawing's own cost (`drawingCost`),
  once tidied up. A step that improves the drawing has to earn its place on the held-out set: switched off
  (`TRACE_SKIP=name`), the held-out cost must rise; one that changes nothing there is a fix for the diagrams we know,
  and goes. A step that prevents a fault (links on top of each other, a link through a box, a crossed label) is kept
  when a test shows the fault it prevents, however rare. Related steps are also switched off together, as one may
  stand in for another. One router only: a link that needs a new route gets it from the router in `rerouteBlocked`,
  never from a new one. The held-out set grows (public C4 and Mermaid sources) whenever it starts to steer
  decisions: the more it is used, the less it tells (the owner, November 2026).
- **A late step never breaks what ELK guaranteed.** The rules every drawing keeps are defined once, in
  `drawingFaults` (no boxes on top of each other, no zone over a box not its own, no two zones on top of each other,
  no slanted link, no link through a box, no link turning within 10px of its box): after every tidy-up step the engine checks them, and a step that breaks one
  that held before it is undone (`rm.undone` says which and why). A link left through a box counts only after the
  router, whose job it is to reroute it. A test asks that no step is ever undone, in any example, held-out diagram or
  fixture: a step that needs the safety net is mended at its source (the owner, November 2026).

The rendered cases in `examples/cases/` are the quality bar: when in doubt about how something should look, follow the style rules below and look at those.

The project started in a claude.ai conversation. Everything decided there is captured in this
file and in `docs/`, which is written for users: `docs/manual.md` (the language, then part 2, the checklist for
making a diagram look right: read it before drawing or restyling a case), `docs/getting-started.md`,
`docs/coming-from-mermaid.md`, `docs/how-it-works.md`, `docs/how-scoring-works.md` (every term of `drawingCost`, its price and
why: a change to the score changes that page in the same commit) and `docs/how-tuning-works.md` (a run of the tuner in pictures, drawn by
`tools/build-tuning.js` with a seeded search, so it is the same at every build). Read `ROADMAP.md` before picking up work.

`docs/how-it-works.md` shows the layout in pictures, one per step of the tidy-up, drawn by `tools/build-algorithm.js`
(`npm run build:docs`); a new step needs a one-line caption and a sketch there. Each step is a rule the owner asked
for in a review: never undo one without asking. The ELK quirks that cost debugging sessions are comments next to
the code they concern ("ELK lesson").

## Layout of the repository

- `src/engine/*.mjs`: the engine, as ES modules: the language (`tags`, `parse-helpers`, `parse`, `text`, `tuned`,
  `assets` for icons, logos and text widths), the layout (`size`, `layout`, `choose-layout`, `layout-once`, `elk`,
  `router`, `labels`, `geometry`, `zones`, `junctions`, `sequence`), one file per tidy-up step in `tidy/` and per
  zone step of `layoutOnce` in `place/`, the drawing (`render`, `draw`, `sheet`, `style`, `hand`, the title helpers, `fonts`: the faces a standalone SVG
  carries, `embedFonts`),
  `score` (`drawingCost`, `drawingFaults`) and `compile`; `index.mjs` exports the API. They share no top-level name.
  `types.d.ts` describes the model, the drawing and what `compile` returns; the modules name them in JSDoc
  (`@param {import('../types').Drawing} rm`) and `npm run types` (TypeScript, `tsconfig.json`) checks them.
- `src/trace.js`: the engine in one script, made from the modules by `npm run build:engine` (`tools/build-engine.js`:
  each module in the order it lists, without its import and export lines): never edit it by hand. Node requires it
  (CommonJS export at the bottom) and the pages inline it (plain globals); a test fails when it is out of date, and
  another runs the modules themselves as ES modules and checks they draw the same. A new module goes in the order
  list, after the modules its top-level constants are made from.
- `src/lucide-core.js`, `src/lucide-names.js`, `src/lucide.js`: icon data generated by `npm run build:icons`
  from the `lucide-static` dev dependency (ISC licence in `third-party/lucide-LICENSE`). Core = the named
  icons, bundled in pages; names = every Lucide name, bundled; full set = Node only, pages fetch other
  icons on demand. Never edit by hand; to name a new common icon, add it to `CORE` and `ICON_ALIASES`.
- `src/logo-core.js`, `src/logo-names.js`: technology logos generated by the same `npm run build:icons` from the
  `simple-icons` dev dependency (CC0, `third-party/simple-icons-LICENSE`; the logos are their owners' trademarks).
  Core = the common logos, bundled in pages; names = every logo name, bundled; Node takes any other from
  `simple-icons`, pages fetch it. To bundle another, add it to `LOGO_CORE` in `tools/build-icons.js`; short
  names live in `LOGO_ALIASES` in `src/engine/assets.mjs`.
- `src/inter-metrics.js`: Inter's advance widths, generated by `tools/build-metrics.js` (in `npm run build:icons`) from the
  font files. The engine measures text with it everywhere (`measureText`, which Node tools and every page pass to
  `compile`), so a diagram and its tuned line give the same layout in Node and in the browser. Never edit by hand.
- `examples/playground/*.trace`: the examples shown in the playground, among them `icons.trace`.
- `examples/cases/*.trace`: twenty real-world diagrams in their *full* form (icons, rows and columns,
  span and bridge, reversed links), with notes in `cases.json` (what Trace uses, what is still missing).
  `examples/cases/simple/*.trace` are the same diagrams as you would write them with no layout help,
  generated from the full ones by `npm run simplify` (`tools/simplify.js`); a test fails when they are
  out of date. Together they are the regression suite and the showcase.
- `examples/holdout/`: real diagrams from public C4 and Mermaid sources, adapted to Trace with no layout help;
  the held-out check for layout rules (`npm run metrics`, `tools/metrics.js`). Each has its Mermaid version
  (`.mmd`), and `full/<name>.trace` is the same diagram written with every feature (never measured).
  `npm run build:compare` writes `dist/compare.html`: the plain and full Trace drawings rendered in Node and written
  into the page as SVG, the Mermaid one drawn live in the browser (`-- --out <file>` to write it elsewhere; exits 1
  when a diagram cannot be drawn). Mermaid sources are converted with `tools/mermaid-to-trace.js`. Sources and
  licences in its README.
- `examples/features/`: one small before/after pair per language feature (`<id>.before.trace`, `<id>.after.trace`) and the text
  in `features.json`; `npm run build:features` draws them in `dist/features.html`. A feature can switch an automatic tidy-up off
  for its "before" (`beforeOff`: `fold`, `merge`, `tidy`), which is what `compile(..., { off: [...] })` does.
- `playground/template.html`: the live editor page. `playground/showcase-template.html`: the page that draws the cases
  with their notes. `playground/features-template.html`, `playground/compare-template.html`: the features and
  comparison pages. All but the comparison page get the icon and logo data and `src/trace.js` inlined by the build
  (the comparison page gets its Trace drawings already rendered).
- `docs/images/`: the pictures in `README.md` and the docs, PNGs drawn by `npm run build:docs`
  (`tools/build-docs-images.js`, which lists them; the README ones also in dark). Never edit by hand.
  Every diagram shown in the docs comes with its Trace source in a collapsible block: put
  `<!-- source path/to/file.trace "label" -->` and `<!-- /source -->` under the picture and `npm run build:docs`
  (`tools/doc-sources.js`) writes the file between them; a test fails when a block is out of date.
- `tools/`: `build-engine.js` (`npm run build:engine`: `src/trace.js` from the modules), `build-playground.js`, `build-showcase.js`, `build-features.js`, `build-compare.js` (the pages, to `dist/`),
  `build-pages.js` + `vendor.js` (`npm run build:pages`: the three pages with elkjs served from the site, for GitLab Pages; `ci/gitlab/pages.yml`),
  `build-icons.js` (icon and logo data), `render.js` (one file to SVG or PNG), `snapshots.js` (all examples to `out/`),
  `simplify.js` (the simple forms), `metrics.js` (layout quality), `tune.js` (`npm run tune`: a genetic search over the
  layout parameters, written into the diagram as a `tuned` line), `mermaid-to-trace.js` (Mermaid to Trace, plainly),
  `measure.js` and `png.js` (text widths and PNGs in Node), `fonts.js` (the fonts a standalone SVG carries, cut from the
  Google Fonts packages with opentype.js, as WOFF; `render.js` and `render-all.js` embed them unless `--no-embed-fonts`), `render-all.js` (every .trace file under a folder, next to
  itself, with a check mode), `build-stress.js` (`npm run build:stress`: the stress gallery, `dist/stress.html`, each layout
  rule drawn at growing crowding and in mixed diagrams, with its hard faults counted, to see that it degrades gracefully),
  `drawings.js` (draws every example, held-out diagram and fixture in parallel worker processes, with the engine of
  any tree), `diff-drawings.js` (`npm run diff -- [ref]`: every drawing at a git ref and in the working tree, those whose
  geometry or picture differs listed and shown before and after in `dist/diff.html`; `--check` exits 1 on any change),
  `bench.js` (`npm run bench`: compile time per diagram, against a local baseline in `bench/`, saved with `-- --save`),
  `fuzz.js` (`npm run fuzz`: seeded random diagrams through `drawingFaults`, the safety net and the drawing checks;
  a diagram with a fault becomes `test/fixtures/fuzz-<seed>.trace`, one per cause, once its cause is mended).
- `bin/trace-diagrams.js`: the npm package's command line (`tools/render.js` and `tools/render-all.js` under it).
  `lib/`: what the package offers beyond the engine: `node.js` (`renderTrace`, `traceImg`: text to a standalone SVG
  with its fonts, a PNG, an `<img>`), `markdown-it.js` and `remark.mjs` (```` ```trace ```` fences drawn when a site is
  built), with `node.d.ts`; `src/trace.d.ts` types the engine's API. `package.json` `files` lists what is shipped (a
  test follows every require from the entry points); `npm pack` first runs `tools/build-npm.js`, which writes
  `dist-npm/trace.browser.js` (the engine for a page, as the pages inline it). MIT (`LICENSE`).
- `vscode/`: the VS Code extension: ```` ```trace ```` blocks drawn in the Markdown preview (`extendMarkdownIt` leaves
  a block, `media/preview.js` draws it in the preview) and a preview beside a `.trace` file. `npm run build:vscode`
  (`tools/build-vscode.js`) fills `media/` with elkjs, the engine and the fonts cut to Latin text; its version is the
  package's (a test checks it).
- `ci/`: what a pipeline needs to draw a repository's diagrams and commit them (publish.sh, the image, the GitLab
  component, the GitHub workflow); `docs/ci-integration.md` is the user page.
- `test/`: `layout.test.js` (every example lays out with no errors, no overlapping nodes, no frame covering a node
  that isn't its own, no link through a node, no two links on top of each other, no slanted link), `features.test.js`
  (a test per feature and engine rule; `test/fixtures/` holds the scenarios that are not examples), `svg-paths.js` (the
  drawn links read back from the SVG, for the checks of what the eye sees), `tools.test.js` (bench and diff), `package.test.js` (the package, the command line, the Node API, the Markdown
  plugins, the VS Code extension's Markdown part), `fuzz.test.js`, `lint.test.js` (`npm run lint`, ESLint with
  `eslint.config.js`, and `npm run types`), `pages.test.js`
  (the pages, the docs and their pictures, the simple forms). `npm test` runs the files in parallel; `helpers.js`
  compiles each example once per run (`compileFile`) for every test that reads it.
- Palette and classes are fixed in `PALETTE` and `diagramCSS()`; output must work in light and
  dark (`prefers-color-scheme` in the standalone SVG, page theme in the playground).
- Node label: bold 13px name, muted 11px note under it. Edge labels: muted 11px with a halo.
- Orthogonal links with 7px rounded corners; arrowheads end just short of the box.
- Semantic kinds, not colours: box, store, engine, state, pill, ask, start, final; tags ok, bad,
  dashed, muted; frames green, blue, orange, purple, grey.
- Orthogonal links only; where two cross, the horizontal one hops over the vertical one.
- Icons in the ink colour; technology logos in one colour too (ink in the icon's place, the note's grey when
  small beside the technology's name), never brand colours. Marks and concentrator bars likewise.
- Restraint: no shadows, no gradients, no colour without meaning.
- Every drawing sits on a sheet, as on a drafting table: two fine rules round it (`sheet off` leaves them out), and
  the title, caption and `title-block` keys as one title block sharing those rules in a corner, bottom right unless
  the author names another; the title and caption cells carry no label. The block never covers the drawing: the
  sheet grows. The title stands above the drawing, on the left (`top-center`, `top-right` move it), with its
  caption; `title "..." block` puts both in the block (the owner, December 2026).
- An arrowhead never sits on a curve: the corner next to a head is rounded only on the straight the head leaves free,
  and is sharp when that straight is shorter than the head (`roundPath`'s `heads`; the owner, December 2026). Asking
  `alignJogs` for the room instead raised the held-out cost and crossed a label (December 2026). Likewise a hop keeps
  clear of a head, of a corner (its own radius) and of a joint; a data model's curve turns level `BEZ_LEVEL` from the
  table; the hand style keeps the stretch under a head straight. `test/svg-paths.js` reads the drawn SVG back and a
  test checks every drawing for it.
- A merged line is unbroken: every point where a bus's line parts is a joint (`rm.joins`, drawn as a railway
  switch), in a tree's bars as in `mergeHubs`, so no piece starts where another's corner is rounded off (the white
  notch the owner found, December 2026). A test checks that every end of a drawn line touches a box, a zone or a line.
- `style hand` draws the same layout as by a pen, as Excalidraw does (`sketchShapes`, on the renderer's shapes: bowed stretches, outlines gone
  round twice, hatched zones, seeded by place), lettered in Kalam or another font of `HAND_FONTS`
  (`style hand "Caveat"`), each at the size where it takes Inter's measured room, so the layout never changes; icons
  and logos stay crisp (the owner, December 2026). Everything drawn with a line is sketched, data models included
  (their curves waver, their row rules and crow's feet too).

## Naming

The name is Trace, without an accent (it was briefly “Tracé”). The npm name `trace` is taken;
the package is `trace-diagrams`, files use `.trace`.

## Conventions

- Error messages tell the person what to write instead, and carry a line number.
- In examples and docs, a port on a link always names its protocol: `443/tcp`, `514/udp`, `8443/tcp, mTLS`.
- UI text uses typographic apostrophes and quotes; code and syntax keep straight ones.
- Don't add dependencies to the engine beyond elkjs without a reason (the package's optional ones: resvg for PNGs,
  opentype.js and the Inter, JetBrains Mono and Kalam packages for the fonts an SVG carries); pages load elkjs 0.9.3 as a
  UMD script from jsDelivr, pinned. The comparison page also loads Mermaid 11.17.2 the same way (older
  releases cannot read the `align` lines of the Mermaid architecture examples).
