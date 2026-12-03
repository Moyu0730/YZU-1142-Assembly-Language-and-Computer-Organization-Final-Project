/**
 * FloorplanModel (MVC: Model).
 *
 * Owns the loaded testcase, the candidate layouts (uploaded solution,
 * ground truth, preview) with their pristine copies, and the scoring
 * parameters. Every mutation re-evaluates the active layout and emits
 * a 'change' event: { type: 'case' | 'layout' | 'params', refit?: boolean }.
 */
import { Observable } from './observable.js';
import { parseCase, parseSolution, evaluate, previewLayout, isPre } from './engine.js';

export const LAYOUTS = {
  sol: { label: '解答', description: '上傳的解答' },
  gt: { label: '參考解', description: '測資內附的 ground_truth' },
  preview: { label: '示意排列', description: 'Shelf packing：只用來看區塊大小與約束，不是解答' },
};

export const cloneLayout = pos => pos.map(rect => rect.slice());

export class FloorplanModel extends Observable {
  testcase = null;
  layouts = {};
  #originals = {};
  activeKey = 'preview';
  params = { runtime: 1, median: 1, baseline: null };
  result = null;

  // ---- loading ----
  loadCase(json) {
    const tc = parseCase(json);
    this.testcase = tc;
    this.layouts = {};
    this.#originals = {};
    this.params.baseline = null;
    if (Array.isArray(json.positions)) this.#install('sol', parseSolution(json, tc.n));
    if (tc.gt) this.#install('gt', tc.gt);
    this.#install('preview', previewLayout(tc));
    this.activeKey = this.layouts.sol ? 'sol' : tc.gt ? 'gt' : 'preview';
    this.#commit('case');
  }

  loadSolution(json) {
    if (!this.testcase) throw new Error('請先上傳測資');
    this.#install('sol', parseSolution(json, this.testcase.n));
    this.activeKey = 'sol';
    this.#commit('layout', true);
  }

  // ---- queries ----
  get positions() { return this.layouts[this.activeKey]; }
  get availableLayouts() { return Object.keys(LAYOUTS).filter(key => this.layouts[key]); }
  get baseline() { return this.params.baseline ?? this.testcase?.base ?? null; }
  isMovable(i) { return !isPre(this.testcase, i); }
  originalOf(key) { return cloneLayout(this.#originals[key]); }
  isEdited(key = this.activeKey) {
    const orig = this.#originals[key];
    return this.layouts[key].some((rect, i) => rect.some((v, d) => v !== orig[i][d]));
  }

  // ---- mutations (used directly for live drag preview, and by commands) ----
  setActiveLayout(key) {
    if (key === this.activeKey || !this.layouts[key]) return;
    this.activeKey = key;
    this.#commit('layout', true);
  }

  setRect(key, index, rect) {
    this.layouts[key][index] = rect.slice();
    this.#commit('layout');
  }

  replaceLayout(key, pos) {
    this.layouts[key] = cloneLayout(pos);
    this.#commit('layout');
  }

  setRuntime(runtime, median) {
    this.params.runtime = runtime > 0 ? runtime : 1;
    this.params.median = median > 0 ? median : 1;
    this.#commit('params');
  }

  /** Override one baseline value; null removes the override for that key. */
  setBaseline(key, value) {
    const next = { ...(this.baseline || {}) };
    if (value == null) delete next[key]; else next[key] = value;
    this.params.baseline = next;
    this.#commit('params');
  }

  // ---- internals ----
  #install(key, pos) {
    this.#originals[key] = cloneLayout(pos);
    this.layouts[key] = cloneLayout(pos);
  }

  #commit(type, refit = false) {
    const { runtime, median } = this.params;
    this.result = evaluate(this.testcase, this.positions, runtime / Math.max(median, 0.01), this.params.baseline);
    this.emit('change', { type, refit });
  }
}
