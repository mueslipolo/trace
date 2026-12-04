import { ARROWS, EDGE_TAGS, EDGE_TAG_SET, FRAME_TAGS, ID_RE, KINDS, NODE_TAGS, RAIL_SIDES, RAIL_TAGS, SIDE_FRAME_TAGS } from './tags.mjs';
import { iconHint, iconKnown, isLogoTag } from './assets.mjs';
import { COL_MARKS, FRAME_TAG_SET, NODE_TAG_SET, TraceError, firstColon, mermaidArrows, stripComment } from './parse-helpers.mjs';
import { richMarks } from './text.mjs';
import { TRACE_VERSION, applyTunedStructure, parseTuned } from './tuned.mjs';
import { HAND_FONTS } from './style.mjs';


function unquote(s) {
  s = s.trim();
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') return s.slice(1, -1);
  return s;
}

function takeTags(s, allowed, where) {
  const m = s.match(/\[([^\]]*)\]\s*$/);
  if (!m) return { rest: s, tags: [] };
  const tags = m[1].trim().split(/[\s,]+/).filter(Boolean);
  for (const t of tags) {
    if (!allowed.has(t)) throw new TraceError(allowed.hint ? allowed.hint(t) : `Unknown tag "${t}" on ${where}. Use: ${[...allowed].join(', ')}`);
  }
  return { rest: s.slice(0, m.index).trimEnd(), tags };
}

function labelTags(label, allowed) {
  // a trailing [ok bad] after the label also counts, if every word is a known tag
  const m = label.match(/\s*\[([^\]]*)\]\s*$/);
  if (!m) return { label, tags: [] };
  const tags = m[1].trim().split(/[\s,]+/).filter(Boolean);
  if (!tags.length || !tags.every(t => allowed.has(t))) return { label, tags: [] };
  return { label: label.slice(0, m.index).trim(), tags };
}

// a name or note written whole in quotes loses them: the way to write a # (which starts a comment after a space)
// or a | in a label, "Flex Mini #1"
function splitLabel(text) {
  const t = text.replace(/\\n/g, '\n');
  const uq = v => /^"[^"]*"$/.test(v) ? v.slice(1, -1) : v;
  const whole = t.trim();
  if (/^"[^"]*"$/.test(whole)) return { name: whole.slice(1, -1), note: '' };
  const i = t.indexOf('|');
  if (i < 0) return { name: uq(t.trim()), note: '' };
  return { name: uq(t.slice(0, i).trim()), note: uq(t.slice(i + 1).trim()) };
}

