import { CARD_RE, NODE_TAGS } from './tags.mjs';
import { MARK_SIZE, logoData } from './assets.mjs';
import { richSVG } from './text.mjs';
import { NUM_R, labelBox } from './labels.mjs';
import { PALETTE, handCSS, handSlug, standaloneCSS } from './style.mjs';
import { esc, r1 } from './svg-util.mjs';
import { sketchSVG } from './hand.mjs';
import { BEZ_LEVEL, cardinalitySVG, endId, headBack, headId, nodeSVG, roundPath, shorten, uncoveredPieces } from './draw.mjs';
import { TB_PAD } from './sheet.mjs';
import { titleOnNode, titleSpot } from './title-spots.mjs';


/** @param {import('./types').Drawing} rm */
function renderSVG(rm, { standalone = false, idPrefix = 'tr', theme = null } = {}) {
  const pfx = idPrefix + '-';
  const model = rm.model;
  let W = Math.ceil(rm.width), H = Math.ceil(rm.height);
  const body = [];

  const late = [];       // zone titles with no free place: drawn over the links
  for (const fr of rm.frames) {
    const t = fr.f.tags;
    const color = (t.find(x => PALETTE.light.zones[x === 'gray' ? 'grey' : x]) || 'green').replace('gray', 'grey');
    body.push(`<rect class="zone zone-${color}${t.includes('dashed') ? ' dashed' : ''}" x="${r1(fr.x)}" y="${r1(fr.y)}" width="${r1(fr.w)}" height="${r1(fr.h)}" rx="10"/>`);
    if (fr.lane && fr.f.title) {
      // a lane's title in its header: at its start, level with its middle going right, at its top going down; a title
      // longer than the header is cut short (the whole title is its tooltip)
      const room = fr.lane.head - 28, long = (fr.f.titleW || 0) > room + 0.5 && fr.lane.flowH;
      const n = long ? Math.max(4, Math.floor(fr.f.title.length * room / fr.f.titleW) - 1) : 0;
      const text = long ? `${esc(fr.f.title.slice(0, n).trimEnd())}…<title>${esc(fr.f.title)}</title>` : esc(fr.f.title);
      body.push(fr.lane.flowH ? `<text class="ztitle muted" x="${r1(fr.x + 14)}" y="${r1(fr.y + fr.h / 2 + 4)}">${text}</text>`
        : `<text class="ztitle muted" x="${r1(fr.x + fr.w / 2)}" y="${r1(fr.y + 20)}" text-anchor="middle">${text}</text>`);
    } else if (fr.f.title) {
      const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
      let sp = (fr.titleEdge && titleSpot(rm, fr, fr.titleEdge)) || titleSpot(rm, fr), out = body;
      if (!sp) {
        // no free place at all: the corner that the fewest links cross, and the title drawn over the links on a
        // ground of the zone's colour, so they pass under it instead of through its words
        const crossing = c => { const x0 = c.a === 'end' ? c.x - tw : c.x; return rm.edges.reduce((k, r) => k + (r.pts && !r.e.lifeline ? r.pts.filter((q, i) => i && Math.min(r.pts[i - 1].x, q.x) < x0 + tw && x0 < Math.max(r.pts[i - 1].x, q.x) && Math.min(r.pts[i - 1].y, q.y) < c.y + 3 && c.y - 11 < Math.max(r.pts[i - 1].y, q.y)).length : 0), 0); };
        let corners = [{ x: fr.x + fr.w - 12, y: fr.y + 20, a: 'end' }, { x: fr.x + 12, y: fr.y + 20, a: 'start' }, { x: fr.x + fr.w - 12, y: fr.y + fr.h - 10, a: 'end' }, { x: fr.x + 12, y: fr.y + fr.h - 10, a: 'start' }];
        // links may run under it, nodes may not: places down either side too, when every corner holds a node
        const side = [];
        for (let y = fr.y + 26; y <= fr.y + fr.h - 16; y += 6) side.push({ x: fr.x + fr.w - 12, y, a: 'end' }, { x: fr.x + 12, y, a: 'start' });
        const offNodes = corners.concat(side).filter(c => !titleOnNode(rm, fr, c));
        if (offNodes.length) corners = offNodes;
        sp = corners.reduce((m, c) => crossing(c) < crossing(m) ? c : m, corners[0]);
        out = late;
        out.push(`<rect class="zone zone-${color} zground" x="${r1((sp.a === 'end' ? sp.x - tw : sp.x) - 4)}" y="${r1(sp.y - 13)}" width="${r1(tw + 8)}" height="17" rx="3"/>`);
      }
      // a title shortened to fit its zone ends with an ellipsis; the whole title is the tooltip
      let ttext = esc(fr.f.title);
      if (fr.titleFit && fr.f.titleW > fr.titleFit) {
        const n = Math.max(4, Math.floor(fr.f.title.length * fr.titleFit / fr.f.titleW) - 1);
        ttext = `${esc(fr.f.title.slice(0, n).trimEnd())}…<title>${esc(fr.f.title)}</title>`;
      }
      const zl = fr.f.logo && logoData(fr.f.logo);
      if (zl && sp.a === 'up') {
        // turned: the logo and the title together, read upwards
        const ltw = fr.f.titleW || tw, lx = sp.x - ltw / 2;
        out.push(`<g transform="rotate(-90 ${r1(sp.x)} ${r1(sp.y)})"><g class="logo-soft" transform="translate(${r1(lx)} ${r1(sp.y - 10)}) scale(${r1(12 / 24 * 1000) / 1000})"><path d="${zl.d}"/></g>` +
          `<text class="ztitle muted" x="${r1(lx + 16)}" y="${r1(sp.y)}">${esc(fr.f.title)}</text></g>`);
      } else if (zl) {
        // the logo before the title, both in the title's grey
        const tx0 = sp.a === 'end' ? sp.x - (fr.f.textW || tw - 16) : sp.x + 16;
        out.push(`<g class="logo-soft" transform="translate(${r1(tx0 - 16)} ${r1(sp.y - 10)}) scale(${r1(12 / 24 * 1000) / 1000})"><path d="${zl.d}"/></g>`);
        out.push(`<text class="ztitle muted" x="${r1(tx0)}" y="${r1(sp.y)}">${ttext}</text>`);
      } else if (sp.a === 'up') out.push(`<text class="ztitle muted" x="${r1(sp.x)}" y="${r1(sp.y)}" text-anchor="middle" transform="rotate(-90 ${r1(sp.x)} ${r1(sp.y)})">${esc(fr.f.title)}</text>`);
      else out.push(`<text class="ztitle muted" x="${r1(sp.x)}" y="${r1(sp.y)}" text-anchor="${sp.a}">${ttext}</text>`);
    }
  }
  for (const rl of rm.rails || []) {
    const t = rl.rail.tags;
    const color = (t.find(x => PALETTE.light.zones[x === 'gray' ? 'grey' : x]) || 'grey').replace('gray', 'grey');
    body.push(`<rect class="zone zone-${color}${t.includes('dashed') ? ' dashed' : ''}" x="${r1(rl.x)}" y="${r1(rl.y)}" width="${r1(rl.w)}" height="${r1(rl.h)}" rx="10"/>`);
    if (rl.rail.title) {
      const tx = rl.horiz ? rl.x + 12 : rl.x + 12, ty = rl.horiz ? (rl.side === 'bottom' ? rl.y + rl.h - 10 : rl.y + 20) : rl.y + 20;
      body.push(`<text class="ztitle muted" x="${r1(tx)}" y="${r1(ty)}" text-anchor="start">${esc(rl.rail.title)}</text>`);
    }
  }
  for (const g of model.groups) {
    if (!g.title || g.x === undefined) continue;
    // the title goes in the middle of the top edge; if a link runs through it, at the free place nearest the
    // middle along the top edge, else along the bottom edge, else in the middle anyway
    const tw = g.titleW || g.title.length * 6;
    const crossed = (x0, x1, y0, y1) => rm.edges.some(r => r.pts && r.pts.some((p, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return Math.min(a.x, p.x) < x1 && x0 < Math.max(a.x, p.x) && Math.min(a.y, p.y) < y1 && y0 < Math.max(a.y, p.y);
    }));
    const mid = g.x + g.w / 2;
    let spot = null;
    for (const [base, ty] of [[g.y, g.y + 13], [g.y + g.h - 14, g.y + g.h - 4]]) {
      const free = [];
      for (let cx = g.x + tw / 2 + 4; cx <= g.x + g.w - tw / 2 - 4; cx += 4) if (!crossed(cx - tw / 2 - 3, cx + tw / 2 + 3, base + 3, base + 17)) free.push(cx);
      if (free.length) { spot = { x: free.reduce((m, v) => Math.abs(v - mid) < Math.abs(m - mid) ? v : m), y: ty }; break; }
    }
    if (!spot) spot = { x: mid, y: g.y + 13 };
    body.push(`<text class="note muted" x="${r1(spot.x)}" y="${r1(spot.y)}" text-anchor="middle">${esc(g.title)}</text>`);
  }
  // A bus's branches leave it as tracks leave a railway line at a switch (the owner, December 2026): no T and no
  // dot, but a curve of 16px turning the way the link travels, so a reader following a line sees where it goes.
  // Going out, each branch peels off the line away from the trunk; coming in, it joins the line toward the trunk;
  // the trunk itself parts into the line, or gathers from it, in a curve to each side that has branches. A branch
  // level with the trunk runs straight on. A branch whose first stretch is not square to the line keeps its dot.
  // (drawn only: the route, its length and its bends are the layout's)
  const switched = new Map();
  // Merged links meet the same way (the owner, December 2026): every turn at a joint of a merged line is a 16px curve,
  // and no dot. Where the shared stretch is drawn once, a link's own piece reaches one curve's length past the joint,
  // so its curve is drawn and a link running straight through stays unbroken.
  // (two joints on one line closer than two curves share the room: each curve takes half of it at most)
  const R_SWITCH = 16, joinCurves = (rm.joins || []).map(p => ({ x: p.x, y: p.y, r: Math.min(R_SWITCH, ...(rm.joins || [])
    .filter(q => q !== p && (Math.abs(q.x - p.x) < 0.5 || Math.abs(q.y - p.y) < 0.5)).map(q => Math.hypot(q.x - p.x, q.y - p.y) / 2)) }));
  const joinAt = q => joinCurves.find(j => Math.abs(j.x - q.x) < 0.5 && Math.abs(j.y - q.y) < 0.5);
  const atJoint = q => !!joinAt(q);
  const leadOn = (hp, piece) => {
    const same = (a, b) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
    const toward = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y), k = Math.min(1, joinAt(a).r / (l || 1)); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
    // the stretch of the route a point lies on (a joint where the route runs straight is not one of its corners)
    const on = q => hp.findIndex((u, j) => j < hp.length - 1 && !same(q, hp[j + 1]) &&
      Math.min(u.x, hp[j + 1].x) - 0.5 <= q.x && q.x <= Math.max(u.x, hp[j + 1].x) + 0.5 && Math.min(u.y, hp[j + 1].y) - 0.5 <= q.y && q.y <= Math.max(u.y, hp[j + 1].y) + 0.5);
    const a = piece[0], z = piece[piece.length - 1], out = piece.slice();
    if (atJoint(a) && !same(a, hp[0])) { const j = hp.findIndex(q => same(q, a)), b = j > 0 ? hp[j - 1] : hp[on(a)]; if (b && !same(b, a)) out.unshift(toward(a, b)); }
    if (atJoint(z) && !same(z, hp[hp.length - 1])) { const j = hp.findIndex(q => same(q, z)), b = hp[j >= 0 ? j + 1 : on(z) + 1]; if (b && !same(b, z)) out.push(toward(z, b)); }
    return out;
  };
  const withJoins = wide => wide ? [...wide, ...joinCurves] : joinCurves;
  const switches = (j, v, c) => {
    const fanIn = j.junction === 'last', R = 16;
    const P = (a, b) => v ? { x: b, y: a } : { x: a, y: b };      // a: along the line, b: across it
    const along = p => v ? p.y : p.x, across = p => v ? p.x : p.y;
    const mine = rm.edges.filter(r => r.pts && r.pts.length > 1 && (r.e.a === j.id || r.e.b === j.id));
    const trunk = mine.find(r => r.e.trunk);
    if (!trunk) return;
    const end = r => fanIn === !r.e.trunk ? r.pts.length - 1 : 0, next = r => end(r) ? r.pts.length - 2 : 1;
    const tp = trunk.pts[end(trunk)], tq = trunk.pts[next(trunk)];
    if (Math.abs(across(tp) - c) > 0.6 || Math.abs(along(tq) - along(tp)) > 0.5) return;
    const t = along(tp), k = Math.sign(c - across(tq));          // the trunk comes to the line from side -k... k toward it
    const near = { '-1': Infinity, '1': Infinity }, starts = [], kept = [];
    let straight = false;
    for (const r of mine) {
      if (r === trunk) continue;
      const p = r.pts[end(r)], q = r.pts[next(r)], m = along(p);
      if (Math.abs(across(p) - c) > 0.6) continue;
      if (Math.abs(along(q) - m) > 0.5) { kept.push(m); continue; }
      const d = m - t;
      if (Math.abs(d) < 0.5) { straight = true; continue; }
      const sg = Math.sign(d), rr = Math.min(R, Math.abs(d), Math.abs(across(q) - c) / 2);
      const lead = P(m - sg * rr, c);
      switched.set(r, { pts: fanIn ? [...r.pts, lead] : [lead, ...r.pts], wide: [{ x: p.x, y: p.y, r: rr }], pre: !fanIn });
      starts.push(m - sg * rr);
      near[sg] = Math.min(near[sg], Math.abs(d));
    }
    if (!starts.length) return;
    const room = Math.abs(across(tq) - c);
    const rt = Math.min(R, room, ...Object.values(near));
    const sides = [-1, 1].filter(sg => near[sg] < Infinity);
    // the trunk stops short of the line, and parts into it (or gathers from it) in a curve to each side
    const tStop = P(t, c - k * rt);
    if (!straight) {
      const pts = trunk.pts.map(p => ({ ...p }));
      pts[end(trunk)] = tStop;
      switched.set(trunk, { pts, wide: [], pre: false });
    }
    j.barCurves = sides.map(sg => { const z = P(t + sg * rt, c); return fanIn ? [z, P(t, c), tStop] : [tStop, P(t, c), z]; });
    // the line: from the trunk's curves out to the farthest branch on each side
    j.barPieces = sides.map(sg => {
      const far = [...starts, ...kept].filter(m => Math.sign(m - t) === sg).reduce((u, m) => sg > 0 ? Math.max(u, m) : Math.min(u, m), t + sg * rt);
      return [P(t + sg * rt, c), P(far, c)];
    }).filter(([a, b]) => Math.abs(along(a) - along(b)) > 0.5);
    j.barDots = kept.filter(m => Math.abs(m - t) > 0.5).map(m => P(m, c));
  };
  // a concentrator (the bar inside a zone) is drawn like a bus: a thin line where its links meet, with a dot at
  // every junction but the two ends. The links run on to the line's middle instead of stopping at the bar's side.
  for (const j of rm.nodes) {
    if (j.kind !== 'junction' || j.x === undefined) continue;
    const v = j.w <= j.h, c = v ? j.x + j.w / 2 : j.y + j.h / 2;
    const meets = [];
    for (const r of rm.edges) {
      if (!r.pts || r.pts.length < 2 || (r.e.a !== j.id && r.e.b !== j.id)) continue;
      for (const i of [0, r.pts.length - 1]) {
        const p = r.pts[i];
        if (p.x < j.x - 1.5 || p.x > j.x + j.w + 1.5 || p.y < j.y - 1.5 || p.y > j.y + j.h + 1.5) continue;
        if (v) p.x = c; else p.y = c;
        meets.push(v ? p.y : p.x);
      }
    }
    if (!meets.length) continue;
    const lo = Math.min(...meets), hi = Math.max(...meets);
    j.barLine = v ? [{ x: c, y: lo }, { x: c, y: hi }] : [{ x: lo, y: c }, { x: hi, y: c }];
    j.barDots = [...new Set(meets.map(m => Math.round(m * 10) / 10))].filter(m => m > lo + 0.5 && m < hi - 0.5).map(m => v ? { x: c, y: m } : { x: m, y: c });
    j.barPieces = null; j.barCurves = null;
    switches(j, v, c);
  }
  // notes: margin notes get their column right of the drawing; their hairlines go in before the links and nodes, so
  // they pass behind the boxes
  const ann = rm.annot;
  const noteTop = [];
  // everything that belongs to one note goes in one group (drawn last): hovering or focusing any part of it outlines
  // its subject, enlarges its pin or number and brings its text forward (standalone SVGs and pages)
  const parts = new Map();
  const part = it => { if (!parts.has(it)) parts.set(it, []); return parts.get(it); };
  const halo = it => it.anchor && it.anchor.box ? `<rect class="nhalo" x="${r1(it.anchor.box.x - 4)}" y="${r1(it.anchor.box.y - 4)}" width="${r1(it.anchor.box.w + 8)}" height="${r1(it.anchor.box.h + 8)}" rx="${it.anchor.box.r}"/>` : '';
  if (ann && ann.items.some(it => it.style === 'margin')) {
    // each note as close to its subject as it can go: beside it, above or below it, nearest first, where it covers no
    // box, label, link or other note and straddles no zone border, and its hairline passes behind no other box; when
    // nothing near is free, in the first free room to its right at its height (the drawing's right edge at worst).
    // Notes keep 12px from each other.
    const right = (y0, y1, from) => {
      let x = from;
      const boxes = [...rm.nodes.filter(n => n.x !== undefined), ...rm.frames];
      for (const b of boxes) if (b.y < y1 && b.y + b.h > y0 && b.x + b.w > from - 1) x = Math.max(x, b.x + b.w);
      for (const r of rm.edges) if (r.lab && r.e.lab && labelBox(r).y < y1 && labelBox(r).y + labelBox(r).h > y0) {
        const lx = labelBox(r).x + labelBox(r).w;
        if (lx > from - 1) x = Math.max(x, lx);
      }
      return x;
    };
    const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
    const segHit = (p, q, b, m) => Math.min(p.x, q.x) < b.x + b.w + m && b.x - m < Math.max(p.x, q.x) && Math.min(p.y, q.y) < b.y + b.h + m && b.y - m < Math.max(p.y, q.y);
    const labBoxes = rm.edges.filter(r => r.lab && r.e.lab).map(r => labelBox(r));
    const placed = [];
    // the hairline from the subject to a note at box n: out of the subject's side that faces it, then one turn
    const hairline = (B, n) => {
      const cx = Math.max(B.x, Math.min(B.x + B.w, n.x + n.w / 2));
      if (n.x >= B.x + B.w) return [{ x: B.x + B.w, y: Math.max(B.y + 4, Math.min(B.y + B.h - 4, n.y + 7)) }, { x: n.x - 3, y: n.y + 7 }];
      if (n.x + n.w <= B.x) return [{ x: B.x, y: Math.max(B.y + 4, Math.min(B.y + B.h - 4, n.y + 7)) }, { x: n.x + n.w + 3, y: n.y + 7 }];
      if (n.y >= B.y + B.h) return [{ x: cx, y: B.y + B.h }, { x: cx, y: n.y - 3 }];
      return [{ x: cx, y: B.y }, { x: cx, y: n.y + n.h + 3 }];
    };
    const free = (n, it, line) => {
      if (n.x < 8 || n.y < 8) return false;
      const own = it.a.target && it.a.target.id;
      if (rm.nodes.some(o => o.x !== undefined && ov(n, o, 8))) return false;
      if (labBoxes.some(b => ov(n, b, 4)) || placed.some(q => ov(n, q, 12))) return false;
      if (rm.edges.some(r => r.pts && r.pts.some((p, i) => i && segHit(r.pts[i - 1], p, n, 4)))) return false;
      // inside a zone or outside it, not across its border
      if (rm.frames.some(f => ov(n, f, 0) && !(n.x >= f.x + 6 && n.y >= f.y + 6 && n.x + n.w <= f.x + f.w - 6 && n.y + n.h <= f.y + f.h - 6))) return false;
      if (line && rm.nodes.some(o => o.x !== undefined && o.id !== own && segHit(line[0], { x: line[1].x, y: line[0].y }, o, 2) || o.x !== undefined && o.id !== own && segHit({ x: line[1].x, y: line[0].y }, line[1], o, 2))) return false;
      return true;
    };
    for (const it of ann.items.filter(it => it.style === 'margin')) {
      const h = it.lines.length * 16, w = it.w, a = it.anchor;
      let x0, top, near = null;
      if (a) {
        const B = a.box || { x: a.x, y: a.y, w: 0, h: 0 };
        const cands = [];
        for (const d of [16, 40, 72]) {
          for (const y of [B.y, B.y + B.h / 2 - h / 2, B.y + B.h - h]) { cands.push({ x: B.x + B.w + d, y }); cands.push({ x: B.x - d - w, y }); }
          for (const x of [B.x, B.x + B.w / 2 - w / 2, B.x + B.w - w]) { cands.push({ x, y: B.y - d - h }); cands.push({ x, y: B.y + B.h + d }); }
        }
        let best = null;
        for (const c of cands) {
          const n = { x: Math.round(c.x), y: Math.round(c.y), w, h };
          const line = hairline(B, n);
          if (!free(n, it, line)) continue;
          const len = Math.abs(line[1].x - line[0].x) + Math.abs(line[1].y - line[0].y);
          if (!best || len < best.len) best = { n, line, len };
        }
        if (best) { near = best; x0 = best.n.x; top = best.n.y; }
      }
      if (!near) {
        top = a ? a.y - 9 : 8;
        const from = a ? a.x : Math.ceil(rm.width);
        for (let tries = 0; tries < 40; tries++) {
          x0 = Math.ceil(right(top - 6, top + h + 6, from)) + 18;
          const clash = placed.find(q => q.x < x0 + w && x0 < q.x + q.w && q.y < top + h + 12 && top < q.y + q.h + 12);
          if (!clash) break;
          top = clash.y + clash.h + 12;
        }
      }
      placed.push({ x: x0, y: top, w, h });
      part(it).push(halo(it), ...it.lines.map((l, i) => `<text class="ntext" x="${x0}" y="${r1(top + 12 + i * 16)}">${esc(l)}</text>`));
      if (a) {
        let d, pin;
        if (near) {
          const [p, q] = near.line;
          pin = p;
          d = Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5 ? `M${r1(p.x)} ${r1(p.y)} L${r1(q.x)} ${r1(q.y)}` : `M${r1(p.x)} ${r1(p.y)} H${r1(q.x)} V${r1(q.y)}`;
          if (Math.abs(p.y - q.y) > 0.5 && Math.abs(p.x - q.x) > 0.5 && (q.x === x0 - 3 || q.x === x0 + w + 3)) d = `M${r1(p.x)} ${r1(p.y)} V${r1(q.y)} H${r1(q.x)}`;
        } else {
          const ty = top + 7, xm = x0 - 10;
          // straight across to the note, unless that passes behind another box: then down below the drawing first
          const own = it.a.target && it.a.target.id;
          const behind = rm.nodes.some(n => n.x !== undefined && n.id !== own && n.x + n.w > a.x + 3 && n.x < xm && n.y < a.y && n.y + n.h > a.y);
          d = behind
            ? `M${r1(a.x)} ${r1(a.y + 2)} V${r1(rm.height - 6)} H${r1(xm)} V${r1(ty)} H${r1(x0 - 3)}`
            : `M${r1(a.x + 2)} ${r1(a.y)} H${r1(xm)}${Math.abs(ty - a.y) > 0.5 ? ` V${r1(ty)}` : ''} H${r1(x0 - 3)}`;
          pin = a;
        }
        body.push(`<path class="nline" d="${d}"/>`);
        part(it).push(`<path class="nlinehi" d="${d}"/>`, `<circle class="npin" cx="${r1(pin.x)}" cy="${r1(pin.y)}" r="2.2"/>`);
      }
      W = Math.max(W, x0 + w + 16);
      H = Math.max(H, Math.ceil(top + h) + 16);
    }
  }
  if (ann) {
    for (const it of ann.items) if (it.anchor && it.style === 'numbered') part(it).push(halo(it), `<g class="nnumg"><circle class="nnum" cx="${r1(it.anchor.nx)}" cy="${r1(it.anchor.ny)}" r="7"/><text class="nnumt" x="${r1(it.anchor.nx)}" y="${r1(it.anchor.ny + 3.2)}" text-anchor="middle">${it.n}</text></g>`);
  }
  const labels = [];
  // labels drawn as numbers: numbered on from the notes, in reading order (top to bottom, then left to right)
  const numberedLabs = rm.edges.filter(r => r.lab && r.e.lab && r.lab.num).sort((u, v) => u.lab.y - v.lab.y || u.lab.x - v.lab.x);
  const noteMax = ann ? Math.max(0, ...ann.items.map(it => it.n || 0)) : 0;
  const labNum = new Map(numberedLabs.map((r, i) => [r, noteMax + i + 1]));
  // where two links cross, the horizontal one hops over the vertical one with a small arc, so a crossing never
  // reads as a junction. Sequence lifelines, rails and the links of one bus are left out.
  const verticals = [];
  for (const r of rm.edges) {
    if (!r.pts || r.e.lifeline || r.e.divider || r.e.rail) continue;
    for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i]; if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 0.5) verticals.push({ r, x: a.x, y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }); }
  }
  // a hop (a half circle 10px wide) stands on the straight its stretch leaves free: clear of the corner at each end
  // (its radius: 7px, or a railway switch's wider curve), of an arrowhead (its reach, and the 1.5px a link stops
  // short of its box) and of a joint on the way (where another link's switch curve meets the line), so neither a
  // head nor a curve ever sits on a hop
  const HOP = 5;
  const hopsFor = r => {
    if (!r.pts || r.e.lifeline || r.e.divider || r.e.rail) return null;
    const out = [], sw = switched.get(r), corners = withJoins(sw ? sw.wide : null), last = r.pts.length - 1;
    const roundAt = p => { const w = corners.find(q => Math.abs(q.x - p.x) < 0.6 && Math.abs(q.y - p.y) < 0.6); return w ? w.r : 7; };
    // what a stretch keeps clear at point k of the route: a corner, or the link's end (a switch's lead makes the
    // first or last point a corner)
    const clear = k => (k === 0 && !(sw && sw.pre)) ? headBack(r.e, true) + 1.5 : (k === last && !(sw && !sw.pre)) ? headBack(r.e, false) + 1.5 : roundAt(r.pts[k]);
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], xs = [];
      if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 0.5) {
        const [lo, hi] = a.x < b.x ? [a.x + clear(i - 1), b.x - clear(i)] : [b.x + clear(i), a.x - clear(i - 1)];
        for (const v of verticals) {
          // (the links of one bus share their lines; two buses that cross hop like any two links)
          if (v.r === r || (r.merged && v.r.merged && r.mergeHub === v.r.mergeHub)) continue;
          if (v.x - HOP >= lo && v.x + HOP <= hi && !joinCurves.some(j => Math.abs(j.y - a.y) < 0.5 && Math.abs(j.x - v.x) < j.r + HOP) && v.x > Math.min(a.x, b.x) + 9 && v.x < Math.max(a.x, b.x) - 9 && a.y > v.y0 + 2 && a.y < v.y1 - 2) xs.push(v.x);
        }
      }
      out.push(xs.sort((u, w) => (b.x - a.x) * (u - w)).filter((x, k, arr) => !k || Math.abs(x - arr[k - 1]) > 12));
    }
    return out.some(h => h.length) ? out : null;
  };
  const busDrawn = new Map();
  for (const r of rm.edges) {
    const { e, lab } = r;
    const sw = switched.get(r), pts = sw ? sw.pts : r.pts, wide = sw ? sw.wide : null;
    const hopsOf = r => { const h = hopsFor(r); return h && sw && sw.pre ? [[], ...h] : h; };
    const cls = ['arrow'];
    for (const t of ['ok', 'bad', 'muted', 'main']) if (e.tags.includes(t)) cls.push(t);
    if (e.dashed) cls.push('dashed');
    const card = (e.tags || []).map(t => CARD_RE.exec(t)).find(Boolean);
    // a link with cardinalities has its ends drawn as crow's feet, bars and circles instead of arrowheads
    const hp = card ? pts : shorten(pts, e.start, e.end && !e.tags.includes('refused'));
    const xEnd = e.tags.includes('refused');
    const mk = card ? '' : (e.end || xEnd ? ` marker-end="url(#${endId(e, pfx)})"` : '') + (e.start ? ` marker-start="url(#${headId(e, pfx)}s)"` : '');
    // the links of a dashed bus share their trunk and stretches of the bus line: each is drawn from the hub out, so
    // the dashes on the shared stretches fall in the same places (drawn from their own ends, the gaps of one
    // would be filled by the dashes of another, and the trunk would look solid)
    // the links of one bus share stretches (the trunk, the bus line): the first draws them, the others only what is
    // theirs, so the shared stretches are drawn once (dashes drawn over each other read heavier, almost solid)
    let drawn = false;
    if (r.bez) {
      // (an arrowhead turns with the line where it ends, and ELK's last control point can stand on the end itself,
      // where a curve has no direction: a curve with an arrowhead ends in a short level piece, square to the table's
      // side and a little short of it, as a right-angled link does; the level piece, from 1.5px off the side to
      // BEZ_LEVEL, is longer than the head, so the head never sits on the curve)
      const b = r.bez.map(p => ({ ...p })), last = b.length - 1;
      const sideOf = (p, id) => { const n = rm.nodes.find(m => m.id === id); return n && Math.abs(p.x - n.x) < 1.5 ? -1 : 1; };
      const tail = [];
      if (!card && (e.end || xEnd)) { const o = sideOf(b[last], e.b), z = b[last]; tail.push({ x: z.x + o * 1.5, y: z.y }); b[last] = { x: z.x + o * BEZ_LEVEL, y: z.y }; if (b[last - 1].x * o < b[last].x * o) b[last - 1] = { x: b[last].x + o * 4, y: z.y }; }
      if (!card && e.start) { const o = sideOf(b[0], e.a), z = b[0]; b[0] = { x: z.x + o * BEZ_LEVEL, y: z.y }; if (b[1].x * o < b[0].x * o) b[1] = { x: b[0].x + o * 4, y: z.y }; }
      let d = !card && e.start ? `M${r1(r.bez[0].x + sideOf(r.bez[0], e.a) * 1.5)} ${r1(r.bez[0].y)} L${r1(b[0].x)} ${r1(b[0].y)}` : `M${r1(b[0].x)} ${r1(b[0].y)}`;
      for (let i = 1; i + 2 < b.length; i += 3) d += ` C${r1(b[i].x)} ${r1(b[i].y)} ${r1(b[i + 1].x)} ${r1(b[i + 1].y)} ${r1(b[i + 2].x)} ${r1(b[i + 2].y)}`;
      for (const p of tail) d += ` L${r1(p.x)} ${r1(p.y)}`;
      body.push(`<path class="${cls.join(' ')}" d="${d}"${mk}/>`);
      drawn = true;
    }
    if (r.merged && !card) {
      const key = [r.mergeHub, cls.join(' ')].join('|');
      const covered = busDrawn.get(key);
      const segs = hp.slice(1).map((q, i) => [hp[i], q]);
      if (covered) {
        for (const own of uncoveredPieces(hp, covered)) {
          const piece = leadOn(hp, own);
          const first = piece[0] === hp[0] || (Math.abs(piece[0].x - hp[0].x) < 0.5 && Math.abs(piece[0].y - hp[0].y) < 0.5);
          const lastP = piece[piece.length - 1], zl = hp[hp.length - 1];
          const last = Math.abs(lastP.x - zl.x) < 0.5 && Math.abs(lastP.y - zl.y) < 0.5;
          const pm = (last && (e.end || xEnd) ? ` marker-end="url(#${endId(e, pfx)})"` : '') + (first && e.start ? ` marker-start="url(#${headId(e, pfx)}s)"` : '');
          body.push(`<path class="${cls.join(' ')}" d="${roundPath(piece, 7, null, null, withJoins(wide), { a: first ? headBack(e, true) : 0, z: last ? headBack(e, false) : 0 })}"${pm}/>`);
        }
        covered.push(...segs);
        drawn = true;
      } else busDrawn.set(key, segs.slice());
    }
    const hub = r.merged && e.dashed && !card && rm.nodes.find(n => n.id === r.mergeHub);
    const z = hp[hp.length - 1];
    if (drawn) { /* its own stretches are drawn above */ }
    else if (hub && z.x >= hub.x - 3 && z.x <= hub.x + hub.w + 3 && z.y >= hub.y - 3 && z.y <= hub.y + hub.h + 3) {
      const hops = hopsOf(r);
      const rmk = (e.start ? ` marker-end="url(#${headId(e, pfx)})"` : '') + (e.end || xEnd ? ` marker-start="url(#${endId(e, pfx)}${xEnd ? '' : 's'})"` : '');
      body.push(`<path class="${cls.join(' ')}" d="${roundPath([...hp].reverse(), 7, hops && hops.map(h => [...h].reverse()).reverse(), null, withJoins(wide), { a: headBack(e, false), z: headBack(e, true) })}"${rmk}/>`);
    } else
    body.push(`<path class="${cls.join(' ')}" d="${roundPath(hp, 7, hopsOf(r), null, r.merged ? withJoins(wide) : wide, card ? null : { a: headBack(e, true), z: headBack(e, false) })}"${mk}/>`);
    // (a curve's marks stand square to the table's side, along the row: the links into one key, each arriving at its
    // own angle, then share one mark there)
    const square = (p, id) => { const n = rm.nodes.find(m => m.id === id); return n && Math.abs(p.x - n.x) < 1.5 ? { x: p.x - 12, y: p.y } : { x: p.x + 12, y: p.y }; };
    if (card && pts.length > 1) {
      if (r.bez) body.push(cardinalitySVG(pts[0], square(pts[0], e.a), card[1]), cardinalitySVG(pts[pts.length - 1], square(pts[pts.length - 1], e.b), card[2]));
      else body.push(cardinalitySVG(pts[0], pts[1], card[1]), cardinalitySVG(pts[pts.length - 1], pts[pts.length - 2], card[2]));
    }
    if (lab && e.lab) {
      // in a sequence a message label usually spans lifelines: a halo is too thin to hide them, so the label
      // gets a ground of the page's colour
      if (model.mode === 'sequence' && !e.lifeline) {
        const w = e.lab.w + 6, x0 = lab.anchor === 'middle' ? lab.x - w / 2 : lab.anchor === 'end' ? lab.x - w + 3 : lab.x - 3;
        labels.push(`<rect class="labbg" x="${r1(x0)}" y="${r1(lab.y)}" width="${r1(w)}" height="${r1(e.lab.h)}" rx="2"/>`);
      }
      if (lab.num) {
        // a number on the link; its text is listed under the drawing, after the numbered notes
        labels.push(`<g class="nnumg"><circle class="nnum lnum" cx="${r1(lab.x)}" cy="${r1(lab.y)}" r="${NUM_R}"/><text class="nnumt" x="${r1(lab.x)}" y="${r1(lab.y + 3.2)}" text-anchor="middle">${labNum.get(r)}</text></g>`);
      } else if (lab.turn) {
        // turned along an upright stretch, reading upwards, centred on it, on a ground of the page's colour that
        // breaks the line (a halo is too thin to hide a line through the middle of the letters)
        const lb = labelBox(r);
        labels.push(`<rect class="labbg" x="${r1(lb.x + 2)}" y="${r1(lb.y)}" width="${r1(lb.w - 4)}" height="${r1(lb.h)}" rx="2"/>`);
        labels.push(`<text class="note muted halo" x="${r1(lab.x)}" y="${r1(lab.y + 4)}" text-anchor="middle" transform="rotate(-90 ${r1(lab.x)} ${r1(lab.y)})">${esc(e.lab.lines[0])}</text>`);
      } else {
        if (lab.on) { const lb = labelBox(r); labels.push(`<rect class="labbg" x="${r1(lb.x)}" y="${r1(lb.y + 2)}" width="${r1(lb.w)}" height="${r1(lb.h - 4)}" rx="2"/>`); }
        let y = lab.y + 11;
        for (const l of e.lab.lines) {
          labels.push(`<text class="note muted halo" x="${r1(lab.x)}" y="${r1(y)}" text-anchor="${lab.anchor}">${esc(l)}</text>`);
          y += 13;
        }
      }
    }
    for (const el of r.endLabs || []) {
      let y = el.lab.y + 11;
      for (const l of el.size.lines) {
        labels.push(`<text class="note muted halo" x="${r1(el.lab.x)}" y="${r1(y)}" text-anchor="${el.lab.anchor}">${esc(l)}</text>`);
        y += 13;
      }
    }
  }
  for (const rl of rm.rails || []) for (const d of rl.dots || []) body.push(`<circle class="dot" cx="${r1(d.x)}" cy="${r1(d.y)}" r="2.6"/>`);
  for (const n of rm.nodes) body.push(nodeSVG(n));
  // a journey's steps, numbered on their top left corner (the order a reader follows them in)
  for (const n of rm.nodes) if (n.step && n.x !== undefined) body.push(`<g class="step"><circle class="nnum" cx="${r1(n.x + 2)}" cy="${r1(n.y + 2)}" r="8"/><text class="nnumt" x="${r1(n.x + 2)}" y="${r1(n.y + 5.2)}" text-anchor="middle">${n.step}</text></g>`);
  body.push(...late, ...labels, ...noteTop);

  // legend
  const marks = model.marks || [];
  let legendTop = null, legendRight = 0;
  const below = [];                      // what is drawn under the drawing (the legend, the numbered notes), as boxes
  if (model.keys.length || marks.length) {
    let x = 16, y = H + 2;
    legendTop = y;
    const rowH = 26, maxX = Math.max(W, 420) - 16;
    const items = [];
    for (const k of model.keys) {
      const tw = (k._tw || k.text.length * 6.2);
      const iw = 34 + 8 + tw + 22;
      if (x + iw > maxX && x > 16) { x = 16; y += rowH; }
      items.push(keySVG(k, x, y, pfx));
      x += iw; legendRight = Math.max(legendRight, x);
    }
    for (const mk of marks) {
      const tw = (mk._tw || mk.text.length * 6.2);
      const iw = 14 + 8 + tw + 22;
      if (x + iw > maxX && x > 16) { x = 16; y += rowH; }
      items.push(`<g class="mki ink-${mk.ink || 'none'}" transform="translate(${r1(x)} ${r1(y + 4)}) scale(${r1(MARK_SIZE / 24 * 1000) / 1000})">${mk.iconMarkup || ''}</g><text class="note muted" x="${r1(x + 20)}" y="${r1(y + 14)}">${esc(mk.text)}</text>`);
      x += iw; legendRight = Math.max(legendRight, x);
    }
    body.push(...items);
    H = y + rowH + 10;
    below.push({ x0: 16, y0: legendTop, x1: legendRight, y1: H });
  }

  // numbered notes: listed under the drawing (and its legend), the number in bold, the text muted; then the labels
  // drawn as numbers on their links, numbered on from the notes
  if ((ann && ann.items.some(it => it.style === 'numbered')) || numberedLabs.length) {
    let y = H + 8;
    const notesTop = H;
    body.push(`<path class="nrule" d="M16 ${r1(y)} H${r1(Math.max(W, 340) - 16)}"/>`);
    y += 8;
    for (const it of ann ? ann.items.filter(it => it.style === 'numbered') : []) {
      if (it.n) part(it).push(`<text class="nnumlist" x="16" y="${r1(y + 14)}">${it.n}</text>`);
      part(it).push(...it.lines.map((l, i) => `<text class="ntextlist" x="${it.n ? 38 : 16}" y="${r1(y + 14 + i * 20)}">${esc(l)}</text>`));
      y += it.lines.length * 20 + 6;
    }
    for (const r of numberedLabs) {
      body.push(`<text class="nnumlist" x="16" y="${r1(y + 14)}">${labNum.get(r)}</text>`, `<text class="ntextlist" x="38" y="${r1(y + 14)}">${esc(String(r.e.label || r.e.lab.lines.join(' ')).split('|').map(t => t.trim()).filter(Boolean).join(', '))}</text>`);
      y += 26;
    }
    H = y + 8;
    below.push({ x0: 0, y0: notesTop, x1: Infinity, y1: H });
  }
  for (const [, ps] of parts) body.push(`<g class="nnote">${ps.join('')}</g>`);
  const uses = t => rm.edges.some(r => r.e.tags.includes(t)) || model.keys.some(k => k.tags.includes(t));
  const usesMain = uses('main'), usesX = uses('refused');
  const defs = ['a:head', 'ok:head-ok', 'bad:head-bad', 'mu:head-muted'].map(s => {
    const [id, c] = s.split(':');
    // a head for the end and one for the start, each with plain orient="auto": not every renderer knows
    // auto-start-reverse (resvg, used for the PNGs, does not)
    return `<marker id="${pfx}${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 Z" class="${c}"/></marker>` +
      `<marker id="${pfx}${id}s" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M10 0 L0 5 L10 10 Z" class="${c}"/></marker>` +
      // a main link's heads, sized in pixels: scaled with its thicker stroke they would be twice the size
      (!usesMain ? '' : `<marker id="${pfx}${id}M" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" class="${c}"/></marker>` +
      `<marker id="${pfx}${id}Ms" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M10 0 L0 5 L10 10 Z" class="${c}"/></marker>`) +
      // the cross of a refused link, a few pixels short of the box (symmetric, so one marker serves both ends)
      (!usesX ? '' : `<marker id="${pfx}${id}X" viewBox="0 0 20 10" refX="19" refY="5" markerWidth="20" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M5 1 L13 9 M13 1 L5 9" class="xm ${c}"/></marker>`);
  }).join('');
  // the sheet (the owner, December 2026): a light border round the whole drawing, two fine rules as on a drafting
  // sheet, and the title block in one of its corners (bottom right unless the author names another), sharing its
  // rules. Where the drawing reaches into that corner, the sheet grows (at the bottom, or the drawing moves down) so
  // that the block never covers anything.
  const head = rm.head || { corner: 'bottom-right', sheet: true, cart: null, top: null };
  const c = head.cart;
  const RULE = 18, INSET = 4, ORIGIN = RULE + INSET;      // the frame 18px in from the edge, the drawing 4px inside it
  // a title above the drawing, with its caption: a band over it, the title on the left, in the middle or on the right
  // (written into the drawing's own group, above its top)
  let shift = 0;
  const band = [], bandRects = [];
  if (head.top) {
    const t = head.top, widest = Math.max(t.title.w, ...t.caption.map(l => l.w));
    W = Math.max(W, Math.ceil(widest) + 32);
    const hh = 14 + 24 + t.caption.length * 17 + 8;
    const anchor = t.place === 'top-center' ? 'middle' : t.place === 'top-right' ? 'end' : 'start';
    const x = anchor === 'middle' ? W / 2 : anchor === 'end' ? W - 16 : 16;
    const lines = [{ cls: 'dtitle fg', text: t.title.text, w: t.title.w, y: -hh + 29 }, ...t.caption.map((l, i) => ({ cls: 'cap muted', text: l.text, w: l.w, y: -hh + 38 + 12 + i * 17 }))];
    for (const l of lines) {
      band.push(`<text class="${l.cls}" x="${r1(x)}" y="${l.y}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${esc(l.text)}</text>`);
      const x0 = anchor === 'middle' ? x - l.w / 2 : anchor === 'end' ? x - l.w : x;
      bandRects.push([x0, l.y - 14, x0 + l.w, l.y + 4]);
    }
    shift = hh;
    body.unshift(...band);
  }
  if (c) {
    W = Math.max(W, c.w - 2 * INSET + 32);
    const cTop = head.corner.startsWith('top'), cLeft = head.corner.endsWith('left');
    // the block's side of the frame, in the drawing's own coordinates, and what stands in that strip: boxes, zones,
    // links, labels, and the legend and numbered notes under the drawing
    const x0 = cLeft ? -INSET : W + INSET - c.w, x1 = x0 + c.w;
    const rects = [
      ...rm.nodes.filter(n => n.x !== undefined).map(n => [n.x, n.y, n.x + n.w, n.y + n.h]),
      ...rm.frames.map(f => [f.x, f.y, f.x + f.w, f.y + f.h]),
      ...rm.edges.flatMap(r => (r.pts || []).slice(1).map((p, i) => { const q = r.pts[i]; return [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y)]; })),
      ...rm.edges.filter(r => r.lab && r.e.lab).map(r => { const b = labelBox(r); return [b.x, b.y, b.x + b.w, b.y + b.h]; }),
      ...below.map(b => [b.x0, b.y0, b.x1, b.y1]),
      ...bandRects,
    ].filter(([a, , b]) => a < x1 + 12 && b > x0 - 12);
    if (cTop) {
      const occ = Math.min(Infinity, ...rects.map(r => r[1]));
      shift = Math.max(shift, Math.ceil(c.h - INSET + 12 - occ));
    } else {
      const occ = Math.max(-Infinity, ...rects.map(r => r[3]));
      H = Math.max(H, Math.ceil(occ + 12 + c.h - INSET));
    }
  }
  H += shift;
  // (with  sheet off  and no title block the drawing is as it was, with no border and no margin round it)
  const bare = !head.sheet && !c && !head.top, fw = W + 2 * INSET, fh = H + 2 * INSET;
  if (!bare) { W += 2 * ORIGIN; H += 2 * ORIGIN; }
  const shifted = bare ? body.slice() : [`<g transform="translate(${ORIGIN},${ORIGIN + shift})">`, ...body, '</g>'];
  const sheet = [];
  if (head.sheet) sheet.push(`<rect class="sheeto" x="${RULE - INSET}" y="${RULE - INSET}" width="${fw + 2 * INSET}" height="${fh + 2 * INSET}"/>`,
    `<rect class="sheet" x="${RULE}" y="${RULE}" width="${fw}" height="${fh}"/>`);
  if (c) {
    const bx = head.corner.endsWith('left') ? RULE : RULE + fw - c.w, by = head.corner.startsWith('top') ? RULE : RULE + fh - c.h;
    for (const cl of c.cells) {
      sheet.push(`<rect class="tbcell" x="${r1(bx + cl.x)}" y="${by + cl.y}" width="${r1(cl.w)}" height="${cl.h}"/>`);
      for (const l of cl.lines) sheet.push(`<text class="${l.cls}" x="${r1(bx + cl.x + TB_PAD)}" y="${by + cl.y + l.dy}">${esc(l.text)}</text>`);
    }
    sheet.push(`<rect class="sheet" x="${bx}" y="${by}" width="${c.w}" height="${c.h}"/>`);
  }
  body.length = 0; body.push(...shifted, ...sheet);
  const aria = esc(model.title || describe(model));
  const hand = model.style === 'hand', font = model.handFont || 'Kalam';
  const style = (hand ? `<style>${handCSS(font)}</style>` : '') + (standalone ? `<style>${standaloneCSS(theme)}</style>` : '');
  // a fixed theme has its own ground, so the file reads the same on any background
  const ground = standalone && theme ? `<rect width="${W}" height="${H}" fill="${PALETTE[theme].panel}"/>` : '';
  const drawn = hand ? sketchSVG(body.join('')) : body.join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="dg${hand ? ` hand ${handSlug(font)}` : ''}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${aria}">${style}<defs>${defs}</defs>${ground}${drawn}</svg>`;
}

function keySVG(k, x, y, pfx) {
  const out = [];
  const t = k.tags;
  if (k.shape === '->' || k.shape === '-->' || k.shape === '--') {
    const cls = ['arrow', ...t.filter(v => ['ok', 'bad', 'muted', 'main'].includes(v))];
    if (k.shape === '-->' || t.includes('dashed')) cls.push('dashed');
    const e = { tags: t };
    out.push(`<path class="${cls.join(' ')}" d="M${x} ${y + 10} L${x + 32} ${y + 10}"${k.shape === '--' && !t.includes('refused') ? '' : ` marker-end="url(#${endId(e, pfx)})"`}/>`);
  } else if (k.shape === 'frame') {
    const color = t.find(v => PALETTE.light.zones[v]) || 'green';
    out.push(`<rect class="zone zone-${color}${t.includes('dashed') ? ' dashed' : ''}" x="${x}" y="${y + 1}" width="34" height="18" rx="5"/>`);
  } else if (k.shape === 'start') {
    out.push(`<circle class="dot" cx="${x + 17}" cy="${y + 10}" r="7"/>`);
  } else {
    const cls = ['box'];
    if (k.shape === 'store') cls.push('store');
    if (k.shape === 'engine') cls.push('engine');
    for (const v of t) if (NODE_TAGS.has(v)) cls.push(v);
    const rx = { store: 5, state: 7, pill: 9, ask: 9, final: 5 }[k.shape] ?? 4;
    out.push(`<rect class="${cls.join(' ')}" x="${x}" y="${y + 1}" width="34" height="18" rx="${rx}"/>`);
    if (k.shape === 'screen') out.push(`<path class="sbar" d="M${x} ${y + 6}H${x + 34}"/>`);
    if (k.shape === 'final' || k.shape === 'end') out.push(`<rect class="${cls.join(' ')}" x="${x + 3}" y="${y + 4}" width="28" height="12" rx="3"/>`);
  }
  out.push(`<text class="note muted" x="${x + 42}" y="${y + 14}">${esc(k.text)}</text>`);
  return out.join('');
}

function describe(model) {
  const names = [...model.nodes.values()].filter(n => n.kind !== 'start').map(n => n.name.replace(/\n/g, ' '));
  return `Diagram of ${names.length} parts: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ', and more' : ''}.`;
}

/** @param {import('./types').Drawing} rm */
function render(rm, opts) { return richSVG(renderSVG(rm, opts)); }
export { render };
