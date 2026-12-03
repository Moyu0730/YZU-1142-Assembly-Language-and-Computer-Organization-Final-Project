/**
 * AppController (Facade / Mediator).
 *
 * The single entry point for user intent. Views and other controllers call
 * these methods instead of touching the model, view state or history directly,
 * so cross-cutting rules (error toasts, clearing history on load, ...) live here.
 */
import { sampleCase } from '../core/engine.js';
import { MoveBlockCommand, ResetLayoutCommand } from '../core/commands.js';
import { toast, downloadJson } from '../utils.js';

export class AppController {
  constructor(model, view, history) {
    Object.assign(this, { model, view, history });
  }

  // ---- loading ----
  loadCase(json, label) {
    this.#guard(() => {
      this.view.reset();
      this.model.loadCase(json);
      this.history.clear();
      toast(`已載入測資 ${label}（${this.model.testcase.n} 個區塊）`);
    });
  }

  loadSolution(json, label) {
    this.#guard(() => {
      this.view.reset();
      this.model.loadSolution(json);
      toast(`已載入解答 ${label}`);
    });
  }

  loadSample() { this.loadCase(sampleCase(), '範例'); }

  // ---- view ----
  setLayout(key) {
    this.view.set({ selected: -1, group: null });
    this.model.setActiveLayout(key);
  }

  select(index) {
    this.view.set({ selected: this.view.selected === index ? -1 : index, group: null });
  }

  toggleGroup(column, id) {
    const g = this.view.group, off = g && g[0] === column && g[1] === id;
    this.view.set({ group: off ? null : [column, id], selected: -1 });
  }

  clearSelection() { this.view.set({ selected: -1, group: null }); }

  // ---- editing ----
  /** Record a drag that has already been previewed on the model. */
  recordMove(key, index, from, to) {
    this.history.record(new MoveBlockCommand(this.model, key, index, from, to));
  }

  undo() { this.history.undo(); }

  resetLayout() {
    if (!this.model.isEdited()) return;
    this.history.execute(new ResetLayoutCommand(this.model, this.model.activeKey));
    toast('已重設此版圖，可用 Ctrl+Z 復原');
  }

  exportSolution() {
    const name = (this.model.testcase.name || 'testcase').replace(/[^\w-]+/g, '_');
    downloadJson(`${name}_${this.model.activeKey}_solution.json`, { positions: this.model.positions });
  }

  // ---- scoring parameters ----
  setRuntime(runtime, median) { this.model.setRuntime(runtime, median); }
  setBaseline(key, value) { this.model.setBaseline(key, value); }

  #guard(action) {
    try { action(); } catch (err) { toast(err.message, true); }
  }
}
