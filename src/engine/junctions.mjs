

// A bus belongs to the group it gathers. Five or more links with the same meaning between one node and
// several nodes that all stand in one zone (the node itself outside it) meet at a junction inside that zone,
// as close to them as the layout can put it, and only one link crosses the zone's edge: into the zone for a
// fan-out (an API gateway to its services), out of it for a fan-in (every service to the identity provider).
// The junction is a point the layout places like a node, so the members line up beside it; the branches
// between it and the members are then merged into a bus like any other.
function addJunctions(model) {
  const MIN = model.gather ?? 5;       // five links by default (gather N): below that, separate links read well enough
  const frames = n => { const a = []; for (let p = n.parent; p; p = p.parent) if (p.type === 'frame') a.unshift(p); return a; };
  const groups = new Map();
  for (const e of model.edges) {
    // (a link to a rail, or to a node in one, is the rail's: it drops straight to the rail's bus line and takes no
    // part in the layout. The layout marks it later (e.rail), so it is asked here of the model itself)
    const inRail = id => model.rails.has(id) || !!(model.nodes.get(id) && model.nodes.get(id).parent && model.nodes.get(id).parent.type === 'rail');
    if (e.rail || inRail(e.a) || inRail(e.b) || e.a === e.b || e.aCol || e.bCol || (e.start && e.end)) continue;
    const A = model.nodes.get(e.a), B = model.nodes.get(e.b);
    if (!A || !B || A.kind === 'table' || B.kind === 'table') continue;
    for (const role of ['b', 'a']) {
      const k = [e[role], role, e.label || '', (e.tags || []).join(','), !!e.dashed, !!e.start, !!e.end].join('|');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
  }
  const used = new Set();
  let n = 0;
  for (const [k, list0] of [...groups.entries()].sort((x, y) => y[1].length - x[1].length)) {
    const list = list0.filter(e => !used.has(e));
    // links tagged [gather] meet inside the zone from two up, like a bus
    const min = list.length && list.every(e => (e.tags || []).includes('gather')) ? 2 : MIN;
    if (list.length < min) continue;
    const role = k.split('|')[1], other = role === 'b' ? 'a' : 'b';
    const hub = model.nodes.get(list[0][role]);
    const hubFrames = frames(hub);
    // the zone that holds most of the others (at least five), the innermost such zone, the hub standing
    // outside it; the links from outside that zone stay ordinary links
    const count = new Map();
    for (const e of list) { const x = model.nodes.get(e[other]); if (!x || x.span) continue; for (const f of frames(x)) count.set(f, (count.get(f) || 0) + 1); }
    let F = null;
    for (const [f, c] of count) if (c >= min && !hubFrames.includes(f) && (!F || c > count.get(F) || (c === count.get(F) && frames(f.items[0] || f).length > frames(F.items[0] || F).length))) F = f;
    if (!F) continue;
    const inF = x => { for (let p = x.parent; p; p = p.parent) if (p === F) return true; return false; };
    list.splice(0, list.length, ...list.filter(e => { const x = model.nodes.get(e[other]); return x && !x.span && inF(x); }));
    // a fan-in gathers where the zone is left, a fan-out spreads where it is entered
    const j = { type: 'node', id: '_junction' + (++n), kind: 'junction', name: '', note: '', tags: [], parent: F, line: list[0].line, junction: role === 'b' ? 'last' : 'first' };
    j.links = list.length;
    F.items.push(j);
    model.nodes.set(j.id, j);
    const e0 = list[0];
    // the trunk keeps the words, the style and the arrowhead at the hub; the branches keep the arrowhead at each member
    const trunk = role === 'b'
      ? { a: j.id, b: hub.id, op: e0.op, label: e0.label, tags: e0.tags.slice(), dashed: e0.dashed, start: false, end: e0.end, line: e0.line, trunk: true }
      : { a: hub.id, b: j.id, op: e0.op, label: e0.label, tags: e0.tags.slice(), dashed: e0.dashed, start: e0.start, end: false, line: e0.line, trunk: true };
    for (const e of list) {
      e[role] = j.id;
      e.label = '';
      if (role === 'b') e.end = false; else e.start = false;
      e.branch = true;
      used.add(e);
    }
    model.edges.push(trunk);
  }
}
export { addJunctions };
