// Trace — a small diagram language that draws in the "redrawn docs" style.
// Parser → model → ELK layout (with hand-stacked column/row groups) → SVG.

// screen: a step on a screen of a user journey (a box with a window's bar); system: the grey engine box, by the name a
// journey gives it
const KINDS = new Set(['box', 'store', 'engine', 'state', 'pill', 'ask', 'start', 'final', 'end', 'screen', 'system']);
// join: the older name of gather; no-number: a step of a journey left without its number
const NODE_TAGS = new Set(['ok', 'bad', 'dashed', 'muted', 'span', 'bridge', 'gather', 'join', 'no-number']);
const EDGE_TAGS = new Set(['ok', 'bad', 'dashed', 'muted', 'gather', 'main', 'refused', 'label-start', 'label-end', 'label-above', 'label-below', 'label-left', 'label-right']);
const CARD_RE = /^(1|n|01|0n)-(1|n|01|0n)$/;
// the tags a link accepts: the fixed ones, and a cardinality for its two ends (n-1, 1-1, 0n-1, n-01 ...)
const EDGE_TAG_SET = {
  has: t => EDGE_TAGS.has(t) || CARD_RE.test(t),
  hint: t => `Unknown tag "${t}" on a link. Use ${[...EDGE_TAGS].join(', ')}, or the two ends' cardinality as in n-1, 1-1, 0n-1, n-01 (1 one, n many, 01 zero or one, 0n zero or many; source end first).`,
};
const FRAME_TAGS = new Set(['green', 'blue', 'orange', 'purple', 'grey', 'gray', 'dashed']);
const RAIL_SIDES = new Set(['top', 'bottom', 'left', 'right']);
// a frame may also be a side zone: [side], [side left], [right span] ...
const SIDE_FRAME_TAGS = new Set([...FRAME_TAGS, 'side', 'span', ...RAIL_SIDES]);
const RAIL_TAGS = new Set([...FRAME_TAGS, ...RAIL_SIDES]);
const ARROWS = /\s*(<->|<--|-->|<-|->|--)\s*/;
const ID_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
export { ARROWS, CARD_RE, EDGE_TAGS, EDGE_TAG_SET, FRAME_TAGS, ID_RE, KINDS, NODE_TAGS, RAIL_SIDES, RAIL_TAGS, SIDE_FRAME_TAGS };
