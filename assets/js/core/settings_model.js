/**
 * SettingsModel - user preferences (Observer + injected storage).
 *
 * Values are validated against DEFAULT_SETTINGS (same type, theme from THEMES),
 * persisted through a Storage-like object ({ getItem, setItem }), and every
 * change emits 'change' with the applied patch. The storage is injected so the
 * model stays DOM-free and testable in Node.
 */
import { Observable } from './observable.js';

export const STORAGE_KEY = 'floorset.settings';

export const THEMES = {
  light: '淺色',
  dark: '深色',
  navy: '深藍',
};

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'light',
  texScale: 1,        // formula size multiplier
  decimals: 4,        // decimal places in the score panel
  snap: true,         // snap dragged blocks to neighbouring edges
  snapDistance: 8,    // px on screen
  netOpacity: 0.35,   // opacity of nets drawn when no block is focused
  showAxes: true,     // origin axes on the canvas
  tooltips: true,     // block tooltip on hover
});

const isValid = (key, value) => key in DEFAULT_SETTINGS
  && typeof value === typeof DEFAULT_SETTINGS[key]
  && (typeof value !== 'number' || Number.isFinite(value))
  && (key !== 'theme' || value in THEMES);

export class SettingsModel extends Observable {
  #storage;
  #defaults;
  values;

  /**
   * @param {{ getItem(k: string): string | null, setItem(k: string, v: string): void } | null} storage
   * @param {{ prefersDark?: boolean }} options  system preference used when no theme was saved
   */
  constructor(storage, { prefersDark = false } = {}) {
    super();
    this.#storage = storage;
    this.#defaults = { ...DEFAULT_SETTINGS, theme: prefersDark ? 'dark' : 'light' };
    this.values = { ...this.#defaults, ...this.#load() };
  }

  get(key) { return this.values[key]; }

  /** Apply a partial update; invalid keys or values are ignored. */
  set(patch) {
    const applied = Object.fromEntries(Object.entries(patch).filter(([k, v]) => isValid(k, v) && this.values[k] !== v));
    if (!Object.keys(applied).length) return;
    Object.assign(this.values, applied);
    this.#save();
    this.emit('change', applied);
  }

  reset() {
    const changed = Object.fromEntries(Object.entries(this.#defaults).filter(([k, v]) => this.values[k] !== v));
    this.values = { ...this.#defaults };
    this.#save();
    this.emit('change', changed);
  }

  #load() {
    try {
      const saved = JSON.parse(this.#storage?.getItem(STORAGE_KEY) || '{}');
      return Object.fromEntries(Object.entries(saved).filter(([k, v]) => isValid(k, v)));
    } catch {
      return {};   // unreadable or blocked storage: fall back to defaults
    }
  }

  #save() {
    try { this.#storage?.setItem(STORAGE_KEY, JSON.stringify(this.values)); } catch { /* storage full or blocked */ }
  }
}
