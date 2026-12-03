

/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function spanSides(rm, model) {
  const allSides = [...model.frames.values()].filter(f => f.side);
  const zones = allSides;
  if (!allSides.some(f => f.spanSide) || !model.mainLane || (rm.notes || []).some(n => /could not be placed/.test(n))) return;
  const flowH = model.direction === 'RIGHT';
  const A = flowH ? 'x' : 'y', S = flowH ? 'w' : 'h', C = flowH ? 'y' : 'x', CS = flowH ? 'h' : 'w';   // along the side, across it
  const GAP = 14, TITLE = 30;
  const fbox = f => rm.frames.find(b => b.f === f);
  const nbox = id => rm.nodes.find(n => n.id === id);
  const leaves = c => { const out = []; (function w(x) { for (const i of x.items || []) { if (i.type === 'node') out.push(i.id); else w(i); } })(c); return out; };
  const mainItem = id => {
    let p = /** @type {any} */ (model.nodes.get(id));
    while (p && p.parent !== model.mainLane) p = p.parent;
    return p || null;
  };
  const boxOfItem = it => it.type === 'frame' ? fbox(it) : it.type === 'node' ? nbox(it.id) : (() => {
    const ids = leaves(it).map(nbox).filter(Boolean);
    if (!ids.length) return null;
    const x = Math.min(...ids.map(b => b.x)), y = Math.min(...ids.map(b => b.y));
    return { x, y, w: Math.max(...ids.map(b => b.x + b.w)) - x, h: Math.max(...ids.map(b => b.y + b.h)) - y };
  })();
  const bySide = {};
  for (const f of zones) (bySide[f.side] = bySide[f.side] || []).push(f);
  const plans = [];
  for (const list of Object.values(bySide)) {
    const mk = [];
    for (const F of list) {
      const FB = fbox(F);
      if (!FB) continue;
      const mine = new Set(leaves(F));
      const ext = [];                                    // the other end of each link that crosses the zone's border
      for (const e of model.edges) {
        const a = mine.has(e.a), b = mine.has(e.b);
        if (a === b) continue;
        const other = a ? e.b : e.a, mineId = a ? e.a : e.b;
        const it = mainItem(other);
        if (!it) continue;
        const ib = boxOfItem(it), ob = nbox(other);
        if (ib && ob) ext.push({ e, other: ob, mine: mineId, item: ib });
      }
      const inner = F.items.filter(i => i.type === 'node').map(i => nbox(i.id)).filter(Boolean);
      const flat = inner.length === leaves(F).length;
      const need = TITLE + (flat ? inner.reduce((t, nb) => t + nb[S] + GAP, -GAP) + 12 : FB[S] - TITLE);
      const fixed = !F.spanSide;                          // a zone without [span] keeps its place and size, and the others make room
      const lo = ext.length && !fixed ? Math.min(FB[A], ...ext.map(x => x.item[A])) : FB[A];
      const hi = ext.length && !fixed ? Math.max(FB[A] + FB[S], ...ext.map(x => x.item[A] + x.item[S])) : FB[A] + FB[S];
      mk.push({ F, FB, mine, ext, inner, flat, need, lo, hi, fixed });
    }
    mk.sort((p, q) => p.lo - q.lo);
    // zones on the same side share the length: where two ranges overlap the line between them is halfway
    for (let i = 1; i < mk.length; i++) {
      const p = mk[i - 1], q = mk[i];
      if (p.hi + GAP > q.lo) {
        if (p.fixed && q.fixed) continue;
        if (p.fixed) q.lo = p.hi + GAP;
        else if (q.fixed) p.hi = q.lo - GAP;
        else { const mid = (Math.max(p.lo, q.lo) + Math.min(p.hi, q.hi)) / 2; p.hi = Math.min(p.hi, mid - GAP / 2); q.lo = Math.max(q.lo, mid + GAP / 2); }
        if (!p.fixed && p.hi < p.lo + p.need) p.hi = p.lo + p.need;
        if (q.lo < p.hi + GAP && !q.fixed) q.lo = p.hi + GAP;
      }
    }
    for (const m of mk) if (!m.fixed && m.hi < m.lo + m.need) m.hi = m.lo + m.need;
    plans.push(...mk);
  }
  for (const m of plans) {
    if (m.fixed) continue;
    const { F, FB, mine, ext, inner, flat } = m, lo = m.lo, hi = m.hi;
    if (flat && inner.length) {
      const want = new Map();
      // where each link will leave the main flow (off any zone border, as below), and the node level with the
      // middle one of them: with the ends spread evenly round the node's middle, that link is straight
      const tw = F.side === 'right' || F.side === 'bottom' ? 1 : -1;
      const gutC = tw > 0 ? FB[C] - 16 : FB[C] + FB[CS] + 16;
      const leaveAt = o => {
        const o1 = tw > 0 ? o[C] + o[CS] : o[C];
        const onB = v => rm.frames.some(f => f[C] < Math.max(o1, gutC) && Math.min(o1, gutC) < f[C] + f[CS] && (Math.abs(v - f[A]) < 8 || Math.abs(v - f[A] - f[S]) < 8));
        let v = o[A] + o[S] / 2;
        if (onB(v)) v = [0.75, 0.25].map(k => o[A] + o[S] * k).find(u => !onB(u)) ?? v;
        return v;
      };
      for (const nb of inner) {
        const cs = ext.filter(x => x.mine === nb.id).map(x => leaveAt(x.other)).sort((a, b) => a - b);
        const rel = (nb[A] + nb[S] / 2 - FB[A]) / FB[S];
        const mid = cs.length % 2 ? cs[(cs.length - 1) / 2] : (cs[cs.length / 2 - 1] + cs[cs.length / 2]) / 2;
        want.set(nb, cs.length ? mid : lo + rel * (hi - lo));
      }
      const ord = [...inner].sort((p, q) => want.get(p) - want.get(q));
      let pos = lo + TITLE;
      for (const nb of ord) { const d = want.get(nb) - nb[S] / 2; nb[A] = Math.max(d, pos); pos = nb[A] + nb[S] + GAP; }
      let limit = hi - 12;                                // not past the end: push back up
      for (let i = ord.length - 1; i >= 0; i--) { const nb = ord[i]; nb[A] = Math.min(nb[A], limit - nb[S]); limit = nb[A] - GAP; }
    }
    FB[A] = lo; FB[S] = hi - lo;
    // draw again the links that touch a node of this zone
    const toward = F.side === 'right' || F.side === 'bottom' ? 1 : -1;   // the zone lies this way from the main flow
    const Q = (al, cr) => flowH ? { x: al, y: cr } : { x: cr, y: al };   // a point from its place along the side and across it
    for (const r of rm.edges) {
      const e = r.e, a = mine.has(e.a), b = mine.has(e.b);
      if (a === b) {
        if (a && flat) {                                     // between two nodes of the zone
          const u = nbox(e.a), v = nbox(e.b);
          if (!u || !v) continue;
          const down = u[A] < v[A];
          const ov0 = Math.max(u[C], v[C]), ov1 = Math.min(u[C] + u[CS], v[C] + v[CS]);
          const m1 = down ? u[A] + u[S] : u[A], m2 = down ? v[A] : v[A] + v[S];
          // a node between them in the way: go round by the far side of the zone
          const between = inner.some(w => w !== u && w !== v && w[A] < Math.max(m1, m2) && Math.min(m1, m2) < w[A] + w[S] && (ov1 > ov0 + 8 ? w[C] < (ov0 + ov1) / 2 + 2 && (ov0 + ov1) / 2 - 2 < w[C] + w[CS] : false));
          if (between) { const far = FB[C] + FB[CS] - 10, a1 = u[A] + u[S] / 2, a2 = v[A] + v[S] / 2; r.pts = [Q(a1, u[C] + u[CS]), Q(a1, far), Q(a2, far), Q(a2, v[C] + v[CS])]; }
          else if (ov1 > ov0 + 8) { const cc = (ov0 + ov1) / 2; r.pts = [Q(m1, cc), Q(m2, cc)]; }
          else { const c1 = u[C] + u[CS] / 2, c2 = v[C] + v[CS] / 2, mid = (m1 + m2) / 2; r.pts = [Q(m1, c1), Q(mid, c1), Q(mid, c2), Q(m2, c2)]; }
        }
        continue;
      }
      const inside = nbox(a ? e.a : e.b), outside = nbox(a ? e.b : e.a);
      if (!inside || !outside || !mainItem(outside.id)) continue;
      // from the main flow across the gutter into the zone
      const o1 = toward > 0 ? outside[C] + outside[CS] : outside[C], i1 = toward > 0 ? inside[C] : inside[C] + inside[CS];
      const gut = toward > 0 ? FB[C] - 16 : FB[C] + FB[CS] + 16;
      // a node that sits on a zone border (a bridge) would send the link along that border: leave lower down
      const onBorder = v => rm.frames.some(f => f[C] < Math.max(o1, gut) && Math.min(o1, gut) < f[C] + f[CS] && (Math.abs(v - f[A]) < 8 || Math.abs(v - f[A] - f[S]) < 8));
      let co = outside[A] + outside[S] / 2;
      if (onBorder(co)) co = [0.75, 0.25].map(k => outside[A] + outside[S] * k).find(v => !onBorder(v)) ?? co;
      const ci = inside[A] + inside[S] / 2;
      const pts = Math.abs(co - ci) < 0.5 ? [Q(co, o1), Q(ci, i1)] : [Q(co, o1), Q(co, gut), Q(ci, gut), Q(ci, i1)];
      if (a) pts.reverse();
      r.pts = pts;
      if (r.lab && e.lab) { const m = { x: (pts[0].x + pts[1].x) / 2, y: pts[0].y }; r.lab = pts.length === 2 ? { x: (pts[0].x + pts[1].x) / 2, y: pts[0].y - 4 - e.lab.h, anchor: 'middle' } : { x: m.x, y: m.y - 4 - e.lab.h, anchor: 'middle' }; }
    }
  }
  // the drawing grows if a zone does
  for (const f of rm.frames) { rm.width = Math.max(rm.width, f.x + f.w + 16); rm.height = Math.max(rm.height, f.y + f.h + 16); }
}
export { spanSides };
