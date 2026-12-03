import { balanceRuns } from './text.mjs';
import { FONT_CAP, FONT_CK, FONT_CV, FONT_HEAD, wrap } from './size.mjs';


// The title block, laid out once for the renderer: like the title block of a drafting sheet, a table of cells
// sharing the sheet's rules in one of its corners. The title on top, then the caption, both as they are, with no
// label (the owner, December 2026); then the author's keys, each a cell with its key small above its value, three
// to a row. The block is as wide as its title on one line, and at least 240px.
const TB_PAD = 10, TB_TITLE_H = 40, TB_KEY_H = 34, TB_CAP_LINE = 16;
function measureHead(model, rm, measure) {
  const head = { corner: model.titleBlockCorner || 'bottom-right', sheet: model.sheet !== false, cart: null, top: null };
  const wrap = (texts, maxW) => texts.flatMap(c => {
    const run = [];
    let line = '';
    for (const word of c.split(/\s+/)) {
      const t = line ? line + ' ' + word : word;
      if (line && measure(t, FONT_CAP) > maxW) { run.push(line); line = word; } else line = t;
    }
    if (line) run.push(line);
    return balanceRuns(run);
  });
  // a title above the drawing (the default, or top-center, top-right) takes its caption with it, wrapped to the
  // drawing's width; the title block keeps the keys (title "..." block puts both in the block)
  const place = model.titlePlace || 'top-left';
  if (model.title && place !== 'block') {
    const caption = wrap(model.caption, Math.max(rm.width - 32, 320)).map(text => ({ text, w: measure(text, FONT_CAP) }));
    head.top = { place, title: { text: model.title, w: measure(model.title, FONT_HEAD) }, caption };
    model = { ...model, title: '', caption: [] };
  }
  if (!model.title && !model.caption.length && !model.titleBlock.length) return head;
  const keys = model.titleBlock.map(r => ({ ...r, kw: measure(r.key, FONT_CK), vw: measure(r.value, FONT_CV) }));
  const cellW = k => Math.ceil(Math.max(k.kw, k.vw)) + 2 * TB_PAD;
  const widest = keys.length ? Math.max(...keys.map(cellW)) : 0;
  let w = Math.max(240, model.title ? Math.ceil(measure(model.title, FONT_HEAD)) + 2 * TB_PAD : 0);
  // three keys to a row, fewer when they would make the block wider than 420px
  let per = Math.min(3, keys.length);
  while (per > 1 && per * widest > Math.max(w, 420)) per--;
  w = Math.max(w, per * widest);
  // a long caption widens the block up to 360px before it wraps
  const capW = model.caption.length ? Math.max(...model.caption.map(c => measure(c, FONT_CAP))) : 0;
  w = Math.max(w, Math.min(360, Math.ceil(capW) + 2 * TB_PAD));
  const cells = [];
  let y = 0;
  if (model.title) { cells.push({ x: 0, y, w, h: TB_TITLE_H, lines: [{ text: model.title, cls: 'dtitle fg', dy: 26 }] }); y += TB_TITLE_H; }
  if (model.caption.length) {
    const lines = wrap(model.caption, w - 2 * TB_PAD);
    const h = lines.length * TB_CAP_LINE + 14;
    cells.push({ x: 0, y, w, h, lines: lines.map((text, i) => ({ text, cls: 'cap muted', dy: 20 + i * TB_CAP_LINE })) });
    y += h;
  }
  for (let i = 0; i < keys.length; i += per) {
    const row = keys.slice(i, i + per), cw = w / row.length;
    row.forEach((k, j) => cells.push({ x: j * cw, y, w: cw, h: TB_KEY_H, lines: [{ text: k.key, cls: 'ck muted', dy: 13 }, { text: k.value, cls: 'cv fg', dy: 27 }] }));
    y += TB_KEY_H;
  }
  head.cart = { w, h: y, cells };
  return head;
}
export { TB_PAD, measureHead };
