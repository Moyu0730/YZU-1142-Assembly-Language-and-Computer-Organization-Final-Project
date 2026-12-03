/**
 * Shared presentation helpers: DOM access, number formatting, KaTeX rendering.
 */

export const T = String.raw;
export const $ = id => document.getElementById(id);
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// ---- numbers ----
/** Default decimal places; updated from the user's settings. */
export const numberFormat = { decimals: 4 };
export const fmt = (v, d = numberFormat.decimals) => Number.isFinite(v) ? (+v.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d }) : String(v);
export const pct = (v, sign = false) => (sign && v > 0 ? '+' : '') + fmt(v * 100, 2) + '%';
const sig3 = v => (+v.toPrecision(3)).toString();
// Small-case weights are tiny (n = 21 is ~1e-5 %), so they use 3 significant digits.
export const sigPct = v => sig3(v * 100).replace(/e([+-]\d+)/, '×10^$1') + '%';

// ---- TeX ----
export const tn = (v, d = numberFormat.decimals) => fmt(v, d).replace(/,/g, '{,}');
export const tp = v => tn(v * 100, 2) + T`\%`;
export const tsig = v => sig3(v).replace(/e([+-]\d+)/, T`\times10^{$1}`);

/** Render TeX with KaTeX; falls back to the raw source if the CDN is unreachable. */
export const tex = (source, display = false) => window.katex
  ? window.katex.renderToString(source, { displayMode: display, throwOnError: false, strict: false })
  : `<code class="tex-fallback">${esc(source)}</code>`;

// ---- domain labels ----
const SIDE = { 1: '左', 2: '右', 4: '上', 8: '下' };
export const boundaryText = code => [4, 8, 1, 2].filter(b => code & b).map(b => SIDE[b]).join('');

// ---- UI feedback ----
export function toast(message, isError = false) {
  const el = $('toast');
  el.textContent = message;
  el.className = 'toast show' + (isError ? ' err' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.className = 'toast' + (isError ? ' err' : ''); }, isError ? 6000 : 2600);
}

export function downloadBlob(filename, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const downloadJson = (filename, data) =>
  downloadBlob(filename, new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));

/** Safe file-name stem from free text (testcase names come from uploaded JSON). */
export const fileStem = text => String(text || 'testcase').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'testcase';

/** Coalesce repeated calls into one per animation frame (render batching). */
export function frameScheduler(callback) {
  let pending = 0;
  return () => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; callback(); }); };
}
