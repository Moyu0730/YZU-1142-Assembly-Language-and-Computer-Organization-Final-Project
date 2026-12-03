/**
 * FloorSet scoring engine (DOM-free).
 *
 * A line-by-line port of the scoring logic in IntelLabs/FloorSet
 * iccad2026contest/iccad2026_evaluate.py: evaluate_solution, compute_cost,
 * compute_total_score and the boundary / grouping / MIB checks.
 *
 * Exposed as window.FloorSetEngine in the browser and via module.exports in Node (tests).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FloorSetEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const P = { ALPHA: 0.5, BETA: 2.0, GAMMA: 0.3, M: 10.0, TOL: 0.01 };
  const num = v => Number(v);

  function parseCase(o) {
    for (const k of ['area_targets', 'b2b_connectivity', 'p2b_connectivity', 'pins_pos', 'constraints'])
      if (!Array.isArray(o[k])) throw new Error(`測資缺少欄位 "${k}"`);
    const n = Number.isInteger(o.block_count) ? o.block_count : o.area_targets.filter(a => num(a) !== -1).length;
    if (n <= 0 || o.area_targets.length < n || o.constraints.length < n) throw new Error('block_count 與 area_targets / constraints 長度不符');
    const area = o.area_targets.slice(0, n).map(num);
    const cons = o.constraints.slice(0, n).map(r => [0, 1, 2, 3, 4].map(c => num(r[c] ?? 0)));
    const edges = (a, cols) => a.filter(e => Array.isArray(e) && num(e[0]) !== -1).map(e => cols.map(c => num(e[c])));
    const b2b = edges(o.b2b_connectivity, [0, 1, 2]);
    const p2b = edges(o.p2b_connectivity, [0, 1, 2]);
    const pins = o.pins_pos.map(p => [num(p[0]), num(p[1])]);
    const rect = r => Array.isArray(r) && r.length >= 4 ? r.slice(0, 4).map(num) : [-1, -1, -1, -1];
    const tpos = Array.isArray(o.target_positions) ? Array.from({ length: n }, (_, i) => rect(o.target_positions[i])) : null;
    const gt = Array.isArray(o.ground_truth) && o.ground_truth.length >= n ? o.ground_truth.slice(0, n).map(rect) : null;
    const tc = { n, area, cons, b2b, p2b, pins, tpos, gt, base: null, name: o.name || (o.test_id != null ? `test_id ${o.test_id}` : '') };
    // Baseline priority follows _extract_baseline: stored metrics > ground-truth recompute.
    let hpwl = null, bArea = null;
    if (gt) { const m = metrics(tc, gt); hpwl = [m.hpwlInt, m.hpwlExt]; bArea = m.bbox.area; }
    if (Array.isArray(o.metrics) && o.metrics.length >= 8) {
      const m = o.metrics.map(num), L = m.length;
      if (m[0] > 0) bArea = m[0];
      hpwl = [m[L - 2] > 0 ? m[L - 2] : hpwl?.[0], m[L - 1] >= 0 ? m[L - 1] : hpwl?.[1]];
    }
    if (hpwl && hpwl[0] != null && hpwl[1] != null) tc.base = { hpwl: hpwl[0] + hpwl[1], area: bArea };
    if (o.hpwl_baseline != null) tc.base = { ...(tc.base || {}), hpwl: num(o.hpwl_baseline) };
    if (o.area_baseline != null) tc.base = { ...(tc.base || {}), area: num(o.area_baseline) };
    return tc;
  }

  function parseSolution(o, n) {
    let pos = Array.isArray(o) ? o : o.positions;
    if (!pos && Array.isArray(o.solutions)) {
      const s = o.solutions.find(s => s.block_count === n) || o.solutions[0];
      pos = s && s.positions;
    }
    if (!Array.isArray(pos)) throw new Error('解答需包含 "positions": [[x,y,w,h], ...]');
    if (n != null && pos.length !== n) throw new Error(`解答有 ${pos.length} 個區塊，但測資有 ${n} 個`);
    return pos.map((p, i) => {
      const r = (p || []).slice(0, 4).map(num);
      if (r.length < 4 || r.some(v => !Number.isFinite(v))) throw new Error(`positions[${i}] 不是 4 個數字`);
      return r;
    });
  }

  const isFixed = (tc, i) => tc.cons[i][0] !== 0;
  const isPre = (tc, i) => tc.cons[i][1] !== 0;
  const cx = r => r[0] + r[2] / 2, cy = r => r[1] + r[3] / 2;

  function metrics(tc, pos) {
    let hpwlInt = 0, hpwlExt = 0;
    for (const [i, j, w] of tc.b2b) if (i < pos.length && j < pos.length)
      hpwlInt += w * (Math.abs(cx(pos[i]) - cx(pos[j])) + Math.abs(cy(pos[i]) - cy(pos[j])));
    for (const [p, b, w] of tc.p2b) if (b < pos.length && p < tc.pins.length)
      hpwlExt += w * (Math.abs(tc.pins[p][0] - cx(pos[b])) + Math.abs(tc.pins[p][1] - cy(pos[b])));
    const x0 = Math.min(...pos.map(r => r[0])), y0 = Math.min(...pos.map(r => r[1]));
    const x1 = Math.max(...pos.map(r => r[0] + r[2])), y1 = Math.max(...pos.map(r => r[1] + r[3]));
    return { hpwlInt, hpwlExt, bbox: { x0, y0, x1, y1, area: (x1 - x0) * (y1 - y0) } };
  }

  function groups(col, tc) {
    const max = Math.max(0, ...tc.cons.map(c => c[col]));
    const out = [];
    for (let g = 1; g <= max; g++) {
      const members = [];
      tc.cons.forEach((c, i) => { if (c[col] === g) members.push(i); });
      if (members.length) out.push({ id: g, members });
    }
    return out;
  }

  // Shapely unary_union semantics: rectangles join iff they overlap or share an edge of non-zero length (corner-only touch does not join).
  function joined(a, b) {
    const ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
    const oy = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
    return ox >= 0 && oy >= 0 && (ox > 0 || oy > 0);
  }

  function components(ids, pos) {
    const par = new Map(ids.map(i => [i, i]));
    const find = i => par.get(i) === i ? i : (par.set(i, find(par.get(i))), par.get(i));
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++)
      if (joined(pos[ids[a]], pos[ids[b]])) par.set(find(ids[a]), find(ids[b]));
    const comps = new Map();
    ids.forEach(i => { const r = find(i); comps.set(r, [...(comps.get(r) || []), i]); });
    return [...comps.values()];
  }

  function evaluate(tc, pos, runtimeFactor = 1, baseOverride) {
    const n = tc.n, m = metrics(tc, pos);
    const hpwl = m.hpwlInt + m.hpwlExt;
    const base = baseOverride || tc.base || {};
    const hpwlBase = base.hpwl ?? hpwl, areaBase = base.area ?? m.bbox.area; // evaluator default: gap = 0
    const hpwlGap = (hpwl - hpwlBase) / Math.max(hpwlBase, 1e-6);
    const areaGap = (m.bbox.area - areaBase) / Math.max(areaBase, 1e-6);

    // Hard constraints
    const overlaps = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = pos[i], b = pos[j];
      const ox = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]));
      const oy = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
      if (ox > 1e-6 && oy > 1e-6) overlaps.push([i, j]);
    }
    const areaViol = [];
    for (let i = 0; i < n; i++) {
      if (isFixed(tc, i) || isPre(tc, i) || tc.area[i] === -1 || !(tc.area[i] > 0)) continue;
      const err = Math.abs(pos[i][2] * pos[i][3] - tc.area[i]) / tc.area[i];
      if (err > P.TOL) areaViol.push({ i, err });
    }
    const dimViol = [];
    if (tc.tpos) for (let i = 0; i < n; i++) {
      if (!isFixed(tc, i) && !isPre(tc, i)) continue;
      const [px, py, pw, ph] = pos[i], [tx, ty, tw, th] = tc.tpos[i];
      if (Math.abs(pw - tw) > 1e-4 || Math.abs(ph - th) > 1e-4) dimViol.push({ i, why: 'w,h' });
      else if (isPre(tc, i) && (Math.abs(px - tx) > 1e-4 || Math.abs(py - ty) > 1e-4)) dimViol.push({ i, why: 'x,y' });
    }
    const feasible = !overlaps.length && !areaViol.length && !dimViol.length;

    // Soft constraints
    const mib = groups(2, tc).map(g => {
      const shapes = new Set(g.members.map(i => `${Math.round(pos[i][2] * 1e4) / 1e4}x${Math.round(pos[i][3] * 1e4) / 1e4}`));
      return { ...g, shapes: shapes.size, v: shapes.size - 1 };
    });
    const cluster = groups(3, tc).map(g => {
      const comps = components(g.members, pos);
      return { ...g, comps: comps.length, v: comps.length - 1 };
    });
    const E = 1e-6, bb = m.bbox, bnd = [];
    for (let i = 0; i < n; i++) {
      const code = tc.cons[i][4];
      if (!code) continue;
      const [x, y, w, h] = pos[i];
      const touch = { 1: Math.abs(x - bb.x0) < E, 2: Math.abs(x + w - bb.x1) < E, 4: Math.abs(y + h - bb.y1) < E, 8: Math.abs(y - bb.y0) < E };
      bnd.push({ i, code, touch, ok: [1, 2, 4, 8].every(b => !(code & b) || touch[b]) });
    }
    const Vb = bnd.filter(b => !b.ok).length;
    const Vg = cluster.reduce((s, g) => s + g.v, 0);
    const Vm = mib.reduce((s, g) => s + g.v, 0);
    const Nsoft = bnd.length + cluster.reduce((s, g) => s + g.members.length - 1, 0) + mib.reduce((s, g) => s + g.members.length - 1, 0);
    const Vrel = (Vb + Vg + Vm) / Math.max(Nsoft, 1);

    const quality = 1 + P.ALPHA * (Math.max(0, hpwlGap) + Math.max(0, areaGap));
    const violF = Math.exp(P.BETA * Vrel);
    const rtAdj = Math.max(0.7, Math.pow(Math.max(0.01, runtimeFactor), P.GAMMA));
    const cost = feasible ? Math.min(quality * violF * rtAdj, P.M - 1e-6) : P.M;
    return { ...m, hpwl, hpwlBase, areaBase, hasBase: { hpwl: base.hpwl != null, area: base.area != null }, hpwlGap, areaGap,
      overlaps, areaViol, dimViol, feasible, mib, cluster, bnd, Vb, Vg, Vm, Nsoft, Vrel, quality, violF, rtAdj, runtimeFactor, cost };
  }

  // Total-score weight of an n-block case among the 100 cases (n = 21..120).
  function caseWeight(n) {
    let z = 0;
    for (let j = 21; j <= 120; j++) z += Math.exp(j / 12);
    return Math.exp(n / 12) / z;
  }

  // Shelf packing preview (NOT a solution): preplaced at target, fixed at target size, soft as squares.
  function previewLayout(tc) {
    const has = i => tc.tpos && tc.tpos[i][2] !== -1 && tc.tpos[i][3] !== -1;
    const pos = new Array(tc.n), walls = [];
    for (let i = 0; i < tc.n; i++) if (isPre(tc, i) && has(i) && tc.tpos[i][0] !== -1) { pos[i] = tc.tpos[i].slice(); walls.push(pos[i]); }
    const dims = i => (isFixed(tc, i) || isPre(tc, i)) && has(i) ? [tc.tpos[i][2], tc.tpos[i][3]] : Array(2).fill(Math.sqrt(Math.max(tc.area[i], 1e-9)));
    const rest = [...Array(tc.n).keys()].filter(i => !pos[i]).sort((a, b) => dims(b)[1] - dims(a)[1]);
    const W = Math.sqrt(tc.area.reduce((s, a) => s + Math.max(a, 0), 0)) * 1.3;
    let x = 0, y = 0, rowH = 0;
    for (const i of rest) {
      const [w, h] = dims(i);
      for (;;) {
        if (x > 0 && x + w > W) { x = 0; y += rowH; rowH = 0; }
        const hit = walls.find(r => x < r[0] + r[2] && r[0] < x + w && y < r[1] + r[3] && r[1] < y + h);
        if (!hit) break;
        x = hit[0] + hit[2];
      }
      pos[i] = [x, y, w, h]; x += w; rowH = Math.max(rowH, h);
    }
    return pos;
  }

  // Built-in sample: an 11-block, 100x80 optimal-by-construction layout.
  function sampleCase() {
    const gt = [[0,0,20,30],[20,0,20,30],[40,0,30,30],[70,0,30,20],[70,20,30,20],[0,30,20,50],[20,30,20,25],[20,55,20,25],[40,30,30,25],[40,55,30,25],[70,40,30,40]];
    const constraints = [[0,0,1,0,0],[0,0,1,0,0],[0,1,0,0,0],[0,0,0,0,10],[1,0,0,0,2],[0,0,0,0,5],[0,0,2,1,0],[0,0,2,1,0],[0,0,0,1,0],[0,0,0,2,0],[0,0,0,2,6]];
    const o = {
      name: 'sample (11 blocks)', block_count: gt.length,
      area_targets: gt.map(r => r[2] * r[3]),
      b2b_connectivity: [[0,1,2],[1,2,1],[2,8,1],[6,7,3],[7,8,1],[8,9,2],[9,10,2],[3,4,1],[4,10,1],[5,6,2],[0,5,1],[2,3,1]],
      p2b_connectivity: [[0,0,1],[1,5,2],[2,9,1],[3,3,1],[4,10,2],[5,1,1],[6,10,1]],
      pins_pos: [[0,15],[0,60],[50,80],[100,10],[100,70],[30,0],[85,80]],
      constraints,
      target_positions: gt.map((r, i) => constraints[i][1] ? r.slice() : constraints[i][0] ? [-1, -1, r[2], r[3]] : [-1, -1, -1, -1]),
      ground_truth: gt,
    };
    const b = parseCase(o).base;
    return { ...o, hpwl_baseline: b.hpwl, area_baseline: b.area };
  }

  return { P, parseCase, parseSolution, isFixed, isPre, cx, cy, metrics, groups, evaluate, caseWeight, previewLayout, sampleCase };
});
