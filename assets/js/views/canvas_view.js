/**
 * CanvasView (MVC: View) - the on-screen floorplan: camera, tooltip and legend.
 *
 * Observes FloorplanModel, ViewState and SettingsModel; redraws are batched to
 * one per frame. The actual drawing is done by floorplan_renderer.js, which the
 * export also uses.
 */
import { isFixed, isPre } from '../core/engine.js';
import { hitTest, fitCamera } from '../core/geometry.js';
import { drawFloorplan, readTheme, hardIssues, netsOf, legendEntries } from './floorplan_renderer.js';
import { fmt, pct, boundaryText, frameScheduler } from '../utils.js';

export class CanvasView {
  constructor({ canvas, stage, legend, banner, tip }, model, view, settings) {
    Object.assign(this, { canvas, stage, legend, banner, tip, model, view, settings });
    this.ctx = canvas.getContext('2d');
    this.invalidate = frameScheduler(() => this.draw());

    model.on('change', ({ type, refit }) => {
      this.banner.hidden = model.activeKey !== 'preview';
      if (type === 'case' || refit) this.fit(); else this.invalidate();
    });
    view.on('change', () => this.invalidate());
    settings.on('change', () => this.invalidate());   // theme colours, net opacity, axes
    new ResizeObserver(() => this.invalidate()).observe(canvas);
  }

  // ---------------------------------------------------------------- camera
  toWorld(sx, sy) {
    const { cx, cy, scale } = this.view.camera;
    return [(sx - this.canvas.clientWidth / 2) / scale + cx, (this.canvas.clientHeight / 2 - sy) / scale + cy];
  }

  hitAt(sx, sy) {
    return this.model.positions ? hitTest(this.model.positions, ...this.toWorld(sx, sy)) : -1;
  }

  fit() {
    if (!this.model.positions) return;
    this.view.set({ camera: fitCamera(this.model.positions, this.model.testcase.pins, this.canvas.clientWidth, this.canvas.clientHeight) });
  }

  zoomAt(sx, sy, factor) {
    const [wx, wy] = this.toWorld(sx, sy);
    const scale = this.view.camera.scale * factor;
    // keep the world point under the cursor fixed
    this.view.set({ camera: {
      scale,
      cx: wx - (sx - this.canvas.clientWidth / 2) / scale,
      cy: wy - (this.canvas.clientHeight / 2 - sy) / scale,
    } });
  }

  zoomCenter(factor) { this.zoomAt(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2, factor); }

  // ---------------------------------------------------------------- drawing
  draw() {
    const { canvas, ctx, model, view, settings } = this;
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!model.positions) return;

    const theme = readTheme();
    drawFloorplan(ctx, {
      model, width: W, height: H, camera: view.camera, focus: view.focus, group: view.group, guides: view.guides,
      layers: view.layers, colorMode: view.colorMode, theme,
      netOpacity: settings.get('netOpacity'), showAxes: settings.get('showAxes'),
    });
    this.legend.innerHTML = legendEntries(model, view.colorMode, view.layers, theme).map(e =>
      `<span><i class="sw" style="${e.dashed ? `border:2px dashed ${e.color}` : `background:${e.color}`}"></i>${e.label}</span>`).join('');
  }

  // ---------------------------------------------------------------- tooltip
  showTip(i, sx, sy) {
    const { tip, model } = this;
    if (i < 0 || !this.settings.get('tooltips')) { tip.hidden = true; return; }
    const tc = model.testcase, r = model.positions[i], c = tc.cons[i], nets = netsOf(tc, i);
    const boundary = model.result.bnd.find(b => b.i === i), issues = hardIssues(model.result).get(i);
    const err = tc.area[i] > 0 ? (r[2] * r[3] - tc.area[i]) / tc.area[i] : 0;
    const type = isPre(tc, i) ? ['pre', 'Preplaced'] : isFixed(tc, i) ? ['fixed', 'Fixed-shape'] : ['soft', 'Soft'];
    const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    tip.innerHTML = `
      <div class="tip-head"><span>Block #${i}</span><span class="tag tag-${type[0]}">${type[1]}</span></div>
      <dl class="kv">
        ${row('位置 (x, y)', `${fmt(r[0], 2)}, ${fmt(r[1], 2)}`)}
        ${row('尺寸 w × h', `${fmt(r[2], 2)} × ${fmt(r[3], 2)}`)}
        ${row('目標面積', `${fmt(tc.area[i], 2)}（${pct(err, true)}）`)}
        ${c[2] ? row('MIB 群組', `M${c[2]}`) : ''}
        ${c[3] ? row('Grouping 群組', `G${c[3]}`) : ''}
        ${boundary ? row('Boundary', `${boundaryText(boundary.code)} ${boundary.ok ? '✓' : '✕'}`) : ''}
        ${row('連線', `b2b ${nets.b2b.length}・p2b ${nets.p2b.length}`)}
      </dl>
      ${issues ? `<div class="issues">${issues.join('<br>')}</div>` : ''}
      <div class="tip-hint">${model.isMovable(i) ? '拖曳可移動' : 'Preplaced：位置固定'}</div>`;
    tip.hidden = false;
    const box = this.stage.getBoundingClientRect();
    const left = sx + 16 + tip.offsetWidth > box.width ? sx - tip.offsetWidth - 16 : sx + 16;
    tip.style.left = Math.max(6, left) + 'px';
    tip.style.top = Math.max(6, Math.min(sy + 16, box.height - tip.offsetHeight - 6)) + 'px';
  }
}