function parse(src) {
  const model = {
    direction: 'RIGHT', spacing: 1, gather: 5, parseNotes: [], annotations: [], noteStyle: 'auto', title: '', caption: [], titleBlock: [], titleBlockCorner: 'bottom-right', titlePlace: 'top-left', sheet: true, style: 'plain', marks: [],
    nodes: new Map(), frames: new Map(), rails: new Map(), groups: [], edges: [], keys: [], aligns: [], sameSize: [], events: [], mode: 'flow', errors: [],
  };
  const root = { type: 'root', id: '', items: [], parent: null };
  model.root = root;
  /** @type {any[]} */
  const stack = [root];
  let fcount = 0, gcount = 0;
  const cur = () => stack[stack.length - 1];

  function placeNode(n, container) {
    while (container.type === 'seqblock') container = container.parent;
    if (n.parent) {
      const i = n.parent.items.indexOf(n);
      if (i >= 0) n.parent.items.splice(i, 1);
    }
    n.parent = container;
    container.items.push(n);
  }

  function ensure(id, ln) {
    if (!ID_RE.test(id)) throw new TraceError(`"${id}" is not a valid name: use letters, digits and _ . -`);
    if (model.frames.has(id) || model.rails.has(id)) return;
    if (!model.nodes.has(id)) {
      const n = { type: 'node', id, kind: 'box', name: id, note: '', tags: [], parent: null, implicit: true, line: ln };
      model.nodes.set(id, n);
      placeNode(n, cur());
    }
  }

  let inTitleBlock = false;
  function handle(line, ln) {
    if (inTitleBlock) {
      // title-block { author: Yves ... }: free key: value lines, drawn with the title and caption in the title block,
      // in a corner of the sheet (bottom right unless the author names another)
      if (line === '}') { inTitleBlock = false; return; }
      const c = line.indexOf(':');
      if (c <= 0) throw new TraceError('A title-block line reads  key: value  (author: Yves, date: 2026-11-25, version: 1.2)');
      model.titleBlock.push({ key: line.slice(0, c).trim(), value: unquote(line.slice(c + 1).trim()) });
      return;
    }
    if (/^title-block\b/i.test(line)) {
      const tb = line.match(/^title-block(?:\s+(top|bottom)[-\s]?(left|right))?\s*\{$/i);
      if (!tb) inTitleBlock = true;
      if (!tb) throw new TraceError('A title-block opens with  title-block {  and sits bottom right; to choose its corner write  title-block top-right {  (or top-left, bottom-left, bottom-right)');
      if (stack.length > 1) throw new TraceError('A title-block goes at the top level, outside every block');
      if (tb[1]) model.titleBlockCorner = `${tb[1].toLowerCase()}-${tb[2].toLowerCase()}`;
      inTitleBlock = true;
      return;
    }
    if (line === '}') {
      if (stack.length === 1) throw new TraceError('There is no open block for this } to close');
      const closed = stack.pop();
      if (closed.type === 'seqblock') model.events.push({ type: 'blockEnd', block: closed, line: ln });
      return;
    }
    let m;
    const top = stack[stack.length - 1];
    if (top.type === 'tablebody' && line !== '}') {
      // a column: name [type words] [pk] [fk] [unique] [null]
      const words = line.split(/\s+/);
      const name = words[0];
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new TraceError(`"${name}" is not a column name: use letters, digits and _, as in  user_id uuid fk`);
      if (top.node.cols.some(c => c.name === name)) throw new TraceError(`The table "${top.node.id}" already has a column called "${name}"`);
      const marks = [], type = [];
      for (const w of words.slice(1)) { if (COL_MARKS.has(w.toLowerCase())) marks.push(w.toLowerCase()); else if (w.toLowerCase() === 'uq') marks.push('unique'); else type.push(w); }
      top.node.cols.push({ name, type: type.join(' '), marks: [...new Set(marks)] });
      return;
    }
    if (/^sequence$/i.test(line)) { model.mode = 'sequence'; return; }
    // journey: a user journey ("parcours utilisateur"), its steps numbered in the order of the main path
    if (/^journey$/i.test(line)) { model.journey = ln; return; }
    // tree: draw the hierarchy as an org chart (each parent centred over its children; stem, bar and drops)
    if (/^tree$/i.test(line)) { model.tree = ln || true; return; }
    if ((m = line.match(/^note\s+(over|left\s+of|right\s+of)\s+([^:]+?)\s*:\s*(.+)$/i))) {
      // note over a[, b] : text    note left of a : text    note right of a : text
      if (model.mode !== 'sequence') throw new TraceError('A note belongs to a sequence diagram: put the line  sequence  at the top');
      const where = m[1].toLowerCase().replace(/\s+/g, ' ');
      const ids = m[2].split(/[\s,]+/).filter(Boolean);
      if (ids.length < 1 || ids.length > (where === 'over' ? 2 : 1)) throw new TraceError(where === 'over' ? 'note over takes one or two participants: note over api, db : text' : `note ${where} takes one participant: note ${where} api : text`);
      for (const id of ids) ensure(id, ln);
      model.events.push({ type: 'note', where, ids, text: m[3].trim().replace(/\\n/g, '\n'), line: ln });
      return;
    }
    // notes on a flow diagram: note db : text, note api -> db : text, note pci : text (a zone), note : text (the
    // whole diagram); drawn in the margin, or numbered and listed under the drawing (notes margin|numbered|auto)
    if ((m = line.match(/^notes\s+(margin|numbered|auto)$/i))) { model.noteStyle = m[1].toLowerCase(); return; }
    if ((m = line.match(/^note\b\s*(.*?)\s*:\s*(.+)$/i))) {
      if (model.mode === 'sequence') throw new TraceError('In a sequence diagram a note says where it goes: note over api : text, note left of api : text');
      // a note may choose its own style, whatever the diagram's: note db [margin] : text, note [numbered] : text
      const sm = m[1].match(/^(.*?)\s*\[(margin|numbered)\]$/i);
      const target = (sm ? sm[1] : m[1]).trim(), text = m[2].trim().replace(/\\n/g, '\n');
      let t = null;
      if (target) {
        const parts = target.split(ARROWS).map(x => x.trim());
        if (parts.length === 3 && ID_RE.test(parts[0]) && ID_RE.test(parts[2])) t = { link: [parts[0], parts[2]] };
        else if (parts.length === 1 && ID_RE.test(target)) t = { id: target };
        else throw new TraceError('A note reads  note db : text  (a node or a zone),  note api -> db : text  (a link)  or  note : text  (the whole diagram)');
      }
      model.annotations.push({ target: t, text, line: ln, style: sm ? sm[2].toLowerCase() : null });
      return;
    }
    if ((m = line.match(/^(else|and)\b\s*(.*)$/i)) && stack[stack.length - 1].type === 'seqblock') {
      model.events.push({ type: 'divider', word: m[1].toLowerCase(), title: unquote(m[2]), block: stack[stack.length - 1], line: ln });
      return;
    }
    if ((m = line.match(/^direction\s+(\S+)$/i))) {
      const d = m[1].toLowerCase();
      model.directionSet = ln;
      if (['right', 'lr'].includes(d)) model.direction = 'RIGHT';
      else if (['down', 'td', 'tb'].includes(d)) model.direction = 'DOWN';
      else throw new TraceError('direction is right or down');
      return;
    }
    // gather 4: how many alike links into one node are drawn as one bus (or meet one line inside a zone);
    // 5 by default, gather off for never ([join] on a node still asks for it)
    if ((m = line.match(/^gather\s+(\S+)$/i))) {
      const v = m[1].toLowerCase();
      if (v === 'off') model.gather = Infinity;
      else if (/^\d+$/.test(v) && +v >= 2 && +v <= 50) model.gather = +v;
      else throw new TraceError('gather takes a number of links from 2 up, or off: gather 4');
      return;
    }
    if ((m = line.match(/^spacing\s+([\d.]+)$/i))) {
      model.spacing = Math.min(3, Math.max(0.5, parseFloat(m[1]) || 1));
      model.spacingSet = ln;
      return;
    }
    if ((m = line.match(/^tuned\b\s*(.*)$/i))) {
      model.tuned = parseTuned(m[1], ln);
      if (model.tuned.version && model.tuned.version !== TRACE_VERSION) model.parseNotes.push(`Line ${ln}: this tuned line was found by Trace ${model.tuned.version}, and this is Trace ${TRACE_VERSION}, which may draw the diagram differently: tune it again (npm run tune, or the playground's Tune button) for its clearest drawing.`);
      return;
    }
    // the title stands above the drawing, on the left (the owner, December 2026); title "Orders" top-center or
    // top-right moves it, title "Orders" block puts it (with its caption) in the title block
    if ((m = line.match(/^title\s+"([^"]*)"\s+(\S+)$/i))) {
      const place = m[2].toLowerCase();
      if (!['top-left', 'top-center', 'top-right', 'block'].includes(place)) throw new TraceError(`A title stands above the drawing on the left: write  title "${m[1]}" top-center  (or top-right, top-left), or  title "${m[1]}" block  to put it in the title block`);
      model.title = m[1]; model.titlePlace = place;
      return;
    }
    if ((m = line.match(/^title\s+(.+)$/i))) { model.title = unquote(m[1]); return; }
    if ((m = line.match(/^caption\s+(.+)$/i))) { model.caption.push(unquote(m[1])); return; }
    if (/^style\b/i.test(line)) {
      // the look of the whole drawing: plain (the default) or drawn by hand
      // style hand "Caveat": another of the hand fonts
      if (!(m = line.match(/^style\s+(hand|plain)(?:\s+(?:"([^"]+)"|(.+)))?$/i)) || (m[1].toLowerCase() === 'plain' && (m[2] || m[3])))
        throw new TraceError('Write  style hand  for a drawing that looks drawn by hand (or  style plain, the default); for another font, style hand "Caveat"');
      model.style = m[1].toLowerCase();
      const want = (m[2] || m[3] || '').trim();
      if (want) {
        const font = Object.keys(HAND_FONTS).find(f => f.toLowerCase() === want.toLowerCase());
        if (!font) throw new TraceError(`There is no hand font "${want}": write one of ${Object.keys(HAND_FONTS).map(f => `"${f}"`).join(', ')}`);
        model.handFont = font;
      }
      return;
    }
    if (/^sheet\b/i.test(line)) {
      // the sheet's border round the drawing: on unless the author writes  sheet off
      if (!(m = line.match(/^sheet\s+(on|off)$/i))) throw new TraceError('Write  sheet off  to draw without the border round the drawing (or  sheet on, the default)');
      model.sheet = m[1].toLowerCase() === 'on';
      return;
    }
    if ((m = line.match(/^same-(width|height)\s+(.+)$/i))) {
      // same-width a b c: make them as wide as the widest (nodes, or frames; not a mix)
      const ids = m[2].trim().split(/[\s,]+/).filter(Boolean);
      if (ids.length < 2) throw new TraceError(`same-${m[1].toLowerCase()} takes two or more names: same-${m[1].toLowerCase()} edge dmz app`);
      for (const id of ids) if (!ID_RE.test(id)) throw new TraceError(`"${id}" is not a valid name`);
      model.sameSize.push({ axis: m[1].toLowerCase() === 'width' ? 'w' : 'h', ids, line: ln });
      return;
    }
    if ((m = line.match(/^align\s+(.+)$/i))) {
      // align a b [c ...]: keep each pair level, by making the link between them straight
      const ids = m[1].trim().split(/[\s,]+/).filter(Boolean);
      if (ids.length < 2) throw new TraceError('align takes two or more nodes that are linked, one after the other: align topic consumer');
      for (const id of ids) if (!ID_RE.test(id)) throw new TraceError(`"${id}" is not a valid name`);
      for (let i = 1; i < ids.length; i++) model.aligns.push({ a: ids[i - 1], b: ids[i], line: ln });
      return;
    }
    if ((m = line.match(/^mark\s+([A-Za-z0-9_][\w.-]*)\s*(.*)$/i)) && !/^\s*(->|-->|<-|<->|--|:)/.test(m[2])) {
      // mark flagd [flag] "reads feature flags from Flagd": the links into flagd are not drawn; each node they
      // come from carries the icon instead, and the legend says what it means
      if (model.mode === 'sequence') throw new TraceError('A mark belongs to a flow diagram, not a sequence diagram');
      const mm = m[2].match(/^(?:\[([^\]]*)\])?\s*(?:"([^"]*)"|:\s*(.*))?\s*$/);
      if (!mm) throw new TraceError('A mark reads: mark flagd [flag] "reads feature flags from Flagd"');
      const icon = (mm[1] || '').trim() || null;
      if (icon && !iconKnown(icon)) throw new TraceError(`There is no icon called "${icon}"${iconHint(icon)}`);
      const text = (mm[2] !== undefined ? mm[2] : mm[3] || '').trim();
      if (!text) throw new TraceError(`A mark needs the words for the legend: mark ${m[1]}${icon ? ` [${icon}]` : ''} "reads feature flags from ${m[1]}"`);
      if (model.marks.some(k => k.id === m[1])) throw new TraceError(`"${m[1]}" is already marked: one mark line per node`);
      model.marks.push({ id: m[1], icon, text, line: ln });
      return;
    }
    if ((m = line.match(/^key\s+(.*)$/i))) {
      const c = firstColon(m[1]);
      if (c < 0) throw new TraceError('A key line reads: key <shape or arrow> [tags] : text');
      const { rest, tags } = takeTags(m[1].slice(0, c).trim(), new Set([...NODE_TAGS, ...EDGE_TAGS, ...FRAME_TAGS]), 'key');
      const shape = rest.trim();
      const ok = KINDS.has(shape) || ['->', '-->', '--', 'frame'].includes(shape);
      if (!ok) throw new TraceError(`A key shows a shape (${[...KINDS].join(', ')}, frame) or an arrow (->, -->)`);
      model.keys.push({ shape: shape === 'system' ? 'engine' : shape, tags, text: m[1].slice(c + 1).trim(), line: ln });
      return;
    }
    if (line.endsWith('{')) {
      const head = line.slice(0, -1).trim();
      const tb = head.match(/^table\b\s*(.*)$/i);
      if (tb) {
        if (model.mode === 'sequence') throw new TraceError('Tables belong to a flow diagram, not a sequence diagram');
        const parent0 = cur();
        if (parent0.type === 'group' || parent0.type === 'rail') throw new TraceError('A table goes in a frame or at the top level, not inside a row, column or rail');
        let { rest, tags } = takeTags(tb[1], NODE_TAG_SET, 'a table');
        let title = '';
        const qm = rest.match(/"([^"]*)"\s*$/);
        if (qm) { title = qm[1]; rest = rest.slice(0, qm.index).trim(); }
        const id = rest.trim();
        if (!id || !ID_RE.test(id)) throw new TraceError('A table needs a name: table orders {   (or table orders "Orders" {)');
        if (model.frames.has(id) || model.rails.has(id)) throw new TraceError(`"${id}" is already a frame or rail`);
        let icon = null;
        tags = tags.filter(t => { if (!NODE_TAGS.has(t) && t !== 'top' && t !== 'icon-top') { icon = t; return false; } return t !== 'top' && t !== 'icon-top'; });
        let n = model.nodes.get(id);
        if (n && !n.implicit) throw new TraceError(`There is already a node or table called "${id}"`);
        if (!n) { n = { type: 'node', id, kind: 'table', name: '', note: '', tags: [], parent: null, line: ln }; model.nodes.set(id, n); }
        Object.assign(n, { kind: 'table', name: title || id, cols: [], implicit: false, line: ln });
        n.tags = [...new Set(n.tags.concat(tags))];
        if (icon) n.icon = icon;
        placeNode(n, parent0);
        stack.push({ type: 'tablebody', node: n, parent: parent0 });
        return;
      }
      const sb = head.match(/^(loop|alt|opt|par)\b\s*(.*)$/i);
      if (sb) {
        if (model.mode !== 'sequence') throw new TraceError(`${sb[1].toLowerCase()} groups messages in a sequence diagram: put the line  sequence  at the top`);
        const blk = { type: 'seqblock', kind: sb[1].toLowerCase(), title: unquote(sb[2]), parent: cur(), line: ln };
        stack.push(blk);
        model.events.push({ type: 'blockStart', block: blk, line: ln });
        return;
      }
      if (model.mode === 'sequence') throw new TraceError('A sequence diagram has no frames, rows or columns: group messages with loop, alt, opt or par');
      const hm = head.match(/^(frame|column|row|rail|lane)\b\s*(.*)$/i);
      if (!hm) throw new TraceError('Only frame, column, row, rail and lane open a block with {');
      const kind = hm[1].toLowerCase();
      const parent = cur();
      if (parent.type === 'rail') throw new TraceError('A rail holds nodes only: they are what its links feed into');
      if (kind === 'rail') {
        // a rail runs along one edge of the whole diagram; the nodes inside it are where its links end
        if (parent.type !== 'root') throw new TraceError('A rail goes at the top level, along an edge of the whole diagram: put it outside every frame, row and column');
        let { rest, tags } = takeTags(hm[2], RAIL_TAGS, 'rail');
        let title = '';
        const qm = rest.match(/"([^"]*)"\s*$/);
        if (qm) { title = qm[1]; rest = rest.slice(0, qm.index).trim(); }
        const id = rest.trim();
        if (!id || !ID_RE.test(id)) throw new TraceError('A rail needs a name that links can use: rail logs "Logging" [bottom] {');
        if (model.rails.has(id) || model.frames.has(id)) throw new TraceError(`There is already a frame or rail called "${id}"`);
        const ex = model.nodes.get(id);
        if (ex) {
          if (!ex.implicit) throw new TraceError(`"${id}" is already a node; give the rail another name`);
          ex.parent.items.splice(ex.parent.items.indexOf(ex), 1);
          model.nodes.delete(id);
        }
        const sides = tags.filter(t => RAIL_SIDES.has(t));
        if (sides.length > 1) throw new TraceError('A rail runs along one side: top, bottom, left or right');
        const rl = { type: 'rail', id, title: title || id, side: sides[0] || null, tags: tags.filter(t => !RAIL_SIDES.has(t)), items: [], parent, line: ln };
        model.rails.set(id, rl);
        parent.items.push(rl);
        stack.push(rl);
        return;
      }
      if (kind === 'lane' && (parent.type !== 'root')) throw new TraceError('A lane runs the whole length of the diagram: put it at the top level, outside every frame, row and column');
      if (parent.type === 'frame' && parent.swim) throw new TraceError(`A lane holds steps only: put the ${kind} outside the lane "${parent.id}"`);
      if (parent.type === 'group') {
        // a row or column that holds frames or other blocks is a lane: it places them side by side or
        // one above the other, and draws nothing itself
        if (parent.title) throw new TraceError(`A ${parent.axis === 'v' ? 'column' : 'row'} that holds frames or other blocks has no title: put the title on a frame`);
        parent.type = 'lane';
        model.groups.splice(model.groups.indexOf(parent), 1);
      }
      if (kind === 'frame' || kind === 'lane') {
        let { rest, tags } = takeTags(hm[2], kind === 'lane' ? FRAME_TAGS : FRAME_TAG_SET, kind);
        let title = '';
        let qm = rest.match(/"([^"]*)"\s*$/);
        if (qm) { title = qm[1]; rest = rest.slice(0, qm.index).trim(); }
        else if (rest.includes(':')) {
          // the title written like a node's label: frame dmz: DMZ, 10.0.1.0/24 [orange] {  (tags before the colon too)
          const c = rest.indexOf(':');
          title = rest.slice(c + 1).trim();
          const left = takeTags(rest.slice(0, c).trim(), FRAME_TAG_SET, 'frame');
          rest = left.rest; tags = tags.concat(left.tags);
          qm = true;
        }
        const flogo = tags.find(t => !SIDE_FRAME_TAGS.has(t));
        tags = tags.filter(t => SIDE_FRAME_TAGS.has(t));
        let id = rest.trim();
        if (id && !ID_RE.test(id)) throw new TraceError(`"${id}" is not a valid frame name`);
        if (!id) id = '_frame' + (++fcount);
        if (model.frames.has(id)) throw new TraceError(`There is already a frame called "${id}"`);
        const ex = model.nodes.get(id);
        if (ex) {
          if (!ex.implicit) throw new TraceError(`"${id}" is already a node; give the frame another name`);
          ex.parent.items.splice(ex.parent.items.indexOf(ex), 1);
          model.nodes.delete(id);
        }
        // a title written "" means none; no title written shows the name
        const f = { type: 'frame', id, title: qm ? title : (id.startsWith('_') ? '' : id), tags, items: [], parent, line: ln };
        if (flogo) f.logo = flogo;
        // a lane: a band the whole length of the diagram, one per actor, the flow running across the lanes
        if (kind === 'lane') f.swim = true;
        model.frames.set(id, f);
        parent.items.push(f);
        stack.push(f);
      } else {
        const rest = hm[2].trim();
        let title = '';
        if (rest) {
          const qm = rest.match(/^"([^"]*)"$/);
          if (!qm) throw new TraceError(`A ${kind} takes an optional title in quotes: ${kind} "backends" {`);
          title = qm[1];
        }
        const g = { type: 'group', id: '_g' + (++gcount), axis: kind === 'column' ? 'v' : 'h', title, items: [], parent, line: ln };
        model.groups.push(g);
        parent.items.push(g);
        stack.push(g);
      }
      return;
    }

    const c = firstColon(line);
    let lhs = c < 0 ? line : line.slice(0, c);
    let label = c < 0 ? null : line.slice(c + 1).trim();

    if (ARROWS.test(lhs)) {
      let { rest, tags } = takeTags(lhs.trim(), EDGE_TAG_SET, 'a link');
      if (label) { const lt = labelTags(label, EDGE_TAG_SET); label = lt.label; tags = tags.concat(lt.tags); }
      // a -> b : one -> c is one link labelled "one -> c": most likely a chain written with its label in the middle
      if (label && !/^"[^"]*"$/.test(label) && /\s(->|-->|<-|<--|<->)\s/.test(label)) model.parseNotes.push(`Line ${ln}: the label of this link contains an arrow, so it is one link labelled "${label}". To label each step of a chain, write one link per line (a -> b : one, then b -> c : two); to keep the arrow in the label, put the label in quotes.`);
      const parts = rest.split(ARROWS).map(s => s.trim());
      if (parts.length < 3 || parts.length % 2 === 0 || parts.some((p, i) => i % 2 === 0 && !p)) {
        throw new TraceError('A link reads: a -> b : label   (also -->, <-, <->, --)');
      }
      for (let i = 0; i < parts.length; i += 2) ensure(parts[i], ln);
      // a label in three parts names the two ends too: start | middle | end (a label in quotes keeps its |)
      let ends = ['', ''];
      if (label && !/^"[^"]*"$/.test(label) && label.includes('|')) {
        const p3 = label.split('|').map(x => x.trim());
        if (p3.length !== 3) throw new TraceError('A link label with ends has three parts, the ends around the middle: a -> b : eth0 | uplink | port 24   (leave a part empty for none: eth0 | | port 24)');
        ends = [p3[0], p3[2]]; label = p3[1];
      }
      for (let i = 1; i < parts.length; i += 2) {
        const op = parts[i], a = parts[i - 1], b = parts[i + 1];
        const edge = {
          labelStart: ends[0].replace(/\\n/g, '\n'), labelEnd: ends[1].replace(/\\n/g, '\n'),
          a, b, op, label: label ? (/^"[^"]*"$/.test(label) ? label.slice(1, -1) : label).replace(/\\n/g, '\n') : '',
          tags: tags.slice(),
          dashed: op === '-->' || op === '<--' || tags.includes('dashed'),
          start: op.startsWith('<'), end: op.endsWith('>'),
          line: ln,
        };
        model.edges.push(edge);
        model.events.push({ type: 'msg', e: edge });
      }
      return;
    }

    // node declaration
    let { rest, tags } = takeTags(lhs.trim(), NODE_TAG_SET, 'a node');
    if (label) { const lt = labelTags(label, NODE_TAG_SET); label = lt.label; tags = tags.concat(lt.tags); }
    let icon = null, iconTop = false, logo = null;
    // icon-top puts the icon above the text (top is its older name)
    tags = tags.filter(t => { if (t === 'top' || t === 'icon-top') { iconTop = true; return false; } if (!NODE_TAGS.has(t)) { if (isLogoTag(t)) logo = t; else icon = t; return false; } return true; });
    const words = rest.split(/\s+/).filter(Boolean);
    let kind = null, id;
    if (words.length === 2 && KINDS.has(words[0])) { kind = words[0]; id = words[1]; }
    else if (words.length === 1) id = words[0];
    else throw new TraceError(`Can't read "${line}". A node reads: [kind] name [tags] : Label | note`);
    if (!ID_RE.test(id)) throw new TraceError(`"${id}" is not a valid name: use letters, digits and _ . -`);
    if (model.frames.has(id) || model.rails.has(id)) throw new TraceError(`"${id}" is already a frame or rail`);
    let n = model.nodes.get(id);
    if (!n) {
      n = { type: 'node', id, kind: 'box', name: id, note: '', tags: [], parent: null, line: ln };
      model.nodes.set(id, n);
    }
    if (kind) n.kind = kind === 'end' ? 'final' : kind === 'system' ? 'engine' : kind;
    if (label !== null) Object.assign(n, splitLabel(label));
    n.tags = [...new Set(n.tags.concat(tags))];
    if (icon) n.icon = icon;
    if (logo) n.logo = logo;
    if (iconTop) { if (!n.icon && !n.logo) throw new TraceError('"icon-top" places an icon above the text, so give the node an icon: db [database icon-top]: Orders'); n.iconTop = true; }
    if (n.implicit || n.parent !== cur()) placeNode(n, cur());
    n.implicit = false;
    n.line = ln;
  }

  const lines = src.split('\n');
  lines.forEach((raw, i) => {
    const line = richMarks(mermaidArrows(stripComment(raw).trim()));
    if (!line) return;
    try { handle(line, i + 1); }
    catch (e) {
      if (e instanceof TraceError) model.errors.push({ line: i + 1, msg: e.message });
      else throw e;
    }
  });
  // the layout the tuner chose (npm run tune), for what the author has not written: a direction or spacing written
  // by the author wins
  if (model.tuned) {
    if (model.tuned.direction && !model.directionSet) { model.direction = model.tuned.direction === 'down' ? 'DOWN' : 'RIGHT'; model.directionSet = model.tuned.line; }
    if (model.tuned.spacing && !model.spacingSet) model.spacing = model.tuned.spacing;
    applyTunedStructure(model);
  }
  if (inTitleBlock) model.errors.push({ line: src.split('\n').findIndex(l => /^\s*title-block\b[^{]*\{\s*$/i.test(l)) + 1, msg: 'The title-block is never closed with }' });
  if (stack.length > 1) {
    const open = stack[stack.length - 1];
    model.errors.push({ line: open.line, msg: `This ${open.swim ? 'lane' : open.type === 'frame' ? 'frame' : open.axis === 'v' ? 'column' : 'row'} is never closed with }` });
  }
  // orders.user_id: a column of a table. Reading a link made a node of that name; turn it back into
  // the table and the column.
  for (const [id, n] of [...model.nodes]) {
    if (!n.implicit || !id.includes('.')) continue;
    for (let dot = id.indexOf('.'); dot >= 0; dot = id.indexOf('.', dot + 1)) {
      const t = model.nodes.get(id.slice(0, dot)), col = id.slice(dot + 1);
      if (!t || t.kind !== 'table') continue;
      const edgesOf = model.edges.filter(e => e.a === id || e.b === id);
      if (!t.cols.some(c => c.name === col)) {
        for (const e of edgesOf) model.errors.push({ line: e.line, msg: `The table "${t.id}" has no column "${col}". Its columns are: ${t.cols.map(c => c.name).join(', ') || '(none yet)'}` });
      } else {
        for (const e of edgesOf) { if (e.a === id) { e.a = t.id; e.aCol = col; } if (e.b === id) { e.b = t.id; e.bCol = col; } }
      }
      if (n.parent) n.parent.items.splice(n.parent.items.indexOf(n), 1);
      model.nodes.delete(id);
      break;
    }
  }
  // a dot in a name is kept for table columns: any other name with a dot is a mistake
  for (const [id, n] of model.nodes) {
    if (!id.includes('.')) continue;
    const t = id.slice(0, id.indexOf('.'));
    const line = n.line || (model.edges.find(e => e.a === id || e.b === id) || {}).line;
    model.errors.push({ line, msg: model.nodes.has(t)
      ? `"${t}" is not a table, so "${id}" names no column: a dot in a name points at a table's column (orders.customer_id). Write the name with - or _ instead (${id.replace(/\./g, '-')})`
      : `There is no table called "${t}" for "${id}": a dot in a name points at a table's column (orders.customer_id). Declare the table, or write the name with - or _ (${id.replace(/\./g, '-')})` });
  }
  for (const ss of model.sameSize) {
    const word = ss.axis === 'w' ? 'width' : 'height';
    const kinds = ss.ids.map(id => model.nodes.has(id) && !(model.nodes.get(id).parent && model.nodes.get(id).parent.type === 'rail') ? 'node' : model.frames.has(id) ? 'frame' : null);
    const bad = kinds.indexOf(null);
    if (bad >= 0) { model.errors.push({ line: ss.line, msg: `same-${word}: there is no node or frame called "${ss.ids[bad]}"` }); continue; }
    if (new Set(kinds).size > 1) { model.errors.push({ line: ss.line, msg: `same-${word} takes nodes or frames, not a mix: write one line for the nodes and one for the frames` }); continue; }
    ss.kind = kinds[0];
  }
  for (const al of model.aligns) {
    const missing = [al.a, al.b].find(id => !model.nodes.has(id));
    if (missing) { model.errors.push({ line: al.line, msg: `align: there is no node called "${missing}"` }); continue; }
    const linked = model.edges.some(e => (e.a === al.a && e.b === al.b) || (e.a === al.b && e.b === al.a));
    if (!linked) model.errors.push({ line: al.line, msg: `align ${al.a} ${al.b} keeps the link between them straight, so they need one: write ${al.a} -> ${al.b}` });
  }
  for (const mk of model.marks) {
    const t = model.nodes.get(mk.id);
    if (!t) { model.errors.push({ line: mk.line, msg: model.frames.has(mk.id) ? `mark takes a node, not a frame: mark a node inside "${mk.id}"` : `mark: there is no node called "${mk.id}"` }); continue; }
    mk.icon = mk.icon || t.icon || null;
    if (!mk.icon) { model.errors.push({ line: mk.line, msg: `mark ${mk.id} needs an icon, since "${mk.id}" has none: mark ${mk.id} [flag] "${mk.text}"` }); continue; }
    // a link points into the marked node when its arrow ends there (b -> t, or t <- b)
    const into = e => (e.b === mk.id && (e.end || !e.start)) || (e.a === mk.id && e.start && !e.end);
    const links = model.edges.filter(e => into(e) && model.nodes.has(e.a === mk.id ? e.b : e.a) && (e.a === mk.id ? e.b : e.a) !== mk.id);
    if (!links.length) { model.errors.push({ line: mk.line, msg: `mark ${mk.id} draws the links into "${mk.id}" as an icon on the nodes they come from, but no link arrives there: write  checkout -> ${mk.id}` }); continue; }
    for (const e of links) {
      const src = model.nodes.get(e.a === mk.id ? e.b : e.a);
      src.marks = src.marks || [];
      if (!src.marks.includes(mk)) src.marks.push(mk);
    }
    mk.links = links;
    model.edges = model.edges.filter(e => !links.includes(e));
    mk.rest = model.edges.filter(e => e.a === mk.id || e.b === mk.id).length;
    t.markTarget = mk;
  }
  if (!model.errors.length) swimlanes(model);
  if (!model.errors.length) desugarSides(model);
  if (!model.errors.length && model.journey) numberSteps(model);
  return model;
}


// ---------------------------------------------------------------- lanes and journeys
// Lanes (swimlanes): one band per actor, the whole length of the diagram, in the order written, the flow running
// across them. Every step goes in a lane, and a lane holds steps only.
function swimlanes(model) {
  const lanes = [...model.frames.values()].filter(f => f.swim);
  if (!lanes.length) return;
  model.swim = true;
  if (model.mode === 'sequence') { model.errors.push({ line: lanes[0].line, msg: 'A sequence diagram has its participants side by side already: lanes go in a flow diagram' }); return; }
  for (const it of model.root.items) {
    if (it.type === 'frame' && it.swim) continue;
    if (it.type === 'rail') continue;
    const where = it.type === 'node' ? (it.line || (model.edges.find(e => e.a === it.id || e.b === it.id) || {}).line) : it.line;
    const what = it.type === 'node' ? `"${it.id}"` : it.type === 'frame' ? `the frame "${it.id}"` : `this ${it.axis === 'v' ? 'column' : 'row'}`;
    model.errors.push({ line: where, msg: `With lanes, every step goes in a lane: put ${what} in one (lane usager "Usager" { ${it.type === 'node' ? it.id : '...'} })` });
    return;
  }
  for (const l of lanes) for (const it of l.items) if (it.type !== 'node') { model.errors.push({ line: it.line || l.line, msg: `A lane holds steps only: put the ${it.type === 'frame' ? 'frame' : 'row or column'} outside the lane "${l.id}"` }); return; }
  const toLane = model.edges.find(e => (model.frames.has(e.a) && model.frames.get(e.a).swim) || (model.frames.has(e.b) && model.frames.get(e.b).swim));
  if (toLane) { const z = model.frames.has(toLane.a) ? toLane.a : toLane.b; model.errors.push({ line: toLane.line, msg: `A link goes between steps: "${z}" is a lane. Link one of its steps instead` }); }
}
// the order a reader follows a flow in: from its start (or the boxes nothing leads to), the main path (==>) first,
// then the other links in the order written. A link that closes a loop (back to a step the walk is still inside)
// goes back; every other link goes forward, so a step comes after every step that leads to it, and of the steps
// that could come next, the one the walk met first. A journey's steps are numbered in it, and lanes hand it to ELK,
// so the links that go back are the ones it turns round
function readingOrder(model) {
  const flowsTo = new Map();
  const ordered = [...model.edges.filter(e => e.tags.includes('main')), ...model.edges.filter(e => !e.tags.includes('main'))];
  for (const e of ordered) {
    const [a, b] = e.start && !e.end ? [e.b, e.a] : [e.a, e.b];
    if (a === b) continue;
    if (!flowsTo.has(a)) flowsTo.set(a, []);
    flowsTo.get(a).push(b);
  }
  const all = [...model.nodes.values()];
  const into = new Set(model.edges.map(e => e.start && !e.end ? e.a : e.b));
  const starts = all.filter(n => n.kind === 'start');
  const roots = starts.length ? starts : all.filter(n => !into.has(n.id));
  // the walk: the order it meets the steps in, and the links that close a loop
  const met = new Map(), inside = new Set(), back = new Set();
  const walk = id => {
    if (met.has(id) || !model.nodes.has(id)) return;
    met.set(id, met.size); inside.add(id);
    for (const b of flowsTo.get(id) || []) { if (inside.has(b)) back.add(id + '>' + b); else walk(b); }
    inside.delete(id);
  };
  for (const r of roots) walk(r.id);
  for (const n of all) walk(n.id);
  // then every step after those that lead to it (the links that go back left out)
  const need = new Map(all.map(n => [n.id, 0]));
  for (const [a, bs] of flowsTo) for (const b of bs) if (!back.has(a + '>' + b) && need.has(b)) need.set(b, need.get(b) + 1);
  const ready = all.filter(n => !need.get(n.id)), order = [];
  while (ready.length) {
    ready.sort((p, q) => met.get(p.id) - met.get(q.id));
    const n = ready.shift();
    order.push(n);
    for (const b of flowsTo.get(n.id) || []) if (!back.has(n.id + '>' + b) && need.has(b)) { need.set(b, need.get(b) - 1); if (!need.get(b)) ready.push(model.nodes.get(b)); }
  }
  return order;
}
// a journey's steps numbered in reading order; starts, ends, junctions and steps tagged [no-number] have none
function numberSteps(model) {
  let k = 0;
  for (const n of readingOrder(model)) if (!['start', 'final', 'junction'].includes(n.kind) && !n.tags.includes('no-number')) n.step = ++k;
}

// ---------------------------------------------------------------- side zones
// A frame tagged [side] (or [left] [right] [top] [bottom], with [span]) is a zone that stands beside the main
// flow instead of after it: logs, metrics, admin access. Only the two sides across the flow exist: left and
// right in a diagram that flows down, top and bottom in one that flows right. The rest of the diagram goes
// in a block of its own, and the side zones in blocks on either side of it, ordered by where their links come
// from. It is what you would write with rows and columns, written for you.
const SIDE_WORDS = new Set(['left', 'right', 'top', 'bottom']);
function desugarSides(model) {
  const root = model.root;
  const isSide = f => f.type === 'frame' && f.tags.some(t => t === 'side' || t === 'span' || SIDE_WORDS.has(t));
  for (const f of model.frames.values()) {
    if (isSide(f) && f.parent !== root) { model.errors.push({ line: f.line, msg: `The zone "${f.id}" is tagged as a side zone, which goes at the top level: put it outside every frame, row and column` }); return; }
  }
  const sides = root.items.filter(isSide);
  if (!sides.length) return;
  const flowH = model.direction === 'RIGHT';
  const slots = flowH ? ['top', 'bottom'] : ['left', 'right'];
  const dflt = flowH ? 'bottom' : 'right';
  for (const f of sides) {
    const words = f.tags.filter(t => SIDE_WORDS.has(t));
    if (words.length > 1) { model.errors.push({ line: f.line, msg: `A side zone is on one side: write [side ${words[0]}] or [side ${words[1]}], not both` }); return; }
    f.side = words[0] || dflt;
    f.spanSide = f.tags.includes('span');
    if (!f.tags.includes('side') && !words.length) { model.errors.push({ line: f.line, msg: `span on a frame goes with a side: write [side span] for "${f.id}"` }); return; }
    if (!slots.includes(f.side)) { model.errors.push({ line: f.line, msg: `In a diagram that flows ${flowH ? 'right' : 'down'} a side zone goes ${slots[0]} or ${slots[1]}: the other two sides are where the flow starts and ends. Write [side ${slots[0]}] or [side ${slots[1]}] for "${f.id}"` }); return; }
  }
  const main = root.items.filter(i => !sides.includes(i) && i.type !== 'rail');
  if (!main.length) return;
  const toZone = model.edges.find(e => model.frames.has(e.a) || model.frames.has(e.b));
  if (toZone) { const z = model.frames.has(toZone.a) ? toZone.a : toZone.b; model.errors.push({ line: toZone.line, msg: `With side zones, links go between nodes: "${z}" is a zone. Link a node in it (a collector, a gateway) instead` }); return; }
  // where each side zone's links come from: the mean place, in the main flow, of what it is linked to
  const nodesOf = it => { const out = new Set(); (function w(c) { for (const x of c.items || []) { if (x.type === 'node') out.add(x.id); else w(x); } })(it); return out; };
  const mainOf = new Map();
  main.forEach((it, i) => { if (it.type === 'node') mainOf.set(it.id, i); else for (const id of nodesOf(it)) mainOf.set(id, i); if (it.type === 'frame') mainOf.set(it.id, i); });
  const bary = f => {
    const mine = nodesOf(f); mine.add(f.id);
    const idx = [];
    for (const e of model.edges) {
      const a = mine.has(e.a), b = mine.has(e.b);
      if (a === b) continue;
      const other = a ? e.b : e.a;
      if (mainOf.has(other)) idx.push(mainOf.get(other));
    }
    return idx.length ? idx.reduce((t, v) => t + v, 0) / idx.length : null;
  };
  const order = list => list.map((f, i) => ({ f, i, b: bary(f) })).sort((x, y) => (x.b === null ? 1e9 + x.i : x.b) - (y.b === null ? 1e9 + y.i : y.b) || x.i - y.i).map(x => x.f);
  let n = 0;
  const lane = (axis, items) => { const l = { type: 'lane', id: '_side' + (++n), axis, title: '', items, parent: null, line: 0 }; for (const it of items) it.parent = l; return l; };
  const at = side => order(sides.filter(f => f.side === side));
  const mainLane = lane(flowH ? 'h' : 'v', main);
  mainLane.id = '_main';     // the main flow's zones line up like any column's; only the side lanes are left alone
  model.mainLane = mainLane;
  const parts = [];
  if (!flowH) {
    if (at('left').length) parts.push(lane('v', at('left')));
    parts.push(mainLane);
    if (at('right').length) parts.push(lane('v', at('right')));
  } else {
    if (at('top').length) parts.push(lane('h', at('top')));
    parts.push(mainLane);
    if (at('bottom').length) parts.push(lane('h', at('bottom')));
  }
  const outer = lane(flowH ? 'v' : 'h', parts);
  outer.parent = root;
  root.items = [outer, ...root.items.filter(i => i.type === 'rail')];
}
export { parse, readingOrder };
