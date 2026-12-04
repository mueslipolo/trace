import { HAND_FONTS, handSlug, textFaces } from './style.mjs';


// Fonts carried in a standalone SVG, so it is lettered as it was laid out wherever it is opened, offline too: Inter
// (the font every text is measured in), the hand font of a hand-drawn drawing, JetBrains Mono for code (0.6 em a
// glyph, as the engine measures code). Only the faces the drawing uses, and in each only the characters it draws with
// it; the font data comes from the caller (Node: the font files, cut to those characters; a page: Google Fonts).

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = t => t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => e[0] !== '#' ? ENTITY[e] ?? all : String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)));
const attr = (tag, k) => { const m = tag.match(new RegExp(`\\s${k}="([^"]*)"`)); return m ? m[1] : null; };

// The faces an SVG of the engine draws text with: [{ family, weight, italic, text }], text the characters drawn in it
function fontFaces(svg) {
  const rules = textFaces();
  const root = (svg.match(/<svg\b[^>]*\sclass="([^"]*)"/) || [])[1] || '';
  const hand = Object.keys(HAND_FONTS).find(f => root.split(/\s+/).includes(handSlug(f)));
  const base = hand || 'Inter';
  const faces = new Map(), stack = [];
  for (const [tok, close, name, rest, txt] of svg.matchAll(/<(\/?)(text|tspan)\b([^>]*)>|<[^>]*>|([^<]+)/g)) {
    if (name) {
      if (close) { stack.pop(); continue; }
      const up = stack[stack.length - 1] || { family: base, weight: 400, italic: false };
      const cur = { ...up }, cls = (attr(rest, 'class') || '').split(/\s+/);
      for (const r of rules) if (r.classes.every(c => cls.includes(c))) { if (r.weight !== null) cur.weight = r.weight; if (r.italic !== null) cur.italic = r.italic; }
      const w = attr(rest, 'font-weight'), st = attr(rest, 'font-style'), fam = attr(rest, 'font-family');
      if (w) cur.weight = w === 'bold' ? 700 : +w;
      if (st) cur.italic = st === 'italic';
      if (fam && /monospace/.test(fam)) cur.family = 'JetBrains Mono';
      if (!tok.endsWith('/>')) stack.push(cur);
      continue;
    }
    if (txt === undefined || !stack.length) continue;
    const cur = stack[stack.length - 1], k = `${cur.family}|${cur.weight}|${cur.italic}`;
    if (!faces.has(k)) faces.set(k, { family: cur.family, weight: cur.weight, italic: cur.italic, chars: new Set() });
    for (const ch of decode(txt)) if (!/\s/.test(ch) || ch === ' ') faces.get(k).chars.add(ch);
  }
  return [...faces.values()].filter(f => f.chars.size).map(f => ({ family: f.family, weight: f.weight, italic: f.italic, text: [...f.chars].sort().join('') }));
}

// @font-face rules for one family: faces [{ weight, italic, url }] (url a data: URL, or any URL the viewer can reach)
const fontFaceCSS = (family, faces) => faces.map(f => `@font-face{font-family:'${family}';font-style:${f.italic ? 'italic' : 'normal'};font-weight:${f.weight};src:url(${f.url})}`).join('');

// The SVG with its fonts in it. load(family, faces) gives the @font-face rules for one family (fontFaceCSS), or ''
// when it has none: that family is then left to the viewer's fonts as before. Async, as a page fetches them.
async function embedFonts(svg, load) {
  const byFamily = new Map();
  for (const f of fontFaces(svg)) { if (!byFamily.has(f.family)) byFamily.set(f.family, []); byFamily.get(f.family).push(f); }
  let css = '';
  const got = new Set();
  for (const [family, faces] of byFamily) {
    const rules = await load(family, faces);
    if (rules) { css += rules; got.add(family); }
  }
  if (!css) return svg;
  let out = svg;
  // the hand font is in the drawing: it is not asked from Google Fonts too
  out = out.replace(/@import url\('https:\/\/fonts\.googleapis\.com\/css2\?family=([^:&']+)[^']*'\);/g, (all, fam) => got.has(fam.replace(/\+/g, ' ')) ? '' : all);
  // code is drawn in the font it was measured in when it is there
  if (got.has('JetBrains Mono')) out = out.replace(/font-family="ui-monospace/g, `font-family="'JetBrains Mono', ui-monospace`);
  return out.replace(/(<svg\b[^>]*>)/, `$1<style>${css}</style>`);
}

export { embedFonts, fontFaceCSS, fontFaces };
