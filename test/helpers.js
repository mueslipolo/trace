// What every test file uses: the engine, the text measure, the example files, a few geometry checks, and
// compileFile, which compiles each example file once per run and hands the same result to every test that asks
// (the tests read the results, none changes them).
const fs = require('fs');
const path = require('path');
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile, parse, FONT_NOTE } = require('../src/trace.js');
const { measure } = require('../tools/measure.js');

const root = path.join(__dirname, '..');
const files = ['playground', 'cases', 'cases/simple', 'holdout/full'].flatMap(g =>
  fs.readdirSync(path.join(root, 'examples', g)).filter(f => f.endsWith('.trace')).map(f => path.join('examples', g, f)));

const overlap = (a, b, m = 0) => a.x < b.x + b.w - m && b.x < a.x + a.w - m && a.y < b.y + b.h - m && b.y < a.y + a.h - m;
const owns = (frame, n) => { for (let p = n.parent; p; p = p.parent) if (p === frame) return true; return false; };
const readFx = n => fs.readFileSync(path.join(root, 'test/fixtures', n), 'utf8');
const frameBox = (res, id) => res.rm.frames.find(f => f.f.id === id);
const within = (res, b) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= res.rm.width + 0.5 && b.y + b.h <= res.rm.height + 0.5;
const noOverlap = (res, a, b) => !(a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1);

// the links that leave or reach a box where a zone border crosses it (a bridge), on that border or closer than 6px:
// they would set off along it. One line per such end
const endsOnBorder = res => {
  const out = [];
  for (const n of res.rm.nodes) for (const r of res.rm.edges) {
    if (!r.pts || r.pts.length < 2 || r.e.a === r.e.b) continue;
    for (const p of [r.e.a === n.id && r.pts[0], r.e.b === n.id && r.pts[r.pts.length - 1]].filter(Boolean)) {
      const lr = Math.abs(p.x - n.x) < 0.5 || Math.abs(p.x - n.x - n.w) < 0.5, tb = Math.abs(p.y - n.y) < 0.5 || Math.abs(p.y - n.y - n.h) < 0.5;
      for (const f of res.rm.frames) {
        const acrossX = f.x < n.x + n.w && n.x < f.x + f.w, acrossY = f.y < n.y + n.h && n.y < f.y + f.h;
        const hs = acrossX ? [f.y, f.y + f.h].filter(y => y > n.y + 1 && y < n.y + n.h - 1) : [], vs = acrossY ? [f.x, f.x + f.w].filter(x => x > n.x + 1 && x < n.x + n.w - 1) : [];
        if ((lr && hs.some(y => Math.abs(p.y - y) < 6)) || (tb && vs.some(x => Math.abs(p.x - x) < 6))) out.push(`${r.e.a} -> ${r.e.b} at ${n.id}, on the border of zone ${f.f.id}`);
      }
    }
  }
  return out;
};

const cache = new Map();
const compileFile = file => {
  if (!cache.has(file)) cache.set(file, compile(fs.readFileSync(path.join(root, file), 'utf8'), measure, ELK, {}));
  return cache.get(file);
};

module.exports = { fs, path, ELK, compile, parse, FONT_NOTE, measure, root, files, overlap, owns, readFx, frameBox, within, noOverlap, compileFile, endsOnBorder };
