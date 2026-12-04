import { el, r1 } from './svg-util.mjs';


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
export { sketchShapes };
