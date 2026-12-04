import { iconSvg, loadIcons, measureText, withIcon } from './assets.mjs';
import { richMeasure } from './text.mjs';
import { TRACE_VERSION, tuneLayout, withTuned, withoutTuned } from './tuned.mjs';
import { parse } from './parse.mjs';
import { FONT_NAME, FONT_NOTE, layoutNotes } from './size.mjs';
import { layoutSequence } from './sequence.mjs';
import { labelBox, onOwnLink } from './labels.mjs';
import { layout } from './layout.mjs';
import { isTree } from './tidy/centreParents.mjs';
import { frameOfItem } from './zones.mjs';
import { anyCross, simplifyPts } from './geometry.mjs';
import { HAND_FONTS, PALETTE, diagramCSS, standaloneCSS } from './style.mjs';
import { measureHead } from './sheet.mjs';
import { render } from './render.mjs';
import { embedFonts, fontFaceCSS, fontFaces } from './fonts.mjs';
import { drawingCost, drawingFaults, placementHinted } from './score.mjs';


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

export { compile };
