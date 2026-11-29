// Text measurement for Node: the engine's own (measureText, one table of Inter's advance widths, src/inter-metrics.js),
// the same as every page uses, so a diagram is drawn the same in Node and in the browser. `fontFile(weight)` gives
// the Inter font files, which the PNG renderer loads and tools/build-metrics.js reads the table from.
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

module.exports = { measure: measureText, fontFile, hasInter: () => !!fontFile(400) };
