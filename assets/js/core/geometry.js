/**
 * Geometry helpers for interactive editing (pure, DOM-free).
 */

/**
 * Snap block `index` placed at lower-left (x, y) to edges of the other blocks.
 * Candidates align or abut each side; the nearest within `tolerance` (world units) wins per axis.
 * Returns the snapped position and the guide lines (world coordinates) that caused the snap.
 */
export function snapPosition(positions, index, x, y, tolerance) {
  const [, , w, h] = positions[index];
  const best = { x: [tolerance, x, null], y: [tolerance, y, null] };
  positions.forEach((r, j) => {
    if (j === index) return;
    // [candidate lower-left coordinate, edge that the guide line marks]
    const xs = [[r[0], r[0]], [r[0] + r[2], r[0] + r[2]], [r[0] - w, r[0]], [r[0] + r[2] - w, r[0] + r[2]]];
    const ys = [[r[1], r[1]], [r[1] + r[3], r[1] + r[3]], [r[1] - h, r[1]], [r[1] + r[3] - h, r[1] + r[3]]];
    for (const [c, g] of xs) if (Math.abs(c - x) < best.x[0]) best.x = [Math.abs(c - x), c, g];
    for (const [c, g] of ys) if (Math.abs(c - y) < best.y[0]) best.y = [Math.abs(c - y), c, g];
  });
  return { x: best.x[1], y: best.y[1], guides: { x: best.x[2], y: best.y[2] } };
}

/**
 * Camera { cx, cy, scale } that fits all blocks and pins into a width x height viewport,
 * using `fill` of the available space (the rest is margin).
 */
export function fitCamera(positions, pins, width, height, fill = 0.8) {
  const pts = positions.flatMap(r => [[r[0], r[1]], [r[0] + r[2], r[1] + r[3]]])
    .concat(pins.filter(p => !(p[0] === -1 && p[1] === -1)));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = fill * Math.min(width / Math.max(x1 - x0, 1e-9), height / Math.max(y1 - y0, 1e-9));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale };
}

/** Index of the topmost block containing world point (x, y), or -1. */
export function hitTest(positions, x, y) {
  for (let i = positions.length - 1; i >= 0; i--) {
    const r = positions[i];
    if (x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]) return i;
  }
  return -1;
}
