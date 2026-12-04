# Trace

Draw architecture and network diagrams from plain text.

Trace is a diagram-as-code tool inspired by Mermaid: you write nodes, links and zones in a text file, and it lays
them out for you.

Mermaid draws what you write, but you can't tell it where things go, so a large diagram often comes out tangled.
Trace lets you add a hint where it matters (this firewall sits on that border, these services go side by side), so
the diagram comes out the way you would have drawn it yourself.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/online-shop.dark.png">
  <img src="docs/images/online-shop.png" alt="An online shop in production, drawn by Trace: customers and partners through a CDN, then an edge firewall, the DMZ, an internal firewall, four services and a DB firewall to four data stores, every tier in four straight columns; an observability zone beside the tiers collects the firewalls' logs on one joined line; four numbered notes explain the hints." width="760">
</picture>

<!-- source examples/playground/online-shop.trace "The Trace source of this drawing" -->
<details><summary>The Trace source of this drawing</summary>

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

## Why Trace

- **Without hints, at least as good as Mermaid.** Write nodes and links only, and the automatic layout must read
  at least as well as Mermaid's drawing of the same diagram. This is measured on 59 real diagrams, drawn three ways
  (as written, with hints, and by Mermaid) on the comparison page: `npm run build`, then `dist/compare.html`.
  Mermaid's drawings are scored by the same measure as Trace's (`npm run score:mermaid`, which reads them back from
  the browser): over the 55 flowcharts, no link through a box and no crossed label in Trace's, 34 and 45 in
  Mermaid's, and Trace's reads clearer on 45 of them ([how scoring works](docs/how-scoring-works.md#trace-and-mermaid-scored-alike)).
- **With hints, a neat and organised diagram** (maybe better than the one you had in mind). Rows and columns,
  `[span]`, `[bridge]`, side zones, `align`, `mark`, `[gather]`, `tree`, notes, icons and logos: each is optional, and
  each says something the layout cannot guess.
- **Or let it search.** `npm run tune` (or the playground's Tune button) tries hundreds of layouts and keeps the
  clearest, saved as one line in your file.

## Tuning

When the automatic drawing is close but not quite there, let Trace search for a better one:

```
npm run tune -- diagram.trace
```

A genetic search tries hundreds of layouts for about a minute: the direction, ELK's placement, spacing, and rows,
`span` and `bridge` where they fit. It keeps the clearest by its own measure (few crossings and bends, boxes lined up
and evenly spread) and writes it as one line at the end of the file, so the diagram is drawn that way every time:

```
tuned v0.1.0, direction down, seed 4187, place brandes, spacing 0.8, rows ad+recommendation+catalog+cart, span frontend
```

The playground's Tune button does the same in 30 seconds. What you write wins: a direction, spacing or rows of your
own are never tuned, and the line is yours to keep, edit or delete. A real run in pictures:
[How tuning works](docs/how-tuning-works.md).

## Text in, diagram out

```
direction down
pill users [user]: Customers
frame dmz "DMZ" [orange] {
  fw [bridge span firewall]: Edge firewall
  lb [loadbalancer]: Load balancer
}
store db [database postgresql]: Orders DB
users -> fw : 443/tcp
fw -> lb
lb -> db : 5432/tcp
note fw : stateful, geo-block
```

Nodes are a name and a label (`a: Label | a note under it`), links are arrows with an optional label, and
everything else is optional: a kind (`state`, `store`, `pill`, `final`…), a tag (`[bad]`, `[dashed]`, an icon
such as `[database]` or a technology logo such as `[postgresql]`), a zone around a group. Orthogonal links,
rounded corners, arrowheads that stop short of the box, hops where two links cross, labels with a halo, light
and dark: the style is built in. The full language is in the [manual](docs/manual.md); twenty real diagrams with
their notes are on the showcase page (`dist/showcase.html`).

## On a sheet, or by hand

Every drawing sits on a sheet, like a drafting plan: a light border round it, the title on top, and in a corner a
title block with any keys you like (author, date, version). `title "..." block` puts the title and caption in the
block too. It goes bottom right unless you name another corner, and the sheet grows rather than cover the drawing;
`sheet off` leaves the border out.

One line, `style hand`, draws the same diagram as if sketched with a pen, as Excalidraw does: wobbly lines,
outlines gone round twice, hatched zones, hand lettering (Kalam, or another such as `style hand "Caveat"`). The
layout does not move, the icons stay crisp, and the same text always gives the same sketch. Handy for a proposal
you want people to argue with.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/sketch.dark.png">
  <img src="docs/images/sketch.png" alt="A checkout sketch drawn by hand by Trace: customers, a storefront and a checkout API in a hatched Shop zone, a fraud check with a question mark, payments and an orders database, on a sheet with a title block in the bottom right corner holding the title, a caption and author, date and status." width="420">
</picture>

<!-- source examples/playground/sketch.trace "The Trace source of this sketch" -->
<details><summary>The Trace source of this sketch</summary>

```
style hand
direction down
title "Checkout, first sketch" block
caption "To discuss on Monday: where does the fraud check go?"
title-block {
  author: Yves
  date: 2026-12-03
  status: draft
}

pill users [user]: Customers
frame app "Shop" [blue] {
  web [app-window react]: Storefront
  api [server]: Checkout API
}
ask fraud [shield]: Fraud check?
store db [database postgresql]: Orders DB
pay [credit-card stripe]: Payments

users -> web : 443/tcp
web -> api
api -> fraud
api -> db : 5432/tcp
api -> pay : 443/tcp, mTLS
```

</details>
<!-- /source -->

## Use it

```
npx trace-diagrams diagram.trace diagram.svg       # or .png; --dark, --zoom 2, --watch; render-all --root docs
```

In Markdown, `trace-diagrams/markdown-it` and `trace-diagrams/remark` draw ```` ```trace ```` blocks when the site is
built; `vscode/` is an extension that draws them in VS Code's Markdown preview and previews `.trace` files
([getting started](docs/getting-started.md)). To work on Trace:

```
npm install
npm test
node tools/render.js examples/cases/dmz.trace dmz.svg     # or .png; --dark, --zoom 2, --watch
npm run build        # dist/playground.html (live editor), dist/showcase.html (twenty real cases),
                     # dist/features.html (every feature with and without), dist/compare.html (Trace beside Mermaid)
npm run tune -- diagram.trace   # search for a clearer layout, saved as a tuned line in the file
npm run metrics      # layout quality over the examples and a held-out set of real diagrams
npm run diff         # what your changes do to every drawing: those that moved, before and after in dist/diff.html
npm run bench        # how long each diagram takes, against your last saved run (-- --save)
npm run fuzz         # random diagrams, seeded, checked against every rule a drawing must keep
npm run build:docs   # the pictures in this README and the docs
```

- [Getting started](docs/getting-started.md): install, your first diagram, the playground, Markdown, VS Code, using Trace from code.
- [The manual](docs/manual.md): everything you can write, then how to make a diagram look right.
- [Coming from Mermaid](docs/coming-from-mermaid.md): the same things side by side, and a converter.
- [How it works](docs/how-it-works.md): the layout, step by step, in pictures.
- [How tuning works](docs/how-tuning-works.md): `npm run tune` and the Tune button, a real run in pictures.
- [Diagrams in your markdown, from CI](docs/ci-integration.md): a pipeline draws the .trace files and commits the images; GitLab, GitHub or any CI.
- [Roadmap](ROADMAP.md): what is next.

Trace is MIT licensed (`LICENSE`). Icons are Lucide's (ISC) and technology logos Simple Icons' (CC0; the logos are
trademarks of their owners), see `third-party/`; the fonts a drawing carries are under the SIL Open Font License.
