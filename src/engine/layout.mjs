import { richMeasure } from './text.mjs';
import { simplifySnakes } from './tidy/simplifySnakes.mjs';
import { placeLabels } from './labels.mjs';
import { rerouteBlocked } from './router.mjs';
import { reorderEnds } from './tidy/reorderEnds.mjs';
import { resolveOverlaps } from './tidy/resolveOverlaps.mjs';
import { straightenSmallJogs } from './tidy/straightenSmallJogs.mjs';
import { mergeHubs } from './tidy/mergeHubs.mjs';
import { separateParallels } from './tidy/separateParallels.mjs';
import { spreadEnds } from './tidy/spreadEnds.mjs';
import { sameSizeLines } from './tidy/sameSizeLines.mjs';
import { alignTierColumns } from './tidy/alignTierColumns.mjs';
import { spanSides } from './tidy/spanSides.mjs';
import { slideToStraighten } from './tidy/slideToStraighten.mjs';
import { uncrossSteps } from './tidy/uncrossSteps.mjs';
import { squareUp } from './tidy/squareUp.mjs';
import { fitCanvas } from './tidy/fitCanvas.mjs';
import { addJunctions } from './junctions.mjs';
import { placeOnConcentrators } from './tidy/placeOnConcentrators.mjs';
import { splitDecisions } from './tidy/splitDecisions.mjs';
import { centreParents, isTree } from './tidy/centreParents.mjs';
import { chooseLayout, foldCandidate, labelHits } from './choose-layout.mjs';
import { isDataModel } from './zones.mjs';
import { rerouteCurves } from './tidy/rerouteCurves.mjs';
import { alignJogs } from './tidy/alignJogs.mjs';
import { roomForTitles } from './tidy/roomForTitles.mjs';
import { alignTitleEdges } from './tidy/alignTitleEdges.mjs';
import { sameTitleCorners } from './tidy/sameTitleCorners.mjs';
import { alongBorders, drawingCost, drawingFaults, labelBlocked, restoreDrawing, snapshotDrawing } from './score.mjs';


// The tidy-up runs on the layout that was chosen, after the choice: it changes the number of points in a
// link without changing how it looks, and the choice is made on those counts.
// opts.off lists the automatic tidy-ups to leave out (for showing what they do): 'wrap', 'fold', 'merge', 'tidy'
async function layout(model, measure, ELK, opts) {
  measure = richMeasure(measure);
  const env = (typeof process !== 'undefined' && process.env) || {};
  const off = new Set((opts && opts.off) || []);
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
    return finish(await chooseLayout(model, measure, ELK, tidied));
  };
  // every choice below, made on a drawing (rm) and returning the chosen one; the model holds the last try
  const decide = async () => {
    let rm = await run();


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
    // an external service (a box outside every zone that only receives links, one of them at least from inside a zone)
    // stands below everything that links to it, its links running the length of the zones to reach it: it is tried at
    // the top instead (ELK's first layer, its links drawn up to it), kept when the drawing is clearer by its own cost.
    // The last choice made, so the two drawings it compares are finished ones (the zones' arrangement and the labels'
    // layers above are kept as chosen)
    if (!off.has('external') && model.frames.size) {
      const inZone = id => { for (let p = model.nodes.get(id) && model.nodes.get(id).parent; p; p = p.parent) if (p.type === 'frame') return true; return false; };
      const ext = [...model.nodes.values()].filter(n => n.parent === model.root && !n.cols && n.kind !== 'junction' && !n.span &&
        !model.edges.some(e => e.a === n.id && e.b !== n.id) && model.edges.some(e => e.b === n.id && !e.rail && inZone(e.a)));
      if (ext.length) {
        const c0 = drawingCost(rm), b0 = alongBorders(rm);
        for (const n of ext) n.layerFirst = true;
        const top = await run();
        // (nor one with more links running along a zone border: its links climbing the length of the zones to it)
        if (drawingCost(top) < c0 && alongBorders(top) <= b0) rm = top;
        else { for (const n of ext) n.layerFirst = false; rm = await run(); }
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
    if (!flowH && !off.has('upright') && [...pair.values()].some(c => c >= 2)) {
      const c0 = drawingCost(rm), keep = { across: model.partsAcross, layers: new Set(model.edges.filter(e => e.labelLayer)), first: [...model.nodes.values()].filter(n => n.layerFirst) };
      model.noUpright = true; model.partsAcross = false;
      for (const e of model.edges) e.labelLayer = false;
      for (const n of model.nodes.values()) n.layerFirst = false;
      const flat = await decide();
      if (drawingCost(flat) < c0) rm = flat;
      else {
        model.noUpright = false; model.partsAcross = keep.across;
        for (const e of model.edges) e.labelLayer = keep.layers.has(e);
        for (const n of model.nodes.values()) n.layerFirst = keep.first.includes(n);
        rm = await run();
      }
    }
  }
  // A strip that is still much wider than tall is folded: the top-level items, in the order they lie, go into
  // two or three rows (items above each other stay one column). Kept only when the finished drawing is
  // clearly better: less width, and no more tangle.
  if (!env.TRACE_NOFOLD && !off.has('fold') && rm.width / rm.height > 3.5 && rm.width > 1500 && model.frames.size) {
    const fold = await foldCandidate(model, rm, run);
    if (fold) return fold;
    rm = await run();      // the model holds the last try: draw the strip again
  }
  return rm;
}
export { layout };
