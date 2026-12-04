#!/usr/bin/env node
// Usage: node tools/build-stress.js [--out dist/stress.html] [--only key,key]
// Writes the stress gallery: for each of Trace's own layout rules, one small diagram drawn at growing crowding
// (4, 8 and 12 of the thing the rule deals with, and mixed diagrams that use everything at once: links on one side, boxes feeding a bridge, zones in a row...), each
// with its faults counted beside it. A rule must degrade gracefully: the drawing may grow and bend more as it fills,
// but no fault should appear at any level. The diagrams are generated here, not kept as files, so a scenario is a
// few lines and a level more is a number. Exits 1 when a diagram cannot be drawn.
const fs = require('fs');
const path = require('path');
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile, drawingCost, drawingFaults } = require('../src/trace.js');
const { measure } = require('./measure.js');
const { measureOne } = require('./metrics.js');
const { endsOnBorder } = require('../test/helpers.js');

const root = path.join(__dirname, '..');
const arg = k => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
const out = path.resolve(arg('--out') || path.join(root, 'dist/stress.html'));
const only = arg('--only') ? new Set(arg('--only').split(',')) : null;

const ids = (p, n) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const lines = (...a) => a.flat(Infinity).join('\n');

const ZC = ['blue', 'green', 'orange', 'purple', 'grey'];
// mixed diagrams: every feature at once, all of it growing with n (services, stores, monitors, links and labels)
const MIXED = [
  ['mix-network', 'Mixed: a network behind firewalls', 'everything: bridges and spans, a side zone, a rail, a bus, port labels', [3, 6, 9], n => lines(
    'direction down', 'row {', '  pill users [user]: Customers', '  pill partners [handshake]: Partners', '}',
    'frame dmz "DMZ" [orange] {', '  fw1 [bridge span firewall]: Edge firewall', '  row {', ids('px', n).map((x, i) => `    ${x}: proxy ${i + 1}`), '  }', '}',
    'frame app "services" [blue] {', '  fw2 [bridge span firewall]: Internal firewall', '  row {', ids('svc', n).map((x, i) => `    ${x}: service ${i + 1}`), '  }', '}',
    'frame data "data" [purple] {', '  row {', ids('db', n).map((x, i) => `    store ${x}: store ${i + 1}`), '  }', '}',
    'frame obs "observability" [green side] {', '  otel: collector', '  siem: SIEM', '}', 'rail mgmt "management" [left] {', '  bastion: bastion', '}',
    'users -> fw1 : 443/tcp', 'partners -> fw1 : 8443/tcp, mTLS', ids('px', n).map(x => `fw1 -> ${x} : 443/tcp`), ids('px', n).map(x => `${x} -> fw2`),
    ids('svc', n).map(x => `fw2 -> ${x} : 8080/tcp`), ids('svc', n).map((x, i) => `${x} -> db${i + 1} : 5432/tcp`), ids('svc', n).slice(1).map((x, i) => `svc${i + 1} -> ${x} : grpc`),
    ['fw1', 'fw2', ...ids('svc', n)].map(x => `${x} --> otel : logs`), 'otel -> siem', ids('svc', n).map(x => `bastion --> ${x}`))],
  ['mix-platform', 'Mixed: a platform with nested zones', 'everything: nested zones, a junction, a bus, a decision, crossing links, long labels', [3, 6, 9], n => lines(
    'direction right', 'pill dev [user]: Developer', 'git: Git repository',
    'frame cluster "Kubernetes cluster" [blue] {', '  ingress: ingress', ids('ns', Math.max(2, Math.ceil(n / 3))).map((ns, k) => [`  frame ${ns} "namespace ${k + 1}" [${ZC[(k + 1) % 5]}] {`, ids(`${ns}s`, 3).map((x, i) => `    ${x}: app ${k + 1}.${i + 1}`), '  }']), '}',
    'frame ext "external services" [grey] {', ids('ext', Math.ceil(n / 2)).map((x, i) => `  engine ${x}: SaaS ${i + 1}`), '}', 'ask gate: checks green?', 'idp: Identity provider', 'kafka: Kafka',
    'dev -> git : push', 'git -> gate : webhook', 'gate -> ingress [ok] : yes, deploy', 'gate -> dev [bad] : no, notify the author',
    ids('ns', Math.max(2, Math.ceil(n / 3))).flatMap((ns) => ids(`${ns}s`, 3).map(x => `ingress -> ${x}`)),
    ids('ns', Math.max(2, Math.ceil(n / 3))).flatMap((ns) => ids(`${ns}s`, 3).map(x => `${x} -> idp : validate token`)),
    ids('ns', Math.max(2, Math.ceil(n / 3))).flatMap((ns, k) => ids(`${ns}s`, 3).filter((_, i) => i !== 1).map(x => `${x} -> kafka : publish events of app ${k + 1}`)),
    ids('ext', Math.ceil(n / 2)).map((x, i) => `ns1s${(i % 3) + 1} -> ${x} : 443/tcp, an API call with a long description`))],
  ['mix-data', 'Mixed: services, events and a data model', 'everything: tables with many references, fan-in, parallel links, labels', [3, 6, 9], n => lines(
    'direction right', 'table orders "Orders" {', '  id uuid pk', '  customer_id uuid fk', '  status text', '}', 'table customers "Customers" {', '  id uuid pk', '  email text', '}',
    ids('t', n).map((t, i) => [`table ${t} "Detail ${i + 1}" {`, '  id uuid pk', '  order_id uuid fk', '  customer_id uuid fk', '}']),
    'orders.customer_id -> customers.id [n-1] : placed by', ids('t', n).map(t => `${t}.order_id -> orders.id [n-1] : part of`), ids('t', n).filter((_, i) => i % 2 === 0).map(t => `${t}.customer_id -> customers.id [n-1] : for`))],
];

