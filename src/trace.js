// Made by tools/build-engine.js from src/engine/*.mjs: edit those, then npm run build:engine.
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

// Icons: every Lucide icon by its own name, plus friendlier names for common diagram elements.
// `lucide/name` skips the aliases (needed for `lucide/bridge`, since `bridge` is a Trace tag).
// The drawings of the named icons ship with the engine; any other icon is fetched when a diagram
// first uses it (see loadIcons). Every name is known up front, so mistakes are caught while parsing.
// (in Node, where the data files are required; in a page they are globals inlined before the engine)
const IN_NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof require === 'function';
// (Node's require, under a name of its own: the files are read beside src/trace.js, not beside this module)
const nodeRequire = IN_NODE ? require : null;
const ICON_CORE = IN_NODE ? nodeRequire('./lucide-core.js') : LUCIDE_CORE;
const ICON_NAMES = new Set(IN_NODE ? nodeRequire('./lucide-names.js') : LUCIDE_NAMES);
const ICON_LOADED = new Map();
// Text is measured with one table of Inter's advance widths (src/inter-metrics.js, generated from the font), in Node
// and in every page alike: one file gives the same boxes, and the same drawing, whatever fonts the reader has
const METRICS = IN_NODE ? nodeRequire('./inter-metrics.js') : INTER_METRICS;
const METRIC_INDEX = new Map([...METRICS.chars].map((ch, i) => [ch, i]));
function measureText(text, font) {
  const m = /(\d+)\s+([\d.]+)px/.exec(font);
  const weight = m ? +m[1] : 400, size = m ? +m[2] : 12;
  // code runs (a monospace family): every glyph the same width, 0.6 em as in the usual monospace fonts
  if (/monospace/.test(font)) return [...String(text)].length * size * 0.6;
  const w = METRICS.widths[weight >= 650 ? 700 : weight >= 500 ? 600 : 400];
  const o = w[METRIC_INDEX.get('o')];
  let units = 0;
  for (const ch of String(text)) {
    const i = METRIC_INDEX.get(ch);
    // a character the table does not hold: a wide script or a symbol takes a full em, anything else an o
    units += i !== undefined ? w[i] : ch.codePointAt(0) >= 0x2E80 ? METRICS.unitsPerEm : o;
  }
  return units * size / METRICS.unitsPerEm;
}
const ICON_ALIASES = {
  browser: 'app-window', queue: 'list-end', firewall: 'brick-wall-fire', storage: 'archive', loadbalancer: 'graph-hub',
  api: 'webhook', internet: 'globe', mobile: 'smartphone', switch: 'ethernet-port', vpn: 'shield-check', dns: 'network',
  camera: 'cctv', cache: 'zap', function: 'square-function', document: 'file-text', chart: 'chart-column', key: 'key-round',
};
const ICON_SIZE = 22;
const MARK_SIZE = 12;                 // the icon a mark draws on a node, after its name
const ICON_CDN = 'https://cdn.jsdelivr.net/npm/lucide-static@1.79.0/icons/';
function lucideName(name) { return name.startsWith('lucide/') ? name.slice(7) : (ICON_ALIASES[name] || name); }
function iconKnown(name) { return ICON_NAMES.has(lucideName(name)); }
function iconSvg(name) { const l = lucideName(name); return ICON_CORE[l] || ICON_LOADED.get(l) || null; }
// Fetch the drawings a model needs and does not have yet. Failures are returned, not thrown:
// the node is then drawn without its icon.
async function loadIcon(name, loader) {
  const l = lucideName(name);
  if (ICON_CORE[l] || ICON_LOADED.has(l)) return iconSvg(name);
  const svg = await (loader || defaultIconLoader)(l);
  const m = svg && /<svg[^>]*>([\s\S]*)<\/svg>/.exec(svg);
  if (!m) return null;
  ICON_LOADED.set(l, m[1].replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim());
  return ICON_LOADED.get(l);
}
// `a: Label` + "database" -> `a [database]: Label`; keeps the other tags, replaces an earlier icon.
// Returns null when the line is not a node line (links, blocks, keys), so the caller can say so.
function withIcon(line, name) {
  const c = firstColon(line);
  if (c < 0 || ARROWS.test(line.slice(0, c)) || /^\s*(frame|column|row|key|title|caption|title-block|sheet|style|direction|spacing|gather)\b/.test(line)) return null;
  const lhs = line.slice(0, c), rest = line.slice(c);
  const m = lhs.match(/^(.*?)\s*\[([^\]]*)\]\s*$/);
  if (!m) return lhs.trimEnd() + ` [${name}]` + rest;
  const keep = m[2].trim().split(/[\s,]+/).filter(t => t && (NODE_TAGS.has(t) || t === 'top' || t === 'icon-top'));
  return m[1] + ` [${[...keep, name].join(' ')}]` + rest;
}
async function loadIcons(model, loader) {
  const need = [...new Set([...[...model.nodes.values()].map(n => n.icon), ...(model.marks || []).map(k => k.icon)].filter(i => i && !iconSvg(i)).map(lucideName))];
  const logos = [...new Set([...[...model.nodes.values()].map(n => n.logo), ...[...model.frames.values()].map(f => f.logo)].filter(i => i && !logoData(i)).map(logoName))];
  const failed = [];
  await Promise.all([...need.map(async name => {
    try { if (!(await loadIcon(name, loader))) throw new Error('no drawing'); } catch (e) { failed.push(name); }
  }), ...logos.map(async name => {
    try { if (!(await loadLogo(name))) throw new Error('no drawing'); } catch (e) { failed.push(name); }
  })]);
  return failed;
}
async function defaultIconLoader(name) {
  if (IN_NODE) { const all = nodeRequire('./lucide.js'); return all[name] ? `<svg>${all[name]}</svg>` : null; }
  const r = await fetch(ICON_CDN + name + '.svg');
  return r.ok ? r.text() : null;
}
// Technology logos (Simple Icons, CC0; trademarks of their owners), written like icons: [postgresql].
// A name that is also a Lucide icon or a Trace tag keeps that meaning; `logo/name` always means the logo.
// The common ones ship with the engine; any other is taken from simple-icons in Node, fetched in a page.
const LOGO_CORE = IN_NODE ? nodeRequire('./logo-core.js') : LOGO_CORE_DATA;
const LOGO_NAMES = new Set(IN_NODE ? nodeRequire('./logo-names.js') : LOGO_NAME_LIST);
const LOGO_LOADED = new Map();
const LOGO_ALIASES = {
  kafka: 'apachekafka', postgres: 'postgresql', k8s: 'kubernetes', node: 'nodedotjs', nodejs: 'nodedotjs', vue: 'vuedotjs',
  mongo: 'mongodb', elastic: 'elasticsearch', gcp: 'googlecloud', otel: 'opentelemetry', golang: 'go', ts: 'typescript',
  js: 'javascript', 'hashicorp-vault': 'vault', traefik: 'traefikproxy', argocd: 'argo',
  // Java's own logo is not available (its owner had it removed): OpenJDK's stands in, and says so in the note
  java: 'openjdk', httpd: 'apache',
};
const LOGO_CDN = 'https://cdn.jsdelivr.net/npm/simple-icons@16.37.0/icons/';
const LOGO_SMALL = 11;               // a logo beside the technology's name, in the note line
function logoName(name) { const n = name.startsWith('logo/') ? name.slice(5) : name; return LOGO_ALIASES[n] || n; }
function logoKnown(name) { return LOGO_NAMES.has(logoName(name)); }
// a tag is a logo when it says so, or when it is no icon (nor tag) and is a logo's name
function isLogoTag(t) { return t.startsWith('logo/') ? logoKnown(t) : !iconKnown(t) && logoKnown(t); }
function logoData(name) { const l = logoName(name); return LOGO_CORE[l] || LOGO_LOADED.get(l) || null; }
async function loadLogo(name) {
  const l = logoName(name);
  if (LOGO_CORE[l] || LOGO_LOADED.has(l)) return logoData(name);
  let t = null, d = null;
  if (IN_NODE) {
    try { const x = Object.values(nodeRequire('simple-icons')).find(i => i && i.slug === l); if (x) { t = x.title; d = x.path; } } catch (e) { /* not installed */ }
  } else {
    const r = await fetch(LOGO_CDN + l + '.svg');
    if (r.ok) { const svg = await r.text(); t = (/<title>([^<]*)<\/title>/.exec(svg) || [])[1] || l; d = (/<path[^>]* d="([^"]+)"/.exec(svg) || [])[1]; }
  }
  if (!d) return null;
  LOGO_LOADED.set(l, { t, d });
  return LOGO_LOADED.get(l);
}
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function iconHint(name) {
  const q = name.replace(/^lucide\//, '');
  const all = [...new Set([...Object.keys(ICON_ALIASES), ...ICON_NAMES])];
  const near = all.map(n => ({ n, d: n.includes(q) ? 0 : editDistance(q, n) })).filter(c => c.d <= 2)
    .sort((a, b) => a.d - b.d || a.n.length - b.n.length).slice(0, 5).map(c => c.n);
  return near.length ? ` Did you mean ${near.join(', ')}?` : '';
}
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

// The version of Trace, written on every tuned line it finds (tuned v0.1.0, ...): a line found by another version still
// draws, with a note that this one may draw it differently and that tuning again finds its clearest drawing. Kept
// equal to package.json's version (a test checks it).
const TRACE_VERSION = '0.1.0';

// The tuned line, written by npm run tune: the layout parameters the genetic search found clearest for this diagram,
// so it is drawn the same way every time without searching again. The version that found it first (v0.1.0), then keys,
// each once, comma separated:
//   direction right|down   across on|off   seed N   place simplex|brandes|linear   order nodes|edges|none
//   cycles greedy|order    layout zones|flat|compound    spacing 0.5..3
//   rows a+b+c/x+y (rows across the flow of sibling boxes or zones)    span gw+lb    bridge fw
const TUNED = {
  direction: v => ['right', 'down'].includes(v) ? v : null,
  across: v => ['on', 'off'].includes(v) ? v : null,
  seed: v => /^\d{1,9}$/.test(v) ? +v : null,
  place: v => ({ simplex: 'NETWORK_SIMPLEX', brandes: 'BRANDES_KOEPF', linear: 'LINEAR_SEGMENTS' })[v] || null,
  order: v => ({ nodes: 'NODES_AND_EDGES', edges: 'PREFER_EDGES', none: 'NONE' })[v] || null,
  cycles: v => ({ greedy: 'GREEDY', order: 'MODEL_ORDER' })[v] || null,
  layout: v => ({ zones: 'hier', flat: 'flat', compound: 'compound' })[v] || null,
  spacing: v => /^[\d.]+$/.test(v) && +v >= 0.5 && +v <= 3 ? +v : null,
  // structure: rows of boxes or zones (ids joined by +, rows apart by /), span and bridge boxes (ids joined by +)
  rows: v => /^[\w.-]+(\+[\w.-]+)+(\/[\w.-]+(\+[\w.-]+)+)*$/.test(v) ? v.split('/').map(r => r.split('+')) : null,
  span: v => /^[\w.-]+(\+[\w.-]+)*$/.test(v) ? v.split('+') : null,
  bridge: v => /^[\w.-]+(\+[\w.-]+)*$/.test(v) ? v.split('+') : null,
};
function parseTuned(text, ln) {
  const t = { line: ln, raw: {} };
  for (const part of text.split(',').map(x => x.trim()).filter(Boolean)) {
    if (/^v\d+(\.\d+){0,2}$/i.test(part)) { t.version = part.slice(1); continue; }
    const [k, v, extra] = part.split(/\s+/);
    if (!TUNED[k] || v === undefined || extra !== undefined) throw new TraceError(`The tuned line holds key value pairs, comma separated (${Object.keys(TUNED).join(', ')}): "${part}" is not one. It is written by npm run tune: delete the line and tune again`);
    const keepCase = ['rows', 'span', 'bridge'].includes(k);
    const val = TUNED[k](keepCase ? v : v.toLowerCase());
    if (val === null) throw new TraceError(`tuned: "${v}" is not a value for ${k}. Delete the line and run npm run tune again`);
    t[k] = val; t.raw[k] = keepCase ? v : v.toLowerCase();
  }
  return t;
}
// The genetic search behind npm run tune and the playground's Tune button. Each individual is a set of tuned keys,
// each one a value or 'auto' (left out of the line: the engine chooses as it does untuned), the first one all auto so
// the result is never worse than the untuned drawing; its fitness is drawingCost of the finished drawing (opts.fitness
// can add to it). Population pop, the two best kept as they are, the rest children of parents picked by tournament,
// mixed key by key and mutated now and then, until opts.time seconds have passed or opts.stop() says so. What the
// author wrote is not searched: a written direction or spacing stays. Returns { line, before, after, tried } with line
// '' when nothing clearer was found. opts.onProgress({ gen, best, before, tried }) after every generation.
const TUNE_GENES = {
  direction: ['right', 'down'], across: ['on', 'off'], seed: null, place: ['simplex', 'brandes', 'linear'],
  order: ['nodes', 'edges', 'none'], cycles: ['greedy', 'order'], layout: ['zones', 'flat', 'compound'],
  spacing: ['0.8', '0.9', '1', '1.1', '1.2', '1.35'],
};
const tunedText = (g, spanRow = {}) => {
  const kv = Object.keys(TUNE_GENES).filter(k => g[k] !== undefined && g[k] !== 'auto').map(k => `${k} ${g[k]}`);
  // structure genes: 'rows:a+b', 'span:gw', 'bridge:fw' switched on
  const on = pre => Object.keys(g).filter(k => k.startsWith(pre + ':') && g[k] === 'on').map(k => k.slice(pre.length + 1));
  const rows = on('rows'), bridge = on('bridge');
  // a span box only with the row it feeds
  const span = on('span').filter(id => spanRow[id] && rows.includes(spanRow[id]));
  // rows that share a member cannot both be: the first one listed wins
  const used = new Set(), keep = [];
  for (const r of rows) { const ids = r.split('+'); if (ids.some(id => used.has(id))) continue; ids.forEach(id => used.add(id)); keep.push(r); }
  if (keep.length) kv.push(`rows ${keep.join('/')}`);
  if (span.length) kv.push(`span ${span.join('+')}`);
  if (bridge.length) kv.push(`bridge ${bridge.join('+')}`);
  return kv.length ? 'tuned ' + kv.join(', ') : '';
};
const withoutTuned = src => src.split('\n').filter(l => !/^\s*tuned\b/i.test(l)).join('\n');
const withTuned = (src, line) => line ? src.replace(/\n*$/, '\n') + line + '\n' : src;
async function tuneLayout(src0, measure, ELK, opts = {}) {
  const time = opts.time ?? 60, pop = opts.pop ?? 16, now = () => Date.now();
  // a seeded random source (opts.random) and a number of generations (opts.gens) make a run repeatable
  const random = opts.random || Math.random;
  const src = withoutTuned(src0);
  const model = parse(src);
  if (model.errors.length) throw new Error(`Line ${model.errors[0].line}: ${model.errors[0].msg}`);
  if (model.mode !== 'flow' || !model.nodes.size) return { line: '', before: 0, after: 0, tried: 0 };
  const genes = Object.keys(TUNE_GENES).filter(k => !(k === 'direction' && model.directionSet) && !(k === 'spacing' && model.spacingSet));
  // structure genes, on or off, for what the author has not written (a diagram with rows or columns of its own keeps them as they are)
  const cand = tuneCandidates(model);
  const written = model.groups.length > 0 || (function lane(c) { return (c.items || []).some(i => i.type === 'lane' || lane(i)); })(model.root);
  if (!written) for (const r of cand.rows) genes.push('rows:' + r.join('+'));
  for (const id of cand.span) if (!model.nodes.get(id).tags.includes('span')) genes.push('span:' + id);
  for (const id of cand.bridge) if (!model.nodes.get(id).tags.includes('bridge')) genes.push('bridge:' + id);
  const pick = k => k.includes(':') ? (random() < 0.5 ? 'on' : 'off') : random() < 0.2 ? 'auto' : TUNE_GENES[k] ? TUNE_GENES[k][Math.floor(random() * TUNE_GENES[k].length)] : String(1 + Math.floor(random() * 9999));
  const key = g => genes.map(k => g[k]).join('|');
  const cache = new Map();
  const fit = async g => {
    const k = key(g);
    if (!cache.has(k)) {
      let f = Infinity;
      try { const res = await compile(withTuned(src, tunedText(g, cand.spanRow)), measure, ELK, {}); if (!res.errors.length && res.rm) f = drawingCost(res.rm) + (opts.fitness ? opts.fitness(res) : 0); } catch (e) { /* that combination cannot be drawn */ }
      cache.set(k, f);
      // let the page breathe between layouts
      await new Promise(r => setTimeout(r, 0));
    }
    return cache.get(k);
  };
  const auto = Object.fromEntries(genes.map(k => [k, k.includes(':') ? 'off' : 'auto']));
  const before = await fit(auto);
  let people = [auto, ...Array.from({ length: pop - 1 }, () => Object.fromEntries(genes.map(k => [k, pick(k)])))];
  const t0 = now();
  let best = { g: auto, f: before }, gen = 0;
  while (true) {
    const scored = [];
    for (const g of people) { scored.push({ g, f: await fit(g) }); if (opts.stop && opts.stop()) break; }
    scored.sort((a, b) => a.f - b.f);
    if (scored[0].f < best.f) best = scored[0];
    gen++;
    if (opts.onProgress) opts.onProgress({ gen, best: best.f, before, tried: cache.size, line: tunedText(best.g, cand.spanRow) });
    if (opts.onGeneration) opts.onGeneration({ gen, people: scored.map(x => ({ line: tunedText(x.g, cand.spanRow), f: x.f, g: x.g })) });
    if ((opts.gens ? gen >= opts.gens : (now() - t0) / 1000 > time) || (opts.stop && opts.stop()) || scored.length < 2) break;
    const tour = () => { const a = scored[Math.floor(random() * scored.length)], b = scored[Math.floor(random() * scored.length)]; return a.f < b.f ? a.g : b.g; };
    const next = [scored[0].g, scored[1].g];
    while (next.length < pop) {
      const a = tour(), b = tour();
      const from = {};
      const child = Object.fromEntries(genes.map(k => { const fa = random() < 0.5; from[k] = fa ? 'a' : 'b'; return [k, fa ? a[k] : b[k]]; }));
      for (const k of genes) if (random() < 0.15) { child[k] = pick(k); from[k] = 'mutation'; }
      if (opts.onChild) opts.onChild({ gen, a: tunedText(a, cand.spanRow), b: tunedText(b, cand.spanRow), child: tunedText(child, cand.spanRow), ga: a, gb: b, gc: child, from });
      next.push(child);
    }
    people = next;
  }
  const found = best.f < before - 0.5 ? tunedText(best.g, cand.spanRow) : '';
  const line = found && found.replace(/^tuned /, `tuned v${TRACE_VERSION}, `);
  return { line, before, after: line ? best.f : before, tried: cache.size, gens: gen };
}

// The structure a tuned line adds, as if it were written: rows across the flow of sibling boxes or zones (a row of
// zones is a lane, as the parser makes it), and the span and bridge tags. An id that is gone, or boxes that are no
// longer siblings, are skipped: the diagram changed since it was tuned.
function applyTunedStructure(model) {
  const t = model.tuned;
  const item = id => model.nodes.get(id) || model.frames.get(id);
  let n = 0;
  for (const ids of t.rows || []) {
    const items = ids.map(item);
    if (items.some(x => !x) || new Set(items.map(x => x.parent)).size !== 1) continue;
    const C = items[0].parent;
    if (!C || !C.items || C.type === 'group' || C.type === 'lane' || C.type === 'rail') continue;
    const zones = items.some(x => x.type === 'frame');
    if (zones && items.some(x => x.type !== 'frame')) continue;
    const g = { type: zones ? 'lane' : 'group', id: '_tuned' + (++n), axis: model.direction === 'DOWN' ? 'h' : 'v', title: '', items: items.sort((a, b) => C.items.indexOf(a) - C.items.indexOf(b)), parent: C, line: t.line };
    const at = C.items.indexOf(g.items[0]);
    C.items = C.items.filter(x => !items.includes(x));
    C.items.splice(Math.min(at, C.items.length), 0, g);
    for (const x of items) x.parent = g;
    if (!zones) model.groups.push(g);
  }
  for (const [key, tag] of [['span', 'span'], ['bridge', 'bridge']]) for (const id of t[key] || []) { const nd = model.nodes.get(id); if (nd && !nd.tags.includes(tag)) nd.tags.push(tag); }
}

// What the tuner may try for a diagram's structure: rows of sibling boxes or zones fed by one node (and that node,
// to span the row), and boxes with links into two or more sibling zones (to bridge their border)
function tuneCandidates(model) {
  const out = { rows: [], span: [], bridge: [], spanRow: {} };
  const frameOf = x => { for (let p = x.parent; p; p = p.parent) if (p.type === 'frame') return p; return null; };
  const containers = [model.root, ...model.frames.values()];
  for (const C of containers) {
    for (const kind of ['node', 'frame']) {
      const sibs = (C.items || []).filter(i => i.type === kind && !(kind === 'frame' && i.side) && !(kind === 'node' && ['junction', 'table'].includes(i.kind)));
      if (sibs.length < 2) continue;
      const inside = (id, x) => { if (x.type === 'node') return id === x.id; let p = model.nodes.get(id) || model.frames.get(id); for (; p; p = p.parent) if (p === x) return true; return false; };
      const feeds = new Map();
      for (const e of model.edges) {
        // (the feeding node may stand among them, a service beside its pods; a link inside one sibling does not count)
        const tgt = sibs.find(x => inside(e.b, x));
        if (!tgt || inside(e.a, tgt)) continue;
        if (!feeds.has(e.a)) feeds.set(e.a, new Set());
        feeds.get(e.a).add(tgt);
      }
      for (const [src, set] of feeds) if (set.size >= 2) {
        const ids = [...set].map(x => x.id);
        if (!out.rows.some(r => r.join('+') === ids.join('+'))) out.rows.push(ids);
        // the node that feeds a row of boxes may span it (only when that row is chosen: see tunedText)
        if (kind === 'node' && model.nodes.has(src) && !out.span.includes(src)) { out.span.push(src); out.spanRow[src] = ids.join('+'); }
      }
    }
  }
  // a box between two zones, as a firewall on their border: everything comes in from one side and goes out to the
  // other, its own zone on one side and a sibling zone on the other (a topic read and written by the same services is
  // not between anything)
  const zoneOfId = id => { const x = model.nodes.get(id) || model.frames.get(id); return x ? (x.type === 'frame' ? x : frameOf(x)) : null; };
  for (const nd of model.nodes.values()) {
    const own = frameOf(nd);
    if (!own) continue;
    const ins = new Set(model.edges.filter(e => e.b === nd.id && e.a !== nd.id).map(e => zoneOfId(e.a)));
    const outs = new Set(model.edges.filter(e => e.a === nd.id && e.b !== nd.id).map(e => zoneOfId(e.b)));
    if (ins.size !== 1 || outs.size !== 1) continue;
    const [i] = ins, [o] = outs;
    if (i === o) continue;
    const other = i === own ? o : o === own ? i : null;
    if (other && other.parent === own.parent) out.bridge.push(nd.id);
  }
  return out;
}

// the ELK options a tuned line sets (seed, node placement, model order)
const tunedOpts = model => {
  const t = model.tuned || {};
  return { ...(t.seed !== undefined ? { 'elk.randomSeed': String(t.seed) } : {}), ...(t.place ? { 'elk.layered.nodePlacement.strategy': t.place } : {}), ...(t.order ? { 'elk.layered.considerModelOrder.strategy': t.order } : {}) };
};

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

// ---------------------------------------------------------------- layout

// ---- sequence diagrams (see layoutSequence)

// Participants run across the top in the order they were first mentioned; time runs down. Messages are
// the links, in the order written; notes, and loop/alt/opt/par groups, sit between them. The result has
// the shape the renderer already draws: boxes (participants and notes), frames (groups) and links
// (lifelines, messages, dividers), so icons, kinds, tags and the light and dark themes all apply.
async function layoutSequence(model, measure) {
  const parts = [...model.nodes.values()];
  for (const n of parts) sizeNode(n, measure);
  model.edges.forEach((e, i) => { e.i = i; e.lab = sizeLabel(e.label, measure); });
  const TOP = 16, H = Math.max(36, ...parts.map(n => n.h));
  for (const n of parts) n.h = H;
  const idx = new Map(parts.map((n, i) => [n.id, i]));
  const k = parts.length;

  // notes: wrap the text and size the box
  const notes = model.events.filter(ev => ev.type === 'note');
  for (const nt of notes) {
    nt.lines = wrap(nt.text, FONT_NOTE, 210, measure);
    nt.w = Math.ceil(Math.max(...nt.lines.map(l => measure(l, FONT_NOTE)))) + 20;
    nt.h = nt.lines.length * 14 + 14;
  }

  // distance between neighbouring lifelines: boxes must not touch, and every message label, self message
  // and two-participant note must fit in the span it crosses (shortest spans first)
  const d = parts.slice(1).map((n, i) => (parts[i].w + n.w) / 2 + 28);
  const need = [];
  for (const ev of model.events) {
    if (ev.type === 'msg') {
      const a = idx.get(ev.e.a), b = idx.get(ev.e.b);
      if (a === b) { if (a < k - 1) need.push({ lo: a, hi: a + 1, v: 52 + (ev.e.lab ? ev.e.lab.w : 0) }); }
      else need.push({ lo: Math.min(a, b), hi: Math.max(a, b), v: (ev.e.lab ? ev.e.lab.w : 0) + 44 });
    } else if (ev.type === 'note' && ev.ids.length === 2) {
      const a = idx.get(ev.ids[0]), b = idx.get(ev.ids[1]);
      if (a !== b) need.push({ lo: Math.min(a, b), hi: Math.max(a, b), v: ev.w - 30 });
    }
  }
  need.sort((x, y) => (x.hi - x.lo) - (y.hi - y.lo));
  for (const r of need) {
    const have = d.slice(r.lo, r.hi).reduce((t, v) => t + v, 0);
    if (have < r.v) { const add = (r.v - have) / (r.hi - r.lo); for (let i = r.lo; i < r.hi; i++) d[i] += add; }
  }
  const cx = [parts[0].w / 2];
  for (let i = 1; i < k; i++) cx.push(cx[i - 1] + d[i - 1]);
  const X = id => cx[idx.get(id)];

  const edges = [], nodes = [...parts], frames = [];
  const open = [];       // groups being filled
  const closed = [];
  let y = TOP + H + 26, minX = 0, maxX = cx[k - 1] + parts[k - 1].w / 2, noteN = 0;
  const reach = (x1, x2) => { for (const b of open) { b.x1 = Math.min(b.x1, x1); b.x2 = Math.max(b.x2, x2); } minX = Math.min(minX, x1); maxX = Math.max(maxX, x2); };
  for (const ev of model.events) {
    if (ev.type === 'msg') {
      const e = ev.e, ca = X(e.a), cb = X(e.b), lab = e.lab, lh = lab ? lab.h : 0;
      if (e.a === e.b) {
        const ys = y + 6, w = 34;
        edges.push({ e, pts: [{ x: ca, y: ys }, { x: ca + w, y: ys }, { x: ca + w, y: ys + 22 }, { x: ca, y: ys + 22 }], lab: lab ? { x: ca + w + 6, y: ys + 11 - lh / 2, anchor: 'start' } : null });
        reach(ca - 8, ca + w + (lab ? lab.w + 8 : 8));
        y = ys + 22 + 18 + Math.max(0, lh - 22);
      } else {
        const ay = y + lh + 14;
        edges.push({ e, pts: [{ x: ca, y: ay }, { x: cb, y: ay }], lab: lab ? { x: (ca + cb) / 2, y: ay - 6 - lh, anchor: 'middle' } : null });
        reach(Math.min(ca, cb) - 8, Math.max(ca, cb) + 8);
        y = ay + 18;
      }
    } else if (ev.type === 'note') {
      const [a, b] = ev.ids.map(X);
      let x;
      if (ev.where === 'over') { const w = ev.ids.length === 2 ? Math.max(ev.w, Math.abs(b - a) + 40) : ev.w; ev.w = w; x = ev.ids.length === 2 ? Math.min(a, b) - 20 : a - w / 2; }
      else if (ev.where === 'left of') x = a - 12 - ev.w;
      else x = a + 12;
      nodes.push({ id: '_note' + (++noteN), type: 'node', kind: 'store', name: '', note: '', nameLines: [], noteLines: ev.lines, textH: ev.lines.length * 14, padX: 10, w: ev.w, h: ev.h, x, y: y + 4, tags: [], parent: null, iconMarkup: null });
      reach(x, x + ev.w);
      y += ev.h + 18;
    } else if (ev.type === 'blockStart') {
      const b = { block: ev.block, y1: y, x1: Infinity, x2: -Infinity, depth: open.length, dividers: [] };
      open.push(b);
      y += 30;
    } else if (ev.type === 'divider') {
      const b = open[open.length - 1];
      if (b) { b.dividers.push({ y: y + 2, title: ev.title, word: ev.word }); y += 28; }
    } else if (ev.type === 'blockEnd') {
      const b = open.pop();
      if (!b) continue;
      b.y2 = y + 2;
      closed.push(b);
      y += 18;
    }
  }
  const bottom = y + 8;

  // groups: wide enough for what is inside, each one a little wider than the groups it holds
  const byDepth = closed.slice().sort((p, q) => q.depth - p.depth);
  for (const b of byDepth) {
    if (b.x1 === Infinity) { b.x1 = cx[0] - 20; b.x2 = cx[k - 1] + 20; }
    b.x1 -= 14; b.x2 += 14;
    for (const c of closed) if (c !== b && c.depth === b.depth + 1 && c.y1 >= b.y1 && c.y2 <= b.y2) { b.x1 = Math.min(b.x1, c.x1 - 8); b.x2 = Math.max(b.x2, c.x2 + 8); }
    minX = Math.min(minX, b.x1); maxX = Math.max(maxX, b.x2);
  }

  // everything moves right if something reaches past the left edge
  const dx = 16 - minX;
  for (const n of nodes) { if (n.kind === 'store' && n.id.startsWith('_note')) n.x += dx; else { n.x = cx[idx.get(n.id)] - n.w / 2 + dx; n.y = TOP; } }
  for (const r of edges) { r.pts.forEach(p => { p.x += dx; }); if (r.lab) r.lab.x += dx; }
  const lifelines = parts.map((n, i) => ({ e: { a: n.id, b: n.id, tags: ['muted'], dashed: true, start: false, end: false, label: '', lab: null, lifeline: true }, pts: [{ x: cx[i] + dx, y: TOP + H }, { x: cx[i] + dx, y: bottom }], lab: null }));
  const dividers = [];
  for (const b of closed) {
    const f = { type: 'frame', id: '_seq' + frames.length, title: b.block.kind + (b.block.title ? '  ' + b.block.title : ''), tags: ['grey'], items: [], parent: null };
    f.titleW = measure(f.title, FONT_TITLE);
    frames.push({ f, x: b.x1 + dx, y: b.y1, w: b.x2 - b.x1, h: b.y2 - b.y1, depth: b.depth, titleLeft: true });
    for (const dv of b.dividers) {
      const lab = dv.title ? { lines: [dv.word + '  ' + dv.title], w: measure(dv.word + '  ' + dv.title, FONT_NOTE), h: 13 } : null;
      dividers.push({ e: { a: '', b: '', tags: ['muted'], dashed: true, start: false, end: false, label: dv.title, lab, divider: true }, pts: [{ x: b.x1 + dx, y: dv.y }, { x: b.x2 + dx, y: dv.y }], lab: lab ? { x: b.x1 + dx + 8, y: dv.y + 4, anchor: 'start' } : null });
    }
  }
  frames.sort((p, q) => p.depth - q.depth);
  const rm = { nodes, frames, edges: [...lifelines, ...dividers, ...edges], rails: [], width: maxX + dx + 16, height: bottom + 16, model, notes: [] };
  return rm;
}

// A link that goes across, down, across, down, across (or down, across, down, across, down) has one step more
// than it needs: ELK's channel assignment put two runs side by side where one would do. When one run in the
// gap, at the place farthest from frame borders, is clear of nodes and other links, the link takes that.
/** @param {import('../types').Drawing} rm */
function simplifySnakes(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  for (const r of rm.edges) {
    if (r.e.rail || r.e.lifeline || !r.pts || r.pts.length < 6) continue;
    const q = simplifyPts(r.pts);
    if (q.length !== 6) continue;
    const vertical = eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x) && eq(q[3].y, q[4].y) && eq(q[4].x, q[5].x);
    const horizontal = eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y) && eq(q[3].x, q[4].x) && eq(q[4].y, q[5].y);
    if (vertical === horizontal) continue;
    const A = vertical ? 'y' : 'x';       // A runs along the link's direction
    const a0 = q[0][A], a5 = q[5][A], dir = Math.sign(a5 - a0);
    if (!dir) continue;
    // the two runs across, and a few places between them, each far enough from both ends for a link to turn (10px, as
    // drawingFaults asks)
    const m1 = q[1][A], m2 = q[3][A];
    if (Math.sign(m1 - a0) !== dir || Math.sign(a5 - m2) !== dir) continue;
    const cands = [m1, m2, (m1 + m2) / 2, (a0 + a5) / 2].filter(v => Math.sign(v - a0) === dir && Math.sign(a5 - v) === dir && Math.abs(v - a0) >= 10 - 1e-6 && Math.abs(a5 - v) >= 10 - 1e-6);
    const borderGap = v => Math.min(Infinity, ...rm.frames.filter(f => (vertical
      ? Math.min(q[0].x, q[5].x) < f.x + f.w && f.x < Math.max(q[0].x, q[5].x)
      : Math.min(q[0].y, q[5].y) < f.y + f.h && f.y < Math.max(q[0].y, q[5].y)))
      .flatMap(f => vertical ? [Math.abs(v - f.y), Math.abs(v - f.y - f.h)] : [Math.abs(v - f.x), Math.abs(v - f.x - f.w)]));
    const segs = v => vertical
      ? [{ x1: q[0].x, x2: q[0].x, y1: Math.min(a0, v), y2: Math.max(a0, v) }, { x1: Math.min(q[0].x, q[5].x), x2: Math.max(q[0].x, q[5].x), y1: v, y2: v }, { x1: q[5].x, x2: q[5].x, y1: Math.min(a5, v), y2: Math.max(a5, v) }]
      : [{ y1: q[0].y, y2: q[0].y, x1: Math.min(a0, v), x2: Math.max(a0, v) }, { y1: Math.min(q[0].y, q[5].y), y2: Math.max(q[0].y, q[5].y), x1: v, x2: v }, { y1: q[5].y, y2: q[5].y, x1: Math.min(a5, v), x2: Math.max(a5, v) }];
    const clear = v => segs(v).every(sg => !rm.nodes.some(n => n.x !== undefined && sg.x1 < n.x + n.w - 0.5 && n.x + 0.5 < sg.x2 + (sg.x1 === sg.x2 ? 0.01 : 0) && sg.y1 < n.y + n.h - 0.5 && n.y + 0.5 < sg.y2 + (sg.y1 === sg.y2 ? 0.01 : 0))) &&
      // only the new run across can lie along another link: the first and last run are where they were
      !segs(v).filter((sg, i) => i === 1).some(sg => rm.edges.some(o => {
        if (o === r || !o.pts) return false;
        for (let i = 1; i < o.pts.length; i++) {
          const u = o.pts[i - 1], w = o.pts[i];
          if (sg.y1 === sg.y2 && eq(u.y, w.y) && Math.abs(u.y - sg.y1) < 3 && Math.min(u.x, w.x) < sg.x2 && sg.x1 < Math.max(u.x, w.x)) return true;
          if (sg.x1 === sg.x2 && eq(u.x, w.x) && Math.abs(u.x - sg.x1) < 3 && Math.min(u.y, w.y) < sg.y2 && sg.y1 < Math.max(u.y, w.y)) return true;
        }
        return false;
      }));
    let best = null;
    for (const v of cands) { if (!clear(v)) continue; const g = Math.min(borderGap(v), 40); if (!best || g > best.g + 0.5) best = { v, g }; }
    if (!best) continue;
    const v = best.v;
    r.pts = vertical ? [q[0], { x: q[0].x, y: v }, { x: q[5].x, y: v }, q[5]] : [q[0], { x: v, y: q[0].y }, { x: v, y: q[5].y }, q[5]];
  }
}

// A link label that a link, a node or another label runs through moves to the nearest clear place along its
// own link (above or below a horizontal stretch, left or right of a vertical one). Labels that are clear are
// not touched, so a diagram that was fine stays exactly as it was. ELK keeps labels off nodes but not off
// the other links, which is where the strike-throughs came from.
// The box a link's label covers, wherever it is drawn: beside its link (anchored at its start, middle or end), on a
// level stretch of its link (lab.on, anchored as the others), turned along an upright stretch of its link (lab.turn,
// centred on lab.x, lab.y), or as a number on its link (lab.num, centred there). Every reader of a label's place asks this, so a new way of drawing a label is one change here
function labelBox(r, lab = r.lab, L = r.e.lab) {
  if (lab.turn) return { x: lab.x - L.h / 2, y: lab.y - L.w / 2, w: L.h, h: L.w };
  if (lab.num) return { x: lab.x - NUM_R, y: lab.y - NUM_R, w: 2 * NUM_R, h: 2 * NUM_R };
  return { x: lab.anchor === 'middle' ? lab.x - L.w / 2 : lab.anchor === 'end' ? lab.x - L.w : lab.x, y: lab.y, w: L.w, h: L.h };
}
// a label drawn on its own link (turned along it, or a number on it) is not crossed by that link: it is meant to sit
// there, its halo breaking the line; a label beside its link that lies across it is (it cannot be read)
const onOwnLink = r => !!(r.lab && (r.lab.turn || r.lab.num || r.lab.on));
const NUM_R = 7;

// a curve's points cut into stretches of a few pieces each, each one level or upright by its main direction (for
// places beside it)
function alongCurve(pts) {
  const out = [];
  let tot = 0;
  for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const step = Math.max(24, tot / 8);
  let from = 0, len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (len >= step || i === pts.length - 1) {
      const a = pts[from], b = pts[i];
      // level when it runs more across than up or down: the places then go above and below it
      out.push(Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? [a, { x: b.x, y: a.y }] : [a, { x: a.x, y: b.y }]);
      from = i; len = 0;
    }
  }
  return out;
}

/**
 * @param {import('./types').Drawing} rm
 * @param {import('./types').Measure} measure
 */
function placeLabels(rm, measure) {
  // a box for a label (its own size unless another shape is given)
  const boxOf = (lab, e, shape) => {
    const w = shape ? shape.w : e.lab.w, h = shape ? shape.h : e.lab.h;
    const x0 = lab.anchor === 'middle' ? lab.x - w / 2 : lab.anchor === 'end' ? lab.x - w : lab.x;
    return { x: x0, y: lab.y, w, h };
  };
  const hitSeg = (b, a, p) => Math.min(a.x, p.x) < b.x + b.w && b.x < Math.max(a.x, p.x) && Math.min(a.y, p.y) < b.y + b.h && b.y < Math.max(a.y, p.y);
  const labelled = rm.edges.filter(r => r.lab && r.e.lab && r.pts && r.pts.length > 1 && !r.e.lifeline && !r.e.divider);
  const placed = [];       // boxes of labels already settled
  // (own: whether the label's own link counts; not for a label drawn on it)
  const collisions = (r, b, own = true) => {
    let n = 0;
    for (const o of rm.edges) {
      if (!o.pts || (!own && o === r)) continue;
      // crossing a link is worse than standing a little away from its own (below): a label crossed reads as the
      // other link's
      // (its own link as well: a label lying across its own line is as unreadable)
      for (let i = 1; i < o.pts.length; i++) if (hitSeg(b, o.pts[i - 1], o.pts[i])) n += 2;
    }
    for (const nd of rm.nodes) if (nd.x !== undefined && b.x < nd.x + nd.w && nd.x < b.x + b.w && b.y < nd.y + nd.h && nd.y < b.y + b.h) n += 2;
    for (const q of placed) if (b.x < q.x + q.w + 2 && q.x < b.x + b.w + 2 && b.y < q.y + q.h + 1 && q.y < b.y + b.h + 1) n += 2;
    // a zone's title goes in its top right corner (roomForTitles finds it another place only when that is taken)
    for (const f of rm.frames) {
      if (!f.f.title) continue;
      const tw = (f.f.titleW || f.f.title.length * 6.5) + 24;
      if (b.x < f.x + f.w && f.x + f.w - tw < b.x + b.w && b.y < f.y + 26 && f.y + 4 < b.y + b.h) n += 2;
    }
    // a label straddling a zone's border reads as belonging to neither side
    for (const f of rm.frames) {
      const inY = b.y < f.y + f.h && f.y < b.y + b.h, inX = b.x < f.x + f.w && f.x < b.x + b.w;
      if (inY && [f.x, f.x + f.w].some(v => b.x + 2 < v && v < b.x + b.w - 2)) n += 1;
      if (inX && [f.y, f.y + f.h].some(v => b.y + 2 < v && v < b.y + b.h - 2)) n += 1;
    }
    // a label belongs next to its own link: far from every stretch of it counts as a collision
    let near = Infinity;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], p = r.pts[i];
      const dx = Math.max(0, Math.min(a.x, p.x) - (b.x + b.w), b.x - Math.max(a.x, p.x));
      const dy = Math.max(0, Math.min(a.y, p.y) - (b.y + b.h), b.y - Math.max(a.y, p.y));
      near = Math.min(near, Math.hypot(dx, dy));
    }
    if (near > 16) n += 1;
    return n;
  };
  // places for a label of the given size beside the link, in the order a hint asks for: where 'start' or 'end'
  // (just past the source, just before the target, on the first or last stretch), else anywhere along it; side
  // 'above' / 'below' on a horizontal stretch, 'left' / 'right' on a vertical one (a side that does not fit the
  // stretch leaves both sides open)
  const spotsNear = (r, size, where, side) => {
    const out = [], q = r.pts, n = q.length;
    const idx = where === 'start' ? [1] : where === 'end' ? [n - 1] : q.map((_, i) => i).slice(1);
    for (const i of idx) {
      const a = q[i - 1], p = q[i], horiz = Math.abs(a.y - p.y) < 0.5, len = Math.hypot(p.x - a.x, p.y - a.y);
      if (len < 1) continue;
      const ux = (p.x - a.x) / len, uy = (p.y - a.y) / len;
      let at;
      if (where) {
        // measured from the end the label belongs to; past an arrowhead it keeps a little further off
        const head = where === 'end' ? r.e.end : r.e.start;
        const gap = (horiz ? size.w / 2 : size.h / 2) + 8 + (head ? 8 : 0);
        at = [0, 10, 20, 40].map(k => gap + k).filter(d => d <= len - 4).map(d => where === 'start' ? d : len - d);
        if (!at.length) at = [len / 2];
      } else at = [0.5, 0.3, 0.7, 0.15, 0.85].map(f => f * len);
      const sides = horiz ? (side === 'above' || side === 'below' ? [side] : ['above', 'below']) : (side === 'left' || side === 'right' ? [side] : ['right', 'left']);
      for (const d of at) {
        const mx = a.x + ux * d, my = a.y + uy * d;
        for (const sd of sides) {
          if (sd === 'above') out.push({ x: mx, y: my - 4 - size.h, anchor: 'middle' });
          else if (sd === 'below') out.push({ x: mx, y: my + 4, anchor: 'middle' });
          else if (sd === 'right') out.push({ x: mx + 6, y: my - size.h / 2, anchor: 'start' });
          else out.push({ x: mx - 6, y: my - size.h / 2, anchor: 'end' });
        }
      }
    }
    return out;
  };
  const hintOf = e => {
    const t = e.tags || [];
    return { where: t.includes('label-start') ? 'start' : t.includes('label-end') ? 'end' : null,
      side: ['above', 'below', 'left', 'right'].find(sd => t.includes('label-' + sd)) || null };
  };
  const linkName = e => `${e.a} ${e.op} ${e.b}`;
  for (const r of labelled) {
    const w = r.e.lab.w, h = r.e.lab.h;
    // a link that says where its label goes: the first free place there; otherwise placed as any other label
    const hint = hintOf(r.e);
    if (hint.where || hint.side) {
      const c = spotsNear(r, r.e.lab, hint.where, hint.side).map(lab => ({ lab, b: boxOf(lab, r.e) })).find(x => collisions(r, x.b) === 0);
      if (c) { r.lab = c.lab; placed.push(c.b); continue; }
      (rm.notes = rm.notes || []).push(`The label of ${linkName(r.e)} has no free place where its tags ask (${(r.e.tags || []).filter(t => t.startsWith('label-')).join(' ')}): it is placed where there is room.`);
    }
    const cur = boxOf(r.lab, r.e);
    if (collisions(r, cur) === 0) {
      // clear already; but a label below a horizontal stretch reads better above it, when that is clear too
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], p = r.pts[i];
        if (Math.abs(a.y - p.y) > 0.5 || !(Math.min(a.x, p.x) - 2 < cur.x + cur.w / 2 && cur.x + cur.w / 2 < Math.max(a.x, p.x) + 2)) continue;
        if (Math.abs(cur.y - a.y) < 10 && cur.y >= a.y - 1) {
          const lab = { x: cur.x + cur.w / 2, y: a.y - 4 - h, anchor: 'middle' };
          const up = boxOf(lab, r.e);
          if (collisions(r, up) === 0) { r.lab = lab; placed.push(up); cur.moved = true; }
        }
        break;
      }
      if (!cur.moved) placed.push(cur);
      continue;
    }
    const cands = [];
    // the same label on two lines is narrower: a second shape to try when the single line has no room
    const words = r.e.lab.lines.length === 1 ? r.e.lab.lines[0].split(' ') : [];
    let two = null;
    if (measure && words.length > 1 && r.e.lab.w > 70) {
      let best = 0, bestGap = Infinity;
      for (let i = 1; i < words.length; i++) { const a = measure(words.slice(0, i).join(' '), FONT_NOTE), b = measure(words.slice(i).join(' '), FONT_NOTE); if (Math.abs(a - b) < bestGap) { bestGap = Math.abs(a - b); best = i; } }
      const lines = balanceRuns([words.slice(0, best).join(' '), words.slice(best).join(' ')]);
      two = { lines, w: Math.ceil(Math.max(...lines.map(l => measure(l, FONT_NOTE)))) + 6, h: 2 * 13 + 2 };
    }
    // (a curve is drawn as many short pieces: its places are taken along its whole length, beside the piece there)
    const stretches = r.bez ? alongCurve(r.pts) : r.pts.map((p, i) => [r.pts[i - 1], p]).slice(1);
    for (const [a, p] of stretches) {
      const horizontal = Math.abs(a.y - p.y) < 0.5, len = Math.hypot(p.x - a.x, p.y - a.y);
      if (len < 18) continue;
      for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const mx = a.x + (p.x - a.x) * f, my = a.y + (p.y - a.y) * f;
        for (const shape of two ? [null, two] : [null]) {
          const hh = shape ? shape.h : h;
          if (horizontal) cands.push({ shape, lab: { x: mx, y: my - 4 - hh, anchor: 'middle' } }, { shape, lab: { x: mx, y: my + 4, anchor: 'middle' } });
          else cands.push({ shape, lab: { x: mx + 6, y: my - hh / 2, anchor: 'start' } }, { shape, lab: { x: mx - 6, y: my - hh / 2, anchor: 'end' } });
        }
      }
    }
    let best = null;
    for (const c of cands) {
      const b = boxOf(c.lab, r.e, c.shape);
      const n = collisions(r, b);
      const dist = Math.hypot(b.x + b.w / 2 - (cur.x + w / 2), b.y + b.h / 2 - (cur.y + h / 2));
      const score = n * 1000 + dist + (c.shape ? 150 : 0);
      if (!best || score < best.score) best = { score, n, lab: c.lab, b, shape: c.shape };
    }
    if (best && best.n < collisions(r, cur)) {
      r.lab = best.lab; placed.push(best.b);
      if (best.shape) r.e.lab = { ...r.e.lab, lines: best.shape.lines, w: best.shape.w, h: best.shape.h };
    } else placed.push(cur);
  }
  // a label with no clear place beside its link (crossed, or over a box or another label, as when many links run side
  // by side and the room between them is taken) goes on its link, its halo breaking the line: along a straight stretch
  // long enough for it, clear of both ends and their arrowheads (turned on an upright stretch); when no stretch is long
  // enough, or the label has more than one line, as a number on the link, its text listed under the drawing. When
  // even that has no clear place, the label stays where it was
  const END = 18;          // kept clear at each end of a stretch: the arrowhead and a little air
  // (only a real collision sends it there, one that counts 2: crossed by a link, over a box, another label or a zone's
  // title; or a place so far from its link that it reads as no one's. A label across a zone's border still reads
  // better beside its link than as a number)
  // (first the labels that must move are found, each judged where the others are; then all of them are set aside,
  // so one still waiting its turn across another's link does not block that one's place; then each is placed)
  const boxAt = b => placed.findIndex(q => q.x === b.x && q.y === b.y && q.w === b.w && q.h === b.h);
  const movers = labelled.filter(r => {
    const b0 = labelBox(r), at = boxAt(b0);
    // (its own box, settled above, is set aside while it is judged: a label does not collide with itself)
    if (at >= 0) placed.splice(at, 1);
    // (far: more than 16px from every stretch of its own link, where it can no longer be told whose it is)
    const P = r.pts, far = !P.some((p, i) => i && Math.hypot(Math.max(0, Math.min(P[i - 1].x, p.x) - (b0.x + b0.w), b0.x - Math.max(P[i - 1].x, p.x)), Math.max(0, Math.min(P[i - 1].y, p.y) - (b0.y + b0.h), b0.y - Math.max(P[i - 1].y, p.y))) <= 16);
    const move = collisions(r, b0) >= 2 || far;
    placed.push(b0);
    return move;
  });
  for (const r of movers) { const at = boxAt(labelBox(r)); if (at >= 0) placed.splice(at, 1); }
  for (const r of movers) {
    const b0 = labelBox(r);
    const L = r.e.lab, stretches = [];
    const Q = r.pts;
    for (let i = 1; i < Q.length; i++) {
      const a = Q[i - 1], p = Q[i], len = Math.abs(p.x - a.x) + Math.abs(p.y - a.y);
      // (an end of the link keeps END clear, for its arrowhead; a bend only its rounded corner)
      if (len > 0.5) stretches.push({ a, p, len, level: Math.abs(a.y - p.y) < 0.5, e0: i === 1 ? END : 8, e1: i === Q.length - 1 ? END : 8 });
    }
    stretches.sort((u, v) => v.len - u.len);
    // places along a stretch for something `size` long, clear of both its ends
    // (every 6px from its middle outwards, so a crowd of labels on parallel links can take turns along them)
    // (a number, a filled dot, may cover the start of a rounded corner: at a bend it keeps only 2px clear)
    const along = (st, size, dot) => {
      const e0 = dot && st.e0 < END ? 2 : st.e0, e1 = dot && st.e1 < END ? 2 : st.e1;
      const lo = e0 + size / 2, hi = st.len - e1 - size / 2, mid = (lo + hi) / 2, out = [];
      if (hi < lo) return out;
      for (let k = 0; mid - k >= lo || mid + k <= hi; k += 6) for (const d of k ? [mid - k, mid + k] : [mid]) if (d >= lo && d <= hi) out.push(d);
      return out.map(d => ({ x: st.a.x + Math.sign(st.p.x - st.a.x) * d, y: st.a.y + Math.sign(st.p.y - st.a.y) * d }));
    };
    let got = null;
    if (L.lines.length === 1) for (const st of stretches) {
      for (const m of along(st, L.w)) {
        const lab = st.level ? { x: m.x, y: m.y - L.h / 2, anchor: 'middle', on: true } : { x: m.x, y: m.y, turn: true };
        const b = labelBox(r, lab);
        if (collisions(r, b, false) === 0) { got = { lab, b }; break; }
      }
      if (got) break;
    }
    if (!got) for (const st of stretches) {
      for (const m of along(st, 2 * NUM_R, true)) {
        const lab = { x: m.x, y: m.y, num: true }, b = labelBox(r, lab);
        if (collisions(r, b, false) === 0) { got = { lab, b }; break; }
      }
      if (got) break;
    }
    if (got) { r.lab = got.lab; placed.push(got.b); } else placed.push(b0);
  }
  // links between the same two boxes run side by side: when one of their labels had to go on its line, all of them do,
  // where each fits on its own line, so the group reads one way (a label left beside its line among labels on theirs
  // reads as someone else's)
  {
    const pairOf = r => [r.e.a, r.e.b].sort().join('|');
    const groups = new Map();
    for (const r of labelled) { const k = pairOf(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const g of groups.values()) {
      if (g.length < 2 || !g.some(r => r.lab.turn || r.lab.on) || g.every(r => r.lab.turn || r.lab.on || r.lab.num)) continue;
      for (const r of g) {
        if (r.lab.turn || r.lab.on || r.lab.num || r.e.lab.lines.length !== 1) continue;
        const b0 = labelBox(r), at = placed.findIndex(q => q.x === b0.x && q.y === b0.y && q.w === b0.w && q.h === b0.h);
        if (at >= 0) placed.splice(at, 1);
        let got = null;
        const L = r.e.lab;
        for (let i = 1; i < r.pts.length && !got; i++) {
          const a = r.pts[i - 1], p = r.pts[i], len = Math.abs(p.x - a.x) + Math.abs(p.y - a.y), level = Math.abs(a.y - p.y) < 0.5;
          const e0 = i === 1 ? END : 8, e1 = i === r.pts.length - 1 ? END : 8, lo = e0 + L.w / 2, hi = len - e1 - L.w / 2;
          for (let k = 0; !got && (lo + hi) / 2 - k >= lo; k += 6) for (const d of k ? [(lo + hi) / 2 - k, (lo + hi) / 2 + k] : [(lo + hi) / 2]) {
            if (d < lo || d > hi) continue;
            const m = { x: a.x + Math.sign(p.x - a.x) * d, y: a.y + Math.sign(p.y - a.y) * d };
            const lab = level ? { x: m.x, y: m.y - L.h / 2, anchor: 'middle', on: true } : { x: m.x, y: m.y, turn: true }, b = labelBox(r, lab);
            if (collisions(r, b, false) === 0) { got = { lab, b }; break; }
          }
        }
        if (got) { r.lab = got.lab; placed.push(got.b); } else placed.push(b0);
      }
    }
  }
  // labels at the ends of a link (a -> b : eth0 | uplink | port 24): beside its first and last stretch, just
  // past the source and just before the target, on whichever side is free
  for (const r of rm.edges) {
    if (!r.pts || r.pts.length < 2 || r.e.lifeline || r.e.divider || (!r.e.labS && !r.e.labE)) continue;
    r.endLabs = [];
    for (const [where, size] of [['start', r.e.labS], ['end', r.e.labE]]) {
      if (!size) continue;
      const cands = spotsNear(r, size, where, null).map(lab => { const b = boxOf(lab, r.e, size); return { lab, b, n: collisions(r, b) }; });
      if (!cands.length) continue;
      const best = cands.find(c => c.n === 0) || cands.reduce((m, c) => c.n < m.n ? c : m);
      if (best.n) (rm.notes = rm.notes || []).push(`The label at the ${where} of ${linkName(r.e)} has no free place: it is drawn over what is there.`);
      r.endLabs.push({ lab: best.lab, size });
      placed.push(best.b);
    }
  }
}

// A link that runs through a node that is not one of its ends is routed again: an orthogonal route on the
// grid of lines just outside every node, the shortest with the fewest bends, from where it leaves its source to
// the side of its target that its route reaches first. Links that are clear are not touched.
// Things with a box, filed in square cells, so a question about one place looks only at what is near it.
// near(x0, y0, x1, y1) returns every item whose box touches the cells that rectangle covers (each once, in the order
// they were given): a superset of what actually touches it, for the caller's own exact test.
function cellIndex(items, C = 96) {
  const cells = new Map();
  const cell = (cx, cy) => cx * 100003 + cy;
  const always = [];     // an item with no finite box is in every answer (the caller's test decides)
  items.forEach((it, n) => {
    if (![it.x0, it.y0, it.x1, it.y1].every(Number.isFinite)) { always.push(n); return; }
    for (let cx = Math.floor(it.x0 / C); cx <= Math.floor(it.x1 / C); cx++) for (let cy = Math.floor(it.y0 / C); cy <= Math.floor(it.y1 / C); cy++) {
      const k = cell(cx, cy); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(n);
    }
  });
  const seen = new Uint32Array(items.length); let stamp = 0;
  return {
    near(x0, y0, x1, y1) {
      stamp++;
      const hit = [];
      for (const n of always) { seen[n] = stamp; hit.push(n); }
      for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++) for (let cy = Math.floor(y0 / C); cy <= Math.floor(y1 / C); cy++) {
        const a = cells.get(cell(cx, cy)); if (!a) continue;
        for (const n of a) if (seen[n] !== stamp) { seen[n] = stamp; hit.push(n); }
      }
      return hit.sort((p, q) => p - q).map(n => items[n].v);
    },
    // each item near, once, in no set order, until fn returns true (then true): for tests whose answer does not
    // depend on the order (any, or a count), without the list near() builds
    some(x0, y0, x1, y1, fn) {
      stamp++;
      for (const n of always) { seen[n] = stamp; if (fn(items[n].v)) return true; }
      for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++) for (let cy = Math.floor(y0 / C); cy <= Math.floor(y1 / C); cy++) {
        const a = cells.get(cell(cx, cy)); if (!a) continue;
        for (const n of a) if (seen[n] !== stamp) { seen[n] = stamp; if (fn(items[n].v)) return true; }
      }
      return false;
    },
  };
}

// A priority queue of [cost, id], the cheapest first; between equal costs the one pushed first, as a list scanned
// from the front would give.
function minHeap() {
  // (cost, the order pushed, id) in three arrays: no array per entry. As the order pushed is never the same twice, the
  // entries come out in one order only, whatever the heap's shape
  const C = [], Q = [], I = []; let seq = 0;
  const less = (a, b) => C[a] < C[b] || (C[a] === C[b] && Q[a] < Q[b]);
  const swap = (a, b) => { let t = C[a]; C[a] = C[b]; C[b] = t; t = Q[a]; Q[a] = Q[b]; Q[b] = t; t = I[a]; I[a] = I[b]; I[b] = t; };
  const pop = () => {
    const n = C.length - 1;
    swap(0, n);
    C.pop(); Q.pop(); I.pop();
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < n && less(l, m)) m = l;
      if (r < n && less(r, m)) m = r;
      if (m === i) break;
      swap(i, m); i = m;
    }
  };
  const heap = {
    size: () => C.length,
    push(c, id) {
      C.push(c); Q.push(seq++); I.push(id);
      for (let i = C.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; }
    },
    pop() { const top = [C[0], I[0]]; pop(); return top; },
    // the cheapest entry's id, taken out; its cost in heap.cost
    take() { heap.cost = C[0]; const id = I[0]; pop(); return id; },
    cost: 0,
  };
  return heap;
}

// ELK, once per graph: a compile asks for the same layout many times (the layouts tried in turn, the strip folded
// and drawn again), and the answer is the same. ELK writes the positions into the graph it is given and returns it;
// a repeat gets the positions written the same way into its own objects, so the caller cannot tell the difference.
const ELK_CACHE = new WeakMap();          // per diagram: dropped with it
async function elkLayout(model, elk, graph) {
  let cache = ELK_CACHE.get(model);
  if (!cache) ELK_CACHE.set(model, cache = new Map());
  const k = JSON.stringify(graph);
  const hit = cache.get(k);
  if (hit) { assignDeep(graph, JSON.parse(hit)); return graph; }
  const res = await elk.layout(graph);
  cache.set(k, JSON.stringify(res));
  return res;
}
function assignDeep(dst, src) {
  for (const [key, v] of Object.entries(src)) {
    if (Array.isArray(v)) { if (!Array.isArray(dst[key])) dst[key] = []; v.forEach((x, i) => { if (x && typeof x === 'object') { if (!dst[key][i] || typeof dst[key][i] !== 'object') dst[key][i] = Array.isArray(x) ? [] : {}; assignDeep(dst[key][i], x); } else dst[key][i] = x; }); dst[key].length = v.length; }
    else if (v && typeof v === 'object') { if (!dst[key] || typeof dst[key] !== 'object') dst[key] = {}; assignDeep(dst[key], v); }
    else dst[key] = v;
  }
}

// Whether point p, on a side of box b, sits on (or closer than 8px to) a zone border that crosses that box (a bridge
// stands on one): a link leaving or reaching b there sets off along the border
/** @param {import('./types').Drawing} rm */
function endOnBorder(rm, b, p) {
  const lr = Math.abs(p.x - b.x) < 2 || Math.abs(p.x - b.x - b.w) < 2, tb = Math.abs(p.y - b.y) < 2 || Math.abs(p.y - b.y - b.h) < 2;
  return rm.frames.some(f => {
    const acrossX = f.x < b.x + b.w && b.x < f.x + f.w, acrossY = f.y < b.y + b.h && b.y < f.y + f.h;
    return (lr && acrossX && [f.y, f.y + f.h].some(y => y > b.y + 1 && y < b.y + b.h - 1 && Math.abs(p.y - y) < 8)) ||
      (tb && acrossY && [f.x, f.x + f.w].some(x => x > b.x + 1 && x < b.x + b.w - 1 && Math.abs(p.x - x) < 8));
  });
}

/** @param {import('./types').Drawing} rm */
function rerouteBlocked(rm, force, siblingsOnly) {
  const M = 8;                                             // the route keeps this far from every node
  /** @type {any[]} */
  const boxes = rm.nodes.filter(n => n.x !== undefined && n.kind !== 'start');
  const inside = (b, x, y, m) => x > b.x - m + 0.01 && x < b.x + b.w + m - 0.01 && y > b.y - m + 0.01 && y < b.y + b.h + m - 0.01;
  const segHits = (a, p, b, m) => Math.min(a.x, p.x) < b.x + b.w + m - 0.5 && b.x - m + 0.5 < Math.max(a.x, p.x) && Math.min(a.y, p.y) < b.y + b.h + m - 0.5 && b.y - m + 0.5 < Math.max(a.y, p.y);
  for (const r of force ? rm.edges.filter(x => force.has(x)) : rm.edges) {
    const e = r.e;
    if (e.rail || e.lifeline || e.divider || (r.merged && !force) || !r.pts || r.pts.length < 2 || e.a === e.b) continue;
    // a link may end on a zone: its box is the end (the route stops at its border, so what is inside stays in the
    // way of a route that would cut through)
    const zoneBox = id => { const fr = rm.frames.find(f => f.f.id === id); return fr ? { id, x: fr.x, y: fr.y, w: fr.w, h: fr.h, zone: fr.f } : null; };
    /** @type {any} */
    let S = boxes.find(n => n.id === e.a) || zoneBox(e.a), T = boxes.find(n => n.id === e.b) || zoneBox(e.b);
    if (!S || !T) continue;
    // the points may run either way round (a link written with <-): S is the node at the first point
    const dd = (n, p) => Math.hypot(Math.max(n.x - p.x, 0, p.x - n.x - n.w), Math.max(n.y - p.y, 0, p.y - n.y - n.h));
    if (dd(T, r.pts[0]) < dd(S, r.pts[0])) [S, T] = [T, S];
    const others = boxes.filter(n => n !== S && n !== T);
    // through a node, or brushing past one closer than 6px: both read as touching it
    // a link through or brushing a node; or through its own source or target, arriving from the far side (a stretch
    // across the box's inside, not just touching its edge)
    const blocked = r.pts.some((p, i) => i && (others.some(b => segHits(r.pts[i - 1], p, b, 6)) ||
      [S, T].some(b => !b.zone && !b.cols && !b.span && segHits(r.pts[i - 1], p, b, -3))));
    // a link that turns right against its node (a first or last stretch under 10px) reads as touching it
    const len = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const q0 = simplifyPts(r.pts), n = q0.length;
    const hugs = n > 2 && ((len(q0[n - 2], q0[n - 1]) < 10 && !T.cols && !T.span) || (len(q0[0], q0[1]) < 10 && !S.cols && !S.span));
    // a stretch that runs along a frame border, closer than 8px, for more than 20px
    const along = r.pts.some((p, i) => i && rm.frames.some(f => {
      const a = r.pts[i - 1];
      if (Math.abs(a.x - p.x) < 0.5) return Math.min(Math.max(a.y, p.y), f.y + f.h) - Math.max(Math.min(a.y, p.y), f.y) > 20 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8);
      if (Math.abs(a.y - p.y) < 0.5) return Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 20 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8);
      return false;
    }));
    // an end where a zone border crosses its box (a bridge), on that border or closer than 8px: the link sets off
    // along the border, however short the stretch (every link of the box, in or out, each against the others)
    const border = !!S.zone || !!T.zone ? false : [[r.pts[0], S], [r.pts[r.pts.length - 1], T]].some(([p, b]) => !b.cols && !b.span && b.kind !== 'junction' && endOnBorder(rm, b, p));
    const along2 = along || border;
    // a link with three or more bends is tried again too, and kept only if the new route is clearly shorter:
    // it catches the detours (out one way, round, and back) that a layout leaves behind
    const curCost = q0.reduce((t, p, i) => i ? t + len(q0[i - 1], p) : 0, 0) + 60 * Math.max(0, q0.length - 2);
    const detour = !force && !blocked && !hugs && !along2 && q0.length >= 5;
    // a link that crosses another link leaving or reaching the same node: it may leave by another side (a pass of its
    // own, last, once the links are spread and pulled apart, so the new route is judged as it will be drawn)
    const sibling = !!siblingsOnly && !force && !blocked && !hugs && !along2 && !detour && rm.edges.some(o => o !== r && o.pts && (o.e.a === e.a || o.e.b === e.a || o.e.a === e.b || o.e.b === e.b) &&
      r.pts.some((p, i) => i && o.pts.some((q, j) => j && crossSeg(r.pts[i - 1], p, o.pts[j - 1], q))));
    if (siblingsOnly ? !sibling : (!force && !blocked && !hugs && !along2 && !detour)) continue;
    // first choice: one straight line, when the two nodes overlap across the gap between them (not in the pass for
    // links crossing their siblings: there a new route must prove it crosses less)
    if (!siblingsOnly && !S.cols && !S.span && !T.cols && !T.span) {
      const ox0 = Math.max(S.x, T.x) + 10, ox1 = Math.min(S.x + S.w, T.x + T.w) - 10;
      const oy0 = Math.max(S.y, T.y) + 10, oy1 = Math.min(S.y + S.h, T.y + T.h) - 10;
      // (the middle of the overlap, or another place in it when the middle is on a zone border crossing either box)
      const at = (a0, a1) => [0.5, 0.25, 0.75, 1 / 3, 2 / 3, 0, 1].map(k => a0 + (a1 - a0) * k);
      let sts = [];
      if (ox1 >= ox0) sts = at(ox0, ox1).map(x => S.y + S.h <= T.y ? [{ x, y: S.y + S.h }, { x, y: T.y }] : T.y + T.h <= S.y ? [{ x, y: S.y }, { x, y: T.y + T.h }] : null);
      else if (oy1 >= oy0) sts = at(oy0, oy1).map(y => S.x + S.w <= T.x ? [{ x: S.x + S.w, y }, { x: T.x, y }] : T.x + T.w <= S.x ? [{ x: S.x, y }, { x: T.x + T.w, y }] : null);
      const st = sts.find(c => c && !endOnBorder(rm, S, c[0]) && !endOnBorder(rm, T, c[1]));
      if (st && !others.some(b => segHits(st[0], st[1], b, 4))) { r.pts = st; continue; }
    }
    // no route from S to T is shorter than the gap between them, with a bend when they share no row or column: a
    // detour (kept only at 0.8 of its length) or a link crossing its siblings (kept only when no longer) that cannot
    // be that short is not searched for (the same drawings, with the search they would refuse left out)
    const gapX = Math.max(0, S.x - T.x - T.w, T.x - S.x - S.w), gapY = Math.max(0, S.y - T.y - T.h, T.y - S.y - S.h);
    const least = gapX + gapY + (gapX > 0 && gapY > 0 ? 60 : 0);
    if ((detour && least > curCost * 0.8 + 0.01) || (sibling && least > curCost + 0.01)) continue;
    // where it leaves: as it did, a short way straight out of its side
    let p0 = r.pts[0];
    const sideOf = (b, p) => Math.abs(p.x - b.x) < 2 ? [-1, 0] : Math.abs(p.x - b.x - b.w) < 2 ? [1, 0] : Math.abs(p.y - b.y) < 2 ? [0, -1] : [0, 1];
    const [dx0, dy0] = sideOf(S, p0);
    const nearB = (v, vert) => rm.frames.some(f => vert ? Math.abs(v - f.x) < 9 || Math.abs(v - f.x - f.w) < 9 : Math.abs(v - f.y) < 9 || Math.abs(v - f.y - f.h) < 9);
    // a stub long enough that the turn after it is not on a frame border: the first such place within 44px (12px out
    // when there is none); and, out of nested zones whose borders are too close together to turn between, a second
    // one, past the last of them (140px at most, never into a box). Both are offered to the search below, each priced
    // by its length past 12px, so it takes the long one only where the route it opens is worth the way
    const clearAt = (p, dx, dy, max) => {
      for (let L = 12; L <= max; L += 8) {
        const q = { x: p.x + dx * L, y: p.y + dy * L };
        if (L > 12 && boxes.some(b => b !== S && b !== T && segHits(p, q, b, M - 2))) return null;
        if (!(dx ? nearB(q.x, true) : nearB(q.y, false))) return q;
      }
      return null;
    };
    const stubOuts = (p, dx, dy) => {
      // (12px out when none is clear within 44px: its turn then stands on a border, priced as the drawing's own score
      // prices a stretch along a border, five bends' worth, 500px here, where a bend is 60px and the score's 100px of
      // line is 1)
      const long = clearAt(p, dx, dy, 140), clear = clearAt(p, dx, dy, 44);
      const short = clear || { x: p.x + dx * 12, y: p.y + dy * 12 };
      const out = [{ s: short, cost: Math.abs(short.x - p.x) + Math.abs(short.y - p.y) - 12 + (clear ? 0 : 500) }];
      if (long && (long.x !== short.x || long.y !== short.y)) out.push({ s: long, cost: Math.abs(long.x - p.x) + Math.abs(long.y - p.y) - 12 });
      return out;
    };
    // a start that would send the link up along a frame border slides along its side, away from it
    if (!S.cols && !S.span && S.kind !== 'junction') {
      const along = dy0 ? 'x' : 'y', lo = (dy0 ? S.x : S.y) + 8, hi = (dy0 ? S.x + S.w : S.y + S.h) - 8;
      // (the nearest of these steps; when the border crosses the box itself, a bridge's, and the box is too short for
      // them, a quarter or a third of the side, on the half facing the other end first)
      const lo2 = (dy0 ? S.x : S.y) + 6, span2 = (dy0 ? S.w : S.h) - 12, towards = dy0 ? T.x + T.w / 2 : T.y + T.h / 2;
      if (nearB(p0[along], !!dy0)) for (const v of [16, -16, 28, -28, 40, -40].map(k => p0[along] + k).filter(v => v >= lo && v <= hi).concat(endOnBorder(rm, S, p0) ? [0.25, 0.75, 1 / 3, 2 / 3, 0.15, 0.85].map(k => lo2 + span2 * k).sort((u, w) => Math.abs(u - towards) - Math.abs(w - towards)) : [])) { if (!nearB(v, !!dy0)) { p0 = { ...p0, [along]: v }; break; } }
    }
    // it may also leave from the middle of another side of its source (a little dearer than where it was)
    // the other links' ends on one side of a box, and the places on it clear of them: a quarter of the side away from
    // them, or when both are taken (a side crowded with ends) the middle of the widest gap between them, if it leaves
    // 7px either side (with no place at all to arrive, the link could not be routed again)
    const endsOn = (B, dx, dy) => rm.edges.filter(o => o !== r && o.pts && o.pts.length > 1).flatMap(o => [o.pts[0], o.pts[o.pts.length - 1]]).filter(q => dx ? Math.abs(q.x - (dx < 0 ? B.x : B.x + B.w)) < 2 && q.y > B.y - 1 && q.y < B.y + B.h + 1 : Math.abs(q.y - (dy < 0 ? B.y : B.y + B.h)) < 2 && q.x > B.x - 1 && q.x < B.x + B.w + 1);
    const clearOn = (B, dx, dy, ends) => {
      const out = [];
      for (const k of [0.25, 0.75]) {
        const p = dx ? { x: dx < 0 ? B.x : B.x + B.w, y: B.y + B.h * k } : { x: B.x + B.w * k, y: dy < 0 ? B.y : B.y + B.h };
        if (!ends.some(q => Math.abs(dx ? q.y - p.y : q.x - p.x) < 10)) out.push(p);
      }
      if (!out.length) {
        const lo = (dx ? B.y : B.x) + 6, hi = (dx ? B.y + B.h : B.x + B.w) - 6;
        const at = [lo, ...ends.map(q => dx ? q.y : q.x).filter(v => v > lo && v < hi).sort((a, b) => a - b), hi];
        let w = 0, mid = 0;
        for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > w) { w = at[i] - at[i - 1]; mid = (at[i] + at[i - 1]) / 2; }
        if (w >= 14) out.push(dx ? { x: dx < 0 ? B.x : B.x + B.w, y: mid } : { x: mid, y: dy < 0 ? B.y : B.y + B.h });
      }
      return out;
    };
    const starts = stubOuts(p0, dx0, dy0).map(o => ({ p: p0, s: o.s, d: [dx0, dy0], extra: o.cost }));
    // a [span] node keeps the side a link leaves from, but the link may leave near either end of it, past the links
    // to its stack, instead of between them
    if (S.span && !S.cols) for (const k of [0.04, 0.96]) {
      const p = dy0 ? { x: S.x + S.w * k, y: p0.y } : { x: p0.x, y: S.y + S.h * k };
      if (Math.abs((dy0 ? p.x - p0.x : p.y - p0.y)) < 12 || nearB(dy0 ? p.x : p.y, !!dy0)) continue;
      for (const o of stubOuts(p, dx0, dy0)) starts.push({ p, s: o.s, d: [dx0, dy0], extra: 20 + o.cost });
    }
    if (!S.cols && !S.span && S.kind !== 'junction') for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (dx === dx0 && dy === dy0) continue;
      const p = { x: dx < 0 ? S.x : dx > 0 ? S.x + S.w : S.x + S.w / 2, y: dy < 0 ? S.y : dy > 0 ? S.y + S.h : S.y + S.h / 2 };
      if (nearB(dx ? p.y : p.x, !dx)) continue;
      for (const o of stubOuts(p, dx, dy)) starts.push({ p, s: o.s, d: [dx, dy], extra: 40 + o.cost });
    }
    // where it may arrive: the middle of each side of the target, a short way out
    // where it may arrive: the middle of each side of the target, or level with where it leaves (a straight
    // link when the two overlap); a table or a span node keeps the attachment point it was given
    const pend = r.pts[r.pts.length - 1];
    // a table, a span node or a concentrator keeps the place the link was given on it
    const sides = T.cols || T.span || T.kind === 'junction' ? [sideOf(T, pend)] : [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const ports = [];
    for (const [dx, dy] of sides) {
      const cands = [];
      if (T.cols || T.span || T.kind === 'junction') cands.push({ ...pend });
      else {
        cands.push({ x: dx < 0 ? T.x : dx > 0 ? T.x + T.w : T.x + T.w / 2, y: dy < 0 ? T.y : dy > 0 ? T.y + T.h : T.y + T.h / 2 });
        // (a side whose middle is on a zone border crossing the box, a bridge's: a quarter of it either way as well)
        const mid = cands[cands.length - 1];
        if (endOnBorder(rm, T, mid)) for (const k of [0.25, 0.75]) cands.push(dx ? { x: dx < 0 ? T.x : T.x + T.w, y: T.y + T.h * k } : { x: T.x + T.w * k, y: dy < 0 ? T.y : T.y + T.h });
        if (dy && p0.x > T.x + 10 && p0.x < T.x + T.w - 10) cands.push({ x: p0.x, y: dy < 0 ? T.y : T.y + T.h });
        if (dx && p0.y > T.y + 10 && p0.y < T.y + T.h - 10) cands.push({ x: dx < 0 ? T.x : T.x + T.w, y: p0.y });
      }
      // a side where other links already arrive costs more: arrowheads side by side read as one
      const ends = endsOn(T, dx, dy);
      // and where one already arrives, the new one takes a quarter of the side away from it
      if (ends.length && !T.cols && !T.span && T.kind !== 'junction') cands.splice(0, cands.length, ...clearOn(T, dx, dy, ends));
      // and not where the link would run along a frame border
      for (const p of cands) if (T.cols || T.span || T.kind === 'junction' || !nearB(dx ? p.y : p.x, !dx)) for (const o of stubOuts(p, dx, dy)) ports.push({ p, q: o.s, d: [dx, dy], extra: ends.length * 150 + o.cost });
    }
    // the search: a grid of the lines a route may take (beside the boxes, clear of the zone borders, out of its ends,
    // and the lanes it is given), Dijkstra over it
    const search = (lanes, more) => {
      const from0 = starts.concat(more);
      const xs = new Set([...from0.map(o => o.s.x), ...ports.map(o => o.q.x), ...lanes.x]), ys = new Set([...from0.map(o => o.s.y), ...ports.map(o => o.q.y), ...lanes.y]);
      for (const b of others.concat([S, T])) { xs.add(b.x - M - 2); xs.add(b.x + b.w + M + 2); ys.add(b.y - M - 2); ys.add(b.y + b.h + M + 2); }
      // lines that stay clear of the frame borders: a route is not drawn along a border
      for (const f of rm.frames) { for (const v of [f.x - 14, f.x + 14, f.x + f.w - 14, f.x + f.w + 14]) xs.add(v); for (const v of [f.y - 14, f.y + 14, f.y + f.h - 14, f.y + f.h + 14]) ys.add(v); }
      const keep = new Set([...from0.flatMap(o => [o.s.x, o.s.y]), ...ports.flatMap(o => [o.q.x, o.q.y])]);
      const nearX = v => rm.frames.some(f => Math.abs(v - f.x) < 8 || Math.abs(v - f.x - f.w) < 8), nearY = v => rm.frames.some(f => Math.abs(v - f.y) < 8 || Math.abs(v - f.y - f.h) < 8);
      const X = [...xs].filter(v => keep.has(v) || !nearX(v)).sort((a, b) => a - b), Y = [...ys].filter(v => keep.has(v) || !nearY(v)).sort((a, b) => a - b);
      const all = others.concat([S, T]);
      // nodes and the other links in a coarse grid of cells, so each test below looks only at what is near (the
      // tests are the same; a box or segment far from a move can neither block it nor cross it)
      const boxIx = cellIndex(all.map(b => ({ x0: b.x - M - 1, y0: b.y - M - 1, x1: b.x + b.w + M + 1, y1: b.y + b.h + M + 1, v: b })));
      const NY = Y.length, NK = X.length * NY;
      const key = (i, j) => i * NY + j;
      // whether a grid point is clear of every box, worked out once per point (0 not yet, 1 clear, 2 in a box)
      const freeAt = new Uint8Array(NK);
      const free = (i, j) => {
        const k = key(i, j);
        if (!freeAt[k]) { const x = X[i], y = Y[j]; freeAt[k] = boxIx.some(x, y, x, y, b => inside(b, x, y, M - 1)) ? 2 : 1; }
        return freeAt[k] === 1;
      };
      const ix = new Map(X.map((v, i) => [v, i])), iy = new Map(Y.map((v, j) => [v, j]));
      // (each search prices its own copies of the starts and the ports: a second search starts from the same prices)
      const sts = from0.map(o => ({ ...o })), pls = ports.map(o => ({ ...o }));
      const startAt = new Map(sts.map(o => [key(ix.get(o.s.x), iy.get(o.s.y)), o]));
      const goals = new Map(pls.map(o => [key(ix.get(o.q.x), iy.get(o.q.y)), o]));
      // Dijkstra over (grid point, direction): length plus a price per bend
      // (cost and previous state per state, in flat arrays: -1 for none)
      const BEND = 60, dist = new Float64Array(NK * 4).fill(Infinity), prev = new Int32Array(NK * 4).fill(-1), heap = minHeap();
      const occupied = rm.edges.filter(o => o !== r && o.pts && !o.e.rail && !o.e.lifeline).flatMap(o => o.pts.slice(1).map((p, i) => [o.pts[i], p]));
      const segIx = cellIndex(occupied.map(sg => ({ x0: Math.min(sg[0].x, sg[1].x) - 9, y0: Math.min(sg[0].y, sg[1].y) - 9, x1: Math.max(sg[0].x, sg[1].x) + 9, y1: Math.max(sg[0].y, sg[1].y) + 9, v: sg })));
      const push = (k, d, c) => { const id = k * 4 + d; if (c < dist[id]) { dist[id] = c; heap.push(c, id); } };
      // what a move from one grid point to the next costs, beyond its length (Infinity when a node is in the way);
      // the same whatever direction the route arrived from, so it is worked out once per move
      const moveCost = new Float64Array(NK * 2).fill(NaN);
      const costOf = (i, j, ni, nj) => {
        const mk = Math.min(key(i, j), key(ni, nj)) * 2 + (i === ni ? 1 : 0);
        let v = moveCost[mk];
        if (v === v) return v;
        const P = { x: X[i], y: Y[j] }, Q = { x: X[ni], y: Y[nj] };
        const x0 = Math.min(P.x, Q.x), y0 = Math.min(P.y, Q.y), x1 = Math.max(P.x, Q.x), y1 = Math.max(P.y, Q.y);
        if (boxIx.some(x0, y0, x1, y1, bx => segHits(P, Q, bx, M - 2))) v = Infinity;
        else {
          // running on top of another link is never wanted: it costs as much as a long detour
          let over = false, crossed = 0;
          segIx.some(x0, y0, x1, y1, ([u, w]) => { if (!over && overlapSeg(P, Q, u, w, 8)) over = true; if (crossSeg(P, Q, u, w)) crossed++; return false; });
          v = (over ? 600 : 0) + 40 * crossed;
        }
        moveCost[mk] = v;
        return v;
      };
      const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      // a start whose first stub already lies on another link (the trunk of a bus) is as dear as running on one
      // (closer than 8px counts, as everywhere: two lines that near read as one)
      for (const o of sts) if (occupied.some(([u, w]) => overlapSeg(o.p, o.s, u, w, 8))) o.extra += 600;
      for (const o of pls) if (occupied.some(([u, w]) => overlapSeg(o.q, o.p, u, w, 8))) o.extra = (o.extra || 0) + 600;
      for (const [k, o] of startAt) { const d0 = DIRS.findIndex(([a, b]) => a === o.d[0] && b === o.d[1]); push(k, d0 < 0 ? 0 : d0, o.extra); }
      let best = null;
      while (heap.size()) {
        const id = heap.take(), c = heap.cost;
        // (every state still to come costs at least c, and every move adds to it: once c reaches the best route found,
        // none can be cheaper, nor change the way back along it)
        if (best && c >= best.c) break;
        if (c > dist[id]) continue;
        const k = id >> 2, d = id & 3, i = Math.floor(k / NY), j = k % NY;
        if (goals.has(k)) {
          const o = goals.get(k);
          // arrive straight: the last stretch runs into the side, so the direction must point at the node
          const need = DIRS.findIndex(([a, b]) => a === -o.d[0] && b === -o.d[1]);
          const back = DIRS[d][0] === o.d[0] && DIRS[d][1] === o.d[1];      // arriving the wrong way round
          const total = c + (d === need ? 0 : BEND) + (o.extra || 0);
          if (!back && (!best || total < best.c)) best = { c: total, id, o };
        }
        for (let nd = 0; nd < 4; nd++) {
          const ni = i + DIRS[nd][0], nj = j + DIRS[nd][1];
          if (ni < 0 || nj < 0 || ni >= X.length || nj >= NY) continue;
          const nk = key(ni, nj);
          if (!free(ni, nj) && !goals.has(nk)) continue;
          const onLink = costOf(i, j, ni, nj);
          if (onLink === Infinity) continue;
          const nc = c + Math.abs(X[ni] - X[i]) + Math.abs(Y[nj] - Y[j]) + (nd === d ? 0 : BEND) + onLink, nid = nk * 4 + nd;
          push(nk, nd, nc);
          if (prev[nid] === -1 || dist[nid] === nc) prev[nid] = id;
        }
      }
      if (!best) return null;
      const path = [];
      let from = sts[0];
      for (let id = best.id; id !== -1; id = prev[id]) { const k = id >> 2; path.unshift({ x: X[Math.floor(k / NY)], y: Y[k % NY] }); if (startAt.has(k) && prev[id] === -1) { from = startAt.get(k); break; } if (startAt.has(k) && dist[id] === startAt.get(k).extra) { from = startAt.get(k); break; } }
      return simplifyPts([from.p, ...path, best.o.p]);
    };
    let pts = search({ x: [], y: [] }, []);
    if (!pts) continue;
    // a route found only on top of another link (the grid had no free line where it runs) is searched for again with
    // a lane on either side of every other link's stretches, 10px off it, as a hand draws a line beside one; and where
    // another link already leaves or arrives at the point a start sets off from (two lines from one point read as
    // one), from the places on that side clear of the other ends as well
    if (overlapsLinks(rm, pts, new Set([r]), 8)) {
      const more = [];
      if (!S.cols && !S.span && S.kind !== 'junction') for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const own = dx === dx0 && dy === dy0;
        const p = own ? p0 : { x: dx < 0 ? S.x : dx > 0 ? S.x + S.w : S.x + S.w / 2, y: dy < 0 ? S.y : dy > 0 ? S.y + S.h : S.y + S.h / 2 };
        const ends = endsOn(S, dx, dy);
        if (!ends.some(q => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 4)) continue;
        for (const c of clearOn(S, dx, dy, ends)) if (!nearB(dx ? c.y : c.x, !dx)) for (const o of stubOuts(c, dx, dy)) more.push({ p: c, s: o.s, d: [dx, dy], extra: (own ? 20 : 40) + o.cost });
      }
      const lx = [], ly = [];
      for (const o of rm.edges) if (o !== r && o.pts && !o.e.rail && !o.e.lifeline) for (let i = 1; i < o.pts.length; i++) {
        const a = o.pts[i - 1], b = o.pts[i];
        if (Math.abs(a.x - b.x) < 0.5) lx.push(a.x - 10, a.x + 10);
        if (Math.abs(a.y - b.y) < 0.5) ly.push(a.y - 10, a.y + 10);
      }
      const again = search({ x: lx, y: ly }, more);
      if (again && !overlapsLinks(rm, again, new Set([r]), 8)) pts = again;
    }
    // a route on top of another link is refused, unless the old one runs right through a node: a link through a
    // box reads as joining it, which is worse than two links side by side
    const through = r.pts.some((p, i) => i && others.some(b => segHits(r.pts[i - 1], p, b, -2)));
    if (!through && overlapsLinks(rm, pts, new Set([r])) && (force || !overlapsLinks(rm, r.pts, new Set([r])))) continue;
    // a new route may not cross more links than the old one, unless the old one ran through a node; a detour
    // may cross one more link when the new route is at most half as long (a hop reads better than going round)
    const newCost = pts.reduce((t, p, i) => i ? t + len(pts[i - 1], p) : 0, 0) + 60 * Math.max(0, pts.length - 2);
    const spare = force ? 2 : detour && newCost <= curCost * 0.5 ? 1 : 0;
    if (!blocked && crossingsWith(rm, pts, r) > crossingsWith(rm, r.pts, r) + spare) continue;
    // (crossings with the links of its own two nodes count here: those are the ones a new side avoids)
    const sibX = P => rm.edges.reduce((t, o) => t + (o !== r && o.pts && (o.e.a === e.a || o.e.b === e.a || o.e.a === e.b || o.e.b === e.b) ? P.reduce((u, p, i) => u + (i ? o.pts.filter((q, j) => j && crossSeg(P[i - 1], p, o.pts[j - 1], q)).length : 0), 0) : 0), 0);
    if (sibling && !(crossingsWith(rm, pts, r) + sibX(pts) < crossingsWith(rm, r.pts, r) + sibX(r.pts) && newCost <= curCost && simplifyPts(pts).length <= simplifyPts(r.pts).length)) continue;
    // nor beside another link (closer than 8px they read as one), nor along a zone border, nor over a zone's title
    // band (a zone with a link on its title grows to free it)
    if (sibling && overlapsLinks(rm, pts, new Set([r]), 8)) continue;
    if (sibling && pts.some((p, i) => i && rm.frames.some(f => {
      const a = pts[i - 1];
      if (Math.abs(a.x - p.x) < 0.5) return Math.min(Math.max(a.y, p.y), f.y + f.h) - Math.max(Math.min(a.y, p.y), f.y) > 20 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8);
      if (Math.abs(a.y - p.y) < 0.5) return (Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 20 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8)) || (a.y > f.y && a.y < f.y + 30 && Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 20);
      return false;
    }))) continue;
    if (detour && newCost > curCost * 0.8) continue;
    if (pts.some((p, i) => i && others.some(b => segHits(pts[i - 1], p, b, 0)))) continue;
    // nor one that turns right against a box (unless the old one did too)
    if (turnsAtBox(rm, r, pts) && !turnsAtBox(rm, r, r.pts)) continue;
    r.pts = pts;
  }
  // the first pass, once every link has its route: links held off their way by others are given it back (ripUpReroute)
  if (!force && !siblingsOnly) ripUpReroute(rm);
}

// Rip up and reroute. The router routes one link at a time, each taking the best way for itself given those already
// placed, so a link can take the lane another needed more, and that one goes the long way round. A link whose route
// costs clearly more than it would alone (routed as if no other link were there, by the same router: two bends' worth
// more, 120) is given that route, and the links lying on it are routed again around it; the swap is kept only when the
// drawing is clearer by its own cost and breaks no rule of the drawing (drawingFaults), else everything is put back.
// The worst detours first, six at most.
/** @param {import('./types').Drawing} rm */
function ripUpReroute(rm) {
  const len = q => q.reduce((t, p, i) => i ? t + Math.abs(p.x - q[i - 1].x) + Math.abs(p.y - q[i - 1].y) : 0, 0);
  const price = q => { const s = simplifyPts(q); return len(s) + 60 * Math.max(0, s.length - 2); };
  const live = r => r.pts && r.pts.length > 1 && !r.merged && !r.e.rail && !r.e.lifeline && !r.e.divider && r.e.a !== r.e.b;
  // its route as if it were the only link (the others out of the drawing while it is routed)
  const alone = r => {
    const all = rm.edges, old = r.pts;
    rm.edges = all.filter(o => o === r || o.merged || o.e.rail);
    try { rerouteBlocked(rm, new Set([r])); return r.pts; } finally { r.pts = old; rm.edges = all; }
  };
  // (only a link whose route costs more than any route between its two ends could, two bends' worth over the straight
  // distance and one bend, is routed alone to see: the others are on their way already)
  const bound = r => { const a = r.pts[0], b = r.pts[r.pts.length - 1]; return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5 ? 60 : 0); };
  const worst = rm.edges.filter(r => live(r) && price(r.pts) - bound(r) > 120).map(r => { const ideal = alone(r); return { r, ideal, gain: price(r.pts) - price(ideal) }; }).filter(c => c.gain > 120).sort((a, b) => b.gain - a.gain).slice(0, 6);
  // (a link's route alone depends on its own ends only, the other links out of the drawing: it is routed again only
  // once a rip-up was kept, which may have moved them)
  let kept = false;
  for (const w of worst) {
    const r = w.r, ideal = kept ? alone(r) : w.ideal;
    if (price(r.pts) - price(ideal) <= 120) continue;
    const blockers = rm.edges.filter(o => o !== r && live(o) && o.pts.some((p, j) => j && ideal.some((q, i) => i && overlapSeg(ideal[i - 1], q, o.pts[j - 1], p, 8))));
    if (!blockers.length) continue;
    const snap = snapshotDrawing(rm, rm.model), f0 = drawingFaults(rm), c0 = drawingCost(rm);
    r.pts = ideal;
    rerouteBlocked(rm, new Set(blockers));
    const f1 = drawingFaults(rm);
    if (Object.keys(f1).some(k => f1[k] > f0[k]) || overlapsLinks(rm, r.pts, new Set([r]), 8) || drawingCost(rm) >= c0 - 0.5) restoreDrawing(snap);
    else kept = true;
  }
}

// Links that leave (or reach) one side of a node are put in the order that crosses least: the places where
// they meet the side are shared out again among them, trying every order (up to five links), and the best one
// is kept when it has fewer crossings. A straight link that has to move gets a short step near the node.
/** @param {import('../types').Drawing} rm */
function reorderEnds(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const X = (a, b, c, d) => {                     // proper crossing of two orthogonal segments
    const h1 = eq(a.y, b.y), h2 = eq(c.y, d.y);
    if (h1 === h2) return false;
    const [H0, H1, V0, V1] = h1 ? [a, b, c, d] : [c, d, a, b];
    const y = H0.y, x = V0.x;
    return Math.min(H0.x, H1.x) + 0.5 < x && x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < y && y < Math.max(V0.y, V1.y) - 0.5;
  };
  // two stretches on top of each other (closer than 4px, overlapping by more than 4px) count as a crossing
  const OV = (a, b, c, d) => {
    if (eq(a.y, b.y) && eq(c.y, d.y)) return Math.abs(a.y - c.y) < 4 && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > 4;
    if (eq(a.x, b.x) && eq(c.x, d.x)) return Math.abs(a.x - c.x) < 4 && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > 4;
    return false;
  };
  const cross = (P, Q) => { let n = 0; for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) if (X(P[i - 1], P[i], Q[j - 1], Q[j]) || OV(P[i - 1], P[i], Q[j - 1], Q[j])) n++; return n; };
  const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
  // a merged link takes part at the far end of its branch, where its end is an ordinary arrow; its bus stays put
  // links on a concentrator were put in order when they were placed on it
  const onBar = r => rm.nodes.some(n => n.kind === 'junction' && (n.id === r.e.a || n.id === r.e.b));
  const live = rm.edges.filter(r => r.pts && r.pts.length > 1 && !r.e.rail && !r.e.lifeline && !r.e.divider && r.e.a !== r.e.b && !onBar(r));
  // points in a straight line are dropped first: moving an end moves the next point too, which must be a corner
  for (const r of live) if (r.pts.length > 2) r.pts = simplifyPts(r.pts);
  const orthogonal = q => q.every((p, i) => !i || eq(p.x, q[i - 1].x) || eq(p.y, q[i - 1].y));
  for (const n of rm.nodes) {
    if (n.x === undefined || n.cols || n.span) continue;
    for (const side of ['left', 'right', 'top', 'bottom']) {
      const horiz = side === 'left' || side === 'right';           // the stretch at the node is horizontal
      const sv = side === 'left' ? n.x : side === 'right' ? n.x + n.w : side === 'top' ? n.y : n.y + n.h;
      const ends = [];
      for (const r of live) {
        const q = r.pts, L = q.length;
        for (const at of [0, L - 1]) {
          const p = q[at], nx = q[at === 0 ? 1 : L - 2];
          const on = horiz ? Math.abs(p.x - sv) < 1.5 && p.y > n.y && p.y < n.y + n.h : Math.abs(p.y - sv) < 1.5 && p.x > n.x && p.x < n.x + n.w;
          if (!on || !(horiz ? eq(p.y, nx.y) : eq(p.x, nx.x))) continue;
          if (r.merged && (r.mergeHub === n.id || L < 5)) continue;   // with fewer points the moved corner is on the bus
          ends.push({ r, at });
        }
      }
      if (ends.length < 2 || ends.length > 5) continue;
      const A = horiz ? 'y' : 'x';
      const slots = ends.map(e => e.r.pts[e.at][A]).sort((a, b) => a - b);
      const out = side === 'right' || side === 'bottom' ? 1 : -1;
      // the links as they would be with their end at `pos`
      // the link as it would be with its end at `pos`; a straight link gets a step, near this node (near: true)
      // or near its other end
      const moved = (e, pos, near) => {
        const q = e.r.pts.map(p => ({ ...p })), L = q.length, i = e.at, j = i === 0 ? 1 : L - 2;
        if (eq(q[i][A], pos)) return q;
        if (L === 2) {
          const C = horiz ? 'x' : 'y';
          const sx = near ? q[i][C] + out * 24 : q[j][C] - out * 24;
          const s0 = { ...q[i], [A]: pos };
          const a = { [C]: sx, [A]: pos }, b = { [C]: sx, [A]: q[j][A] };
          return i === 0 ? [s0, a, b, q[1]] : [q[0], b, a, s0];
        }
        q[i] = { ...q[i], [A]: pos }; q[j] = { ...q[j], [A]: pos };
        return q;
      };
      const others = live.filter(r => !ends.some(e => e.r === r));
      const score = sets => {
        let c = 0;
        // links from the same side crossing each other read worst: a fan that twists on itself
        for (let a = 0; a < sets.length; a++) { for (const o of others) c += cross(sets[a], o.pts); for (let b = a + 1; b < sets.length; b++) c += 3 * cross(sets[a], sets[b]); }
        return c;
      };
      // a candidate may not pass within 6px of a node that is not one of its ends, nor run along a frame border
      const hitsNode = (q, r) => q.some((p, i) => {
        if (!i) return false;
        const a = q[i - 1];
        if (rm.nodes.some(m => m.x !== undefined && m.id !== r.e.a && m.id !== r.e.b &&
          Math.min(a.x, p.x) < m.x + m.w + 6 && m.x - 6 < Math.max(a.x, p.x) && Math.min(a.y, p.y) < m.y + m.h + 6 && m.y - 6 < Math.max(a.y, p.y))) return true;
        return rm.frames.some(f => eq(a.x, p.x) ? Math.min(Math.max(a.y, p.y), f.y + f.h) - Math.max(Math.min(a.y, p.y), f.y) > 6 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8)
          : Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 6 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8));
      });
      const now = score(ends.map(e => e.r.pts));
      if (!now) continue;
      let best = null;
      // (each link moved to each place, and each pair of them, comes back in many orders: what it costs is worked out
      // once; the same counts as scoring every order afresh)
      const one = new Map(), two = new Map();
      const at = (k, pos, near) => {
        const key = k + '|' + pos + '|' + near;
        let v = one.get(key);
        if (!v) {
          const e = ends[k], q = moved(e, pos, near), own = e.r.pts;
          // nor turn right against a box where it did not
          const ok = orthogonal(q) && !(q !== own && hitsNode(q, e.r) && !hitsNode(own, e.r)) && !(q !== own && turnsAtBox(rm, e.r, q) && !turnsAtBox(rm, e.r, own));
          v = { key, q, ok, c: ok ? others.reduce((t, o) => t + cross(q, o.pts), 0) : 0 };
          one.set(key, v);
        }
        return v;
      };
      const pair = (u, w) => { const key = u.key + '/' + w.key; let v = two.get(key); if (v === undefined) two.set(key, v = cross(u.q, w.q)); return v; };
      for (const perm of perms(slots)) for (const near of [false, true]) {
        const got = ends.map((e, k) => at(k, perm[k], near));
        if (got.some(g => !g.ok)) continue;
        const sets = got.map(g => g.q);
        let c = 0;
        for (let a = 0; a < got.length; a++) { c += got[a].c; for (let b = a + 1; b < got.length; b++) c += 3 * pair(got[a], got[b]); }
        const bends = sets.reduce((t, q) => t + q.length, 0);
        if (c < now && (!best || c < best.c || (c === best.c && bends < best.bends))) best = { c, bends, sets };
      }
      if (best) ends.forEach((e, k) => { e.r.pts = best.sets[k]; });
    }
  }
}

// Last: two links that still lie on top of each other (not two links of one bus) are pulled apart by routing
// one of them again: the one that is not part of a bus, with the more bends.
/** @param {import('../types').Drawing} rm */
function resolveOverlaps(rm) {
  const E = rm.edges.filter(r => r.pts && r.pts.length > 1 && !r.e.rail && !r.e.lifeline && !r.e.divider && r.e.a !== r.e.b);
  for (let round = 0; round < 3; round++) {
    const victims = new Set();
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
      const A = E[i], B = E[j];
      if (A.merged && B.merged) continue;
      let hit = false;
      for (let a = 1; a < A.pts.length && !hit; a++) for (let b = 1; b < B.pts.length && !hit; b++) if (overlapSeg(A.pts[a - 1], A.pts[a], B.pts[b - 1], B.pts[b], 8)) hit = true;
      if (!hit) continue;
      const pick = A.merged ? B : B.merged ? A : (A.pts.length >= B.pts.length ? A : B);
      if (!victims.has(A) && !victims.has(B)) victims.add(pick);
    }
    if (!victims.size) return;
    rerouteBlocked(rm, victims);
  }
}

// A link with one small step (12px or less) is made straight, by sliding its end along the side of its
// target (or its start along its source), when that side has room and no other link ends there.
/** @param {import('../types').Drawing} rm */
function straightenSmallJogs(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  for (const r of rm.edges) {
    const e = r.e;
    if (e.rail || e.lifeline || r.merged || !r.pts || e.a === e.b) continue;
    const q = simplifyPts(r.pts);
    if (q.length !== 4) continue;
    const S = rm.nodes.find(n => n.id === e.a), T = rm.nodes.find(n => n.id === e.b);
    if (!S || !T || S.cols || T.cols) continue;
    const hv = eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y);
    const vh = eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x);
    if (!hv && !vh) continue;
    const A = hv ? 'y' : 'x', L = hv ? 'h' : 'w';
    const off = q[3][A] - q[0][A];
    if (Math.abs(off) < 0.5 || Math.abs(off) > 12) continue;
    const clear = (node, v, skip) => v >= node[A] + 6 && v <= node[A] + node[L] - 6 &&
      !rm.edges.some(o => o !== r && o.pts && [o.pts[0], o.pts[o.pts.length - 1]].some(p => p !== skip && Math.abs(p[A] - v) < 8 && (hv ? Math.abs(p.x - (skip === 'end' ? q[3].x : q[0].x)) < 2 : Math.abs(p.y - (skip === 'end' ? q[3].y : q[0].y)) < 2)));
    const hit = (a, b) => rm.nodes.some(n => n !== S && n !== T && n.x !== undefined && Math.min(a.x, b.x) < n.x + n.w && n.x < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h && n.y < Math.max(a.y, b.y));
    // a span node keeps its attachment points: only the other end slides
    if (!T.span && clear(T, q[0][A], 'end')) {
      const end = { ...q[3], [A]: q[0][A] };
      if (!hit(q[0], end)) { r.pts = [q[0], end]; continue; }
    }
    if (!S.span && clear(S, q[3][A], 'start')) {
      const st = { ...q[0], [A]: q[3][A] };
      if (!hit(st, q[3])) r.pts = [st, q[3]];
    }
  }
}

// Links that go to (or come from) one node, say the same thing and look the same are merged into a bus: a
// short trunk at the node, a line running along its side, and a branch from each of the others (a dot
// where a branch meets the line in the middle of it). The text is written once. A hand would draw it so;
// ten parallel lines into one box are hard to follow. Needs MIN links; a link that cannot reach the bus
// without crossing a node stays as it was.
/** @param {import('../types').Drawing} rm */
function mergeHubs(rm, MIN = 5) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const T = 8;
  // (a tree's buses, drawn before, have their joints already)
  rm.joins = rm.joins || [];
  const groups = new Map();
  for (const r of rm.edges) {
    const e = r.e;
    if (e.rail || e.lifeline || e.divider || !r.pts || r.pts.length < 2 || e.a === e.b) continue;
    for (const role of ['b', 'a']) {
      const id = e[role];
      const k = [id, role, e.label || '', (e.tags || []).join(','), !!e.dashed, !!e.start, !!e.end].join('|');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
  }
  const used = new Set(), busLines = [];       // the line and trunk of every bus built so far
  const sorted = [...groups.entries()].sort((x, y) => y[1].length - x[1].length);
  for (const [k, list0] of sorted) {
    const list = list0.filter(r => !used.has(r));
    if (list.length < 2) continue;
    const role = k.split('|')[1];
    const hub = rm.nodes.find(n => n.id === list[0].e[role]);
    // a node tagged join asks for it from two links up
    // [gather] on the node (or its older name [join]), or on every one of these links, asks for it from two links up
    const asked = (hub && hub.tags && (hub.tags.includes('gather') || hub.tags.includes('join'))) || list.every(r => (r.e.tags || []).includes('gather'));
    const need = asked ? 2 : MIN;
    if (list.length < need) continue;
    if (!hub || hub.x === undefined || hub.cols || hub.span) continue;
    const rev = role === 'a';
    // every link seen as running toward the hub
    const items = list.map(r => ({ r, P: (rev ? [...r.pts].reverse() : r.pts).map(p => ({ ...p })) }));
    const sideOf = p => {
      const d = /** @type {[string, number, boolean][]} */ ([['top', Math.abs(p.y - hub.y), p.x >= hub.x && p.x <= hub.x + hub.w], ['bottom', Math.abs(p.y - hub.y - hub.h), p.x >= hub.x && p.x <= hub.x + hub.w],
        ['left', Math.abs(p.x - hub.x), p.y >= hub.y && p.y <= hub.y + hub.h], ['right', Math.abs(p.x - hub.x - hub.w), p.y >= hub.y && p.y <= hub.y + hub.h]])
        .filter(x => x[1] <= T && x[2]).sort((a, b) => a[1] - b[1]);
      return d.length ? d[0][0] : null;
    };
    const count = {};
    for (const it of items) { const sd = sideOf(it.P[it.P.length - 1]); if (sd) count[sd] = (count[sd] || 0) + 1; }
    const side = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    if (!side) continue;
    const vert = side === 'top' || side === 'bottom';           // the trunk runs along y
    const dir = side === 'left' || side === 'top' ? 1 : -1;     // direction of travel into the hub
    const M = p => vert ? p.y : p.x, C = p => vert ? p.x : p.y;
    const mk = (m, c) => vert ? { x: c, y: m } : { x: m, y: c };
    const last = items.find(it => sideOf(it.P[it.P.length - 1]) === side).P;
    // a junction is a point on its own bus: the bus line runs through it
    if (hub.kind === 'junction') continue;
    const J = false;
    const endM = J ? M({ x: hub.x + hub.w / 2, y: hub.y + hub.h / 2 }) : M(last[last.length - 1]);
    const trunkC = vert ? hub.x + hub.w / 2 : hub.y + hub.h / 2;
    // a bus and its branches keep 6px clear of every node they do not serve, like any link
    const hits = (a, b, skip) => rm.nodes.some(n => n.x !== undefined && !skip.has(n.id) && Math.min(a.x, b.x) < n.x + n.w + 6 && n.x - 6 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + 6 && n.y - 6 < Math.max(a.y, b.y));
    const ok = items.filter(it => sideOf(it.P[it.P.length - 1]) === side);
    // the bus stands where the branches are short: just past the sources, as near to them as a free place allows
    const build = (busM, zj) => {
      const res = new Map(), taken = [];      // taken: runs across toward the bus already planned {c, m1, m2}
      // (the other links stay where they are while a bus is planned: indexed once for every path tried)
      const others = linkIndex(rm, new Set(ok.map(x => x.r)));
      const inflated = (a, b, skip, g) => rm.nodes.some(n => n.x !== undefined && !skip.has(n.id) && Math.min(a.x, b.x) < n.x + n.w + g && n.x - g < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + g && n.y - g < Math.max(a.y, b.y));
      const bounds = rm.nodes.filter(n => n.x !== undefined);
      const cLo = Math.min(...bounds.map(n => vert ? n.x : n.y)) - 8, cHi = Math.max(...bounds.map(n => vert ? n.x + n.w : n.y + n.h)) + 8;
      const tryPath = (it, head, c) => {
        const skip = new Set([hub.id, it.r.e.a, it.r.e.b]);
        const path = [...head, mk(busM, c), mk(busM, trunkC), mk(endM, trunkC)];
        for (let i = Math.max(1, head.length); i < path.length; i++) if (hits(path[i - 1], path[i], skip)) return null;
        // nor on another link (the links of this group share the bus, that is the point)
        // (7px: two links side by side closer than that read as one; another bus's line included)
        if (others.overlaps(path, 7)) return null;
        // nor beside another branch of its own bus, closer than 7px, before the bus line: two branches side by side
        // read as one (on the bus line and the trunk they share one line, on purpose; the members of a zone share
        // their zone's line exactly)
        const own = path.slice(0, path.length - 2);
        for (const g of res.values()) {
          const theirs = g.path.slice(0, g.path.length - 2);
          for (let i = 1; i < own.length; i++) for (let j = 1; j < theirs.length; j++) {
            const a = own[i - 1], b = own[i], u = theirs[j - 1], w = theirs[j];
            const hA = eq(a.y, b.y), hU = eq(u.y, w.y);
            if (hA !== hU || (!hA && (!eq(a.x, b.x) || !eq(u.x, w.x)))) continue;
            const d = hA ? Math.abs(a.y - u.y) : Math.abs(a.x - u.x);
            if (d < 0.5 || d >= 7) continue;
            const A = hA ? 'x' : 'y', ov = Math.min(Math.max(a[A], b[A]), Math.max(u[A], w[A])) - Math.max(Math.min(a[A], b[A]), Math.min(u[A], w[A]));
            if (ov > 8) return null;
          }
        }
        return { it, path, c };
      };
      const lane = (c, m1, m2) => !taken.some(t => Math.abs(t.c - c) < 14 && Math.min(t.m1, t.m2) < Math.max(m1, m2) && Math.min(m1, m2) < Math.max(t.m1, t.m2));
      const borderOk = (c, m1, m2) => !rm.frames.some(f => vert
        ? (Math.min(m1, m2) < f.y + f.h && f.y < Math.max(m1, m2) && (Math.abs(c - f.x) < 9 || Math.abs(c - f.x - f.w) < 9))
        : (Math.min(m1, m2) < f.x + f.w && f.x < Math.max(m1, m2) && (Math.abs(c - f.y) < 9 || Math.abs(c - f.y - f.h) < 9)));
      // 0. the members of a zone onto their zone's line, which runs on into the bus (zoneJoinPlans)
      if (zj) for (const cl of zj.clusters) {
        if (cl.members.some(m => (busM - m.m) * dir < 12)) continue;
        const got = cl.members.map(m => tryPath(m.it, [m.a0, mk(m.m, cl.c)], cl.c));
        if (got.some(g => !g) || !lane(cl.c, cl.m0, busM)) continue;
        got.forEach(g => res.set(g.it, g));
        taken.push({ c: cl.c, m1: cl.m0, m2: busM });
      }
      // 1. straight out of the source toward the bus
      // a link that leaves its node sideways (not toward the bus) is let out of the side that faces the bus
      const startOf = it => {
        const P = it.P, a0 = P[0], a1 = P[1];
        if ((vert ? eq(a0.x, a1.x) : eq(a0.y, a1.y)) && (M(a1) - M(a0)) * dir > 0) return { a0, a1 };
        const sn = rm.nodes.find(n => n.id === (rev ? it.r.e.b : it.r.e.a));
        if (!sn || sn.x === undefined || sn.cols || sn.span) return null;
        const mSide = vert ? (dir > 0 ? sn.y + sn.h : sn.y) : (dir > 0 ? sn.x + sn.w : sn.x);
        // (the middle of that side, or the nearest place on it 8px clear of every other link that ends there: two
        // links from one point lie on top of each other)
        const lo = (vert ? sn.x : sn.y) + 6, hi = (vert ? sn.x + sn.w : sn.y + sn.h) - 6, mid = (lo + hi) / 2;
        const taken = rm.edges.filter(o => o !== it.r && o.pts && o.pts.length > 1).flatMap(o => [o.pts[0], o.pts[o.pts.length - 1]]).filter(p => Math.abs(M(p) - mSide) < 1.5 && C(p) >= lo - 6 && C(p) <= hi + 6).map(C);
        let c0 = mid;
        for (let k = 0; mid - k >= lo || mid + k <= hi; k += 2) {
          const free = [mid - k, mid + k].find(c => c >= lo && c <= hi && taken.every(t => Math.abs(t - c) >= 8));
          if (free !== undefined) { c0 = free; break; }
        }
        return { a0: mk(mSide, c0), a1: mk(mSide + dir * 10, c0), fresh: true };
      };
      for (const it of ok) {
        if (res.has(it)) continue;
        const st = startOf(it); if (!st) continue;
        const a0 = st.a0;
        if ((busM - M(a0)) * dir > 4) {
          const got = tryPath(it, [a0], C(a0));
          if (got && lane(C(a0), M(a0), busM)) { res.set(it, got); taken.push({ c: C(a0), m1: M(a0), m2: busM }); }
        }
      }
      // 2. out a little, across to a free lane, then along it to the bus
      for (const it of ok) {
        if (res.has(it)) continue;
        const st = startOf(it); if (!st) continue;
        const a0 = st.a0, skip = new Set([hub.id, it.r.e.a, it.r.e.b]);
        let best = null;
        for (let off = 12; off <= 60; off += 8) {
          const mj = M(a0) + dir * off;
          if ((busM - mj) * dir < 12) break;
          // (the step out of the box is the same for every lane: when a box is in its way, no lane is tried)
          if (inflated(a0, mk(mj, C(a0)), skip, 0)) continue;
          for (let c = Math.ceil(cLo / 4) * 4; c <= cHi; c += 4) {
            if (Math.abs(c - C(a0)) < 6) continue;
            const cost = Math.abs(c - C(a0)) + off * 0.5;
            if (best && cost >= best.cost) continue;
            const p1 = mk(mj, C(a0)), p2 = mk(mj, c), p3 = mk(busM, c);
            if (inflated(p1, p2, skip, 8) || inflated(p2, p3, skip, 8)) continue;
            if (!lane(c, mj, busM) || !borderOk(c, mj, busM)) continue;
            const got = tryPath(it, [a0, p1, p2], c);
            if (got) best = { cost, got, c, mj };
          }
        }
        if (best) { res.set(it, best.got); taken.push({ c: best.c, m1: best.mj, m2: busM }); }
      }
      // 3. along its own route until it crosses the bus line
      for (const it of ok) {
        if (res.has(it)) continue;
        const P = it.P;
        let at = null;
        for (let i = 1; i < P.length && !at; i++) {
          const a = P[i - 1], b = P[i];
          if (vert ? eq(a.x, b.x) : eq(a.y, b.y)) { if ((M(a) - busM) * dir <= 0.5 && (M(b) - busM) * dir >= -0.5) at = { i, c: C(a) }; }
          else if (eq(M(a), busM)) at = { i: i - 1, c: C(a) };
        }
        const got = at && tryPath(it, P.slice(0, at.i), at.c);
        if (got) res.set(it, got);
      }
      return ok.filter(it => res.has(it)).map(it => res.get(it));
    };
    // a border only counts where the bus runs beside it: across the span of its branches and trunk
    const spanC = ok.map(it => C(it.P[0])).concat(trunkC), sLo = Math.min(...spanC) - 20, sHi = Math.max(...spanC) + 20;
    const frameNear = m => rm.frames.some(f => vert
      ? (Math.abs(m - f.y) < 20 || Math.abs(m - f.y - f.h) < 20) && f.x < sHi && sLo < f.x + f.w
      : (Math.abs(m - f.x) < 20 || Math.abs(m - f.x - f.w) < 20) && f.y < sHi && sLo < f.y + f.h);
    const startMax = Math.max(...ok.map(it => M(it.P[0]) * dir)) ;
    // the side of the bus that carries the arrowheads needs room for them (30px); the other side 16px
    const e0 = ok[0].r.e, arrowAtHub = role === 'b' ? !!e0.end : !!e0.start;
    // (a join that was asked for makes do with a little less)
    const ask = need === 2 ? 0.8 : 1;
    const TR = (arrowAtHub ? 30 : 16) * ask, BR = (arrowAtHub ? 16 : 30) * ask;
    // the members of one zone may first meet on a line of their own just outside their zone, on the same side for
    // every zone of the bus (the owner: a bus joined near its sources, every zone's join on one side), the line
    // running on into the bus; built both ways, the clearer drawing kept (drawingCost)
    const zoneJoins = zoneJoinPlans(rm, hub, ok, rev, vert, dir, M, C, mk);
    const attempt = zj => {
      const snap = { joins: rm.joins.length, lines: busLines.length, hub: [hub.x, hub.y], links: list.map(r => [r, r.pts, r.merged, r.mergeHub, r.mergeRep, r.lab, used.has(r)]) };
      const undo = () => {
        rm.joins.length = snap.joins; busLines.length = snap.lines; [hub.x, hub.y] = snap.hub;
        for (const [r, pts, m, mh, mr, lab, u] of snap.links) { r.pts = pts; r.merged = m; r.mergeHub = mh; r.mergeRep = mr; r.lab = lab; if (!u) used.delete(r); }
      };
      const ok2 = (() => {
      let plan = [], busM;
      if (J) {
        // the members' side needs room for arrowheads only when the branches have them there
        const arrowAtOthers = role === 'b' ? !!e0.start : !!e0.end;
        if (endM * dir - startMax < (arrowAtOthers ? 30 : 12)) return null;
        busM = endM;
        plan = build(busM, zj);
      } else {
        if (endM * dir - startMax < TR + BR) return null;
        const near = startMax + Math.min(BR + 10, endM * dir - startMax - TR);
        const far = endM * dir - Math.min(TR + 6, endM * dir - startMax - BR);
        busM = near * dir;
        for (let m = near; m <= far + 0.1; m += 6) {
          const bm = m * dir;
          if (frameNear(bm)) continue;
          const pl = build(bm, zj);
          if (pl.length > plan.length) { plan = pl; busM = bm; }
        }
        if (!plan.length && !frameNear(busM)) plan = build(busM, zj);
      }
      if (plan.length < need) return null;
      // a bus never crosses the line of another bus: a branch cutting across it reads as joining it, so such a
      // branch stays an ordinary link (crossing another bus's branch is an ordinary crossing, with a hop)
      // and a bus that would leave out more than a quarter of its links is not built: it would not say they are alike
      const whole = plan.length;
      plan = plan.filter(x => !x.path.some((p, j) => j && busLines.some(([u, w]) => crossSeg(x.path[j - 1], p, u, w))));
      if (plan.length < Math.max(need, Math.ceil(whole * 0.75))) return null;
      // the trunk never runs a few pixels beside a branch (it reads as a slip): it goes midway between two branches,
      // on the hub's side, or the hub slides to such a place when it is free to; else it lines up with the branch
      const placed = placeTrunk(rm, hub, plan.map(x => x.c), trunkC, vert, new Set(plan.map(x => x.it.r)));
      const trunkAt = placed.t;
      if (trunkAt !== trunkC) {
        const t = trunkAt;
        plan.forEach(x => {
          const n = x.path.length;
          x.path[n - 2] = mk(busM, t); x.path[n - 1] = mk(endM, t);
        });
      }
      const trunkC2 = trunkAt;
      const cs = plan.map(x => x.c).concat(trunkC2), lo = Math.min(...cs), hi = Math.max(...cs);
      // nor is it built where branches of a bus already drawn would cut across its own line
      const mine = [[mk(busM, lo), mk(busM, hi)], [mk(busM, trunkC2), mk(endM, trunkC2)]];
      if (rm.edges.some(o => o.merged && o.e.a !== hub.id && o.e.b !== hub.id && o.pts.some((p, j) => j && mine.some(([u, w]) => crossSeg(o.pts[j - 1], p, u, w))))) return null;
      if (placed.d) { if (vert) hub.x += placed.d; else hub.y += placed.d; }
      busLines.push([mk(busM, lo), mk(busM, hi)], [mk(busM, trunkC2), mk(endM, trunkC2)]);
      plan.forEach((x, i) => {
        const r = x.it.r;
        let out = x.path.filter((p, j, a) => j === 0 || Math.hypot(p.x - a[j - 1].x, p.y - a[j - 1].y) > 0.5);
        out = simplifyPts(out);
        r.pts = rev ? out.reverse() : out;
        r.merged = true; r.mergeHub = hub.id; r.mergeRep = i === 0; used.add(r);
        if (x.c > lo + 0.5 && x.c < hi - 0.5 && !eq(x.c, trunkC2)) rm.joins.push(mk(busM, x.c));
        if (i) r.lab = null;
      });
      // the trunk's foot is a joint when the line goes on two ways from it: branches to both sides, or one straight
      // on into the trunk and others beside it
      if ([plan.some(x => x.c < trunkC2 - 0.5), plan.some(x => x.c > trunkC2 + 0.5), plan.some(x => eq(x.c, trunkC2))].filter(Boolean).length > 1) rm.joins.push(mk(busM, trunkC2));
      const keep = plan[0].it.r;
      // the one label on the trunk, the stretch every link shares: above it when it runs across, beside it when it runs
      // up or down
      if (keep.lab && keep.e.lab) keep.lab = vert ? { x: trunkC2 + 6, y: (busM + endM) / 2 - keep.e.lab.h / 2, anchor: 'start' } : { x: (busM + endM) / 2, y: trunkC2 - 4 - keep.e.lab.h, anchor: 'middle' };

        return true;
      })();
      if (!ok2) { undo(); return null; }
      // a joint (drawn as a switch's curve) where a member's stub meets its zone's line (not at the far end, where the line turns into the stub)
      if (zj) for (const cl of zj.clusters) {
        const on = cl.members.filter(m => m.it.r.merged && m.it.r.mergeHub === hub.id && m.it.r.pts.some(p => Math.abs(M(p) - m.m) < 0.5 && Math.abs(C(p) - cl.c) < 0.5));
        if (on.length < 2) continue;
        const far = on.reduce((a, b) => (a.m * dir < b.m * dir ? a : b));
        for (const m of on) if (m !== far) rm.joins.push(mk(m.m, cl.c));
      }
      return undo;
    };
    let undo = attempt(null);
    if (zoneJoins.length) {
      let best = { cost: undo ? drawingCost(rm) : Infinity, zj: null };
      for (const zj of zoneJoins) {
        if (undo) undo();
        undo = attempt(zj);
        const c = undo ? drawingCost(rm) : Infinity;
        if (c < best.cost - 0.01) best = { cost: c, zj };
      }
      if (undo) undo();
      undo = best.cost < Infinity ? attempt(best.zj) : null;
    }
  }
  const seen = new Set();
  rm.joins = rm.joins.filter(p => { const k = Math.round(p.x) + ',' + Math.round(p.y); if (seen.has(k)) return false; seen.add(k); return true; });
}

// Plans for joining a bus's links zone by zone: the sources in one zone (the innermost holding them, not the hub)
// meet on a line just outside it, running along the flow toward the bus, on the same side for every zone (the two
// sides along the flow: below or above when the bus is reached going across, right or left when going down). Each
// member drops a stub straight onto the line from the side of its box that faces it. The line keeps clear of
// boxes and other zones: midway in the gap beyond the border, at most 12px out. A member whose stub is blocked, or
// lands within 14px of another's, joins the bus on its own. A plan per side where two or more zones have two or
// more members: { clusters: [{ c: the line, m0: where it starts, members: [{ it, a0: the stub's start, m }] }] }.
/** @param {import('../types').Drawing} rm */
function zoneJoinPlans(rm, hub, ok, rev, vert, dir, M, C, mk) {
  const inside = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const holdsF = (f, n) => f.x <= n.x + 0.5 && f.y <= n.y + 0.5 && f.x + f.w >= n.x + n.w - 0.5 && f.y + f.h >= n.y + n.h - 0.5;
  const holds = (f, n) => f.x <= n.x + 0.5 && f.y <= n.y + 0.5 && f.x + f.w >= n.x + n.w - 0.5 && f.y + f.h >= n.y + n.h - 0.5;
  const byZone = new Map();
  for (const it of ok) {
    const sn = rm.nodes.find(n => n.id === (rev ? it.r.e.b : it.r.e.a));
    if (!sn || sn.x === undefined || sn.cols || sn.span) continue;
    const fs = rm.frames.filter(f => holds(f, sn) && !holds(f, hub));
    if (!fs.length) continue;
    const f = fs.reduce((a, b) => (a.w * a.h < b.w * b.h ? a : b));
    if (!byZone.has(f)) byZone.set(f, []);
    byZone.get(f).push({ it, sn });
  }
  const zones = [...byZone].filter(([, ms]) => ms.length >= 2);
  if (zones.length < 2) return [];
  const lo = f => (vert ? f.x : f.y), hi = f => (vert ? f.x + f.w : f.y + f.h);
  const mLo = f => (vert ? f.y : f.x), mHi = f => (vert ? f.y + f.h : f.x + f.w);
  const plans = [];
  for (const far of [true, false]) {                 // below (right) first, then above (left)
    const clusters = [];
    for (const [f, ms] of zones) {
      // the free gap beyond the border, across the zone's length
      const border = far ? hi(f) : lo(f);
      let room = 40;
      for (const o of [...rm.nodes.filter(n => n.x !== undefined), ...rm.frames.filter(g => g !== f && !inside(g, f) && !inside(f, g))]) {
        if (mHi(o) <= mLo(f) || mLo(o) >= mHi(f)) continue;
        const d = far ? lo(o) - border : border - hi(o);
        if (d >= 0 && d < room) room = d;
      }
      if (room < 14) continue;
      const c = border + (far ? 1 : -1) * Math.min(12, room / 2);
      // on its way to the bus the line keeps clear of the boxes (6px) and runs through no zone but its own and those
      // holding it (beside a border it may run: the score counts that)
      const hubM = vert ? hub.y + hub.h / 2 : hub.x + hub.w / 2, m1 = Math.min(mLo(f), hubM), m2 = Math.max(mHi(f), hubM);
      const across = (o, g) => mHi(o) > m1 && mLo(o) < m2 && lo(o) - g < c && c < hi(o) + g;
      if (rm.nodes.some(n => n.x !== undefined && n !== hub && !ms.some(x => x.sn === n) && across(n, 6))) continue;
      if (rm.frames.some(g => g !== f && !inside(g, f) && !holdsF(g, hub) && across(g, 0))) continue;
      const members = [];
      for (const { it, sn } of ms.sort((a, b) => (vert ? a.sn.y - b.sn.y : a.sn.x - b.sn.x))) {
        const m = vert ? sn.y + sn.h / 2 : sn.x + sn.w / 2, a0 = mk(m, far ? hi(sn) : lo(sn));
        const s1 = mk(m, c);
        const blocked = rm.nodes.some(n => n.x !== undefined && n !== sn && Math.min(a0.x, s1.x) < n.x + n.w + 6 && n.x - 6 < Math.max(a0.x, s1.x) && Math.min(a0.y, s1.y) < n.y + n.h + 6 && n.y - 6 < Math.max(a0.y, s1.y));
        if (blocked || members.some(x => Math.abs(x.m - m) < 14)) continue;
        members.push({ it, a0, m });
      }
      if (members.length < 2) continue;
      clusters.push({ c, m0: Math.min(...members.map(x => x.m * dir)) * dir, members });
    }
    if (clusters.length >= 2) plans.push({ clusters });
  }
  return plans;
}

// Where a bus's trunk meets its hub. A trunk a few pixels beside a branch reads as a slip, so when one is that
// close the trunk goes midway between two branches, preferring the gap nearest the middle of all the branches,
// on the hub's side; if no such place is on the side, the hub slides across to one (only when all its links are
// in this bus and the room is free); failing that, the trunk lines up with the branch. Returns { t: the trunk's
// coordinate across, d: how far the hub moves }.
/** @param {import('../types').Drawing} rm */
function placeTrunk(rm, hub, cs, trunkC, vert, planRs) {
  const NEAR = 14, R = 10, MAXMOVE = 60;
  if (!cs.some(c => Math.abs(c - trunkC) > 0.5 && Math.abs(c - trunkC) < NEAR)) return { t: trunkC, d: 0 };
  const sorted = [...cs].sort((a, b) => a - b).filter((c, i, a) => !i || c - a[i - 1] > 0.5);
  const mids = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] >= 2 * NEAR) mids.push((sorted[i] + sorted[i - 1]) / 2);
  const lo = (vert ? hub.x : hub.y) + R, hi = (vert ? hub.x + hub.w : hub.y + hub.h) - R;
  const byNear = a => [...a].sort((x, y) => Math.abs(x - trunkC) - Math.abs(y - trunkC));
  // the gap nearest the middle of the branches first (the bus then reads as balanced on its trunk)
  const mid = (sorted[0] + sorted[sorted.length - 1]) / 2;
  const byMid = a => [...a].sort((x, y) => Math.abs(x - mid) - Math.abs(y - mid) || Math.abs(x - trunkC) - Math.abs(y - trunkC));
  // the hub may slide to a gap off its side when nothing else is tied to it and the room is free
  const own = rm.edges.filter(r => r.e.a === hub.id || r.e.b === hub.id);
  const canSlide = own.every(r => planRs.has(r));
  const box = d => vert ? { x: hub.x + d, y: hub.y, w: hub.w, h: hub.h } : { x: hub.x, y: hub.y + d, w: hub.w, h: hub.h };
  const near = (a, b, g) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
  const inside = (a, f, g) => a.x >= f.x + g && a.y >= f.y + g && a.x + a.w <= f.x + f.w - g && a.y + a.h <= f.y + f.h - g;
  const free = nb => rm.nodes.every(n => n === hub || n.x === undefined || !near(n, nb, 12)) &&
    (rm.frames || []).every(f => inside(hub, f, 0) ? inside(nb, f, 10) : !near(nb, f, 6)) &&
    rm.edges.every(r => planRs.has(r) || !r.pts || r.e.rail || r.e.lifeline || r.e.divider ||
      !r.pts.some((p, j) => j && near({ x: Math.min(p.x, r.pts[j - 1].x), y: Math.min(p.y, r.pts[j - 1].y), w: Math.abs(p.x - r.pts[j - 1].x), h: Math.abs(p.y - r.pts[j - 1].y) }, nb, 6)));
  // the gaps in order, the most central first: taken on the hub's side as it stands, or by sliding the hub
  for (const m of byMid(mids)) {
    if (m >= lo && m <= hi) return { t: m, d: 0 };
    const d = m - trunkC;
    if (canSlide && Math.abs(d) <= MAXMOVE && free(box(d))) return { t: m, d };
  }
  const on = byNear(sorted.filter(c => c >= lo && c <= hi));
  return on.length ? { t: on[0], d: 0 } : { t: trunkC, d: 0 };
}

// Two links whose stretches run side by side closer than 8px (or on top of each other) are pulled apart to
// 12px. Only a stretch in the middle of a link moves (the one that has a bend at each end), by sliding
// sideways; the stretches before and after it follow. Nothing moves when it would run into a node or leave
// a stub shorter than 8px. Merged buses stay as they are.

/** @param {import('../types').Drawing} rm */
function separateParallels(rm) {
  const NEAR = 8, GOAL = 12, MINSTUB = 10;     // (10px: a turn closer to a box reads as part of it)
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const segsOf = () => {
    const out = [];
    for (const r of rm.edges) {
      if (r.merged || r.e.rail || r.e.lifeline || r.e.divider || !r.pts || r.pts.length < 4) continue;
      r.pts = simplifyPts(r.pts);
      const q = r.pts;
      for (let i = 1; i + 2 < q.length; i++) {
        const a = q[i], b = q[i + 1];
        if (eq(a.x, b.x) && !eq(a.y, b.y)) out.push({ r, i, v: true, c: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) });
        else if (eq(a.y, b.y) && !eq(a.x, b.x)) out.push({ r, i, v: false, c: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) });
      }
    }
    // the first and last stretch too: they slide along the side of their node, when it has room
    for (const r of rm.edges) {
      if (r.merged || r.e.rail || r.e.lifeline || r.e.divider || !r.pts || r.pts.length < 3) continue;
      const q = r.pts, n = q.length;
      for (const [i, at] of /** @type {[number, import('../types').Point][]} */ ([[0, q[0]], [n - 2, q[n - 1]]])) {
        const node = nodeAt(at);
        if (!node || node.cols || node.span) continue;
        const a = q[i], b = q[i + 1];
        if (eq(a.x, b.x) && !eq(a.y, b.y)) out.push({ r, i, v: true, c: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y), end: i === 0 ? 'start' : 'end', node });
        else if (eq(a.y, b.y) && !eq(a.x, b.x)) out.push({ r, i, v: false, c: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x), end: i === 0 ? 'start' : 'end', node });
      }
    }
    return out;
  };
  const nodeAt = p => rm.nodes.find(n => n.x !== undefined && p.x >= n.x - 1.5 && p.x <= n.x + n.w + 1.5 && p.y >= n.y - 1.5 && p.y <= n.y + n.h + 1.5);
  const allSegs = () => {   // every stretch of every link, to measure against
    const out = [];
    for (const r of rm.edges) {
      if (r.e.rail || r.e.lifeline || r.e.divider || !r.pts) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        if (eq(a.x, b.x) && !eq(a.y, b.y)) out.push({ r, v: true, c: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) });
        else if (eq(a.y, b.y) && !eq(a.x, b.x)) out.push({ r, v: false, c: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) });
      }
    }
    return out;
  };
  // (6px, the clearance every link keeps from a node it does not serve)
  const hitsNode = (a, b) => rm.nodes.some(n => n.x !== undefined && Math.min(a.x, b.x) < n.x + n.w + 6 && n.x - 6 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + 6 && n.y - 6 < Math.max(a.y, b.y));
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    const mov = segsOf();
    for (const s of mov) {
      const q = s.r.pts;
      if (s.end) { if (slideEnd(s)) moved = true; continue; }
      if (!q[s.i + 2] || !q[s.i - 1]) continue;
      const others = allSegs().filter(o => o.r !== s.r && o.v === s.v && Math.min(s.hi, o.hi) - Math.max(s.lo, o.lo) > 6 && Math.abs(o.c - s.c) < NEAR);
      if (!others.length) continue;
      // the side with more room, away from the nearest neighbour
      const o = others.sort((x, y) => Math.abs(x.c - s.c) - Math.abs(y.c - s.c))[0];
      const dirs = o.c >= s.c ? [-1, 1] : [1, -1];
      for (const d of dirs) {
        const want = o.c + (d < 0 ? -GOAL : GOAL);          // 12px from the neighbour, on this side
        const delta = want - s.c;
        if (Math.abs(delta) > 2 * GOAL) continue;
        const a = q[s.i], b = q[s.i + 1], p0 = q[s.i - 1], p3 = q[s.i + 2];
        const na = s.v ? { x: want, y: a.y } : { x: a.x, y: want }, nb = s.v ? { x: want, y: b.y } : { x: b.x, y: want };
        // the stretches before and after keep a length of at least MINSTUB
        const lenBefore = s.v ? Math.abs(p0.x - na.x) : Math.abs(p0.y - na.y), lenAfter = s.v ? Math.abs(p3.x - nb.x) : Math.abs(p3.y - nb.y);
        if (lenBefore < MINSTUB || lenAfter < MINSTUB) continue;
        // the ends of the link must not be this stretch's neighbours' ports: the first and last stretch stay
        if (hitsNode(p0, na) && !(s.i - 1 === 0) || hitsNode(na, nb) || hitsNode(nb, p3) && !(s.i + 2 === q.length - 1)) continue;
        // and not onto a frame border
        if (rm.frames.some(f => s.v
          ? (Math.min(s.hi, f.y + f.h) > Math.max(s.lo, f.y) && (Math.abs(want - f.x) < 9 || Math.abs(want - f.x - f.w) < 9))
          : (Math.min(s.hi, f.x + f.w) > Math.max(s.lo, f.x) && (Math.abs(want - f.y) < 9 || Math.abs(want - f.y - f.h) < 9)))) continue;
        // not into another link's stretch on the new side
        const clash = allSegs().some(x => x.r !== s.r && x.v === s.v && Math.min(s.hi, x.hi) - Math.max(s.lo, x.lo) > 6 && Math.abs(x.c - want) < NEAR - 0.5);
        if (clash) continue;
        q[s.i] = na; q[s.i + 1] = nb;
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  // a first or last stretch that lies on another link's: slide it, with the point where it meets its node,
  // along that node's side
  function slideEnd(s) {
    const q = s.r.pts, node = s.node;
    const others = allSegs().filter(o => o.r !== s.r && o.v === s.v && Math.min(s.hi, o.hi) - Math.max(s.lo, o.lo) > 6 && Math.abs(o.c - s.c) < NEAR);
    if (!others.length) return false;
    const o = others.sort((x, y) => Math.abs(x.c - s.c) - Math.abs(y.c - s.c))[0];
    const lo = (s.v ? node.x : node.y) + 6, hi = (s.v ? node.x + node.w : node.y + node.h) - 6;
    for (const d of o.c >= s.c ? [-1, 1] : [1, -1]) {
      const want = o.c + d * GOAL;
      if (want < lo || want > hi) continue;
      const a = q[s.i], b = q[s.i + 1];
      const na = s.v ? { x: want, y: a.y } : { x: a.x, y: want }, nb = s.v ? { x: want, y: b.y } : { x: b.x, y: want };
      const nxt = s.end === 'start' ? q[s.i + 2] : q[s.i - 1];
      if (!nxt) continue;
      const moving = s.end === 'start' ? nb : na;
      if ((s.v ? Math.abs(nxt.x - moving.x) : Math.abs(nxt.y - moving.y)) < MINSTUB) continue;
      const own = new Set([s.r.e.a, s.r.e.b]);
      const hit = (u, w) => rm.nodes.some(m => m.x !== undefined && !own.has(m.id) && Math.min(u.x, w.x) < m.x + m.w + 2 && m.x - 2 < Math.max(u.x, w.x) && Math.min(u.y, w.y) < m.y + m.h + 2 && m.y - 2 < Math.max(u.y, w.y));
      if (hit(na, nb) || hit(moving, nxt)) continue;
      if (allSegs().some(x => x.r !== s.r && x.v === s.v && Math.min(s.hi, x.hi) - Math.max(s.lo, x.lo) > 6 && Math.abs(x.c - want) < NEAR - 0.5)) continue;
      // no other link may end on that side within 8px of the new place
      const endsHere = rm.edges.some(x => x !== s.r && x.pts && [x.pts[0], x.pts[x.pts.length - 1]].some(p => nodeAt(p) === node && Math.abs((s.v ? p.x : p.y) - want) < 8));
      if (endsHere) continue;
      q[s.i] = na; q[s.i + 1] = nb;
      return true;
    }
    return false;
  }
}

// Links that meet the same side of a node are kept at least `gap` px apart, so an arrowhead never touches
// the line next to it. Only ends that can slide are moved: the last stretch (across the side) and the one
// before it follow, and nothing moves when it would run into a node. Tables, span nodes and straight links
// keep their places.
// (14px apart: the step had moved nothing for a while, a clearance bug, and the drawings settled without it;
// it now parts ends that bunch up, as two links on one point, without reshaping the rest)
/** @param {import('../types').Drawing} rm */
function spreadEnds(rm, gap0 = 20) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const T = 8;
  const ends = [];
  for (const r of rm.edges) {
    if (r.e.rail || r.e.lifeline || !r.pts || r.pts.length < 2 || r.e.a === r.e.b) continue;
    // a bus branch counts where it leaves its own node (it stays put, the others keep clear of it); at the hub
    // the branches share one point, which counts once
    const q = r.merged ? r.pts : simplifyPts(r.pts);
    r.pts = q;
    for (const end of [0, 1]) {
      const i = end ? q.length - 1 : 0, p = q[i];
      for (const n of rm.nodes) {
        // a span box keeps one place per member for the links to the row it spans (each runs straight); its other
        // links are spread like any box's
        const other = end ? r.e.a : r.e.b;
        if (n.x === undefined || n.cols || (n.span && (!n.span.g || n.span.g.items.some(it => it.id === other)))) continue;
        const c = [['top', Math.abs(p.y - n.y), p.x >= n.x && p.x <= n.x + n.w, p.x], ['bottom', Math.abs(p.y - n.y - n.h), p.x >= n.x && p.x <= n.x + n.w, p.x],
          ['left', Math.abs(p.x - n.x), p.y >= n.y && p.y <= n.y + n.h, p.y], ['right', Math.abs(p.x - n.x - n.w), p.y >= n.y && p.y <= n.y + n.h, p.y]]
          .filter(x => x[1] <= T && x[2]).sort((a, b) => a[1] - b[1]);
        if (!c.length) continue;
        if (r.merged && n.id === r.mergeHub && !r.mergeRep) break;
        const side = c[0][0], pos = c[0][3];
        // the stretch leaving the node must run across the side, and a stretch before it must exist and run along the
        // side, so both stay straight as they slide (ELK can hand over one a fraction of a pixel off, at a zone border
        // its link crosses: slid, it would slant by the whole slide; fuzz seed 215)
        const nx = q[end ? i - 1 : i + 1], nn = q[end ? i - 2 : i + 2];
        const across = (side === 'top' || side === 'bottom') ? eq(p.x, nx.x) : eq(p.y, nx.y);
        const along = !!nn && ((side === 'top' || side === 'bottom') ? eq(nx.y, nn.y) : eq(nx.x, nn.x));
        ends.push({ r, n, side, pos, i, nx, nn, movable: across && along && !r.merged, end });
        break;
      }
    }
  }
  const groups = new Map();
  for (const e of ends) { const k = e.n.id + '|' + e.side; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  // (6px from any other node, the clearance the router keeps: closer reads as touching it)
  // (skip: the link's own two boxes, by id: its end touches its own box)
  const hitsNode = (x1, y1, x2, y2, skip) => rm.nodes.some(n => n.x !== undefined && !skip.includes(n.id) &&
    Math.min(x1, x2) < n.x + n.w + 5.5 && n.x - 5.5 < Math.max(x1, x2) && Math.min(y1, y2) < n.y + n.h + 5.5 && n.y - 5.5 < Math.max(y1, y2));
  for (const [, list] of groups) {
    if (list.length < 2) continue;
    const horiz = list[0].side === 'top' || list[0].side === 'bottom';
    // ends on one point are put in the order that keeps their links apart once pushed: a link turning right goes
    // right of a straight one, which goes right of one turning left; of two turning the same way, the one that
    // turns sooner goes on the outside of the turn
    const turn = e => { if (!e.nn) return 0; const h = (horiz ? e.nn.x : e.nn.y) - e.pos; return Math.abs(h) < 0.5 ? 0 : Math.sign(h); };
    const reach = e => horiz ? Math.abs(e.nx.y - e.n.y - (e.side === 'bottom' ? e.n.h : 0)) : Math.abs(e.nx.x - e.n.x - (e.side === 'right' ? e.n.w : 0));
    list.sort((a, b) => {
      if (Math.abs(a.pos - b.pos) > 0.5) return a.pos - b.pos;
      const ta = turn(a), tb = turn(b);
      if (ta !== tb) return ta - tb;
      return ta < 0 ? reach(a) - reach(b) : ta > 0 ? reach(b) - reach(a) : 0;
    });
    const n = list[0].n, lo = (horiz ? n.x : n.y) + 5, hi = (horiz ? n.x + n.w : n.y + n.h) - 5;
    // a short side with many links: share the room out evenly, down to 7px between links
    const gap = Math.max(7, Math.min(gap0, (hi - lo) / (list.length - 1)));
    if (!list.some((e, k) => k && list[k].pos - list[k - 1].pos < gap - 0.5)) continue;
    // wanted positions: push apart from the middle of the crowd
    const want = list.map(e => e.pos);
    for (let pass = 0; pass < 20; pass++) {
      let moved = false;
      for (let k = 1; k < want.length; k++) {
        const d = want[k] - want[k - 1];
        if (d >= gap - 0.01) continue;
        const a = list[k - 1], b = list[k], need = gap - d;
        if (a.movable && b.movable) { want[k - 1] -= need / 2; want[k] += need / 2; }
        else if (b.movable) want[k] += need;
        else if (a.movable) want[k - 1] -= need;
        else continue;
        moved = true;
      }
      if (!moved) break;
    }
    if (want.some(v => v < lo || v > hi)) continue;
    const todo = [];
    let ok = true;
    list.forEach((e, k) => {
      if (!ok || !e.movable || Math.abs(want[k] - e.pos) < 0.5) return;
      const q = e.r.pts, ni = e.end ? e.i - 1 : e.i + 1, nj = e.end ? e.i - 2 : e.i + 2;
      const np = horiz ? { x: want[k], y: q[e.i].y } : { x: q[e.i].x, y: want[k] };
      const nm = horiz ? { x: want[k], y: q[ni].y } : { x: q[ni].x, y: want[k] };
      const other = q[nj], skip = [e.r.e.a, e.r.e.b];
      // the stretch across the side, and the stretch before it that now ends in a new place
      if (hitsNode(np.x, np.y, nm.x, nm.y, skip) || hitsNode(nm.x, nm.y, other.x, other.y, skip)) { ok = false; return; }
      todo.push({ q, i: e.i, ni, np, nm });
    });
    if (!ok) continue;
    // a spread that adds a crossing is not made: links that met at a point are better apart only if they still part
    // cleanly (the order above keeps them apart on most sides; where the links beyond say otherwise, they stay)
    const moving = new Set(todo.map(t => t.q));
    const crossings = () => {
      let c = 0;
      const segs = q => q.slice(1).map((p, i) => [q[i], p]);
      const X = (a, b, c2, d) => {
        const h1 = Math.abs(a.y - b.y) < 0.5, h2 = Math.abs(c2.y - d.y) < 0.5;
        if (h1 === h2) return false;
        const [H0, H1, V0, V1] = h1 ? [a, b, c2, d] : [c2, d, a, b];
        return Math.min(H0.x, H1.x) + 0.5 < V0.x && V0.x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < H0.y && H0.y < Math.max(V0.y, V1.y) - 0.5;
      };
      for (const q of moving) for (const r of rm.edges) {
        if (!r.pts || r.pts === q) continue;
        for (const [a, b] of segs(q)) for (const [c2, d] of segs(r.pts)) if (X(a, b, c2, d)) c++;
      }
      return c;
    };
    const before = crossings();
    const saved = todo.map(t => [t.q[t.i], t.q[t.ni]]);
    for (const t of todo) { t.q[t.i] = t.np; t.q[t.ni] = t.nm; }
    if (crossings() > before) todo.forEach((t, k) => { t.q[t.i] = saved[k][0]; t.q[t.ni] = saved[k][1]; });
  }
}


// [side span]: a side zone is as tall (as wide, beside a flow to the right) as the zones it is linked to, from
// the top of the first to the bottom of the last, and the nodes in it move level with what they are linked to,
// so the links across the gutter are straight. Done after the layout; the links that touch a moved node are
// drawn again, the others stay as they were.
// A side zone stands beside the whole main block, so a part of the drawing that is not level with it (a wide zone
// further down) can hold it far from the zones it serves. It slides back toward what is level with it, keeping the
// gutter it had; the parts of its links out in that gutter come with it. Nothing moves when nothing is level.
// Boxes lined up are the same size, when they can be (the owner): in a zone, boxes side by side whose span across the
// row lies within the tallest one's (lined up by their tops, centres or bottoms) take its top and bottom; boxes one
// above the other whose span lies within the widest one's take its left and right. The links on the sides that move
// follow along their own stretch, which only gets shorter (the step comes after the routing, before the labels). A
// box grows only if every such stretch is long enough, it then comes within 6px of no other box and 4px of no other
// link, and it stays 8px inside its zone. Tables, dots, junctions and span boxes keep their size.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function sameSizeLines(rm, model) {
  const zoneOf = n => { const m = model.nodes.get(n.id); for (let p = m && m.parent; p; p = p.parent) if (p.type === 'frame') return p; return null; };
  const boxes = rm.nodes.filter(n => n.x !== undefined && !n.cols && !n.span && !['junction', 'start', 'final', 'end', 'table'].includes(n.kind) && !(n.tags || []).includes('span'));
  const frameBox = f => f && rm.frames.find(b => b.f === f);
  // a box a span box feeds keeps its width: the span box is as wide as the row it feeds
  const spans = new Set(rm.nodes.filter(n => n.span || (n.tags || []).includes('span')).map(n => n.id));
  const fedBySpan = new Set(model.edges.flatMap(e => spans.has(e.a) ? [e.b] : spans.has(e.b) ? [e.a] : []));
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  for (const [C, S, P] of [['y', 'h', 'x'], ['x', 'w', 'y']]) {        // rows: same height; columns: same width
    const done = new Set();
    for (const T of [...boxes].sort((a, b) => b[S] - a[S])) {
      if (done.has(T)) continue;
      done.add(T);
      const z = zoneOf(T);
      if (S === 'w' && fedBySpan.has(T.id)) continue;
      const line = boxes.filter(n => !done.has(n) && zoneOf(n) === z && n[C] >= T[C] - 1 && n[C] + n[S] <= T[C] + T[S] + 1 && !(S === 'w' && fedBySpan.has(n.id)));
      for (const n of line) {
        done.add(n);
        const dLo = n[C] - T[C], dHi = T[C] + T[S] - (n[C] + n[S]);     // how far its two sides move out
        if (dLo + dHi < 1) continue;
        const grown = { x: n.x, y: n.y, w: n.w, h: n.h, [C]: T[C], [S]: T[S] };
        if (rm.nodes.some(o => o !== n && o !== T && o.x !== undefined && ov(grown, o, 6))) continue;
        // nor into another link's path (its own links only get shorter: the step comes after the routing)
        if (rm.edges.some(r => r.pts && r.e.a !== n.id && r.e.b !== n.id && r.pts.some((p, i) => i && ov(grown, { x: Math.min(p.x, r.pts[i - 1].x), y: Math.min(p.y, r.pts[i - 1].y), w: Math.abs(p.x - r.pts[i - 1].x), h: Math.abs(p.y - r.pts[i - 1].y) }, 4)))) continue;
        const fb = frameBox(z);
        if (fb && !(grown.x >= fb.x + 8 && grown.y >= fb.y + 8 && grown.x + grown.w <= fb.x + fb.w - 8 && grown.y + grown.h <= fb.y + fb.h - 8)) continue;
        // and 8px out of every zone it is not in
        const holds = f => { const m = model.nodes.get(n.id); for (let p = m && m.parent; p; p = p.parent) if (p === f) return true; return false; };
        if (rm.frames.some(f => !holds(f.f) && ov(grown, f, 8))) continue;
        // the links on the two sides that move: their end slides out along its own stretch
        const moves = [];
        let ok = true;
        for (const r of rm.edges) {
          if (!r.pts || r.pts.length < 2) continue;
          for (const atEnd of [false, true]) {
            if ((atEnd ? r.e.b : r.e.a) !== n.id) continue;
            const i = atEnd ? r.pts.length - 1 : 0, j = atEnd ? i - 1 : 1, p = r.pts[i], q = r.pts[j];
            const lo = Math.abs(p[C] - n[C]) < 1.5, hi = Math.abs(p[C] - (n[C] + n[S])) < 1.5;
            if (!lo && !hi) continue;                          // on a side that does not move
            const dv = lo ? dLo : dHi;
            if (dv < 0.5) continue;
            // (the end stretch keeps 10px at least: a turn closer to the box reads as touching it)
            if (Math.abs(p[P] - q[P]) >= 0.5 || Math.abs(q[C] - p[C]) < dv + 10) { ok = false; break; }
            moves.push([p, lo ? -dv : dv]);
          }
          if (!ok) break;
        }
        if (!ok) continue;
        for (const [p, dv] of moves) p[C] += dv;
        n[C] = T[C]; n[S] = T[S];
      }
    }
  }
}

// Columns across tiers: a box slides across the flow to share its centre with the nearest box in the tier just
// before or after it (another zone), when that one is within 70px, so the columns of one tier carry on through the
// next (zones side by side inside a zone shift their members by their paddings and the gap between them). The box in
// the roomier zone moves; it keeps its order in its row, 20px from its neighbours, and stays inside its zone. The
// links at a moved box follow along their end stretches; the routing steps after it clean up.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function alignTierColumns(rm, model) {
  const flowH = model.direction === 'RIGHT';
  const A = flowH ? 'x' : 'y', AS = flowH ? 'w' : 'h', C = flowH ? 'y' : 'x', CS = flowH ? 'h' : 'w';
  const zoneOf = n => { const m = model.nodes.get(n.id); for (let p = m && m.parent; p; p = p.parent) if (p.type === 'frame') return p; return null; };
  const fbox = f => f && rm.frames.find(b => b.f === f);
  const boxes = rm.nodes.filter(n => n.x !== undefined && !n.cols && !n.span && !['junction', 'start', 'final', 'end'].includes(n.kind) && !(n.tags || []).includes('span') && !(n.tags || []).includes('bridge'));
  const mid = n => n[C] + n[CS] / 2;
  const depth = f => { let d = 0; for (let p = f; p; p = p.parent) if (p.type === 'frame') d++; return d; };
  // (again until nothing moves: a box blocked by its neighbour can follow once that one has moved)
  for (let pass = 0, moved = true; pass < 3 && moved; pass++) { moved = false; for (const n of boxes) {
    const z = zoneOf(n), fz = fbox(z);
    // the nearest box in the tier just before or after, in another zone
    let best = null;
    for (const o of boxes) {
      if (o === n || zoneOf(o) === z) continue;
      const gap = o[A] > n[A] ? o[A] - (n[A] + n[AS]) : n[A] - (o[A] + o[AS]);
      if (gap < 0 || gap > 320) continue;
      // the very next box that way: none stands between them (a span or bridge box across the row does not count)
      const lo = Math.min(n[A] + n[AS], o[A] + o[AS]), hi = Math.max(n[A], o[A]);
      const cl = Math.min(mid(n), mid(o)) - 20, ch = Math.max(mid(n), mid(o)) + 20;
      if (boxes.some(m => m !== n && m !== o && m[A] < hi && m[A] + m[AS] > lo && m[C] < ch && m[C] + m[CS] > cl)) continue;
      const d = mid(o) - mid(n);
      if (Math.abs(d) < 1 || Math.abs(d) > 70) continue;
      // the box in the shallower (roomier) zone moves
      if (depth(z) > depth(zoneOf(o))) continue;
      if (!best || Math.abs(d) < Math.abs(best.d)) best = { o, d };
    }
    if (!best) continue;
    // a line it has already (its centre shared with another box) stays, and so does a straight link to an ordinary
    // box: a straight link is worth more than a column (one from a box across the row slides with it)
    if (boxes.some(o => o !== n && Math.abs(mid(o) - mid(n)) < 1)) continue;
    const straight = rm.edges.some(r => {
      if (!r.pts || (r.e.a !== n.id && r.e.b !== n.id) || r.e.a === r.e.b) return false;
      const q = simplifyPts(r.pts);
      if (q.length !== 2 || Math.abs(q[0][C] - q[1][C]) > 1.5) return false;
      const far = rm.nodes.find(m => m.id === (r.e.a === n.id ? r.e.b : r.e.a));
      return !(far && far[C] + 8 <= q[0][C] + best.d && q[0][C] + best.d <= far[C] + far[CS] - 8);
    });
    if (straight) continue;
    const to = { x: n.x, y: n.y, w: n.w, h: n.h, [C]: n[C] + best.d };
    if (rm.nodes.some(o => o !== n && o.x !== undefined && to.x < o.x + o.w + 20 && o.x - 20 < to.x + to.w && to.y < o.y + o.h + 20 && o.y - 20 < to.y + to.h)) continue;
    if (fz && !(to.x >= fz.x + 10 && to.y >= fz.y + 10 && to.x + to.w <= fz.x + fz.w - 10 && to.y + to.h <= fz.y + fz.h - 10)) continue;
    // no frame of another zone in the way (one it already stands in, a bridge on its border, excepted: a box that only
    // touches a border, by less than a pixel as drawingFaults counts, is not in it)
    if (rm.frames.some(f => f !== fz && !(fz && (function inner(g) { for (let p = /** @type {any} */ (g); p; p = p.parent) if (p === z) return true; return false; })(f.f)) && to.x < f.x + f.w && f.x < to.x + to.w && to.y < f.y + f.h && f.y < to.y + to.h && !(n.x < f.x + f.w - 1 && f.x < n.x + n.w - 1 && n.y < f.y + f.h - 1 && f.y < n.y + n.h - 1))) continue;
    const dv = best.d;
    // (its links as they were: the move is taken back when one of them comes to turn within 10px of a box, at either
    // end, as a stretch that follows the box gets shorter)
    const mine = rm.edges.filter(r => r.pts && r.pts.length > 1 && (r.e.a === n.id || r.e.b === n.id));
    /** @type {[import('../types').DrawnLink, import('../types').Point[], boolean][]} */
    const was = mine.map(r => [r, r.pts.map(p => ({ ...p })), turnsAtBox(rm, r, r.pts)]);
    const n0 = n[C];
    n[C] += dv;
    for (const r of rm.edges) {
      if (!r.pts || r.pts.length < 2 || (r.e.a !== n.id && r.e.b !== n.id)) continue;
      if (!r.merged) r.pts = simplifyPts(r.pts);         // (no repeated points: the end stretch is the real one)
      for (const atEnd of [false, true]) {
        if ((atEnd ? r.e.b : r.e.a) !== n.id) continue;
        const q = r.pts, last = q.length - 1, step = atEnd ? -1 : 1, i = atEnd ? last : 0, c0 = q[i][C];
        // the points of the end stretch: from the end along the flow until the link turns
        let k = i;
        while (k + step >= 0 && k + step <= last && Math.abs(q[k + step][C] - c0) < 1.5) k += step;
        const whole = (atEnd ? k === 0 : k === last);
        if (k === i) { q[i][C] += dv; continue; }         // the end stretch runs across: only the end moves
        if (!whole) { for (let m = i; m !== k + step; m += step) q[m][C] = c0 + dv; continue; }
        // a straight link: it slides whole when the box at its other end has room there (a span or bridge box across
        // the row), or gets a step halfway, its two ends where they now are
        const far = rm.nodes.find(m => m.id === (atEnd ? r.e.a : r.e.b));
        if (far && far[C] + 8 <= c0 + dv && c0 + dv <= far[C] + far[CS] - 8) { for (const pt of q) pt[C] = c0 + dv; continue; }
        const p0 = q[i], pn = q[atEnd ? 0 : last], mA = (p0[A] + pn[A]) / 2;
        p0[C] = c0 + dv;
        r.pts = /** @type {any[]} */ (atEnd ? [pn, { [A]: mA, [C]: pn[C] }, { [A]: mA, [C]: p0[C] }, p0] : [p0, { [A]: mA, [C]: p0[C] }, { [A]: mA, [C]: pn[C] }, pn]);
      }
    }
    if (was.some(([r, , hugged]) => !hugged && turnsAtBox(rm, r, r.pts))) { for (const [r, pts] of was) r.pts = pts; n[C] = n0; continue; }
    moved = true;
  } }
}

/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function spanSides(rm, model) {
  const allSides = [...model.frames.values()].filter(f => f.side);
  const zones = allSides;
  if (!allSides.some(f => f.spanSide) || !model.mainLane || (rm.notes || []).some(n => /could not be placed/.test(n))) return;
  const flowH = model.direction === 'RIGHT';
  const A = flowH ? 'x' : 'y', S = flowH ? 'w' : 'h', C = flowH ? 'y' : 'x', CS = flowH ? 'h' : 'w';   // along the side, across it
  const GAP = 14, TITLE = 30;
  const fbox = f => rm.frames.find(b => b.f === f);
  const nbox = id => rm.nodes.find(n => n.id === id);
  const leaves = c => { const out = []; (function w(x) { for (const i of x.items || []) { if (i.type === 'node') out.push(i.id); else w(i); } })(c); return out; };
  const mainItem = id => {
    let p = /** @type {any} */ (model.nodes.get(id));
    while (p && p.parent !== model.mainLane) p = p.parent;
    return p || null;
  };
  const boxOfItem = it => it.type === 'frame' ? fbox(it) : it.type === 'node' ? nbox(it.id) : (() => {
    const ids = leaves(it).map(nbox).filter(Boolean);
    if (!ids.length) return null;
    const x = Math.min(...ids.map(b => b.x)), y = Math.min(...ids.map(b => b.y));
    return { x, y, w: Math.max(...ids.map(b => b.x + b.w)) - x, h: Math.max(...ids.map(b => b.y + b.h)) - y };
  })();
  const bySide = {};
  for (const f of zones) (bySide[f.side] = bySide[f.side] || []).push(f);
  const plans = [];
  for (const list of Object.values(bySide)) {
    const mk = [];
    for (const F of list) {
      const FB = fbox(F);
      if (!FB) continue;
      const mine = new Set(leaves(F));
      const ext = [];                                    // the other end of each link that crosses the zone's border
      for (const e of model.edges) {
        const a = mine.has(e.a), b = mine.has(e.b);
        if (a === b) continue;
        const other = a ? e.b : e.a, mineId = a ? e.a : e.b;
        const it = mainItem(other);
        if (!it) continue;
        const ib = boxOfItem(it), ob = nbox(other);
        if (ib && ob) ext.push({ e, other: ob, mine: mineId, item: ib });
      }
      const inner = F.items.filter(i => i.type === 'node').map(i => nbox(i.id)).filter(Boolean);
      const flat = inner.length === leaves(F).length;
      const need = TITLE + (flat ? inner.reduce((t, nb) => t + nb[S] + GAP, -GAP) + 12 : FB[S] - TITLE);
      const fixed = !F.spanSide;                          // a zone without [span] keeps its place and size, and the others make room
      const lo = ext.length && !fixed ? Math.min(FB[A], ...ext.map(x => x.item[A])) : FB[A];
      const hi = ext.length && !fixed ? Math.max(FB[A] + FB[S], ...ext.map(x => x.item[A] + x.item[S])) : FB[A] + FB[S];
      mk.push({ F, FB, mine, ext, inner, flat, need, lo, hi, fixed });
    }
    mk.sort((p, q) => p.lo - q.lo);
    // zones on the same side share the length: where two ranges overlap the line between them is halfway
    for (let i = 1; i < mk.length; i++) {
      const p = mk[i - 1], q = mk[i];
      if (p.hi + GAP > q.lo) {
        if (p.fixed && q.fixed) continue;
        if (p.fixed) q.lo = p.hi + GAP;
        else if (q.fixed) p.hi = q.lo - GAP;
        else { const mid = (Math.max(p.lo, q.lo) + Math.min(p.hi, q.hi)) / 2; p.hi = Math.min(p.hi, mid - GAP / 2); q.lo = Math.max(q.lo, mid + GAP / 2); }
        if (!p.fixed && p.hi < p.lo + p.need) p.hi = p.lo + p.need;
        if (q.lo < p.hi + GAP && !q.fixed) q.lo = p.hi + GAP;
      }
    }
    for (const m of mk) if (!m.fixed && m.hi < m.lo + m.need) m.hi = m.lo + m.need;
    plans.push(...mk);
  }
  for (const m of plans) {
    if (m.fixed) continue;
    const { F, FB, mine, ext, inner, flat } = m, lo = m.lo, hi = m.hi;
    if (flat && inner.length) {
      const want = new Map();
      // where each link will leave the main flow (off any zone border, as below), and the node level with the
      // middle one of them: with the ends spread evenly round the node's middle, that link is straight
      const tw = F.side === 'right' || F.side === 'bottom' ? 1 : -1;
      const gutC = tw > 0 ? FB[C] - 16 : FB[C] + FB[CS] + 16;
      const leaveAt = o => {
        const o1 = tw > 0 ? o[C] + o[CS] : o[C];
        const onB = v => rm.frames.some(f => f[C] < Math.max(o1, gutC) && Math.min(o1, gutC) < f[C] + f[CS] && (Math.abs(v - f[A]) < 8 || Math.abs(v - f[A] - f[S]) < 8));
        let v = o[A] + o[S] / 2;
        if (onB(v)) v = [0.75, 0.25].map(k => o[A] + o[S] * k).find(u => !onB(u)) ?? v;
        return v;
      };
      for (const nb of inner) {
        const cs = ext.filter(x => x.mine === nb.id).map(x => leaveAt(x.other)).sort((a, b) => a - b);
        const rel = (nb[A] + nb[S] / 2 - FB[A]) / FB[S];
        const mid = cs.length % 2 ? cs[(cs.length - 1) / 2] : (cs[cs.length / 2 - 1] + cs[cs.length / 2]) / 2;
        want.set(nb, cs.length ? mid : lo + rel * (hi - lo));
      }
      const ord = [...inner].sort((p, q) => want.get(p) - want.get(q));
      let pos = lo + TITLE;
      for (const nb of ord) { const d = want.get(nb) - nb[S] / 2; nb[A] = Math.max(d, pos); pos = nb[A] + nb[S] + GAP; }
      let limit = hi - 12;                                // not past the end: push back up
      for (let i = ord.length - 1; i >= 0; i--) { const nb = ord[i]; nb[A] = Math.min(nb[A], limit - nb[S]); limit = nb[A] - GAP; }
    }
    FB[A] = lo; FB[S] = hi - lo;
    // draw again the links that touch a node of this zone
    const toward = F.side === 'right' || F.side === 'bottom' ? 1 : -1;   // the zone lies this way from the main flow
    const Q = (al, cr) => flowH ? { x: al, y: cr } : { x: cr, y: al };   // a point from its place along the side and across it
    for (const r of rm.edges) {
      const e = r.e, a = mine.has(e.a), b = mine.has(e.b);
      if (a === b) {
        if (a && flat) {                                     // between two nodes of the zone
          const u = nbox(e.a), v = nbox(e.b);
          if (!u || !v) continue;
          const down = u[A] < v[A];
          const ov0 = Math.max(u[C], v[C]), ov1 = Math.min(u[C] + u[CS], v[C] + v[CS]);
          const m1 = down ? u[A] + u[S] : u[A], m2 = down ? v[A] : v[A] + v[S];
          // a node between them in the way: go round by the far side of the zone
          const between = inner.some(w => w !== u && w !== v && w[A] < Math.max(m1, m2) && Math.min(m1, m2) < w[A] + w[S] && (ov1 > ov0 + 8 ? w[C] < (ov0 + ov1) / 2 + 2 && (ov0 + ov1) / 2 - 2 < w[C] + w[CS] : false));
          if (between) { const far = FB[C] + FB[CS] - 10, a1 = u[A] + u[S] / 2, a2 = v[A] + v[S] / 2; r.pts = [Q(a1, u[C] + u[CS]), Q(a1, far), Q(a2, far), Q(a2, v[C] + v[CS])]; }
          else if (ov1 > ov0 + 8) { const cc = (ov0 + ov1) / 2; r.pts = [Q(m1, cc), Q(m2, cc)]; }
          else { const c1 = u[C] + u[CS] / 2, c2 = v[C] + v[CS] / 2, mid = (m1 + m2) / 2; r.pts = [Q(m1, c1), Q(mid, c1), Q(mid, c2), Q(m2, c2)]; }
        }
        continue;
      }
      const inside = nbox(a ? e.a : e.b), outside = nbox(a ? e.b : e.a);
      if (!inside || !outside || !mainItem(outside.id)) continue;
      // from the main flow across the gutter into the zone
      const o1 = toward > 0 ? outside[C] + outside[CS] : outside[C], i1 = toward > 0 ? inside[C] : inside[C] + inside[CS];
      const gut = toward > 0 ? FB[C] - 16 : FB[C] + FB[CS] + 16;
      // a node that sits on a zone border (a bridge) would send the link along that border: leave lower down
      const onBorder = v => rm.frames.some(f => f[C] < Math.max(o1, gut) && Math.min(o1, gut) < f[C] + f[CS] && (Math.abs(v - f[A]) < 8 || Math.abs(v - f[A] - f[S]) < 8));
      let co = outside[A] + outside[S] / 2;
      if (onBorder(co)) co = [0.75, 0.25].map(k => outside[A] + outside[S] * k).find(v => !onBorder(v)) ?? co;
      const ci = inside[A] + inside[S] / 2;
      const pts = Math.abs(co - ci) < 0.5 ? [Q(co, o1), Q(ci, i1)] : [Q(co, o1), Q(co, gut), Q(ci, gut), Q(ci, i1)];
      if (a) pts.reverse();
      r.pts = pts;
      if (r.lab && e.lab) { const m = { x: (pts[0].x + pts[1].x) / 2, y: pts[0].y }; r.lab = pts.length === 2 ? { x: (pts[0].x + pts[1].x) / 2, y: pts[0].y - 4 - e.lab.h, anchor: 'middle' } : { x: m.x, y: m.y - 4 - e.lab.h, anchor: 'middle' }; }
    }
  }
  // the drawing grows if a zone does
  for (const f of rm.frames) { rm.width = Math.max(rm.width, f.x + f.w + 16); rm.height = Math.max(rm.height, f.y + f.h + 16); }
}

// A node whose links all reach it with a short last step (a run along the flow, then a jog of under 80px to its
// side or end) slides across the flow, when that room is free, so the runs end straight on its side.
/**
 * @param {import('../types').Drawing} rm
 * @param {boolean} flowH
 */
function slideToStraighten(rm, flowH) {
  const A = flowH ? 'y' : 'x', B = flowH ? 'x' : 'y', S = flowH ? 'h' : 'w', L = flowH ? 'w' : 'h';
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  for (const n of rm.nodes) {
    if (n.x === undefined || n.cols || n.span || n.kind === 'junction' || n.kind === 'start') continue;
    const mine = rm.edges.filter(r => r.pts && r.pts.length > 1 && !r.e.rail && !r.e.lifeline && !r.e.divider && !r.merged && (r.e.a === n.id || r.e.b === n.id) && r.e.a !== r.e.b);
    if (!mine.length || mine.length > 3) continue;
    // each link seen as arriving at n; its last long run along the flow, and how far the jog after it goes
    const plans = [];
    for (const r of mine) {
      const atEnd = Math.hypot(r.pts[r.pts.length - 1].x - (n.x + n.w / 2), r.pts[r.pts.length - 1].y - (n.y + n.h / 2)) < Math.hypot(r.pts[0].x - (n.x + n.w / 2), r.pts[0].y - (n.y + n.h / 2));
      const P = atEnd ? r.pts : [...r.pts].reverse();
      let k = -1;
      for (let i = P.length - 1; i > 0; i--) if (eq(P[i - 1][A], P[i][A]) && Math.abs(P[i][B] - P[i - 1][B]) > 30) { k = i; break; }
      if (k < 1) { plans.length = 0; break; }
      const tail = P.slice(k).reduce((t, p, i, a) => i ? t + Math.abs(p.x - a[i - 1].x) + Math.abs(p.y - a[i - 1].y) : 0, 0);
      const c = P[k][A];
      // the run must come from the side of n it would enter, and the jog be short
      const fromLow = P[k - 1][B] < n[B];
      if (tail > 80 || (fromLow ? P[k - 1][B] > n[B] - 4 : P[k - 1][B] < n[B] + n[L] + 4)) { plans.length = 0; break; }
      plans.push({ r, atEnd, P, k, c, fromLow });
    }
    if (plans.length !== mine.length) continue;
    const lo = Math.max(...plans.map(q => q.c)) - n[S] + 8, hi = Math.min(...plans.map(q => q.c)) - 8;
    if (lo > hi) continue;
    const to = Math.min(hi, Math.max(lo, n[A]));
    if (Math.abs(to - n[A]) < 0.5) continue;
    const moved = { x: n.x, y: n.y, w: n.w, h: n.h, [A]: to };
    const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
    if (rm.nodes.some(o => o !== n && o.x !== undefined && ov(moved, o, 10))) continue;
    // it stays in the zones that hold it and out of the others
    const holds = fr => { for (let q = n.parent; q; q = q.parent) if (q === fr.f) return true; return false; };
    if (rm.frames.some(fr => holds(fr) ? !(moved.x >= fr.x + 10 && moved.y >= fr.y + 10 && moved.x + moved.w <= fr.x + fr.w - 10 && moved.y + moved.h <= fr.y + fr.h - 10) : ov(moved, fr, 8))) continue;
    if (rm.edges.some(o => !mine.includes(o) && o.pts && o.pts.some((p, i) => i && ov(moved, { x: Math.min(p.x, o.pts[i - 1].x), y: Math.min(p.y, o.pts[i - 1].y), w: Math.abs(p.x - o.pts[i - 1].x), h: Math.abs(p.y - o.pts[i - 1].y) }, 4)))) continue;
    // (nor so that one of its links turns right against a box)
    const was = n[A];
    n[A] = to;
    const outs = plans.map(q => { const side = q.fromLow ? n[B] : n[B] + n[L]; const out = [...q.P.slice(0, q.k), { [A]: q.c, [B]: side }].map(p => ({ x: p.x, y: p.y })); return q.atEnd ? out : out.reverse(); });
    if (plans.some((q, i) => turnsAtBox(rm, q.r, outs[i]) && !turnsAtBox(rm, q.r, q.r.pts))) { n[A] = was; continue; }
    for (const [i, q] of plans.entries()) {
      const side = q.fromLow ? n[B] : n[B] + n[L];
      q.r.pts = outs[i];
      if (q.r.lab && q.r.e.lab) q.r.lab = { x: (q.P[q.k - 1][B] + side) / 2, y: q.c - 4 - q.r.e.lab.h, anchor: 'middle', ...(flowH ? {} : { x: q.c + 6, y: (q.P[q.k - 1][B] + side) / 2 - q.r.e.lab.h / 2, anchor: 'start' }) };
    }
  }
}

// Two links with one step each (out, across, in) that cross twice, each step at the height of the other's legs,
// swap their step heights when that clears both crossings and touches no node.
/** @param {import('../types').Drawing} rm */
function uncrossSteps(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const steps = [];
  for (const r of rm.edges) {
    if (!r.pts || r.merged || r.e.rail || r.e.lifeline || r.e.divider) continue;
    const q = simplifyPts(r.pts);
    if (q.length !== 4) continue;
    const v = eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x);
    const h = eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y);
    if (v || h) steps.push({ r, q, A: v ? 'y' : 'x' });
  }
  const cross = (P, Q) => { let k = 0; for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) if (crossSeg(P[i - 1], P[i], Q[j - 1], Q[j])) k++; return k; };
  const hitsNode = (P, r) => P.some((p, i) => i && rm.nodes.some(n => n.x !== undefined && n.id !== r.e.a && n.id !== r.e.b &&
    Math.min(P[i - 1].x, p.x) < n.x + n.w + 6 && n.x - 6 < Math.max(P[i - 1].x, p.x) && Math.min(P[i - 1].y, p.y) < n.y + n.h + 6 && n.y - 6 < Math.max(P[i - 1].y, p.y)));
  for (let i = 0; i < steps.length; i++) for (let j = i + 1; j < steps.length; j++) {
    const a = steps[i], b = steps[j];
    if (a.A !== b.A || cross(a.q, b.q) < 2) continue;
    const A = a.A, ca = a.q[1][A], cb = b.q[1][A];
    const move = (q, c) => q.map((p, k) => k === 1 || k === 2 ? { ...p, [A]: c } : { ...p });
    const na = move(a.q, cb), nb = move(b.q, ca);
    // the legs must keep their direction (the new step between each link's two ends), and run at least 10px from their
    // boxes before they turn, as every link does (drawingFaults; fuzz seed 255)
    const okDir = (q, n) => Math.sign(n[1][A] - n[0][A]) === Math.sign(q[1][A] - q[0][A]) && Math.sign(n[3][A] - n[2][A]) === Math.sign(q[3][A] - q[2][A]) && Math.abs(n[1][A] - n[0][A]) >= 10 && Math.abs(n[3][A] - n[2][A]) >= 10;
    if (!okDir(a.q, na) || !okDir(b.q, nb) || cross(na, nb) !== 0 || hitsNode(na, a.r) || hitsNode(nb, b.r)) continue;
    // and add no crossing with the other links
    const others = rm.edges.filter(o => o !== a.r && o !== b.r && o.pts);
    const before = others.reduce((t, o) => t + cross(a.q, o.pts) + cross(b.q, o.pts), 0), after = others.reduce((t, o) => t + cross(na, o.pts) + cross(nb, o.pts), 0);
    if (after > before) continue;
    // nor lie on another link (closer than 8px they read as one)
    if (overlapsLinks(rm, na, new Set([a.r, b.r]), 8) || overlapsLinks(rm, nb, new Set([a.r, b.r]), 8)) continue;
    const lab = (s, c0, c1) => { if (s.r.lab && Math.abs((A === 'y' ? s.r.lab.y : s.r.lab.x) - c0) < 30) { if (A === 'y') s.r.lab.y += c1 - c0; else s.r.lab.x += c1 - c0; } };
    lab(a, ca, cb); lab(b, cb, ca);
    a.r.pts = na; b.r.pts = nb; a.q = na; b.q = nb;
  }
}

// A stretch that is almost straight (up to 2px off, left by rounding in a tidy-up) is made straight: the end that
// is on a node stays, and the run of points on the other side moves with it, so the stretches next to it keep their
// direction.
/** @param {import('../types').Drawing} rm */
function squareUp(rm) {
  for (const r of rm.edges) {
    const P = r.pts;
    if (!P || P.length < 2 || r.e.rail) continue;
    for (const [A, B] of [['x', 'y'], ['y', 'x']]) {
      // runs of points along B whose A differs by at most 2px (but not all the same): set to the run's first A,
      // or its last when the run ends on the last point and does not start on the first
      let i = 0;
      while (i < P.length - 1) {
        let j = i;
        while (j < P.length - 1 && Math.abs(P[j + 1][A] - P[j][A]) <= 2 && Math.abs(P[j + 1][B] - P[j][B]) > 4 * Math.abs(P[j + 1][A] - P[j][A])) j++;
        if (j > i) {
          const vals = P.slice(i, j + 1).map(q => q[A]);
          if (Math.max(...vals) - Math.min(...vals) > 0.01) {
            const target = i === 0 || j < P.length - 1 ? P[i][A] : P[j][A];
            for (let k = i; k <= j; k++) P[k][A] = target;
          }
        }
        i = j + 1;
      }
    }
  }
}

// The drawing is as big as what it holds, plus its 16px margin: a tidy-up that moved things (align, a zone pulled
// in) leaves nothing past the left or top edge and no blank band at the right or the bottom.
/** @param {import('../types').Drawing} rm */
function fitCanvas(rm) {
  // 16px from the left and top edges (8px for a label), no more and no less: everything shifts right or down when it
  // is too close, left or up when a blank band was left
  const labBox = r => labelBox(r);
  const xs = [...rm.nodes.filter(n => n.x !== undefined).map(n => n.x), ...rm.frames.map(f => f.x), ...rm.edges.flatMap(r => (r.pts || []).map(p => p.x + 6)),
    ...rm.edges.filter(r => r.lab && r.e.lab).map(r => labBox(r).x + 8)];
  const ys = [...rm.nodes.filter(n => n.x !== undefined).map(n => n.y), ...rm.frames.map(f => f.y), ...rm.edges.flatMap(r => (r.pts || []).map(p => p.y + 6)),
    ...rm.edges.filter(r => r.lab && r.e.lab).map(r => labBox(r).y + 8)];
  for (const rl of rm.rails || []) { xs.push(rl.x); ys.push(rl.y); }
  const dx = xs.length ? 16 - Math.min(...xs) : 0, dy = ys.length ? 16 - Math.min(...ys) : 0;
  if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
    const ddx = Math.abs(dx) > 0.5 ? dx : 0, ddy = Math.abs(dy) > 0.5 ? dy : 0, mv = o => { o.x += ddx; o.y += ddy; };
    for (const n of rm.nodes) if (n.x !== undefined) mv(n);
    for (const g of (rm.model && rm.model.groups) || []) if (g.x !== undefined) mv(g);
    for (const f of rm.frames) mv(f);
    for (const r of rm.edges) { (r.pts || []).forEach(mv); (r.bez || []).forEach(mv); if (r.lab) mv(r.lab); }
    for (const rl of rm.rails || []) { mv(rl); (rl.bus || []).forEach(mv); (rl.dots || []).forEach(mv); }
    (rm.joins || []).forEach(mv);
    rm.width += ddx; rm.height += ddy;
  }
  let X = 0, Y = 0;
  const take = (x, y) => { if (x > X) X = x; if (y > Y) Y = y; };
  for (const n of rm.nodes) if (n.x !== undefined) take(n.x + n.w, n.y + n.h);
  for (const f of rm.frames) take(f.x + f.w, f.y + f.h);
  for (const r of rm.edges) {
    for (const p of r.pts || []) take(p.x, p.y);
    if (r.lab && r.e.lab) { const b = labelBox(r); take(b.x + b.w, b.y + b.h); }
  }
  for (const rl of rm.rails || []) take(rl.x + rl.w, rl.y + rl.h);
  // (and wider or taller when something reaches past the edge: a label drawn beside a link near it)
  if (X > 0) rm.width = X + 16;
  if (Y > 0) rm.height = Y + 16;
}

// The tidy-up runs on the layout that was chosen, after the choice: it changes the number of points in a
// link without changing how it looks, and the choice is made on those counts.
// opts.off lists the automatic tidy-ups to leave out (for showing what they do): 'wrap', 'fold', 'merge', 'tidy'
// opts.quick: one layout, the first way of placing the zones that is valid, tidied up; none of the tries below
async function layout(model, measure, ELK, opts) {
  measure = richMeasure(measure);
  const env = (typeof process !== 'undefined' && process.env) || {};
  const off = new Set((opts && opts.off) || []);
  const quick = !!(opts && opts.quick);
  model.noWrap = off.has('wrap');
  if (!off.has('merge') && !model.junctionsDone) { addJunctions(model); model.junctionsDone = true; }
  // the tidy-up, step by step, in this order (docs/how-it-works.md draws what each one does; opts.onStage, when
  // given, is called after the layout and after every step with the step's name and the drawing so far)
  const flowH = model.direction === 'RIGHT';
  /** @type {[string, (rm: import('./types').Drawing) => void][]} */
  const steps = [
    ['centreParents', rm => { if (isTree(model)) centreParents(rm, flowH); }],
    ['placeOnConcentrators', rm => placeOnConcentrators(rm)],
    ['splitDecisions', rm => splitDecisions(rm, flowH)],
    ['spanSides', rm => spanSides(rm, model)],
    ['alignTierColumns', rm => { if (!off.has('columns')) alignTierColumns(rm, model); }],
    ['alignJogs', rm => alignJogs(rm)],
    ['simplifySnakes', rm => simplifySnakes(rm)],
    ['mergeHubs', rm => { if (!off.has('merge')) mergeHubs(rm, model.gather); }],
    ['rerouteBlocked', rm => rerouteBlocked(rm)],
    ['straightenSmallJogs', rm => straightenSmallJogs(rm)],
    ['reorderEnds', rm => reorderEnds(rm)],
    ['spreadEnds', rm => { if (!off.has('tidy')) spreadEnds(rm); }],
    ['separateParallels', rm => { if (!off.has('tidy')) separateParallels(rm); }],
    ['uncrossSteps', rm => uncrossSteps(rm)],
    ['resolveOverlaps', rm => resolveOverlaps(rm)],
    ['slideToStraighten', rm => slideToStraighten(rm, flowH)],
    ['rerouteSiblings', rm => rerouteBlocked(rm, null, true)],
    ['squareUp', rm => squareUp(rm)],
    ['sameSizeLines', rm => { if (!off.has('same')) sameSizeLines(rm, model); }],
    ['rerouteCurves', rm => { if (curved) rerouteCurves(rm); }],
    ['placeLabels', rm => placeLabels(rm, measure)],
    ['roomForTitles', rm => roomForTitles(rm)],
    ['alignTitleEdges', rm => alignTitleEdges(rm)],
    ['sameTitleCorners', rm => sameTitleCorners(rm)],
    ['fitCanvas', rm => fitCanvas(rm)],
  ];
  const onStage = opts && opts.onStage;
  // a data model's links are ELK's curves: the steps written for right-angled links (straightening, squaring, sliding
  // ends, rerouting on the grid) leave them as ELK drew them; the labels, titles and canvas are still tidied
  const curved = isDataModel(model);
  const RIGHT_ANGLED = new Set(['centreParents', 'placeOnConcentrators', 'splitDecisions', 'spanSides', 'alignTierColumns', 'alignJogs', 'simplifySnakes', 'mergeHubs', 'rerouteBlocked', 'straightenSmallJogs', 'reorderEnds', 'spreadEnds', 'separateParallels', 'uncrossSteps', 'resolveOverlaps', 'slideToStraighten', 'rerouteSiblings', 'squareUp', 'sameSizeLines']);
  // steps switched off to measure what each one is worth (TRACE_SKIP=name,name)
  const skipped = new Set(((typeof process !== 'undefined' && process.env && process.env.TRACE_SKIP) || '').split(',').filter(Boolean));
  const finish = rm => {
    if (rm.reused) { delete rm.reused; return rm; }
    if (onStage) onStage('layout', rm);
    for (const [name, step] of steps) { if (!skipped.has(name) && !(curved && RIGHT_ANGLED.has(name))) guarded(name, step, rm); if (onStage) onStage(name, rm); }
    return rm;
  };
  // the ways of placing the zones are judged as they will be drawn: each tidied up, then costed
  // (the drawing's boxes are the model's, and a step may resize one, or put a label on two lines: the try leaves
  // the model as it was, or the next layouts would be given other sizes)
  // the safety net: a step that breaks a rule of the drawing that held before it (drawingFaults) is undone, and noted
  // in rm.undone (the tests ask that none ever is: the step is then mended at its source). A link left through a box
  // by a box that moved counts only after the router: until then, rerouting it is the router's job
  const routed = steps.findIndex(([n]) => n === 'rerouteBlocked');
  const guarded = (name, step, rm) => {
    const before = drawingFaults(rm), snap = snapshotDrawing(rm, model);
    step(rm);
    const after = drawingFaults(rm);
    const late = steps.findIndex(([n]) => n === name) > routed;
    const broke = Object.keys(after).filter(k => after[k] > before[k] && (k !== 'through' || late));
    if (!broke.length) return;
    restoreDrawing(snap);
    (rm.undone = rm.undone || []).push(`${name}: ${broke.map(k => `${k} ${before[k]} to ${after[k]}`).join(', ')}`);
  };
  // (a candidate's drawing lives partly on the model's own objects, its boxes, links and zones, which the next
  // candidate overwrites: the state each tidied candidate leaves there is kept with it, so the winner is put back as
  // it was, instead of being placed and tidied again)
  const objects = () => [model, ...model.nodes.values(), ...model.edges, ...model.frames.values(), ...model.groups];
  const tidied = rm => {
    const labs = model.edges.map(e => [e, e.lab]), sizes = [...model.nodes.values()].map(n => [n, n.w, n.h]);
    for (const [name, step] of steps) if (!skipped.has(name) && !(curved && RIGHT_ANGLED.has(name))) guarded(name, step, rm);
    if (!onStage) rm.finished = { snap: snapshotDrawing(rm, model), objs: objects().map(o => [o, { ...o }]) };
    for (const [e, lab] of labs) e.lab = lab;
    for (const [n, w, h] of sizes) { n.w = w; n.h = h; }
    return rm;
  };
  // the winner, as its tidy-up left it
  tidied.reuse = onStage ? null : rm => {
    const { snap, objs } = rm.finished;
    delete rm.finished;
    for (const [o, was] of objs) { for (const k of Object.keys(o)) if (!(k in was)) delete o[k]; Object.assign(o, was); }
    restoreDrawing(snap);
    rm.reused = true;
    return rm;
  };
  // every run starts from the sizes the diagram had before the first (a finished drawing resizes its boxes: lines
  // of one size, a label on two lines), so drawing again gives the same drawing
  const base = { labs: model.edges.map(e => [e, e.lab]), sizes: [...model.nodes.values()].map(n => [n, n.w, n.h]) };
  const run = async () => {
    for (const [e, lab] of base.labs) e.lab = lab;
    for (const [n, w, h] of base.sizes) { n.w = w; n.h = h; }
    return finish(await chooseLayout(model, measure, ELK, tidied, quick));
  };
  // every choice below, made on a drawing (rm) and returning the chosen one; the model holds the last try
  const decide = async () => {
    let rm = await run();
    if (quick) return rm;

    // going down, unlinked parts of a zone side by side (across the flow) rather than one under the other, when
    // that draws clearer (the model holds the last try: draw again when the first one wins)
    if (!flowH && model.tuned && model.tuned.across) {
      const want = model.tuned.across === 'on';
      if (want) { model.partsAcross = true; rm = await run(); }
    } else if (!flowH && !off.has('across')) {
      // (the cost of the first drawing is taken before drawing again: its boxes are the model's, and the next layout
      // moves them)
      const c0 = drawingCost(rm);
      model.partsAcross = true;
      const across = await run();
      if (drawingCost(across) < c0) rm = across;
      else { model.partsAcross = false; rm = await run(); }
    }
    // going down, a label drawn beside its link that found no free place there gets its own layer after all
    // (each new layout can crowd another: five rounds at most)
    // (of the rounds, the drawing with the fewest crossed labels is kept, then the lowest cost: a round can crowd
    // another label, and the next mend it)
    if (!flowH) {
      const layers = () => new Set(model.edges.filter(e => e.labelLayer));
      let best = { hits: labelHits(rm), cost: drawingCost(rm), set: layers(), last: true };
      for (let k = 0; k < 5; k++) {
        const crowded = rm.edges.filter(r => r.e.lab && !r.e.labelLayer && r.e.lab.lines.length <= 3 && labelBlocked(rm, r));
        if (!crowded.length) break;
        for (const r of crowded) r.e.labelLayer = true;
        rm = await run();
        const h = labelHits(rm), c = drawingCost(rm);
        best.last = false;
        if (h < best.hits || (h === best.hits && c < best.cost)) best = { hits: h, cost: c, set: layers(), last: true };
      }
      if (!best.last) {
        // the model holds the last try: draw the one kept again
        for (const e of model.edges) e.labelLayer = best.set.has(e);
        rm = await run();
      }
    }
    return rm;
  };
  // labels given to ELK upright (links side by side between two boxes, layoutRun) change ELK's input, and so every
  // choice after it (which link of a loop ELK turns round, and with it where whole zones go): the whole of the
  // choosing is done both ways and the clearer drawing kept, by its own cost (with them first; without, only where
  // two labelled links run between the same two boxes; the first drawn again when it wins, as the model holds the last)
  let rm = await decide();
  {
    const pair = new Map();
    for (const e of model.edges) if (e.label && !e.rail && e.a !== e.b && !e.aCol && !e.bCol) { const k = [e.a, e.b].sort().join('|'); pair.set(k, (pair.get(k) || 0) + 1); }
    if (!quick && !flowH && !off.has('upright') && [...pair.values()].some(c => c >= 2)) {
      const c0 = drawingCost(rm), keep = { across: model.partsAcross, layers: new Set(model.edges.filter(e => e.labelLayer)) };
      model.noUpright = true; model.partsAcross = false;
      for (const e of model.edges) e.labelLayer = false;
      const flat = await decide();
      if (drawingCost(flat) < c0) rm = flat;
      else {
        model.noUpright = false; model.partsAcross = keep.across;
        for (const e of model.edges) e.labelLayer = keep.layers.has(e);
        rm = await run();
      }
    }
  }
  // A strip that is still much wider than tall is folded: the top-level items, in the order they lie, go into
  // two or three rows (items above each other stay one column). Kept only when the finished drawing is
  // clearly better: less width, and no more tangle.
  if (!quick && !env.TRACE_NOFOLD && !off.has('fold') && rm.width / rm.height > 3.5 && rm.width > 1500 && model.frames.size) {
    const fold = await foldCandidate(model, rm, run);
    if (fold) return fold;
    rm = await run();      // the model holds the last try: draw the strip again
  }
  return rm;
}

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

// Links on a concentrator: in the order their other ends lie, 14px apart, centred on its one link, each
// arriving straight; the step of each link stands beside the concentrator, staggered so that none cross.
/** @param {import('../types').Drawing} rm */
function placeOnConcentrators(rm) {
  for (const j of rm.nodes.filter(n => n.kind === 'junction' && n.x !== undefined)) {
    const vert = !!j.barV;                    // links arrive on the left or right side
    const A = vert ? 'y' : 'x', B = vert ? 'x' : 'y', S = vert ? 'h' : 'w', Bs = vert ? 'w' : 'h';
    const fanIn = j.junction === 'last';
    const mine = rm.edges.filter(r => r.pts && (r.e.a === j.id || r.e.b === j.id));
    const one = mine.find(r => r.e.trunk);
    const many = mine.filter(r => r !== one);
    const c = j[A] + j[S] / 2;
    // the wide side faces the many links: left (or top) for a fan-in, right (or bottom) for a fan-out
    const wide = fanIn ? j[B] : j[B] + j[Bs], narrow = fanIn ? j[B] + j[Bs] : j[B];
    const dir = fanIn ? -1 : 1;                    // from the wide side toward the members
    const other = r => rm.nodes.find(n => n.id === (r.e.a === j.id ? r.e.b : r.e.a));
    const items = /** @type {any[]} */ (many.map(r => ({ r, n: other(r) })).filter(x => x.n && x.n.x !== undefined));
    // a route that passes through no box but the two it joins (and the concentrator)
    const blocksAny = (q, r) => q.some((b, i) => i && rm.nodes.some(m => m.x !== undefined && m !== j && m.id !== r.e.a && m.id !== r.e.b &&
      Math.min(q[i - 1].x, b.x) < m.x + m.w + 4 && m.x - 4 < Math.max(q[i - 1].x, b.x) && Math.min(q[i - 1].y, b.y) < m.y + m.h + 4 && m.y - 4 < Math.max(q[i - 1].y, b.y)));
    items.sort((a, b) => (a.n[A] + a.n[S] / 2) - (b.n[A] + b.n[S] / 2));
    // each link arrives level with its member, so it runs straight; two members at nearly the same level
    // share out the room 14px apart. The bar then reaches from the first link to the last (and its own link).
    items.forEach((it, k) => { it.from = it.n[A] + it.n[S] / 2; it.at = Math.max(it.from, k ? items[k - 1].at + 14 : -Infinity); });
    if (items.length) {
      const lo = Math.min(items[0].at, c), hi = Math.max(items[items.length - 1].at, c);
      j[A] = lo - 7; j[S] = hi - lo + 14;
    }
    // steps: links going toward the middle from above step nearer the concentrator the higher they arrive
    const down = items.filter(it => it.from <= it.at), up = items.filter(it => it.from > it.at);
    down.sort((a, b) => a.at - b.at); up.sort((a, b) => b.at - a.at);
    const stepAt = new Map();
    down.forEach((it, k) => stepAt.set(it, wide + dir * (12 + 8 * k)));
    up.forEach((it, k) => stepAt.set(it, wide + dir * (12 + 8 * k)));
    for (const it of items) {
      const n = it.n, nearSide = fanIn ? n[B] + n[Bs] : n[B];
      const P = (a, b) => vert ? { x: b, y: a } : { x: a, y: b };
      const st = stepAt.get(it);
      let pts = Math.abs(it.from - it.at) < 0.5 ? [P(it.at, nearSide), P(it.at, wide)] : [P(it.from, nearSide), P(it.from, st), P(it.at, st), P(it.at, wide)];
      if (!fanIn) pts = pts.reverse();
      // the plain route only when nothing stands in its way; otherwise the layout's route, its last stretch
      // moved to the link's place on the concentrator
      const blocks = q => q.some((b, i) => i && rm.nodes.some(m => m.x !== undefined && m !== n && m !== j &&
        Math.min(q[i - 1].x, b.x) < m.x + m.w + 4 && m.x - 4 < Math.max(q[i - 1].x, b.x) && Math.min(q[i - 1].y, b.y) < m.y + m.h + 4 && m.y - 4 < Math.max(q[i - 1].y, b.y)));
      if (blocks(pts)) {
        // the layout's route, arriving at a free place on the bar: not level with the bar's own link (it would
        // read as one line through the bar) nor with another link; tried at its own level, then 14px steps away
        const q0 = it.r.pts.map(p => ({ ...p })), L = q0.length;
        const e = fanIn ? L - 1 : 0, e1 = fanIn ? L - 2 : 1, e2 = fanIn ? L - 3 : 2;
        const taken = v => Math.abs(v - c) < 10 || items.some(o => o !== it && o.placed !== undefined && Math.abs(o.placed - v) < 10);
        pts = it.r.pts;
        if (L >= 3 && Math.abs(q0[e][A] - q0[e1][A]) < 0.5 && Math.abs(q0[e1][B] - q0[e2][B]) < 0.5) {
          for (const d of [0, 14, -14, 28, -28, 42, -42]) {
            const v = q0[e][A] + d;
            if (taken(v)) continue;
            const q = q0.map(p => ({ ...p }));
            q[e] = { ...q[e], [A]: v, [B]: wide }; q[e1] = { ...q[e1], [A]: v };
            if (!blocks(q)) { pts = q; break; }
          }
        }
      }
      it.placed = (fanIn ? pts[pts.length - 1] : pts[0])[A];
      it.r.pts = pts;
    }
    if (items.length) {
      const lo = Math.min(c, ...items.map(it => it.placed)), hi = Math.max(c, ...items.map(it => it.placed));
      j[A] = lo - 7; j[S] = hi - lo + 14;
    }
    if (one) {
      // the bar's own link arrives at a free level, as a bus's trunk does: level with a member's link it would
      // read as one line through the bar, and a few pixels beside one as a slip, so it takes a gap between two
      // of them, the one nearest the middle of all of them (with a short step before the bar)
      const P = (a, b) => vert ? { x: b, y: a } : { x: a, y: b };
      const lv = items.map(it => it.placed).sort((u, v) => u - v);
      let t = c;
      if (lv.some(v => Math.abs(v - t) < 14)) {
        const mid = lv.length ? (lv[0] + lv[lv.length - 1]) / 2 : c;
        const gaps = [];
        for (let k = 1; k < lv.length; k++) if (lv[k] - lv[k - 1] >= 28) gaps.push((lv[k] + lv[k - 1]) / 2);
        const order = g => g.sort((u, v) => Math.abs(u - mid) - Math.abs(v - mid) || Math.abs(u - c) - Math.abs(v - c));
        // failing a gap wide enough, the nearest of the narrower ones, then a place past either end
        if (!gaps.length) for (let k = 1; k < lv.length; k++) if (lv[k] - lv[k - 1] >= 20) gaps.push((lv[k] + lv[k - 1]) / 2);
        if (!gaps.length && lv.length) gaps.push(lv[0] - 14, lv[lv.length - 1] + 14);
        t = order(gaps)[0];
      }
      const q = one.pts.map(p => ({ ...p })), L = q.length;
      const step = narrow - dir * 12;            // just outside the narrow side, away from the members
      // the trunk meets the line straight from its hub when the hub stands over the line: where it leaves the hub,
      // if that is within the line's reach, level with a branch (it runs straight on into it) or clear of them all
      // by 14px, and nothing stands in the way (two bends fewer, and the line is seen to come from the hub)
      const h0 = fanIn ? q[L - 1] : q[0], h1 = fanIn ? q[L - 2] : q[1];
      const ts = h0[A], spot = P(ts, narrow);
      if (L > 2 && Math.abs(h1[A] - h0[A]) < 0.5 && lv.length && ts >= lv[0] - 0.5 && ts <= lv[lv.length - 1] + 0.5 &&
        lv.every(v => Math.abs(v - ts) < 0.5 || Math.abs(v - ts) >= 14) && !blocksAny(fanIn ? [spot, h0] : [h0, spot], one)) {
        one.pts = fanIn ? [spot, { ...h0 }] : [{ ...h0 }, spot];
        continue;
      }
      if (fanIn) {
        if (Math.abs(t - q[0][A]) < 0.5 && L > 1 && Math.abs(q[1][A] - q[0][A]) < 0.5) { q[0] = P(t, narrow); }
        else if (L > 1 && Math.abs(q[1][A] - c) < 0.5) { q.splice(0, 1, P(t, narrow), P(t, step), P(q[1][A], step)); }
        else q[0] = P(t, narrow);
      } else {
        if (L > 1 && Math.abs(q[L - 2][A] - c) < 0.5 && Math.abs(t - c) > 0.5) q.splice(L - 1, 1, P(q[L - 2][A], step), P(t, step), P(t, narrow));
        else q[L - 1] = P(t, narrow);
      }
      one.pts = simplifyPts(q);
      // the node at the other end, when nothing else is tied to it and the room is free, slides level with the
      // place the link leaves the line, so the link is one straight line
      const O = rm.nodes.find(n => n.id === (one.e.a === j.id ? one.e.b : one.e.a));
      if (O && O.x !== undefined && !O.cols && !O.span && rm.edges.filter(r => r.e.a === O.id || r.e.b === O.id).length === 1) {
        const d = t - (O[A] + O[S] / 2);
        const nb = { x: O.x, y: O.y, w: O.w, h: O.h }; nb[A] += d;
        const near = (a, b, g) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
        const inside = (a, f, g) => a.x >= f.x + g && a.y >= f.y + g && a.x + a.w <= f.x + f.w - g && a.y + a.h <= f.y + f.h - g;
        const free = Math.abs(d) > 0.5 && rm.nodes.every(n => n === O || n === j || n.x === undefined || !near(n, nb, 12)) &&
          (rm.frames || []).every(f => inside(O, f, 0) ? inside(nb, f, 10) : !near(nb, f, 6)) &&
          rm.edges.every(r => r === one || !r.pts || r.e.rail || r.e.lifeline || !r.pts.some((p, k) => k && near({ x: Math.min(p.x, r.pts[k - 1].x), y: Math.min(p.y, r.pts[k - 1].y), w: Math.abs(p.x - r.pts[k - 1].x), h: Math.abs(p.y - r.pts[k - 1].y) }, nb, 6)));
        if (free) {
          O[A] += d;
          const far = O[B] > j[B] ? O[B] : O[B] + O[Bs];        // the side of O facing the line
          one.pts = fanIn ? [P(t, narrow), P(t, far)] : [P(t, far), P(t, narrow)];   // as the link runs: out of the line, or into it
        }
      }
      const lo = Math.min(t, ...lv), hi = Math.max(t, ...lv);
      j[A] = lo - 7; j[S] = hi - lo + 14;
    }
  }
}

// A decision whose two outcomes leave from the same side (both down, in a flow down) sends the one whose target
// lies further across the flow out of the side facing it, as an L to the target: yes and no then part at the
// box, as a flowchart draws them. Only when that L touches no other node.
/**
 * @param {import('../types').Drawing} rm
 * @param {boolean} flowH
 */
function splitDecisions(rm, flowH) {
  const A = flowH ? 'y' : 'x', B = flowH ? 'x' : 'y', S = flowH ? 'h' : 'w', Bs = flowH ? 'w' : 'h';
  const P = (a, b) => flowH ? { x: b, y: a } : { x: a, y: b };
  for (const n of rm.nodes) {
    if (n.kind !== 'ask' || n.x === undefined) continue;
    const out = rm.edges.filter(r => r.pts && r.pts.length > 1 && r.e.a === n.id && r.e.b !== n.id && !r.e.start);
    if (out.length !== 2) continue;
    const exit = n[B] + n[Bs];                                     // the side the flow leaves by
    const leaves = r => Math.abs(r.pts[0][B] - exit) < 2;
    if (!out.every(leaves)) continue;
    const c = n[A] + n[S] / 2;
    const tgt = r => rm.nodes.find(m => m.id === r.e.b);
    const off = r => { const t = tgt(r); return t ? t[A] + t[S] / 2 - c : 0; };
    const side = out.reduce((a, b) => Math.abs(off(b)) > Math.abs(off(a)) ? b : a);
    const t = tgt(side), d = off(side);
    if (!t || Math.abs(d) < n[S] / 2 + 8) continue;               // its target is not off to one side
    if (t[B] < exit + 12) continue;                               // nor further along the flow
    const lvl = n[B] + n[Bs] / 2, ta = t[A] + t[S] / 2;
    const pts = [P(d > 0 ? n[A] + n[S] : n[A], lvl), P(ta, lvl), P(ta, t[B])];
    const hit = pts.some((p, i) => i && rm.nodes.some(m => m.x !== undefined && m !== n && m !== t &&
      Math.min(pts[i - 1].x, p.x) < m.x + m.w + 6 && m.x - 6 < Math.max(pts[i - 1].x, p.x) && Math.min(pts[i - 1].y, p.y) < m.y + m.h + 6 && m.y - 6 < Math.max(pts[i - 1].y, p.y)));
    if (hit || overlapsLinks(rm, pts, new Set([side])) || crossingsWith(rm, pts, side) > crossingsWith(rm, side.pts, side)) continue;
    side.pts = pts;
    // its label on the stretch leaving the box (placeLabels moves it if anything is in the way)
    if (side.e.lab) {
      const m = P(n[A] + (d > 0 ? n[S] : 0) + (d > 0 ? 1 : -1) * Math.min(Math.abs(ta - c) - n[S] / 2, 60) / 2, lvl);
      side.lab = flowH ? { x: m.x + 6, y: m.y - side.e.lab.h / 2, anchor: 'start' } : { x: m.x, y: m.y - 4 - side.e.lab.h, anchor: 'middle' };
    }
  }
}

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

const CHOICE_CACHE = new WeakMap();          // per diagram: the layout chosen for each state of the model
async function chooseLayout(model, measure, ELK, tidy, quick) {
  // Three ways to place frames, best valid one wins (fewest link bends, then the earlier one):
  //  1. per frame: each frame laid out by its own ELK run, then composed (null if it cannot)
  //  2. flat: only members are laid out, frames are drawn around them afterwards
  //  3. compound: frames are ELK compound nodes (always valid, the fallback)
  // A candidate is valid when no frame covers a node that is not its own and no two unrelated
  // frames overlap. TRACE_LAYOUT=hier|flat|compound forces one.
  const env = (typeof process !== 'undefined' && process.env) || {};
  const owns = (fr, n) => { for (let p = n.parent; p; p = p.parent) if (p === fr) return true; return false; };
  const ov = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  // every link must start at its source and end at its target (ELK's wrapping can cut a link short)
  const near = (p, n) => p.x >= n.x - 4 && p.x <= n.x + n.w + 4 && p.y >= n.y - 4 && p.y <= n.y + n.h + 4;
  const linked = rm => rm.edges.every(({ e, pts }) => {
    const A = model.nodes.get(e.a), B = model.nodes.get(e.b);
    return !A || !B || !pts.length || (near(pts[0], A) && near(pts[pts.length - 1], B));
  });
  // a concentrator stands beyond what it gathers: after its members for a fan-in, before them for a fan-out
  const flowH = model.direction === 'RIGHT';
  const barsOk = rm => rm.nodes.every(j => {
    if (j.kind !== 'junction' || j.x === undefined) return true;
    const A = flowH ? 'x' : 'y', S = flowH ? 'w' : 'h';
    const members = model.edges.filter(e => !e.trunk && (e.a === j.id || e.b === j.id)).map(e => rm.nodes.find(n => n.id === (e.a === j.id ? e.b : e.a))).filter(n => n && n.x !== undefined);
    return j.junction === 'last' ? members.every(n => n[A] + n[S] <= j[A] + 1) : members.every(n => n[A] >= j[A] + j[S] - 1);
  });
  const valid = rm => linked(rm) && barsOk(rm) && !(rm.frames.some(fr => rm.nodes.some(n => !owns(fr.f, n) && !n.tags.includes('bridge') && ov(fr, n))) ||
    rm.frames.some(a => rm.frames.some(b => a.f.id < b.f.id && !within(a.f, b.f) && !within(b.f, a.f) &&
      Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2)));
  const modes = { hier: [false, true], hierwrap: [false, true, true], flat: [true, false], compound: [false, false] };
  // rows and columns that hold frames (lanes) only exist in the per-frame mode; if that cannot place
  // the diagram, the others draw it without the lanes
  // cost: link bends, plus how small the text gets when the drawing is fitted to a page 1100px wide
  const cost = (rm, bends) => bends + 160 * (1 - Math.min(1, 1100 / rm.width));
  const bendsOf = rm => rm.edges.reduce((t, e) => t + Math.max(0, e.pts.length - 2), 0);
  // lanes (swimlanes) are laid out flat: the whole flow at once, each box then in its lane's band
  if (model.swim) return layoutOnce(model, measure, ELK, true, false, false, 'MODEL_ORDER');
  const hasLane = (function f(c) { return c.items.some(i => i.type === 'lane' || (i.items && f(i))); })(model.root);
  if (hasLane && !env.TRACE_LAYOUT) {
    // A block is a grid, so its children are placed simply (no sliding to straighten links). When the
    // children are linked, ELK's normal placement can draw those links straighter; try both and keep the
    // better one, preferring the simple one unless the other wins by a margin.
    const cands = [];
    for (const lp of ['SIMPLE', 'NETWORK_SIMPLEX']) {
      const h = await layoutOnce(model, measure, ELK, false, true, false, undefined, lp);
      if (!h) break;
      cands.push({ lp, rm: h, cost: cost(h, bendsOf(h)) });
      if (quick) break;
    }
    if (cands.length) {
      let best = cands[0];
      for (const c of cands.slice(1)) if (c.cost < best.cost * 0.97) best = c;
      return best === cands[cands.length - 1] ? best.rm : layoutOnce(model, measure, ELK, false, true, false, undefined, best.lp);
    }
    const rm = await layoutOnce(model, measure, ELK, false, false);
    rm.notes = ['This diagram could not be placed in the rows and columns you wrote, so they were ignored.'];
    return rm;
  }
  const forced = modes[env.TRACE_LAYOUT || (model.tuned && model.tuned.layout)];
  const tunedCyc = model.tuned && model.tuned.cycles === 'MODEL_ORDER' ? 'MODEL_ORDER' : undefined;
  if (forced) return (await layoutOnce(model, measure, ELK, forced[0], forced[1], forced[2], tunedCyc)) || layoutOnce(model, measure, ELK, false, false, false, tunedCyc);
  // the same question asked again (a drawing drawn again once a try is undone) gets the same answer without the
  // candidates being judged again: the choice is remembered by what the layout depends on
  const sig = it => it.type === 'lane' ? '[' + it.axis + ':' + it.items.map(sig).join(',') + ']' : it.id || it.type;
  // (and everything else the layout's input depends on: labels given upright)
  const key = tidy && JSON.stringify([!!model.partsAcross, model.edges.filter(e => e.labelLayer).map(e => e.i), model.root.items.map(sig), !!model.noUpright]);
  const memo = CHOICE_CACHE.get(model) || new Map();
  CHOICE_CACHE.set(model, memo);
  if (key && memo.has(key)) { const c = memo.get(key); return layoutOnce(model, measure, ELK, modes[c.m][0], modes[c.m][1], modes[c.m][2], c.cyc); }
  const tried = [];
  let last = null;
  // A link written against the order of the nodes (a -> b, with b above a) makes a cycle. ELK can break
  // cycles by declaration order, which is what `<-` asks for by hand: when such a link exists, every
  // layout is also tried that way (it has to win by a margin, so a fine diagram keeps its layout).
  const order = [...model.nodes.keys()];
  const hasBack = model.edges.some(e => e.a !== e.b && order.indexOf(e.a) > order.indexOf(e.b));
  const cycles = model.tuned && model.tuned.cycles ? [model.tuned.cycles === 'GREEDY' ? undefined : model.tuned.cycles] : hasBack && !env.TRACE_NOCYCLE ? [undefined, 'MODEL_ORDER'] : [undefined];
  // without frames the three ways are the same layout, so only the plain one is tried
  // (quick: the first valid way is kept, without trying the others)
  for (const m of model.frames.size ? ['hier', 'hierwrap', 'flat', 'compound'] : ['compound', 'hierwrap']) {
    if (quick && tried.length) break;
    // folding into rows is only tried for a strip much wider than it is tall
    if (m === 'hierwrap' && !(tried.length && tried[0].w0 / tried[0].h0 > 4 && !env.TRACE_NOWRAP && !model.noWrap)) continue;
    for (const cyc of cycles) {
      if (quick && tried.length) break;
      // ELK itself throws on a few combinations (fixed table ports with MODEL_ORDER cycle breaking): that way of placing is skipped
      let rm = null;
      try { rm = await layoutOnce(model, measure, ELK, modes[m][0], modes[m][1], modes[m][2], cyc); } catch (err) { if (cyc === undefined && m === 'compound') throw err; if (env.TRACE_DEBUG) console.error(m, cyc || '', 'THREW', err.message); }
      last = m + '|' + (cyc || '');
      if (!rm) continue;
      if (m !== 'compound' && !valid(rm)) { if (env.TRACE_DEBUG) console.error(m, cyc || '', 'INVALID'); continue; }
      // a link written forward (its source declared first) that the drawing runs backward goes against the story
      // as written (part 2, rule 8): of two layouts that cost the same, the one with fewer reads in the written order
      const at = new Map(rm.nodes.map(n => [n.id, n]));
      const back = rm.edges.filter(({ e }) => { const A = at.get(e.a), B = at.get(e.b); if (!A || !B || e.a === e.b || isReference(e) || order.indexOf(e.a) > order.indexOf(e.b)) return false; return flowH ? B.x + B.w <= A.x : B.y + B.h <= A.y; }).length;
      const bends = rm.edges.reduce((t, e) => t + Math.max(0, e.pts.length - 2), 0);
      // judged by the drawing's own cost once tidied up, as every other choice of the engine (it used to count
      // bends only): the candidate itself is tidied, once its bends and back links are counted (the winner is put back
      // as its tidy-up left it, tidy.reuse; placed and tidied again only where that cannot be, as for the pictures of
      // each step in docs/how-it-works.md)
      const old = cost(rm, bends), w0 = rm.width, h0 = rm.height;
      const judged = tidy ? drawingCost(tidy(rm)) : drawingCost(rm);
      tried.push({ m, cyc, id: m + '|' + (cyc || ''), rm, bends, back, cost: judged, old, w0, h0 });
      if (env.TRACE_DEBUG) console.error(m, cyc || '', Math.round(rm.width) + 'x' + Math.round(rm.height), 'bends', bends, 'cost', cost(rm, bends).toFixed(1));
    }
  }
  let best = tried[0];
  // a later candidate has to win by a margin (3%, 8% for folding: its long return links are a real cost),
  // so a near tie keeps the earlier, simpler layout
  // (folding into rows keeps its own conditions: a strip wider than 4:1, fewer bends and less shrinking by 8%; and it
  // must cost less)
  // (by the drawing's cost a lower one wins, with no margin: a near tie by bends hid a crossing it now sees)
  const wins = c => c.m === 'hierwrap' ? c.old < best.old * 0.92 && c.cost < best.cost : c.cost < best.cost - 0.01;
  for (const c of tried.slice(1)) if (wins(c) || (c.cost <= best.cost && c.back < best.back)) best = c;
  // the model carries the state of the last run, so run the winner again if it was not last
  if (key) memo.set(key, { m: best.m, cyc: best.cyc });
  for (const c of tried) if (c !== best) delete c.rm.finished;
  if (tidy && tidy.reuse && best.rm.finished) return tidy.reuse(best.rm);
  return best.id === last && !tidy ? best.rm : layoutOnce(model, measure, ELK, modes[best.m][0], modes[best.m][1], modes[best.m][2], best.cyc);
}

// Crossings between links that do not share a node.
/** @param {import('./types').Drawing} rm */
function crossingsOf(rm) {
  const segs = rm.edges.map(({ pts }) => (pts || []).slice(1).map((p, i) => [pts[i], p]));
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const X = (a, b, c, d) => o(a, b, c) * o(a, b, d) < -1e-6 && o(c, d, a) * o(c, d, b) < -1e-6;
  let n = 0;
  for (let i = 0; i < rm.edges.length; i++) for (let j = i + 1; j < rm.edges.length; j++) {
    const a = rm.edges[i].e, b = rm.edges[j].e;
    if (a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b) continue;
    for (const s of segs[i]) for (const t of segs[j]) if (X(s[0], s[1], t[0], t[1])) n++;
  }
  return n;
}

// The longest stretch of one link that runs against the direction of flow (leftwards, in a diagram that flows
// right). A strip has none; every fold adds one, where the row ends and the next begins.
/** @param {import('./types').Drawing} rm */
function longestReturn(rm) {
  let max = 0;
  for (const { e, pts } of rm.edges) {
    if (!pts || e.rail || e.lifeline) continue;
    let len = 0;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (Math.abs(a.y - b.y) < 0.5 && b.x < a.x - 1) len += a.x - b.x; }
    max = Math.max(max, len);
  }
  return max;
}

// Link labels with another link running through them (after the labels are placed).
/** @param {import('./types').Drawing} rm */
function labelHits(rm) {
  let n = 0;
  for (const r of rm.edges) {
    if (!r.lab || !r.e.lab) continue;
    const { x: x0, y: y0, w, h } = labelBox(r);
    // (its own link counts too: a label lying across its own line is as unreadable, unless it is drawn on it; the
    // tests and the metrics count it so)
    for (const o of rm.edges) {
      if (!o.pts || (o === r && onOwnLink(r))) continue;
      for (let i = 1; i < o.pts.length; i++) {
        const a = o.pts[i - 1], b = o.pts[i];
        if (Math.min(a.x, b.x) < x0 + w && x0 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < y0 + h && y0 < Math.max(a.y, b.y)) { n++; break; }
      }
    }
  }
  return n;
}

// Try the rows of a folded layout on a model whose top level is in `best.rm` (laid out as a strip). The model
// is changed while trying and put back when the fold does not win; when it wins the model keeps its rows.
async function foldCandidate(model, rm, choose) {
  const DEBUG = typeof process !== 'undefined' && process.env && process.env.TRACE_DEBUG;
  const root = model.root;
  const cost = (r, bends) => bends + 160 * (1 - Math.min(1, 1100 / r.width));
  const bendsOf = r => r.edges.reduce((t, e) => t + Math.max(0, e.pts.length - 2), 0);
  const best = { rm, cost: cost(rm, bendsOf(rm)), dc: drawingCost(rm) };
  const movable = root.items.filter(it => it.type === 'node' || it.type === 'frame' || it.type === 'group' || it.type === 'lane');
  if (movable.length < 3 || movable.length !== root.items.filter(it => it.type !== 'rail').length) return null;
  const boxOf = it => {
    if (it.type === 'frame') { const f = rm.frames.find(x => x.f === it); return f && { x: f.x, y: f.y, w: f.w, h: f.h }; }
    if (it.type === 'node' || it.type === 'group') return it.x === undefined ? null : { x: it.x, y: it.y, w: it.w, h: it.h };
    const bs = [...leafItems(it)].map(boxOf).filter(Boolean);
    if (!bs.length) return null;
    const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
    return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y };
  };
  const boxes = movable.map(it => ({ it, b: boxOf(it) }));
  if (boxes.some(x => !x.b)) return null;
  boxes.sort((a, b) => a.b.x - b.b.x);
  // items that lie above each other (they share most of their x range) form one column
  const clusters = [];
  for (const x of boxes) {
    const c = clusters[clusters.length - 1];
    if (c && Math.min(c.x2, x.b.x + x.b.w) - Math.max(c.x1, x.b.x) > 0.5 * Math.min(c.x2 - c.x1, x.b.w)) { c.items.push(x); c.x1 = Math.min(c.x1, x.b.x); c.x2 = Math.max(c.x2, x.b.x + x.b.w); }
    else clusters.push({ items: [x], x1: x.b.x, x2: x.b.x + x.b.w });
  }
  if (clusters.length < 2) return null;
  const saved = { items: root.items.slice(), parents: new Map(), groups: model.groups.slice() };
  for (const it of movable) saved.parents.set(it, it.parent);
  const restore = () => { root.items = saved.items; for (const [it, p] of saved.parents) it.parent = p; model.groups = saved.groups; };
  let n = 0;
  const lane = (axis, items, parent) => { const l = { type: 'lane', id: '_fold' + (++n), axis, title: '', items, parent, line: 0 }; for (const it of items) it.parent = l; return l; };
  const wOf = c => c.x2 - c.x1;
  let winner = null;
  for (const rows of [2, 3]) {
    if (clusters.length < rows) break;
    // split the clusters into `rows` runs of about equal width
    const total = clusters.reduce((t, c) => t + wOf(c), 0);
    const runs = [[]];
    let acc = 0;
    for (const c of clusters) {
      if (runs.length < rows && acc >= total * runs.length / rows - wOf(c) / 2 && runs[runs.length - 1].length) runs.push([]);
      runs[runs.length - 1].push(c); acc += wOf(c);
    }
    if (runs.length < rows) continue;
    restore();
    const outer = { type: 'lane', id: '_fold0', axis: 'v', title: '', items: [], parent: root, line: 0 };
    outer.items = runs.map(run => {
      const kids = run.map(c => c.items.length === 1 ? c.items[0].it : lane('v', c.items.sort((a, b) => a.b.y - b.b.y).map(x => x.it), null));
      const r = lane('h', kids, outer);
      for (const k of kids) k.parent = r;
      return r;
    });
    root.items = [outer, ...root.items.filter(it => it.type === 'rail')];
    outer.parent = root;
    let r2 = null;
    try { r2 = await choose(); } catch (err) { if (DEBUG) console.error('fold', rows, 'failed:', err.message); }
    if (!r2) continue;
    const c2 = cost(r2, bendsOf(r2)), d2 = drawingCost(r2);
    if (DEBUG) console.error('fold', rows, Math.round(r2.width) + 'x' + Math.round(r2.height), 'cost', c2.toFixed(1), 'vs', best.cost.toFixed(1));
    // a fold may not trade the width for a tangle: no more crossings, no more than 15% more bends, and no return link longer than 30% of the width than the strip
    const worse = crossingsOf(r2) > crossingsOf(best.rm) || bendsOf(r2) > bendsOf(best.rm) * 1.15 + 2 || labelHits(r2) > labelHits(best.rm)
      // the link that comes back to the start of the next row must not cross most of the page
      || longestReturn(r2) > Math.max(0.3 * r2.width, longestReturn(best.rm));
    // and the folded drawing must cost less by its own score (of two folds, the cheaper)
    if (!worse && c2 < best.cost * 0.92 && d2 < best.dc && (!winner || d2 < winner.dc)) winner = { cost: c2, dc: d2, rows };
  }
  if (!winner) { restore(); return null; }
  // build the winning fold again, so the model holds it
  const runsFor = rows => { const total = clusters.reduce((t, c) => t + wOf(c), 0); const runs = [[]]; let acc = 0; for (const c of clusters) { if (runs.length < rows && acc >= total * runs.length / rows - wOf(c) / 2 && runs[runs.length - 1].length) runs.push([]); runs[runs.length - 1].push(c); acc += wOf(c); } return runs; };
  restore();
  const outer = { type: 'lane', id: '_fold0', axis: 'v', title: '', items: [], parent: root, line: 0 };
  outer.items = runsFor(winner.rows).map(run => { const kids = run.map(c => c.items.length === 1 ? c.items[0].it : lane('v', c.items.map(x => x.it), null)); const r = lane('h', kids, outer); for (const k of kids) k.parent = r; return r; });
  root.items = [outer, ...root.items.filter(it => it.type === 'rail')];
  return choose();
}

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

// Where a [bridge] node sits on a frame border, ELK has left room for two frame paddings
// and the gap between frames. Squeeze that empty strip so the bridge sits close to what feeds it.
// a marked node whose links are all drawn as marks has nothing left to place it: it goes at the end of the
// flow (a shared library after what uses it), not among the first nodes
function markIsland(n) { return !!(n.markTarget && n.markTarget.links && !n.markTarget.rest); }
function frameOfItem(it) { let p = it.parent; while (p && p.type !== 'frame') p = p.parent; return p || null; }
// Whether a node, or a row holding one, is a [bridge] that a link from outside its zone reaches: the zone's border is
// moved to its centre (fitFrames), so it must stand first in its zone, before everything else the zone holds. ELK is
// told so (the first layer of the zone's own run): a link from inside the zone into it is then drawn backwards, up to
// it, instead of leaving its source above the border, outside its own zone
function bridgeFirst(it, model) {
  const ns = it.type === 'node' ? [it] : it.type === 'group' ? it.items.filter(x => x.type === 'node') : [];
  return ns.some(n => {
    if (!(n.tags || []).includes('bridge')) return false;
    const F = frameOfItem(n);
    if (!F) return false;
    const inF = id => { const m = model.nodes.get(id) || model.frames.get(id); for (let p = m; p; p = p.parent) if (p === F) return true; return false; };
    return model.edges.some(e => e.b === n.id && e.a !== n.id && !e.rail && !inF(e.a));
  });
}
// The zone across a bridge's border from its own zone F: not the innermost zone of the node linking in, but the
// outermost one holding that node and not F (a firewall between the data zone and an application network that holds
// a Kubernetes zone and a VM zone pairs with the application network, not with Kubernetes)
function bridgeSide(Q, F) {
  if (!Q) return Q;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  let up = Q;
  for (let p = Q.parent; p; p = p.parent) if (p.type === 'frame') { if (within(F, p)) break; up = p; }
  return up;
}
// Whether a box of a bridge's own zone stands before the bridge along the flow: the border cannot then move to the
// bridge's centre (that box would be left outside its own zone), and the bridge stays inside its zone as any box
function bridgeAhead(n, model, flowH) {
  const F = frameOfItem(n), c = flowH ? n.x + n.w / 2 : n.y + n.h / 2;
  if (!F) return false;
  const ownsF = m => { for (let q = m.parent; q; q = q.parent) if (q === F) return true; return false; };
  return [...model.nodes.values()].some(m => m !== n && m.x !== undefined && !(m.tags || []).includes('bridge') && ownsF(m) && (flowH ? m.x : m.y) < c);
}
// The zone a bridge stands on the border with: the zone of the first link written into it from outside its own zone
// (the first link of any kind when none comes in), taken from the text, never from where the layout happens to put
// the zones: what the drawing says does not depend on it. When that zone does not end up before the bridge and level
// with it, the bridge stays inside its own zone (it never straddles another border instead)
// A reference: a link into a key column (orders.customer_id -> customers.id). Data models put the referenced table
// first, parents before the tables that refer to them, as SchemaSpy does: ELK is given such a link from the key to the
// reference, and the route it returns is turned back the way the link is written
const isReference = e => !!e.bCol && e.a !== e.b;
// A data model (every link ends on a table column) has curved links: ELK's own spline routing, which fans the
// references into each key and goes round the tables in their way (SchemaSpy's look). A curved link keeps ELK's
// control points (r.bez: a start, then three points per cubic piece) for drawing, and its route (r.pts) is the curve
// sampled finely, so everything that reads a route (through a box, crossings, labels) reads the curve
const isDataModel = model => model.edges.length > 0 && model.edges.every(e => e.rail || e.aCol || e.bCol);
// A link may end on a zone itself, on its border. A step that moves or resizes zones takes their places first
// (zoneRects) and, once done, carries each such end from the zone's old border to the same side of its new one
// (followZones): it keeps its place along the side, or comes 6px inside it when the side no longer reaches it; the
// stretch from the end only grows or shrinks when it runs across the side, else the end steps from the new border.
/** @param {import('./types').Drawing} rm */
function zoneRects(rm) { return new Map(rm.frames.map(fr => [fr, { x: fr.x, y: fr.y, w: fr.w, h: fr.h }])); }
/**
 * @param {import('./types').Drawing} rm
 * @param {Map<any, {x: number, y: number, w: number, h: number}>} was
 */
function followZones(rm, was) {
  const zone = new Map(rm.frames.map(fr => [fr.f.id, fr])), boxes = new Set(rm.nodes.map(n => n.id));
  for (const r of rm.edges) {
    if (r.bez || !r.pts || r.pts.length < 2) continue;
    for (const end of ['a', 'b']) {
      const id = r.e[end];
      if (boxes.has(id) || !zone.has(id)) continue;
      const fr = zone.get(id), o = was.get(fr);
      if (!o || (o.x === fr.x && o.y === fr.y && o.w === fr.w && o.h === fr.h)) continue;
      const i = end === 'a' ? 0 : r.pts.length - 1, j = end === 'a' ? 1 : r.pts.length - 2;
      const p = r.pts[i], q = r.pts[j];
      /** @type {[string, number, number, string][]} */
      const sides = [['y', o.y, fr.y, 'x'], ['y', o.y + o.h, fr.y + fr.h, 'x'], ['x', o.x, fr.x, 'y'], ['x', o.x + o.w, fr.x + fr.w, 'y']];
      const on = sides.find(([k, v]) => Math.abs(p[k] - v) < 1);
      if (!on) continue;
      const [k, , now, along] = on;
      const lo = along === 'x' ? fr.x : fr.y, hi = lo + (along === 'x' ? fr.w : fr.h);
      const a = p[along] >= lo - 0.5 && p[along] <= hi + 0.5 ? p[along] : Math.min(Math.max(p[along], lo + 6), hi - 6);
      if (Math.abs(now - p[k]) < 0.5 && Math.abs(a - p[along]) < 0.5) continue;
      const moved = { [k]: now, [along]: a };
      const add = Math.abs(a - p[along]) >= 0.5 ? [moved, { [k]: p[k], [along]: a }, p]
        : Math.abs(q[along] - p[along]) < 0.5 ? [moved] : [moved, p];
      const fresh = add.map(m => ({ x: m.x, y: m.y }));
      if (end === 'a') r.pts.splice(0, 1, ...fresh); else r.pts.splice(r.pts.length - 1, 1, ...fresh.reverse());
    }
  }
}
// A link that ends on a zone ends where it meets the zone's border: one laid out to what the zone holds (the zones
// drawn round their boxes afterwards, as in the flat layout) runs on inside it, and is cut at the border.
/** @param {import('./types').Drawing} rm */
function endOnZoneBorders(rm) {
  const zone = new Map(rm.frames.map(fr => [fr.f.id, fr])), boxes = new Set(rm.nodes.map(n => n.id));
  for (const r of rm.edges) {
    if (r.bez || !r.pts || r.pts.length < 2) continue;
    for (const end of ['a', 'b']) {
      const id = r.e[end];
      if (boxes.has(id) || !zone.has(id)) continue;
      const fr = zone.get(id);
      if (!fr.w || !fr.h) continue;
      const deep = q => q.x > fr.x + 1 && q.x < fr.x + fr.w - 1 && q.y > fr.y + 1 && q.y < fr.y + fr.h - 1;
      const pts = end === 'a' ? [...r.pts].reverse() : r.pts;
      if (!deep(pts[pts.length - 1])) continue;
      // the last point before the route goes in for good, and the stretch from it across the border
      let m = pts.length - 1;
      while (m > 0 && deep(pts[m - 1])) m--;
      if (m === 0) continue;
      const o = pts[m - 1], q = pts[m];
      let cut;
      if (Math.abs(o.x - q.x) < 0.5) cut = { x: q.x, y: o.y < fr.y + 1 ? fr.y : fr.y + fr.h };
      else if (Math.abs(o.y - q.y) < 0.5) cut = { x: o.x < fr.x + 1 ? fr.x : fr.x + fr.w, y: q.y };
      else continue;
      const kept = [...pts.slice(0, m), cut];
      r.pts = end === 'a' ? kept.reverse() : kept;
    }
  }
}
// A curved link through a table, or brushing one (ELK's spline between two columns can bow into a tall table), gets a
// curve of its own, by the same rule as every curve of a data model: leaving its row level and reaching the other
// level (the side each end is on says which way), first with a short pull, then a longer one; failing that round the
// tables in its way, past both corners of each on the side nearer its straight course, in pieces level at every turn.
// The first that touches no table is kept; when none does, ELK's stays
/** @param {import('../types').Drawing} rm */
function rerouteCurves(rm) {
  const boxes = rm.nodes.filter(n => n.x !== undefined && n.kind !== 'junction');
  const hit = (b, r, m = 8) => sampleBez(b, 16).some((p, i, P) => i && boxes.some(n => {
    const g = n.id === r.e.a || n.id === r.e.b ? -2 : m;
    const q = { x: (p.x + P[i - 1].x) / 2, y: (p.y + P[i - 1].y) / 2 };
    return q.x > n.x - g && q.x < n.x + n.w + g && q.y > n.y - g && q.y < n.y + n.h + g;
  }));
  // a column referring to a key of its own table (a parent row): a bracket from one row to the other on the side of
  // the table with fewer links, so it never runs under the table nor among the links reaching it
  for (const r of rm.edges) {
    const e = r.e, n = e.a === e.b && e.aCol && e.bCol && !e.stub && boxes.find(m => m.id === e.a);
    if (!n || !n.cols) continue;
    const i1 = n.cols.findIndex(c => c.name === e.aCol), i2 = n.cols.findIndex(c => c.name === e.bCol);
    if (i1 < 0 || i2 < 0) continue;
    const rowY = i => n.y + n.rowTop + i * n.rowH + n.rowH / 2;
    const y1 = rowY(i1) + (i1 === i2 ? -4 : 0), y2 = rowY(i2) + (i1 === i2 ? 4 : 0);
    const ends = x => rm.edges.filter(o => o !== r && o.pts && (o.e.a === n.id || o.e.b === n.id) &&
      [o.pts[0], o.pts[o.pts.length - 1]].some(p => Math.abs(p.x - x) < 1.5 && p.y > n.y && p.y < n.y + n.h)).length;
    const K = Math.max(60, Math.abs(y2 - y1) * 0.6);
    const tryOn = d => { const x0 = d > 0 ? n.x + n.w : n.x; return [{ x: x0, y: y1 }, { x: x0 + d * K, y: y1 }, { x: x0 + d * K, y: y2 }, { x: x0, y: y2 }]; };
    const order = ends(n.x + n.w) <= ends(n.x) ? [1, -1] : [-1, 1];
    const b = order.map(tryOn).find(b => !hit(b, r)) || tryOn(order[0]);
    const d = b[1].x > b[0].x ? 1 : -1;
    r.bez = b; r.pts = sampleBez(b);
    if (e.lab) r.lab = { x: b[0].x + d * (K * 0.75 + 6), y: (y1 + y2) / 2 - e.lab.h / 2, anchor: d > 0 ? 'start' : 'end' };
  }
  for (const r of rm.edges) {
    if (!r.bez || !hit(r.bez, r) || r.e.a === r.e.b) continue;
    const A = boxes.find(n => n.id === r.e.a), B = boxes.find(n => n.id === r.e.b);
    if (!A || !B) continue;
    const p0 = r.bez[0], p3 = r.bez[r.bez.length - 1];
    const d0 = Math.abs(p0.x - A.x) < 1.5 ? -1 : 1, d3 = Math.abs(p3.x - B.x) < 1.5 ? -1 : 1;
    let got = null;
    for (const f of [0.45, 0.7, 1]) {
      const k = Math.max(60, Math.abs(p3.x - p0.x) * f);
      const b = [p0, { x: p0.x + d0 * k, y: p0.y }, { x: p3.x + d3 * k, y: p3.y }, p3];
      if (!hit(b, r)) { got = b; break; }
    }
    if (!got) {
      const obst = [];
      let way = [];
      for (let round = 0; round < 6 && !got; round++) {
        const pts = [p0, ...way, p3], b = [p0];
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], c = pts[i], k = Math.max(30, Math.abs(c.x - a.x) * 0.5);
          const da = i === 1 ? d0 : Math.sign(c.x - a.x) || 1, dc = i === pts.length - 1 ? d3 : Math.sign(a.x - c.x) || -1;
          b.push({ x: a.x + da * k, y: a.y }, { x: c.x + dc * k, y: c.y }, c);
        }
        const blocking = boxes.find(n => n.id !== r.e.a && n.id !== r.e.b && sampleBez(b, 16).some(p => p.x > n.x - 8 && p.x < n.x + n.w + 8 && p.y > n.y - 8 && p.y < n.y + n.h + 8));
        if (!hit(b, r)) { got = b; break; }
        if (!blocking || obst.includes(blocking)) break;
        obst.push(blocking);
        // past both corners of each table in the way, on the side nearer the straight course, in the order met
        way = obst.slice().sort((u, v) => (u.x - v.x) * Math.sign(p3.x - p0.x)).flatMap(n => {
          const cx = n.x + n.w / 2, ly = p0.y + (p3.y - p0.y) * (cx - p0.x) / ((p3.x - p0.x) || 1);
          const wy = Math.abs(n.y + n.h - ly) <= Math.abs(n.y - ly) ? n.y + n.h + 22 : n.y - 22;
          const xs = [n.x - 22, n.x + n.w + 22].sort((u, v) => (u - v) * Math.sign(p3.x - p0.x));
          return xs.map(x => ({ x, y: wy }));
        });
      }
    }
    if (got) { r.bez = got; r.pts = sampleBez(got); }
  }
  // links into one key leave ELK's curve level and run together a while before they part: each arrives instead at a
  // small angle of its own, the angles shared out in the order the links come from (the height of the curve's last
  // turn before the key), so they meet only at the key and never cross there; an angle that would touch a table is not
  // taken. The same at a reference row that two links leave (two columns of one row referring out)
  // (grouped by table, side and row: ELK may set the ends on one row a few pixels apart)
  const eased = new Set();
  const groups = new Map(), rowOf = (n, y) => n && n.cols ? Math.max(0, Math.min(n.cols.length - 1, Math.floor((y - n.y - n.rowTop) / n.rowH))) : Math.round(y);
  for (const r of rm.edges) if (r.bez) for (const end of [0, 1]) {
    const p = end ? r.bez[r.bez.length - 1] : r.bez[0], id = end ? r.e.b : r.e.a, n = boxes.find(q => q.id === id);
    // (links share a stretch when they look alike where they share it: same dashes and colour, and the same mark at
    // this end, a key's bar or an arrowhead; what they show at their other ends does not matter here (the owner, 2026-12-02))
    const c = (r.e.tags || []).map(t => CARD_RE.exec(t)).find(Boolean);
    const look = [r.e.dashed, (r.e.tags || []).filter(t => /^(ok|bad|muted)$/.test(t)).join(','), c ? c[end ? 2 : 1] : '', end ? r.e.end : r.e.start].join('|');
    const k = Math.round(p.x) + ',' + rowOf(n, p.y) + ',' + id + ',' + look;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ r, end });
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // where each comes from: the last point the curve passes before this end
    const from = ({ r, end }) => end ? r.bez[Math.max(0, r.bez.length - 4)].y : r.bez[Math.min(r.bez.length - 1, 3)].y;
    g.sort((u, v) => from(u) - from(v));
    // they share a short straight stretch in front of the table (which carries the one mark they share) and join it as
    // railway tracks join at a switch: each curve comes in level, so it runs into the stretch with no corner, and the
    // links read as one line parting into several. Arriving at angles, the curves would meet in a point that reads as
    // an arrowhead or a crow's foot
    const STUB = 24;
    g.forEach(m => {
      let b = m.r.bez.map(p => ({ ...p }));
      if (!m.end) b.reverse();
      const n = rm.nodes.find(q => q.id === (m.end ? m.r.e.b : m.r.e.a)), out = n && Math.abs(b[b.length - 1].x - n.x) < 1.5 ? -1 : 1;
      // (all of them end on the row's centre, as one line)
      const e = b[b.length - 1] = n && n.cols ? { x: b[b.length - 1].x, y: n.y + n.rowTop + (rowOf(n, b[b.length - 1].y) + 0.5) * n.rowH } : b[b.length - 1];
      const s0 = { x: e.x + out * STUB, y: e.y };
      b = easeIn(b, s0, out);
      b.push({ x: s0.x - out * STUB / 3, y: e.y }, { x: s0.x - out * 2 * STUB / 3, y: e.y }, e);
      if (!m.end) b.reverse();
      if (!hit(b, m.r, 4)) { m.r.bez = b; m.r.pts = sampleBez(b); eased.add(m.r.e.i + ',' + m.end); }
    });
  }
  // every other end at a table comes in the same way, level and gently: a curve climbing steeply to the last moment
  // would hook into the row (a link referring to its own table is a bracket already)
  for (const r of rm.edges) if (r.bez && r.e.a !== r.e.b) for (const end of [0, 1]) {
    if (eased.has(r.e.i + ',' + end)) continue;
    let b = r.bez.map(p => ({ ...p }));
    if (!end) b.reverse();
    const n = boxes.find(q => q.id === (end ? r.e.b : r.e.a)), z = b[b.length - 1];
    if (!n || !n.cols || !(Math.abs(z.x - n.x) < 1.5 || Math.abs(z.x - n.x - n.w) < 1.5)) continue;
    b = easeIn(b, z, Math.abs(z.x - n.x) < 1.5 ? -1 : 1);
    if (!end) b.reverse();
    if (!hit(b, r, 4)) { r.bez = b; r.pts = sampleBez(b); }
  }
}
// A curve made to end at s0 coming in level, from the side out (+1: from the right), with room to flatten: it is cut
// where it stands far enough from s0 to come down to it gently (at least 48px out, and more the higher it has to come
// down, up to 120px), and from there one S-shaped piece takes it in. Too short to cut, its last control point is only
// made level
function easeIn(b, s0, out) {
  b = b.map(p => ({ ...p }));
  const cut = cutBez(b, p => (p.x - s0.x) * out >= Math.max(48, Math.min(120, 1.3 * Math.abs(p.y - s0.y))));
  if (cut) {
    const { head, Q, T } = cut, k = Math.abs(Q.x - s0.x) * 0.5;
    return [...head, { x: Q.x + T.x * k, y: Q.y + T.y * k }, { x: s0.x + out * k, y: s0.y }, { ...s0 }];
  }
  b[b.length - 1] = { ...s0 };
  const P = b[b.length - 4], c = b[b.length - 2], room = (P.x - s0.x) * out;
  c.x = s0.x + out * Math.max(0, room * 0.6); c.y = s0.y;
  return b;
}
// A curve (a start, then three points per cubic piece) cut at the point nearest its end, going back along it, where
// ok(point) holds: the part before it (its points, ending on that point), the point, and the way the curve runs there
// (a unit vector, toward the end). Null when no point of it will do
function cutBez(b, ok, per = 24) {
  const at = (p0, p1, p2, p3, t) => {
    const u = 1 - t, l = (a, c) => ({ x: a.x * u + c.x * t, y: a.y * u + c.y * t });
    const a = l(p0, p1), m = l(p1, p2), c = l(p2, p3), d = l(a, m), f = l(m, c), q = l(d, f);
    return { left: [a, d, q], q, dir: { x: f.x - d.x, y: f.y - d.y } };
  };
  for (let j = (b.length - 1) / 3 - 1; j >= 0; j--) {
    const [p0, p1, p2, p3] = b.slice(3 * j, 3 * j + 4);
    for (let k = per; k >= 0; k--) {
      const s = at(p0, p1, p2, p3, k / per);
      if (!ok(s.q)) continue;
      let T = s.dir, len = Math.hypot(T.x, T.y);
      if (len < 1e-6) { T = { x: p3.x - p0.x, y: p3.y - p0.y }; len = Math.hypot(T.x, T.y) || 1; }
      const head = k === 0 ? b.slice(0, 3 * j + 1).map(p => ({ ...p })) : [...b.slice(0, 3 * j + 1).map(p => ({ ...p })), ...s.left];
      return { head, Q: s.q, T: { x: T.x / len, y: T.y / len } };
    }
  }
  return null;
}
function sampleBez(b, per = 12) {
  const out = [{ ...b[0] }];
  for (let i = 1; i + 2 < b.length; i += 3) {
    const p0 = b[i - 1], p1 = b[i], p2 = b[i + 1], p3 = b[i + 2];
    for (let k = 1; k <= per; k++) {
      const t = k / per, u = 1 - t;
      out.push({ x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y });
    }
  }
  return out;
}
function bridgeZone(n, model) {
  const F = frameOfItem(n);
  if (!F) return null;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  const zoneOf = e => { const other = e.a === n.id ? e.b : e.a, on = model.nodes.get(other); return bridgeSide(on ? frameOfItem(on) : model.frames.get(other) || null, F); };
  const ok = Q => Q && !within(Q, F) && !within(F, Q);
  const into = model.edges.find(e => e.b === n.id && e.a !== n.id && !e.rail && ok(zoneOf(e)));
  const any = into || model.edges.find(e => (e.a === n.id) !== (e.b === n.id) && !e.rail && ok(zoneOf(e)));
  return any ? zoneOf(any) : null;
}
function bridgePartner(n, model, flowH) {
  if (bridgeAhead(n, model, flowH)) return null;
  const A = flowH ? 'x' : 'y';
  const F = frameOfItem(n);
  if (!F) return null;
  const Q = bridgeZone(n, model);
  if (!Q) return null;
  const end = contentEnd(Q, flowH);
  // the two frames must be level: a frame in another row or column of a lane shares no border
  const X = flowH ? 'y' : 'x', XS = flowH ? 'h' : 'w';
  const [q0, q1] = contentSpan(Q, X, XS);
  const level = q1 > n[X] && q0 < n[X] + n[XS];
  return level && end !== -Infinity && end <= n[A] ? { F, Q, end } : null;
}
function contentSpan(fr, A, SZ) {
  let lo = Infinity, hi = -Infinity;
  for (const it of leafItems(fr)) {
    if ((it.type === 'node' || it.type === 'group') && it[A] !== undefined) { lo = Math.min(lo, it[A]); hi = Math.max(hi, it[A] + it[SZ]); }
    else if (it.type === 'frame') { const [a, b] = contentSpan(it, A, SZ); lo = Math.min(lo, a); hi = Math.max(hi, b); }
  }
  return [lo, hi];
}
function* leafItems(c) { for (const it of c.items) { if (it.type === 'lane') yield* leafItems(it); else yield it; } }
function contentEnd(fr, flowH) {
  const A = flowH ? 'x' : 'y', SZ = flowH ? 'w' : 'h';
  let m = -Infinity;
  for (const it of leafItems(fr)) {
    if ((it.type === 'node' || it.type === 'group') && it[A] !== undefined) m = Math.max(m, it[A] + it[SZ]);
    else if (it.type === 'frame') m = Math.max(m, contentEnd(it, flowH));
  }
  return m;
}
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function compactBridges(rm, model, flowH) {
  const A = flowH ? 'x' : 'y', SZ = flowH ? 'w' : 'h';
  const strips = [];
  for (const n of model.nodes.values()) {
    if (!n.tags.includes('bridge') || n[A] === undefined) continue;
    const bp = bridgePartner(n, model, flowH);
    if (bp) strips.push([bp.end, n[A]]);
  }
  if (!strips.length) return;
  // everything that occupies a stretch along the flow axis
  const occ = [];
  for (const n of rm.nodes) occ.push([n[A], n[A] + n[SZ]]);
  for (const g of model.groups) if (g[A] !== undefined) occ.push([g[A], g[A] + g[SZ]]);
  for (const { e, pts, lab } of rm.edges) {
    if (lab && e.lab) {
      if (flowH) { const x0 = lab.anchor === 'middle' ? lab.x - e.lab.w / 2 : lab.x; occ.push([x0, x0 + e.lab.w]); }
      else occ.push([lab.y, lab.y + e.lab.h]);
    }
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      if (Math.abs(p[A] - q[A]) < 0.5) occ.push([p[A], p[A]]);
    }
  }
  const cuts = [];
  for (const [lo, hi] of strips) {
    const inside = occ.filter(([a, b]) => b > lo + 0.5 && a < hi - 0.5).map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)]).sort((u, v) => u[0] - v[0]);
    const T = inside.length ? 18 : 40;
    let cur = lo;
    const gaps = [];
    for (const [a, b] of inside) { if (a > cur) gaps.push([cur, a]); cur = Math.max(cur, b); }
    if (hi > cur) gaps.push([cur, hi]);
    for (const [a, b] of gaps) if (b - a > T) cuts.push({ from: a, at: b, d: b - a - T });
  }
  // apply from the far end so earlier cuts stay valid
  const uniq = [...new Map(cuts.map(c => [Math.round(c.at), c])).values()].sort((u, v) => v.at - u.at);
  for (const { from, at, d } of uniq) {
    const k = 1 - d / (at - from);
    const mv = o => {
      if (o[A] >= at - 0.5) o[A] -= d;
      else if (o[A] > from) o[A] = from + (o[A] - from) * k; // a bend inside the strip shrinks with it
    };
    for (const n of model.nodes.values()) if (n[A] !== undefined) mv(n);
    for (const g of model.groups) if (g[A] !== undefined) mv(g);
    for (const { pts, lab, bez } of rm.edges) { pts.forEach(mv); (bez || []).forEach(mv); if (lab) mv(lab); }
    for (const fr of rm.frames) mv(fr);
    if (flowH) rm.width -= d; else rm.height -= d;
  }
}

// align a b: the stacks were padded so the two nodes sit at the same offset, and the link between them
// was made straight, but ELK still leaves them a few pixels apart (long links put placeholder nodes in
// the layers). Slide one stack the last bit, re-route the links that touch it with a small step, and
// draw the link between the two nodes as a straight line. A pair that cannot be slid without touching
// a node or crossing a link is left as it is, and said so.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function alignRows(rm, model, HIER) {
  const within = (a, b) => { for (let q = a; q; q = q.parent) if (q === b) return true; return false; };
  // Slide a region along X by dd: its nodes, the stacks in it, the frames in it; the links with a point in its
  // box move with it and get a small step where they enter it. Refused (false) when the moved box would touch
  // a node outside it, or a link that does not touch it would cross it.
  function slide(inRegion, box, X, Y, dd, stacks, frames) {
    const moved = { ...box, [X]: box[X] + dd };
    const hits = [...model.nodes.values()].some(o => o.x !== undefined && !inRegion(o) &&
      o.x < moved.x + moved.w && moved.x < o.x + o.w && o.y < moved.y + moved.h && moved.y < o.y + o.h);
    if (hits) return false;
    const inside = q => q.x >= box.x - 0.5 && q.x <= box.x + box.w + 0.5 && q.y >= box.y - 0.5 && q.y <= box.y + box.h + 0.5;
    const cuts = rm.edges.some(r => {
      if (r.pts.some(inside)) return false;
      for (let i = 1; i < r.pts.length; i++) {
        const q = r.pts[i - 1], w = r.pts[i];
        const x1 = Math.min(q.x, w.x), x2 = Math.max(q.x, w.x), y1 = Math.min(q.y, w.y), y2 = Math.max(q.y, w.y);
        if (x1 < moved.x + moved.w && moved.x < x2 + 0.01 && y1 < moved.y + moved.h && moved.y < y2 + 0.01) return true;
      }
      return false;
    });
    if (cuts) return false;
    for (const o of model.nodes.values()) if (o.x !== undefined && inRegion(o)) o[X] += dd;
    for (const g of stacks) g[X] += dd;
    for (const f of frames) f[X] += dd;
    // (a link may end on a zone itself, on its border: when the zone is in the region, that end moves with it, as an
    // end on a box in it does; the box above is the zone's members with a margin, and its border can lie outside it)
    const zoneIn = id => { const F = !model.nodes.has(id) && model.frames.get(id); return !!F && inRegion(F); };
    const endIn = id => { const n = model.nodes.get(id); return n ? n.x !== undefined && inRegion(n) : zoneIn(id); };
    for (const r of rm.edges) {
      // a link with both ends in the region moves whole; one that leaves it gets a step where it does
      const whole = endIn(r.e.a) && endIn(r.e.b);
      const flags = whole ? r.pts.map(() => true) : r.pts.map(inside);
      if (!whole && r.pts.length) { if (zoneIn(r.e.a)) flags[0] = true; if (zoneIn(r.e.b)) flags[flags.length - 1] = true; }
      if (!flags.some(Boolean)) continue;
      const out = [];
      r.pts.forEach((q, i) => {
        const n = { ...q };
        if (flags[i]) n[X] += dd;
        if (i > 0 && flags[i] !== flags[i - 1]) {
          const prev = out[out.length - 1];
          if (Math.abs(prev[X] - n[X]) > 0.5 && Math.abs(r.pts[i - 1][X] - q[X]) < 0.5) {
            const m = (prev[Y] + n[Y]) / 2;
            out.push({ [X]: prev[X], [Y]: m }, { [X]: n[X], [Y]: m });
          }
        }
        out.push(n);
      });
      r.pts = out;
      if (r.lab && (whole || inside({ x: r.lab.x, y: r.lab.y }))) r.lab[X] += dd;
    }
    return true;
  }
  // the link between two nodes that are now level: one straight line from the near side of one to the other
  function straighten(A, B, X, Y, W, L) {
    const r = rm.edges.find(o => (o.e.a === A.id && o.e.b === B.id) || (o.e.a === B.id && o.e.b === A.id));
    if (!r) return;
    const lo = A[Y] + A[L] <= B[Y] ? [A, B] : B[Y] + B[L] <= A[Y] ? [B, A] : null;
    if (!lo) return;
    const [first, second] = lo;
    const c = A[X] + A[W] / 2, a0 = first[Y] + first[L], a1 = second[Y];
    const line = [{ [X]: c, [Y]: a0 }, { [X]: c, [Y]: a1 }].map(q => ({ x: Y === 'x' ? q[Y] : q[X], y: Y === 'x' ? q[X] : q[Y] }));
    const blocked = [...model.nodes.values()].some(o => o !== A && o !== B && o.x !== undefined &&
      o[X] < c + 1 && c - 1 < o[X] + o[W] && o[Y] < a1 && a0 < o[Y] + o[L]);
    if (blocked) return;
    r.pts = r.e.a === first.id ? line : line.reverse();
    if (r.lab) { r.lab = { ...r.lab, anchor: 'middle', x: (a0 + a1) / 2, y: c - 6 - (r.e.lab ? r.e.lab.h : 0) }; }
  }

  // pairs inside two stacks (the stacks were padded; slide one the last bit)
  for (const al of model.alignPairs || []) {
    const { A, B, ga, gb, vert } = al;
    if (A.x === undefined || B.x === undefined) continue;
    const X = vert ? 'y' : 'x', Y = vert ? 'x' : 'y', W = vert ? 'h' : 'w', L = vert ? 'w' : 'h';
    const d = (A[X] + A[W] / 2) - (B[X] + B[W] / 2);
    if (Math.abs(d) >= 0.5) {
      let done = false;
      for (const [g, dd] of [[gb, d], [ga, -d]]) {
        if (slide(it => it.parent === g, { x: g.x, y: g.y, w: g.w, h: g.h }, X, Y, dd, [g], [])) { done = true; break; }
      }
      if (!done) { (model.alignNotes = model.alignNotes || []).push(`align ${A.id} ${B.id}: they could not be brought level without touching another node or link, so they are left as laid out`); continue; }
    }
    straighten(A, B, X, Y, W, L);
  }

  // pairs of single nodes, or nodes in zones: the node, or the outermost zone round it that does not hold the
  // other one, slides (with everything in it) until the two nodes are level
  for (const al of model.alignLoose || []) {
    const { A, B } = al;
    if (A.x === undefined || B.x === undefined) continue;
    const dx = Math.abs((A.x + A.w / 2) - (B.x + B.w / 2)), dy = Math.abs((A.y + A.h / 2) - (B.y + B.h / 2));
    const vert = dx >= dy;       // side by side: level means the same y
    const X = vert ? 'y' : 'x', Y = vert ? 'x' : 'y', W = vert ? 'h' : 'w', L = vert ? 'w' : 'h';
    const d = (A[X] + A[W] / 2) - (B[X] + B[W] / 2);
    if (Math.abs(d) >= 0.5) {
      const regionOf = (n, other) => {
        let frame = null;
        for (let q = n.parent; q; q = q.parent) if (q.type === 'frame') { if (within(other, q)) break; frame = q; }
        return frame;
      };
      const tries = [[B, A, d], [A, B, -d]].map(([n, other, dd]) => ({ n, F: regionOf(n, other), dd }));
      // the smaller region first: a single node before a zone
      tries.sort((p, q) => (p.F ? 1 : 0) - (q.F ? 1 : 0));
      // a zone slides with the nodes that hang from it alone (every link of theirs goes into it, as a browser
      // under its server), when there is room for them too; else on its own
      const hangers = F => [...model.nodes.values()].filter(o => o.x !== undefined && !within(o, F) && o !== A && o !== B && (() => {
        const es = model.edges.filter(e => e.a === o.id || e.b === o.id);
        return es.length && es.every(e => { const t = model.nodes.get(e.a === o.id ? e.b : e.a); return t && within(t, F); });
      })());
      let done = false;
      for (const { n, F, dd } of tries) for (const extra of F ? [hangers(F), []] : [[]]) {
        if (done) break;
        const inZone = F ? [...model.nodes.values()].filter(o => o.x !== undefined && within(o, F)) : [n];
        const members = [...inZone, ...extra];
        const pad = F ? 20 : 0;
        const x1 = Math.min(...members.map(o => o.x)) - pad, y1 = Math.min(...members.map(o => o.y)) - (F ? 36 : 0);
        const x2 = Math.max(...members.map(o => o.x + o.w)) + pad, y2 = Math.max(...members.map(o => o.y + o.h)) + pad;
        const box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        const stacks = model.groups.filter(g => g.x !== undefined && g.items.length && members.includes(g.items[0]));
        const frames = rm.frames.filter(f => F && within(f.f, F));
        if (slide(F ? (o => within(o, F) || extra.includes(o)) : (o => o === n), box, X, Y, dd, stacks, frames)) done = true;
      }
      if (!done) { (model.alignNotes = model.alignNotes || []).push(`align ${A.id} ${B.id}: they could not be brought level without touching another node or link, so they are left as laid out`); continue; }
    }
    straighten(A, B, X, Y, W, L);
  }

  // Zones side by side in one layer share their top (their left edge in a flow to the right) in the layouts that are
  // not per zone: a zone that starts later than a neighbour slides back, with everything in it, when the room is
  // free. (The per-zone layout does this as it goes, on the zones themselves; side zones keep their place.)
  if (!HIER) {
    const flowH = model.direction === 'RIGHT';
    const X = flowH ? 'x' : 'y', Y = flowH ? 'y' : 'x', W = flowH ? 'w' : 'h', L = flowH ? 'h' : 'w';
    const boxOf = F => {
      const ms = [...model.nodes.values()].filter(o => o.x !== undefined && within(o, F));
      if (!ms.length) return null;
      const x1 = Math.min(...ms.map(o => o.x)), y1 = Math.min(...ms.map(o => o.y)), x2 = Math.max(...ms.map(o => o.x + o.w)), y2 = Math.max(...ms.map(o => o.y + o.h));
      return { F, ms, x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    };
    const byParent = new Map();
    for (const F of model.frames.values()) {
      // (a lane runs the whole length of the drawing: its steps stand where ELK put them along the flow)
      if (F.side || F.swim || F.id.startsWith('_')) continue;
      const b = boxOf(F);
      if (!b) continue;
      if (!byParent.has(F.parent)) byParent.set(F.parent, []);
      byParent.get(F.parent).push(b);
    }
    for (const list of byParent.values()) {
      if (list.length < 2) continue;
      // groups: zones whose spans along the flow overlap (as drawn: the title band before the contents, a margin
      // after) and that stand apart across it
      const groups = [];
      for (const b of [...list].sort((p, q) => p[X] - q[X])) {
        const g = groups.find(g => g.some(o => b[X] - 34 < o[X] + o[W] + 8 && o[X] - 34 < b[X] + b[W] + 8 && (b[Y] + b[L] <= o[Y] || o[Y] + o[L] <= b[Y])));
        if (g) g.push(b); else groups.push([b]);
      }
      for (const g of groups) {
        if (g.length < 2) continue;
        const top = Math.min(...g.map(b => b[X]));
        for (const b of g) {
          const dd = top - b[X];
          if (Math.abs(dd) < 0.5) continue;
          // the zone as drawn: its title above the contents (to the left when the flow runs right), a margin round them
          const pad = 8, box = { x: b.x - (flowH ? 34 : pad), y: b.y - (flowH ? pad : 34), w: b.w + pad + (flowH ? 34 : pad), h: b.h + pad + (flowH ? pad : 34) };
          const stacks = model.groups.filter(s2 => s2.x !== undefined && s2.items.length && b.ms.includes(s2.items[0]));
          const frames = rm.frames.filter(f => within(f.f, b.F));
          // kept only if it adds no crossing
          const crossings = () => { let k = 0; const E = rm.edges.filter(r => r.pts); for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) for (let a = 1; a < E[i].pts.length; a++) for (let c = 1; c < E[j].pts.length; c++) if (crossSeg(E[i].pts[a - 1], E[i].pts[a], E[j].pts[c - 1], E[j].pts[c])) k++; return k; };
          const before = crossings();
          /** @type {any} */
          const snap = { nodes: b.ms.map(o => [o, o.x, o.y]), stacks: stacks.map(o => [o, o.x, o.y]), frames: frames.map(o => [o, o.x, o.y]), links: rm.edges.map(r => [r, r.pts, r.lab && { ...r.lab }]) };
          if (slide(o => within(o, b.F), box, X, Y, dd, stacks, frames) && crossings() > before) {
            for (const [o, x, y] of [...snap.nodes, ...snap.stacks, ...snap.frames]) { o.x = x; o.y = y; }
            for (const [r, pts, lab] of snap.links) { r.pts = pts; if (lab) r.lab = lab; }
          }
        }
      }
    }
  }
}

// same-width / same-height on frames: a frame takes its size from its contents, so the narrower ones are
// grown to the size of the widest afterwards, around their centre when that is free, else to the side
// that is, keeping a gap of 10px from other frames. A frame that cannot grow without covering another frame or node stays as it is, and says so.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function sameSizeFrames(rm, model) {
  for (const ss of model.sameSize) {
    if (ss.kind !== 'frame') continue;
    const A = ss.axis === 'w' ? 'x' : 'y', S = ss.axis;
    const boxes = ss.ids.map(id => rm.frames.find(f => f.f.id === id)).filter(Boolean);
    if (boxes.length < 2) continue;
    const target = Math.max(...boxes.map(b => b[S]));
    const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
    const owns = (fr, n) => within(n.parent, fr);
    const free0 = (b, pos) => {
      const c = { ...b, [A]: pos, [S]: target };
      const hit = (u, v) => u.x < v.x + v.w - 1 && v.x < u.x + u.w - 1 && u.y < v.y + v.h - 1 && v.y < u.y + u.h - 1;
      const gap = 10, cg = { x: c.x - gap, y: c.y - gap, w: c.w + 2 * gap, h: c.h + 2 * gap };
      if (rm.frames.some(o => o !== b && !boxes.includes(o) && !within(o.f, b.f) && !within(b.f, o.f) && hit(cg, o))) return false;
      if (rm.frames.some(o => o !== b && !boxes.includes(o) && !within(o.f, b.f) && !within(b.f, o.f) && hit(c, o))) return false;
      if (rm.nodes.some(n => n.x !== undefined && !owns(b.f, n) && !(n.tags && n.tags.includes('bridge')) && hit(c, n))) return false;
      return true;
    };
    // one common box that holds every frame as it is, so the edges line up as well as the sizes: from the
    // widest frame's edge when the others fit in it
    const lmin = Math.max(...boxes.map(b => b[A] + b[S])) - target, lmax = Math.min(...boxes.map(b => b[A]));
    if (lmin <= lmax + 0.5) {
      const widest = boxes.reduce((m, b) => b[S] > m[S] ? b : m, boxes[0]);
      const L = Math.min(lmax, Math.max(lmin, widest[A]));
      if (boxes.every(b => free0(b, L))) { for (const b of boxes) { b[A] = L; b[S] = target; } continue; }
    }
    for (const b of boxes) {
      const d = target - b[S];
      if (d < 0.5) continue;
      const free = pos => {
        const c = { ...b, [A]: pos, [S]: target };
        const hit = (u, v) => u.x < v.x + v.w - 1 && v.x < u.x + u.w - 1 && u.y < v.y + v.h - 1 && v.y < u.y + u.h - 1;
        // and keeps a gap from every other frame: a border touching another one reads as one zone
        const gap = 10, cg = { x: c.x - gap, y: c.y - gap, w: c.w + 2 * gap, h: c.h + 2 * gap };
        if (rm.frames.some(o => o !== b && !within(o.f, b.f) && !within(b.f, o.f) && hit(cg, o))) return false;
        if (rm.nodes.some(n => n.x !== undefined && !owns(b.f, n) && !(n.tags && n.tags.includes('bridge')) && hit(c, n))) return false;
        return true;
      };
      // and stays inside the zones round it, and on the page
      const inside = pos => { const c = { ...b, [A]: pos, [S]: target }; return c.x >= 8 && c.y >= 0 && rm.frames.every(o => !within(b.f, o.f) || o === b || (c.x >= o.x + 10 && c.y >= o.y + 10 && c.x + c.w <= o.x + o.w - 10 && c.y + c.h <= o.y + o.h - 10)); };
      const pos = [b[A] - d / 2, b[A], b[A] - d].find(p => free(p) && inside(p));
      if (pos === undefined) { (rm.notes = rm.notes || []).push(`same-${ss.axis === 'w' ? 'width' : 'height'}: the frame "${b.f.id}" cannot grow to match without covering something, so it keeps its size`); continue; }
      b[A] = pos; b[S] = target;
    }
  }
}

// Rails: a band along one edge of the diagram with a bus line facing it. Links to the rail (or to a node
// in it) are kept out of the layout, and drawn here once everything else is placed: each one runs from
// its node straight to the bus, and the bus feeds the nodes in the rail with an arrow.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function placeRails(rm, model, flowH) {
  rm.rails = [];
  if (!model.rails.size) return;
  rm.notes = rm.notes || [];
  const GAP = 30, PAD = 12;
  const shiftAll = (dx, dy) => {
    for (const n of rm.nodes) { n.x += dx; n.y += dy; }
    for (const g of model.groups) if (g.x !== undefined) { g.x += dx; g.y += dy; }
    for (const f of rm.frames) { f.x += dx; f.y += dy; }
    for (const r of rm.rails) { r.x += dx; r.y += dy; r.bus.forEach(q => { q.x += dx; q.y += dy; }); r.dots.forEach(q => { q.x += dx; q.y += dy; }); }
    for (const r of rm.edges) { r.pts.forEach(q => { q.x += dx; q.y += dy; }); if (r.lab) { r.lab.x += dx; r.lab.y += dy; } }
    rm.width += dx; rm.height += dy;
  };
  for (const rail of model.rails.values()) {
    const side = rail.side || (flowH ? 'bottom' : 'right');
    const horiz = side === 'bottom' || side === 'top';
    const sinks = rail.items.filter(i => i.type === 'node');
    const links = model.edges.filter(e => e.rail === rail);
    if (!links.length && !sinks.length) continue;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y, w, h) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + w); y2 = Math.max(y2, y + h); };
    for (const n of rm.nodes) add(n.x, n.y, n.w, n.h);
    for (const f of rm.frames) add(f.x, f.y, f.w, f.h);
    for (const r of rm.rails) add(r.x, r.y, r.w, r.h);
    for (const r of rm.edges) for (const q of r.pts) add(q.x, q.y, 0, 0);
    if (x1 === Infinity) { x1 = y1 = 16; x2 = y2 = 16; }
    const sw = Math.max(0, ...sinks.map(n => n.w)), sh = Math.max(0, ...sinks.map(n => n.h));
    // thickness of the band: the bus, a stub, the nodes, padding
    const T = 22 + (sinks.length ? 18 + (horiz ? sh : sw) : 0) + PAD;
    // the band's other dimension: the whole diagram, and enough for the nodes in the rail
    const need = sinks.reduce((t, n) => t + (horiz ? n.w : n.h) + 16, 0) + 120;
    // beside the diagram the labels of the links sit between its last border and the bus, so that gap grows
    // with the widest label
    const labW = Math.max(0, ...links.map(e => e.lab ? e.lab.w : 0));
    const gap = horiz ? GAP : Math.max(GAP, labW + 18 - 22);
    const L = Math.max(horiz ? x2 - x1 : y2 - y1, need);
    let band;
    if (side === 'bottom') band = { x: x1, y: y2 + gap, w: L, h: T };
    else if (side === 'right') band = { x: x2 + gap, y: y1, w: T, h: L };
    else if (side === 'top') { shiftAll(0, T + gap); band = { x: x1, y: y1, w: L, h: T }; }
    else { shiftAll(T + gap, 0); band = { x: x1, y: y1, w: T, h: L }; }
    // the bus: along the side of the band that faces the diagram
    const busAt = side === 'bottom' ? band.y + 22 : side === 'top' ? band.y + band.h - 22 : side === 'right' ? band.x + 22 : band.x + band.w - 22;
    const R = { rail, side, horiz, x: band.x, y: band.y, w: band.w, h: band.h, bus: [], dots: [] };
    // the nodes in the rail, along the bus; the title takes the start of the band
    let pos = horiz ? band.x + band.w - PAD : band.y + band.h - PAD;
    for (const n of sinks.slice().reverse()) {
      if (horiz) { pos -= n.w; n.x = pos; n.y = side === 'bottom' ? busAt + 18 : busAt - 18 - n.h; pos -= 16; }
      else { pos -= n.h; n.y = pos; n.x = side === 'right' ? busAt + 18 : busAt - 18 - n.w; pos -= 16; }
      rm.nodes.push(n);
    }
    /** @type {any[]} */
    const out = [];
    const sinkLinks = sinks.map(n => {
      const c = horiz ? n.x + n.w / 2 : n.y + n.h / 2;
      const inbound = links.some(e => e.b === n.id || (e.b === rail.id && !e.railFrom));
      const near = side === 'bottom' ? { x: c, y: busAt } : side === 'top' ? { x: c, y: busAt } : side === 'right' ? { x: busAt, y: c } : { x: busAt, y: c };
      const far = horiz ? { x: c, y: side === 'bottom' ? n.y : n.y + n.h } : { x: side === 'right' ? n.x : n.x + n.w, y: c };
      return { n, c, pts: [near, far], inbound };
    });
    // taps
    const taps = [];
    const blocked = new Set();
    for (const e of links) {
      const other = e.railFrom ? e.b : e.a;
      const o = model.nodes.get(other);
      if (!o || o.x === undefined || (o.parent && o.parent.type === 'rail')) continue;
      const used = taps.filter(t => t.o === o).length;
      let c = (horiz ? o.x + o.w / 2 : o.y + o.h / 2) + (used ? (used % 2 ? 1 : -1) * 8 * Math.ceil(used / 2) : 0);
      // a node on the border between two frames (a bridge) would send its tap along that border: take the
      // tap off the middle, towards whichever side of the node is clear of every border
      const nearBorder = v => rm.frames.some(f => horiz
        ? (Math.abs(v - f.x) < 7 || Math.abs(v - f.x - f.w) < 7) && o.y < f.y + f.h && f.y < o.y + o.h + 200
        : (Math.abs(v - f.y) < 7 || Math.abs(v - f.y - f.h) < 7) && o.x < f.x + f.w && f.x < o.x + o.w + 200);
      if (nearBorder(c)) {
        // the place on the node farthest from every border (6px in from its edge at most)
        const lo = (horiz ? o.x : o.y) + 6, hi = (horiz ? o.x + o.w : o.y + o.h) - 6, span = hi - lo;
        const dist = v => Math.min(Infinity, ...rm.frames.flatMap(f => horiz ? [Math.abs(v - f.x), Math.abs(v - f.x - f.w)] : [Math.abs(v - f.y), Math.abs(v - f.y - f.h)]));
        const options = [lo, hi, c - span / 3, c + span / 3, c - span / 4, c + span / 4].filter(v => v >= lo && v <= hi && !nearBorder(v));
        if (options.length) c = options.reduce((best, v) => dist(v) > dist(best) ? v : best);
      }
      const edge = side === 'bottom' ? o.y + o.h : side === 'top' ? o.y : side === 'right' ? o.x + o.w : o.x;
      const nodePt = horiz ? { x: c, y: edge } : { x: edge, y: c };
      const busPt = horiz ? { x: c, y: busAt } : { x: busAt, y: c };
      // anything between the node and the band is crossed
      const lo = Math.min(edge, busAt), hi = Math.max(edge, busAt);
      for (const m of rm.nodes) {
        if (m === o || m.parent === rail) continue;
        const across = horiz ? (m.x < c && c < m.x + m.w && m.y < hi && lo < m.y + m.h) : (m.y < c && c < m.y + m.h && m.x < hi && lo < m.x + m.w);
        if (across) blocked.add(`${e.railFrom ? rail.id : o.id} -> ${e.railFrom ? o.id : rail.id}: crosses ${m.id}`);
      }
      taps.push({ e, o, c, pts: e.railFrom ? [busPt, nodePt] : [nodePt, busPt] });
    }
    for (const b of blocked) rm.notes.push(`rail ${rail.id}: the link ${b}; a rail suits nodes near the edge it runs along`);
    // the bus itself
    const cs = [...taps.map(t => t.c), ...sinkLinks.map(t => t.c)];
    if (cs.length) {
      const a = Math.min(...cs), b = Math.max(...cs);
      R.bus = horiz ? [{ x: a, y: busAt }, { x: b, y: busAt }] : [{ x: busAt, y: a }, { x: busAt, y: b }];
      const busEdge = { a: rail.id, b: rail.id, tags: ['muted'], dashed: false, start: false, end: false, label: '', lab: null, rail };
      out.push({ e: busEdge, pts: R.bus.map(q => ({ ...q })), lab: null });
    }
    // a dot where a tap meets the bus, when two or more do, so the junction reads as a junction
    if (taps.length > 1) for (const t of taps) R.dots.push(t.e.railFrom ? t.pts[0] : t.pts[1]);
    for (const t of taps) {
      // the link's own look (dashes, colour, label), with the arrow where the link points
      const syn = { ...t.e, start: false, end: t.e.railFrom ? t.e.end : false };
      let lab = null;
      if (t.e.lab) {
        if (horiz) lab = { x: t.c + 6, y: (t.pts[0].y + t.pts[1].y) / 2 - t.e.lab.h / 2, anchor: 'start' };
        else {
          // between the border of the last frame the link crosses and the bus, where no zone title is
          const x0 = Math.min(t.pts[0].x, t.pts[1].x), x1 = Math.max(t.pts[0].x, t.pts[1].x);
          const past = Math.max(x0, ...rm.frames.filter(f => f.y < t.c && t.c < f.y + f.h && f.x + f.w > x0 && f.x < x1).map(f => f.x + f.w));
          const room = x1 - past;
          lab = room >= t.e.lab.w + 8 ? { x: (past + x1) / 2, y: t.c - 6 - t.e.lab.h, anchor: 'middle' } : { x: (x0 + x1) / 2, y: t.c - 6 - t.e.lab.h, anchor: 'middle' };
        }
      }
      out.push({ e: syn, pts: t.pts, lab });
    }
    for (const t of sinkLinks) {
      const syn = { a: rail.id, b: t.n.id, tags: ['muted'], dashed: false, start: false, end: t.inbound, label: '', lab: null, rail };
      out.push({ e: syn, pts: t.pts, lab: null });
    }
    rm.edges.push(...out);
    rm.rails.push(R);
    if (side === 'bottom') rm.height = Math.max(rm.height, band.y + band.h + 16);
    if (side === 'right') rm.width = Math.max(rm.width, band.x + band.w + 16);
    rm.width = Math.max(rm.width, band.x + band.w + 16);
    rm.height = Math.max(rm.height, band.y + band.h + 16);
  }
}

// ELK sometimes leaves a [span] node offset from the stack it feeds, by the same amount on
// every link (it keeps frames centred on each other). Slide the span node's frame over when
// that is free, so the links drop straight; links crossing the slid frame's edge get a jog.
// ELK lesson: with INCLUDE_CHILDREN, ELK keeps compound nodes roughly centred on each other, which can leave a node
// offset from what it links to in another frame: hence this, and the per-zone layout (one ELK run per zone).
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function straightenSpans(rm, model, flowH) {
  const X = flowH ? 'y' : 'x', Y = flowH ? 'x' : 'y';
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  for (const n of model.nodes.values()) {
    if (!n.span || n.x === undefined) continue;
    const g = n.span.g;
    const es = rm.edges.filter(r => !r.e.intra && ((r.e.a === n.id && g.idx.has(r.e.b)) || (r.e.b === n.id && g.idx.has(r.e.a))));
    if (!es.length) continue;
    const offs = es.map(r => {
      const p0 = r.e.a === n.id ? r.pts[0] : r.pts[r.pts.length - 1];
      const p1 = r.e.a === n.id ? r.pts[r.pts.length - 1] : r.pts[0];
      return p1[X] - p0[X];
    });
    const sorted = offs.slice().sort((u, v) => u - v);
    const d = sorted[Math.floor(sorted.length / 2)];
    if (Math.abs(d) < 1 || offs.some(o => Math.abs(o - d) > 16)) continue;
    const F = frameOfItem(n);
    const fbox = F && rm.frames.find(f => f.f === F);
    if (F && within(g, F)) continue;
    const inRegion = it => F ? within(it, F) : it === n;
    const box = fbox ? { x: fbox.x, y: fbox.y, w: fbox.w, h: fbox.h } : { x: n.x, y: n.y, w: n.w, h: n.h };
    const moved = { ...box, [X]: box[X] + d };
    const hits = [...model.nodes.values()].some(o => o.x !== undefined && !inRegion(o) &&
      o.x < moved.x + moved.w && moved.x < o.x + o.w && o.y < moved.y + moved.h && moved.y < o.y + o.h);
    if (hits) continue;
    const inside0 = p => p.x >= box.x - 0.5 && p.x <= box.x + box.w + 0.5 && p.y >= box.y - 0.5 && p.y <= box.y + box.h + 0.5;
    const cuts = rm.edges.some(r => {
      if (es.includes(r) || r.pts.some(inside0)) return false;
      for (let i = 1; i < r.pts.length; i++) {
        const p = r.pts[i - 1], q = r.pts[i];
        const x1 = Math.min(p.x, q.x), x2 = Math.max(p.x, q.x), y1 = Math.min(p.y, q.y), y2 = Math.max(p.y, q.y);
        if (x1 < moved.x + moved.w && moved.x < x2 + 0.01 && y1 < moved.y + moved.h && moved.y < y2 + 0.01) return true;
      }
      return false;
    });
    if (cuts) continue;
    const inside = p => p.x >= box.x - 0.5 && p.x <= box.x + box.w + 0.5 && p.y >= box.y - 0.5 && p.y <= box.y + box.h + 0.5;
    for (const o of model.nodes.values()) if (o.x !== undefined && inRegion(o)) o[X] += d;
    for (const gg of model.groups) if (gg.x !== undefined && gg.items.length && inRegion(gg.items[0])) gg[X] += d;
    if (fbox) fbox[X] += d;
    for (const r of rm.edges) {
      if (es.includes(r)) continue;
      const flags = r.pts.map(inside);
      if (!flags.some(Boolean)) continue;
      const out = [];
      r.pts.forEach((p, i) => {
        const q = { ...p };
        if (flags[i]) q[X] += d;
        if (i > 0 && flags[i] !== flags[i - 1]) {
          const prev = out[out.length - 1];
          if (Math.abs(prev[X] - q[X]) > 0.5 && Math.abs(r.pts[i - 1][X] - p[X]) < 0.5) {
            const mid = (prev[Y] + q[Y]) / 2;
            out.push({ [X]: prev[X], [Y]: mid }, { [X]: q[X], [Y]: mid });
          }
        }
        out.push(q);
      });
      r.pts = out;
      if (r.lab && inside({ x: r.lab.x, y: r.lab.y })) r.lab[X] += d;
    }
    for (const r of es) {
      const fromN = r.e.a === n.id;
      const a = fromN ? r.pts[0] : r.pts[r.pts.length - 1];
      const b = fromN ? r.pts[r.pts.length - 1] : r.pts[0];
      const a2 = { ...a, [X]: a[X] + d };
      /** @type {any[]} */
      let path = [a2, b];
      if (Math.abs(a2[X] - b[X]) > 0.5) {
        const mid = (a2[Y] + b[Y]) / 2;
        path = [a2, { [X]: a2[X], [Y]: mid }, { [X]: b[X], [Y]: mid }, b];
      }
      r.pts = fromN ? path : path.reverse();
      if (r.lab) r.lab[X] = (a2[X] + b[X]) / 2;
    }
  }
}// Lanes (swimlanes, the owner's design A for user journeys, December 2026): one band per actor, the whole length of
// the diagram, stacked in the order written, the flow running across them. ELK has no lanes: its layered layout
// orders and places the boxes of the whole flow at once, and is then given each box in its lane's band (along the
// flow where it put it, across it in the band) to route the links with its interactive strategies, which keep the
// places they are given. Each lane is as deep as its deepest layer; boxes alone in their layer stand in the middle
// of their band, so a lane's steps line up and the links between them run straight. Lanes keep LANE_GAP apart.
// The lane's title stands in a header at its start. ELK's interactive placement keeps a box where it is given unless
// something of its own (the placeholder of a long link) stands in the way: such a box is put back in its band, and its
// links get new routes from the router (rerouteBlocked), the one router there is.

const LANE_GAP = 8, LANE_PAD = 18, EDGE = 16;
// the room a lane's title takes at its start: beside it going right (the widest title, 180px at most, then cut
// short), above it going down
const laneHeader = (model, flowH) => flowH
  ? Math.min(180, Math.max(0, ...[...model.frames.values()].filter(f => f.swim).map(f => f.titleW || 0))) + 28
  : 30;

/**
 * The ELK graph again, each box in its lane's band, for ELK to route; and the bands, in the drawing's coordinates.
 * @param {import('../types').Model} model
 * @param {any} graph the graph ELK laid out
 * @param {any} res ELK's result
 * @param {boolean} flowH
 */
function laneGraph(model, graph, res, flowH) {
  const A = flowH ? 'x' : 'y', C = flowH ? 'y' : 'x', SA = flowH ? 'width' : 'height', SC = flowH ? 'height' : 'width';
  const lanes = /** @type {import('../types').ModelFrame[]} */ (model.root.items.filter(it => it.type === 'frame' && /** @type {any} */ (it).swim));
  const laneOf = new Map();
  for (const l of lanes) for (const it of l.items) laneOf.set(it.id, l);
  // a box the author did not write (a concentrator) goes in the lane of the first box it links
  const lane = id => { const e = model.edges.find(e => e.a === id || e.b === id); return laneOf.get(id) || (e && laneOf.get(e.a === id ? e.b : e.a)) || lanes[0]; };
  // the layers: boxes whose spans along the flow overlap stand in one
  const items = res.children.map(c => ({ c, l: lane(c.id) })).sort((p, q) => p.c[A] - q.c[A]);
  let layer = -1, end = -Infinity;
  for (const it of items) { if (it.c[A] >= end - 0.5) layer++; it.k = layer; end = Math.max(end, it.c[A] + it.c[SA]); }
  const GAP = Math.round(30 * model.spacing);
  const stacks = new Map();
  for (const it of items) { const key = it.l.id + '|' + it.k; if (!stacks.has(key)) stacks.set(key, []); stacks.get(key).push(it); }
  const depth = new Map(lanes.map(l => [l, 0]));
  for (const st of stacks.values()) { st.sort((p, q) => p.c[C] - q.c[C]); st.size = st.reduce((t, it) => t + it.c[SC], 0) + GAP * (st.length - 1); depth.set(st[0].l, Math.max(depth.get(st[0].l), st.size)); }
  const head = laneHeader(model, flowH);
  // the bands, from EDGE across; each box in the middle of its band, a layer's boxes one after the other
  const bands = [];
  let at = EDGE;
  for (const l of lanes) { const size = depth.get(l) + 2 * LANE_PAD; bands.push({ f: l, c0: at, size }); at += size + LANE_GAP; }
  const bandOf = new Map(bands.map(b => [b.f, b]));
  const want = new Map();
  for (const st of stacks.values()) {
    const b = bandOf.get(st[0].l);
    let c = b.c0 + (b.size - st.size) / 2;
    for (const it of st) { want.set(it.c.id, c); c += it.c[SC] + GAP; }
  }
  const minC = Math.min(...want.values()), maxC = Math.max(...items.map(it => want.get(it.c.id) + it.c[SC]));
  const last = bands[bands.length - 1], farC = last.c0 + last.size;
  // ELK keeps the places given (up to a shift of the whole): the padding puts the first band's edge at EDGE
  const pad = flowH
    ? `[top=${minC},left=${EDGE + head + LANE_PAD},bottom=${farC - maxC + EDGE},right=${EDGE + LANE_PAD}]`
    : `[top=${EDGE + head + LANE_PAD},left=${minC},bottom=${EDGE + LANE_PAD},right=${farC - maxC + EDGE}]`;
  const children = graph.children.map(ch => {
    const r = res.children.find(c => c.id === ch.id);
    return r ? { ...ch, [A]: r[A], [C]: want.get(ch.id) } : ch;
  });
  const g2 = {
    ...graph, children,
    layoutOptions: {
      ...graph.layoutOptions, 'elk.padding': pad,
      'elk.layered.layering.strategy': 'INTERACTIVE', 'elk.layered.crossingMinimization.strategy': 'INTERACTIVE',
      'elk.layered.nodePlacement.strategy': 'INTERACTIVE', 'elk.layered.cycleBreaking.strategy': 'INTERACTIVE',
    },
  };
  return { graph: g2, bands, want, head };
}

/**
 * The lanes as zones: each band the whole length of the drawing; a box ELK moved out of its place in its band is put
 * back. Returns the links of the boxes put back, to be routed again.
 * @param {import('../types').Drawing} rm
 * @param {{ bands: any[], head: number, want: Map<string, number> }} lanes
 * @param {boolean} flowH
 */
function placeLanes(rm, lanes, flowH) {
  const len = flowH ? rm.width : rm.height, C = flowH ? 'y' : 'x';
  // ELK keeps the places given up to a shift of the whole (room for the labels over the first band's links): the
  // bands move with it
  const shifts = rm.nodes.filter(n => lanes.want.has(n.id)).map(n => n[C] - lanes.want.get(n.id)).sort((a, b) => a - b);
  const shift = shifts.length ? shifts[Math.floor(shifts.length / 2)] : 0;
  const back = new Set();
  for (const n of rm.nodes) {
    if (!lanes.want.has(n.id) || Math.abs(n[C] - lanes.want.get(n.id) - shift) < 0.5) continue;
    n[C] = lanes.want.get(n.id) + shift;
    for (const r of rm.edges) if (r.e.a === n.id || r.e.b === n.id) back.add(r);
  }
  for (const b of lanes.bands) {
    const fr = rm.frames.find(f => f.f === b.f);
    if (!fr) continue;
    if (flowH) Object.assign(fr, { x: EDGE, y: b.c0 + shift, w: len - 2 * EDGE, h: b.size });
    else Object.assign(fr, { x: b.c0 + shift, y: EDGE, w: b.size, h: len - 2 * EDGE });
    fr.lane = { head: lanes.head, flowH };
    fr.widen = null;
  }
  return back;
}

// A link with one step (down, across, down; or right, up/down, right) has its step wherever ELK's
// channel assignment put it: right under one source, near the target for another. Put the steps of the
// links that share a target (or a source) at one height, in the middle of the gap between them, so the
// bends line up. Skipped for a group when that would touch a node or run along another link.
// Do two orthogonal stretches lie on top of each other (closer than 4px, sharing more than 6px)?
function overlapSeg(a, b, c, d, near = 4) {
  const h1 = Math.abs(a.y - b.y) < 0.5, h2 = Math.abs(c.y - d.y) < 0.5, v1 = Math.abs(a.x - b.x) < 0.5, v2 = Math.abs(c.x - d.x) < 0.5;
  if (h1 && h2) return Math.abs(a.y - c.y) < near && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > 6;
  if (v1 && v2) return Math.abs(a.x - c.x) < near && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > 6;
  return false;
}
// How many times a path crosses other links (proper crossings of orthogonal stretches).
// Whether two segments of any slope cross (each strictly inside the other, not at an end): for curves, sampled
function anyCross(a, b, c, d) {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(den) < 1e-9) return false;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}
function crossSeg(a, b, c, d) {
  const h1 = Math.abs(a.y - b.y) < 0.5, h2 = Math.abs(c.y - d.y) < 0.5;
  if (h1 === h2) return false;
  const [H0, H1, V0, V1] = h1 ? [a, b, c, d] : [c, d, a, b];
  return Math.min(H0.x, H1.x) + 0.5 < V0.x && V0.x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < H0.y && H0.y < Math.max(V0.y, V1.y) - 0.5;
}
/** @param {import('./types').Drawing} rm */
function crossingsWith(rm, path, self) {
  let n = 0;
  for (const o of rm.edges) {
    if (o === self || !o.pts || o.e.rail || o.e.lifeline || o.e.divider) continue;
    const share = o.e.a === self.e.a || o.e.a === self.e.b || o.e.b === self.e.a || o.e.b === self.e.b;
    if (share) continue;
    for (let i = 1; i < path.length; i++) for (let j = 1; j < o.pts.length; j++) if (crossSeg(path[i - 1], path[i], o.pts[j - 1], o.pts[j])) n++;
  }
  return n;
}
/** @param {import('./types').Drawing} rm */
function overlapsLinks(rm, path, skip, near = 4) {
  for (const o of rm.edges) {
    if (skip.has(o) || !o.pts || o.e.rail || o.e.lifeline || o.e.divider) continue;
    for (let i = 1; i < path.length; i++) for (let j = 1; j < o.pts.length; j++) if (overlapSeg(path[i - 1], path[i], o.pts[j - 1], o.pts[j], near)) return true;
  }
  return false;
}

// overlapsLinks for many paths against links that do not move meanwhile: their stretches sorted by where they lie,
// level ones by their height and upright ones by their x, so each test looks only at those within reach (the same
// answers: a stretch shorter than half a pixel both ways is level and upright, as in overlapSeg)
function linkIndex(rm, skip) {
  const H = [], V = [], P = [];
  for (const o of rm.edges) {
    if (skip.has(o) || !o.pts || o.e.rail || o.e.lifeline || o.e.divider) continue;
    for (let j = 1; j < o.pts.length; j++) {
      const c = o.pts[j - 1], d = o.pts[j], h = Math.abs(c.y - d.y) < 0.5, v = Math.abs(c.x - d.x) < 0.5;
      if (h) H.push([c.y, c, d]);
      if (v) V.push([c.x, c, d]);
      if (v && !h) P.push([c, d]);
    }
  }
  H.sort((p, q) => p[0] - q[0]); V.sort((p, q) => p[0] - q[0]);
  // the first entry at or above k
  const from = (L, k) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][0] < k) lo = m + 1; else hi = m; } return lo; };
  const any = (L, a, b, near, A) => {
    for (let i = from(L, (A === 'x' ? a.y : a.x) - near); i < L.length && L[i][0] <= (A === 'x' ? a.y : a.x) + near; i++)
      if (overlapSeg(a, b, L[i][1], L[i][2], near)) return true;
    return false;
  };
  return {
    overlaps(path, near = 4) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i], h = Math.abs(a.y - b.y) < 0.5, v = Math.abs(a.x - b.x) < 0.5;
        // (level against level, upright against upright; a point against a level stretch as level, against an upright
        // one that is not level as upright)
        if (h && any(H, a, b, near, 'x')) return true;
        if (v && !h && any(V, a, b, near, 'y')) return true;
        if (v && h && P.some(([c, d]) => overlapSeg(a, b, c, d, near))) return true;
      }
      return false;
    },
  };
}

function simplifyPts(pts) {
  const o = [{ ...pts[0] }];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = o[o.length - 1], b = pts[i], c = pts[i + 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.5) continue;
    // (a point on a straight run goes, when the run without it is still straight: points drifting a fraction of a
    // pixel each, 198.2 then 198 then 197.7, would otherwise leave a slanted stretch)
    if ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5 && Math.abs(a.x - c.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5 && Math.abs(a.y - c.y) < 0.5)) continue;
    o.push({ ...b });
  }
  o.push({ ...pts[pts.length - 1] });
  return o;
}
/** @param {import('../types').Drawing} rm */
function alignJogs(rm) {
  const simp = simplifyPts;
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  // single-step links: kind 'v' (vertical, horizontal, vertical: the step has a y) or 'h' (the step has an x)
  const zs = [];
  for (const r of rm.edges) {
    // (a merged line, a tree's bar, moves as one: none of its links has a step of its own to align)
    if (!r.pts || r.pts.length < 2 || r.e.a === r.e.b || r.merged) continue;
    const q = simp(r.pts);
    if (q.length !== 4) continue;
    // the ends must face each other: a link that enters its target from the far side would cut through it
    let sb = rm.nodes.find(n => n.id === r.e.a), tb = rm.nodes.find(n => n.id === r.e.b);
    // the points may run either way round (a link written with <-): take the node nearer the first point as its start
    const dd = (n, p) => n && n.x !== undefined ? Math.hypot(Math.max(n.x - p.x, 0, p.x - n.x - n.w), Math.max(n.y - p.y, 0, p.y - n.y - n.h)) : Infinity;
    if (dd(tb, q[0]) < dd(sb, q[0])) [sb, tb] = [tb, sb];
    const facing = (kind) => !sb || !tb || sb.x === undefined || tb.x === undefined || (kind === 'v'
      ? Math.abs(q[0].y - (sb.y + sb.h)) < 2 && Math.abs(q[3].y - tb.y) < 2
      : Math.abs(q[0].x - (sb.x + sb.w)) < 2 && Math.abs(q[3].x - tb.x) < 2);
    if (eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x) && q[0].y < q[3].y && facing('v')) zs.push({ r, q, kind: 'v', lo: q[0].y, hi: q[3].y });
    else if (eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y) && q[0].x < q[3].x && facing('h')) zs.push({ r, q, kind: 'h', lo: q[0].x, hi: q[3].x });
  }
  const groups = new Map();
  const used = new Set();
  for (const key of ['b', 'a']) for (const z of zs) {
    if (used.has(z)) continue;
    const k = z.kind + '|' + key + '|' + z.r.e[key];
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(z);
  }
  for (const [, list] of groups) {
    let fresh = list.filter(z => !used.has(z)), c, ok = false;
    // the group's links that cannot reach the shared step (a node in the way) leave the group, and the step is
    // placed again for the others
    const kind = list[0].kind;
    for (let attempt = 0; attempt < 4 && fresh.length && !ok; attempt++) {
      // the gap every link in the group can put its step in
      const lo = Math.max(...fresh.map(z => z.lo)) + 10, hi = Math.min(...fresh.map(z => z.hi)) - 10;
      if (lo > hi) break;
      // the middle of the gap, unless a frame border is there: then the place in the gap farthest from borders
      const borderGap = v => Math.min(Infinity, ...rm.frames.filter(f => fresh.some(z => kind === 'v'
        ? Math.min(z.q[0].x, z.q[3].x) < f.x + f.w && f.x < Math.max(z.q[0].x, z.q[3].x)
        : Math.min(z.q[0].y, z.q[3].y) < f.y + f.h && f.y < Math.max(z.q[0].y, z.q[3].y)))
        .flatMap(f => kind === 'v' ? [Math.abs(v - f.y), Math.abs(v - f.y - f.h)] : [Math.abs(v - f.x), Math.abs(v - f.x - f.w)]));
      c = (lo + hi) / 2;
      if (borderGap(c) < 10) {
        let best = c, gap = borderGap(c);
        for (let i = 0; i <= 12; i++) { const v = lo + (hi - lo) * i / 12, g = borderGap(v); if (g > gap + 0.5 || (Math.abs(g - gap) <= 0.5 && Math.abs(v - (lo + hi) / 2) < Math.abs(best - (lo + hi) / 2))) { best = v; gap = g; } }
        c = best;
      }
      // the new steps must clear every node and not run along another link
      const steps = fresh.map(z => kind === 'v'
        ? { x1: Math.min(z.q[0].x, z.q[3].x), x2: Math.max(z.q[0].x, z.q[3].x), y1: c, y2: c }
        : { x1: c, x2: c, y1: Math.min(z.q[0].y, z.q[3].y), y2: Math.max(z.q[0].y, z.q[3].y) });
      // and so must the stretches on either side, which grow or shrink to meet the new step (a link's own ends aside)
      const legs = fresh.flatMap(z => kind === 'v'
        ? [{ z, x1: z.q[0].x, x2: z.q[0].x, y1: Math.min(z.q[0].y, c), y2: Math.max(z.q[0].y, c) }, { z, x1: z.q[3].x, x2: z.q[3].x, y1: Math.min(z.q[3].y, c), y2: Math.max(z.q[3].y, c) }]
        : [{ z, x1: Math.min(z.q[0].x, c), x2: Math.max(z.q[0].x, c), y1: z.q[0].y, y2: z.q[0].y }, { z, x1: Math.min(z.q[3].x, c), x2: Math.max(z.q[3].x, c), y1: z.q[3].y, y2: z.q[3].y }]);
      // (the node a stretch starts on is its own: a link to a table row names the row, so it is found by place)
      const onIt = (n, z) => [z.q[0], z.q[3]].some(p => p.x >= n.x - 2 && p.x <= n.x + n.w + 2 && p.y >= n.y - 2 && p.y <= n.y + n.h + 2);
      const stepHits = st => rm.nodes.some(n => n.x !== undefined && st.x1 < n.x + n.w && n.x < st.x2 && st.y1 < n.y + n.h && n.y < st.y2);
      const blockedZ = new Set([...legs.filter(st => rm.nodes.some(n => n.x !== undefined && !onIt(n, st.z) && st.x1 < n.x + n.w && n.x < st.x2 + 0.01 && st.y1 < n.y + n.h && n.y < st.y2 + 0.01)).map(st => st.z),
        ...fresh.filter((z, k) => stepHits(steps[k]))]);
      if (blockedZ.size) { fresh = fresh.filter(z => !blockedZ.has(z)); continue; }
      const along = steps.some(st => rm.edges.some(o => {
        if (fresh.some(z => z.r === o) || !o.pts) return false;
        for (let i = 1; i < o.pts.length; i++) {
          const a = o.pts[i - 1], b = o.pts[i];
          if (kind === 'v' && eq(a.y, b.y) && Math.abs(a.y - c) < 3 && Math.min(a.x, b.x) < st.x2 && st.x1 < Math.max(a.x, b.x)) return true;
          if (kind === 'h' && eq(a.x, b.x) && Math.abs(a.x - c) < 3 && Math.min(a.y, b.y) < st.y2 && st.y1 < Math.max(a.y, b.y)) return true;
        }
        return false;
      }));
      if (along) break;
      ok = true;
    }
    if (!ok) continue;
    for (const z of fresh) {
      const [p0, , , p3] = z.q;
      const old = z.q[1][kind === 'v' ? 'y' : 'x'];
      z.r.pts = kind === 'v' ? [p0, { x: p0.x, y: c }, { x: p3.x, y: c }, p3] : [p0, { x: c, y: p0.y }, { x: c, y: p3.y }, p3];
      // a label that sat on the old step moves with it, and sits beside the new one (above a horizontal step,
      // to the right of a vertical one), never on the line
      const lab = z.r.lab, eh = z.r.e.lab ? z.r.e.lab.h : 14;
      if (lab && Math.abs((kind === 'v' ? lab.y : lab.x) - old) < 40) {
        if (kind === 'v') { lab.x = (p0.x + p3.x) / 2; lab.anchor = 'middle'; lab.y = c - 4 - eh; }
        else { lab.x = c + 6; lab.anchor = 'start'; lab.y = (p0.y + p3.y) / 2 - eh / 2; }
      }
      used.add(z);
    }
  }
}

// Frames hug their content (ELK leaves room for routing that reads as empty space),
// then [bridge] nodes are set on the border between their frame and the one linking in.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function fitFrames(rm, model, flowH) {
  const box = new Map(rm.frames.map(fr => [fr.f.id, fr]));
  const PAD = 18;
  const was = zoneRects(rm);
  for (const fr of [...rm.frames].sort((a, b) => b.depth - a.depth)) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y, w, h) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + w); y2 = Math.max(y2, y + h); };
    for (const it of leafItems(fr.f)) {
      if ((it.type === 'node' || it.type === 'group') && it.x !== undefined) add(it.x, it.y, it.w, it.h);
      else if (it.type === 'frame' && box.has(it.id)) { const c = box.get(it.id); add(c.x, c.y, c.w, c.h); }
    }
    if (x1 === Infinity) continue;
    const top = fr.f.title ? 34 : PAD;
    let nx = x1 - PAD, nw = x2 - x1 + 2 * PAD;
    const minW = (fr.f.titleW || 0) + 36;
    fr.widen = null;
    if (nw < minW) { fr.widen = { cx1: nx, cx2: nx + nw, minW, ex: fr.x, ew: fr.w }; nx -= (minW - nw) / 2; nw = minW; }
    Object.assign(fr, { x: nx, y: y1 - top, w: nw, h: y2 - y1 + top + PAD });
  }
  // a frame widened to fit its title grows away from its neighbours
  const hit = (a, b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const nested = (a, b) => { for (let p = a.f.parent; p; p = p.parent) if (p === b.f) return true; return false; };
  for (const fr of rm.frames) {
    if (!fr.widen) continue;
    const { cx1, cx2, minW, ex, ew } = fr.widen;
    // centred first, then where the layout had room for it (ELK puts the spare width on one side), then flush with
    // either end of the contents, then any place in between
    const tries = [fr.x];
    if (ex !== undefined && ew >= minW - 0.5) tries.push(ex, ex + ew - minW);
    tries.push(cx2 - minW, cx1);
    for (let x = cx2 - minW; x <= cx1; x += 4) tries.push(x);
    let placed = false;
    for (const x of tries) {
      const c = { ...fr, x };
      if (!rm.frames.some(o => o !== fr && !nested(fr, o) && !nested(o, fr) && hit(c, o))) { fr.x = x; placed = true; break; }
    }
    // no room beside its neighbours: the zone keeps the width of its contents and its title is shortened (the
    // whole title is kept as the zone's tooltip)
    if (!placed) { fr.x = cx1; fr.w = cx2 - cx1; fr.titleFit = Math.max(40, fr.w - 36); }
  }
  // (a link that ends on a zone itself goes to its new border, or is cut where it meets it)
  followZones(rm, was);
  endOnZoneBorders(rm);

  const frameOf = frameOfItem;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  const plans = new Map();
  for (const n of model.nodes.values()) {
    if (!n.tags.includes('bridge') || n.x === undefined) continue;
    const F = frameOf(n);
    if (!F || !box.has(F.id)) continue;
    const fb = box.get(F.id);
    // the zone from the text (bridgeZone): only that one, and only when the layout put it before the bridge and level
    const Q = bridgeZone(n, model);
    if (!Q || !box.has(Q.id)) continue;
    const qb = box.get(Q.id);
    const level = flowH ? qb.y < n.y + n.h && n.y < qb.y + qb.h : qb.x < n.x + n.w && n.x < qb.x + qb.w;
    if (!level || !(flowH ? qb.x < fb.x : qb.y < fb.y)) continue;
    const best = { Q, qb };
    const c = flowH ? n.x + n.w / 2 : n.y + n.h / 2;
    if (bridgeAhead(n, model, flowH)) continue;
    const p = plans.get(F.id) || { fb, cut: Infinity, nodes: [], others: new Map() };
    p.cut = Math.min(p.cut, c);
    p.nodes.push(n);
    p.others.set(best.Q.id, best.qb);
    plans.set(F.id, p);
  }
  // growing a frame must not swallow a node or frame that belongs elsewhere
  const owns = (fr, n) => { for (let p = n.parent; p; p = p.parent) if (p === fr.f) return true; return false; };
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const related = (a, b) => within(a.f, b.f) || within(b.f, a.f);
  const clean = (fr, cand) => {
    for (const n of model.nodes.values()) if (n.x !== undefined && !n.tags.includes('bridge') && !owns(fr, n) && overlaps(cand, n)) return false;
    for (const o of rm.frames) if (o !== fr && !related(o, fr) && overlaps(cand, o)) return false;
    return true;
  };
  for (const p of plans.values()) {
    const { fb } = p;
    const grow = (b, n) => {
      if (flowH) { const y1 = Math.min(b.y, n.y - 14), y2 = Math.max(b.y + b.h, n.y + n.h + 14); b.y = y1; b.h = y2 - y1; }
      else { const x1 = Math.min(b.x, n.x - 14), x2 = Math.max(b.x + b.w, n.x + n.w + 14); b.x = x1; b.w = x2 - x1; }
    };
    if (flowH) { const r = fb.x + fb.w; fb.x = p.cut; fb.w = r - p.cut; }
    else {
      const b = fb.y + fb.h; fb.y = p.cut; fb.h = b - p.cut + (fb.f.title ? 16 : 0);
      fb.titleBottom = true;
    }
    const qbKey = (pl, q) => [...pl.others.entries()].find(([, v]) => v === q)[0];
    for (const qb of [...p.others.values()]) {
      const ext = { ...qb };
      if (flowH) { if (ext.x + ext.w < p.cut) ext.w = p.cut - ext.x; }
      else if (ext.y + ext.h < p.cut) ext.h = p.cut - ext.y;
      if (clean(qb, ext)) Object.assign(qb, { w: ext.w, h: ext.h });
      else { p.others.delete(qbKey(p, qb)); continue; }
      for (const n of p.nodes) {
        const c = { ...qb }; grow(c, n);
        if (clean(qb, c)) Object.assign(qb, { x: c.x, y: c.y, w: c.w, h: c.h });
        grow(fb, n);
      }
    }
  }
  // a bridged frame and the frame it touches share one span across the flow, like bands
  for (let pass = 0; pass < 4; pass++) for (const p of plans.values()) {
    for (const qb of p.others.values()) {
      const fb = p.fb;
      let cf, cq;
      if (flowH) { const y1 = Math.min(fb.y, qb.y), y2 = Math.max(fb.y + fb.h, qb.y + qb.h); cf = { ...fb, y: y1, h: y2 - y1 }; cq = { ...qb, y: y1, h: y2 - y1 }; }
      else { const x1 = Math.min(fb.x, qb.x), x2 = Math.max(fb.x + fb.w, qb.x + qb.w); cf = { ...fb, x: x1, w: x2 - x1 }; cq = { ...qb, x: x1, w: x2 - x1 }; }
      const others = rm.frames.filter(o => o !== fb && o !== qb);
      const save = rm.frames; rm.frames = others.concat([fb, qb]);
      if (clean(fb, cf)) Object.assign(fb, { x: cf.x, y: cf.y, w: cf.w, h: cf.h });
      if (clean(qb, cq)) Object.assign(qb, { x: cq.x, y: cq.y, w: cq.w, h: cq.h });
      rm.frames = save;
    }
  }
  // frames may now reach past ELK's canvas
  const labX = rm.edges.filter(r => r.lab && r.e.lab).map(r => labelBox(r).x);
  const labY = rm.edges.filter(r => r.lab && r.e.lab).map(r => labelBox(r).y);
  const minX = Math.min(16, ...rm.frames.map(f => f.x), ...labX.map(x => x + 8)), minY = Math.min(16, ...rm.frames.map(f => f.y), ...labY.map(y => y + 8));
  const dx = 16 - minX, dy = 16 - minY;
  if (dx > 0 || dy > 0) {
    const mv = o => { o.x += dx; o.y += dy; };
    for (const n of model.nodes.values()) if (n.x !== undefined) mv(n);
    for (const g of model.groups) if (g.x !== undefined) mv(g);
    for (const { pts, lab, bez } of rm.edges) { pts.forEach(mv); (bez || []).forEach(mv); if (lab) mv(lab); }
    for (const fr of rm.frames) mv(fr);
    rm.width += dx; rm.height += dy;
  }
  for (const r of rm.edges) {
    if (!r.lab || !r.e.lab) continue;
    const lb = labelBox(r);
    rm.width = Math.max(rm.width, lb.x + lb.w + 8);
    rm.height = Math.max(rm.height, lb.y + lb.h + 8);
  }
  for (const fr of rm.frames) {
    rm.width = Math.max(rm.width, fr.x + fr.w + 16);
    rm.height = Math.max(rm.height, fr.y + fr.h + 16);
  }
}

// ---------------------------------------------------------------- rendering

const PALETTE = {
  light: {
    fg: '#1d2330', muted: '#5d6677', panel: '#ffffff', box: '#ffffff', line: '#1d2330', engine: '#f2f3f5',
    storeFill: '#fff8db', storeLine: '#9a6700', ok: '#1a7f37', bad: '#c62a2f', soft: '#9aa1ad',
    zones: { green: ['#eef7f1', '#7fb38f', '#3f7a52'], blue: ['#eef2f8', '#8aa0c2', '#4a6491'], orange: ['#fbf1e6', '#d0a06a', '#9a6427'], purple: ['#f3effb', '#a78fd6', '#7d62b8'], grey: ['#f4f5f7', '#b5bac4', '#6b7280'] },
  },
  dark: {
    fg: '#e3e6ec', muted: '#9aa3b2', panel: '#181b21', box: '#1b1e25', line: '#c9ced8', engine: '#23262d',
    storeFill: '#33290f', storeLine: '#e5b94e', ok: '#5cc97a', bad: '#ff7b7b', soft: '#6b7385',
    zones: { green: ['#15241b', '#4f8a62', '#7fc497'], blue: ['#18202d', '#4f6a94', '#8fb0e0'], orange: ['#2a1f14', '#a3743d', '#e0a868'], purple: ['#211a33', '#7d62b8', '#b39ce8'], grey: ['#1d2027', '#4a505c', '#a3aab6'] },
  },
};

function diagramCSS(p, scope) {
  const s = scope ? scope + ' ' : '';
  const css = baseCSS(p, s);
  // the hand-drawn style (style hand): zones washed lighter under their hachure (its lettering: handCSS)
  const h = scope ? `${scope}.hand ` : '.hand ';
  return css + `${h}.zone{fill-opacity:.5}${h}.hach{fill:none;stroke-width:.7;opacity:.4}${h}.sk2{fill:none!important}`;
}
// The hand-drawn style's fonts (Google Fonts, all under the SIL Open Font License), each drawn at the size where its
// words take the room Inter's measures gave them (the widest of a set of labels, regular and bold, at most 98% of
// Inter's), so the layout is the plain style's whatever the font. Kalam unless the author names another (the owner,
// December 2026). bold: the font has a bold of its own (else the browser thickens it).
const HAND_FONTS = {
  'Kalam': { scale: 1.025, bold: true }, 'Shantell Sans': { scale: 0.816, bold: true }, 'Patrick Hand': { scale: 1.204 },
  'Architects Daughter': { scale: 0.936 }, 'Gochi Hand': { scale: 1.07 }, 'Caveat': { scale: 1.266, bold: true },
  'Comic Neue': { scale: 1.06, bold: true }, 'Handlee': { scale: 1.077 }, 'Mali': { scale: 0.887, bold: true },
  'Indie Flower': { scale: 1.099 }, 'Itim': { scale: 1.008 },
};
const handSlug = f => 'hand-' + f.toLowerCase().replace(/\s+/g, '-');
// a drawing's lettering in its hand font: carried in the drawing itself, scoped to its font, so drawings in different
// fonts can share a page; the font is asked from Google Fonts (where it cannot load, the system's hand font stands in)
function handCSS(font) {
  const f = HAND_FONTS[font], h = `.${handSlug(font)} `;
  const sized = (baseCSS(PALETTE.light, '').match(/[^{}]+\{[^}]*font-size:[^}]*\}/g) || []).map(rule => {
    const [sel, body] = rule.split('{'), px = +body.match(/font-size:([\d.]+)px/)[1];
    return sel.split(',').map(x => h + x.trim()).join(',') + `{font-size:${r1(px * f.scale)}px}`;
  }).join('');
  return `@import url('https://fonts.googleapis.com/css2?family=${font.replace(/ /g, '+')}${f.bold ? ':wght@400;700' : ''}&display=swap');` +
    `${h}text{font-family:'${font}',"Segoe Print","Comic Sans MS",cursive;font-size:${r1(12 * f.scale)}px}` + sized;
}
function baseCSS(p, s) {
  const z = Object.entries(p.zones).map(([k, [f, st, ink]]) => `${s}.zone-${k}{fill:${f};stroke:${st}}${s}.mki.ink-${k}{stroke:${ink}}`).join('');
  return `${s}text{font:12px Inter,system-ui,-apple-system,"Segoe UI",sans-serif}` +
    `${s}.fg{fill:${p.fg}}${s}.muted{fill:${p.muted}}` +
    `${s}.dtitle{font-size:16px;font-weight:700}${s}.cap{font-size:12px}${s}.ck{font-size:10.5px}${s}.cv{font-size:11px;font-weight:600}${s}.name{font-size:13px;font-weight:600}${s}.note{font-size:11px;font-weight:400}${s}.ztitle{font-size:11.5px;font-weight:600}` +
    `${s}.halo{paint-order:stroke;stroke:${p.panel};stroke-width:4px;stroke-linejoin:round}` +
    `${s}.labbg{fill:${p.panel}}` +
    `${s}.box{fill:${p.box};stroke:${p.line};stroke-width:1.2}` +
    `${s}.box.engine{fill:${p.engine}}${s}.box.store{fill:${p.storeFill};stroke:${p.storeLine};stroke-width:1.4}` +
    `${s}.box.ok{stroke:${p.ok};stroke-width:1.6}${s}.box.bad{stroke:${p.bad};stroke-width:1.6}` +
    `${s}.box.muted{stroke:${p.soft}}${s}.dashed{stroke-dasharray:4 3}` +
    `${s}.dot{fill:${p.line}}` +
    `${s}.ntext{fill:${p.muted};font-size:12px;font-style:italic}${s}.nline{fill:none;stroke:${p.soft};stroke-width:0.8}${s}.npin{fill:${p.soft}}` +
    `${s}.nnum{fill:${p.line}}${s}.nnumt{fill:${p.panel};font-size:9px;font-weight:700}${s}.nnumlist{fill:${p.fg};font-size:14px;font-weight:700}${s}.ntextlist{fill:${p.fg};font-size:14px}${s}.nrule{stroke:${p.soft};stroke-width:0.6;opacity:.6}` +
    `${s}.nhalo{fill:none;stroke:${p.fg};stroke-width:1.5;stroke-dasharray:3 3;opacity:0;transition:opacity .2s}` +
    `${s}.nlinehi{fill:none;stroke:${p.fg};stroke-width:1.2;opacity:0;transition:opacity .2s}` +
    `${s}.npin,${s}.nnumg,${s}.ntext,${s}.ntextlist,${s}.nnumlist{transform-box:fill-box;transition:transform .2s,fill .2s}${s}.npin,${s}.nnumg{transform-origin:center}${s}.ntext,${s}.ntextlist,${s}.nnumlist{transform-origin:left center}` +
    `${s}.nnote:hover .nhalo,${s}.nnote:focus .nhalo{opacity:.6}${s}.nnote:hover .nlinehi,${s}.nnote:focus .nlinehi{opacity:.8}` +
    `${s}.nnote:hover .npin,${s}.nnote:focus .npin{transform:scale(2)}${s}.nnote:hover .nnumg,${s}.nnote:focus .nnumg{transform:scale(1.35)}` +
    `${s}.nnote:hover .ntext{fill:${p.fg}}` +
    `@media (prefers-reduced-motion:reduce){${s}.nnote *{transition:none}}` +
    `${s}.sheet{fill:none;stroke:${p.soft};stroke-width:1.1}${s}.sheeto{fill:none;stroke:${p.soft};stroke-width:0.6;opacity:.6}${s}.tbcell{fill:${p.panel};stroke:${p.soft};stroke-width:0.8}` +
    `${s}.card{fill:none;stroke:${p.line};stroke-width:1.2}${s}.cardo{fill:${p.panel};stroke:${p.line};stroke-width:1.2}` +
    `${s}.thead{fill:${p.engine}}${s}.tsep{fill:none;stroke:${p.soft};stroke-width:1}${s}.sbar{fill:none;stroke:${p.soft};stroke-width:1}${s}.sdot{fill:${p.soft}}${s}.tframe{fill:none;stroke:${p.line};stroke-width:1.2}` +
    `${s}.tframe.ok{stroke:${p.ok};stroke-width:1.6}${s}.tframe.bad{stroke:${p.bad};stroke-width:1.6}${s}.tframe.muted{stroke:${p.soft}}` +
    `${s}.mk{font-size:9px;font-weight:700;letter-spacing:.03em}${s}.cn{font-size:12px;font-weight:400}${s}.cn.pk{font-weight:700}${s}.ct{font-size:11px}` +
    `${s}.keyf circle{fill:${p.line};stroke:${p.line};stroke-width:1.2}${s}.keyo circle{fill:${p.panel};stroke:${p.line};stroke-width:1.2}${s}.keyf path,${s}.keyo path{fill:none;stroke:${p.line};stroke-width:1.3}` +
    `${s}.ico{fill:none;stroke:${p.line};stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}` +
    `${s}.logo{fill:${p.line};stroke:none}${s}.logo-soft{fill:${p.muted};stroke:none}` +
    `${s}.mki{fill:none;stroke:${p.muted};stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}` +
    `${s}.zone{stroke-width:1}${z}${s}.zground{stroke:none}` +
    `${s}.arrow{fill:none;stroke:${p.line};stroke-width:1.2}${s}.arrow.ok{stroke:${p.ok}}${s}.arrow.bad{stroke:${p.bad}}${s}.arrow.muted{stroke:${p.soft}}${s}.arrow.main{stroke-width:2.4}` +
    `${s}.xm{fill:none;stroke:${p.line};stroke-width:1.6;stroke-linecap:round}${s}.xm.head-ok{stroke:${p.ok}}${s}.xm.head-bad{stroke:${p.bad}}${s}.xm.head-muted{stroke:${p.soft}}` +
    `${s}.head{fill:${p.line}}${s}.head-ok{fill:${p.ok}}${s}.head-bad{fill:${p.bad}}${s}.head-muted{fill:${p.soft}}`;
}

// the weight and slant each text class sets (read from the style itself, so the two never disagree): [classes, weight,
// italic], a rule of more classes after those of fewer, as CSS weighs them
function textFaces() {
  const rules = [];
  for (const [, sel, body] of baseCSS(PALETTE.light, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const w = body.match(/font-weight:(\d+)/), it = body.match(/font-style:(\w+)/);
    if (!w && !it) continue;
    for (const one of sel.split(',')) {
      if (!/^(\.[\w-]+)+$/.test(one.trim())) continue;
      rules.push({ classes: one.trim().slice(1).split('.'), weight: w ? +w[1] : null, italic: it ? it[1] === 'italic' : null });
    }
  }
  return rules.sort((a, b) => a.classes.length - b.classes.length);
}

// theme 'light' or 'dark' fixes the palette; without one the SVG follows prefers-color-scheme
function standaloneCSS(theme) {
  if (theme === 'light' || theme === 'dark') return diagramCSS(PALETTE[theme], '');
  return diagramCSS(PALETTE.light, '') + `@media (prefers-color-scheme: dark){${diagramCSS(PALETTE.dark, '')}}`;
}

// Fonts carried in a standalone SVG, so it is lettered as it was laid out wherever it is opened, offline too: Inter
// (the font every text is measured in), the hand font of a hand-drawn drawing, JetBrains Mono for code (0.6 em a
// glyph, as the engine measures code). Only the faces the drawing uses, and in each only the characters it draws with
// it; the font data comes from the caller (Node: the font files, cut to those characters; a page: Google Fonts).

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = t => t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => e[0] !== '#' ? ENTITY[e] ?? all : String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)));
const attr = (tag, k) => { const m = tag.match(new RegExp(`\\s${k}="([^"]*)"`)); return m ? m[1] : null; };

// The faces an SVG of the engine draws text with: [{ family, weight, italic, text }], text the characters drawn in it
function fontFaces(svg) {
  const rules = textFaces();
  const root = (svg.match(/<svg\b[^>]*\sclass="([^"]*)"/) || [])[1] || '';
  const hand = Object.keys(HAND_FONTS).find(f => root.split(/\s+/).includes(handSlug(f)));
  const base = hand || 'Inter';
  const faces = new Map(), stack = [];
  for (const [tok, close, name, rest, txt] of svg.matchAll(/<(\/?)(text|tspan)\b([^>]*)>|<[^>]*>|([^<]+)/g)) {
    if (name) {
      if (close) { stack.pop(); continue; }
      const up = stack[stack.length - 1] || { family: base, weight: 400, italic: false };
      const cur = { ...up }, cls = (attr(rest, 'class') || '').split(/\s+/);
      for (const r of rules) if (r.classes.every(c => cls.includes(c))) { if (r.weight !== null) cur.weight = r.weight; if (r.italic !== null) cur.italic = r.italic; }
      const w = attr(rest, 'font-weight'), st = attr(rest, 'font-style'), fam = attr(rest, 'font-family');
      if (w) cur.weight = w === 'bold' ? 700 : +w;
      if (st) cur.italic = st === 'italic';
      if (fam && /monospace/.test(fam)) cur.family = 'JetBrains Mono';
      if (!tok.endsWith('/>')) stack.push(cur);
      continue;
    }
    if (txt === undefined || !stack.length) continue;
    const cur = stack[stack.length - 1], k = `${cur.family}|${cur.weight}|${cur.italic}`;
    if (!faces.has(k)) faces.set(k, { family: cur.family, weight: cur.weight, italic: cur.italic, chars: new Set() });
    for (const ch of decode(txt)) if (!/\s/.test(ch) || ch === ' ') faces.get(k).chars.add(ch);
  }
  return [...faces.values()].filter(f => f.chars.size).map(f => ({ family: f.family, weight: f.weight, italic: f.italic, text: [...f.chars].sort().join('') }));
}

// @font-face rules for one family: faces [{ weight, italic, url }] (url a data: URL, or any URL the viewer can reach)
const fontFaceCSS = (family, faces) => faces.map(f => `@font-face{font-family:'${family}';font-style:${f.italic ? 'italic' : 'normal'};font-weight:${f.weight};src:url(${f.url})}`).join('');

// The SVG with its fonts in it. load(family, faces) gives the @font-face rules for one family (fontFaceCSS), or ''
// when it has none: that family is then left to the viewer's fonts as before. Async, as a page fetches them.
async function embedFonts(svg, load) {
  const byFamily = new Map();
  for (const f of fontFaces(svg)) { if (!byFamily.has(f.family)) byFamily.set(f.family, []); byFamily.get(f.family).push(f); }
  let css = '';
  const got = new Set();
  for (const [family, faces] of byFamily) {
    const rules = await load(family, faces);
    if (rules) { css += rules; got.add(family); }
  }
  if (!css) return svg;
  let out = svg;
  // the hand font is in the drawing: it is not asked from Google Fonts too
  out = out.replace(/@import url\('https:\/\/fonts\.googleapis\.com\/css2\?family=([^:&']+)[^']*'\);/g, (all, fam) => got.has(fam.replace(/\+/g, ' ')) ? '' : all);
  // code is drawn in the font it was measured in when it is there
  if (got.has('JetBrains Mono')) out = out.replace(/font-family="ui-monospace/g, `font-family="'JetBrains Mono', ui-monospace`);
  return out.replace(/(<svg\b[^>]*>)/, `$1<style>${css}</style>`);
}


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

// The hand-drawn style (style hand, the owner, December 2026): every box, zone, rule and link redrawn as by a pen,
// as Excalidraw draws: each straight stretch bowed a little, a box's and a zone's outline drawn twice, a little apart,
// zones hatched. Drawn only: the layout is the same as the plain style's. The wobble is seeded from each shape's
// place, so the same diagram is drawn the same every time. Icons and logos stay crisp (the owner chose it, December
// 2026, after seeing them drawn by hand too).
function handRand(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// a path's straight stretches bowed (by up to 2% of their length, 2px at most), its curves and arcs as they are; with
// jitter, the corners of a closed outline move by up to 0.8px too (a link keeps its ends on its boxes). heads: how far
// a link's arrowheads reach back from its ends ({ a, z }, in px): that much of its first and last stretch stays
// straight, so a head never sits on a bow (as in the plain style, roundPath's heads)
function sketchD(d, rand, jitter = 0, heads = null) {
  const out = [];
  let cx = 0, cy = 0, sx = 0, sy = 0;
  const j = () => (rand() - 0.5) * 2 * jitter;
  const cmds = [...d.matchAll(/([MLHVQCAZ])([^MLHVQCAZ]*)/g)];
  const line = (x, y, keepA = 0, keepZ = 0) => {
    const len = Math.hypot(x - cx, y - cy);
    if (len < 6) { out.push(`L${r1(x)} ${r1(y)}`); cx = x; cy = y; return; }
    const bow = (rand() - 0.5) * 2 * Math.min(len * 0.02, 2), ux = (x - cx) / len, uy = (y - cy) / len;
    // the bowed part, between the straight ends a head needs; too short for a bow, the stretch stays straight
    const a = Math.min(keepA, len), z = Math.min(keepZ, len - a), bl = len - a - z;
    const x0 = cx + ux * a, y0 = cy + uy * a, x1 = x - ux * z, y1 = y - uy * z;
    if (a) out.push(`L${r1(x0)} ${r1(y0)}`);
    if (bl >= 6) {
      const b = bow * bl / len;
      out.push(`Q${r1((x0 + x1) / 2 - uy * b * 2)} ${r1((y0 + y1) / 2 + ux * b * 2)} ${r1(x1)} ${r1(y1)}`);
    } else if (bl > 0) out.push(`L${r1(x1)} ${r1(y1)}`);
    if (z) out.push(`L${r1(x)} ${r1(y)}`);
    cx = x; cy = y;
  };
  // the first stretch is the one after the M, the last the path's last command, when they are straight
  const lastK = cmds.length - 1;
  for (let k = 0; k < cmds.length; k++) {
    const [, c, args] = cmds[k];
    const n = (args.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number);
    const ka = heads && k === 1 ? heads.a || 0 : 0;
    if (c === 'M') { cx = sx = n[0] + j(); cy = sy = n[1] + j(); out.push(`M${r1(cx)} ${r1(cy)}`); }
    else if (c === 'L') for (let i = 0; i + 1 < n.length; i += 2) line(n[i] + j(), n[i + 1] + j(), i ? 0 : ka, heads && k === lastK && i + 2 >= n.length ? heads.z || 0 : 0);
    else if (c === 'H') line(n[0], cy, ka, heads && k === lastK ? heads.z || 0 : 0);
    else if (c === 'V') line(cx, n[0], ka, heads && k === lastK ? heads.z || 0 : 0);
    else if (c === 'Z') { line(sx, sy); out.push('Z'); }
    else if (c === 'C' && n.length % 6 === 0) {
      // a curve (a data model's link) keeps its ends; its control points move by up to 1.5px, so it wavers a little
      for (let i = 0; i < n.length; i += 6) {
        const w = () => (rand() - 0.5) * 3;
        out.push(`C${r1(n[i] + w())} ${r1(n[i + 1] + w())} ${r1(n[i + 2] + w())} ${r1(n[i + 3] + w())} ${r1(n[i + 4])} ${r1(n[i + 5])}`);
      }
      cx = n[n.length - 2]; cy = n[n.length - 1];
    }
    else { out.push(c + args.trim()); cx = n[n.length - 2]; cy = n[n.length - 1]; }
  }
  return out.join(' ');
}
const rectD = (x, y, w, h, r) => {
  r = Math.min(r, w / 2, h / 2);
  if (!r) return `M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} Z`;
  return `M${x + r} ${y} L${x + w - r} ${y} Q${x + w} ${y} ${x + w} ${y + r} L${x + w} ${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} L${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r} L${x} ${y + r} Q${x} ${y} ${x + r} ${y} Z`;
};
// hatching across a zone, 8px apart at -40 degrees, kept 3px inside its border
function hachure(x, y, w, h, cls, rand) {
  const out = [], k = Math.tan(40 * Math.PI / 180), gap = 8, x0 = x + 3, y0 = y + 3, x1 = x + w - 3, y1 = y + h - 3;
  if (x1 - x0 < 8 || y1 - y0 < 8) return '';
  // lines y = c - k x, for c from the top left to the bottom right corner
  for (let c = y0 + k * x0 + gap / 2; c < y1 + k * x1; c += gap / Math.cos(40 * Math.PI / 180)) {
    const pts = [];
    for (const xx of [x0, x1]) { const yy = c - k * xx; if (yy >= y0 && yy <= y1) pts.push([xx, yy]); }
    for (const yy of [y0, y1]) { const xx = (c - yy) / k; if (xx > x0 && xx < x1) pts.push([xx, yy]); }
    if (pts.length < 2) continue;
    const [a, b] = pts.sort((u, v) => u[0] - v[0]);
    out.push(`M${r1(a[0])} ${r1(a[1] + (rand() - 0.5))} L${r1(b[0])} ${r1(b[1] + (rand() - 0.5))}`);
  }
  return out.length ? el('path', { class: `hach ${cls}`, d: out.join(' ') }) : null;
}
const HAND_RECT = /^(?:box|zone|card|cardo|sheet|sheeto|tbcell|tframe)\b/, HAND_LINE = /^(?:arrow|tsep|sbar|card|nline|nrule)\b/;
const NUM = /^[-\d.]+$/;
/**
 * The shapes redrawn by hand: a box's, a zone's, a table's and the sheet's outlines (rects) as two sketched paths, a
 * zone hatched between them; links and the other lines drawn with a pen (a table's row rules and crow's feet, a
 * screen's bar, a note's leader, the rule over the numbered notes) bowed. Everything else as it is.
 * @param {any[]} list
 * @returns {any[]}
 */
function sketchShapes(list) {
  const out = [];
  for (const sh of list) {
    if (!sh || sh.raw !== undefined) { out.push(sh); continue; }
    if (sh.kids) { out.push({ ...sh, kids: sketchShapes(sh.kids) }); continue; }
    const at = sh.at, cls = at.class;
    if (sh.el === 'rect' && sh.text === undefined && Object.keys(at)[0] === 'class' && HAND_RECT.test(cls)) {
      const num = k => NUM.test(String(at[k])) ? +at[k] : 0;
      const x = num('x'), y = num('y'), w = num('width'), h = num('height'), r = num('rx');
      if (!w || !h) { out.push(sh); continue; }
      const rest = {};
      for (const k in at) if (!['class', 'x', 'y', 'width', 'height', 'rx', 'ry'].includes(k)) rest[k] = at[k];
      const rand = handRand(`${cls}|${x}|${y}|${w}|${h}`), d = rectD(x, y, w, h, r);
      // the outline twice (the second without fill), as a pen goes round a shape twice
      out.push(el('path', { class: cls, ...rest, d: sketchD(d, rand, 0.8) }));
      if (/\bzone\b/.test(cls)) out.push(hachure(x, y, w, h, (cls.match(/\bzone-\w+/) || [''])[0], rand));
      out.push(el('path', { class: `${cls} sk2`, ...rest, d: sketchD(d, rand, 0.8) }));
    } else if (sh.el === 'path' && Object.keys(at)[0] === 'class' && Object.keys(at)[1] === 'd' && HAND_LINE.test(cls)) {
      // (a link's markers say how far its heads reach back: as headBack, a main link's 11px, a refused link's cross 15px)
      const reach = m => !m ? 0 : /X\)$/.test(m) ? 15 : /Ms?\)$/.test(m) ? 11 : 8.6;
      const heads = /^arrow/.test(cls) ? { a: reach(at['marker-start']), z: reach(at['marker-end']) } : null;
      out.push({ ...sh, at: { ...at, d: sketchD(at.d, handRand(at.d), 0, heads) } });
    } else out.push(sh);
  }
  return out;
}

// hops: for each stretch of the original points, the x positions where it hops over another link (in the order
// it meets them); only horizontal stretches have any. sharp: points where a corner stays square (where links of a
// bus split, so the line through the junction stays straight)
// heads: how far the arrowhead at each end reaches back along the line ({ a, z }, in px): the corner next to it is
// rounded only on the straight the head leaves free, so a head never sits on a curve (the owner, December 2026:
// "this cannot happen, never"); on a straight shorter than the head, the corner is sharp
function roundPath(pts, r = 7, hops = null, sharp = null, wide = null, heads = null) {
  const p = [], seg = [];
  pts.forEach((q, k) => {
    const l = p[p.length - 1];
    if (!l || Math.abs(l.x - q.x) > 0.1 || Math.abs(l.y - q.y) > 0.1) { p.push({ x: q.x, y: q.y }); if (p.length > 1) seg.push(hops ? hops[k - 1] || [] : []); }
  });
  if (p.length < 2) return '';
  const H = 5;
  // the straight run of stretch i, up to (x, y), with its hops: a half circle above the line
  const run = (i, x, y) => {
    let t = '';
    const a = p[i], b = p[i + 1], dir = Math.sign(b.x - a.x);
    for (const hx of seg[i] || []) t += ` L${r1(hx - dir * H)} ${r1(a.y)} A${H} ${H} 0 0 ${dir > 0 ? 1 : 0} ${r1(hx + dir * H)} ${r1(a.y)}`;
    return t + ` L${r1(x)} ${r1(y)}`;
  };
  let d = `M${r1(p[0].x)} ${r1(p[0].y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const w = wide && wide.find(q => Math.abs(q.x - b.x) < 0.6 && Math.abs(q.y - b.y) < 0.6);
    let rr = sharp && sharp.some(q => Math.abs(q.x - b.x) < 0.6 && Math.abs(q.y - b.y) < 0.6) ? 0 : w ? Math.min(w.r, l1, l2) : Math.min(r, l1 / 2, l2 / 2);
    if (heads && heads.a && i === 1) rr = Math.max(0, Math.min(rr, l1 - heads.a));
    if (heads && heads.z && i === p.length - 2) rr = Math.max(0, Math.min(rr, l2 - heads.z));
    if (!rr) { d += run(i - 1, b.x, b.y); continue; }
    const p1 = { x: b.x - (b.x - a.x) / l1 * rr, y: b.y - (b.y - a.y) / l1 * rr };
    const p2 = { x: b.x + (c.x - b.x) / l2 * rr, y: b.y + (c.y - b.y) / l2 * rr };
    d += run(i - 1, p1.x, p1.y) + ` Q${r1(b.x)} ${r1(b.y)} ${r1(p2.x)} ${r1(p2.y)}`;
  }
  const z = p[p.length - 1];
  return d + run(p.length - 2, z.x, z.y);
}

// how far from a table's side a curve with an arrowhead turns level (the head, 7.56px, on the 8.5px between)
const BEZ_LEVEL = 10;

function shorten(pts, atStart, atEnd, by = 1.5) {
  const p = pts.map(q => ({ ...q }));
  const cut = (i, j) => {
    const a = p[i], b = p[j], l = Math.hypot(a.x - b.x, a.y - b.y);
    if (l > by * 2) { a.x += (b.x - a.x) / l * by; a.y += (b.y - a.y) / l * by; }
  };
  if (atEnd && p.length > 1) cut(p.length - 1, p.length - 2);
  if (atStart && p.length > 1) cut(0, 1);
  return p;
}

// A table, row by row as SchemaSpy draws one: its name over a rule, each column with a key mark (a filled key on a
// primary key, an open one on a foreign key), its name (bold on a primary key) and its type in grey on the right, and
// a footer with the tables it references (< n) and those that reference it (n >)
function keyMark(x, y, filled) {
  return el('g', { class: filled ? 'keyf' : 'keyo' }, [el('circle', { cx: r1(x + 3.5), cy: r1(y), r: 3 }), el('path', { d: `M${r1(x + 6.5)} ${r1(y)}H${r1(x + 12)}M${r1(x + 10)} ${r1(y)}v3M${r1(x + 12)} ${r1(y)}v2.5` })]);
}
// an icon drawn at (x, y), scaled from Lucide's 24px; a logo's path likewise
const iconAt = (cls, x, y, scale, inner) => el('g', { class: cls, transform: `translate(${r1(x)} ${r1(y)}) scale(${scale})` }, [inner]);
function tableShapes(n) {
  const out = [];
  const cls = ['box'];
  for (const t of n.tags) cls.push(t);
  const c = cls.join(' ');
  const x = n.x, y = n.y, w = n.w, h = n.h;
  out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: 8 }));
  if (n.cols.length) out.push(el('path', { class: 'tsep', d: `M${r1(x)} ${r1(y + n.headH)}H${r1(x + w)}` }));
  let tx = x + 12;
  if (n.iconMarkup) { out.push(iconAt('ico', x + 12, y + (n.headH - ICON_SIZE) / 2, r1(ICON_SIZE / 24 * 1000) / 1000, raw(n.iconMarkup))); tx = x + 12 + ICON_SIZE + 8; }
  out.push(el('text', { class: 'name fg', x: r1(tx), y: r1(y + 19.5) }, esc(n.name)));
  n.cols.forEach((col, i) => {
    const ry = y + n.rowTop + i * n.rowH, my = ry + n.rowH / 2;
    if (col.marks.includes('pk')) out.push(keyMark(x + 10, my, true));
    else if (col.marks.includes('fk')) out.push(keyMark(x + 10, my, false));
    else if (col.marks.includes('unique')) out.push(el('text', { class: 'mk muted', x: r1(x + 10), y: r1(my + 3.5) }, 'UQ'));
    out.push(el('text', { class: `cn fg${col.marks.includes('pk') ? ' pk' : ''}`, x: r1(x + 10 + n.markW), y: r1(my + 4.5) }, esc(col.name)));
    if (col.type) out.push(el('text', { class: 'ct muted', x: r1(x + w - 12), y: r1(my + 4), 'text-anchor': 'end' }, esc(col.type + (col.marks.includes('null') ? '?' : ''))));
  });
  if (n.footH) {
    const fy = y + h - n.footH;
    out.push(el('path', { class: 'tsep', d: `M${r1(x)} ${r1(fy)}H${r1(x + w)}` }));
    if (n.parentsN) out.push(el('text', { class: 'ct muted', x: r1(x + 10), y: r1(fy + 15) }, `&lt; ${n.parentsN}`));
    if (n.childrenN) out.push(el('text', { class: 'ct muted', x: r1(x + w - 10), y: r1(fy + 15), 'text-anchor': 'end' }, `${n.childrenN} &gt;`));
  }
  out.push(el('rect', { class: `tframe ${n.tags.join(' ')}`, x: r1(x), y: r1(y), width: w, height: h, rx: 8 }));
  return out;
}

// a box as shapes: its outline (a screen's bar, a final state's second border), its icon or logo, its marks, its text
function nodeShapes(n) {
  if (n.kind === 'table') return tableShapes(n);
  const out = [];
  const cls = ['box'];
  if (n.kind === 'store') cls.push('store');
  if (n.kind === 'engine') cls.push('engine');
  for (const t of n.tags) cls.push(t);
  const c = cls.join(' ');
  if (n.kind === 'start') {
    out.push(el('circle', { class: 'dot', cx: r1(n.x + 9), cy: r1(n.y + 9), r: 8 }));
    return out;
  }
  if (n.kind === 'junction') {
    // drawn as a bus line with its dots (see render), not as a solid bar
    if (n.barLine) {
      for (const [a, b] of n.barPieces || [n.barLine]) out.push(el('path', { class: 'arrow', d: `M${r1(a.x)} ${r1(a.y)} L${r1(b.x)} ${r1(b.y)}` }));
      for (const [a, b, z] of n.barCurves || []) out.push(el('path', { class: 'arrow', d: `M${r1(a.x)} ${r1(a.y)} Q${r1(b.x)} ${r1(b.y)} ${r1(z.x)} ${r1(z.y)}` }));
      for (const d of n.barDots) out.push(el('circle', { class: 'dot', cx: r1(d.x), cy: r1(d.y), r: 2.6 }));
    }
    return out;
  }
  let x = n.x, y = n.y, w = n.w, h = n.h;
  if (n.kind === 'final') {
    out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: 10 }));
    x += 4; y += 4; w -= 8; h -= 8;
    out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: 7 }));
  } else {
    const rx = { store: 8, state: 12, pill: h / 2, ask: h / 2 }[n.kind] ?? 6;
    out.push(el('rect', { class: c, x: r1(x), y: r1(y), width: w, height: h, rx: r1(rx) }));
    // a screen: a window's bar across its top, three dots at its right end; the text below it
    if (n.kind === 'screen') {
      out.push(el('path', { class: 'sbar', d: `M${r1(x)} ${r1(y + SCREEN_BAR)}H${r1(x + w)}` }));
      for (const d of [8, 14, 20]) out.push(el('circle', { class: 'sdot', cx: r1(x + w - d), cy: r1(y + SCREEN_BAR / 2), r: 1.6 }));
      y += SCREEN_BAR; h -= SCREEN_BAR;
    }
  }
  let cx = r1(x + w / 2);
  let top = y + (h - n.textH) / 2;
  if (n.iconMarkup || n.logoMain) {
    let ix, iy;
    if (n.iconTop) { iy = y + (h - n.textH - ICON_SIZE - 4) / 2; ix = x + w / 2 - ICON_SIZE / 2; top = iy + ICON_SIZE + 4; }
    else { ix = x + n.padX; iy = y + (h - ICON_SIZE) / 2; cx = r1(x + n.padX + ICON_SIZE + 8 + (w - 2 * n.padX - ICON_SIZE - 8) / 2); }
    // a filled logo reads heavier than a line icon: drawn a little smaller, in the same slot
    if (n.iconMarkup) out.push(iconAt('ico', ix, iy, r1(ICON_SIZE / 24 * 1000) / 1000, raw(n.iconMarkup)));
    else out.push(iconAt('logo', ix + 1.5, iy + 1.5, r1((ICON_SIZE - 3) / 24 * 1000) / 1000, el('path', { d: n.logoD })));
  }
  // marks: their icons stand after the name, at the right of the box; the text centres in what is left
  if (n.markW) {
    cx = r1(cx - n.markW / 2);
    const nameW = n._nameW || 0;
    let mx = Math.min(x + w - n.padX - n.markW + 3, cx + nameW / 2 + 6);
    const my = top + (n.nameLines.length ? 2 : (n.textH - MARK_SIZE) / 2);
    for (const mk of n.marks) {
      out.push(iconAt(`mki ink-${mk.ink || 'none'}`, mx, my, r1(MARK_SIZE / 24 * 1000) / 1000, raw(mk.iconMarkup || '')));
      mx += MARK_SIZE + 5;
    }
  }
  for (const l of n.nameLines) { out.push(el('text', { class: 'name fg', x: cx, y: r1(top + 12.5), 'text-anchor': 'middle' }, esc(l))); top += 16; }
  n.noteLines.forEach((l, i) => {
    // the small logo and the technology's name are centred together, the logo on the text's middle
    if (i === 0 && n.logoSmall) {
      const tw = n._noteW || 0, gx = cx - (tw + LOGO_SMALL + 4) / 2;
      out.push(iconAt('logo-soft', gx, top + 10.5 - 4 - LOGO_SMALL / 2, r1(LOGO_SMALL / 24 * 1000) / 1000, el('path', { d: n.logoD })));
      out.push(el('text', { class: 'note muted', x: r1(gx + LOGO_SMALL + 4), y: r1(top + 10.5) }, esc(l)));
    } else out.push(el('text', { class: 'note muted', x: cx, y: r1(top + 10.5), 'text-anchor': 'middle' }, esc(l)));
    top += 14;
  });
  return out;
}

// The end of a link on a node: P is where it meets the node, Q the next point along the link. 1 is two bars,
// n a crow's foot, 01 a bar and a circle, 0n a crow's foot and a circle.
function cardinalityShapes(P, Q, kind) {
  const len = Math.hypot(Q.x - P.x, Q.y - P.y) || 1;
  const u = { x: (Q.x - P.x) / len, y: (Q.y - P.y) / len }, v = { x: -u.y, y: u.x };
  const at = (d, w = 0) => `${r1(P.x + u.x * d + v.x * w)} ${r1(P.y + u.y * d + v.y * w)}`;
  const bar = d => `M${at(d, 5)}L${at(d, -5)}`;
  const foot = `M${at(11, 0)}L${at(0, 6)}M${at(11, 0)}L${at(0, 0)}M${at(11, 0)}L${at(0, -6)}`;
  const circle = d => el('circle', { class: 'cardo', cx: r1(P.x + u.x * d), cy: r1(P.y + u.y * d), r: 3.6 });
  const card = d => el('path', { class: 'card', d });
  if (kind === '1') return [card(`${bar(7)}${bar(11)}`)];
  if (kind === 'n') return [card(foot)];
  if (kind === '01') return [card(bar(7)), circle(14)];
  return [card(foot), circle(17)];
}

// the stretches of a link no earlier link of its bus has drawn, as polylines in the link's own direction
function uncoveredPieces(pts, covered) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const out = [];
  let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], h = eq(a.y, b.y), v = eq(a.x, b.x);
    if (!h && !v) { cur = null; out.push([a, b]); continue; }
    const A = h ? 'x' : 'y', c = h ? a.y : a.x, lo = Math.min(a[A], b[A]), hi = Math.max(a[A], b[A]);
    // the parts of [lo, hi] that covered stretches on this line leave free
    let free = [[lo, hi]];
    for (const [u, w] of covered) {
      if (h ? !(eq(u.y, w.y) && eq(u.y, c)) : !(eq(u.x, w.x) && eq(u.x, c))) continue;
      const ul = Math.min(u[A], w[A]), uh = Math.max(u[A], w[A]);
      free = free.flatMap(([l, r]) => uh <= l + 0.5 || ul >= r - 0.5 ? [[l, r]] : [[l, Math.max(l, ul)], [Math.min(r, uh), r]].filter(([x, y]) => y - x > 0.5));
    }
    const fwd = b[A] >= a[A];
    free.sort((p, q) => fwd ? p[0] - q[0] : q[0] - p[0]);
    for (const [l, r] of free) {
      const s0 = fwd ? l : r, s1 = fwd ? r : l;
      const P = { [A]: s0, [h ? 'y' : 'x']: c }, Q = { [A]: s1, [h ? 'y' : 'x']: c };
      if (cur && eq(cur[cur.length - 1].x, P.x) && eq(cur[cur.length - 1].y, P.y)) cur.push(Q);
      else { cur = [P, Q]; out.push(cur); }
    }
    if (!free.length || (fwd ? free[free.length - 1][1] < hi - 0.5 : free[free.length - 1][0] > lo + 0.5)) cur = null;
  }
  return out;
}

function headId(e, pfx) {
  const c = e.tags.includes('bad') ? 'bad' : e.tags.includes('ok') ? 'ok' : e.tags.includes('muted') ? 'mu' : 'a';
  return pfx + c + (e.tags.includes('main') ? 'M' : '');
}
// the marker at a link's target end: its arrowhead, or the cross of a refused link
const endId = (e, pfx) => e.tags.includes('refused') ? headId(e, pfx).replace(/M?$/, 'X') : headId(e, pfx);
// how far a link's marker reaches back from where its line ends, with 1px to spare: an arrowhead is 9/10 of its
// marker, 7 stroke widths (1.2px) or 11px on a main link; a refused link's cross reaches 14px back
const headBack = (e, atStart) => atStart ? (e.start ? (e.tags.includes('main') ? 11 : 8.6) : 0)
  : e.tags.includes('refused') ? 15 : e.end ? (e.tags.includes('main') ? 11 : 8.6) : 0;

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

// (zones written the same size grow together: their partners take the same band)
// A zone whose title has no free place (a narrow zone with a link through its middle) grows, when the room it
// grows into is empty (no node, no other zone, no label, no link running along it): by a title band below its
// contents, else above them, else wide enough to hold the title beside the links that cross its top, to the right
// or to the left. The zones round it grow with it where they would no longer hold it.
/** @param {import('../types').Drawing} rm */
function roomForTitles(rm) {
  const B = 18;
  const contains = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  const labBox = r => labelBox(r);
  for (const fr of rm.frames) {
    if (!fr.f.title || fr.lane || titleSpot(rm, fr, null, undefined, false)) continue;
    const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
    // first, a link that drops through the title's strip onto a node in this zone slides along that node's side, far
    // enough that the title fits beside it (its stretch before keeps its height: only where it turns down moves)
    if (slideOffTitle(rm, fr, tw) && titleSpot(rm, fr, null, undefined, false)) continue;
    // the links crossing the strip under the top edge, where the title would go
    const xs = rm.edges.filter(r => r.pts && !r.e.lifeline).flatMap(r => r.pts.flatMap((q, i) => {
      if (!i) return [];
      const a = r.pts[i - 1];
      return Math.abs(a.x - q.x) < 0.5 && Math.min(a.y, q.y) < fr.y + 23 && fr.y + 9 < Math.max(a.y, q.y) && a.x > fr.x && a.x < fr.x + fr.w ? [a.x] : [];
    }));
    const wR = xs.length ? Math.max(...xs) + 6 + tw + 12 - (fr.x + fr.w) : 0;
    const wL = xs.length ? fr.x - (Math.min(...xs) - 6 - tw - 12) : 0;
    const tries = [
      { band: { x: fr.x, y: fr.y + fr.h, w: fr.w, h: B }, horiz: true },
      { band: { x: fr.x, y: fr.y - B, w: fr.w, h: B }, horiz: true },
      ...(wR > 0 && wR < tw + 24 ? [{ band: { x: fr.x + fr.w, y: fr.y, w: wR, h: fr.h }, horiz: false }] : []),
      ...(wL > 0 && wL < tw + 24 && fr.x - wL >= 8 ? [{ band: { x: fr.x - wL, y: fr.y, w: wL, h: fr.h }, horiz: false }] : []),
    ];
    for (const { band, horiz } of tries) {
      if (band.y < 0) continue;
      const anc = rm.frames.filter(g => contains(g, fr));
      const free = !rm.nodes.some(n => n.x !== undefined && ov(band, n, 4)) &&
        !rm.frames.some(g => g !== fr && !anc.includes(g) && !contains(fr, g) && ov(band, g, 4)) &&
        !rm.edges.some(r => r.lab && r.e.lab && ov(band, labBox(r), 2)) &&
        !rm.edges.some(r => r.pts && r.pts.some((q, i) => {
          if (!i) return false;
          const a = r.pts[i - 1];
          if (horiz ? Math.abs(q.y - a.y) >= 0.5 : Math.abs(q.x - a.x) >= 0.5) return false;   // a link crossing the band is fine
          return ov(band, { x: Math.min(q.x, a.x), y: Math.min(q.y, a.y), w: Math.abs(q.x - a.x), h: Math.abs(q.y - a.y) }, 2);
        }));
      if (!free) continue;
      const R = { x: Math.min(fr.x, band.x), y: Math.min(fr.y, band.y), x2: Math.max(fr.x + fr.w, band.x + band.w), y2: Math.max(fr.y + fr.h, band.y + band.h) };
      // zones written the same size as this one grow by as much, or this one does not grow
      const grow = { w: R.x2 - R.x - fr.w, h: R.y2 - R.y - fr.h };
      const partners = [];
      for (const ss of (rm.model && rm.model.sameSize) || []) {
        if (ss.kind !== 'frame' || !ss.ids.includes(fr.f.id) || grow[ss.axis] < 0.5) continue;
        for (const id of ss.ids) { const g = rm.frames.find(o => o.f.id === id); if (g && g !== fr && !partners.some(q => q.g === g)) partners.push({ g, axis: ss.axis }); }
      }
      const plans = partners.map(({ g, axis }) => {
        const A = axis === 'w' ? 'x' : 'y', d = grow[axis];
        const ancG = rm.frames.filter(o => contains(o, g));
        for (const pos of [g[A] - d / 2, g[A], g[A] - d]) {
          const c = { ...g, [A]: pos, [axis]: g[axis] + d };
          if (c.x < 8 || c.y < 0) continue;
          if (ancG.some(o => !(c.x >= o.x + 10 && c.y >= o.y + 10 && c.x + c.w <= o.x + o.w - 10 && c.y + c.h <= o.y + o.h - 10))) continue;
          if (rm.frames.some(o => o !== g && o !== fr && !ancG.includes(o) && !contains(g, o) && ov(c, o, 10))) continue;
          if (ov(c, R.x !== undefined ? { x: R.x, y: R.y, w: R.x2 - R.x, h: R.y2 - R.y } : fr, 10)) continue;
          if (rm.nodes.some(n => n.x !== undefined && !contains(g, { x: n.x, y: n.y, w: n.w, h: n.h }) && ov(c, n, 4))) continue;
          return { g, A, axis, pos, size: g[axis] + d };
        }
        return null;
      });
      if (plans.some(q => !q)) continue;
      const all = [fr, ...anc, ...partners.map(q => q.g)], was = all.map(g => [g.x, g.y, g.w, g.h]);
      fr.x = R.x; fr.y = R.y; fr.w = R.x2 - R.x; fr.h = R.y2 - R.y;
      for (const q of plans) { q.g[q.A] = q.pos; q.g[q.axis] = q.size; }
      for (const g of anc) {
        const x = Math.min(g.x, fr.x - 10), y = Math.min(g.y, fr.y - 10);
        const x2 = Math.max(g.x + g.w, fr.x + fr.w + 10), y2 = Math.max(g.y + g.h, fr.y + fr.h + 10);
        g.x = x; g.y = y; g.w = x2 - x; g.h = y2 - y;
      }
      if (titleSpot(rm, fr, null, undefined, false)) break;
      all.forEach((g, i) => { [g.x, g.y, g.w, g.h] = was[i]; });
    }
  }
  for (const f of rm.frames) { rm.width = Math.max(rm.width, f.x + f.w + 16); rm.height = Math.max(rm.height, f.y + f.h + 16); }
}

// Zones side by side in a row (same parent, same top) put their titles on the same edge: when some sit at the
// bottom (a link crosses their top) the others go to the bottom too, growing by a title band below their contents
// where that room is free, so the row's titles and bottoms line up; else all stay at the top when they can.
/** @param {import('../types').Drawing} rm */
function alignTitleEdges(rm) {
  const B = 18;
  const groups = new Map();
  for (const fr of rm.frames) {
    if (!fr.f.title || fr.lane) continue;
    const k = [fr.f.parent && fr.f.parent.id, Math.round(fr.y / 2)].join('|');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(fr);
  }
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  const contains = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const bottom = fr => { const sp = titleSpot(rm, fr); return sp && sp.y > fr.y + fr.h / 2; };
    const nb = list.filter(bottom).length;
    if (!nb || nb === list.length) continue;
    if (list.every(fr => titleSpot(rm, fr, 'top'))) { list.forEach(fr => { fr.titleEdge = 'top'; }); continue; }
    // the others grow by a band below their contents, when it is free
    const was = list.map(fr => fr.h);
    let ok = true;
    for (const fr of list) {
      if (titleSpot(rm, fr, 'bottom')) continue;
      const band = { x: fr.x, y: fr.y + fr.h, w: fr.w, h: B };
      const free = !rm.nodes.some(n => n.x !== undefined && ov(band, n, 4)) &&
        !rm.frames.some(g => g !== fr && !contains(g, fr) && !contains(fr, g) && ov(band, g, 4)) &&
        !rm.edges.some(r => r.pts && r.pts.some((q, i) => i && Math.abs(q.y - r.pts[i - 1].y) < 0.5 && ov(band, { x: Math.min(q.x, r.pts[i - 1].x), y: q.y, w: Math.abs(q.x - r.pts[i - 1].x), h: 0 }, 2)));
      if (!free) { ok = false; break; }
      fr.h += B;
      if (!titleSpot(rm, fr, 'bottom')) { ok = false; break; }
    }
    if (!ok) { list.forEach((fr, i) => { fr.h = was[i]; }); continue; }
    // the row's bottoms line up
    const bot = Math.max(...list.map(fr => fr.y + fr.h));
    for (const fr of list) {
      const band = { x: fr.x, y: fr.y + fr.h, w: fr.w, h: bot - fr.y - fr.h };
      if (band.h > 0.5 && !rm.nodes.some(n => n.x !== undefined && ov(band, n, 2))) fr.h = bot - fr.y;
      fr.titleEdge = 'bottom';
    }
  }
  for (const f of rm.frames) rm.height = Math.max(rm.height, f.y + f.h + 16);
}

// Where a zone's title goes: the first corner where it clears every node, link and label, then the first free
// place along the top edge, then the bottom edge, nearest the right. null when there is none.
/** @param {import('./types').Drawing} rm */
function slideOffTitle(rm, fr, tw) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const top = fr.y + 9, bot = fr.y + 23;          // the strip under the top edge where the title goes
  let moved = false;
  for (const r of rm.edges) {
    if (!r.pts || r.pts.length < 3 || r.merged || r.e.lifeline) continue;
    for (const atEnd of [true, false]) {
      const q = r.pts, n = q.length;
      const [i0, i1, i2] = atEnd ? [n - 3, n - 2, n - 1] : [2, 1, 0];      // i2 on the node, i1 where it turns down
      const P = q[i0], A = q[i1], E = q[i2];
      if (!eq(A.x, E.x) || !eq(P.y, A.y) || Math.min(A.y, E.y) > top || Math.max(A.y, E.y) < bot || A.x <= fr.x || A.x >= fr.x + fr.w) continue;
      const node = rm.nodes.find(m => m.x !== undefined && m.id === (atEnd ? r.e.b : r.e.a));
      if (!node || node.cols || node.span || !(node.x >= fr.x && node.x + node.w <= fr.x + fr.w) || !(E.y <= node.y + 1 || E.y >= node.y + node.h - 1)) continue;
      // places along the node's side, nearest first, where the title fits right or left of the link
      const fits = x => x <= fr.x + fr.w - 12 - tw - 8 || x >= fr.x + 12 + tw + 8;
      const xs = [];
      for (let x = node.x + 10; x <= node.x + node.w - 10; x += 4) if (fits(x)) xs.push(x);
      xs.sort((u, v) => Math.abs(u - A.x) - Math.abs(v - A.x));
      const others = rm.edges.filter(o => o !== r && o.pts);
      const ok = x => {
        const lo = Math.min(A.y, E.y), hi = Math.max(A.y, E.y), l2 = Math.min(P.x, x), h2 = Math.max(P.x, x);
        if (rm.nodes.some(m => m.x !== undefined && m !== node && m.x - 6 < x && x < m.x + m.w + 6 && m.y < hi && lo < m.y + m.h)) return false;
        if (rm.nodes.some(m => m.x !== undefined && m !== node && m.x < h2 && l2 < m.x + m.w && m.y - 6 < A.y && A.y < m.y + m.h + 6)) return false;
        // not along a zone's border (closer than 8px reads as part of it)
        if (rm.frames.some(f => [f.x, f.x + f.w].some(v => Math.abs(v - x) < 9) && f.y < hi && lo < f.y + f.h)) return false;
        // no other link's upright stretch within 10px, nor its end on the node's side within 10px
        return !others.some(o => o.pts.some((p, k) => k && eq(o.pts[k - 1].x, p.x) && Math.abs(p.x - x) < 10 && Math.min(p.y, o.pts[k - 1].y) < hi && lo < Math.max(p.y, o.pts[k - 1].y)));
      };
      // the link's label, when it stands beside the moving stretch, moves with it: to a place no other link crosses
      // and no box covers
      const labMoves = r.lab && r.e.lab && Math.abs(r.lab.y + r.e.lab.h / 2 - (A.y + E.y) / 2) < Math.abs(A.y - E.y) / 2 + 2 && r.lab.anchor !== 'middle';
      const labClear = x => {
        if (!labMoves) return true;
        const lx = r.lab.x + x - (r.lab.anchor === 'start' ? r.lab.x - 6 : r.lab.x + 6), w = r.e.lab.w, h = r.e.lab.h;
        const b = { x: r.lab.anchor === 'end' ? lx - w : lx, y: r.lab.y, w, h };
        const hitB = (a, q) => Math.min(a.x, q.x) < b.x + b.w && b.x < Math.max(a.x, q.x) && Math.min(a.y, q.y) < b.y + b.h && b.y < Math.max(a.y, q.y);
        return !others.some(o => o.pts.some((q, k) => k && hitB(o.pts[k - 1], q))) && !rm.nodes.some(m => m.x !== undefined && b.x < m.x + m.w && m.x < b.x + b.w && b.y < m.y + m.h && m.y < b.y + b.h);
      };
      // (nor so that the link turns right against a box, at either end, nor runs across another link's label)
      const noTurn = x => { const c = q.map(p => ({ ...p })); c[i1].x = x; c[i2].x = x; return !turnsAtBox(rm, r, c) || turnsAtBox(rm, r, q); };
      const boxesOf = others.filter(o => o.lab && o.e.lab).map(o => labelBox(o));
      const noLabel = x => {
        const segs = [[P, { x, y: A.y }], [{ x, y: A.y }, { x, y: E.y }]];
        return !boxesOf.some(b => segs.some(([u, w]) => Math.min(u.x, w.x) < b.x + b.w && b.x < Math.max(u.x, w.x) && Math.min(u.y, w.y) < b.y + b.h && b.y < Math.max(u.y, w.y)));
      };
      const x = xs.find(x => ok(x) && labClear(x) && noTurn(x) && noLabel(x));
      if (x === undefined) continue;
      if (labMoves) r.lab.x += x - (r.lab.anchor === 'start' ? r.lab.x - 6 : r.lab.x + 6);
      A.x = x; E.x = x;
      moved = true;
    }
  }
  return moved;
}

// a zone's four title corners, in the order they are tried: top right, top left, bottom right, bottom left
const TITLE_CORNERS = ['tr', 'tl', 'br', 'bl'];
const cornerSpots = fr => [
  { x: fr.x + fr.w - 12, y: fr.y + 20, a: 'end' }, { x: fr.x + 12, y: fr.y + 20, a: 'start' },
  { x: fr.x + fr.w - 12, y: fr.y + fr.h - 10, a: 'end' }, { x: fr.x + 12, y: fr.y + fr.h - 10, a: 'start' },
];
// a title at sp covers no node, label or link, and keeps room round it (the owner: a title squeezed against a box or a
// line reads badly): 8px from boxes and links, 6px from labels, 14px from a box standing on a zone border (a bridge,
// which takes the band round that border)
/** @param {import('./types').Drawing} rm */
function titleClear(rm, fr, sp, tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5, tight = false) {
  const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 11, H = 14;
  // tight: only clear, with no room round it (when no place has room, a tight one beats one across a link)
  if (tight) return titleClearTight(rm, sp, tw);
  const near = (x, y, w, h, m) => x < x0 + tw + m && x0 - m < x + w && y < y0 + H + m && y0 - m < y + h;
  const onLabel = rm.edges.some(r => r.lab && r.e.lab && (() => {
    const b = labelBox(r);
    return near(b.x, b.y, b.w, b.h, 6);
  })());
  return !onLabel && !rm.nodes.some(n => n.x !== undefined && near(n.x, n.y, n.w, n.h, (n.tags || []).includes('bridge') ? 14 : 8)) &&
    !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return near(Math.min(a.x, q.x), Math.min(a.y, q.y), Math.abs(a.x - q.x), Math.abs(a.y - q.y), 8);
    }));
}

// Zone titles placed alike at each level of nesting (the owner): the zones at one depth (the top-level ones, the ones
// one level in, ...) all take the same orientation and the same place, each depth on its own. Level, in the first
// corner with room in every zone of that depth; else turned, up the first side (left, then right) where every one
// has room, a zone too short for its turned title growing taller where that room is free; else the way that suits
// the most zones, the others taking their best place in that orientation, and a zone with no place at all in it
// the other orientation when that gives it one
/** @param {import('../types').Drawing} rm */
function sameTitleCorners(rm) {
  const zonesBefore = zoneRects(rm);
  const list = rm.frames.filter(f => f.f.title && !f.lane);
  for (const f of list) { delete f.titleCorner; delete f.titleSide; delete f.titleTurn; delete f.titleLevel; delete f.titleEdge; }
  const inside = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const depth = f => rm.frames.filter(g => inside(g, f)).length;
  const levels = new Map();
  for (const f of list) { const d = depth(f); if (!levels.has(d)) levels.set(d, []); levels.get(d).push(f); }
  const fits = (f, k) => titleClear(rm, f, cornerSpots(f)[k]);
  for (const zs of levels.values()) {
    const k = [0, 1, 2, 3].find(k => zs.every(f => fits(f, k)));
    if (k !== undefined) { for (const f of zs) { f.titleCorner = TITLE_CORNERS[k]; f.titleLevel = true; } continue; }
    const side = ['left', 'right'].find(sd => zs.every(f => turnedSpot(rm, f, [sd]) || canGrowForTurn(rm, f, sd)));
    if (side) {
      for (const f of zs) { if (!turnedSpot(rm, f, [side])) growForTurn(rm, f, side); f.titleTurn = side; }
      continue;
    }
    // no one place fits every zone: the same orientation still, each zone in its own place where the shared one
    // has no room (the corner most of them have room in, else the side). Level when every zone has a corner with
    // room; else turned when every zone can turn up one side or the other; else the way more zones have room in
    const counts = [0, 1, 2, 3].map(k => zs.filter(f => fits(f, k)).length);
    const best = counts.indexOf(Math.max(...counts));
    const level = zs.filter(f => [0, 1, 2, 3].some(k => fits(f, k))).length;
    const sideOf = f => ['left', 'right'].find(sd => turnedSpot(rm, f, [sd])) || ['left', 'right'].find(sd => canGrowForTurn(rm, f, sd));
    const turned = zs.filter(sideOf).length;
    if (level < zs.length && turned > level) {
      const nL = zs.filter(f => turnedSpot(rm, f, ['left']) || canGrowForTurn(rm, f, 'left')).length;
      const main = nL * 2 >= zs.length ? 'left' : 'right', other = main === 'left' ? 'right' : 'left';
      for (const f of zs) {
        const sd = turnedSpot(rm, f, [main]) ? main : turnedSpot(rm, f, [other]) ? other : canGrowForTurn(rm, f, main) ? main : canGrowForTurn(rm, f, other) ? other : null;
        // a zone with no room for its title turned stays level when a corner has room (a title with no place
        // reads worse than one standing apart)
        if (!sd) { const c = [0, 1, 2, 3].find(k => fits(f, k)); if (c !== undefined) { f.titleCorner = TITLE_CORNERS[c]; f.titleLevel = true; continue; } }
        if (sd && !turnedSpot(rm, f, [sd])) growForTurn(rm, f, sd);
        f.titleTurn = sd || main;
      }
    } else for (const f of zs) {
      // likewise, a zone with no corner with room turns when it can
      const sd = ![0, 1, 2, 3].some(k => fits(f, k)) && sideOf(f);
      if (sd) { if (!turnedSpot(rm, f, [sd])) growForTurn(rm, f, sd); f.titleTurn = sd; continue; }
      f.titleCorner = TITLE_CORNERS[best]; f.titleLevel = true;
    }
  }
  // (a link that ends on a zone itself goes to its new border)
  followZones(rm, zonesBefore);
}

// a zone too short for its title turned up its side grows taller: by a band below it (else above) where no box, other
// zone or level stretch of a link is, the zones round it growing with it; true when its title then turns there
/** @param {import('./types').Drawing} rm */
function canGrowForTurn(rm, fr, side) { return growForTurn(rm, fr, side, true); }
/** @param {import('./types').Drawing} rm */
function growForTurn(rm, fr, side, dry = false) {
  const tw = fr.f.titleW || fr.f.title.length * 6.5;
  const need = Math.ceil(tw + 22 - fr.h);
  if (need <= 0 || need > 60) return false;
  const inside = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  const anc = rm.frames.filter(g => inside(g, fr));
  for (const below of [true, false]) {
    const band = { x: fr.x, y: below ? fr.y + fr.h : fr.y - need, w: fr.w, h: need };
    if (band.y < 0) continue;
    const free = !rm.nodes.some(n => n.x !== undefined && ov(band, n, 4)) &&
      !rm.frames.some(g => g !== fr && !anc.includes(g) && !inside(fr, g) && ov(band, g, 4)) &&
      !rm.edges.some(r => r.pts && r.pts.some((q, i) => i && Math.abs(q.y - r.pts[i - 1].y) < 0.5 &&
        ov(band, { x: Math.min(q.x, r.pts[i - 1].x), y: q.y, w: Math.abs(q.x - r.pts[i - 1].x), h: 0 }, 2)));
    if (!free) continue;
    // the zones round it keep 10px round it, growing where they must, into free room only
    const was = [fr, ...anc].map(g => [g.x, g.y, g.w, g.h]);
    if (!below) fr.y -= need;
    fr.h += need;
    let ok = true;
    for (const g of anc) {
      const y = Math.min(g.y, fr.y - 10), y2 = Math.max(g.y + g.h, fr.y + fr.h + 10);
      if (y < g.y - 0.5 || y2 > g.y + g.h + 0.5) {
        const grown = { x: g.x, y, w: g.w, h: y2 - y };
        if (rm.frames.some(o => o !== g && !anc.includes(o) && !inside(g, o) && o !== fr && ov(grown, o, 4))) { ok = false; break; }
        g.y = y; g.h = y2 - y;
      }
    }
    const turns = ok && !!turnedSpot(rm, fr, [side]);
    if (dry || !turns) [fr, ...anc].forEach((g, i) => { [g.x, g.y, g.w, g.h] = was[i]; });
    if (turns) {
      if (!dry) for (const g of [fr, ...anc]) rm.height = Math.max(rm.height, g.y + g.h + 16);
      return true;
    }
  }
  return false;
}

/** @param {import('./types').Drawing} rm */
function titleClearTight(rm, sp, tw) {
  const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 11;
  const onLabel = rm.edges.some(r => r.lab && r.e.lab && (() => {
    const b = labelBox(r);
    return b.x < x0 + tw + 4 && x0 - 4 < b.x + b.w && b.y < y0 + 14 && y0 < b.y + b.h;
  })());
  return !onLabel && !rm.nodes.some(n => n.x < x0 + tw + 4 && x0 - 4 < n.x + n.w && n.y < y0 + 14 && y0 < n.y + n.h) &&
    !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return Math.min(a.x, q.x) < x0 + tw + 4 && x0 - 4 < Math.max(a.x, q.x) && Math.min(a.y, q.y) < y0 + 14 && y0 < Math.max(a.y, q.y);
    }));
}

/** @param {import('./types').Drawing} rm */
function titleSpot(rm, fr, edge, tightOnly, turn) {
  // A zone's title stands in a corner or turned up a side, never in between: a title along an edge with a link
  // between it and the border reads as that link's label (the owner). The first corner with room round it (edge
  // 'top' or 'bottom' keeps to that edge), the corner the zones touching this one share first (titleCorner), a side
  // they share (titleSide) keeping to its two corners; then the title turned up a side; then a tight corner (clear,
  // with no room), with nothing between it and the borders of its corner
  const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
  let spots = cornerSpots(fr);
  if (fr.titleBottom) spots.push(...spots.splice(0, 2));
  if (fr.titleLeft) spots.unshift({ x: fr.x + 10, y: fr.y + 17, a: 'start' });
  // the diagram's corner first, then the corner on the same side, then the one on the same edge, then the last
  if (fr.titleCorner) { const all = cornerSpots(fr), i = TITLE_CORNERS.indexOf(fr.titleCorner); spots = [i, i ^ 2, i ^ 1, i ^ 3].map(j => all[j]); }
  if (edge) spots = spots.filter(sp => edge === 'top' ? sp.y < fr.y + fr.h / 2 : sp.y > fr.y + fr.h / 2);
  const half = sp => { if (!fr.titleSide) return true; const cx = sp.a === 'end' ? sp.x - tw / 2 : sp.x + tw / 2; return fr.titleSide === 'right' ? cx >= fr.x + fr.w / 2 : cx <= fr.x + fr.w / 2; };
  // nothing between the title and the two borders of its corner
  const tucked = sp => {
    const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 11;
    const R = { x: sp.a === 'end' ? x0 : fr.x, y: sp.y < fr.y + fr.h / 2 ? fr.y : y0, x2: sp.a === 'end' ? fr.x + fr.w : x0 + tw, y2: sp.y < fr.y + fr.h / 2 ? y0 + 14 : fr.y + fr.h };
    return !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return Math.min(a.x, q.x) < R.x2 && R.x < Math.max(a.x, q.x) && Math.min(a.y, q.y) < R.y2 && R.y < Math.max(a.y, q.y);
    }));
  };
  // the titles at this depth turned (sameTitleCorners): this one too, where it has room, else where it fits best
  if (fr.titleTurn && !edge && turn !== false) return turnedSpot(rm, fr, [fr.titleTurn]) || (tightOnly === false ? null : turnedSpot(rm, fr, [fr.titleTurn], true));
  for (const tight of tightOnly === false ? [false] : [false, true]) {
    const clear = sp => titleClear(rm, fr, sp, tw, tight) && (!tight || tucked(sp));
    let sp = spots.find(q => half(q) && clear(q));
    if (sp) return sp;
    if (!tight && !edge && turn !== false && !fr.titleLevel) { sp = turnedSpot(rm, fr); if (sp) return sp; }
    if (fr.titleSide) { sp = spots.find(clear); if (sp) return sp; }
  }
  return null;
}

// A title turned to read up a zone's side, in the strip between its border and its boxes, where a box standing on
// the border between two stacked zones (a firewall) never reaches: centred in the longest stretch of that side that
// no box, link, label or other zone comes near, as high as it is clear. Left side first (the right when the touching
// zones share it); a logo turns with its title. A place { x, y, a: 'up' }: the text's baseline at x, its middle at y.
/** @param {import('./types').Drawing} rm */
function turnedSpot(rm, fr, only, loose = false) {
  const tw = fr.f.titleW || fr.f.title.length * 6.5;
  if (tw + 20 > fr.h && !loose) return null;
  const contains = (g, f) => g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const anc = rm.frames.filter(g => g !== fr && contains(g, fr));
  const sides = only || (fr.titleSide === 'right' ? ['right', 'left'] : ['left', 'right']);
  for (const side of sides) {
    const x = side === 'left' ? fr.x + 12 : fr.x + fr.w - 6;
    const bx = x - 9, bw = 11.5;                 // the turned glyphs, ascenders to the left of the baseline
    const clear = y => {
      const by = y - tw / 2, bh = tw;
      const near = (X, Y, W, H, mx, my) => X < bx + bw + mx && bx - mx < X + W && Y < by + bh + my && by - my < Y + H;
      if (rm.nodes.some(n => n.x !== undefined && near(n.x, n.y, n.w, n.h, 3, (n.tags || []).includes('bridge') ? 14 : 8))) return false;
      if (rm.frames.some(g => g !== fr && !anc.includes(g) && near(g.x, g.y, g.w, g.h, 3, 8))) return false;
      if (rm.edges.some(r => r.lab && r.e.lab && (() => {
        const b = labelBox(r);
        return near(b.x, b.y, b.w, b.h, 4, 6);
      })())) return false;
      return !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
        if (!i) return false;
        const a = r.pts[i - 1];
        return near(Math.min(a.x, q.x), Math.min(a.y, q.y), Math.abs(a.x - q.x), Math.abs(a.y - q.y), 3, 8);
      }));
    };
    // as high up the side as it is clear, so the turned titles of a diagram line up as corner titles do
    for (let y = fr.y + 10 + tw / 2; y <= fr.y + fr.h - 10 - tw / 2 + 0.01; y += 3) if (clear(y)) return { x, y, a: 'up' };
    // loose: no place has room, the title still turned (its depth's titles are): the top of the side
    if (loose) return { x: side === 'left' ? fr.x + 12 : fr.x + fr.w - 6, y: fr.y + (tw + 20 > fr.h ? fr.h / 2 : 10 + tw / 2), a: 'up' };
  }
  return null;
}

// a title box over a node hides its words: the last resort for a zone title still keeps off every node
/** @param {import('./types').Drawing} rm */
function titleOnNode(rm, fr, sp) {
  const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
  const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 13;
  return rm.nodes.some(n => n.x !== undefined && n.x < x0 + tw + 4 && x0 - 4 < n.x + n.w && n.y < y0 + 17 && y0 < n.y + n.h);
}

/** @param {import('./types').Drawing} rm */
// The drawing as shapes (svg-util's el), printed as SVG once at the end; the hand style redraws the shapes
function renderSVG(rm, { standalone = false, idPrefix = 'tr', theme = null } = {}) {
  const pfx = idPrefix + '-';
  const model = rm.model;
  let W = Math.ceil(rm.width), H = Math.ceil(rm.height);
  const body = [];

  const late = [];       // zone titles with no free place: drawn over the links
  const zoneRect = (color, t, x, y, w, h, rx) => el('rect', { class: `zone zone-${color}${t.includes('dashed') ? ' dashed' : ''}`, x, y, width: w, height: h, rx });
  const ztitle = (x, y, text, anchor, transform) => el('text', { class: 'ztitle muted', x: r1(x), y: r1(y), 'text-anchor': anchor, transform }, text);
  const LOGO12 = r1(12 / 24 * 1000) / 1000;
  for (const fr of rm.frames) {
    const t = fr.f.tags;
    const color = (t.find(x => PALETTE.light.zones[x === 'gray' ? 'grey' : x]) || 'green').replace('gray', 'grey');
    body.push(zoneRect(color, t, r1(fr.x), r1(fr.y), r1(fr.w), r1(fr.h), 10));
    if (fr.lane && fr.f.title) {
      // a lane's title in its header: at its start, level with its middle going right, at its top going down; a title
      // longer than the header is cut short (the whole title is its tooltip)
      const room = fr.lane.head - 28, long = (fr.f.titleW || 0) > room + 0.5 && fr.lane.flowH;
      const n = long ? Math.max(4, Math.floor(fr.f.title.length * room / fr.f.titleW) - 1) : 0;
      const text = long ? `${esc(fr.f.title.slice(0, n).trimEnd())}…<title>${esc(fr.f.title)}</title>` : esc(fr.f.title);
      body.push(fr.lane.flowH ? ztitle(fr.x + 14, fr.y + fr.h / 2 + 4, text) : ztitle(fr.x + fr.w / 2, fr.y + 20, text, 'middle'));
    } else if (fr.f.title) {
      const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
      let sp = (fr.titleEdge && titleSpot(rm, fr, fr.titleEdge)) || titleSpot(rm, fr), out = body;
      if (!sp) {
        // no free place at all: the corner that the fewest links cross, and the title drawn over the links on a
        // ground of the zone's colour, so they pass under it instead of through its words
        const crossing = c => { const x0 = c.a === 'end' ? c.x - tw : c.x; return rm.edges.reduce((k, r) => k + (r.pts && !r.e.lifeline ? r.pts.filter((q, i) => i && Math.min(r.pts[i - 1].x, q.x) < x0 + tw && x0 < Math.max(r.pts[i - 1].x, q.x) && Math.min(r.pts[i - 1].y, q.y) < c.y + 3 && c.y - 11 < Math.max(r.pts[i - 1].y, q.y)).length : 0), 0); };
        let corners = [{ x: fr.x + fr.w - 12, y: fr.y + 20, a: 'end' }, { x: fr.x + 12, y: fr.y + 20, a: 'start' }, { x: fr.x + fr.w - 12, y: fr.y + fr.h - 10, a: 'end' }, { x: fr.x + 12, y: fr.y + fr.h - 10, a: 'start' }];
        // links may run under it, nodes may not: places down either side too, when every corner holds a node
        const side = [];
        for (let y = fr.y + 26; y <= fr.y + fr.h - 16; y += 6) side.push({ x: fr.x + fr.w - 12, y, a: 'end' }, { x: fr.x + 12, y, a: 'start' });
        const offNodes = corners.concat(side).filter(c => !titleOnNode(rm, fr, c));
        if (offNodes.length) corners = offNodes;
        sp = corners.reduce((m, c) => crossing(c) < crossing(m) ? c : m, corners[0]);
        out = late;
        out.push(el('rect', { class: `zone zone-${color} zground`, x: r1((sp.a === 'end' ? sp.x - tw : sp.x) - 4), y: r1(sp.y - 13), width: r1(tw + 8), height: 17, rx: 3 }));
      }
      // a title shortened to fit its zone ends with an ellipsis; the whole title is the tooltip
      let ttext = esc(fr.f.title);
      if (fr.titleFit && fr.f.titleW > fr.titleFit) {
        const n = Math.max(4, Math.floor(fr.f.title.length * fr.titleFit / fr.f.titleW) - 1);
        ttext = `${esc(fr.f.title.slice(0, n).trimEnd())}…<title>${esc(fr.f.title)}</title>`;
      }
      const zl = fr.f.logo && logoData(fr.f.logo);
      if (zl && sp.a === 'up') {
        // turned: the logo and the title together, read upwards
        const ltw = fr.f.titleW || tw, lx = sp.x - ltw / 2;
        out.push(el('g', { transform: `rotate(-90 ${r1(sp.x)} ${r1(sp.y)})` }, [iconAt('logo-soft', lx, sp.y - 10, LOGO12, el('path', { d: zl.d })), ztitle(lx + 16, sp.y, esc(fr.f.title))]));
      } else if (zl) {
        // the logo before the title, both in the title's grey
        const tx0 = sp.a === 'end' ? sp.x - (fr.f.textW || tw - 16) : sp.x + 16;
        out.push(iconAt('logo-soft', tx0 - 16, sp.y - 10, LOGO12, el('path', { d: zl.d })));
        out.push(ztitle(tx0, sp.y, ttext));
      } else if (sp.a === 'up') out.push(ztitle(sp.x, sp.y, esc(fr.f.title), 'middle', `rotate(-90 ${r1(sp.x)} ${r1(sp.y)})`));
      else out.push(ztitle(sp.x, sp.y, ttext, sp.a));
    }
  }
  for (const rl of rm.rails || []) {
    const t = rl.rail.tags;
    const color = (t.find(x => PALETTE.light.zones[x === 'gray' ? 'grey' : x]) || 'grey').replace('gray', 'grey');
    body.push(zoneRect(color, t, r1(rl.x), r1(rl.y), r1(rl.w), r1(rl.h), 10));
    if (rl.rail.title) {
      const tx = rl.horiz ? rl.x + 12 : rl.x + 12, ty = rl.horiz ? (rl.side === 'bottom' ? rl.y + rl.h - 10 : rl.y + 20) : rl.y + 20;
      body.push(ztitle(tx, ty, esc(rl.rail.title), 'start'));
    }
  }
  for (const g of model.groups) {
    if (!g.title || g.x === undefined) continue;
    // the title goes in the middle of the top edge; if a link runs through it, at the free place nearest the
    // middle along the top edge, else along the bottom edge, else in the middle anyway
    const tw = g.titleW || g.title.length * 6;
    const crossed = (x0, x1, y0, y1) => rm.edges.some(r => r.pts && r.pts.some((p, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return Math.min(a.x, p.x) < x1 && x0 < Math.max(a.x, p.x) && Math.min(a.y, p.y) < y1 && y0 < Math.max(a.y, p.y);
    }));
    const mid = g.x + g.w / 2;
    let spot = null;
    for (const [base, ty] of [[g.y, g.y + 13], [g.y + g.h - 14, g.y + g.h - 4]]) {
      const free = [];
      for (let cx = g.x + tw / 2 + 4; cx <= g.x + g.w - tw / 2 - 4; cx += 4) if (!crossed(cx - tw / 2 - 3, cx + tw / 2 + 3, base + 3, base + 17)) free.push(cx);
      if (free.length) { spot = { x: free.reduce((m, v) => Math.abs(v - mid) < Math.abs(m - mid) ? v : m), y: ty }; break; }
    }
    if (!spot) spot = { x: mid, y: g.y + 13 };
    body.push(el('text', { class: 'note muted', x: r1(spot.x), y: r1(spot.y), 'text-anchor': 'middle' }, esc(g.title)));
  }
  // A bus's branches leave it as tracks leave a railway line at a switch (the owner, December 2026): no T and no
  // dot, but a curve of 16px turning the way the link travels, so a reader following a line sees where it goes.
  // Going out, each branch peels off the line away from the trunk; coming in, it joins the line toward the trunk;
  // the trunk itself parts into the line, or gathers from it, in a curve to each side that has branches. A branch
  // level with the trunk runs straight on. A branch whose first stretch is not square to the line keeps its dot.
  // (drawn only: the route, its length and its bends are the layout's)
  const switched = new Map();
  // Merged links meet the same way (the owner, December 2026): every turn at a joint of a merged line is a 16px curve,
  // and no dot. Where the shared stretch is drawn once, a link's own piece reaches one curve's length past the joint,
  // so its curve is drawn and a link running straight through stays unbroken.
  // (two joints on one line closer than two curves share the room: each curve takes half of it at most)
  const R_SWITCH = 16, joinCurves = (rm.joins || []).map(p => ({ x: p.x, y: p.y, r: Math.min(R_SWITCH, ...(rm.joins || [])
    .filter(q => q !== p && (Math.abs(q.x - p.x) < 0.5 || Math.abs(q.y - p.y) < 0.5)).map(q => Math.hypot(q.x - p.x, q.y - p.y) / 2)) }));
  const joinAt = q => joinCurves.find(j => Math.abs(j.x - q.x) < 0.5 && Math.abs(j.y - q.y) < 0.5);
  const atJoint = q => !!joinAt(q);
  const leadOn = (hp, piece) => {
    const same = (a, b) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
    const toward = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y), k = Math.min(1, joinAt(a).r / (l || 1)); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
    // the stretch of the route a point lies on (a joint where the route runs straight is not one of its corners)
    const on = q => hp.findIndex((u, j) => j < hp.length - 1 && !same(q, hp[j + 1]) &&
      Math.min(u.x, hp[j + 1].x) - 0.5 <= q.x && q.x <= Math.max(u.x, hp[j + 1].x) + 0.5 && Math.min(u.y, hp[j + 1].y) - 0.5 <= q.y && q.y <= Math.max(u.y, hp[j + 1].y) + 0.5);
    const a = piece[0], z = piece[piece.length - 1], out = piece.slice();
    if (atJoint(a) && !same(a, hp[0])) { const j = hp.findIndex(q => same(q, a)), b = j > 0 ? hp[j - 1] : hp[on(a)]; if (b && !same(b, a)) out.unshift(toward(a, b)); }
    if (atJoint(z) && !same(z, hp[hp.length - 1])) { const j = hp.findIndex(q => same(q, z)), b = hp[j >= 0 ? j + 1 : on(z) + 1]; if (b && !same(b, z)) out.push(toward(z, b)); }
    return out;
  };
  const withJoins = wide => wide ? [...wide, ...joinCurves] : joinCurves;
  const switches = (j, v, c) => {
    const fanIn = j.junction === 'last', R = 16;
    const P = (a, b) => v ? { x: b, y: a } : { x: a, y: b };      // a: along the line, b: across it
    const along = p => v ? p.y : p.x, across = p => v ? p.x : p.y;
    const mine = rm.edges.filter(r => r.pts && r.pts.length > 1 && (r.e.a === j.id || r.e.b === j.id));
    const trunk = mine.find(r => r.e.trunk);
    if (!trunk) return;
    const end = r => fanIn === !r.e.trunk ? r.pts.length - 1 : 0, next = r => end(r) ? r.pts.length - 2 : 1;
    const tp = trunk.pts[end(trunk)], tq = trunk.pts[next(trunk)];
    if (Math.abs(across(tp) - c) > 0.6 || Math.abs(along(tq) - along(tp)) > 0.5) return;
    const t = along(tp), k = Math.sign(c - across(tq));          // the trunk comes to the line from side -k... k toward it
    const near = { '-1': Infinity, '1': Infinity }, starts = [], kept = [];
    let straight = false;
    for (const r of mine) {
      if (r === trunk) continue;
      const p = r.pts[end(r)], q = r.pts[next(r)], m = along(p);
      if (Math.abs(across(p) - c) > 0.6) continue;
      if (Math.abs(along(q) - m) > 0.5) { kept.push(m); continue; }
      const d = m - t;
      if (Math.abs(d) < 0.5) { straight = true; continue; }
      const sg = Math.sign(d), rr = Math.min(R, Math.abs(d), Math.abs(across(q) - c) / 2);
      const lead = P(m - sg * rr, c);
      switched.set(r, { pts: fanIn ? [...r.pts, lead] : [lead, ...r.pts], wide: [{ x: p.x, y: p.y, r: rr }], pre: !fanIn });
      starts.push(m - sg * rr);
      near[sg] = Math.min(near[sg], Math.abs(d));
    }
    if (!starts.length) return;
    const room = Math.abs(across(tq) - c);
    const rt = Math.min(R, room, ...Object.values(near));
    const sides = [-1, 1].filter(sg => near[sg] < Infinity);
    // the trunk stops short of the line, and parts into it (or gathers from it) in a curve to each side
    const tStop = P(t, c - k * rt);
    if (!straight) {
      const pts = trunk.pts.map(p => ({ ...p }));
      pts[end(trunk)] = tStop;
      switched.set(trunk, { pts, wide: [], pre: false });
    }
    j.barCurves = sides.map(sg => { const z = P(t + sg * rt, c); return fanIn ? [z, P(t, c), tStop] : [tStop, P(t, c), z]; });
    // the line: from the trunk's curves out to the farthest branch on each side
    j.barPieces = sides.map(sg => {
      const far = [...starts, ...kept].filter(m => Math.sign(m - t) === sg).reduce((u, m) => sg > 0 ? Math.max(u, m) : Math.min(u, m), t + sg * rt);
      return [P(t + sg * rt, c), P(far, c)];
    }).filter(([a, b]) => Math.abs(along(a) - along(b)) > 0.5);
    j.barDots = kept.filter(m => Math.abs(m - t) > 0.5).map(m => P(m, c));
  };
  // a concentrator (the bar inside a zone) is drawn like a bus: a thin line where its links meet, with a dot at
  // every junction but the two ends. The links run on to the line's middle instead of stopping at the bar's side.
  for (const j of rm.nodes) {
    if (j.kind !== 'junction' || j.x === undefined) continue;
    const v = j.w <= j.h, c = v ? j.x + j.w / 2 : j.y + j.h / 2;
    const meets = [];
    for (const r of rm.edges) {
      if (!r.pts || r.pts.length < 2 || (r.e.a !== j.id && r.e.b !== j.id)) continue;
      for (const i of [0, r.pts.length - 1]) {
        const p = r.pts[i];
        if (p.x < j.x - 1.5 || p.x > j.x + j.w + 1.5 || p.y < j.y - 1.5 || p.y > j.y + j.h + 1.5) continue;
        // (a link that leaves the bar along it, from one of its ends, moves with its end as far as it runs straight,
        // so its first stretch stays straight)
        const k = v ? 'x' : 'y', was = p[k], dir = i ? -1 : 1;
        for (let m = i + dir; m >= 0 && m < r.pts.length && Math.abs(r.pts[m][k] - was) < 0.5; m += dir) r.pts[m][k] = c;
        p[k] = c;
        meets.push(v ? p.y : p.x);
      }
    }
    if (!meets.length) continue;
    const lo = Math.min(...meets), hi = Math.max(...meets);
    j.barLine = v ? [{ x: c, y: lo }, { x: c, y: hi }] : [{ x: lo, y: c }, { x: hi, y: c }];
    j.barDots = [...new Set(meets.map(m => Math.round(m * 10) / 10))].filter(m => m > lo + 0.5 && m < hi - 0.5).map(m => v ? { x: c, y: m } : { x: m, y: c });
    j.barPieces = null; j.barCurves = null;
    switches(j, v, c);
  }
  // notes: margin notes get their column right of the drawing; their hairlines go in before the links and nodes, so
  // they pass behind the boxes
  const ann = rm.annot;
  const noteTop = [];
  // everything that belongs to one note goes in one group (drawn last): hovering or focusing any part of it outlines
  // its subject, enlarges its pin or number and brings its text forward (standalone SVGs and pages)
  const parts = new Map();
  const part = it => { if (!parts.has(it)) parts.set(it, []); return parts.get(it); };
  const halo = it => it.anchor && it.anchor.box ? el('rect', { class: 'nhalo', x: r1(it.anchor.box.x - 4), y: r1(it.anchor.box.y - 4), width: r1(it.anchor.box.w + 8), height: r1(it.anchor.box.h + 8), rx: it.anchor.box.r }) : null;
  const numBadge = (cls, x, y, r, n, ty = y + 3.2) => el('g', { class: cls === 'step' ? 'step' : 'nnumg' }, [el('circle', { class: cls === 'step' ? 'nnum' : cls, cx: r1(x), cy: r1(y), r }), el('text', { class: 'nnumt', x: r1(x), y: r1(ty), 'text-anchor': 'middle' }, n)]);
  if (ann && ann.items.some(it => it.style === 'margin')) {
    // each note as close to its subject as it can go: beside it, above or below it, nearest first, where it covers no
    // box, label, link or other note and straddles no zone border, and its hairline passes behind no other box; when
    // nothing near is free, in the first free room to its right at its height (the drawing's right edge at worst).
    // Notes keep 12px from each other.
    const right = (y0, y1, from) => {
      let x = from;
      const boxes = [...rm.nodes.filter(n => n.x !== undefined), ...rm.frames];
      for (const b of boxes) if (b.y < y1 && b.y + b.h > y0 && b.x + b.w > from - 1) x = Math.max(x, b.x + b.w);
      for (const r of rm.edges) if (r.lab && r.e.lab && labelBox(r).y < y1 && labelBox(r).y + labelBox(r).h > y0) {
        const lx = labelBox(r).x + labelBox(r).w;
        if (lx > from - 1) x = Math.max(x, lx);
      }
      return x;
    };
    const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
    const segHit = (p, q, b, m) => Math.min(p.x, q.x) < b.x + b.w + m && b.x - m < Math.max(p.x, q.x) && Math.min(p.y, q.y) < b.y + b.h + m && b.y - m < Math.max(p.y, q.y);
    const labBoxes = rm.edges.filter(r => r.lab && r.e.lab).map(r => labelBox(r));
    const placed = [];
    // the hairline from the subject to a note at box n: out of the subject's side that faces it, then one turn
    const hairline = (B, n) => {
      const cx = Math.max(B.x, Math.min(B.x + B.w, n.x + n.w / 2));
      if (n.x >= B.x + B.w) return [{ x: B.x + B.w, y: Math.max(B.y + 4, Math.min(B.y + B.h - 4, n.y + 7)) }, { x: n.x - 3, y: n.y + 7 }];
      if (n.x + n.w <= B.x) return [{ x: B.x, y: Math.max(B.y + 4, Math.min(B.y + B.h - 4, n.y + 7)) }, { x: n.x + n.w + 3, y: n.y + 7 }];
      if (n.y >= B.y + B.h) return [{ x: cx, y: B.y + B.h }, { x: cx, y: n.y - 3 }];
      return [{ x: cx, y: B.y }, { x: cx, y: n.y + n.h + 3 }];
    };
    const free = (n, it, line) => {
      if (n.x < 8 || n.y < 8) return false;
      const own = it.a.target && it.a.target.id;
      if (rm.nodes.some(o => o.x !== undefined && ov(n, o, 8))) return false;
      if (labBoxes.some(b => ov(n, b, 4)) || placed.some(q => ov(n, q, 12))) return false;
      if (rm.edges.some(r => r.pts && r.pts.some((p, i) => i && segHit(r.pts[i - 1], p, n, 4)))) return false;
      // inside a zone or outside it, not across its border
      if (rm.frames.some(f => ov(n, f, 0) && !(n.x >= f.x + 6 && n.y >= f.y + 6 && n.x + n.w <= f.x + f.w - 6 && n.y + n.h <= f.y + f.h - 6))) return false;
      if (line && rm.nodes.some(o => o.x !== undefined && o.id !== own && segHit(line[0], { x: line[1].x, y: line[0].y }, o, 2) || o.x !== undefined && o.id !== own && segHit({ x: line[1].x, y: line[0].y }, line[1], o, 2))) return false;
      return true;
    };
    for (const it of ann.items.filter(it => it.style === 'margin')) {
      const h = it.lines.length * 16, w = it.w, a = it.anchor;
      let x0, top, near = null;
      if (a) {
        const B = a.box || { x: a.x, y: a.y, w: 0, h: 0 };
        const cands = [];
        for (const d of [16, 40, 72]) {
          for (const y of [B.y, B.y + B.h / 2 - h / 2, B.y + B.h - h]) { cands.push({ x: B.x + B.w + d, y }); cands.push({ x: B.x - d - w, y }); }
          for (const x of [B.x, B.x + B.w / 2 - w / 2, B.x + B.w - w]) { cands.push({ x, y: B.y - d - h }); cands.push({ x, y: B.y + B.h + d }); }
        }
        let best = null;
        for (const c of cands) {
          const n = { x: Math.round(c.x), y: Math.round(c.y), w, h };
          const line = hairline(B, n);
          if (!free(n, it, line)) continue;
          const len = Math.abs(line[1].x - line[0].x) + Math.abs(line[1].y - line[0].y);
          if (!best || len < best.len) best = { n, line, len };
        }
        if (best) { near = best; x0 = best.n.x; top = best.n.y; }
      }
      if (!near) {
        top = a ? a.y - 9 : 8;
        const from = a ? a.x : Math.ceil(rm.width);
        for (let tries = 0; tries < 40; tries++) {
          x0 = Math.ceil(right(top - 6, top + h + 6, from)) + 18;
          const clash = placed.find(q => q.x < x0 + w && x0 < q.x + q.w && q.y < top + h + 12 && top < q.y + q.h + 12);
          if (!clash) break;
          top = clash.y + clash.h + 12;
        }
      }
      placed.push({ x: x0, y: top, w, h });
      part(it).push(halo(it), ...it.lines.map((l, i) => el('text', { class: 'ntext', x: x0, y: r1(top + 12 + i * 16) }, esc(l))));
      if (a) {
        let d, pin;
        if (near) {
          const [p, q] = near.line;
          pin = p;
          d = Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5 ? `M${r1(p.x)} ${r1(p.y)} L${r1(q.x)} ${r1(q.y)}` : `M${r1(p.x)} ${r1(p.y)} H${r1(q.x)} V${r1(q.y)}`;
          if (Math.abs(p.y - q.y) > 0.5 && Math.abs(p.x - q.x) > 0.5 && (q.x === x0 - 3 || q.x === x0 + w + 3)) d = `M${r1(p.x)} ${r1(p.y)} V${r1(q.y)} H${r1(q.x)}`;
        } else {
          const ty = top + 7, xm = x0 - 10;
          // straight across to the note, unless that passes behind another box: then down below the drawing first
          const own = it.a.target && it.a.target.id;
          const behind = rm.nodes.some(n => n.x !== undefined && n.id !== own && n.x + n.w > a.x + 3 && n.x < xm && n.y < a.y && n.y + n.h > a.y);
          d = behind
            ? `M${r1(a.x)} ${r1(a.y + 2)} V${r1(rm.height - 6)} H${r1(xm)} V${r1(ty)} H${r1(x0 - 3)}`
            : `M${r1(a.x + 2)} ${r1(a.y)} H${r1(xm)}${Math.abs(ty - a.y) > 0.5 ? ` V${r1(ty)}` : ''} H${r1(x0 - 3)}`;
          pin = a;
        }
        body.push(el('path', { class: 'nline', d }));
        part(it).push(el('path', { class: 'nlinehi', d }), el('circle', { class: 'npin', cx: r1(pin.x), cy: r1(pin.y), r: 2.2 }));
      }
      W = Math.max(W, x0 + w + 16);
      H = Math.max(H, Math.ceil(top + h) + 16);
    }
  }
  if (ann) {
    for (const it of ann.items) if (it.anchor && it.style === 'numbered') part(it).push(halo(it), numBadge('nnum', it.anchor.nx, it.anchor.ny, 7, it.n));
  }
  const labels = [];
  // labels drawn as numbers: numbered on from the notes, in reading order (top to bottom, then left to right)
  const numberedLabs = rm.edges.filter(r => r.lab && r.e.lab && r.lab.num).sort((u, v) => u.lab.y - v.lab.y || u.lab.x - v.lab.x);
  const noteMax = ann ? Math.max(0, ...ann.items.map(it => it.n || 0)) : 0;
  const labNum = new Map(numberedLabs.map((r, i) => [r, noteMax + i + 1]));
  // where two links cross, the horizontal one hops over the vertical one with a small arc, so a crossing never
  // reads as a junction. Sequence lifelines, rails and the links of one bus are left out.
  const verticals = [];
  for (const r of rm.edges) {
    if (!r.pts || r.e.lifeline || r.e.divider || r.e.rail) continue;
    for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i]; if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 0.5) verticals.push({ r, x: a.x, y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }); }
  }
  // a hop (a half circle 10px wide) stands on the straight its stretch leaves free: clear of the corner at each end
  // (its radius: 7px, or a railway switch's wider curve), of an arrowhead (its reach, and the 1.5px a link stops
  // short of its box) and of a joint on the way (where another link's switch curve meets the line), so neither a
  // head nor a curve ever sits on a hop
  const HOP = 5;
  const hopsFor = r => {
    if (!r.pts || r.e.lifeline || r.e.divider || r.e.rail) return null;
    const out = [], sw = switched.get(r), corners = withJoins(sw ? sw.wide : null), last = r.pts.length - 1;
    const roundAt = p => { const w = corners.find(q => Math.abs(q.x - p.x) < 0.6 && Math.abs(q.y - p.y) < 0.6); return w ? w.r : 7; };
    // what a stretch keeps clear at point k of the route: a corner, or the link's end (a switch's lead makes the
    // first or last point a corner)
    const clear = k => (k === 0 && !(sw && sw.pre)) ? headBack(r.e, true) + 1.5 : (k === last && !(sw && !sw.pre)) ? headBack(r.e, false) + 1.5 : roundAt(r.pts[k]);
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], xs = [];
      if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 0.5) {
        const [lo, hi] = a.x < b.x ? [a.x + clear(i - 1), b.x - clear(i)] : [b.x + clear(i), a.x - clear(i - 1)];
        for (const v of verticals) {
          // (the links of one bus share their lines; two buses that cross hop like any two links)
          if (v.r === r || (r.merged && v.r.merged && r.mergeHub === v.r.mergeHub)) continue;
          if (v.x - HOP >= lo && v.x + HOP <= hi && !joinCurves.some(j => Math.abs(j.y - a.y) < 0.5 && Math.abs(j.x - v.x) < j.r + HOP) && v.x > Math.min(a.x, b.x) + 9 && v.x < Math.max(a.x, b.x) - 9 && a.y > v.y0 + 2 && a.y < v.y1 - 2) xs.push(v.x);
        }
      }
      out.push(xs.sort((u, w) => (b.x - a.x) * (u - w)).filter((x, k, arr) => !k || Math.abs(x - arr[k - 1]) > 12));
    }
    return out.some(h => h.length) ? out : null;
  };
  const busDrawn = new Map();
  for (const r of rm.edges) {
    const { e, lab } = r;
    const sw = switched.get(r), pts = sw ? sw.pts : r.pts, wide = sw ? sw.wide : null;
    const hopsOf = r => { const h = hopsFor(r); return h && sw && sw.pre ? [[], ...h] : h; };
    const cls = ['arrow'];
    for (const t of ['ok', 'bad', 'muted', 'main']) if (e.tags.includes(t)) cls.push(t);
    if (e.dashed) cls.push('dashed');
    const card = (e.tags || []).map(t => CARD_RE.exec(t)).find(Boolean);
    // a link with cardinalities has its ends drawn as crow's feet, bars and circles instead of arrowheads
    const hp = card ? pts : shorten(pts, e.start, e.end && !e.tags.includes('refused'));
    const xEnd = e.tags.includes('refused');
    const marks = (end, start) => ({ 'marker-end': end ? `url(#${end})` : undefined, 'marker-start': start ? `url(#${start})` : undefined });
    const link = (d, m) => el('path', { class: cls.join(' '), d, ...m });
    const mk = card ? {} : marks(e.end || xEnd ? endId(e, pfx) : null, e.start ? headId(e, pfx) + 's' : null);
    // the links of a dashed bus share their trunk and stretches of the bus line: each is drawn from the hub out, so
    // the dashes on the shared stretches fall in the same places (drawn from their own ends, the gaps of one
    // would be filled by the dashes of another, and the trunk would look solid)
    // the links of one bus share stretches (the trunk, the bus line): the first draws them, the others only what is
    // theirs, so the shared stretches are drawn once (dashes drawn over each other read heavier, almost solid)
    let drawn = false;
    if (r.bez) {
      // (an arrowhead turns with the line where it ends, and ELK's last control point can stand on the end itself,
      // where a curve has no direction: a curve with an arrowhead ends in a short level piece, square to the table's
      // side and a little short of it, as a right-angled link does; the level piece, from 1.5px off the side to
      // BEZ_LEVEL, is longer than the head, so the head never sits on the curve)
      const b = r.bez.map(p => ({ ...p })), last = b.length - 1;
      const sideOf = (p, id) => { const n = rm.nodes.find(m => m.id === id); return n && Math.abs(p.x - n.x) < 1.5 ? -1 : 1; };
      const tail = [];
      if (!card && (e.end || xEnd)) { const o = sideOf(b[last], e.b), z = b[last]; tail.push({ x: z.x + o * 1.5, y: z.y }); b[last] = { x: z.x + o * BEZ_LEVEL, y: z.y }; if (b[last - 1].x * o < b[last].x * o) b[last - 1] = { x: b[last].x + o * 4, y: z.y }; }
      if (!card && e.start) { const o = sideOf(b[0], e.a), z = b[0]; b[0] = { x: z.x + o * BEZ_LEVEL, y: z.y }; if (b[1].x * o < b[0].x * o) b[1] = { x: b[0].x + o * 4, y: z.y }; }
      let d = !card && e.start ? `M${r1(r.bez[0].x + sideOf(r.bez[0], e.a) * 1.5)} ${r1(r.bez[0].y)} L${r1(b[0].x)} ${r1(b[0].y)}` : `M${r1(b[0].x)} ${r1(b[0].y)}`;
      for (let i = 1; i + 2 < b.length; i += 3) d += ` C${r1(b[i].x)} ${r1(b[i].y)} ${r1(b[i + 1].x)} ${r1(b[i + 1].y)} ${r1(b[i + 2].x)} ${r1(b[i + 2].y)}`;
      for (const p of tail) d += ` L${r1(p.x)} ${r1(p.y)}`;
      body.push(link(d, mk));
      drawn = true;
    }
    if (r.merged && !card) {
      const key = [r.mergeHub, cls.join(' ')].join('|');
      const covered = busDrawn.get(key);
      const segs = hp.slice(1).map((q, i) => [hp[i], q]);
      if (covered) {
        for (const own of uncoveredPieces(hp, covered)) {
          const piece = leadOn(hp, own);
          const first = piece[0] === hp[0] || (Math.abs(piece[0].x - hp[0].x) < 0.5 && Math.abs(piece[0].y - hp[0].y) < 0.5);
          const lastP = piece[piece.length - 1], zl = hp[hp.length - 1];
          const last = Math.abs(lastP.x - zl.x) < 0.5 && Math.abs(lastP.y - zl.y) < 0.5;
          const pm = marks(last && (e.end || xEnd) ? endId(e, pfx) : null, first && e.start ? headId(e, pfx) + 's' : null);
          body.push(link(roundPath(piece, 7, null, null, withJoins(wide), { a: first ? headBack(e, true) : 0, z: last ? headBack(e, false) : 0 }), pm));
        }
        covered.push(...segs);
        drawn = true;
      } else busDrawn.set(key, segs.slice());
    }
    const hub = r.merged && e.dashed && !card && rm.nodes.find(n => n.id === r.mergeHub);
    const z = hp[hp.length - 1];
    if (drawn) { /* its own stretches are drawn above */ }
    else if (hub && z.x >= hub.x - 3 && z.x <= hub.x + hub.w + 3 && z.y >= hub.y - 3 && z.y <= hub.y + hub.h + 3) {
      const hops = hopsOf(r);
      const rmk = marks(e.start ? headId(e, pfx) : null, e.end || xEnd ? endId(e, pfx) + (xEnd ? '' : 's') : null);
      body.push(link(roundPath([...hp].reverse(), 7, hops && hops.map(h => [...h].reverse()).reverse(), null, withJoins(wide), { a: headBack(e, false), z: headBack(e, true) }), rmk));
    } else
    body.push(link(roundPath(hp, 7, hopsOf(r), null, r.merged ? withJoins(wide) : wide, card ? null : { a: headBack(e, true), z: headBack(e, false) }), mk));
    // (a curve's marks stand square to the table's side, along the row: the links into one key, each arriving at its
    // own angle, then share one mark there)
    const square = (p, id) => { const n = rm.nodes.find(m => m.id === id); return n && Math.abs(p.x - n.x) < 1.5 ? { x: p.x - 12, y: p.y } : { x: p.x + 12, y: p.y }; };
    if (card && pts.length > 1) {
      if (r.bez) body.push(...cardinalityShapes(pts[0], square(pts[0], e.a), card[1]), ...cardinalityShapes(pts[pts.length - 1], square(pts[pts.length - 1], e.b), card[2]));
      else body.push(...cardinalityShapes(pts[0], pts[1], card[1]), ...cardinalityShapes(pts[pts.length - 1], pts[pts.length - 2], card[2]));
    }
    const labbg = (x, y, w, h) => el('rect', { class: 'labbg', x: r1(x), y: r1(y), width: r1(w), height: r1(h), rx: 2 });
    const labText = (x, y, anchor, text, transform) => el('text', { class: 'note muted halo', x: r1(x), y: r1(y), 'text-anchor': anchor, transform }, esc(text));
    if (lab && e.lab) {
      // in a sequence a message label usually spans lifelines: a halo is too thin to hide them, so the label
      // gets a ground of the page's colour
      if (model.mode === 'sequence' && !e.lifeline) {
        const w = e.lab.w + 6, x0 = lab.anchor === 'middle' ? lab.x - w / 2 : lab.anchor === 'end' ? lab.x - w + 3 : lab.x - 3;
        labels.push(labbg(x0, lab.y, w, e.lab.h));
      }
      if (lab.num) {
        // a number on the link; its text is listed under the drawing, after the numbered notes
        labels.push(numBadge('nnum lnum', lab.x, lab.y, NUM_R, labNum.get(r)));
      } else if (lab.turn) {
        // turned along an upright stretch, reading upwards, centred on it, on a ground of the page's colour that
        // breaks the line (a halo is too thin to hide a line through the middle of the letters)
        const lb = labelBox(r);
        labels.push(labbg(lb.x + 2, lb.y, lb.w - 4, lb.h));
        labels.push(labText(lab.x, lab.y + 4, 'middle', e.lab.lines[0], `rotate(-90 ${r1(lab.x)} ${r1(lab.y)})`));
      } else {
        if (lab.on) { const lb = labelBox(r); labels.push(labbg(lb.x, lb.y + 2, lb.w, lb.h - 4)); }
        let y = lab.y + 11;
        for (const l of e.lab.lines) {
          labels.push(labText(lab.x, y, lab.anchor, l));
          y += 13;
        }
      }
    }
    for (const end of r.endLabs || []) {
      let y = end.lab.y + 11;
      for (const l of end.size.lines) {
        labels.push(labText(end.lab.x, y, end.lab.anchor, l));
        y += 13;
      }
    }
  }
  for (const rl of rm.rails || []) for (const d of rl.dots || []) body.push(el('circle', { class: 'dot', cx: r1(d.x), cy: r1(d.y), r: 2.6 }));
  for (const n of rm.nodes) body.push(...nodeShapes(n));
  // a journey's steps, numbered on their top left corner (the order a reader follows them in)
  for (const n of rm.nodes) if (n.step && n.x !== undefined) body.push(numBadge('step', n.x + 2, n.y + 2, 8, n.step, n.y + 5.2));
  body.push(...late, ...labels, ...noteTop);

  // legend
  const marks = model.marks || [];
  let legendTop = null, legendRight = 0;
  const below = [];                      // what is drawn under the drawing (the legend, the numbered notes), as boxes
  if (model.keys.length || marks.length) {
    let x = 16, y = H + 2;
    legendTop = y;
    const rowH = 26, maxX = Math.max(W, 420) - 16;
    const items = [];
    for (const k of model.keys) {
      const tw = (k._tw || k.text.length * 6.2);
      const iw = 34 + 8 + tw + 22;
      if (x + iw > maxX && x > 16) { x = 16; y += rowH; }
      items.push(...keyShapes(k, x, y, pfx));
      x += iw; legendRight = Math.max(legendRight, x);
    }
    for (const mk of marks) {
      const tw = (mk._tw || mk.text.length * 6.2);
      const iw = 14 + 8 + tw + 22;
      if (x + iw > maxX && x > 16) { x = 16; y += rowH; }
      items.push(iconAt(`mki ink-${mk.ink || 'none'}`, x, y + 4, r1(MARK_SIZE / 24 * 1000) / 1000, raw(mk.iconMarkup || '')), el('text', { class: 'note muted', x: r1(x + 20), y: r1(y + 14) }, esc(mk.text)));
      x += iw; legendRight = Math.max(legendRight, x);
    }
    body.push(...items);
    H = y + rowH + 10;
    below.push({ x0: 16, y0: legendTop, x1: legendRight, y1: H });
  }

  // numbered notes: listed under the drawing (and its legend), the number in bold, the text muted; then the labels
  // drawn as numbers on their links, numbered on from the notes
  if ((ann && ann.items.some(it => it.style === 'numbered')) || numberedLabs.length) {
    let y = H + 8;
    const notesTop = H;
    body.push(el('path', { class: 'nrule', d: `M16 ${r1(y)} H${r1(Math.max(W, 340) - 16)}` }));
    const listed = (cls, x, y, text) => el('text', { class: cls, x, y: r1(y) }, text);
    y += 8;
    for (const it of ann ? ann.items.filter(it => it.style === 'numbered') : []) {
      if (it.n) part(it).push(listed('nnumlist', 16, y + 14, it.n));
      part(it).push(...it.lines.map((l, i) => listed('ntextlist', it.n ? 38 : 16, y + 14 + i * 20, esc(l))));
      y += it.lines.length * 20 + 6;
    }
    for (const r of numberedLabs) {
      body.push(listed('nnumlist', 16, y + 14, labNum.get(r)), listed('ntextlist', 38, y + 14, esc(String(r.e.label || r.e.lab.lines.join(' ')).split('|').map(t => t.trim()).filter(Boolean).join(', '))));
      y += 26;
    }
    H = y + 8;
    below.push({ x0: 0, y0: notesTop, x1: Infinity, y1: H });
  }
  for (const [, ps] of parts) body.push(el('g', { class: 'nnote' }, ps));
  const uses = t => rm.edges.some(r => r.e.tags.includes(t)) || model.keys.some(k => k.tags.includes(t));
  const usesMain = uses('main'), usesX = uses('refused');
  const marker = (id, box, refX, w, h, px, d, cls) => el('marker', { id, viewBox: box, refX, refY: 5, markerWidth: w, markerHeight: h, markerUnits: px ? 'userSpaceOnUse' : undefined, orient: 'auto' }, [el('path', { d, class: cls })]);
  const HEAD = 'M0 0 L10 5 L0 10 Z', TAIL = 'M10 0 L0 5 L10 10 Z';
  const defs = ['a:head', 'ok:head-ok', 'bad:head-bad', 'mu:head-muted'].flatMap(s => {
    const [id, c] = s.split(':');
    // a head for the end and one for the start, each with plain orient="auto": not every renderer knows
    // auto-start-reverse (resvg, used for the PNGs, does not)
    return [marker(pfx + id, '0 0 10 10', 9, 7, 7, false, HEAD, c), marker(`${pfx}${id}s`, '0 0 10 10', 1, 7, 7, false, TAIL, c),
      // a main link's heads, sized in pixels: scaled with its thicker stroke they would be twice the size
      ...!usesMain ? [] : [marker(`${pfx}${id}M`, '0 0 10 10', 9, 11, 11, true, HEAD, c), marker(`${pfx}${id}Ms`, '0 0 10 10', 1, 11, 11, true, TAIL, c)],
      // the cross of a refused link, a few pixels short of the box (symmetric, so one marker serves both ends)
      ...!usesX ? [] : [marker(`${pfx}${id}X`, '0 0 20 10', 19, 20, 10, true, 'M5 1 L13 9 M13 1 L5 9', `xm ${c}`)]];
  });
  // the sheet (the owner, December 2026): a light border round the whole drawing, two fine rules as on a drafting
  // sheet, and the title block in one of its corners (bottom right unless the author names another), sharing its
  // rules. Where the drawing reaches into that corner, the sheet grows (at the bottom, or the drawing moves down) so
  // that the block never covers anything.
  const head = rm.head || { corner: 'bottom-right', sheet: true, cart: null, top: null };
  const c = head.cart;
  const RULE = 18, INSET = 4, ORIGIN = RULE + INSET;      // the frame 18px in from the edge, the drawing 4px inside it
  // a title above the drawing, with its caption: a band over it, the title on the left, in the middle or on the right
  // (written into the drawing's own group, above its top)
  let shift = 0;
  const band = [], bandRects = [];
  if (head.top) {
    const t = head.top, widest = Math.max(t.title.w, ...t.caption.map(l => l.w));
    W = Math.max(W, Math.ceil(widest) + 32);
    const hh = 14 + 24 + t.caption.length * 17 + 8;
    const anchor = t.place === 'top-center' ? 'middle' : t.place === 'top-right' ? 'end' : 'start';
    const x = anchor === 'middle' ? W / 2 : anchor === 'end' ? W - 16 : 16;
    const lines = [{ cls: 'dtitle fg', text: t.title.text, w: t.title.w, y: -hh + 29 }, ...t.caption.map((l, i) => ({ cls: 'cap muted', text: l.text, w: l.w, y: -hh + 38 + 12 + i * 17 }))];
    for (const l of lines) {
      band.push(el('text', { class: l.cls, x: r1(x), y: l.y, 'text-anchor': anchor === 'start' ? undefined : anchor }, esc(l.text)));
      const x0 = anchor === 'middle' ? x - l.w / 2 : anchor === 'end' ? x - l.w : x;
      bandRects.push([x0, l.y - 14, x0 + l.w, l.y + 4]);
    }
    shift = hh;
    body.unshift(...band);
  }
  if (c) {
    W = Math.max(W, c.w - 2 * INSET + 32);
    const cTop = head.corner.startsWith('top'), cLeft = head.corner.endsWith('left');
    // the block's side of the frame, in the drawing's own coordinates, and what stands in that strip: boxes, zones,
    // links, labels, and the legend and numbered notes under the drawing
    const x0 = cLeft ? -INSET : W + INSET - c.w, x1 = x0 + c.w;
    const rects = [
      ...rm.nodes.filter(n => n.x !== undefined).map(n => [n.x, n.y, n.x + n.w, n.y + n.h]),
      ...rm.frames.map(f => [f.x, f.y, f.x + f.w, f.y + f.h]),
      ...rm.edges.flatMap(r => (r.pts || []).slice(1).map((p, i) => { const q = r.pts[i]; return [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y)]; })),
      ...rm.edges.filter(r => r.lab && r.e.lab).map(r => { const b = labelBox(r); return [b.x, b.y, b.x + b.w, b.y + b.h]; }),
      ...below.map(b => [b.x0, b.y0, b.x1, b.y1]),
      ...bandRects,
    ].filter(([a, , b]) => a < x1 + 12 && b > x0 - 12);
    if (cTop) {
      const occ = Math.min(Infinity, ...rects.map(r => r[1]));
      shift = Math.max(shift, Math.ceil(c.h - INSET + 12 - occ));
    } else {
      const occ = Math.max(-Infinity, ...rects.map(r => r[3]));
      H = Math.max(H, Math.ceil(occ + 12 + c.h - INSET));
    }
  }
  H += shift;
  // (with  sheet off  and no title block the drawing is as it was, with no border and no margin round it)
  const bare = !head.sheet && !c && !head.top, fw = W + 2 * INSET, fh = H + 2 * INSET;
  if (!bare) { W += 2 * ORIGIN; H += 2 * ORIGIN; }
  const shifted = bare ? body.slice() : [el('g', { transform: `translate(${ORIGIN},${ORIGIN + shift})` }, body.slice())];
  const sheet = [];
  if (head.sheet) sheet.push(el('rect', { class: 'sheeto', x: RULE - INSET, y: RULE - INSET, width: fw + 2 * INSET, height: fh + 2 * INSET }),
    el('rect', { class: 'sheet', x: RULE, y: RULE, width: fw, height: fh }));
  if (c) {
    const bx = head.corner.endsWith('left') ? RULE : RULE + fw - c.w, by = head.corner.startsWith('top') ? RULE : RULE + fh - c.h;
    for (const cl of c.cells) {
      sheet.push(el('rect', { class: 'tbcell', x: r1(bx + cl.x), y: by + cl.y, width: r1(cl.w), height: cl.h }));
      for (const l of cl.lines) sheet.push(el('text', { class: l.cls, x: r1(bx + cl.x + TB_PAD), y: by + cl.y + l.dy }, esc(l.text)));
    }
    sheet.push(el('rect', { class: 'sheet', x: bx, y: by, width: c.w, height: c.h }));
  }
  body.length = 0; body.push(...shifted, ...sheet);
  const aria = esc(model.title || describe(model));
  const hand = model.style === 'hand', font = model.handFont || 'Kalam';
  // a fixed theme has its own ground, so the file reads the same on any background
  const ground = standalone && theme ? el('rect', { width: W, height: H, fill: PALETTE[theme].panel }) : null;
  return printSVG([el('svg', { xmlns: 'http://www.w3.org/2000/svg', class: `dg${hand ? ` hand ${handSlug(font)}` : ''}`, viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': aria }, [
    hand && el('style', {}, handCSS(font)), standalone && el('style', {}, standaloneCSS(theme)),
    el('defs', {}, defs), ground, ...hand ? sketchShapes(body) : body,
  ])]);
}

function keyShapes(k, x, y, pfx) {
  const out = [];
  const t = k.tags;
  if (k.shape === '->' || k.shape === '-->' || k.shape === '--') {
    const cls = ['arrow', ...t.filter(v => ['ok', 'bad', 'muted', 'main'].includes(v))];
    if (k.shape === '-->' || t.includes('dashed')) cls.push('dashed');
    const e = { tags: t };
    out.push(el('path', { class: cls.join(' '), d: `M${x} ${y + 10} L${x + 32} ${y + 10}`, 'marker-end': k.shape === '--' && !t.includes('refused') ? undefined : `url(#${endId(e, pfx)})` }));
  } else if (k.shape === 'frame') {
    const color = t.find(v => PALETTE.light.zones[v]) || 'green';
    out.push(el('rect', { class: `zone zone-${color}${t.includes('dashed') ? ' dashed' : ''}`, x, y: y + 1, width: 34, height: 18, rx: 5 }));
  } else if (k.shape === 'start') {
    out.push(el('circle', { class: 'dot', cx: x + 17, cy: y + 10, r: 7 }));
  } else {
    const cls = ['box'];
    if (k.shape === 'store') cls.push('store');
    if (k.shape === 'engine') cls.push('engine');
    for (const v of t) if (NODE_TAGS.has(v)) cls.push(v);
    const rx = { store: 5, state: 7, pill: 9, ask: 9, final: 5 }[k.shape] ?? 4;
    out.push(el('rect', { class: cls.join(' '), x, y: y + 1, width: 34, height: 18, rx }));
    if (k.shape === 'screen') out.push(el('path', { class: 'sbar', d: `M${x} ${y + 6}H${x + 34}` }));
    if (k.shape === 'final' || k.shape === 'end') out.push(el('rect', { class: cls.join(' '), x: x + 3, y: y + 4, width: 28, height: 12, rx: 3 }));
  }
  out.push(el('text', { class: 'note muted', x: x + 42, y: y + 14 }, esc(k.text)));
  return out;
}

function describe(model) {
  const names = [...model.nodes.values()].filter(n => n.kind !== 'start').map(n => n.name.replace(/\n/g, ' '));
  return `Diagram of ${names.length} parts: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ', and more' : ''}.`;
}

/** @param {import('./types').Drawing} rm */
function render(rm, opts) { return richSVG(renderSVG(rm, opts)); }

// Placement the author asked for: rows or columns, align, equal sizes, rails, a reversed link, a node spanning or
// bridging, a side zone, a hierarchy, a direction. The drawing is then tuned for its direction, and the direction
// is the author's.
function placementHinted(model) {
  if (model.directionSet || model.tree || model.mode !== 'flow') return true;
  // links to table rows reach the rows from the side, so a data model flows right (going down they would all reach
  // the table's top edge)
  if (model.edges.some(e => e.aCol || e.bCol)) return true;
  if (model.swim) return true;   // lanes, one per actor
  if (model.groups.length || model.aligns.length || model.sameSize.length || model.rails.size) return true;
  if ((function lane(c) { return (c.items || []).some(i => i.type === 'lane' || lane(i)); })(model.root)) return true;   // a row or column of zones
  if (model.edges.some(e => e.start && !e.end)) return true;
  for (const n of model.nodes.values()) if ((n.tags || []).some(t => t === 'span' || t === 'bridge')) return true;
  for (const f of model.frames.values()) if ((f.tags || []).some(t => ['side', 'span', 'top', 'bottom', 'left', 'right'].includes(t))) return true;
  return false;
}

// a link's label box crossed by a link (its own too: a label lying on its own line cannot be read), over a box or
// across a zone's border
/** @param {import('./types').Drawing} rm */
function labelBlocked(rm, r) {
  if (!r.lab || !r.e.lab) return false;
  const lb = labelBox(r), b = { x: lb.x + 1, y: lb.y + 1, w: lb.w - 2, h: lb.h - 2 };
  const hit = (a, p) => Math.min(a.x, p.x) < b.x + b.w && b.x < Math.max(a.x, p.x) && Math.min(a.y, p.y) < b.y + b.h && b.y < Math.max(a.y, p.y);
  return rm.edges.some(o => o.pts && !(o === r && onOwnLink(r)) && o.pts.some((p, i) => i && hit(o.pts[i - 1], p)))
    || rm.nodes.some(n => n.x !== undefined && b.x < n.x + n.w && n.x < b.x + b.w && b.y < n.y + n.h && n.y < b.y + b.h)
    // across a zone's border it belongs to neither side
    || rm.frames.some(f => (b.y < f.y + f.h && f.y < b.y + b.h && [f.x, f.x + f.w].some(v => b.x + 1 < v && v < b.x + b.w - 1))
      || (b.x < f.x + f.w && f.x < b.x + b.w && [f.y, f.y + f.h].some(v => b.y + 1 < v && v < b.y + b.h - 1)));
}

// What makes a finished drawing hard to read, in one number (lower is better): link crossings, bends, links
// through a box, labels crossed by a link, links across half the page, two links on one point of a box, zone titles
// with no clean place, disorder (boxes on many edge lines, uneven gaps between them), and a page
// shape far from a screen or a sheet (wider than 3:1 or taller than 1:1.25). The engine compares its own candidates with it (the direction today).
// The rules a drawing keeps, whatever moved it: no two boxes on top of each other, no zone over a box not its own, no
// two zones that are not nested on top of each other, no link through a box that is not one of its ends, every
// stretch of a link horizontal or vertical. A count of each (the same tests as test/layout.test.js).
// Whether link r, drawn along pts, turns right against its box: its first or last stretch under 10px reads as touching
// it. A table, a span box and a junction place their links themselves, and the branches of a bus start on its line
/** @param {import('./types').Drawing} rm */
function turnsAtBox(rm, r, pts) {
  if (!pts || r.bez || r.merged || r.e.a === r.e.b || r.e.rail || r.e.lifeline || r.e.divider) return false;
  const q = simplifyPts(pts), L = q.length, len = (u, v) => Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
  if (L < 3) return false;
  const fixed = id => { const n = rm.nodes.find(m => m.id === id && m.x !== undefined); return !n || n.cols || n.span || n.kind === 'junction'; };
  // (10px exactly is far enough: a step placed 10px out can come to 9.99999 in floating point)
  return (len(q[0], q[1]) < 10 - 1e-6 && !fixed(r.e.a)) || (len(q[L - 2], q[L - 1]) < 10 - 1e-6 && !fixed(r.e.b));
}
/** @param {import('./types').Drawing} rm */
function drawingFaults(rm) {
  const out = { boxes: 0, zoneOverBox: 0, zones: 0, through: 0, slanted: 0, hug: 0 };
  const ov = (a, b, m) => a.x < b.x + b.w - m && b.x < a.x + a.w - m && a.y < b.y + b.h - m && b.y < a.y + a.h - m;
  const owns = (f, n) => { for (let p = n.parent; p; p = p.parent) if (p === f) return true; return false; };
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  const ns = rm.nodes.filter(n => n.x !== undefined);
  for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) if (ov(ns[i], ns[j], 1)) out.boxes++;
  if (!rm.model || rm.model.mode !== 'sequence') {
    for (const f of rm.frames) for (const n of ns) if (!owns(f.f, n) && !(n.tags || []).includes('bridge') && ov(f, n, 1)) out.zoneOverBox++;
    for (let i = 0; i < rm.frames.length; i++) for (let j = i + 1; j < rm.frames.length; j++) {
      const a = rm.frames[i], b = rm.frames[j];
      if (!within(a.f, b.f) && !within(b.f, a.f) && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) out.zones++;
    }
  }
  for (const r of rm.edges) {
    if (!r.pts || r.e.rail || r.e.lifeline || r.e.divider) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i];
      if (!r.bez && !(Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5)) out.slanted++;
      for (const n of ns) if (n.id !== r.e.a && n.id !== r.e.b && Math.min(a.x, b.x) < n.x + n.w - 1 && n.x + 1 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h - 1 && n.y + 1 < Math.max(a.y, b.y)) out.through++;
    }
    if (turnsAtBox(rm, r, r.pts)) out.hug++;
  }
  return out;
}
// What a tidy-up step may change, kept to put back: boxes (the model's), zones, links and their labels, buses, the
// drawing's size, the rails
const FRAME_KEYS = ['x', 'y', 'w', 'h', 'titleCorner', 'titleSide', 'titleTurn', 'titleLevel', 'titleEdge', 'titleFit', 'titleBottom', 'titleLeft'];
/**
 * @param {import('./types').Drawing} rm
 * @param {import('./types').Model} model
 */
function snapshotDrawing(rm, model) {
  return {
    rm, width: rm.width, height: rm.height, joins: rm.joins && rm.joins.map(p => ({ ...p })),
    nodes: rm.nodes.map(n => [n, n.x, n.y, n.w, n.h]),
    groups: ((model && model.groups) || []).map(g => [g, g.x, g.y, g.w, g.h]),
    frames: rm.frames.map(f => [f, FRAME_KEYS.map(k => f[k])]),
    edges: rm.edges.map(r => [r, r.pts && r.pts.map(p => ({ ...p })), r.lab && { ...r.lab }, r.merged, r.mergeHub, r.mergeRep, r.endLabs, r.e.lab, r.bez && r.bez.map(p => ({ ...p }))]),
    edgeList: rm.edges.slice(),
    rails: (rm.rails || []).map(rl => [rl, rl.x, rl.y, rl.w, rl.h, rl.bus && rl.bus.map(p => ({ ...p })), rl.dots && rl.dots.map(p => ({ ...p }))]),
  };
}
function restoreDrawing(s) {
  const rm = s.rm;
  rm.width = s.width; rm.height = s.height; rm.joins = s.joins;
  for (const [n, x, y, w, h] of s.nodes) Object.assign(n, { x, y, w, h });
  for (const [g, x, y, w, h] of s.groups) Object.assign(g, { x, y, w, h });
  for (const [f, vals] of s.frames) FRAME_KEYS.forEach((k, i) => { if (vals[i] === undefined) delete f[k]; else f[k] = vals[i]; });
  rm.edges = s.edgeList;
  for (const [r, pts, lab, merged, hub, rep, endLabs, elab, bez] of s.edges) { Object.assign(r, { pts, lab, merged, mergeHub: hub, mergeRep: rep, endLabs }); r.e.lab = elab; if (bez) r.bez = bez; else delete r.bez; }
  for (const [rl, x, y, w, h, bus, dots] of s.rails) Object.assign(rl, { x, y, w, h, bus, dots });
}

// The drawing's cost: every fault adds to it, the lowest wins. Explained term by term in docs/how-scoring-works.md:
// a change here changes that page too
/** @param {import('./types').Drawing} rm */
function drawingCost(rm) {
  const E = rm.edges.filter(r => r.pts && r.pts.length > 1 && !r.e.rail && r.e.a !== r.e.b);
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const hit = (a, b, n, g) => Math.min(a.x, b.x) < n.x + n.w + g && n.x - g < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + g && n.y - g < Math.max(a.y, b.y);
  let cost = 0;
  const longest = (rm.width + rm.height) / 2;
  // what is drawn: the links of one bus share stretches, drawn once (as the renderer does, uncoveredPieces), so a
  // shared bend, length or crossing is scored once, not once per link
  const busCov = new Map(), pieces = new Map();
  for (const r of E) {
    if (!r.merged) { pieces.set(r, [r.pts]); continue; }
    const key = r.mergeHub + '|' + !!r.e.dashed, cov = busCov.get(key);
    pieces.set(r, cov ? uncoveredPieces(r.pts, cov) : [r.pts]);
    busCov.set(key, (cov || []).concat(r.pts.slice(1).map((q, i) => [r.pts[i], q])));
  }
  const segsOf = r => pieces.get(r).flatMap(pc => pc.slice(1).map((q, i) => [pc[i], q]));
  // how much line is drawn: 1 for every 100px (a crossing, 3, is worth a 300px detour); less line reads calmer
  for (const r of E) for (const [a, b] of segsOf(r)) cost += (Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 100;
  for (const r of E) {
    const S = segsOf(r);
    // (a curve has no bends: it is one smooth line)
    if (!r.bez) for (const pc of pieces.get(r)) cost += Math.max(0, pc.length - 2);
    // a link running across half the page and more (the return links of a strip folded into rows)
    if (S.reduce((t, [a, b]) => t + Math.abs(b.x - a.x) + Math.abs(b.y - a.y), 0) > longest) cost += 3;
    if (S.some(([a, b]) => rm.nodes.some(n => n.x !== undefined && n.id !== r.e.a && n.id !== r.e.b && hit(a, b, n, -1)))) cost += 10;
    // a stretch along a zone's border, where it reads as part of the border: two lines on top of each other, as dear
    // as two links on top of each other (below)
    for (const [a, b] of S) {
      for (const f of rm.frames) {
        if (eq(a.x, b.x) && Math.min(Math.max(a.y, b.y), f.y + f.h) - Math.max(Math.min(a.y, b.y), f.y) > 20 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8)) cost += 5;
        if (eq(a.y, b.y) && Math.min(Math.max(a.x, b.x), f.x + f.w) - Math.max(Math.min(a.x, b.x), f.x) > 20 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8)) cost += 5;
      }
    }
  }
  // two links leaving or entering one box at the same point read as one line (not the branches of a bus, nor a
  // table row's links meeting on purpose)
  /** @type {{ p: import('./types').Point, id: string, col?: string }[]} */
  const endsAt = [];
  for (const r of E) if (!r.merged) for (const [p, id] of /** @type {[import('./types').Point, string][]} */ ([[r.pts[0], r.e.a], [r.pts[r.pts.length - 1], r.e.b]])) endsAt.push({ p, id, col: id === r.e.a ? r.e.aCol : r.e.bCol });
  for (let i = 0; i < endsAt.length; i++) for (let j = i + 1; j < endsAt.length; j++) {
    const u = endsAt[i], v = endsAt[j];
    if (u.id === v.id && !u.col && !v.col && Math.abs(u.p.x - v.p.x) + Math.abs(u.p.y - v.p.y) < 4) cost += 5;
  }
  // two links on top of each other (not two branches of one bus)
  const OV = (a, b, c, d) => (eq(a.y, b.y) && eq(c.y, d.y) && Math.abs(a.y - c.y) < 8 && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > 8)
    || (eq(a.x, b.x) && eq(c.x, d.x) && Math.abs(a.x - c.x) < 8 && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > 8);
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const A = E[i], B = E[j];
    if ((A.merged && B.merged) || (A.e.a === B.e.a && A.e.b === B.e.b) || (A.e.a === B.e.b && A.e.b === B.e.a)) continue;
    if (A.pts.some((p, a) => a && B.pts.some((q, b) => b && OV(A.pts[a - 1], p, B.pts[b - 1], q)))) cost += 5;
  }
  const X = (a, b, c, d) => {
    const h1 = eq(a.y, b.y), h2 = eq(c.y, d.y);
    if (h1 === h2) return false;
    const [H0, H1, V0, V1] = h1 ? [a, b, c, d] : [c, d, a, b];
    return Math.min(H0.x, H1.x) + 0.5 < V0.x && V0.x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < H0.y && H0.y < Math.max(V0.y, V1.y) - 0.5;
  };
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const A = E[i], B = E[j];
    if (A.e.a === B.e.a || A.e.a === B.e.b || A.e.b === B.e.a || A.e.b === B.e.b) continue;
    const SA = segsOf(A), SB = segsOf(B);
    // a crossing: 5 (the owner: a drawing with one more crossing read worse than the score said at 3); between two
    // curves, or a curve and a line, wherever their pieces meet
    const XX = A.bez || B.bez ? anyCross : X;
    for (const [a0, a1] of SA) for (const [b0, b1] of SB) if (XX(a0, a1, b0, b1)) cost += 5;
  }
  for (const r of E) {
    if (!r.lab || !r.e.lab) continue;
    const lb = labelBox(r), box = { x: lb.x + 1, y: lb.y + 1, w: lb.w - 2, h: lb.h - 2 };
    // (its own link counts too: a label across its own line reads as crossed, unless it is drawn on it)
    if (E.some(o => !(o === r && onOwnLink(r)) && segsOf(o).some(([a, b]) => hit(a, b, box, 0)))) cost += 3;
    // a label that found no room beside its link reads less easily than one that did: turned along its link, 1; a
    // number on it, its text listed under the drawing, 2 (both still cheaper than a label crossed, which cannot be read)
    else if (r.lab.turn) cost += 1;
    else if (r.lab.num) cost += 2;
  }
  // order, what the owner's full diagrams have and plain ones lack: boxes lined up on few left and top edges (each
  // edge line costs as much as a crossing), and boxes evenly spread, each about as far from its nearest neighbour as
  // the others are (the spread of those gaps, relative to their mean, weighs with the number of boxes)
  // a rail and the boxes in it stand outside the layout: they take no part in its order or its shape
  const railBoxes = new Set(rm.edges.filter(r => r.e.rail && r.e.a === r.e.rail.id).map(r => r.e.b));
  const ns = rm.nodes.filter(n => n.x !== undefined && n.kind !== 'junction' && !railBoxes.has(n.id));
  if (ns.length > 1) {
    const lines = vals => { const v = [...vals].sort((a, b) => a - b); let c = 0, last = -Infinity; for (const x of v) if (x - last > 2) { c++; last = x; } return c; };
    cost += 3 * (lines(ns.map(n => n.x)) + lines(ns.map(n => n.y)));
    const gap = ns.map(n => Math.min(...ns.filter(o => o !== n).map(o => Math.hypot(Math.max(0, o.x - (n.x + n.w), n.x - (o.x + o.w)), Math.max(0, o.y - (n.y + n.h), n.y - (o.y + o.h))))));
    const mu = gap.reduce((t, v) => t + v, 0) / gap.length;
    if (mu > 0) cost += 1.5 * ns.length * Math.sqrt(gap.reduce((t, v) => t + (v - mu) ** 2, 0) / gap.length) / mu;
  }
  // a zone title with no place with room round it (in a corner, or turned up the side)
  // (with no place at all it is drawn over the links on its own ground: as dear as a crossing)
  for (const fr of rm.frames) if (fr.f && fr.f.title && !fr.lane && !titleSpot(rm, fr, null, false)) cost += titleSpot(rm, fr) ? 3 : 5;
  // a link written forward (its source declared first) that the drawing runs backward reads against the story as
  // written (the owner, part 2 rule 8): as dear as a link through a box, as both stop the reader
  if (rm.model && rm.model.nodes) {
    const order = new Map([...rm.model.nodes.keys()].map((id, i) => [id, i])), flowH = rm.model.direction === 'RIGHT';
    const at = new Map(rm.nodes.filter(n => n.x !== undefined).map(n => [n.id, n]));
    for (const r of E) {
      const A = at.get(r.e.a), B = at.get(r.e.b);
      // (a reference runs back to its key on purpose: parents stand first)
      if (!A || !B || r.e.lifeline || isReference(r.e) || !(order.get(r.e.a) < order.get(r.e.b))) continue;
      // (a strip folded into rows reads row by row: a link to a later row goes forward, wherever it points)
      const before = rm.folded && flowH ? B.y + B.h <= A.y || (B.y < A.y + A.h && A.y < B.y + B.h && B.x + B.w <= A.x) : flowH ? B.x + B.w <= A.x : B.y + B.h <= A.y;
      if (before) cost += 10;
    }
  }
  let W = rm.width, Hh = rm.height;
  for (const rl of rm.rails || []) { if (rl.side === 'bottom' || rl.side === 'top') Hh -= rl.h; else W -= rl.w; }
  // the size: a drawing much bigger than its boxes need is spread out, its parts far apart (the owner): 8 each time
  // its area doubles against the area of its boxes (priced as the shape below)
  const boxArea = ns.reduce((t, n) => t + n.w * n.h, 0);
  if (boxArea > 0) cost += 8 * Math.log2(Math.max(1, W * Hh) / boxArea);
  const ratio = Math.max(1, W) / Math.max(1, Hh);
  return cost + 8 * Math.max(0, Math.log2(ratio / 3)) + 8 * Math.max(0, Math.log2(0.8 / ratio));
}

async function compile(src, measure, ELK, opts) {
  measure = richMeasure(measure);
  // the ids in the SVG (arrowheads, icons) start with a prefix of this diagram's own, from its text: two diagrams on
  // one page never share them (a browser draws no arrowhead whose marker sits in a hidden part of the page), and one
  // file always gets the same SVG
  if (!opts || !opts.idPrefix) { let h = 5381; for (let i = 0; i < src.length; i++) h = ((h * 33) ^ src.charCodeAt(i)) >>> 0; opts = { ...(opts || {}), idPrefix: 't' + h.toString(36).slice(0, 5) }; }
  // opts.lineOffset: lines the caller put before the author's text (a page's Hand-drawn button adds  style hand),
  // taken off every line number reported, so each names the author's own line
  const lineOff = (opts && opts.lineOffset) || 0;
  const own = errors => lineOff ? errors.map(e => ({ ...e, line: e.line - lineOff })) : errors;
  let model = parse(src);
  if (model.errors.length) return { model, errors: own(model.errors) };
  if (!model.nodes.size) return { model, errors: [], empty: true };
  const noteErrors = model.annotations.filter(a => a.target).map(a => {
    if (a.target.id) return model.nodes.has(a.target.id) || model.frames.has(a.target.id) ? null : { line: a.line, msg: `There is no node or zone called ${a.target.id} for this note: write the name of a node, a zone, or a link (note api -> db : text)` };
    const [p, q] = a.target.link;
    return model.edges.some(e => (e.a === p && e.b === q) || (e.a === q && e.b === p)) ? null : { line: a.line, msg: `There is no link between ${p} and ${q} for this note: write a link that is in the diagram, or name a node (note ${p} : text)` };
  }).filter(Boolean);
  if (noteErrors.length) return { model, errors: own(noteErrors) };
  const prepare = async model => {
    for (const k of model.keys) k._tw = measure(k.text, FONT_NOTE);
    const failed = await loadIcons(model, opts && opts.loadIcon);
    // a mark is drawn in the ink of the zone its node stands in (muted grey outside any zone)
    for (const mk of model.marks) {
      mk._tw = measure(mk.text, FONT_NOTE);
      mk.iconMarkup = iconSvg(mk.icon);
      const t = model.nodes.get(mk.id), f = t && frameOfItem(t);
      mk.ink = f ? (f.tags || []).find(v => PALETTE.light.zones[v === 'gray' ? 'grey' : v]) || 'green' : null;
      if (mk.ink === 'gray') mk.ink = 'grey';
    }
    return failed;
  };
  const iconsFailed = await prepare(model);
  let rm = model.mode === 'sequence' ? await layoutSequence(model, measure) : await layout(model, measure, ELK, opts);
  // No direction and no placement written: the diagram is also drawn going down, and the clearer of the two is
  // kept (going right unless going down is clearly better). A direction line fixes it.
  const off = (opts && opts.off) || [];
  // opts.quick: one drawing, without the search (the pages show it at once, then the full one when it is ready)
  const quick = !!(opts && opts.quick);
  const env = (typeof process !== 'undefined' && process.env) || {};
  // the clearer of two directions, for one placement (the second drawing is made from the source again)
  const both = async (model, rm, bal) => {
    if (quick || off.includes('direction') || placementHinted(model)) return { model, rm };
    const down = parse(src);
    down.direction = 'DOWN';
    down.balanced = bal;
    await prepare(down);
    const rmDown = await layout(down, measure, ELK, opts);
    return drawingCost(rmDown) < drawingCost(rm) - 3 ? (rmDown.autoDirection = 'down', { model: down, rm: rmDown }) : { model, rm };
  };
  ({ model, rm } = await both(model, rm, false));
  // No placement written: the diagram is also placed the balanced way (ELK's Brandes-Köpf, aligned to the middle of
  // its four ways) and the clearer of the two is kept. Short rows then stand centred over long ones, so the empty
  // room is shared on both sides instead of left on one, and straight links count for less (the owner, December
  // 2026). The whole drawing is made both ways, as the tidy-up after ELK often decides which reads better. A tree is
  // always placed so; a flowchart (decisions) keeps its straight main path; a tuned placement is the author's.
  if (!quick && !off.includes('balance') && !env.TRACE_NOBALANCE && model.mode !== 'sequence' && !isTree(model) && !model.swim && !(model.tuned && model.tuned.place) && ![...model.nodes.values()].some(n => n.kind === 'ask')) {
    const alt = parse(src);
    alt.balanced = true;
    await prepare(alt);
    const b = await both(alt, await layout(alt, measure, ELK, opts), true);
    if (drawingCost(b.rm) < drawingCost(rm) - 0.01) ({ model, rm } = b);
  }
  rm.head = measureHead(model, rm, measure);
  rm.annot = layoutNotes(model, rm, measure);
  const warnings = [...iconsFailed.map(n => `Could not load the icon "${n}" (offline?), drawn without it.`), ...(model.parseNotes || []), ...(rm.notes || []), ...(model.alignNotes || []), ...(model.tree && !isTree(model) ? ['tree: this diagram is not a hierarchy (one root, every node with one parent at most, no decision, no reversed or self link, four nodes or more), so it is drawn as usual'] : [])].map(w => lineOff ? w.replace(/^Line (\d+):/, (all, n) => `Line ${n - lineOff}:`) : w);
  return { model, rm, errors: [], warnings, svg: render(rm, opts), standalone: theme => render(rm, { ...opts, standalone: true, theme: typeof theme === 'string' ? theme : null }) };
}

if (typeof module !== 'undefined') module.exports = { HAND_FONTS, TRACE_VERSION, embedFonts, fontFaceCSS, fontFaces, measureText, drawingCost, drawingFaults, simplifyPts, labelBox, onOwnLink, anyCross, tuneLayout, withoutTuned, withTuned, parse, layout, render, compile, diagramCSS, standaloneCSS, PALETTE, FONT_NAME, FONT_NOTE, withIcon };
