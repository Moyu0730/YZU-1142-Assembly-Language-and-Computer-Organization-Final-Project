/**
 * Tests for the editing layer: FloorplanModel, commands / undo, and snapping.
 * Run: npm test
 */
import assert from 'node:assert';
import { sampleCase } from '../assets/js/core/engine.js';
import { FloorplanModel } from '../assets/js/core/floorplan_model.js';
import { CommandHistory, MoveBlockCommand, ResetLayoutCommand } from '../assets/js/core/commands.js';
import { snapPosition, hitTest } from '../assets/js/core/geometry.js';

const model = new FloorplanModel();
const events = [];
model.on('change', e => events.push(e.type));
model.loadCase(sampleCase());
assert.strictEqual(model.activeKey, 'gt');
assert.deepStrictEqual(model.availableLayouts, ['gt', 'preview']);
assert(model.result.feasible && Math.abs(model.result.cost - 1) < 1e-12);
assert(!model.isMovable(2) && model.isMovable(0), 'preplaced #2 is pinned');

// Moving #1 onto #2 makes the layout infeasible; undo restores it.
const history = new CommandHistory();
const from = model.positions[1].slice();
history.execute(new MoveBlockCommand(model, 'gt', 1, from, [45, 0, 20, 30]));
assert(model.isEdited() && !model.result.feasible && model.result.cost === 10);
history.undo();
assert(!model.isEdited() && model.result.feasible && !history.canUndo);

// Reset is undoable as well.
model.setRect('gt', 0, [-50, 0, 20, 30]);
history.execute(new ResetLayoutCommand(model, 'gt'));
assert(!model.isEdited());
history.undo();
assert.deepStrictEqual(model.positions[0], [-50, 0, 20, 30]);

// Undo switches back to the layout the command belongs to.
const move = new MoveBlockCommand(model, 'preview', 0, model.layouts.preview[0], [999, 999, ...model.layouts.preview[0].slice(2)]);
history.execute(move);
model.setActiveLayout('gt');
history.undo();
assert.strictEqual(model.activeKey, 'preview');

// Solutions must match block_count.
assert.throws(() => model.loadSolution({ positions: [[0, 0, 1, 1]] }));
model.loadSolution({ positions: sampleCase().ground_truth });
assert.strictEqual(model.activeKey, 'sol');
assert(events.includes('case') && events.includes('layout'));

// Snapping: #1 (20x30) dropped 0.3 to the right of #0's right edge snaps flush to x = 20.
const gt = sampleCase().ground_truth;
const snapped = snapPosition(gt, 1, 20.3, 0.2, 1);
assert.strictEqual(snapped.x, 20);
assert.strictEqual(snapped.y, 0);
assert.strictEqual(snapped.guides.x, 20);
assert.strictEqual(snapPosition(gt, 1, 25, 5, 1).guides.x, null, 'nothing within tolerance');
assert.strictEqual(hitTest(gt, 45, 10), 2);
assert.strictEqual(hitTest(gt, -5, -5), -1);

console.log('editing tests passed');
