// SVG to PNG with @resvg/resvg-js (optional). Text is drawn with the real Inter files when the font
// devDependency is installed (the same font the layout measures), otherwise the PNG has shapes and no text.
const { fontFile, monoFile, handFile } = require('./measure.js');
let Resvg = null;
try { ({ Resvg } = require('@resvg/resvg-js')); } catch (e) { /* PNGs are optional */ }

function available() { return !!Resvg; }

// the SVG as resvg reads it, and the font files to draw it with
function forResvg(svg) {
  // resvg ignores paint-order, so drop the halo; it does not read the CSS font shorthand, so spell it out
  let clean = svg.replace(/ halo/g, '').replace(/font:12px Inter,[^}]*\}/g, 'font-family:Inter;font-size:12px}');
  // code runs in labels want a monospace font: JetBrains Mono from the font devDependency (0.6 em a glyph, as the
  // engine measures code), so a PNG is the same on every system; else the first of these found on the system (else
  // they are drawn in Inter). resvg takes one family name, not a list, so the list is replaced by that font's name
  const own = monoFile(400) ? [[monoFile(400), 'JetBrains Mono'], [monoFile(700), null]] : null;
  const mono = own ? own[0] : [['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 'DejaVu Sans Mono'], ['/System/Library/Fonts/Menlo.ttc', 'Menlo'],
    ['C:\\Windows\\Fonts\\consola.ttf', 'Consolas']].find(([f]) => require('fs').existsSync(f));
  if (mono) clean = clean.replace(/font-family="ui-monospace[^"]*"/g, `font-family="${mono[1]}"`);
  // the hand-drawn style's lettering: its font from the font devDependencies, named alone (resvg takes one family),
  // and no @import (resvg fetches nothing); a hand font not installed is lettered in Inter, at the hand font's size
  clean = clean.replace(/@import url\([^)]*\);/g, '');
  const hands = [];
  clean = clean.replace(/font-family:'([^']+)',"Segoe Print"[^;}]*/g, (all, name) => {
    if (!handFile(400, name)) return all;
    if (!hands.includes(name)) hands.push(name);
    return `font-family:${name}`;
  });
  const files = [...[400, 500, 600, 700].flatMap(w => [fontFile(w), fontFile(w, true)]), ...(own ? own.map(o => o[0]) : [mono && mono[0]]), ...hands.flatMap(h => [handFile(400, h), handFile(700, h)])].filter(Boolean);
  return { svg: clean, files };
}

// svg: a standalone SVG string. theme: 'light' | 'dark' (a fixed theme draws its own background).
function toPng(svg, { zoom = 1.25, dark = false, crop = null } = {}) {
  if (!Resvg) throw new Error('PNG output needs @resvg/resvg-js: run npm install');
  const { svg: clean, files } = forResvg(svg);
  const font = files.length ? { loadSystemFonts: false, fontFiles: files, defaultFontFamily: 'Inter' } : undefined;
  const img = new Resvg(clean, { background: dark ? '#181b21' : 'white', fitTo: { mode: 'zoom', value: zoom }, font }).render();
  if (!crop) return img.asPng();
  // a part of the drawing, cut from the pixels: resvg 2.6 can fail on a view box that cuts through arrowheads
  const k = zoom, x0 = Math.max(0, Math.round(crop.x * k)), y0 = Math.max(0, Math.round(crop.y * k));
  const w = Math.min(img.width - x0, Math.round(crop.w * k)), h = Math.min(img.height - y0, Math.round(crop.h * k));
  const px = img.pixels, out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) px.copy(out, y * w * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4);
  return encodePng(out, w, h);
}

// RGBA pixels to a PNG file (no filter, deflated)
function encodePng(rgba, w, h) {
  const zlib = require('zlib');
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const table = encodePng.t || (encodePng.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
  const crc = b => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
module.exports = { toPng, available, forResvg };
