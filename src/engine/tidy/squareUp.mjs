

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
export { squareUp };
