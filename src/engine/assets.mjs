import { ARROWS, NODE_TAGS } from './tags.mjs';
import { firstColon } from './parse-helpers.mjs';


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
export { ICON_SIZE, LOGO_SMALL, MARK_SIZE, iconHint, iconKnown, iconSvg, isLogoTag, loadIcons, logoData, measureText, withIcon };
