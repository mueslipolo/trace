import { ICON_SIZE, LOGO_SMALL, MARK_SIZE, iconSvg, logoData } from './assets.mjs';
import { balanceRuns } from './text.mjs';


// ---------------------------------------------------------------- measuring

const FONT_NAME = '600 13px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_NOTE = '400 11px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
// notes are read at the size of a drawing scaled to a page: the list under the drawing at a node name's size
const FONT_NOTE_LIST = '400 14px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_NOTE_MARGIN = '400 12px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_TITLE = '600 11.5px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_HEAD = '700 16px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_CAP = '400 12px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_CK = '400 10.5px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_CV = '600 11px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

// Notes are about the drawing, not part of it: they take no part in the layout. Each is tied to a point on what it is
// about (a node's right side, a zone's top right corner, the middle of a link's longest stretch). Margin style:
// italic grey text in a column right of the drawing, a hairline to a pin. Numbered style: a numbered dot on the
// subject and the text listed under the drawing. Automatic: the margin while every note is short and they fit
// beside the drawing, numbered otherwise.
function layoutNotes(model, rm, measure) {
  const list = model.annotations || [];
  if (!list.length || model.mode === 'sequence') return null;
  const CW = 180;
  const anchorOf = a => {
    if (!a.target) return null;
    if (a.target.id) {
      const n = rm.nodes.find(q => q.id === a.target.id && q.x !== undefined);
      if (n) return { x: n.x + n.w, y: n.y + n.h / 2, nx: n.x + n.w, ny: n.y, box: { x: n.x, y: n.y, w: n.w, h: n.h, r: 8 } };
      const f = rm.frames.find(b => b.f.id === a.target.id);
      return f ? { x: f.x + f.w, y: f.y + 16, nx: f.x + f.w, ny: f.y, box: { x: f.x, y: f.y, w: f.w, h: f.h, r: 11 } } : null;
    }
    const [p, q] = a.target.link;
    const r = rm.edges.find(r => r.pts && r.pts.length > 1 && ((r.e.a === p && r.e.b === q) || (r.e.a === q && r.e.b === p)));
    if (!r) return null;
    let best = null;
    for (let i = 1; i < r.pts.length; i++) {
      const u = r.pts[i - 1], v = r.pts[i], L = Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
      if (!best || L > best.L) best = { L, x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 };
    }
    return { x: best.x, y: best.y, nx: best.x, ny: best.y };
  };
  const items = list.map(a => { const lines = wrap(a.text, FONT_NOTE_MARGIN, CW - 8, measure); return { a, anchor: anchorOf(a), lines, w: Math.ceil(Math.max(0, ...lines.map(l => measure(l, FONT_NOTE_MARGIN)))) + 4 }; });
  const fits = items.every(it => it.lines.length <= 4) && items.reduce((t, it) => t + it.lines.length * 16 + 12, 0) <= rm.height + 40;
  const style = model.noteStyle === 'auto' ? (fits ? 'margin' : 'numbered') : model.noteStyle;
  // each note in the diagram's style, unless it chose its own ([margin] or [numbered])
  for (const it of items) {
    it.style = it.a.style || style;
    if (it.style === 'numbered') it.lines = wrap(it.a.text, FONT_NOTE_LIST, Math.max(320, rm.width - 72), measure);
  }
  // numbered in reading order: top to bottom, then left to right; notes about the whole diagram first, unnumbered
  let k = 0;
  const order = [...items].sort((u, v) => (u.anchor ? 1 : 0) - (v.anchor ? 1 : 0) || (u.anchor && v.anchor ? u.anchor.ny - v.anchor.ny || u.anchor.nx - v.anchor.nx : 0));
  for (const it of order) if (it.anchor && it.style === 'numbered') it.n = ++k;
  return { style, items: order, CW };
}

// Words in lines no wider than maxW. balanced: as many lines as filling each one in turn would take, but the breaks
// chosen so that the longest line is as short as it can be (a label on two lines has two lines of about one length,
// so it takes less room beside its link); the text in boxes and prose (notes) fill each line in turn.
function wrap(text, font, maxW, measure, balanced = false) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    const lines = [];
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const t = line + ' ' + words[i];
      if (measure(t, font) <= maxW) line = t;
      else { lines.push(line); line = words[i]; }
    }
    lines.push(line);
    if (!balanced || lines.length < 2 || words.length > 40) { out.push(...lines); continue; }
    // the k lines with the shortest longest line: best[j][i], the first i words in j lines
    const k = lines.length, n = words.length, W = (i, j) => measure(words.slice(i, j).join(' '), font);
    const best = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity)), cut = best.map(r => r.map(() => 0));
    best[0][0] = 0;
    for (let j = 1; j <= k; j++) for (let i = j; i <= n; i++) for (let h = j - 1; h < i; h++) {
      const v = Math.max(best[j - 1][h], W(h, i));
      if (v < best[j][i] - 0.01) { best[j][i] = v; cut[j][i] = h; }
    }
    const res = [];
    for (let j = k, i = n; j > 0; j--) { const h = cut[j][i]; res.unshift(words.slice(h, i).join(' ')); i = h; }
    out.push(...res);
  }
  return balanceRuns(out);
}

const even = v => Math.ceil(v / 2) * 2;

