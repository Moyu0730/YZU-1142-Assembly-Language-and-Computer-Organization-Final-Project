/**
 * Tests for SettingsModel: defaults, validation, persistence and reset.
 * Run: npm test
 */
import assert from 'node:assert';
import { SettingsModel, DEFAULT_SETTINGS, STORAGE_KEY } from '../assets/js/core/settings_model.js';

const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return { data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};

// Defaults follow the system theme when nothing is saved.
assert.strictEqual(new SettingsModel(memoryStorage(), { prefersDark: true }).get('theme'), 'dark');
assert.strictEqual(new SettingsModel(memoryStorage()).get('theme'), 'light');

// Saved values are restored; unknown keys and wrongly typed values are dropped.
const stored = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ theme: 'navy', decimals: 2, snap: 'yes', bogus: 1 }) });
const s = new SettingsModel(stored);
assert.strictEqual(s.get('theme'), 'navy');
assert.strictEqual(s.get('decimals'), 2);
assert.strictEqual(s.get('snap'), DEFAULT_SETTINGS.snap);
assert(!('bogus' in s.values));

// set() validates, persists and emits only real changes.
const patches = [];
s.on('change', p => patches.push(p));
s.set({ theme: 'purple', snapDistance: 12, decimals: Number.NaN });
assert.deepStrictEqual(patches, [{ snapDistance: 12 }]);
assert.strictEqual(JSON.parse(stored.data[STORAGE_KEY]).snapDistance, 12);
s.set({ snapDistance: 12 });
assert.strictEqual(patches.length, 1, 'unchanged value does not emit');

// reset() restores defaults and reports what changed.
s.reset();
assert.strictEqual(s.get('theme'), 'light');
assert.deepStrictEqual(Object.keys(patches[1]).sort(), ['decimals', 'snapDistance', 'theme']);

// Corrupt or missing storage never throws.
assert.strictEqual(new SettingsModel(memoryStorage({ [STORAGE_KEY]: '{not json' })).get('decimals'), 4);
const noStorage = new SettingsModel(null);
noStorage.set({ theme: 'dark' });
assert.strictEqual(noStorage.get('theme'), 'dark');

console.log('settings tests passed');
