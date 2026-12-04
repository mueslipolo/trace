// Text measurement for Node: the engine's own (measureText, one table of Inter's advance widths, src/inter-metrics.js),
// the same as every page uses, so a diagram is drawn the same in Node and in the browser. `fontFile(weight)` gives
// the Inter font files, which the PNG renderer loads and tools/build-metrics.js reads the table from; `monoFile` the
// JetBrains Mono ones for code, `handFile` the hand fonts' (Kalam unless another is named); `face` any font of an installed Google Fonts package.
const fs = require('fs');
const path = require('path');
const { measureText } = require('../src/trace.js');

// A font file from its Google Fonts package (@expo-google-fonts/<name>, dev dependencies): the weight nearest the one
// asked that the family has (a family with no bold gives its regular, which a browser thickens), italic or not.
// Returns { file, weight, italic } or null when the package is not installed.
function face(family, weight = 400, italic = false) {
  let dir;
  try { dir = path.dirname(require.resolve(`@expo-google-fonts/${family.toLowerCase().replace(/\s+/g, '-')}/package.json`)); } catch (e) { return null; }
  const have = fs.readdirSync(dir).map(d => d.match(/^(\d00)([A-Za-z]+)(_Italic)?$/)).filter(Boolean)
    .map(m => ({ weight: +m[1], italic: !!m[3], file: path.join(dir, m[0], `${family.replace(/\s+/g, '')}_${m[0]}.ttf`) }))
    .filter(f => fs.existsSync(f.file));
  const pool = have.some(f => f.italic === italic) ? have.filter(f => f.italic === italic) : have;
  // the nearest weight; between two as near, the heavier above 400 and the lighter below, as a browser picks
  const best = pool.sort((a, b) => Math.abs(a.weight - weight) - Math.abs(b.weight - weight) || (weight > 400 ? b.weight - a.weight : a.weight - b.weight))[0];
  return best || null;
}
const file = (family, weight, italic) => { const f = face(family, weight, italic); return f ? f.file : null; };
// Inter at the weights the drawing uses (400, 500, 600, 700), the font every text is measured in
const fontFile = (weight, italic = false) => { const f = face('Inter', weight, italic); return f && f.weight === [400, 500, 600, 700].reduce((a, b) => Math.abs(b - weight) < Math.abs(a - weight) ? b : a) ? f.file : null; };
// JetBrains Mono for code runs (every glyph 0.6 em wide, as the engine measures code), regular or bold
const monoFile = (weight = 400) => file('JetBrains Mono', weight >= 600 ? 700 : 400);
// a hand font for the hand-drawn style (style hand), Kalam unless another is named (the engine measures it as Inter:
// drawn at its size in HAND_FONTS, it takes the same room), regular or bold
const handFile = (weight = 400, family = 'Kalam') => file(family, weight >= 600 ? 700 : 400);

module.exports = { measure: measureText, face, fontFile, monoFile, handFile, hasInter: () => !!fontFile(400) };
