# Getting started

## Install

Trace is the npm package `trace-diagrams` (MIT, Node 20 or later):

```
npm install trace-diagrams          # in a project; or npx trace-diagrams … to run it once
```

Until it is published, install it from a clone of the repository: `npm install /path/to/trace`, or `npm pack` there
and `npm install` the `.tgz` it writes. To work on Trace itself, clone it and run `npm install` in it.

## Your first diagram

Write a file, `shop.trace`:

```
direction down
title "Shop"

pill user [user]: Customer
frame web "web" [blue] {
  app [server]: Shop app | Node.js
}
store db [database postgresql]: Orders DB

user -> app : HTTPS
app -> db : orders
```

Draw it:

```
npx trace-diagrams shop.trace shop.svg              # an SVG that follows light and dark mode, its fonts in it
npx trace-diagrams shop.trace shop.png --zoom 2     # a PNG (--dark for the dark theme)
npx trace-diagrams shop.trace shop.svg --watch      # draw again whenever the file changes
npx trace-diagrams render-all --root docs           # every .trace under docs, drawn next to itself
```

In the Trace repository, `node tools/render.js` and `node tools/render-all.js` are the same commands.

Mistakes are printed with their line number and what to write instead. The [manual](manual.md) has everything
you can write.

## The playground

```
npm run build
```

Open `dist/playground.html` in a browser: the text on the left, the drawing on the right, updated as you type (a
first drawing at once, then the clearer one when it is found).
The same build writes `dist/showcase.html` (twenty real diagrams with notes), `dist/features.html` (every
feature, with and without) and `dist/compare.html` (Trace beside Mermaid on real diagrams).

## In Markdown

A ```` ```trace ```` block in Markdown becomes the drawing when the site is built, with markdown-it or remark (each
drawing an `<img>` holding its SVG, its fonts in it, following the reader's light or dark setting; a diagram with a
mistake shows its text and what to write instead):

```js
// markdown-it (VitePress, Eleventy): renderAsync draws the blocks first
const md = require('markdown-it')().use(require('trace-diagrams/markdown-it'));
const html = await md.renderAsync(text);

// remark (unified, MDX, Astro, Docusaurus)
import { remark } from 'remark';
import remarkTrace from 'trace-diagrams/remark';
const file = await remark().use(remarkTrace).process(text);
```

Both take `{ theme: 'light' | 'dark', fonts: false, lang: ['trace'] }`. With remark-rehype, keep the HTML
(`allowDangerousHtml`). To draw the diagrams of a repository whose Markdown is shown as it is (GitLab, GitHub), see
[Diagrams in your markdown, from CI](ci-integration.md).

## In VS Code

The extension in `vscode/` draws ```` ```trace ```` blocks in VS Code's Markdown preview, and opens a preview beside a
`.trace` file (the button in the editor's title, or Trace: Open Preview to the Side), drawn again as you type. It
lays out in the preview itself, offline, lettered in the fonts it carries. It is not on the Marketplace yet: build it
with `npm run build:vscode`, then `npx @vscode/vsce package` in `vscode/`, and install the `.vsix` (Extensions: Install
from VSIX…).

## From your own code

In Node, in one call:

```js
const { renderTrace } = require('trace-diagrams/node');
const { svg, errors, warnings } = await renderTrace(source, { theme: 'dark' });   // or { format: 'png' }
if (errors.length) console.error(errors);           // [{ line, msg }], nothing drawn
```

Or the engine itself:

```js
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile, measureText } = require('trace-diagrams');   // import { compile } from 'trace-diagrams' works too

const res = await compile(source, measureText, ELK, {});
if (res.errors.length) console.error(res.errors);   // [{ line, msg }]
const svg = res.standalone('light');                // or 'dark', or no argument to follow the reader's theme
```

In a web page, load elkjs (`https://cdn.jsdelivr.net/npm/elkjs@0.9.3/lib/elk.bundled.js`) and the package's
`dist-npm/trace.browser.js` (the engine with its icons, as globals), and draw:

```js
// the drawing's style, once per page, under the class every drawing has (its own CSS would reach the whole page)
document.head.insertAdjacentHTML('beforeend', `<style>${diagramCSS(PALETTE.light, '.dg')}</style>`);
const res = await compile(source, measureText, ELK, {});
element.innerHTML = res.svg;
```

`measureText` measures in Inter from a table, the same in Node and in every browser, so a drawing is laid out alike
everywhere; it reads as laid out where it is lettered in Inter.

`res.warnings` lists what could be drawn but not as asked (an icon that could not load, a hint whose place was
taken).

A large diagram can take a few seconds: Trace tries many layouts and keeps the clearest. `{ quick: true }` makes one
drawing at once (the first layout that is valid, tidied up): tens of milliseconds for most diagrams. The playground
shows that first, then the clearer one, found in a Web Worker so that typing is never held up. In a worker,
elkjs needs a stand-in `self.document = {}` until the first `new ELK()` (see `playground/template.html`).

To have a pipeline draw the diagrams of a repository for you, see [Diagrams in your markdown, from CI](ci-integration.md).
