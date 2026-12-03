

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
export { elkLayout, endOnBorder };
