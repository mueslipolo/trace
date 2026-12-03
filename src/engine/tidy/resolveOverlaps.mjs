import { rerouteBlocked } from '../router.mjs';
import { overlapSeg } from '../geometry.mjs';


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
export { resolveOverlaps };
