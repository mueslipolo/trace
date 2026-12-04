// Trace in Node, in one call: a diagram's text to a standalone SVG (its fonts in it) or a PNG. What the command line,
// the Markdown plugins and the tools share.
//
//   const { renderTrace } = require('trace-diagrams/node');
//   const { svg, errors, warnings } = await renderTrace(text, { theme: 'dark' });
//   const { png } = await renderTrace(text, { format: 'png', zoom: 2 });
//
// errors: [{ line, msg }], each saying what to write instead (nothing is drawn then); warnings: strings (an icon that
// could not load, a hint that could not be followed), with something drawn all the same.
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile } = require('../src/trace.js');
const { measure } = require('../tools/measure.js');
const { withFonts } = require('../tools/fonts.js');

// options: theme 'light' | 'dark' (else the SVG follows the reader's setting; a PNG is light), format 'svg' | 'png',
// fonts false to leave the fonts out of the SVG, zoom for a PNG (1.5), lineOffset (lines put before the author's text)
async function renderTrace(text, { theme = null, format = 'svg', fonts = true, zoom = 1.5, lineOffset = 0 } = {}) {
  const res = await compile(String(text), measure, ELK, { lineOffset });
  if (res.errors.length) return { errors: res.errors, warnings: [] };
  if (res.empty) return { errors: [{ line: 1, msg: 'There is nothing to draw: write at least one node or link (a -> b)' }], warnings: [] };
  const out = { errors: [], warnings: res.warnings || [], title: res.model.title || '' };
  if (format === 'png') {
    const { toPng, available } = require('../tools/png.js');
    if (!available()) throw new Error('PNG output needs @resvg/resvg-js: npm install @resvg/resvg-js');
    out.png = toPng(res.standalone(theme || 'light'), { zoom, dark: theme === 'dark' });
    return out;
  }
  const svg = res.standalone(theme);
  out.svg = fonts ? await withFonts(svg) : svg;
  return out;
}

// the same as an <img> for an HTML page: the drawing keeps its own style and fonts (an inline SVG's style would reach
// the whole page), follows the reader's light or dark setting, and its title is the alt text
async function traceImg(text, options = {}) {
  const r = await renderTrace(text, { ...options, format: 'svg' });
  if (r.errors.length) return { ...r, html: errorHtml(text, r.errors) };
  const alt = (r.svg.match(/aria-label="([^"]*)"/) || [])[1] || 'Diagram';
  return { ...r, html: `<img class="trace-diagram" alt="${alt}" src="data:image/svg+xml;base64,${Buffer.from(r.svg).toString('base64')}">` };
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// a diagram that cannot be drawn: its text, and what to write instead, line by line
const errorHtml = (text, errors) => `<div class="trace-error"><p>${errors.map(e => `Line ${e.line}: ${esc(e.msg)}`).join('<br>')}</p><pre><code>${esc(text)}</code></pre></div>`;

module.exports = { renderTrace, traceImg, errorHtml };
