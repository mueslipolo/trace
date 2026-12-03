

// Formatting in labels: **bold**, *italic* and `code`. Each run becomes a pair of private-use characters as the
// line is read, so the parser, the wrapping and the layout carry it along like any letter; the measure reads the
// runs (richMeasure), a wrapped line closes what it opened (balanceRuns), and the finished SVG turns each pair into a
// tspan (richSVG). A marker needs a letter right inside it (5 * 3 stays as written), and a quoted text keeps its
// stars and backquotes.
const RUN_OPEN = ['\uE000', '\uE002', '\uE004'];
const RUN_ALL = ['\uE000', '\uE001', '\uE002', '\uE003', '\uE004', '\uE005'];
const RUN_CHARS = /[\uE000-\uE005]/g;
const plainText = t => String(t).replace(RUN_CHARS, '');
function richMarks(line) {
  if (!/[*`]/.test(line)) return line;
  return line.split(/("[^"]*")/).map((part, k) => k % 2 ? part : part
    .replace(/`([^`]+)`/g, (m, t) => '\uE004' + t + '\uE005')
    .replace(/\*\*(?=[^\s*])([^*]*?[^\s*])\*\*/g, (m, t) => '\uE000' + t + '\uE001')
    .replace(/(^|[^*\w])\*(?=[^\s*])([^*]*?[^\s*])\*(?![*\w])/g, (m, a, t) => a + '\uE002' + t + '\uE003')).join('');
}
// the runs of a text: [{ t, b, i, c }]
function textRuns(text) {
  const out = [];
  let cur = { t: '', b: false, i: false, c: false };
  for (const ch of String(text)) {
    const k = RUN_ALL.indexOf(ch);
    if (k < 0) { cur.t += ch; continue; }
    if (cur.t) out.push(cur);
    cur = { ...cur, t: '', [['b', 'i', 'c'][k >> 1]]: !(k & 1) };
  }
  if (cur.t) out.push(cur);
  return out;
}
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "DejaVu Sans Mono", monospace';
// a measure that knows the runs: bold measured at 700, code in a monospace font
function richMeasure(measure) {
  if (!measure || measure.rich) return measure;
  const m = (text, font) => {
    if (!/[\uE000-\uE005]/.test(text)) return measure(text, font);
    const fm = /^(\d+)\s+([\d.]+px)\s+(.*)$/.exec(font);
    if (!fm) return measure(plainText(text), font);
    return textRuns(text).reduce((w, r) => w + measure(r.t, `${r.b ? Math.max(700, +fm[1]) : fm[1]} ${fm[2]} ${r.c ? MONO : fm[3]}`), 0);
  };
  m.rich = true;
  return m;
}
// each wrapped line closes the runs it opened and the next line opens them again
function balanceRuns(lines) {
  let open = [];
  return lines.map(l => {
    const t = open.join('') + l;
    open = [];
    for (const ch of t) {
      const k = RUN_ALL.indexOf(ch);
      if (k < 0) continue;
      if (k & 1) open = open.filter(o => o !== RUN_OPEN[k >> 1]); else open.push(RUN_OPEN[k >> 1]);
    }
    return t + [...open].reverse().map(o => String.fromCharCode(o.charCodeAt(0) + 1)).join('');
  });
}
// the runs as tspans in the drawing, plain text in attributes (an aria-label, a title)
function richSVG(svg) {
  if (!/[\uE000-\uE005]/.test(svg)) return svg;
  return svg.replace(/="[^"]*"/g, a => plainText(a))
    // in a margin note, already in italics, emphasis is upright
    .replace(/<text class="ntext"[^>]*>[^<]*<\/text>/g, t => t.replace(/\uE002/g, '<tspan font-style="normal">'))
    .replace(/\uE000/g, '<tspan font-weight="700">').replace(/\uE002/g, '<tspan font-style="italic">')
    .replace(/\uE004/g, `<tspan font-family="${MONO.replace(/"/g, "'")}">`).replace(/[\uE001\uE003\uE005]/g, '</tspan>');
}
export { balanceRuns, richMarks, richMeasure, richSVG };
