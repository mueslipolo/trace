// The fonts a standalone SVG carries, in Node: each face the drawing uses, cut from its font file (the Google Fonts
// packages among the dev dependencies, tools/measure.js finds them) down to the characters drawn in it, with
// opentype.js, and written into the SVG as a data: URL (the engine's embedFonts). A family whose package is not
// installed is left to the viewer's fonts, as before.
//
//   const { withFonts } = require('./fonts.js');
//   const svg = await withFonts(res.standalone('light'));
const fs = require('fs');
const { embedFonts, fontFaceCSS } = require('../src/trace.js');
const { face } = require('./measure.js');

let opentype = null;
try { opentype = require('opentype.js'); } catch (e) { /* no embedding without it */ }
const parsed = new Map();
const font = file => {
  if (!parsed.has(file)) { const b = fs.readFileSync(file); parsed.set(file, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))); }
  return parsed.get(file);
};

// one font file cut down to the characters of text (and the glyph a missing character is drawn with), as WOFF
function subset(file, text) {
  const f = font(file), glyphs = [f.glyphs.get(0)], seen = new Set([0]);
  for (const ch of text) {
    const g = f.charToGlyph(ch);
    if (g && g.index && !seen.has(g.index)) { seen.add(g.index); glyphs.push(g); }
  }
  for (const g of glyphs) if (!g.name) g.name = 'g' + g.index;
  const out = new opentype.Font({ familyName: f.names.fontFamily && f.names.fontFamily.en || 'Font', styleName: 'Regular', unitsPerEm: f.unitsPerEm, ascender: f.ascender, descender: f.descender, glyphs });
  return woff(sameDates(Buffer.from(out.toArrayBuffer()), fs.readFileSync(file)));
}

// opentype.js stamps the time it wrote a font in it: the font file's own dates instead, so one diagram always gives
// the same SVG (render-all --check compares bytes); then the checksums the dates are part of
function sameDates(sfnt, from) {
  const table = (b, tag) => { for (let i = 0, n = b.readUInt16BE(4); i < n; i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === tag) return { dir: 12 + i * 16, off: b.readUInt32BE(16 + i * 16 + 4), len: b.readUInt32BE(16 + i * 16 + 8) }; return null; };
  const sum = (b, off, len) => { let t = 0; for (let i = 0; i < len; i += 4) t = (t + (i + 4 <= len ? b.readUInt32BE(off + i) : Buffer.concat([b.subarray(off + i, off + len), Buffer.alloc(4)]).readUInt32BE(0))) >>> 0; return t; };
  const h = table(sfnt, 'head'), g = table(from, 'head');
  if (!h || !g) return sfnt;
  from.copy(sfnt, h.off + 20, g.off + 20, g.off + 36);
  sfnt.writeUInt32BE(0, h.off + 8);
  sfnt.writeUInt32BE(sum(sfnt, h.off, h.len), h.dir + 4);
  sfnt.writeUInt32BE((0xB1B0AFBA - sum(sfnt, 0, sfnt.length)) >>> 0, h.off + 8);
  return sfnt;
}

// an OpenType font as WOFF 1.0: the same tables, each deflated (a third of the size, read by every browser)
function woff(sfnt) {
  const zlib = require('zlib');
  const n = sfnt.readUInt16BE(4), tables = [];
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16, off = sfnt.readUInt32BE(o + 8), len = sfnt.readUInt32BE(o + 12), raw = sfnt.subarray(off, off + len);
    const z = zlib.deflateSync(raw, { level: 9 });
    tables.push({ tag: sfnt.subarray(o, o + 4), sum: sfnt.readUInt32BE(o + 4), len, data: z.length < len ? z : raw });
  }
  const pad = x => (x + 3) & ~3;
  let at = 44 + 20 * n;
  const dir = Buffer.alloc(20 * n), body = [];
  tables.forEach((t, i) => {
    t.tag.copy(dir, i * 20); dir.writeUInt32BE(at, i * 20 + 4); dir.writeUInt32BE(t.data.length, i * 20 + 8);
    dir.writeUInt32BE(t.len, i * 20 + 12); dir.writeUInt32BE(t.sum, i * 20 + 16);
    body.push(t.data, Buffer.alloc(pad(t.data.length) - t.data.length));
    at += pad(t.data.length);
  });
  const head = Buffer.alloc(44);
  head.write('wOFF', 0); sfnt.copy(head, 4, 0, 4); head.writeUInt32BE(at, 8); head.writeUInt16BE(n, 12);
  head.writeUInt32BE(12 + 16 * n + tables.reduce((t, x) => t + pad(x.len), 0), 16); head.writeUInt16BE(1, 20);
  return Buffer.concat([head, dir, ...body]);
}

// the @font-face rules for one family: the faces asked, each from the nearest file the family has (two faces that
// fall on one file are one rule, with the characters of both, at the file's own weight, so a family with no bold is
// thickened by the viewer as when it came from Google Fonts)
function loadFamily(family, faces) {
  if (!opentype) return '';
  const files = new Map();
  // Inter at the weight asked; a hand font and code, regular or bold, as the pages ask them from Google Fonts
  const snap = w => family === 'Inter' ? w : w >= 600 ? 700 : 400;
  for (const f of faces) {
    const got = face(family, snap(f.weight), f.italic);
    if (!got) return '';
    if (!files.has(got.file)) files.set(got.file, { ...got, text: '' });
    files.get(got.file).text += f.text;
  }
  return fontFaceCSS(family, [...files.values()].map(f => ({ weight: f.weight, italic: f.italic, url: 'data:font/woff;base64,' + subset(f.file, f.text).toString('base64') })));
}

const withFonts = svg => embedFonts(svg, async (family, faces) => loadFamily(family, faces));

module.exports = { withFonts, subset, available: () => !!opentype && !!face('Inter') };