// [key, title, the rules it puts under load, levels, n => source]
const SCENARIOS = [...MIXED,
  ['fan-out', 'One box, many links out', 'reorderEnds, spreadEnds, placeLabels', [4, 8, 12], n => lines(
    'direction down', 'src: Source', ids('t', n).map((t, i) => `${t}: Target ${i + 1}`), ids('t', n).map((t, i) => `src -> ${t} : ${8000 + i}/tcp`))],
  ['fan-in-bus', 'Many links in with one label', 'mergeHubs (a bus from five), alignJogs', [4, 8, 12], n => lines(
    'direction down', ids('s', n).map((s, i) => `${s}: Client ${i + 1}`), 'idp: Identity provider', ids('s', n).map(s => `${s} -> idp : validate token`))],
  ['fan-in-labels', 'Many links in, each labelled', 'spreadEnds, alignJogs, placeLabels', [4, 8, 12], n => lines(
    'direction down', ids('s', n).map((s, i) => `${s}: Service ${i + 1}`), 'db: Database', ids('s', n).map((s, i) => `${s} -> db : schema ${i + 1}`))],
  ['in-and-out', 'A hub with links in and out', 'reorderEnds, spreadEnds, rerouteSiblings', [4, 8, 12], n => lines(
    'direction down', 'hub: Message hub', ids('p', n).map((p, i) => `${p}: Producer ${i + 1}`), ids('c', n).map((c, i) => `${c}: Consumer ${i + 1}`),
    ids('p', n).map(p => `${p} -> hub`), ids('c', n).map(c => `hub -> ${c}`), ids('c', n).filter((_, i) => i % 2 === 0).map(c => `${c} -> hub : ack`))],
  ['parallel', 'Many links between the same two boxes', 'separateParallels, resolveOverlaps, placeLabels', [4, 8, 12], n => lines(
    'direction down', 'a: Client', 'b: Server', Array.from({ length: n }, (_, i) => i % 2 ? `b -> a : event ${i + 1}` : `a -> b : call ${i + 1}`))],
  ['bridge-side', 'A bridge with links out of its side', 'bridges, rerouteBlocked (ends off the border)', [4, 8, 12], n => lines(
    'direction down', 'client: Client', 'frame front "front network" [blue] {', '  api: api', '}',
    'frame back "back network" [green] {', '  row {', '    store pg [bridge]: postgres', '    store s3 [bridge]: s3 | forwarder', '  }', '  workers: workers', '}',
    'frame obs "monitoring" [grey side] {', ids('m', n).map((m, i) => `  ${m}: monitor ${i + 1}`), '}',
    'client -> api', 'api -> pg', 'api -> s3', 'pg <- workers', 's3 <- workers', ids('m', n).map((m, i) => i % 3 === 2 ? `${m} -> s3` : `s3 -> ${m}`))],
  ['bridge-feeders', 'A bridge fed from inside its own zone', 'bridges (zone borders moved to the bridge)', [4, 8, 12], n => lines(
    'direction down', 'client: Client', 'frame front "front network" [blue] {', '  web: web', '}',
    'frame back "back network" [green] {', '  store db [bridge]: shared store', ids('j', n).map((j, i) => `  ${j}: job ${i + 1}`), '}',
    'client -> web', 'web -> db', ids('j', n).map(j => `${j} -> db`))],
  ['bridges-row', 'Many bridges on one border', 'bridges, compactBridges, sameSizeLines', [4, 8, 12], n => lines(
    'direction down', 'frame dmz "DMZ" [orange] {', '  lb: load balancer', '}',
    'frame app "services" [blue] {', '  row {', ids('fw', n).map((f, i) => `    ${f} [bridge firewall]: gate ${i + 1}`), '  }', ids('svc', n).map((s, i) => `  ${s}: service ${i + 1}`), '}',
    ids('fw', n).map(f => `lb -> ${f}`), ids('fw', n).map((f, i) => `${f} -> svc${i + 1}`))],
  ['span', 'A span box over a growing row', 'span, straightenSpans', [4, 8, 12], n => lines(
    'direction down', 'row {', ids('u', n).map((u, i) => `  pill ${u}: users ${i + 1}`), '}', 'edge [span shield]: DDoS scrubbing',
    'row {', ids('w', n).map((w, i) => `  ${w}: web ${i + 1}`), '}', ids('u', n).map(u => `${u} -> edge`), ids('w', n).map(w => `edge -> ${w}`))],
  ['side-zone', 'A side zone serving more and more tiers', 'spanSides, side-zone routing', [4, 8, 12], n => lines(
    'direction down', ids('z', n).map((z, i) => [`frame ${z} "tier ${i + 1}" [blue] {`, `  a${i + 1}: app ${i + 1}`, `  c${i + 1}: collector ${i + 1}`, '}']),
    'frame obs "observability" [green side] {', '  gw: gateway', '  loki: logs', '}',
    ids('a', n).slice(1).map((a, i) => `a${i + 1} -> ${a}`), ids('c', n).map(c => `${c} -> gw : 4317/tcp`), 'gw -> loki')],
  ['junction', 'Alike links leaving one zone', 'placeOnConcentrators (a junction from five)', [4, 8, 12], n => lines(
    'gw: API gateway', 'frame services "services" [blue] {', ids('s', n).map((s, i) => `  ${s}: service ${i + 1}`), '}', 'idp: Identity provider',
    ids('s', n).map(s => `gw -> ${s}`), ids('s', n).map(s => `${s} -> idp : validate token`))],
  ['rail', 'A rail fed by more and more boxes', 'rails (taps off zone borders)', [4, 8, 12], n => lines(
    'direction down', 'frame core "core" [blue] {', ids('n', n).map((x, i) => `  ${x}: node ${i + 1}`), '}', 'rail logs "management" [right] {', '  siem: SIEM', '}',
    ids('n', n).slice(1).map((x, i) => `n${i + 1} -> ${x}`), ids('n', n).map(x => `${x} --> siem`))],
  ['tree', 'An org chart growing wider', 'centreParents (tree)', [4, 8, 12], n => lines(
    'tree', 'direction down', 'ceo: CEO', ids('vp', n).map((v, i) => `${v}: VP ${i + 1}`), ids('vp', n).map(v => `ceo -> ${v}`),
    ids('vp', n).flatMap((v, i) => [`${v}a: lead ${i + 1}a`, `${v}b: lead ${i + 1}b`, `${v} -> ${v}a`, `${v} -> ${v}b`]))],
  ['decisions', 'A chain of decisions', 'splitDecisions, placeLabels', [4, 8, 12], n => lines(
    'direction down', 'start: Request', ids('q', n).map((q, i) => `ask ${q}: check ${i + 1}?`), 'done: Accepted', ids('x', n).map((x, i) => `${x}: rejected at ${i + 1}`),
    `start -> q1`, ids('q', n).map((q, i) => `${q} -> ${i + 1 < n ? 'q' + (i + 2) : 'done'} [ok] : yes`), ids('q', n).map((q, i) => `${q} -> x${i + 1} [bad] : no`))],
  ['zone-row', 'Zones side by side with long titles', 'roomForTitles, alignTitleEdges, sameTitleCorners', [4, 8, 12], n => lines(
    'direction right', ids('z', n).map((z, i) => [`frame ${z} "zone number ${i + 1} with a long title" [${['blue', 'green', 'orange', 'purple', 'grey'][i % 5]}] {`, `  b${i + 1}: box ${i + 1}`, '}']),
    ids('b', n).slice(1).map((b, i) => `b${i + 1} -> ${b} : step ${i + 1}`))],
  ['nesting', 'Zones nested deeper and deeper', 'sameTitleCorners, roomForTitles, links across levels', [3, 5, 7], n => {
    const open = [], close = [];
    for (let i = 0; i < n; i++) { open.push(`${'  '.repeat(i)}frame z${i + 1} "level ${i + 1}" [${['blue', 'green', 'orange', 'purple', 'grey'][i % 5]}] {`, `${'  '.repeat(i + 1)}b${i + 1}: box ${i + 1}`); close.unshift(`${'  '.repeat(i)}}`); }
    return lines('direction down', 'user: User', open, close, 'user -> b1', ids('b', n).slice(1).map((b, i) => `b${i + 1} -> ${b}`), n > 1 ? `b${n} -> user : reply` : []);
  }],
  ['tables', 'A data model with more and more references to one key', 'table row links, labels', [4, 8, 12], n => lines(
    'table orders "Orders" {', '  id uuid pk', '  placed_at timestamptz', '}',
    ids('t', n).map((t, i) => [`table ${t} "Table ${i + 1}" {`, '  id uuid pk', '  order_id uuid fk', '  note text', '}']),
    ids('t', n).map((t, i) => `${t}.order_id -> orders.id [n-1] : refers to, item ${i + 1}`))],
  ['cross-zones', 'Two zones, every box linked across', 'rerouteBlocked, rerouteSiblings, uncrossSteps', [4, 8, 12], n => lines(
    'direction right', 'frame a "zone A" [blue] {', ids('a', n).map((a, i) => `  ${a}: A${i + 1}`), '}', 'frame b "zone B" [green] {', ids('b', n).map((b, i) => `  ${b}: B${i + 1}`), '}',
    ids('a', n).map((a, i) => `${a} -> b${n - i}`), ids('a', n).filter((_, i) => i + 1 < n).map((a, i) => `${a} -> b${i + 2}`))],
  ['tiers', 'Tiers of zones, columns through them', 'alignTierColumns, slideToStraighten', [4, 8, 12], n => lines(
    'direction down', ids('z', n).map((z, i) => [`frame ${z} "tier ${i + 1}" [${['blue', 'green', 'orange', 'purple', 'grey'][i % 5]}] {`, '  row {', `    l${i + 1}: left ${i + 1}`, `    m${i + 1}: middle ${i + 1}`, `    r${i + 1}: right ${i + 1}`, '  }', '}']),
    Array.from({ length: n - 1 }, (_, i) => [`l${i + 1} -> l${i + 2}`, `m${i + 1} -> m${i + 2}`, `r${i + 1} -> r${i + 2}`, `l${i + 1} -> m${i + 2}`]))],
  ['long-labels', 'Long labels in a growing grid', 'placeLabels, label layers', [4, 8, 12], n => lines(
    'direction down', ids('a', n).map((a, i) => `${a}: upstream ${i + 1}`), ids('b', n).map((b, i) => `${b}: downstream ${i + 1}`),
    ids('a', n).map((a, i) => `${a} -> b${i + 1} : a rather long label for link ${i + 1}`), ids('a', n).slice(1).map((a, i) => `${a} -> b${i + 1} : and a crossing one`))],
];

