

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = v => Math.round(v * 10) / 10;
// The drawing as shapes before it is SVG: an element's name, its attributes in the order they are written (their
// values as written; one left undefined is left out), and what it holds: other shapes, or text (markup, escaped
// already). raw: markup taken as it is (an icon's drawing). The renderer makes shapes, the hand style redraws them,
// and printSVG writes them out once.
const el = (name, at, inner) => inner === undefined ? { el: name, at } : Array.isArray(inner) ? { el: name, at, kids: inner } : { el: name, at, text: inner };
const raw = svg => ({ raw: svg });
function printSVG(list) {
  let s = '';
  for (const sh of list) {
    if (!sh) continue;
    if (sh.raw !== undefined) { s += sh.raw; continue; }
    let a = '';
    for (const k in sh.at) if (sh.at[k] !== undefined) a += ` ${k}="${sh.at[k]}"`;
    s += sh.kids ? `<${sh.el}${a}>${printSVG(sh.kids)}</${sh.el}>` : sh.text !== undefined ? `<${sh.el}${a}>${sh.text}</${sh.el}>` : `<${sh.el}${a}/>`;
  }
  return s;
}
export { el, esc, printSVG, r1, raw };
