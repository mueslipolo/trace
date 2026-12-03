import { FONT_NOTE, FONT_TITLE, sizeLabel, sizeNode, wrap } from './size.mjs';


// ---------------------------------------------------------------- layout

// ---- sequence diagrams (see layoutSequence)

// Participants run across the top in the order they were first mentioned; time runs down. Messages are
// the links, in the order written; notes, and loop/alt/opt/par groups, sit between them. The result has
// the shape the renderer already draws: boxes (participants and notes), frames (groups) and links
// (lifelines, messages, dividers), so icons, kinds, tags and the light and dark themes all apply.
async function layoutSequence(model, measure) {
  const parts = [...model.nodes.values()];
  for (const n of parts) sizeNode(n, measure);
  model.edges.forEach((e, i) => { e.i = i; e.lab = sizeLabel(e.label, measure); });
  const TOP = 16, H = Math.max(36, ...parts.map(n => n.h));
  for (const n of parts) n.h = H;
  const idx = new Map(parts.map((n, i) => [n.id, i]));
  const k = parts.length;

  // notes: wrap the text and size the box
  const notes = model.events.filter(ev => ev.type === 'note');
  for (const nt of notes) {
    nt.lines = wrap(nt.text, FONT_NOTE, 210, measure);
    nt.w = Math.ceil(Math.max(...nt.lines.map(l => measure(l, FONT_NOTE)))) + 20;
    nt.h = nt.lines.length * 14 + 14;
  }

  // distance between neighbouring lifelines: boxes must not touch, and every message label, self message
  // and two-participant note must fit in the span it crosses (shortest spans first)
  const d = parts.slice(1).map((n, i) => (parts[i].w + n.w) / 2 + 28);
  const need = [];
  for (const ev of model.events) {
    if (ev.type === 'msg') {
      const a = idx.get(ev.e.a), b = idx.get(ev.e.b);
      if (a === b) { if (a < k - 1) need.push({ lo: a, hi: a + 1, v: 52 + (ev.e.lab ? ev.e.lab.w : 0) }); }
      else need.push({ lo: Math.min(a, b), hi: Math.max(a, b), v: (ev.e.lab ? ev.e.lab.w : 0) + 44 });
    } else if (ev.type === 'note' && ev.ids.length === 2) {
      const a = idx.get(ev.ids[0]), b = idx.get(ev.ids[1]);
      if (a !== b) need.push({ lo: Math.min(a, b), hi: Math.max(a, b), v: ev.w - 30 });
    }
  }
  need.sort((x, y) => (x.hi - x.lo) - (y.hi - y.lo));
  for (const r of need) {
    const have = d.slice(r.lo, r.hi).reduce((t, v) => t + v, 0);
    if (have < r.v) { const add = (r.v - have) / (r.hi - r.lo); for (let i = r.lo; i < r.hi; i++) d[i] += add; }
  }
  const cx = [parts[0].w / 2];
  for (let i = 1; i < k; i++) cx.push(cx[i - 1] + d[i - 1]);
  const X = id => cx[idx.get(id)];

  const edges = [], nodes = [...parts], frames = [], texts = [];
  const open = [];       // groups being filled
  const closed = [];
  let y = TOP + H + 26, minX = 0, maxX = cx[k - 1] + parts[k - 1].w / 2, noteN = 0;
  const reach = (x1, x2) => { for (const b of open) { b.x1 = Math.min(b.x1, x1); b.x2 = Math.max(b.x2, x2); } minX = Math.min(minX, x1); maxX = Math.max(maxX, x2); };
  for (const ev of model.events) {
    if (ev.type === 'msg') {
      const e = ev.e, ca = X(e.a), cb = X(e.b), lab = e.lab, lh = lab ? lab.h : 0;
      if (e.a === e.b) {
        const ys = y + 6, w = 34;
        edges.push({ e, pts: [{ x: ca, y: ys }, { x: ca + w, y: ys }, { x: ca + w, y: ys + 22 }, { x: ca, y: ys + 22 }], lab: lab ? { x: ca + w + 6, y: ys + 11 - lh / 2, anchor: 'start' } : null });
        reach(ca - 8, ca + w + (lab ? lab.w + 8 : 8));
        y = ys + 22 + 18 + Math.max(0, lh - 22);
      } else {
        const ay = y + lh + 14;
        edges.push({ e, pts: [{ x: ca, y: ay }, { x: cb, y: ay }], lab: lab ? { x: (ca + cb) / 2, y: ay - 6 - lh, anchor: 'middle' } : null });
        reach(Math.min(ca, cb) - 8, Math.max(ca, cb) + 8);
        y = ay + 18;
      }
    } else if (ev.type === 'note') {
      const [a, b] = ev.ids.map(X);
      let x;
      if (ev.where === 'over') { const w = ev.ids.length === 2 ? Math.max(ev.w, Math.abs(b - a) + 40) : ev.w; ev.w = w; x = ev.ids.length === 2 ? Math.min(a, b) - 20 : a - w / 2; }
      else if (ev.where === 'left of') x = a - 12 - ev.w;
      else x = a + 12;
      nodes.push({ id: '_note' + (++noteN), type: 'node', kind: 'store', name: '', note: '', nameLines: [], noteLines: ev.lines, textH: ev.lines.length * 14, padX: 10, w: ev.w, h: ev.h, x, y: y + 4, tags: [], parent: null, iconMarkup: null });
      reach(x, x + ev.w);
      y += ev.h + 18;
    } else if (ev.type === 'blockStart') {
      const b = { block: ev.block, y1: y, x1: Infinity, x2: -Infinity, depth: open.length, dividers: [] };
      open.push(b);
      y += 30;
    } else if (ev.type === 'divider') {
      const b = open[open.length - 1];
      if (b) { b.dividers.push({ y: y + 2, title: ev.title, word: ev.word }); y += 28; }
    } else if (ev.type === 'blockEnd') {
      const b = open.pop();
      if (!b) continue;
      b.y2 = y + 2;
      closed.push(b);
      y += 18;
    }
  }
  const bottom = y + 8;

  // groups: wide enough for what is inside, each one a little wider than the groups it holds
  const byDepth = closed.slice().sort((p, q) => q.depth - p.depth);
  for (const b of byDepth) {
    if (b.x1 === Infinity) { b.x1 = cx[0] - 20; b.x2 = cx[k - 1] + 20; }
    b.x1 -= 14; b.x2 += 14;
    for (const c of closed) if (c !== b && c.depth === b.depth + 1 && c.y1 >= b.y1 && c.y2 <= b.y2) { b.x1 = Math.min(b.x1, c.x1 - 8); b.x2 = Math.max(b.x2, c.x2 + 8); }
    minX = Math.min(minX, b.x1); maxX = Math.max(maxX, b.x2);
  }

  // everything moves right if something reaches past the left edge
  const dx = 16 - minX;
  for (const n of nodes) { if (n.kind === 'store' && n.id.startsWith('_note')) n.x += dx; else { n.x = cx[idx.get(n.id)] - n.w / 2 + dx; n.y = TOP; } }
  for (const r of edges) { r.pts.forEach(p => { p.x += dx; }); if (r.lab) r.lab.x += dx; }
  const lifelines = parts.map((n, i) => ({ e: { a: n.id, b: n.id, tags: ['muted'], dashed: true, start: false, end: false, label: '', lab: null, lifeline: true }, pts: [{ x: cx[i] + dx, y: TOP + H }, { x: cx[i] + dx, y: bottom }], lab: null }));
  const dividers = [];
  for (const b of closed) {
    const f = { type: 'frame', id: '_seq' + frames.length, title: b.block.kind + (b.block.title ? '  ' + b.block.title : ''), tags: ['grey'], items: [], parent: null };
    f.titleW = measure(f.title, FONT_TITLE);
    frames.push({ f, x: b.x1 + dx, y: b.y1, w: b.x2 - b.x1, h: b.y2 - b.y1, depth: b.depth, titleLeft: true });
    for (const dv of b.dividers) {
      const lab = dv.title ? { lines: [dv.word + '  ' + dv.title], w: measure(dv.word + '  ' + dv.title, FONT_NOTE), h: 13 } : null;
      dividers.push({ e: { a: '', b: '', tags: ['muted'], dashed: true, start: false, end: false, label: dv.title, lab, divider: true }, pts: [{ x: b.x1 + dx, y: dv.y }, { x: b.x2 + dx, y: dv.y }], lab: lab ? { x: b.x1 + dx + 8, y: dv.y + 4, anchor: 'start' } : null });
    }
  }
  frames.sort((p, q) => p.depth - q.depth);
  const rm = { nodes, frames, edges: [...lifelines, ...dividers, ...edges], rails: [], width: maxX + dx + 16, height: bottom + 16, model, notes: [] };
  return rm;
}
export { layoutSequence };
