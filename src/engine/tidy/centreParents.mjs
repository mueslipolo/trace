

// A hierarchy: a tree (no zones, no layout blocks, every node reached by at most one link, one root) with no
// decisions. Its parents are centred on their children.
// Only when asked for with the line `tree`: a diagram shaped as a hierarchy is not drawn this way by itself.
function isTree(model) {
  if (model.treeShape !== undefined) return model.treeShape;
  const ok = (() => {
    if (!model.tree || model.groups.length || model.mode === 'sequence') return false;
    const nodes = [...model.nodes.values()];
    // a flowchart (decisions) keeps its straight main path; centring is for hierarchies
    if (nodes.some(n => n.kind === 'ask')) return false;
    const into = new Map();
    for (const e of model.edges) {
      if (e.a === e.b || e.start) return false;
      into.set(e.b, (into.get(e.b) || 0) + 1);
    }
    if ([...into.values()].some(v => v > 1)) return false;
    return nodes.length >= 4 && model.edges.length === nodes.length - 1 && nodes.filter(n => !into.has(n.id)).length === 1;
  })();
  model.treeShape = ok;
  return ok;
}

// In a hierarchy each parent slides to the exact middle of its children (from the deepest level up), when the
// slide touches no other node; then every link is drawn as an org chart draws it: a stem from the middle of the
// parent, a bar across its children, a drop to the middle of each child. A parent's links share stem and bar,
// so they are one bus.
/**
 * @param {import('../types').Drawing} rm
 * @param {boolean} flowH
 */
function centreParents(rm, flowH) {
  rm.joins = rm.joins || [];
  const A = flowH ? 'y' : 'x', S = flowH ? 'h' : 'w', B = flowH ? 'x' : 'y', T = flowH ? 'w' : 'h';
  const P = (a, b) => flowH ? { x: b, y: a } : { x: a, y: b };
  const kids = new Map();
  for (const r of rm.edges) { if (!r.pts) continue; if (!kids.has(r.e.a)) kids.set(r.e.a, []); kids.get(r.e.a).push(r); }
  const depth = new Map(), N = id => rm.nodes.find(n => n.id === id);
  const deep = id => { if (depth.has(id)) return depth.get(id); const d = 1 + Math.max(0, ...(kids.get(id) || []).map(r => deep(r.e.b))); depth.set(id, d); return d; };
  for (const n of rm.nodes) deep(n.id);
  const parents = rm.nodes.filter(n => kids.has(n.id) && n.x !== undefined).sort((a, b) => depth.get(a.id) - depth.get(b.id));
  for (const p of parents) {
    const cs = kids.get(p.id).map(r => N(r.e.b)).filter(c => c && c.x !== undefined);
    if (!cs.length) continue;
    const lo = Math.min(...cs.map(c => c[A] + c[S] / 2)), hi = Math.max(...cs.map(c => c[A] + c[S] / 2));
    const d = (lo + hi) / 2 - (p[A] + p[S] / 2);
    if (Math.abs(d) < 0.5) continue;
    const moved = { ...p, [A]: p[A] + d };
    if (rm.nodes.some(m => m !== p && m.x !== undefined && moved.x < m.x + m.w + 8 && m.x - 8 < moved.x + moved.w && moved.y < m.y + m.h + 8 && m.y - 8 < moved.y + moved.h)) continue;
    // a parent stays inside the zones that hold it, 10px from their border, and out of every other zone
    const holds = fr => { for (let q = p.parent; q; q = q.parent) if (q === fr.f) return true; return false; };
    if ((rm.frames || []).some(fr => holds(fr)
      ? !(moved.x >= fr.x + 10 && moved.x + moved.w <= fr.x + fr.w - 10 && moved.y >= fr.y + 10 && moved.y + moved.h <= fr.y + fr.h - 10)
      : moved.x < fr.x + fr.w + 8 && fr.x - 8 < moved.x + moved.w && moved.y < fr.y + fr.h + 8 && fr.y - 8 < moved.y + moved.h)) continue;
    p[A] += d;
  }
  for (const p of parents) {
    const list = kids.get(p.id).filter(r => { const c = N(r.e.b); return c && c.x !== undefined && c[B] > p[B] + p[T]; });
    if (!list.length) continue;
    const pc = p[A] + p[S] / 2, out = p[B] + p[T];
    const mid = out + (Math.min(...list.map(r => N(r.e.b)[B])) - out) / 2;
    // the joints of the bus, where its line parts (drawn as a railway switch, as every merged line's): the stem's
    // foot when the line goes on two ways from it, and each drop between the bar's ends
    const ccs = list.map(r => { const c = N(r.e.b); return c[A] + c[S] / 2; }), lo = Math.min(pc, ...ccs), hi = Math.max(pc, ...ccs);
    if (list.length > 1) {
      const ways = [ccs.some(c => c < pc - 0.5), ccs.some(c => c > pc + 0.5), ccs.some(c => Math.abs(c - pc) < 0.5)].filter(Boolean).length;
      if (ways > 1) rm.joins.push(P(pc, mid));
      for (const c of ccs) if (c > lo + 0.5 && c < hi - 0.5 && Math.abs(c - pc) >= 0.5) rm.joins.push(P(c, mid));
    }
    list.forEach((r, i) => {
      const c = N(r.e.b), cc = c[A] + c[S] / 2;
      r.pts = Math.abs(cc - pc) < 0.5 ? [P(pc, out), P(cc, c[B])] : [P(pc, out), P(pc, mid), P(cc, mid), P(cc, c[B])];
      if (list.length > 1) { r.merged = true; r.mergeHub = p.id; r.mergeRep = i === 0; }
      if (r.e.lab) r.lab = flowH ? { x: c[B] - 6, y: cc - r.e.lab.h - 2, anchor: 'end' } : { x: cc + 6, y: mid + 4, anchor: 'start' };
    });
  }
}
export { centreParents, isTree };
