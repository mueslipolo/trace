import { ICON_SIZE, LOGO_SMALL, MARK_SIZE } from './assets.mjs';
import { el, esc, r1, raw } from './svg-util.mjs';
import { SCREEN_BAR } from './size.mjs';


// hops: for each stretch of the original points, the x positions where it hops over another link (in the order
// it meets them); only horizontal stretches have any. sharp: points where a corner stays square (where links of a
// bus split, so the line through the junction stays straight)
// heads: how far the arrowhead at each end reaches back along the line ({ a, z }, in px): the corner next to it is
// rounded only on the straight the head leaves free, so a head never sits on a curve (the owner, December 2026:
// "this cannot happen, never"); on a straight shorter than the head, the corner is sharp
function roundPath(pts, r = 7, hops = null, sharp = null, wide = null, heads = null) {
  const p = [], seg = [];
  pts.forEach((q, k) => {
    const l = p[p.length - 1];
    if (!l || Math.abs(l.x - q.x) > 0.1 || Math.abs(l.y - q.y) > 0.1) { p.push({ x: q.x, y: q.y }); if (p.length > 1) seg.push(hops ? hops[k - 1] || [] : []); }
  });
  if (p.length < 2) return '';
  const H = 5;
  // the straight run of stretch i, up to (x, y), with its hops: a half circle above the line
  const run = (i, x, y) => {
    let t = '';
    const a = p[i], b = p[i + 1], dir = Math.sign(b.x - a.x);
    for (const hx of seg[i] || []) t += ` L${r1(hx - dir * H)} ${r1(a.y)} A${H} ${H} 0 0 ${dir > 0 ? 1 : 0} ${r1(hx + dir * H)} ${r1(a.y)}`;
    return t + ` L${r1(x)} ${r1(y)}`;
  };
  let d = `M${r1(p[0].x)} ${r1(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const w = wide && wide.find(q => Math.abs(q.x - b.x) < 0.6 && Math.abs(q.y - b.y) < 0.6);
    let rr = sharp && sharp.some(q => Math.abs(q.x - b.x) < 0.6 && Math.abs(q.y - b.y) < 0.6) ? 0 : w ? Math.min(w.r, l1, l2) : Math.min(r, l1 / 2, l2 / 2);
    if (heads && heads.a && i === 1) rr = Math.max(0, Math.min(rr, l1 - heads.a));
    if (heads && heads.z && i === p.length - 2) rr = Math.max(0, Math.min(rr, l2 - heads.z));
    if (!rr) { d += run(i - 1, b.x, b.y); continue; }
    const p1 = { x: b.x - (b.x - a.x) / l1 * rr, y: b.y - (b.y - a.y) / l1 * rr };
    const p2 = { x: b.x + (c.x - b.x) / l2 * rr, y: b.y + (c.y - b.y) / l2 * rr };
    d += run(i - 1, p1.x, p1.y) + ` Q${r1(b.x)} ${r1(b.y)} ${r1(p2.x)} ${r1(p2.y)}`;
  }
  const z = p[p.length - 1];
  return d + run(p.length - 2, z.x, z.y);
}

// how far from a table's side a curve with an arrowhead turns level (the head, 7.56px, on the 8.5px between)
const BEZ_LEVEL = 10;

function shorten(pts, atStart, atEnd, by = 1.5) {
  const p = pts.map(q => ({ ...q }));
  const cut = (i, j) => {
    const a = p[i], b = p[j], l = Math.hypot(a.x - b.x, a.y - b.y);
    if (l > by * 2) { a.x += (b.x - a.x) / l * by; a.y += (b.y - a.y) / l * by; }
  };
  if (atEnd && p.length > 1) cut(p.length - 1, p.length - 2);
  if (atStart && p.length > 1) cut(0, 1);
  return p;
}

// A table, row by row as SchemaSpy draws one: its name over a rule, each column with a key mark (a filled key on a
// primary key, an open one on a foreign key), its name (bold on a primary key) and its type in grey on the right, and
// a footer with the tables it references (< n) and those that reference it (n >)
function keyMark(x, y, filled) {
  return el('g', { class: filled ? 'keyf' : 'keyo' }, [el('circle', { cx: r1(x + 3.5), cy: r1(y), r: 3 }), el('path', { d: `M${r1(x + 6.5)} ${r1(y)}H${r1(x + 12)}M${r1(x + 10)} ${r1(y)}v3M${r1(x + 12)} ${r1(y)}v2.5` })]);
}
// an icon drawn at (x, y), scaled from Lucide's 24px; a logo's path likewise
const iconAt = (cls, x, y, scale, inner) => el('g', { class: cls, transform: `translate(${r1(x)} ${r1(y)}) scale(${scale})` }, [inner]);
function tableShapes(n) {
  const out = [];
  const cls = ['box'];
  for (const t of n.tags) cls.push(t);
  const c = cls.join(' ');
  const x = n.x, y = n.y, w = n.w, h = n.h;
  out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: 8 }));
  if (n.cols.length) out.push(el('path', { class: 'tsep', d: `M${r1(x)} ${r1(y + n.headH)}H${r1(x + w)}` }));
  let tx = x + 12;
  if (n.iconMarkup) { out.push(iconAt('ico', x + 12, y + (n.headH - ICON_SIZE) / 2, r1(ICON_SIZE / 24 * 1000) / 1000, raw(n.iconMarkup))); tx = x + 12 + ICON_SIZE + 8; }
  out.push(el('text', { class: 'name fg', x: r1(tx), y: r1(y + 19.5) }, esc(n.name)));
  n.cols.forEach((col, i) => {
    const ry = y + n.rowTop + i * n.rowH, my = ry + n.rowH / 2;
    if (col.marks.includes('pk')) out.push(keyMark(x + 10, my, true));
    else if (col.marks.includes('fk')) out.push(keyMark(x + 10, my, false));
    else if (col.marks.includes('unique')) out.push(el('text', { class: 'mk muted', x: r1(x + 10), y: r1(my + 3.5) }, 'UQ'));
    out.push(el('text', { class: `cn fg${col.marks.includes('pk') ? ' pk' : ''}`, x: r1(x + 10 + n.markW), y: r1(my + 4.5) }, esc(col.name)));
    if (col.type) out.push(el('text', { class: 'ct muted', x: r1(x + w - 12), y: r1(my + 4), 'text-anchor': 'end' }, esc(col.type + (col.marks.includes('null') ? '?' : ''))));
  });
  if (n.footH) {
    const fy = y + h - n.footH;
    out.push(el('path', { class: 'tsep', d: `M${r1(x)} ${r1(fy)}H${r1(x + w)}` }));
    if (n.parentsN) out.push(el('text', { class: 'ct muted', x: r1(x + 10), y: r1(fy + 15) }, `&lt; ${n.parentsN}`));
    if (n.childrenN) out.push(el('text', { class: 'ct muted', x: r1(x + w - 10), y: r1(fy + 15), 'text-anchor': 'end' }, `${n.childrenN} &gt;`));
  }
  out.push(el('rect', { class: `tframe ${n.tags.join(' ')}`, x: r1(x), y: r1(y), width: w, height: h, rx: 8 }));
  return out;
}

// a box as shapes: its outline (a screen's bar, a final state's second border), its icon or logo, its marks, its text
function nodeShapes(n) {
  if (n.kind === 'table') return tableShapes(n);
  const out = [];
  const cls = ['box'];
  if (n.kind === 'store') cls.push('store');
  if (n.kind === 'engine') cls.push('engine');
  for (const t of n.tags) cls.push(t);
  const c = cls.join(' ');
  if (n.kind === 'start') {
    out.push(el('circle', { class: 'dot', cx: r1(n.x + 9), cy: r1(n.y + 9), r: 8 }));
    return out;
  }
  if (n.kind === 'junction') {
    // drawn as a bus line with its dots (see render), not as a solid bar
    if (n.barLine) {
      for (const [a, b] of n.barPieces || [n.barLine]) out.push(el('path', { class: 'arrow', d: `M${r1(a.x)} ${r1(a.y)} L${r1(b.x)} ${r1(b.y)}` }));
      for (const [a, b, z] of n.barCurves || []) out.push(el('path', { class: 'arrow', d: `M${r1(a.x)} ${r1(a.y)} Q${r1(b.x)} ${r1(b.y)} ${r1(z.x)} ${r1(z.y)}` }));
      for (const d of n.barDots) out.push(el('circle', { class: 'dot', cx: r1(d.x), cy: r1(d.y), r: 2.6 }));
    }
    return out;
  }
  let x = n.x, y = n.y, w = n.w, h = n.h;
  if (n.kind === 'final') {
    out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: 10 }));
    x += 4; y += 4; w -= 8; h -= 8;
    out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: 7 }));
  } else {
    const rx = { store: 8, state: 12, pill: h / 2, ask: h / 2 }[n.kind] ?? 6;
    out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: r1(rx) }));
    // a screen: a window's bar across its top, three dots at its right end; the text below it
    if (n.kind === 'screen') {
      out.push(el('path', { class: 'sbar', d: `M${r1(x)} ${r1(y + SCREEN_BAR)}H${r1(x + w)}` }));
      for (const d of [8, 14, 20]) out.push(el('circle', { class: 'sdot', cx: r1(x + w - d), cy: r1(y + SCREEN_BAR / 2), r: 1.6 }));
      y += SCREEN_BAR; h -= SCREEN_BAR;
    }
  }
  let cx = r1(x + w / 2);
  let top = y + (h - n.textH) / 2;
  if (n.iconMarkup || n.logoMain) {
    let ix, iy;
    if (n.iconTop) { iy = y + (h - n.textH - ICON_SIZE - 4) / 2; ix = x + w / 2 - ICON_SIZE / 2; top = iy + ICON_SIZE + 4; }
    else { ix = x + n.padX; iy = y + (h - ICON_SIZE) / 2; cx = r1(x + n.padX + ICON_SIZE + 8 + (w - 2 * n.padX - ICON_SIZE - 8) / 2); }
    // a filled logo reads heavier than a line icon: drawn a little smaller, in the same slot
    if (n.iconMarkup) out.push(iconAt('ico', ix, iy, r1(ICON_SIZE / 24 * 1000) / 1000, raw(n.iconMarkup)));
    else out.push(iconAt('logo', ix + 1.5, iy + 1.5, r1((ICON_SIZE - 3) / 24 * 1000) / 1000, el('path', { d: n.logoD })));
  }
  // marks: their icons stand after the name, at the right of the box; the text centres in what is left
  if (n.markW) {
    cx = r1(cx - n.markW / 2);
    const nameW = n._nameW || 0;
    let mx = Math.min(x + w - n.padX - n.markW + 3, cx + nameW / 2 + 6);
    const my = top + (n.nameLines.length ? 2 : (n.textH - MARK_SIZE) / 2);
    for (const mk of n.marks) {
      out.push(iconAt(`mki ink-${mk.ink || 'none'}`, mx, my, r1(MARK_SIZE / 24 * 1000) / 1000, raw(mk.iconMarkup || '')));
      mx += MARK_SIZE + 5;
    }
  }
  for (const l of n.nameLines) { out.push(el('text', { class: 'name fg', x: cx, y: r1(top + 12.5), 'text-anchor': 'middle' }, esc(l))); top += 16; }
  n.noteLines.forEach((l, i) => {
    // the small logo and the technology's name are centred together, the logo on the text's middle
    if (i === 0 && n.logoSmall) {
      const tw = n._noteW || 0, gx = cx - (tw + LOGO_SMALL + 4) / 2;
      out.push(iconAt('logo-soft', gx, top + 10.5 - 4 - LOGO_SMALL / 2, r1(LOGO_SMALL / 24 * 1000) / 1000, el('path', { d: n.logoD })));
      out.push(el('text', { class: 'note muted', x: r1(gx + LOGO_SMALL + 4), y: r1(top + 10.5) }, esc(l)));
    } else out.push(el('text', { class: 'note muted', x: cx, y: r1(top + 10.5), 'text-anchor': 'middle' }, esc(l)));
    top += 14;
  });
  return out;
}

// The end of a link on a node: P is where it meets the node, Q the next point along the link. 1 is two bars,
// n a crow's foot, 01 a bar and a circle, 0n a crow's foot and a circle.
function cardinalityShapes(P, Q, kind) {
  const len = Math.hypot(Q.x - P.x, Q.y - P.y) || 1;
  const u = { x: (Q.x - P.x) / len, y: (Q.y - P.y) / len }, v = { x: -u.y, y: u.x };
  const at = (d, w = 0) => `${r1(P.x + u.x * d + v.x * w)} ${r1(P.y + u.y * d + v.y * w)}`;
  const bar = d => `M${at(d, 5)}L${at(d, -5)}`;
  const foot = `M${at(11, 0)}L${at(0, 6)}M${at(11, 0)}L${at(0, 0)}M${at(11, 0)}L${at(0, -6)}`;
  const circle = d => el('circle', { class: 'cardo', cx: r1(P.x + u.x * d), cy: r1(P.y + u.y * d), r: 3.6 });
  const card = d => el('path', { class: 'card', d });
  if (kind === '1') return [card(`${bar(7)}${bar(11)}`)];
  if (kind === 'n') return [card(foot)];
  if (kind === '01') return [card(bar(7)), circle(14)];
  return [card(foot), circle(17)];
}

// the stretches of a link no earlier link of its bus has drawn, as polylines in the link's own direction
function uncoveredPieces(pts, covered) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const out = [];
  let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], h = eq(a.y, b.y), v = eq(a.x, b.x);
    if (!h && !v) { cur = null; out.push([a, b]); continue; }
    const A = h ? 'x' : 'y', c = h ? a.y : a.x, lo = Math.min(a[A], b[A]), hi = Math.max(a[A], b[A]);
    // the parts of [lo, hi] that covered stretches on this line leave free
    let free = [[lo, hi]];
    for (const [u, w] of covered) {
      if (h ? !(eq(u.y, w.y) && eq(u.y, c)) : !(eq(u.x, w.x) && eq(u.x, c))) continue;
      const ul = Math.min(u[A], w[A]), uh = Math.max(u[A], w[A]);
      free = free.flatMap(([l, r]) => uh <= l + 0.5 || ul >= r - 0.5 ? [[l, r]] : [[l, Math.max(l, ul)], [Math.min(r, uh), r]].filter(([x, y]) => y - x > 0.5));
    }
    const fwd = b[A] >= a[A];
    free.sort((p, q) => fwd ? p[0] - q[0] : q[0] - p[0]);
    for (const [l, r] of free) {
      const s0 = fwd ? l : r, s1 = fwd ? r : l;
      const P = { [A]: s0, [h ? 'y' : 'x']: c }, Q = { [A]: s1, [h ? 'y' : 'x']: c };
      if (cur && eq(cur[cur.length - 1].x, P.x) && eq(cur[cur.length - 1].y, P.y)) cur.push(Q);
      else { cur = [P, Q]; out.push(cur); }
    }
    if (!free.length || (fwd ? free[free.length - 1][1] < hi - 0.5 : free[free.length - 1][0] > lo + 0.5)) cur = null;
  }
  return out;
}

function headId(e, pfx) {
  const c = e.tags.includes('bad') ? 'bad' : e.tags.includes('ok') ? 'ok' : e.tags.includes('muted') ? 'mu' : 'a';
  return pfx + c + (e.tags.includes('main') ? 'M' : '');
}
// the marker at a link's target end: its arrowhead, or the cross of a refused link
const endId = (e, pfx) => e.tags.includes('refused') ? headId(e, pfx).replace(/M?$/, 'X') : headId(e, pfx);
// how far a link's marker reaches back from where its line ends, with 1px to spare: an arrowhead is 9/10 of its
// marker, 7 stroke widths (1.2px) or 11px on a main link; a refused link's cross reaches 14px back
const headBack = (e, atStart) => atStart ? (e.start ? (e.tags.includes('main') ? 11 : 8.6) : 0)
  : e.tags.includes('refused') ? 15 : e.end ? (e.tags.includes('main') ? 11 : 8.6) : 0;
export { BEZ_LEVEL, cardinalityShapes, endId, headBack, headId, iconAt, nodeShapes, roundPath, shorten, uncoveredPieces };
