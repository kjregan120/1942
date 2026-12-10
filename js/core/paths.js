import { W } from './config.js';

// Flight paths as control points in world units (y up). Enemies follow them by distance travelled.
// Each is smoothed with a Catmull-Rom spline. A 3D renderer can use the same curves unchanged.
const RAW = {
  swoop: [[18, 178], [18, 130], [24, 95], [42, 72], [64, 74], [78, 96], [82, 130], [86, 178]],
  hook: [[30, 178], [30, 110], [34, 70], [50, 50], [72, 58], [80, 90], [60, 120], [20, 135], [-15, 140]],
  zig: [[15, 178], [80, 140], [20, 105], [80, 70], [30, 35], [50, -15]],
  loop: [[50, 178], [50, 110], [56, 84], [72, 76], [80, 92], [70, 110], [50, 104], [42, 80], [40, 40], [38, -15]],
  cross: [[-12, 140], [30, 128], [70, 118], [112, 106]],
  dive: [[22, 178], [22, 60], [30, 30], [50, 24], [70, 30], [78, 60], [78, 178]],
  sweep: [[10, 178], [14, 120], [30, 70], [60, 40], [112, 30]],
};

const cache = new Map();

function build(points) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(i + 2, n - 1)];
    for (let s = 0; s < 16; s++) {
      const t = s / 16, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[n - 1]);
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  return { pts: out, cum, len: cum[cum.length - 1] };
}

export function getPath(name, mirror) {
  const key = name + (mirror ? '~' : '');
  let p = cache.get(key);
  if (!p) {
    const raw = RAW[name];
    if (!raw) throw new Error('Unknown path ' + name);
    p = build(mirror ? raw.map(([x, y]) => [W - x, y]) : raw);
    cache.set(key, p);
  }
  return p;
}

// Position and direction at distance d along the path, or null once past the end.
export function pathAt(p, d) {
  if (d < 0 || d > p.len) return null;
  let lo = 0, hi = p.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (p.cum[m] <= d) lo = m; else hi = m;
  }
  const seg = p.cum[hi] - p.cum[lo] || 1;
  const u = (d - p.cum[lo]) / seg;
  const a = p.pts[lo], b = p.pts[hi];
  return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, dx: b[0] - a[0], dy: b[1] - a[1] };
}

export const PATH_NAMES = Object.keys(RAW);
