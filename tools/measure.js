// Text measurement for Node: the engine's own (measureText, one table of Inter's advance widths, src/inter-metrics.js),
// the same as every page uses, so a diagram is drawn the same in Node and in the browser. `fontFile(weight)` gives
// the Inter font files, which the PNG renderer loads and tools/build-metrics.js reads the table from; `monoFile` the
// JetBrains Mono ones for code, `handFile` the Kalam ones for the hand-drawn style.
const fs = require('fs');
const path = require('path');
const { measureText } = require('../src/trace.js');

const WEIGHTS = { 400: '400Regular', 500: '500Medium', 600: '600SemiBold', 700: '700Bold' };
function fontFile(weight, italic = false) {
  const w = [400, 500, 600, 700].reduce((a, b) => Math.abs(b - weight) < Math.abs(a - weight) ? b : a);
  try {
    const dir = path.dirname(require.resolve('@expo-google-fonts/inter/package.json'));
    const name = WEIGHTS[w] + (italic ? '_Italic' : '');
    const f = path.join(dir, name, `Inter_${name}.ttf`);
    return fs.existsSync(f) ? f : null;
  } catch (e) { return null; }
}

// JetBrains Mono for code runs in the PNGs (every glyph 0.6 em wide, as the engine measures code), regular or bold
function monoFile(weight = 400) {
  const name = weight >= 600 ? '700Bold' : '400Regular';
  try {
    const dir = path.dirname(require.resolve('@expo-google-fonts/jetbrains-mono/package.json'));
    const f = path.join(dir, name, `JetBrainsMono_${name}.ttf`);
    return fs.existsSync(f) ? f : null;
  } catch (e) { return null; }
}

// Kalam for the hand-drawn style (style hand) in the PNGs, regular or bold (the engine measures it as Inter: drawn at
// its size in HAND_FONTS, it takes the same room)
function handFile(weight = 400) {
  const name = weight >= 600 ? '700Bold' : '400Regular';
  try {
    const dir = path.dirname(require.resolve('@expo-google-fonts/kalam/package.json'));
    const f = path.join(dir, name, `Kalam_${name}.ttf`);
    return fs.existsSync(f) ? f : null;
  } catch (e) { return null; }
}

module.exports = { measure: measureText, fontFile, monoFile, handFile, hasInter: () => !!fontFile(400) };
