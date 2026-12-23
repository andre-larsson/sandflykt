// The ground as a height profile along x, one per sand state.
// Monotone cubic interpolation: it never overshoots, so a slope between two
// points is never steeper than about 1.5 times the straight line.

const WEST = [
  [0, 3.4],
  [14, 3.1],
  [20, 2.8],
  [32, 3.4],
  [44, 2.9],
  [54, 2.9],
  [66, 3.5],
  [82, 3.6],
];

const EAST = [
  [130, 1.95],
  [146, 1.7],
  [154, 1.0],
  [160, 0],
  [167, -0.5],
  [172, -0.8],
  [178, -1.7],
  [188, -3.6],
  [200, -5],
];

const DUNE = {
  // A long ridge that can be walked. The bunker is under it.
  1: [
    [90, 5.6],
    [98, 8.2],
    [101, 8.6],
    [105, 8.1],
    [113, 5.9],
    [122, 3.0],
  ],
  // Blown up into a steep face. The bunker front stands clear of the sand.
  2: [
    [88, 4.0],
    [93, 7.2],
    [98, 11.2],
    [101, 12.2],
    [104, 11.4],
    [108, 7.6],
    [111, 4.3],
    [112.3, 2.7],
    [114, 2.6],
    [122, 2.35],
  ],
};

function monotone(points) {
  const n = points.length;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

const PROFILE = {
  1: monotone([...WEST, ...DUNE[1], ...EAST]),
  2: monotone([...WEST, ...DUNE[2], ...EAST]),
};

export function groundHeight(x, sand) {
  return PROFILE[sand](x);
}

// Uphill slope met when walking in direction dir (+1 east, -1 west).
// Negative means downhill.
export function slopeAhead(x, dir, sand, look) {
  return (groundHeight(x + dir * look, sand) - groundHeight(x, sand)) / look;
}

export function waterDepth(x, sand, seaLevel) {
  return Math.max(0, seaLevel - groundHeight(x, sand));
}
