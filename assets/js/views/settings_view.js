/**
 * SettingsView - the settings dialog and the page-level effects of settings
 * (theme attribute, formula scale, number precision).
 *
 * Form controls declare the setting they edit with data-setting="<key>";
 * values are coerced from the control using the type of the default value,
 * so adding a setting only needs a default and a control in index.html.
 */
import { DEFAULT_SETTINGS } from '../core/settings_model.js';
import { numberFormat } from '../utils.js';

const OUTPUT_FORMAT = {
  snapDistance: v => `${v} px`,
  netOpacity: v => `${Math.round(v * 100)}%`,
};

export class SettingsView {
  constructor({ dialog, openButton, resetButton }, settings) {
    Object.assign(this, { dialog, settings });

    openButton.addEventListener('click', () => { this.#sync(); dialog.showModal(); });
    resetButton.addEventListener('click', () => settings.reset());
    dialog.addEventListener('click', e => {
      if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    });
    dialog.addEventListener('input', e => this.#onInput(e.target));

    settings.on('change', patch => { this.#apply(patch); this.#sync(); });
    this.#apply(settings.values);
  }

  #onInput(control) {
    const key = control.dataset.setting;
    if (!key || (control.type === 'radio' && !control.checked)) return;
    const type = typeof DEFAULT_SETTINGS[key];
    const value = type === 'boolean' ? control.checked : type === 'number' ? Number(control.value) : control.value;
    this.settings.set({ [key]: value });
  }

  /** Reflect current values in every control and value label. */
  #sync() {
    const { values } = this.settings;
    this.dialog.querySelectorAll('[data-setting]').forEach(control => {
      const v = values[control.dataset.setting];
      if (control.type === 'checkbox') control.checked = v;
      else if (control.type === 'radio') control.checked = control.value === String(v);
      else control.value = String(v);
    });
    this.dialog.querySelectorAll('[data-output]').forEach(out => {
      const key = out.dataset.output;
      out.textContent = (OUTPUT_FORMAT[key] || String)(values[key]);
    });
  }

  /** Page-wide effects; views that draw or format numbers re-render on the same event. */
  #apply(patch) {
    const root = document.documentElement;
    if ('theme' in patch) root.dataset.theme = patch.theme;
    if ('texScale' in patch) root.style.setProperty('--tex-scale', patch.texScale);
    if ('decimals' in patch) numberFormat.decimals = patch.decimals;
  }
}