// the faults counted in each cell; any of them marks the cell
const FAULTS = [
  ['crash', 'cannot be drawn'], ['through', 'link through a box'], ['nodeOverlap', 'boxes on top of each other'], ['frameCover', 'zone over a box not its own'],
  ['outside', 'box outside its own zone'], ['overlap', 'links on top of each other'], ['labels', 'label crossed by a link'], ['onBorder', 'link leaving a box on a zone border'], ['slanted', 'slanted link'],
  ['undone', 'tidy-up step undone'],
];

function outsideOwnZone(rm) {
  let k = 0;
  for (const n of rm.nodes) {
    if (n.x === undefined || (n.tags || []).includes('bridge') || !n.parent || n.parent.type !== 'frame') continue;
    const f = rm.frames.find(fr => fr.f === n.parent);
    if (f && !(n.x >= f.x - 0.5 && n.y >= f.y - 0.5 && n.x + n.w <= f.x + f.w + 0.5 && n.y + n.h <= f.y + f.h + 0.5)) k++;
  }
  return k;
}

async function cell(src) {
  const t0 = Date.now();
  try {
    const res = await compile(src, measure, ELK, {});
    if (res.errors.length || !res.rm) return { m: { crash: 1 }, error: res.errors.length ? `line ${res.errors[0].line}: ${res.errors[0].msg}` : 'empty', src };
    const m = measureOne(res);
    m.outside = outsideOwnZone(res.rm);
    m.onBorder = endsOnBorder(res).length;
    m.slanted = drawingFaults(res.rm).slanted;
    m.undone = (res.rm.undone || []).length;
    return { m, cost: drawingCost(res.rm), svg: res.standalone(), undone: res.rm.undone || [], ms: Date.now() - t0, src, boxes: res.rm.nodes.filter(n => n.x !== undefined && n.kind !== 'junction').length };
  } catch (e) { return { m: { crash: 1 }, error: String(e.message || e).slice(0, 200), src }; }
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

(async () => {
  const rows = [];
  let failed = false;
  for (const [key, title, rules, levels, gen] of SCENARIOS) {
    if (only && !only.has(key)) continue;
    const cells = [];
    for (const n of levels) { const c = await cell(gen(n)); c.n = n; cells.push(c); if (c.m.crash) failed = true; }
    rows.push({ key, title, rules, cells });
    const marks = cells.map(c => `${c.n}:${FAULTS.filter(([k]) => c.m[k]).map(([k]) => k).join('+') || 'ok'}`).join('  ');
    console.error(`${key.padEnd(16)} ${marks}`);
  }
  const badge = c => {
    const f = FAULTS.filter(([k]) => c.m[k]).map(([k, label]) => `<li class="bad">${c.m[k]} × ${label}</li>`).join('');
    // (a stretch near a zone border is reported, not a fault: a few pixels off it the link still reads as its own, and a
    // label is never put across a border)
    const info = c.m.crash ? '' : `<li>${c.boxes} boxes · ${c.m.crossings} crossings · ${c.m.bends} bends${c.m.border ? ` · ${c.m.border} near a zone border` : ''} · cost ${c.cost.toFixed(0)} (${(c.cost / Math.max(1, c.boxes)).toFixed(1)} a box)</li>`;
    return `<ul class="facts">${f || '<li class="ok">no fault</li>'}${info}</ul>`;
  };
  const section = r => `<section class="band" id="${r.key}">
<h2>${esc(r.title)}</h2><p class="rules">Rules under load: ${esc(r.rules)}</p>
<div class="cells">${r.cells.map(c => `<figure class="${FAULTS.some(([k]) => c.m[k]) ? 'flag' : ''}"><figcaption>n = ${c.n}</figcaption>
${badge(c)}${c.svg ? `<div class="pic">${c.svg}</div>` : `<pre class="err">${esc(c.error)}</pre>`}
<details><summary>Source</summary><pre>${esc(c.src)}</pre></details>${c.undone && c.undone.length ? `<p class="undone">${esc(c.undone.join('; '))}</p>` : ''}</figure>`).join('\n')}</div></section>`;
  const flagged = rows.flatMap(r => r.cells.filter(c => FAULTS.some(([k]) => c.m[k])).map(c => ({ r, c })));
  const summary = rows.map(r => `<tr><th><a href="#${r.key}">${esc(r.title)}</a></th>${r.cells.map(c => { const f = FAULTS.filter(([k]) => c.m[k]); return `<td class="${f.length ? 'bad' : 'ok'}">${c.n}: ${f.length ? f.map(([k, l]) => `${c.m[k]} ${l}`).join(', ') : '✓'}</td>`; }).join('')}</tr>`).join('\n');
  const levels = '<th>small</th><th>medium</th><th>crowded</th>';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Trace stress gallery</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#111418);--ink:light-dark(#1d2330,#e6e8ec);--muted:light-dark(#5d6677,#9aa1ad);--rule:light-dark(#e3e5ea,#2a2f37);--panel:light-dark(#fafbfc,#171b21);--bad:light-dark(#c62a2f,#ff7b72);--badbg:light-dark(#fdf0f0,#2a1618);--ok:light-dark(#1a7f37,#56d364)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif;margin:0;overflow-x:clip}
.band{padding-block:24px;padding-left:max(4vw,16px);padding-right:max(4vw,16px);border-top:1px solid var(--rule)}
header.band{border-top:0}
h1{font-size:34px;line-height:1.1;letter-spacing:-.02em;margin:0 0 8px}
h2{font-size:20px;margin:0 0 2px}
.lede{max-width:75ch;margin:0 0 6px}
.rules{color:var(--muted);margin:0 0 12px;font-size:14px}
.scroll{overflow-x:auto}
table{border-collapse:collapse;font-size:13px}
th,td{border:1px solid var(--rule);padding:4px 8px;text-align:left;vertical-align:top}
td.ok{color:var(--ok);text-align:center}td.bad{color:var(--bad);background:var(--badbg)}
th a{color:inherit}
.cells{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:start}
figure{margin:0;background:var(--panel);border:1px solid var(--rule);border-radius:8px;padding:10px}
figure.flag{border-color:var(--bad);background:var(--badbg)}
figcaption{font-weight:700;font-size:18px}
.facts{list-style:none;padding:0;margin:4px 0 8px;font-size:13px;color:var(--muted)}
.facts .bad{color:var(--bad);font-weight:600}.facts .ok{color:var(--ok)}
.pic svg{max-width:100%;height:auto;display:block}
.pic{cursor:zoom-in}
#zoom{position:fixed;inset:0;background:var(--bg);z-index:10;overflow:auto;padding:max(3vw,16px);cursor:zoom-out}
#zoom svg{display:block;margin:0 auto;width:auto;height:auto;max-width:none;min-width:min(100%,900px)}
#zoom .bar{position:sticky;top:0;display:flex;justify-content:space-between;gap:12px;background:var(--bg);padding-bottom:8px;font-weight:600}
pre{font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
.err{color:var(--bad)}.undone{color:var(--bad);font-size:12px}
@media(max-width:1000px){.cells{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.cells{grid-template-columns:minmax(0,1fr)}}
</style></head><body>
<header class="band"><h1>Stress gallery: ${flagged.length} of ${rows.length * (rows[0] ? rows[0].cells.length : 0)} drawings have a fault</h1>
<p class="lede">Each of Trace's own layout rules, in a small diagram drawn at growing crowding: 4, 8 and 12 of what the rule deals with, after three mixed diagrams that use every feature at once and grow as a whole. A rule degrades gracefully when the drawing grows and bends more as it fills but no fault appears at any level. A cell with a fault is marked in red. The counts catch only the hard faults (a link through a box, links on top of each other, a crossed label, a box outside its zone, a link leaving a box on a zone border; a link running a few pixels from a border is reported, not counted); crowding that reads badly without breaking one of them (links bunched against one box, a bus climbing over a zone, labels far from their links) shows only in the pictures, so look at the last column of each row.</p>
<div class="scroll"><table><tr><th>Scenario</th>${levels}</tr>
${summary}</table></div></header>
${rows.map(section).join('\n')}
<div id="zoom" hidden><div class="bar"><span id="ztitle"></span><span>click or Esc to close</span></div><div id="zpic"></div></div>
<script>
{
  const z = document.getElementById('zoom'), zp = document.getElementById('zpic'), zt = document.getElementById('ztitle');
  const close = () => { z.hidden = true; zp.textContent = ''; };
  document.addEventListener('click', ev => {
    const pic = ev.target.closest('.pic');
    if (pic && z.hidden) {
      const svg = pic.querySelector('svg'); if (!svg) return;
      const c = svg.cloneNode(true), w = parseFloat(svg.getAttribute('width')) || svg.viewBox.baseVal.width;
      // twice its size, or as wide as the window when that is more
      c.setAttribute('width', String(Math.max(2 * w, Math.min(window.innerWidth - 48, 3 * w))));
      c.removeAttribute('height');
      const fig = pic.closest('figure'), sec = pic.closest('section');
      zt.textContent = (sec ? sec.querySelector('h2').textContent : '') + (fig ? ' · ' + fig.querySelector('figcaption').textContent : '');
      zp.textContent = ''; zp.appendChild(c); z.hidden = false; z.scrollTop = 0;
    } else if (!z.hidden && ev.target.closest('#zoom')) close();
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); });
}
</script>
</body></html>
`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`${out}: ${rows.length} scenarios, ${flagged.length} drawings with a fault`);
  if (failed) process.exit(1);
})();
