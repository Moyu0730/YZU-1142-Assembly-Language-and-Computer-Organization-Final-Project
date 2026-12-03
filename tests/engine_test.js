/**
 * Regression tests for assets/js/engine.js (expected values derived from iccad2026_evaluate.py).
 * Run: node tests/engine_test.js
 */
const assert = require('assert');
const E = require('../assets/js/engine.js');
const o = E.sampleCase(), tc = E.parseCase(o);
// ground truth scores exactly baseline, no violations
let r = E.evaluate(tc, tc.gt);
assert(r.feasible && r.Vb === 0 && r.Vg === 0 && r.Vm === 0 && Math.abs(r.cost - 1) < 1e-12, 'gt');
assert.strictEqual(r.Nsoft, 4 + (3 - 1) + (2 - 1) + (2 - 1) + (2 - 1));
// preview must be feasible (preplaced kept, no overlaps, areas exact)
r = E.evaluate(tc, E.previewLayout(tc));
assert(r.feasible, 'preview feasible ' + JSON.stringify([r.overlaps, r.areaViol, r.dimViol]));
assert(r.hpwlGap > 0 && r.areaGap > 0 && r.cost > 1);
// violations
const p = tc.gt.map(x => x.slice());
p[1] = [20, 0, 20, 31];                   // area +3.3% -> hard
r = E.evaluate(tc, p); assert(!r.feasible && r.areaViol.length === 1 && r.cost === 10);
const q = tc.gt.map(x => x.slice());
q[2] = [41, 0, 30, 30];                   // preplaced moved -> dim viol + overlap with b3
r = E.evaluate(tc, q); assert(r.dimViol[0].why === 'x,y' && r.overlaps.length === 2);
const m = tc.gt.map(x => x.slice());
m[0] = [-300, 300, 30, 20];               // MIB group 1: #0 reshaped (area kept 600) and moved clear of others
r = E.evaluate(tc, m); assert(r.feasible && r.mib[0].shapes === 2 && r.Vm === 1, 'mib');
// grouping: corner-only touch must NOT join, edge share must join
const g = tc.gt.map(x => x.slice());
g[8] = [500, 500, 30, 25]; // cluster 1 = {6,7,8}: 8 detached -> 2 comps
r = E.evaluate(tc, g); assert(r.cluster[0].comps === 2 && r.Vg === 1);
g[8] = [40, 80, 30, 25];  // touches #7 (20..40, 55..80) only at corner (40,80)
r = E.evaluate(tc, g); assert(r.cluster[0].comps === 2, 'corner touch');
// cost formula: gaps + runtime
const c = E.evaluate(tc, tc.gt, 2, { hpwl: tc.base.hpwl / 1.1, area: tc.base.area });
assert(Math.abs(c.cost - (1 + 0.5 * 0.1) * Math.pow(2, 0.3)) < 1e-9);
assert(Math.abs(E.evaluate(tc, tc.gt, 0.01).cost - 0.7) < 1e-12);
// weights sum to 1
let s = 0; for (let n = 21; n <= 120; n++) s += E.caseWeight(n); assert(Math.abs(s - 1) < 1e-12);
// solution parsing variants
assert.strictEqual(E.parseSolution({solutions:[{block_count:3,positions:[]},{block_count:11,positions:tc.gt}]}, 11).length, 11);
assert.throws(() => E.parseSolution({positions: [[1,2,3]]}, 1));
console.log('all checks passed; preview cost', r.cost.toFixed(4), 'weight n=120', (E.caseWeight(120)*100).toFixed(2)+'%');
