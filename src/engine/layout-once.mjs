import { CARD_RE } from './tags.mjs';
import { logoData } from './assets.mjs';
import { tunedOpts } from './tuned.mjs';
import { FONT_NOTE, FONT_TITLE, sizeLabel, sizeNode } from './size.mjs';
import { elkLayout } from './elk.mjs';
import { isTree } from './tidy/centreParents.mjs';
import { bridgeFirst, isDataModel, isReference, markIsland } from './zones.mjs';
import { sampleBez } from './tidy/rerouteCurves.mjs';
import { compactBridges } from './place/compactBridges.mjs';
import { alignRows } from './place/alignRows.mjs';
import { sameSizeFrames } from './place/sameSizeFrames.mjs';
import { placeRails } from './place/placeRails.mjs';
import { straightenSpans } from './place/straightenSpans.mjs';
import { fitFrames } from './place/fitFrames.mjs';
import { laneGraph, placeLanes } from './place/placeLanes.mjs';
import { readingOrder } from './parse.mjs';
import { rerouteBlocked } from './router.mjs';


async function layoutOnce(model, measure, ELK, FLAT, HIER, WRAP, CYC, LANEP) {
  // ELK lesson (above): an edge label gets a layer of its own, which going down costs a whole row (given 1px tall it
  // still costs the spacing on both sides; TAIL placement still costs some). Going down a label is not given to ELK:
  // it is drawn beside the link, where it reads next to an upright line, and the boxes stay a row's gap apart. A
  // label gets its layer back when it found no free place beside its link (layout() asks again). All labels go
  // beside, long ones too: with only some, links that were the same length are not any more, and zones that stood
  // in one layer no longer do. A link to or from a side zone keeps its label's layer (without it ELK no longer stands
  // the side zone level with the tiers), and so does a label tagged with a place (label-end ...): the room is what
  // lets it go there. ELK lesson: without the labels its cycle breaking can pick another link of a loop, so the
  // candidates that cost the same are told apart by the written order (chooseLayout).
  const inSide = id => { for (let p = model.nodes.get(id); p; p = p.parent) if (p.side) return true; return false; };
  // two or more labelled links between the same two boxes run side by side all along, going down: their labels can only
  // go on their lines, turned to read up them, so ELK is given each label upright (its width as its height) and keeps
  // the boxes far enough apart for it (tried, and kept when the drawing is clearer: layout() draws it both ways, as
  // labels given to ELK can change which link of a loop it turns round)
  const pairLabs = new Map();
  for (const e of model.edges) if (e.lab && !e.rail && e.a !== e.b && !e.aCol && !e.bCol) { const k = [e.a, e.b].sort().join('|'); pairLabs.set(k, (pairLabs.get(k) || 0) + 1); }
  const upright = e => !model.noUpright && model.direction === 'DOWN' && e.lab && e.lab.lines.length === 1 && (pairLabs.get([e.a, e.b].sort().join('|')) || 0) >= 2;
  const elkLabel = e => ({ id: 'L' + e.i, text: e.label.replace(/\n/g, ' '), width: upright(e) ? e.lab.h : e.lab.w, height: upright(e) ? e.lab.w : e.lab.h });
  const besideLabel = e => model.direction === 'DOWN' && e.lab && !e.labelLayer && !upright(e) && e.lab.lines.length <= 3 && !inSide(e.a) && !inSide(e.b) && !(e.tags || []).some(t => t.startsWith('label-'));
  const S = model.spacing;
  // links to zones go through the per-zone layout only where it is needed: when rows or columns of zones are written
  // (a diagram without them keeps the other layouts, which draw it as before); and a link between a zone and
  // something inside it has no place in it at all
  const zoneLinks = model.edges.some(e => model.frames.has(e.a) || model.frames.has(e.b));
  const lanes = (function f(c) { return c.items.some(i => i.type === 'lane' || (i.items && f(i))); })(model.root);
  if (HIER && zoneLinks && !lanes) return null;
  if (HIER && model.edges.some(e => {
    const inside = (id, F) => { const n = model.nodes.get(id) || model.frames.get(id); for (let p = n && n.parent; p; p = p.parent) if (p === F) return true; return false; };
    return (model.frames.has(e.a) && inside(e.b, model.frames.get(e.a))) || (model.frames.has(e.b) && inside(e.a, model.frames.get(e.b)));
  })) return null;
  const flowH = model.direction === 'RIGHT';
  // inside a lane (per-frame layout only) the flow runs along the lane: a row left to right, a column downwards
  const fhOf = it => HIER && it.parent && it.parent.type === 'lane' ? it.parent.axis === 'h' : flowH;
  const sidesFor = fh => ({ IN: fh ? 'WEST' : 'NORTH', OUT: fh ? 'EAST' : 'SOUTH', PIN: fh ? 'NORTH' : 'WEST', POUT: fh ? 'SOUTH' : 'EAST' });
  for (const n of model.nodes.values()) if (n.kind === 'junction') n.barV = model.direction === 'RIGHT';
  // a table's footer counts the tables it references and those that reference it (references: links into a key column)
  for (const n of model.nodes.values()) if (n.kind === 'table') {
    n.parentsN = new Set(model.edges.filter(e => e.a === n.id && e.bCol && e.b !== n.id).map(e => e.b)).size;
    n.childrenN = new Set(model.edges.filter(e => e.b === n.id && e.bCol && e.a !== n.id).map(e => e.a)).size;
  }
  for (const n of model.nodes.values()) sizeNode(n, measure);
  for (const f of model.frames.values()) { f.textW = f.title ? measure(f.title, FONT_TITLE) : 0; f.titleW = f.textW + (f.logo && f.title && logoData(f.logo) ? 16 : 0); }

  const groupOf = id => {
    const n = model.nodes.get(id);
    return n && n.parent && n.parent.type === 'group' ? n.parent : null;
  };
  const firstLeaf = fr => { for (const it of fr.items) { if (it.type === 'node') return it.id; if (it.type === 'group' && it.items.length) return 'G:' + it.id; if (it.type === 'frame' || it.type === 'lane') { const r = firstLeaf(it); if (r) return r; } } return null; };
  const elkId = id => model.frames.has(id) ? (FLAT ? firstLeaf(model.frames.get(id)) : 'F:' + id) : id;

  model.edges.forEach((e, i) => {
    e.i = i;
    e.stub = undefined;
    e.align = model.aligns.some(al => (al.a === e.a && al.b === e.b) || (al.a === e.b && al.b === e.a));
    e.lab = sizeLabel(e.label, measure);
    e.labS = sizeLabel(e.labelStart, measure); e.labE = sizeLabel(e.labelEnd, measure);
    const railOf = id => model.rails.get(id) || (model.nodes.get(id) && model.nodes.get(id).parent && model.nodes.get(id).parent.type === 'rail' ? model.nodes.get(id).parent : null);
    e.rail = railOf(e.a) || railOf(e.b) || null;
    e.railFrom = !!e.rail && railOf(e.a) === e.rail;
    const ga = groupOf(e.a), gb = groupOf(e.b);
    e.intra = !!(ga && ga === gb);
    e.ga = ga; e.gb = gb;
  });

  // a box is at least as wide (going down; as tall, going right) as its busiest side needs to hold its links 8px apart:
  // closer, two of them read as one. Links that will be one bus (five or
  // more alike, or gathered) need one place between them; rail links none
  {
    const ends = new Map();
    for (const e of model.edges) {
      if (e.rail || e.a === e.b) continue;
      for (const [id, side] of [[e.a, 'out'], [e.b, 'in']]) {
        const k = id + '|' + side, looks = [e.label || '', (e.tags || []).join(','), !!e.dashed].join('|');
        if (!ends.has(k)) ends.set(k, new Map());
        const m = ends.get(k); m.set(looks, (m.get(looks) || 0) + 1);
      }
    }
    for (const [k, m] of ends) {
      const n = model.nodes.get(k.slice(0, k.lastIndexOf('|')));
      if (!n || n.cols || n.span || n.kind === 'junction' || n.kind === 'start' || n.kind === 'final') continue;
      const gather = (n.tags || []).includes('gather') || (n.tags || []).includes('join');
      let need = 0;
      for (const [looks, c] of m) need += c >= 5 || (gather && c >= 2) || looks.split('|')[1].split(',').includes('gather') ? 1 : c;
      const A = fhOf(n) ? 'h' : 'w';
      // (links spread evenly along a side, one spacing to spare at each end, are 8px apart on 8 x (links + 1))
      n[A] = Math.max(n[A], (need + 1) * 8);
    }
    // links between the same two boxes, either way, leave and reach them on the sides that face each other and run
    // side by side all along: they share those sides whatever their direction, and a label of theirs has nowhere to
    // go but on its line, turned along it, so labelled ones keep a label's height apart and a little more
    const pairs = new Map();
    for (const e of model.edges) {
      if (e.rail || e.a === e.b || e.aCol || e.bCol) continue;
      const k = [e.a, e.b].sort().join('|');
      if (!pairs.has(k)) pairs.set(k, { n: 0, lab: 0 });
      const p = pairs.get(k); p.n++; if (e.label) p.lab = Math.max(p.lab, sizeLabel(e.label, measure).h);
    }
    for (const [k, p] of pairs) {
      if (p.n < 2) continue;
      for (const id of k.split('|')) {
        const n = model.nodes.get(id);
        if (!n || n.cols || n.span || n.kind === 'junction' || n.kind === 'start' || n.kind === 'final') continue;
        const A = fhOf(n) ? 'h' : 'w';
        // (a turned label is as wide as its line is tall; labels keep 2px apart, and 1px to spare)
        n[A] = Math.max(n[A], (p.n + 1) * (p.lab ? p.lab + 3 : 8));
      }
    }
  }

  // same-width / same-height on nodes: all as wide (or tall) as the widest; this runs before stacking, so
  // columns and rows are built from the equal sizes (a span node may still grow afterwards)
  const sameNodes = model.sameSize.filter(ss => ss.kind === 'node');
  const equalNodes = (onlyLoose) => {
    for (const ss of sameNodes) {
      const ns = ss.ids.map(id => model.nodes.get(id)).filter(n => !onlyLoose || !(n.parent && n.parent.type === 'group'));
      if (ns.length < 2) continue;
      const v = Math.max(...ns.map(n => n[ss.axis]));
      for (const n of ns) n[ss.axis] = v;
    }
  };
  equalNodes(false);

  // nodes stacked across the flow share one width (or height), like a table column
  for (const g of model.groups) {
    const fh = fhOf(g);
    if ((g.axis === 'v') !== fh || !g.items.length) continue;
    const real = g.items.filter(n => n.kind !== 'start');
    if (fh) { const w = Math.max(...real.map(n => n.w)); real.forEach(n => { n.w = w; }); }
    else { const h = Math.max(...real.map(n => n.h)); real.forEach(n => { n.h = h; }); }
  }

  // sibling columns (or rows) of the same length share slot sizes, so their members line up
  const slotMap = new Map();
  for (const g of model.groups) {
    const k = model.groups.indexOf(g.parent) + '|' + (g.parent.id || 'root') + '|' + g.axis + '|' + g.items.length;
    const along = n => g.axis === 'v' ? n.h : n.w;
    const cur = slotMap.get(k) || g.items.map(() => 0);
    g.items.forEach((n, i) => { cur[i] = Math.max(cur[i], along(n)); });
    slotMap.set(k, cur);
    g.slotKey = k;
  }

  // ---- stack each column/row by hand
  for (const g of model.groups) {
    const mem = g.items;
    const idx = new Map(mem.map((n, i) => [n.id, i]));
    g.idx = idx;
    const intra = model.edges.filter(e => e.intra && e.ga === g);
    g.intra = intra;
    const gaps = mem.slice(1).map(() => ({ lab: null, n: 0 }));
    let far = false, loops = new Set();
    for (const e of intra) {
      const i = idx.get(e.a), j = idx.get(e.b);
      if (i === j) { loops.add(i); continue; }
      if (Math.abs(i - j) === 1) {
        const k = Math.min(i, j), gp = gaps[k];
        gp.n++;
        if (e.lab && (!gp.lab || e.lab.w * e.lab.h > gp.lab.w * gp.lab.h)) gp.lab = e.lab;
      } else far = true;
    }
    g.far = far; g.loops = loops;
    const vert = g.axis === 'v';
    const along = n => vert ? n.h : n.w, across = n => vert ? n.w : n.h;
    const maxAcross = Math.max(...mem.map(across));
    let cross = maxAcross;
    for (const gp of gaps) {
      if (!gp.lab) continue;
      cross = Math.max(cross, vert ? 2 * (12 + gp.lab.w) : 2 * (gp.lab.h + 8));
    }
    if (loops.size) cross = Math.max(cross, maxAcross + 70);
    if (far) cross += 52;
    const slots = slotMap.get(g.slotKey);
    let pos = 0;
    mem.forEach((n, i) => {
      if (i > 0) {
        const gp = gaps[i - 1];
        const need = gp.lab ? (vert ? gp.lab.h + 18 : gp.lab.w + 26) : 0;
        pos += Math.max((vert ? 26 : 40) * S, need);
      }
      const c = (far ? 26 : 0) + (cross - (far ? 52 : 0)) / 2;
      const inset = (slots[i] - along(n)) / 2;
      if (vert) { n.rx = c - n.w / 2; n.ry = pos + inset; }
      else { n.rx = pos + inset; n.ry = c - n.h / 2; }
      pos += slots[i];
    });
    g.w = vert ? cross : pos;
    g.h = vert ? pos : cross;
    g.head = 0;
    if (g.title) {
      g.titleW = measure(g.title, FONT_NOTE);
      g.head = 22;
      for (const n of mem) n.ry += g.head;
      g.h += g.head;
      if (g.titleW + 8 > g.w) {
        const dx = (g.titleW + 8 - g.w) / 2;
        for (const n of mem) n.rx += dx;
        g.w = g.titleW + 8;
      }
    }
    g.ports = [];
  }

  // ---- align a b: pad one stack so the two members sit at the same offset from the top (or left) of
  // their stacks; with the link between them straightened, the stacks line up on that link
  model.alignNotes = [];
  model.alignPairs = [];
  model.alignLoose = [];
  const padded = new Set();
  for (const al of model.aligns) {
    const A = model.nodes.get(al.a), B = model.nodes.get(al.b);
    const ga = A && A.parent && A.parent.type === 'group' ? A.parent : null;
    const gb = B && B.parent && B.parent.type === 'group' ? B.parent : null;
    if (!ga || !gb) { model.alignLoose.push({ A, B }); continue; }
    if (ga === gb) { model.alignNotes.push(`align ${al.a} ${al.b}: both are in the same ${ga.axis === 'v' ? 'column' : 'row'}, so they are already in line`); continue; }
    if ((ga.axis === 'v') !== (gb.axis === 'v')) { model.alignNotes.push(`align ${al.a} ${al.b}: one is in a row and the other in a column`); continue; }
    if (padded.has(ga) || padded.has(gb)) { model.alignNotes.push(`align ${al.a} ${al.b}: one of these stacks is already lined up with another; only one pair per two stacks can be level`); continue; }
    const vert = ga.axis === 'v';
    const mid = n => vert ? n.ry + n.h / 2 : n.rx + n.w / 2;
    const d = mid(A) - mid(B);
    const [g, delta] = d > 0 ? [gb, d] : [ga, -d];
    for (const n of g.items) { if (vert) n.ry += delta; else n.rx += delta; }
    if (vert) g.h += delta; else g.w += delta;
    padded.add(ga); padded.add(gb);
    model.alignPairs.push({ A, B, ga, gb, vert });
  }

  // ---- [span] nodes grow to the height (or width) of the column (or row) they feed
  for (const n of model.nodes.values()) {
    if (!n.tags.includes('span') || (n.parent && n.parent.type === 'group')) continue;
    let best = null;
    const fh = fhOf(n);
    for (const e of model.edges) {
      const other = e.a === n.id ? e.b : e.b === n.id ? e.a : null;
      if (!other) continue;
      const g = groupOf(other);
      if (!g || (g.axis === 'v') !== fh) continue;
      const first = g.items[0], last = g.items[g.items.length - 1];
      const ext = fh ? (last.ry + last.h) - first.ry : (last.rx + last.w) - first.rx;
      // size to the stack this node feeds (links that leave it) when there is one, so those links run
      // straight; a stack that feeds it only counts when nothing is downstream
      const out = e.a === n.id;
      if (!best || (out && !best.out) || (out === best.out && ext > best.ext)) best = { g, ext, start: fh ? first.ry : first.rx, out };
    }
    if (!best) continue;
    if (fh) n.h = Math.max(n.h, Math.round(best.ext));
    else n.w = Math.max(n.w, Math.round(best.ext));
    n.span = best;
    n.ports = [];
  }

  equalNodes(true);

  // ---- ports where links leave a group
  const portBuckets = new Map();
  // links into one table row that look the same (style and the mark at that end) meet at one point with
  // one mark, as an ER diagram draws them; links that look different keep their own places on the row
  const looks = (e, end) => [e.dashed, (e.tags || []).filter(t => /^(ok|bad|muted)$/.test(t) || CARD_RE.test(t)).join(','), end === 's' ? e.start : e.end].join('|');
  const colLooks = new Map();
  for (const e of model.edges) for (const end of ['s', 't']) {
    const col = end === 's' ? e.aCol : e.bCol;
    if (col && !e.rail) {
      const key = `${end === 's' ? e.a : e.b}|${col}|${end}`;
      if (!colLooks.has(key)) colLooks.set(key, []);
      const L = colLooks.get(key), l = looks(e, end);
      if (!L.includes(l)) L.push(l);
    }
  }
  function addPort(e, end) {
    const id = end === 's' ? e.a : e.b;
    const g = groupOf(id);
    const sn = model.nodes.get(id);
    const colName = end === 's' ? e.aCol : e.bCol;
    if (!g && sn && sn.cols && colName) {
      // a link to a column leaves or enters the table level with that row
      const fh = fhOf(sn), { IN, OUT } = sidesFor(fh);
      // (a reference runs against the flow: it leaves its table by the incoming side and reaches the key's table by
      // the outgoing one)
      const side = isReference(e) ? (end === 's' ? IN : OUT) : end === 's' ? OUT : IN;
      const i = sn.cols.findIndex(c => c.name === colName);
      const key = `${id}|${colName}|${end}`, L = colLooks.get(key) || [], cnt = L.length || 1, k = L.indexOf(looks(e, end));
      const spread = cnt > 1 ? (k - (cnt - 1) / 2) * Math.min(6, 14 / (cnt - 1)) : 0;
      const along = fh ? sn.rowTop + i * sn.rowH + sn.rowH / 2 + spread : sn.w / 2 + spread;
      const pid = `P${e.i}${end}`;
      const p = { id: pid, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } };
      if (side === 'WEST') { p.x = 0; p.y = along; }
      if (side === 'EAST') { p.x = sn.w; p.y = along; }
      if (side === 'NORTH') { p.x = along; p.y = 0; }
      if (side === 'SOUTH') { p.x = along; p.y = sn.h; }
      sn.ports.push(p);
      return pid;
    }
    if (!g && sn && sn.span) {
      const fh = fhOf(sn), { IN, OUT } = sidesFor(fh);
      const otherId = end === 's' ? e.b : e.a;
      const om = model.nodes.get(otherId);
      const og = groupOf(otherId);
      const side = end === 's' ? OUT : IN;
      let along = (fh ? sn.h : sn.w) / 2;
      if (og && om && og === sn.span.g) {
        along = fh ? om.ry + om.h / 2 - sn.span.start : om.rx + om.w / 2 - sn.span.start;
      } else if (og && om && (og.axis === 'v') === fh && og.items.length > 1) {
        // another stack on the other side: spread its links in proportion, so they meet it nearly level
        const f = og.items[0], l = og.items[og.items.length - 1];
        const s0 = fh ? f.ry : f.rx, ext = fh ? l.ry + l.h - f.ry : l.rx + l.w - f.rx;
        const c = fh ? om.ry + om.h / 2 : om.rx + om.w / 2;
        along = (c - s0) / ext * (fh ? sn.h : sn.w);
      }
      const pid = `P${e.i}${end}`;
      const p = { id: pid, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } };
      if (side === 'WEST') { p.x = 0; p.y = along; }
      if (side === 'EAST') { p.x = sn.w; p.y = along; }
      if (side === 'NORTH') { p.x = along; p.y = 0; }
      if (side === 'SOUTH') { p.x = along; p.y = sn.h; }
      sn.ports.push(p);
      return pid;
    }
    if (!g && sn && sn.kind === 'junction') {
      const { IN, OUT } = sidesFor(!!sn.barV);
      const pid = `P${e.i}${end}`;
      sn.ports.push({ id: pid, width: 0, height: 0, layoutOptions: { 'elk.port.side': end === 's' ? OUT : IN } });
      return pid;
    }
    if (!g) return elkId(id);
    const n = model.nodes.get(id), i = g.idx.get(id), last = g.items.length - 1;
    const fh = fhOf(g), { IN, OUT, PIN, POUT } = sidesFor(fh);
    const rank = (g.axis === 'v') === fh; // stacked across the flow
    let side;
    if (rank) side = end === 's' ? OUT : IN;
    else if (end === 't') side = i === 0 ? IN : PIN;
    else side = i === last ? OUT : POUT;
    const pid = `P${e.i}${end}`;
    const key = id + '|' + side;
    if (!portBuckets.has(key)) portBuckets.set(key, { g, n, side, ports: [] });
    portBuckets.get(key).ports.push(pid);
    e.stub = e.stub || {};
    e.stub[end] = { node: n, side };
    return pid;
  }
  const elkEdges = [];
  for (const e of model.edges) {
    if (e.intra || e.rail) continue;
    const src = addPort(e, 's'), tgt = addPort(e, 't');
    e.srcBase = src; e.tgtBase = tgt;
    const ee = isReference(e) ? { id: 'E' + e.i, sources: [tgt], targets: [src] } : { id: 'E' + e.i, sources: [src], targets: [tgt] };
    if (e.align) ee.layoutOptions = { 'elk.layered.priority.straightness': '100' };
    if (e.lab) {
// ELK lesson: a label with empty text is never placed (it comes back at 0,0), so the real text is always passed.
// ELK lesson: in layered, an edge label becomes a dummy node with a layer of its own (wide gaps going right, tall
// going down); TAIL placement avoids the layer but the labels then overlap freely (tried and reverted).
      if (!besideLabel(e)) ee.labels = [elkLabel(e)];
    }
    elkEdges.push(ee);
  }
  for (const b of portBuckets.values()) {
    const { g, n, side, ports } = b;
    const horizSide = side === 'NORTH' || side === 'SOUTH';
    const extent = horizSide ? n.w : n.h;
    const center = horizSide ? n.rx + n.w / 2 : n.ry + n.h / 2;
    const step = Math.min(14, (extent - 12) / Math.max(1, ports.length - 1));
    ports.forEach((pid, k) => {
      const off = (k - (ports.length - 1) / 2) * step;
      const along = center + off;
      const p = { id: pid, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } };
      if (side === 'WEST') { p.x = 0; p.y = along; }
      if (side === 'EAST') { p.x = g.w; p.y = along; }
      if (side === 'NORTH') { p.x = along; p.y = 0; }
      if (side === 'SOUTH') { p.x = along; p.y = g.h; }
      g.ports.push(p);
    });
  }

  // ---- ELK graph
  function build(container) {
    const out = [];
    for (const it of container.items) {
      if (it.type === 'node') {
        const en = { id: it.id, width: it.w, height: it.h };
        if (it.span || (it.cols && it.ports && it.ports.length)) { en.ports = it.ports; en.layoutOptions = { 'elk.portConstraints': 'FIXED_POS' }; }
        if (it.kind === 'junction' && it.ports.length) { en.ports = it.ports; en.layoutOptions = { 'elk.portConstraints': 'FIXED_SIDE', 'elk.spacing.portPort': '14' }; }
        if (markIsland(it)) en.layoutOptions = { ...(en.layoutOptions || {}), 'elk.layered.layering.layerConstraint': 'LAST' };
        out.push(en);
      }
      else if ((it.type === 'frame' && FLAT) || it.type === 'lane') { out.push(...build(it)); }
      else if (it.type === 'frame') {
        out.push({
          id: 'F:' + it.id,
          layoutOptions: {
            'elk.padding': `[top=${it.title ? 34 : 18},left=18,bottom=18,right=18]`,
            'elk.nodeSize.constraints': 'MINIMUM_SIZE',
// ELK lesson: nodeSize.minimum on a compound node is not reliably kept for spacing: a frame widened for its title
// can overlap its neighbours, which fitFrames sorts out afterwards.
            'elk.nodeSize.minimum': `(${Math.ceil(it.titleW + 36)}, 60)`,
          },
          children: build(it),
        });
      } else if (it.type === 'group') {
        if (!it.items.length) continue;
        out.push({ id: 'G:' + it.id, width: it.w, height: it.h, ports: it.ports,
          layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } });
      }
    }
    return out;
  }
  const sp = v => String(Math.round(v * S));
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': model.direction,
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.edgeRouting': isDataModel(model) ? 'SPLINES' : 'ORTHOGONAL',
      ...(isDataModel(model) ? { 'elk.layered.edgeRouting.splines.mode': 'CONSERVATIVE' } : {}),
      'elk.padding': '[top=16,left=16,bottom=16,right=16]',
      'elk.spacing.nodeNode': sp(30),
      'elk.layered.spacing.nodeNodeBetweenLayers': sp(44),
      'elk.spacing.edgeNode': sp(18),
      'elk.spacing.edgeEdge': sp(14),
      'elk.layered.spacing.edgeNodeBetweenLayers': sp(14),
      'elk.layered.spacing.edgeEdgeBetweenLayers': sp(12),
      'elk.spacing.edgeLabel': '4',
      'elk.layered.edgeLabels.sideSelection': 'ALWAYS_UP',
      // a tree (an org chart, a hierarchy) puts each parent centred on its children
      ...(isTree(model) || model.balanced ? { 'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED' } : { 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX' }),
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      ...(CYC ? { 'elk.layered.cycleBreaking.strategy': CYC } : {}),
      'elk.layered.thoroughness': '30',
      'elk.layered.unnecessaryBendpoints': 'true',
      ...(isTree(model) ? {} : tunedOpts(model)),
    },
    children: build(model.root),
    edges: elkEdges,
  };
  // lanes: the boxes in reading order (ELK's model order breaks the loops there: a link back to an earlier step turns)
  if (model.swim) { const at = new Map(readingOrder(model).map((n, i) => [n.id, i])); graph.children.sort((a, b) => (at.get(a.id) ?? 1e9) - (at.get(b.id) ?? 1e9)); }
  const elk = new ELK();
  let res = HIER ? await hierLayout() : await elkLayout(model, elk, graph);
  if (!res) return null;
  // lanes: ELK is given each box in its lane's band, to route the links (place/placeLanes.mjs)
  let swim = null;
  if (model.swim && FLAT) {
    swim = laneGraph(model, graph, res, flowH);
    res = await elkLayout(model, elk, swim.graph);
    if (!res) return null;
  }

  // ---- read positions back
  const rm = { nodes: [], frames: [], edges: [], width: res.width, height: res.height, model };
  const abs = new Map();
  (function walk(list, ox, oy, depth) {
    for (const c of list || []) {
      const x = ox + c.x, y = oy + c.y;
      abs.set(c.id, { x, y, w: c.width, h: c.height });
      if (c.id.startsWith('F:')) rm.frames.push({ f: model.frames.get(c.id.slice(2)), x, y, w: c.width, h: c.height, depth });
      walk(c.children, x, y, depth + 1);
    }
  })(res.children, 0, 0, 0);
  for (const n of model.nodes.values()) {
    const g = n.parent.type === 'group' ? n.parent : null;
    if (g) {
      const ga = abs.get('G:' + g.id);
      if (!ga) continue;
      n.x = ga.x + n.rx; n.y = ga.y + n.ry;
    } else {
      const a = abs.get(n.id);
      if (!a) continue;
      n.x = a.x; n.y = a.y;
    }
    rm.nodes.push(n);
  }
  for (const g of model.groups) {
    const ga = abs.get('G:' + g.id);
    if (ga) { g.x = ga.x; g.y = ga.y; }
  }
  if (FLAT) (function fl(c, depth) { for (const it of c.items) if (it.type === 'frame') { rm.frames.push({ f: it, x: 0, y: 0, w: 0, h: 0, depth }); fl(it, depth + 1); } })(model.root, 0);
  rm.frames.sort((a, b) => a.depth - b.depth);

  const byId = new Map((res.edges || []).map(e => [e.id, e]));
  for (const e of model.edges) {
    let pts, lab = null, bez = null;
    if (e.intra) {
      ({ pts, lab } = intraRoute(e));
    } else {
      const r = byId.get('E' + e.i);
      if (!r || !r.sections || !r.sections.length) continue;
// ELK lesson: elk.json.shapeCoords ROOT does nothing in 0.9.3 (child coordinates stay relative to the parent), and
// edgeCoords ROOT is unreliable for edges ELK moves into a compound node: the edge's container field is used instead.
      const co = r.container && r.container !== 'root' ? abs.get(r.container) : { x: 0, y: 0 };
      const mv = p => ({ x: p.x + co.x, y: p.y + co.y });
      pts = [];
      for (const s of r.sections) {
        if (!pts.length) pts.push(mv(s.startPoint));
        pts.push(...(s.bendPoints || []).map(mv), mv(s.endPoint));
      }
      // a curve: ELK's points are its control points (three per piece), kept, and the route is the curve sampled
      if (isDataModel(model) && e.a !== e.b && !e.stub && pts.length >= 4 && (pts.length - 1) % 3 === 0) { bez = pts; pts = sampleBez(bez); }
      if (isReference(e)) { pts.reverse(); if (bez) bez.reverse(); }
      const viaPts = st => { const O = abs.get((st.T.type === 'lane' ? 'L:' : 'F:') + st.T.id); return [{ x: O.x + st.via.corner.x, y: O.y + st.via.corner.y }, { x: O.x + st.via.border.x, y: O.y + st.via.border.y }]; };
      if (e.stub && e.stub.s) pts.unshift(...(e.stub.s.via ? viaPts(e.stub.s).reverse() : [stubPoint(e.stub.s, pts[0])]));
      if (e.stub && e.stub.t) pts.push(...(e.stub.t.via ? viaPts(e.stub.t) : [stubPoint(e.stub.t, pts[pts.length - 1])]));
      if (e.lab && r.labels && r.labels[0] && !besideLabel(e)) {
        const L = r.labels[0];
        lab = { x: co.x + L.x + L.width / 2, y: co.y + L.y, anchor: 'middle' };
      } else if (besideLabel(e) && pts.length > 1) {
        // a short label going down: beside the longest upright stretch, right of it (placeLabels moves it if taken)
        let best = null;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i], len = Math.abs(b.y - a.y);
          if (Math.abs(a.x - b.x) < 0.5 && (!best || len > best.len)) best = { len, x: a.x, y: (a.y + b.y) / 2 };
        }
        const a = pts[0], b = pts[pts.length - 1];
        lab = best ? { x: best.x + 6, y: best.y - e.lab.h / 2, anchor: 'start' } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 4 - e.lab.h, anchor: 'middle' };
      }
      const self = e.a === e.b && model.nodes.get(e.a);
      if (self && !e.stub) {
        // ELK's self-loops hug the box; draw a roomier loop on the side ELK chose
        const n = self, mx = pts.reduce((t, p) => t + p.x, 0) / pts.length, my = pts.reduce((t, p) => t + p.y, 0) / pts.length;
        const cx = n.x + n.w / 2, cy = n.y + n.h / 2, R = 30, half = Math.min(10, n.h / 3);
        const side = mx < n.x ? 'W' : mx > n.x + n.w ? 'E' : my < n.y ? 'N' : 'S';
        if (side === 'W') { pts = [{ x: n.x, y: cy - half }, { x: n.x - R, y: cy - half }, { x: n.x - R, y: cy + half }, { x: n.x, y: cy + half }]; if (e.lab) lab = { x: n.x - R - 6, y: cy - e.lab.h / 2, anchor: 'end' }; }
        if (side === 'E') { pts = [{ x: n.x + n.w, y: cy - half }, { x: n.x + n.w + R, y: cy - half }, { x: n.x + n.w + R, y: cy + half }, { x: n.x + n.w, y: cy + half }]; if (e.lab) lab = { x: n.x + n.w + R + 6, y: cy - e.lab.h / 2, anchor: 'start' }; }
        if (side === 'N') { pts = [{ x: cx - 12, y: n.y }, { x: cx - 12, y: n.y - R }, { x: cx + 12, y: n.y - R }, { x: cx + 12, y: n.y }]; if (e.lab) lab = { x: cx, y: n.y - R - 4 - e.lab.h, anchor: 'middle' }; }
        if (side === 'S') { pts = [{ x: cx - 12, y: n.y + n.h }, { x: cx - 12, y: n.y + n.h + R }, { x: cx + 12, y: n.y + n.h + R }, { x: cx + 12, y: n.y + n.h }]; if (e.lab) lab = { x: cx, y: n.y + n.h + R + 4, anchor: 'middle' }; }
      }
    }
    rm.edges.push(bez ? { e, pts, lab, bez } : { e, pts, lab });
  }
  compactBridges(rm, model, flowH);
  if (!HIER) straightenSpans(rm, model, flowH);
  alignRows(rm, model, HIER);
  fitFrames(rm, model, flowH);
  if (swim) { const back = placeLanes(rm, swim, flowH); if (back.size) rerouteBlocked(rm, back); }
  sameSizeFrames(rm, model);
  placeRails(rm, model, flowH);
  // a strip folded into rows reads like lines of text (the score reads it so)
  rm.folded = !!WRAP;
  return rm;

  // ---- per-frame layout (see docs/dev/architecture.md). Frames are laid out bottom-up, each by
  // its own ELK run; a finished frame is an opaque node with fixed ports in its parent's run.
  // The result is returned in the shape of one hierarchical ELK result, so the read-back above
  // is shared. Returns null when a link cannot reach its member in a straight line.
  async function hierLayout() {
    const effPar = c => c.parent;
    // containers: frames, and lanes (a row or column holding frames), which draw nothing
    const isBox = p => p.type === 'frame' || p.type === 'lane';
    const prefix = c => c.type === 'lane' ? 'L:' : 'F:';
    const chainOf = n => { const a = []; for (let p = effPar(n); p; p = p.parent) if (isBox(p)) a.unshift(p); return a; };
    const frames = [];
    (function coll(c) { for (const it of c.items) if (isBox(it)) { coll(it); frames.push(it); } })(model.root);
    const frameById = new Map(frames.map(f => [prefix(f) + f.id, f]));
    const dirOf = Fr => Fr && Fr.type === 'lane' ? Fr.axis === 'h' : flowH;
    const chains = new Map([...model.nodes.values()].map(n => [n, chainOf(n)]));
    const lay = new Map();
    const byL = new Map();
    // a link may end on a zone: its chain is the zone's own boxes, then the zone
    const chainEnd = id => model.nodes.has(id) ? chains.get(model.nodes.get(id)) : [...chainOf(model.frames.get(id)), model.frames.get(id)];
    // a zone end stands for the zone's box: its id and, once the zone is laid out, its size
    const zoneEnd = new Map();
    const endOf = id => {
      if (model.nodes.has(id)) return model.nodes.get(id);
      if (!zoneEnd.has(id)) { const F = model.frames.get(id); zoneEnd.set(id, { id, type: 'frame', zone: F, parent: F.parent, get w() { return lay.get(F).w; }, get h() { return lay.get(F).h; } }); }
      return zoneEnd.get(id);
    };
    for (const e of model.edges) {
      if (e.intra || e.rail) continue;
      const ca = chainEnd(e.a), cb = chainEnd(e.b);
      let k = 0;
      while (k < ca.length && k < cb.length && ca[k] === cb[k]) k++;
      e.h = { sa: ca[k] || null, sb: cb[k] || null };
      const key = k ? ca[k - 1] : null;
      if (!byL.has(key)) byL.set(key, []);
      byL.get(key).push(e);
    }
    const idOf = c => c.type === 'node' ? c.id : c.type === 'group' ? 'G:' + c.id : prefix(c) + c.id;
    function relPos(Fr, n) {
      let c = n;
      while (effPar(c) !== Fr) c = effPar(c);
      const q = lay.get(Fr).pos.get(idOf(c));
      if (c.type === 'node') return { x: q.x, y: q.y };
      if (c.type === 'group') return { x: q.x + n.rx, y: q.y + n.ry };
      if (c === n || (n.zone && c === n.zone)) return { x: q.x, y: q.y };
      const r = relPos(c, n);
      return { x: q.x + r.x, y: q.y + r.y };
    }
    const sp2 = v => String(Math.round(v * S));
    const baseOpts = (pad, dirH) => ({
      // (ELK lesson: the order of these options changes some layouts, so the routing keeps its place and a data
      // model's spline mode comes after)
      'elk.algorithm': 'layered', 'elk.direction': dirH ? 'RIGHT' : 'DOWN', 'elk.edgeRouting': isDataModel(model) ? 'SPLINES' : 'ORTHOGONAL',
      ...(isDataModel(model) ? { 'elk.layered.edgeRouting.splines.mode': 'CONSERVATIVE' } : {}),
      'elk.padding': pad,
      'elk.spacing.nodeNode': sp2(30), 'elk.layered.spacing.nodeNodeBetweenLayers': sp2(44),
      'elk.spacing.edgeNode': sp2(18), 'elk.spacing.edgeEdge': sp2(14),
      'elk.layered.spacing.edgeNodeBetweenLayers': sp2(14), 'elk.layered.spacing.edgeEdgeBetweenLayers': sp2(12),
      'elk.spacing.edgeLabel': '4', 'elk.layered.edgeLabels.sideSelection': 'ALWAYS_UP',
      ...(model.balanced ? { 'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED' } : { 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX' }),
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      ...(CYC ? { 'elk.layered.cycleBreaking.strategy': CYC } : {}),
      'elk.layered.thoroughness': '30', 'elk.layered.unnecessaryBendpoints': 'true',
      ...tunedOpts(model),
    });
    // a port on frame T where link e reaches member m: a straight, unobstructed line to m
    function portFor(T, e, end, m, reqs, dirH) {
      const { IN: IN_, OUT: OUT_ } = sidesFor(dirH);
      const rects = [];
      for (const [n, ch] of chains) if (n !== m && ch.includes(T)) { const r = relPos(T, n); rects.push({ x: r.x, y: r.y, w: n.w, h: n.h }); }
      const mp = relPos(T, m), W = lay.get(T).w;
      let cx = mp.x + m.w / 2, cy = mp.y + m.h / 2;
      // a link to a table column has its place on the table: level with that row, on the side the port is on
      const colPort = m.cols && m.ports && m.ports.find(q => q.id === `P${e.i}${end}`);
      if (colPort) { if (dirH) cy = mp.y + colPort.y; else cx = mp.x + colPort.x; }
      const cross = dirH ? ['NORTH', 'SOUTH'] : ['WEST', 'EAST'];
      if ((dirH ? cy : cx) > (dirH ? lay.get(T).h : W) / 2) cross.reverse();
      const sides = colPort ? [end === 's' ? OUT_ : IN_] : [end === 's' ? OUT_ : IN_, ...cross];
      const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      for (const side of sides) {
        let ray;
        if (side === 'WEST') ray = { x: 0, y: cy - 8, w: mp.x, h: 16 };
        else if (side === 'EAST') ray = { x: mp.x + m.w, y: cy - 8, w: W, h: 16 };
        else if (side === 'NORTH') ray = { x: cx - 8, y: 0, w: 16, h: mp.y };
        else ray = { x: cx - 8, y: mp.y + m.h, w: 16, h: lay.get(T).h };
        if (rects.some(r => hit(ray, r))) continue;
        const rq = { T, e, end, m, side, mp };
        reqs.push(rq);
        return rq;
      }
      // blocked: run along the frame's inner margin instead, then turn into the member's side
      const Lt = lay.get(T);
      const Wa = dirH ? Lt.w : Lt.h, Ca = dirH ? Lt.h : Lt.w;
      const pt = (a, c) => dirH ? { x: a, y: c } : { x: c, y: a };
      const ma0 = dirH ? mp.x : mp.y, ma1 = ma0 + (dirH ? m.w : m.h), c0 = dirH ? cy : cx;
      // first: out of the member's top or bottom (left or right in a flow down), along the zone's inner margin, and
      // out through the side facing the link, so what it reaches outside stays beside the zone, not above it
      if (!colPort) {
        const fm = (ma0 + ma1) / 2, exitA = end === 's' ? Wa : 0, side = end === 's' ? OUT_ : IN_;
        const memLo = dirH ? mp.y : mp.x, memHi = memLo + (dirH ? m.h : m.w);
        // (14px inside the border: closer, the link would read as running along it)
        for (const cm of (c0 < Ca / 2 ? [14, Ca - 14] : [Ca - 14, 14])) {
          if (cm > memLo - 6 && cm < memHi + 6) continue;
          const edgeC = cm < memLo ? memLo : memHi;
          const segA = dirH ? { x: fm - 5, y: Math.min(cm, edgeC), w: 10, h: Math.abs(edgeC - cm) } : { x: Math.min(cm, edgeC), y: fm - 5, w: Math.abs(edgeC - cm), h: 10 };
          const f0 = Math.min(fm, exitA), f1 = Math.max(fm, exitA);
          const segB = dirH ? { x: f0, y: cm - 5, w: f1 - f0, h: 10 } : { x: cm - 5, y: f0, w: 10, h: f1 - f0 };
          if (rects.some(r => hit(segA, r) || hit(segB, r))) continue;
          const rq = { T, e, end, m, side, mp, fixed: pt(exitA, cm), via: { corner: pt(fm, cm), border: pt(fm, edgeC) } };
          reqs.push(rq);
          return rq;
        }
      }
      // (out of a zone at the top level, only the margin on the side the link goes: the other sends it back against
      // the flow, out of a corner of the zone, and what it reaches is placed level with that corner)
      const margins = end === 's' ? (T.parent && T.parent.parent ? ['far', 'near'] : ['far']) : ['near', 'far'];
      for (const margin of margins) {
        const a = margin === 'near' ? 9 : Wa - 9;
        if (a > ma0 - 6 && a < ma1 + 6) continue;
        for (const side of cross) {
          const first = side === 'NORTH' || side === 'WEST';
          const cb = first ? 0 : Ca;
          const seg1 = dirH ? { x: a - 5, y: Math.min(cb, c0), w: 10, h: Math.abs(c0 - cb) } : { x: Math.min(cb, c0), y: a - 5, w: Math.abs(c0 - cb), h: 10 };
          const f0 = Math.min(a, margin === 'near' ? ma0 : ma1), f1 = Math.max(a, margin === 'near' ? ma0 : ma1);
          const seg2 = dirH ? { x: f0, y: c0 - 8, w: f1 - f0, h: 16 } : { x: c0 - 8, y: f0, w: 16, h: f1 - f0 };
          if (rects.some(r => hit(seg1, r) || hit(seg2, r))) continue;
          const rq = { T, e, end, m, side, mp, fixed: pt(a, cb), via: { corner: pt(a, c0), border: pt(margin === 'near' ? ma0 : ma1, c0) } };
          reqs.push(rq);
          return rq;
        }
      }
      // last resort: the side facing the link, even though a member is in the way; the router takes the link
      // round it afterwards, as it does any blocked link, instead of giving up on the rows and columns
      const rq = { T, e, end, m, side: sides[0], mp };
      reqs.push(rq);
      return rq;
    }
    async function layoutFrame(Fr) {
      const items = Fr ? Fr.items : model.root.items;
      const dirH = dirOf(Fr);
      const reqs = [];
      const edgeEnds = [];
      const zonePorts = [];     // ports where a link ends on a zone itself
      for (const e of byL.get(Fr || null) || []) {
        const ends = {};
        for (const end of ['s', 't']) {
          const T = end === 's' ? e.h.sa : e.h.sb;
          const m = endOf(end === 's' ? e.a : e.b);
          if (!T) { ends[end] = end === 's' ? e.srcBase : e.tgtBase; continue; }
          // the link ends on this zone itself: a port in the middle of its side facing the link
          if (m.zone === T) {
            const { IN: IN_, OUT: OUT_ } = sidesFor(dirH);
            const side = end === 's' ? OUT_ : IN_, L = lay.get(T);
            const pid = `P${e.i}${end}`;
            const p = { id: pid, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } };
            if (side === 'WEST') { p.x = 0; p.y = L.h / 2; } else if (side === 'EAST') { p.x = L.w; p.y = L.h / 2; } else if (side === 'NORTH') { p.x = L.w / 2; p.y = 0; } else { p.x = L.w / 2; p.y = L.h; }
            zonePorts.push([T, p]);
            ends[end] = pid;
            continue;
          }
          const rq = portFor(T, e, end, m, reqs, dirH);
          if (!rq) { if (typeof process !== 'undefined' && process.env && process.env.TRACE_DEBUG) console.error('no port', e.a, '->', e.b, 'at', T.id); return null; }
          rq.pid = `P${e.i}${end}`;
          ends[end] = rq.pid;
          e.stub = e.stub || {};
          e.stub[end] = { node: m, side: rq.side, T: rq.via ? rq.T : null, via: rq.via };
        }
        edgeEnds.push([e, ends]);
      }
      // spread links that reach the same member from the same side
      const buckets = new Map();
      for (const rq of reqs) { const k = rq.T.id + '|' + rq.side + '|' + rq.m.id + (rq.via ? '|via' : ''); (buckets.get(k) || buckets.set(k, []).get(k)).push(rq); }
      const eports = new Map();
      for (const [T, p] of zonePorts) { if (!eports.has(T)) eports.set(T, []); eports.get(T).push(p); }
      for (const list of buckets.values()) {
        list.forEach((rq, i) => {
          const horiz = rq.side === 'NORTH' || rq.side === 'SOUTH';
          const ext = horiz ? rq.m.w : rq.m.h;
          const step = Math.min(12, (ext - 10) / Math.max(1, list.length - 1));
          const off = (i - (list.length - 1) / 2) * step;
          const T = rq.T, L = lay.get(T);
          const p = { id: rq.pid, width: 0, height: 0, layoutOptions: { 'elk.port.side': rq.side } };
          if (rq.fixed) { p.x = rq.fixed.x; p.y = rq.fixed.y; if (!eports.has(T)) eports.set(T, []); eports.get(T).push(p); return; }
          // a [span] node has its own attachment point for each link (level with the member of the stack
          // on the other end); the port on the frame lines up with it so the link runs straight
          const sp = rq.m.ports && rq.m.ports.find(q => q.id === rq.pid);
          const alongX = sp ? rq.mp.x + sp.x : rq.mp.x + rq.m.w / 2 + off;
          const alongY = sp ? rq.mp.y + sp.y : rq.mp.y + rq.m.h / 2 + off;
          if (rq.side === 'WEST') { p.x = 0; p.y = alongY; }
          if (rq.side === 'EAST') { p.x = L.w; p.y = alongY; }
          if (rq.side === 'NORTH') { p.x = alongX; p.y = 0; }
          if (rq.side === 'SOUTH') { p.x = alongX; p.y = L.h; }
          if (!eports.has(T)) eports.set(T, []);
          eports.get(T).push(p);
        });
      }
      const children = [];
      // (a [bridge] stays inside its frame's run; fitFrames later moves the frame border to its centre)
      const here = items.slice();
      const isLane = Fr && Fr.type === 'lane';
      for (const it of here) {
        const part = isLane ? { 'elk.partitioning.partition': String(items.indexOf(it)) } : {};
        if (it.type === 'node') {
          const en = { id: it.id, width: it.w, height: it.h };
          const fixed = it.span || (it.cols && it.ports && it.ports.length);
          const bar = it.kind === 'junction' && it.ports.length;
          en.layoutOptions = { ...part, ...(fixed ? { 'elk.portConstraints': 'FIXED_POS' } : {}), ...(bar ? { 'elk.portConstraints': 'FIXED_SIDE', 'elk.spacing.portPort': '14' } : {}), ...(markIsland(it) && !isLane ? { 'elk.layered.layering.layerConstraint': 'LAST' } : {}),
            ...(it.junction && !isLane ? { 'elk.layered.layering.layerConstraint': it.junction === 'last' ? 'LAST' : 'FIRST' } : {}),
            ...(!isLane && bridgeFirst(it, model) ? { 'elk.layered.layering.layerConstraint': 'FIRST' } : {}) };
          if (fixed || bar) en.ports = it.ports;
          children.push(en);
        } else if (it.type === 'group') {
          if (it.items.length) children.push({ id: 'G:' + it.id, width: it.w, height: it.h, ports: it.ports, layoutOptions: { ...part, 'elk.portConstraints': 'FIXED_POS', ...(!isLane && bridgeFirst(it, model) ? { 'elk.layered.layering.layerConstraint': 'FIRST' } : {}) } });
        } else if (isBox(it)) {
          const L = lay.get(it);
          children.push({ id: prefix(it) + it.id, width: L.w, height: L.h, ports: eports.get(it) || [], layoutOptions: { ...part, 'elk.portConstraints': 'FIXED_POS' } });
        }
      }
      const edges = edgeEnds.map(([e, ends]) => {
        const ee = isReference(e) ? { id: 'E' + e.i, sources: [ends.t], targets: [ends.s] } : { id: 'E' + e.i, sources: [ends.s], targets: [ends.t] };
        if (e.align) ee.layoutOptions = { 'elk.layered.priority.straightness': '100' };
        if (e.lab && !besideLabel(e)) ee.labels = [elkLabel(e)];
        return ee;
      });
      const pad = isLane ? '[top=0,left=0,bottom=0,right=0]' : Fr ? `[top=${Fr.title ? 34 : 18},left=18,bottom=18,right=18]` : '[top=16,left=16,bottom=16,right=16]';
      const opts = baseOpts(pad, dirH);
      // ELK lesson: unlinked parts of a graph are packed one under the other whatever the direction, which is across
      // the flow going right but along it going down (four unlinked stores in a zone came out as a column). Going
      // down they can stay in one graph, so each starts in the first layer, side by side (layout() tries both). Not
      // in a side zone: its members stand along the flow, each level with what it serves.
      if (!dirH && model.partsAcross && !(Fr && Fr.side)) opts['elk.separateConnectedComponents'] = 'false';
      if (!Fr && WRAP) {
        // fold a long chain of layers into rows; the long return links are the price
        opts['elk.layered.wrapping.strategy'] = 'MULTI_EDGE';
        opts['elk.aspectRatio'] = '2';
      }
      if (isLane) {
        opts['elk.partitioning.activate'] = 'true';
        // a lane is a grid, not a flow diagram: line its children up instead of sliding them to straighten links
        opts['elk.layered.nodePlacement.strategy'] = LANEP || 'SIMPLE';
        opts['elk.separateConnectedComponents'] = 'false'; // unlinked children still follow the lane's order
      }
      const r = await elkLayout(model, elk, { id: Fr ? prefix(Fr) + Fr.id : 'root', layoutOptions: opts, children, edges });
      // (not the rows that side zones are built from: spanSides places those zones level with what they serve)
      // the main flow beside side zones lines its zones up only when they are written the same size (same-width
      // edge core access): otherwise each keeps the centring ELK gave it, as without side zones
      const sameSized = Fr && Fr.id === '_main' && model.sameSize.some(ss => ss.axis === (dirH ? 'h' : 'w') && r.children.filter(c => ss.ids.some(id => c.id === 'F:' + id)).length >= 2);
      if (isLane && (!/^_(side|fold|main)/.test(String(Fr.id)) || sameSized)) { if (dirH) alignRowTops(r, children); else alignColumnLefts(r, children); }
      else if (!isLane) { if (dirH) alignLayerLefts(r, children); else alignLayerTops(r, children); }
      if (isLane && /^_side/.test(String(Fr.id))) { if (dirH) keepSidesAlongMain(r, children); else mirrored(r, children, () => keepSidesAlongMain(r, children)); }
      const minW = Fr && !isLane ? Math.ceil(Fr.titleW + 36) : 0;
      const w = Math.max(r.width, minW), dx = (w - r.width) / 2;
      const pos = new Map(r.children.map(c => [c.id, { x: c.x + dx, y: c.y }]));
      lay.set(Fr || null, { res: r, w, h: r.height, dx, pos });
      return true;
    }
    // a row of zones shares its top: ELK's layered placement slides each one up or down to straighten links,
    // which leaves zones side by side at different heights. Every zone goes to the top of the row, and the
    // links between them are drawn again as plain orthogonal routes (the router later takes any blocked one round)
    function alignRowTops(r, children, framesOnly, only, given) {
      // zones only: a node in the row keeps the place ELK gave it, level with what it links to (in a column,
      // only frames: rows and columns stacked in a column keep their own centring). given: the moves, already chosen
      const zones = r.children.filter(c => (framesOnly ? /^F:/ : /^[FL]:/).test(c.id) && (!only || only.has(c.id)));
      if (!given && zones.length < 2) return;
      const top = given ? Math.min(...r.children.map(c => c.y + (given.get(c.id) || 0))) : Math.min(...zones.map(c => c.y));
      const dy = given ? new Map(r.children.map(c => [c.id, given.get(c.id) || 0])) : new Map(r.children.map(c => [c.id, zones.includes(c) ? top - c.y : 0]));
      if ([...dy.values()].every(v => Math.abs(v) < 0.5)) return;
      const owner = new Map(), side = new Map();
      for (const c of children) { owner.set(c.id, c.id); for (const q of c.ports || []) { owner.set(q.id, c.id); side.set(q.id, (q.layoutOptions || {})['elk.port.side']); } }
      for (const c of r.children) c.y += dy.get(c.id);
      for (const ed of r.edges || []) {
        const secs = ed.sections || [];
        if (!secs.length) continue;
        const ds = dy.get(owner.get(ed.sources[0])) || 0, dt = dy.get(owner.get(ed.targets[0])) || 0;
        const a = { x: secs[0].startPoint.x, y: secs[0].startPoint.y + ds }, b = { x: secs[secs.length - 1].endPoint.x, y: secs[secs.length - 1].endPoint.y + dt };
        const hs = !/NORTH|SOUTH/.test(side.get(ed.sources[0]) || ''), ht = !/NORTH|SOUTH/.test(side.get(ed.targets[0]) || '');
        let mid;
        if (Math.abs(a.y - b.y) < 0.5 || Math.abs(a.x - b.x) < 0.5) mid = [];
        else if (hs && ht) {
          // a zone in between: out into the gap beside the source, over the row, down the gap beside the target
          const sc = r.children.find(c => c.id === owner.get(ed.sources[0])), tc = r.children.find(c => c.id === owner.get(ed.targets[0]));
          const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
          const between = r.children.filter(c => c !== sc && c !== tc && c.x < hi && c.x + c.width > lo);
          if (sc && tc && between.length) {
            const gapBeside = (c, right) => {
              const edge = right ? c.x + c.width : c.x;
              const nb = r.children.filter(o => o !== c && (right ? o.x >= edge - 0.5 : o.x + o.width <= edge + 0.5));
              // the last in the row has no neighbour on that side: the route goes out as far as it goes over the row
              if (!nb.length) return right ? edge + 14 : edge - 14;
              const near = right ? Math.min(...nb.map(o => o.x)) : Math.max(...nb.map(o => o.x + o.width));
              return (edge + near) / 2;
            };
            const fwd = b.x > a.x, gy = top - 14;
            const g1 = gapBeside(sc, fwd), g2 = gapBeside(tc, !fwd);
            mid = [{ x: g1, y: a.y }, { x: g1, y: gy }, { x: g2, y: gy }, { x: g2, y: b.y }];
          } else { const mx = (a.x + b.x) / 2; mid = [{ x: mx, y: a.y }, { x: mx, y: b.y }]; }
        }
        else if (hs) mid = [{ x: b.x, y: a.y }];
        else if (ht) mid = [{ x: a.x, y: b.y }];
        else { const my = (a.y + b.y) / 2; mid = [{ x: a.x, y: my }, { x: b.x, y: my }]; }
        ed.sections = [{ ...secs[0], startPoint: a, endPoint: b, bendPoints: mid }];
        for (const l of ed.labels || []) l.y += (ds + dt) / 2;
      }
      // the row is as tall as what it holds now: its children and the routes between them
      const ys = r.children.map(c => c.y + c.height);
      for (const ed of r.edges || []) for (const sc of ed.sections || []) ys.push(sc.startPoint.y, sc.endPoint.y, ...(sc.bendPoints || []).map(q => q.y));
      r.height = Math.max(...ys);
    }
    // a column of zones shares its left edge: the same as a row, on a mirrored copy (x and y swapped)
    // Zones that ELK put side by side in one layer of a zone (or of the drawing) share their top, as in a written
    // row: groups of zones whose spans along the flow overlap. A zone moves only if it then touches nothing.
    function alignLayerTops(r, children) {
      const zs = r.children.filter(c => /^F:/.test(c.id)).sort((a, b) => a.y - b.y);
      const groups = [];
      for (const z of zs) { const g = groups.find(g => g.some(o => z.y < o.y + o.height && o.y < z.y + z.height)); if (g) g.push(z); else groups.push([z]); }
      for (const g of groups) {
        if (g.length < 2) continue;
        const top = Math.min(...g.map(c => c.y));
        // the room a zone moves through (from its place up to the common top) must be empty
        const ok = new Set(g.filter(z => z.y - top < 0.5 || !r.children.some(o => o !== z && o.x < z.x + z.width + 10 && z.x - 10 < o.x + o.width && o.y < z.y && o.y + o.height > top - 10)).map(z => z.id));
        if (ok.size >= 2) alignRowTops(r, children, true, ok);
      }
    }
    function alignLayerLefts(r, children) { mirrored(r, children, () => alignLayerTops(r, children)); }
    // The row that holds the main flow and its side zones: ELK slides a side zone along to line its links' ports up
    // with the main flow's, which can leave it past the main flow's end (level with nothing). It slides back inside.
    function keepSidesAlongMain(r, children) {
      const main = r.children.find(c => c.id === 'L:_main');
      if (!main) return;
      const dy = new Map();
      for (const c of r.children) {
        if (c === main) continue;
        const over = c.y + c.height - (main.y + main.height);
        if (over > 0.5) dy.set(c.id, -Math.min(over, Math.max(0, c.y - main.y)));
      }
      if ([...dy.values()].some(v => Math.abs(v) > 0.5)) alignRowTops(r, children, false, null, dy);
    }
    function mirrored(r, children, fn) {
      const SW = { NORTH: 'WEST', WEST: 'NORTH', SOUTH: 'EAST', EAST: 'SOUTH' };
      const flip = q => { if (!q) return; const { x, y } = q; q.x = y; q.y = x; };
      const flipBox = b => { flip(b); if (b.width !== undefined) { const w = b.width; b.width = b.height; b.height = w; } };
      const flipAll = () => {
        for (const c of r.children) flipBox(c);
        for (const ed of r.edges || []) { for (const sc of ed.sections || []) { flip(sc.startPoint); flip(sc.endPoint); (sc.bendPoints || []).forEach(flip); } (ed.labels || []).forEach(flipBox); }
        const w = r.width; r.width = r.height; r.height = w;
      };
      const sides = children.map(c => (c.ports || []).map(q => { const o = q.layoutOptions || {}; const was = o['elk.port.side']; if (was) o['elk.port.side'] = SW[was]; return [o, was]; }));
      flipAll();
      fn();
      flipAll();
      for (const list of sides) for (const [o, was] of list) if (was) o['elk.port.side'] = was;
    }
    function alignColumnLefts(r, children) {
      const SW = { NORTH: 'WEST', WEST: 'NORTH', SOUTH: 'EAST', EAST: 'SOUTH' };
      const flip = q => { if (!q) return; const { x, y } = q; q.x = y; q.y = x; };
      const flipBox = b => { flip(b); if (b.width !== undefined) { const w = b.width; b.width = b.height; b.height = w; } };
      const flipAll = () => {
        for (const c of r.children) flipBox(c);
        for (const ed of r.edges || []) { for (const sc of ed.sections || []) { flip(sc.startPoint); flip(sc.endPoint); (sc.bendPoints || []).forEach(flip); } (ed.labels || []).forEach(flipBox); }
        const w = r.width; r.width = r.height; r.height = w;
      };
      const sides = children.map(c => (c.ports || []).map(q => { const o = q.layoutOptions || {}; const was = o['elk.port.side']; if (was) o['elk.port.side'] = SW[was]; return [o, was]; }));
      flipAll();
      alignRowTops(r, children, true);
      flipAll();
      for (const list of sides) for (const [o, was] of list) if (was) o['elk.port.side'] = was;
    }
    for (const Fr of frames) if (!(await layoutFrame(Fr))) return null;
    if (!(await layoutFrame(null))) return null;
    const synth = [];
    function assemble(Fr, ox, oy) {
      const L = lay.get(Fr || null), r = L.res;
      const kids = r.children.map(c => {
        const o = { id: c.id, x: c.x + L.dx, y: c.y, width: c.width, height: c.height };
        if (c.id.startsWith('F:') || c.id.startsWith('L:')) o.children = assemble(frameById.get(c.id), ox + o.x, oy + o.y);
        return o;
      });
      const mv = p => ({ x: p.x + ox + L.dx, y: p.y + oy });
      for (const ed of r.edges || []) {
        synth.push({
          id: ed.id, container: 'root',
          sections: (ed.sections || []).map(sc => ({ startPoint: mv(sc.startPoint), endPoint: mv(sc.endPoint), bendPoints: (sc.bendPoints || []).map(mv) })),
          labels: (ed.labels || []).map(l => ({ ...l, x: l.x + ox + L.dx, y: l.y + oy })),
        });
      }
      return kids;
    }
    const kids = assemble(null, 0, 0);
    const R = lay.get(null).res;
    return { id: 'root', width: R.width, height: R.height, children: kids, edges: synth };
  }

  function stubPoint(st, p) {
    let n = st.node;
    if (n.zone) { const a = abs.get('F:' + n.zone.id); n = { x: a.x, y: a.y, w: a.w, h: a.h }; }
    if (st.side === 'WEST') return { x: n.x, y: p.y };
    if (st.side === 'EAST') return { x: n.x + n.w, y: p.y };
    if (st.side === 'NORTH') return { x: p.x, y: n.y };
    return { x: p.x, y: n.y + n.h };
  }

  function intraRoute(e) {
    const g = e.ga, A = model.nodes.get(e.a), B = model.nodes.get(e.b);
    const i = g.idx.get(e.a), j = g.idx.get(e.b);
    const vert = g.axis === 'v';
    const twins = g.intra.filter(o => o !== e && Math.min(g.idx.get(o.a), g.idx.get(o.b)) === Math.min(i, j) && Math.max(g.idx.get(o.a), g.idx.get(o.b)) === Math.max(i, j));
    let off = 0;
    if (twins.length) off = (g.intra.filter(o => twins.includes(o) || o === e).indexOf(e) - twins.length / 2) * 14;
    if (i === j) {
      if (vert) {
        const x = A.x + A.w, y = A.y + A.h / 2;
        return { pts: [{ x, y: y - 8 }, { x: x + 26, y: y - 8 }, { x: x + 26, y: y + 8 }, { x, y: y + 8 }], lab: e.lab && { x: x + 32, y: y - e.lab.h / 2, anchor: 'start' } };
      }
      const x = A.x + A.w / 2, y = A.y;
      return { pts: [{ x: x - 10, y }, { x: x - 10, y: y - 24 }, { x: x + 10, y: y - 24 }, { x: x + 10, y }], lab: e.lab && { x, y: y - 28 - e.lab.h, anchor: 'middle' } };
    }
    if (Math.abs(i - j) === 1) {
      if (vert) {
        const x = A.x + A.w / 2 + off;
        const down = j > i;
        const y1 = down ? A.y + A.h : A.y, y2 = down ? B.y : B.y + B.h;
        return { pts: [{ x, y: y1 }, { x, y: y2 }], lab: e.lab && { x: x + 8, y: (y1 + y2) / 2 - e.lab.h / 2, anchor: 'start' } };
      }
      const y = A.y + A.h / 2 + off;
      const right = j > i;
      const x1 = right ? A.x + A.w : A.x, x2 = right ? B.x : B.x + B.w;
      return { pts: [{ x: x1, y }, { x: x2, y }], lab: e.lab && { x: (x1 + x2) / 2, y: y - 6 - e.lab.h, anchor: 'middle' } };
    }
    if (vert) {
      const lx = g.x + 10;
      const ya = A.y + A.h / 2, yb = B.y + B.h / 2;
      return { pts: [{ x: A.x, y: ya }, { x: lx, y: ya }, { x: lx, y: yb }, { x: B.x, y: yb }], lab: e.lab && { x: lx + 6, y: (ya + yb) / 2 - e.lab.h / 2, anchor: 'start' } };
    }
    const ly = g.y + g.h - 10;
    const xa = A.x + A.w / 2, xb = B.x + B.w / 2;
    return { pts: [{ x: xa, y: A.y + A.h }, { x: xa, y: ly }, { x: xb, y: ly }, { x: xb, y: B.y + B.h }], lab: e.lab && { x: (xa + xb) / 2, y: ly - 4 - e.lab.h, anchor: 'middle' } };
  }
}
export { layoutOnce };
