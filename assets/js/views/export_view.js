/**
 * ExportView - "export image" dialog with a live preview, PNG or PDF output.
 *
 * The exported page is composed on an off-screen canvas: optional header
 * (testcase, layout, cost summary), the floorplan drawn by the shared renderer,
 * and an optional legend. The background is the current theme's --bg, so the
 * file looks exactly like the page the user is looking at.
 */
import { fitCamera } from '../core/geometry.js';
import { LAYOUTS } from '../core/floorplan_model.js';
import { THEMES } from '../core/settings_model.js';
import { imagePdf, rgbFromRgba } from '../core/pdf.js';
import { drawFloorplan, readTheme, legendEntries } from './floorplan_renderer.js';
import { fmt, pct, toast, downloadBlob, fileStem } from '../utils.js';

const PAGE = { width: 1600, height: 1000 };     // logical px (1 px = 0.75 pt in the PDF)
const PDF_SCALE = 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

// ---------------------------------------------------------------- composition
/** Render the export page; returns a canvas of PAGE size x scale. */
export function renderExport({ model, view, settings, scale = 1, summary = true, legend = true }) {
  const theme = readTheme();
  const { width: W, height: H } = PAGE, pad = 32;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  let top = pad, bottom = H - pad;
  if (summary) top = drawHeader(ctx, model, theme, pad, W) + 20;
  if (legend) bottom = drawLegend(ctx, legendEntries(model, view.colorMode, view.layers, theme), theme, pad, H - pad) - 16;

  const box = { x: pad, y: top, w: W - 2 * pad, h: bottom - top };
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = theme.canvas;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  ctx.clip();
  ctx.translate(box.x, box.y);
  drawFloorplan(ctx, {
    model, width: box.w, height: box.h,
    camera: fitCamera(model.positions, model.testcase.pins, box.w, box.h, 0.88),
    focus: -1, group: null, guides: null,                      // export the clean view, no hover / selection
    layers: view.layers, colorMode: view.colorMode, theme,
    netOpacity: settings.get('netOpacity'), showAxes: settings.get('showAxes'),
  });
  ctx.restore();
  return canvas;
}

/** Title, layout and score pills. Returns the y of the header's bottom edge. */
function drawHeader(ctx, model, theme, pad, W) {
  const tc = model.testcase, r = model.result;
  const title = `${tc.name || '測資'}・${LAYOUTS[model.activeKey].label}${model.isEdited() ? '（已編輯）' : ''}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.text;
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(title, pad, pad + 26);

  ctx.textAlign = 'right';
  ctx.fillStyle = theme.muted;
  ctx.font = `500 14px ${FONT}`;
  ctx.fillText('FloorSet Visualizer・ICCAD 2026 Problem C', W - pad, pad + 12);
  ctx.fillText(new Date().toLocaleString('zh-TW', { hour12: false }), W - pad, pad + 32);

  const pills = [
    ['Cost', fmt(r.cost), r.feasible ? theme.text : theme.bad],
    ['狀態', r.feasible ? '可行' : '不可行', r.feasible ? theme.ok : theme.bad],
    ['HPWL gap', pct(r.hpwlGap, true), theme.text],
    ['Area gap', pct(r.areaGap, true), theme.text],
    ['V_rel', fmt(r.Vrel, 3), theme.text],
    ['區塊', String(tc.n), theme.text],
  ];
  let x = pad;
  const y = pad + 44, h = 34;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const [label, value, color] of pills) {
    ctx.font = `500 13px ${FONT}`;
    const lw = ctx.measureText(label).width;
    ctx.font = `700 15px ${FONT}`;
    const vw = ctx.measureText(value).width;
    const w = lw + vw + 32;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.stroke();
    ctx.font = `500 13px ${FONT}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(label, x + 12, y + h / 2);
    ctx.font = `700 15px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(value, x + 20 + lw, y + h / 2);
    x += w + 8;
  }
  return y + h;
}

/** One row of swatches anchored to the bottom. Returns the y of the row's top edge. */
function drawLegend(ctx, entries, theme, pad, bottom) {
  const y = bottom - 10;
  let x = pad;
  ctx.font = `500 14px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const right = PAGE.width - pad;
  for (const e of entries) {
    if (x + 20 + ctx.measureText(e.label).width > right) {   // too many groups for one row
      ctx.fillStyle = theme.muted;
      ctx.fillText('…', x, y);
      break;
    }
    if (e.dashed) {
      ctx.setLineDash([3, 2]);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y - 6, 12, 12);
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.roundRect(x, y - 7, 14, 14, 3);
      ctx.fill();
    }
    ctx.fillStyle = theme.muted;
    ctx.fillText(e.label, x + 20, y);
    x += 20 + ctx.measureText(e.label).width + 22;
  }
  return y - 10;
}