const FONT_COL = '400 12px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
function sizeTable(n, measure) {
  n.nameLines = []; n.noteLines = []; n.textH = 0; n.padX = 14;
  n.iconMarkup = n.icon ? iconSvg(n.icon) : null;
  n.headH = 30; n.rowH = 22;
  n.rowTop = n.headH + 3;     // where the first row starts, a little under the header's rule
  // a key's mark is a small key (filled on a primary key, open on a foreign one), in a column of its own; a unique
  // column without a key keeps its "UQ"
  const uq = n.cols.some(c => c.marks.includes('unique') && !c.marks.includes('pk') && !c.marks.includes('fk'));
  const anyKey = n.cols.some(c => c.marks.includes('pk') || c.marks.includes('fk'));
  n.markW = anyKey || uq ? Math.max(anyKey ? 22 : 0, uq ? Math.ceil(measure('UQ', '700 9px Inter, system-ui, sans-serif')) + 10 : 0) : 0;
  // the footer: how many tables it references (< n) and how many reference it (n >), as SchemaSpy writes them
  n.footH = n.parentsN || n.childrenN ? 22 : 0;
  const head = measure(n.name, FONT_NAME) + 28 + (n.iconMarkup ? ICON_SIZE + 8 : 0);
  let rows = 0;
  for (const c of n.cols) {
    const t = c.type ? c.type + (c.marks.includes('null') ? '?' : '') : '';
    rows = Math.max(rows, 24 + n.markW + measure(c.name, FONT_COL) + (t ? 24 + measure(t, FONT_NOTE) : 0));
  }
  n.w = even(Math.max(110, head, rows));
  n.h = even(n.headH + n.cols.length * n.rowH + (n.cols.length ? 6 : 0) + n.footH);
  n.ports = [];
}
const SCREEN_BAR = 12;
function sizeNode(n, measure) {
  if (n.kind === 'table') return sizeTable(n, measure);
  if (n.kind === 'start') { n.w = 18; n.h = 18; n.nameLines = []; n.noteLines = []; return; }
  if (n.kind === 'junction') {
    // a bar as long as its links need, 14px apart; it runs across the flow (flowH: set by the layout)
    const L = Math.max(28, (n.links - 1) * 14 + 14);
    n.w = n.barV ? 6 : L; n.h = n.barV ? L : 6; n.nameLines = []; n.noteLines = []; n.textH = 0; n.ports = []; return;
  }
  n.nameLines = n.name ? wrap(n.name, FONT_NAME, 210, measure) : [];
  // with a role icon and a logo, the note starts with the technology's name ("Redis · sessions, 1 h"), so the
  // logo before it always stands beside its name; the note as written is kept for the next sizing
  if (n.noteWritten === undefined) n.noteWritten = n.note || '';
  const lg = n.logo && n.icon && n.kind !== 'table' ? logoData(n.logo) : null;
  n.note = lg && iconSvg(n.icon) ? (!n.noteWritten ? lg.t : n.noteWritten.toLowerCase().startsWith(lg.t.toLowerCase()) ? n.noteWritten : `${lg.t} · ${n.noteWritten}`) : n.noteWritten;
  n.noteLines = n.note ? wrap(n.note, FONT_NOTE, 230, measure) : [];
  const tw = Math.max(0, ...n.nameLines.map(l => measure(l, FONT_NAME)), ...n.noteLines.map(l => measure(l, FONT_NOTE)));
  n.textH = n.nameLines.length * 16 + n.noteLines.length * 14;
  n._nameW = n.nameLines.length ? measure(n.nameLines[0], FONT_NAME) : 0;
  const padX = (n.kind === 'ask' || n.kind === 'pill') ? 24 : 15;
  n.padX = padX;
  n.iconMarkup = n.icon ? iconSvg(n.icon) : null;
  // a logo: in the icon's place when there is no icon, else small, before the technology's name in the note
  n.logoD = n.logo ? (logoData(n.logo) || {}).d || null : null;
  n.logoMain = !!(n.logoD && !n.iconMarkup);
  n.logoSmall = !!(n.logoD && n.iconMarkup);
  const tw2 = n.logoSmall ? Math.max(0, ...n.nameLines.map(l => measure(l, FONT_NAME)), ...n.noteLines.map((l, i) => measure(l, FONT_NOTE) + (i ? 0 : LOGO_SMALL + 4))) : 0;
  if (n.logoSmall) { n.textH = n.nameLines.length * 16 + n.noteLines.length * 14; n._noteW = measure(n.noteLines[0], FONT_NOTE); }
  const slot = (n.iconMarkup || n.logoMain) && !n.iconTop ? ICON_SIZE + 8 : 0;
  n.markW = n.marks && n.marks.length ? n.marks.length * (MARK_SIZE + 5) + 3 : 0;
  n.w = even(Math.max(72, Math.max(tw, tw2) + 2 * padX + slot + n.markW));
  n.h = even(Math.max(36, n.textH + 16 + ((n.iconMarkup || n.logoMain) && n.iconTop ? ICON_SIZE + 4 : 0)));
  if (n.kind === 'final') { n.w += 8; n.h += 8; }
  // a screen: a window's bar over the text
  if (n.kind === 'screen') n.h += SCREEN_BAR;
}

function sizeLabel(text, measure) {
  if (!text) return null;
  const lines = wrap(text, FONT_NOTE, 150, measure, true);
  return { lines, w: Math.ceil(Math.max(...lines.map(l => measure(l, FONT_NOTE)))) + 6, h: lines.length * 13 + 2 };
}
export { SCREEN_BAR, FONT_CAP, FONT_CK, FONT_CV, FONT_HEAD, FONT_NAME, FONT_NOTE, FONT_TITLE, layoutNotes, sizeLabel, sizeNode, wrap };
