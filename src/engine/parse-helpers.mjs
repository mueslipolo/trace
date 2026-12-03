import { NODE_TAGS, SIDE_FRAME_TAGS } from './tags.mjs';
import { iconHint, iconKnown, isLogoTag } from './assets.mjs';

// the tags a node accepts: the fixed ones, `top`, and any icon name
const NODE_TAG_SET = {
  has: t => NODE_TAGS.has(t) || t === 'top' || t === 'icon-top' || iconKnown(t) || isLogoTag(t),
  hint: t => `Unknown tag "${t}" on a node. Use ${[...NODE_TAGS, 'icon-top'].join(', ')}, an icon name such as database, server, user, firewall, or a technology such as postgresql, kafka, kubernetes.${iconHint(t)}`,
};
// a frame takes its colour and side tags, and a technology's logo (shown before its title)
const FRAME_TAG_SET = {
  has: t => SIDE_FRAME_TAGS.has(t) || isLogoTag(t),
  hint: t => `Unknown tag "${t}" on a frame. Use ${[...SIDE_FRAME_TAGS].join(', ')}, or a technology such as kubernetes, googlecloud.`,
};

const COL_MARKS = new Set(['pk', 'fk', 'unique', 'null']);

class TraceError extends Error {}

function stripComment(line) {
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') q = !q;
    else if (c === '#' && !q && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function firstColon(s) {
  let q = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') q = !q;
    else if (s[i] === ':' && !q) return i;
  }
  return -1;
}

// Mermaid's thick link and cross end, written as Mermaid writes them (with spaces round them, so a name such as
// app-xray stays a name): a ==> b is a -> b [main], a -x b and a --x b are a -> b [refused] and a --> b [refused]
function mermaidArrows(line) {
  const c = line.indexOf(':');
  const lhs = c < 0 ? line : line.slice(0, c), rest = c < 0 ? '' : line.slice(c);
  const add = [];
  let L = lhs.replace(/(\s)==>(\s)/g, (m, a, b) => { add.push('main'); return a + '->' + b; })
    .replace(/(\s)--x(\s)/g, (m, a, b) => { add.push('refused'); return a + '-->' + b; })
    .replace(/(\s)-x(\s)/g, (m, a, b) => { add.push('refused'); return a + '->' + b; });
  if (!add.length) return line;
  const tags = [...new Set(add)].join(' ');
  L = /\]\s*$/.test(L) ? L.replace(/\]\s*$/, ' ' + tags + ']') : L.trimEnd() + ' [' + tags + ']';
  return L + (rest ? ' ' + rest : '');
}
export { COL_MARKS, FRAME_TAG_SET, NODE_TAG_SET, TraceError, firstColon, mermaidArrows, stripComment };