// ---------------------------------------------------------------- dialog
export class ExportView {
  options = { format: 'png', scale: 2, summary: true, legend: true };

  constructor(elements, model, view, settings) {
    Object.assign(this, elements, { model, view, settings });

    this.openButton.addEventListener('click', () => this.open());
    this.dialog.addEventListener('click', e => {
      if (e.target === this.dialog || e.target.closest('[data-close]')) return this.dialog.close();
      const format = e.target.closest('[data-format]');
      const scale = e.target.closest('[data-scale]');
      if (format) this.#update({ format: format.dataset.format });
      if (scale) this.#update({ scale: Number(scale.dataset.scale) });
    });
    this.dialog.addEventListener('change', e => {
      const key = e.target.dataset.export;
      if (key) this.#update({ [key]: e.target.checked });
    });
    this.downloadButton.addEventListener('click', () => this.#download());
  }

  open() {
    if (!this.model.positions) return toast('請先載入測資', true);
    this.#update({});
    this.dialog.showModal();
  }

  #update(patch) {
    Object.assign(this.options, patch);
    const { format, scale, summary, legend } = this.options;
    const pdf = format === 'pdf';
    this.dialog.querySelectorAll('[data-format]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.format === format)));
    this.dialog.querySelectorAll('[data-scale]').forEach(b => b.setAttribute('aria-selected', String(Number(b.dataset.scale) === scale)));
    this.dialog.querySelectorAll('[data-export]').forEach(c => { c.checked = this.options[c.dataset.export]; });
    this.scaleField.hidden = pdf;
    this.downloadButton.textContent = `下載 ${format.toUpperCase()}`;

    const theme = readTheme();
    this.bgSwatch.style.background = theme.bg;
    this.bgText.textContent = `${THEMES[this.settings.get('theme')]}（${theme.bg}）`;
    this.info.textContent = pdf
      ? `1 頁・${PAGE.width * 0.75} × ${PAGE.height * 0.75} pt・以 ${PDF_SCALE}× 解析度嵌入`
      : `${PAGE.width * scale} × ${PAGE.height * scale} px`;

    const preview = renderExport({ model: this.model, view: this.view, settings: this.settings, scale: 1, summary, legend });
    preview.setAttribute('aria-label', '匯出預覽');
    this.preview.replaceChildren(preview);
  }

  async #download() {
    const { format, scale, summary, legend } = this.options;
    const name = `${fileStem(this.model.testcase.name)}_${this.model.activeKey}`;
    const button = this.downloadButton;
    button.disabled = true;
    try {
      const canvas = renderExport({ model: this.model, view: this.view, settings: this.settings, scale: format === 'pdf' ? PDF_SCALE : scale, summary, legend });
      if (format === 'png') {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        downloadBlob(`${name}.png`, blob);
      } else {
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        const blob = await imagePdf({
          rgb: rgbFromRgba(pixels), width: canvas.width, height: canvas.height,
          pageWidth: PAGE.width * 0.75, pageHeight: PAGE.height * 0.75,
          title: `FloorSet ${this.model.testcase.name || ''}`.trim(),
        });
        downloadBlob(`${name}.pdf`, blob);
      }
      toast(`已匯出 ${name}.${format}`);
      this.dialog.close();
    } catch (err) {
      toast(`匯出失敗：${err.message}`, true);
    } finally {
      button.disabled = false;
    }
  }
}
