/**
 * ViewState: UI-only state (camera, hover / selection, highlighted group,
 * snap guides, colouring mode, visible layers, expanded sections).
 * Kept apart from FloorplanModel so scoring never depends on presentation.
 * Emits 'change' with the patch that was applied.
 */
import { Observable } from './observable.js';

export class ViewState extends Observable {
  camera = { cx: 0, cy: 0, scale: 1 };
  hover = -1;
  selected = -1;
  group = null;      // [constraint column, group id] highlighted from the score panel
  guides = null;     // { x, y } snap guide lines in world coordinates while dragging
  colorMode = 'type';
  layers = { labels: true, pins: true, bbox: true, boundary: true, b2b: false, p2b: false };
  openSections = new Set(['cost']);

  /** Block whose nets are shown: the selected one, otherwise the hovered one. */
  get focus() { return this.selected >= 0 ? this.selected : this.hover; }

  set(patch) {
    Object.assign(this, patch);
    this.emit('change', patch);
  }

  reset() {
    this.set({ hover: -1, selected: -1, group: null, guides: null });
  }
}
