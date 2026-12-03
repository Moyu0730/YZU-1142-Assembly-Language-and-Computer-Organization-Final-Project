/**
 * CanvasView (MVC: View) - draws the floorplan and owns the camera transform.
 *
 * Observes FloorplanModel and ViewState; redraws are batched to one per frame.
 * World coordinates are y-up (origin at lower-left), screen coordinates are y-down.
 */
import { cx, cy, isFixed, isPre } from '../core/engine.js';
import { hitTest } from '../core/geometry.js';
import { COLOR_STRATEGIES } from './color_strategies.js';
import { cssVar, fmt, pct, boundaryText, frameScheduler } from '../utils.js';

const THEME_KEYS = ['text', 'muted', 'accent', 'ok', 'bad', 'soft', 'fixed', 'pre', 'pin', 'net', 'axis', 'panel'];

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
  toScreen(x, y) {
    const { cx: camX, cy: camY, scale } = this.view.camera;
    return [(x - camX) * scale + this.canvas.clientWidth / 2, this.canvas.clientHeight / 2 - (y - camY) * scale];
  }

  toWorld(sx, sy) {
    const { cx: camX, cy: camY, scale } = this.view.camera;
    return [(sx - this.canvas.clientWidth / 2) / scale + camX, (this.canvas.clientHeight / 2 - sy) / scale + camY];
  }

  hitAt(sx, sy) {
    return this.model.positions ? hitTest(this.model.positions, ...this.toWorld(sx, sy)) : -1;
  }

  fit() {
    const pos = this.model.positions;
    if (!pos) return;
    const pts = pos.flatMap(r => [[r[0], r[1]], [r[0] + r[2], r[1] + r[3]]])
      .concat(this.model.testcase.pins.filter(p => !(p[0] === -1 && p[1] === -1)));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = 0.8 * Math.min(this.canvas.clientWidth / Math.max(x1 - x0, 1e-9), this.canvas.clientHeight / Math.max(y1 - y0, 1e-9));
    this.view.set({ camera: { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale } });
  }

  zoomAt(sx, sy, factor) {
    const [wx, wy] = this.toWorld(sx, sy);
    const { camera } = this.view;
    const scale = camera.scale * factor;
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
    const { canvas, ctx, model, view } = this;
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const pos = model.positions;
    if (!pos) return;

    const theme = Object.fromEntries(THEME_KEYS.map(k => [k, cssVar(`--${k}`)]));
    const tc = model.testcase, res = model.result, scale = view.camera.scale, focus = view.focus;
    const strategy = COLOR_STRATEGIES[view.colorMode];
    const rectOnScreen = r => { const [x, y] = this.toScreen(r[0], r[1] + r[3]); return [x, y, r[2] * scale, r[3] * scale]; };
    const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
    const focusNets = focus >= 0 ? this.netsOf(focus) : null;
    const neighbours = focusNets ? new Set(focusNets.b2b.flatMap(e => [e[0], e[1]])) : null;
    const inGroup = i => !view.group || tc.cons[i][view.group[0]] === view.group[1];
    const dimmed = i => (focus >= 0 && focus !== i && !neighbours.has(i)) || !inGroup(i);
    const issues = hardIssues(res);

    // origin axes
    if (this.settings.get('showAxes')) {
      ctx.strokeStyle = theme.axis; ctx.lineWidth = 1;
      const [ox, oy] = this.toScreen(0, 0);
      line([ox, 0], [ox, H]); line([0, oy], [W, oy]);
    }

    // bounding box
    if (view.layers.bbox) {
      const bb = res.bbox, [x, y] = this.toScreen(bb.x0, bb.y1);
      ctx.strokeStyle = theme.muted; ctx.setLineDash([6, 5]);
      ctx.strokeRect(x, y, (bb.x1 - bb.x0) * scale, (bb.y1 - bb.y0) * scale);
      ctx.setLineDash([]);
    }

    // blocks
    pos.forEach((r, i) => {
      const [x, y, w, h] = rectOnScreen(r), color = strategy.color(tc, i, theme);
      ctx.globalAlpha = dimmed(i) ? 0.25 : 1;
      ctx.fillStyle = color ? color + '2e' : theme.axis;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = color || theme.muted; ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, Math.max(w - 1, 0), Math.max(h - 1, 0));
      if (issues.has(i)) {
        ctx.strokeStyle = theme.bad; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
        ctx.strokeRect(x + 1, y + 1, w - 2, h - 2); ctx.setLineDash([]);
      }
    });
    ctx.globalAlpha = 1;

    // overlap regions
    ctx.fillStyle = theme.bad + '80';
    res.overlaps.forEach(([i, j]) => {
      const a = pos[i], b = pos[j];
      const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
      const x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
      const [sx, sy] = this.toScreen(x0, y1);
      ctx.fillRect(sx, sy, (x1 - x0) * scale, (y1 - y0) * scale);
    });

    // boundary markers: a thick segment on every required side (green = touching, red = not)
    if (view.layers.boundary) res.bnd.forEach(b => {
      if (dimmed(b.i)) return;
      const [x, y, w, h] = rectOnScreen(pos[b.i]), d = 2;
      const side = { 1: [[x + d, y], [x + d, y + h]], 2: [[x + w - d, y], [x + w - d, y + h]], 4: [[x, y + d], [x + w, y + d]], 8: [[x, y + h - d], [x + w, y + h - d]] };
      ctx.lineWidth = 3;
      [1, 2, 4, 8].filter(bit => b.code & bit).forEach(bit => {
        ctx.strokeStyle = b.touch[bit] ? theme.ok : theme.bad;
        line(...side[bit]);
      });
    });

    // nets: the focused block's, or all of them when the layer is on
    const nets = focusNets || { b2b: view.layers.b2b ? tc.b2b : [], p2b: view.layers.p2b ? tc.p2b : [] };
    const maxWeight = Math.max(1, ...tc.b2b.map(e => e[2]), ...tc.p2b.map(e => e[2]));
    const width = w => (focusNets ? 1.2 : 0.6) + 2.2 * w / maxWeight;
    ctx.globalAlpha = focusNets ? 0.9 : this.settings.get('netOpacity');
    ctx.strokeStyle = focusNets ? theme.accent : theme.net;
    nets.b2b.forEach(([i, j, w]) => {
      if (i >= pos.length || j >= pos.length) return;
      ctx.lineWidth = width(w);
      line(this.toScreen(cx(pos[i]), cy(pos[i])), this.toScreen(cx(pos[j]), cy(pos[j])));
    });
    ctx.strokeStyle = theme.pin; ctx.setLineDash([4, 3]);
    nets.p2b.forEach(([p, b, w]) => {
      if (b >= pos.length || !tc.pins[p]) return;
      ctx.lineWidth = width(w);
      line(this.toScreen(...tc.pins[p]), this.toScreen(cx(pos[b]), cy(pos[b])));
    });
    ctx.setLineDash([]); ctx.globalAlpha = 1;

    // pins (diamonds)
    if (view.layers.pins) {
      const linked = focusNets ? new Set(focusNets.p2b.map(e => e[0])) : null;
      tc.pins.forEach((p, k) => {
        if (p[0] === -1 && p[1] === -1) return;
        const [x, y] = this.toScreen(...p), r = linked?.has(k) ? 6 : 4;
        ctx.globalAlpha = linked && !linked.has(k) ? 0.35 : 1;
        ctx.fillStyle = theme.pin; ctx.strokeStyle = theme.panel; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
        ctx.fill(); ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }

    // block indices
    if (view.layers.labels) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = theme.text;
      pos.forEach((r, i) => {
        const [x, y, w, h] = rectOnScreen(r);
        if (w < 16 || h < 14) return;
        ctx.globalAlpha = dimmed(i) ? 0.35 : 0.85;
        ctx.font = `600 ${Math.min(13, Math.max(9, Math.min(w, h) / 3))}px system-ui, sans-serif`;
        ctx.fillText(i, x + w / 2, y + h / 2);
      });
      ctx.globalAlpha = 1;
    }

    // focus outline
    if (focus >= 0) {
      ctx.strokeStyle = theme.accent; ctx.lineWidth = 2.5;
      ctx.strokeRect(...rectOnScreen(pos[focus]));
    }

    // snap guides
    if (view.guides) {
      ctx.strokeStyle = theme.accent; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      if (view.guides.x != null) { const [gx] = this.toScreen(view.guides.x, 0); line([gx, 0], [gx, H]); }
      if (view.guides.y != null) { const [, gy] = this.toScreen(0, view.guides.y); line([0, gy], [W, gy]); }
      ctx.setLineDash([]);
    }

    this.renderLegend(strategy, theme, issues.size > 0);
  }

  renderLegend(strategy, theme, hasHardIssues) {
    const { model, view } = this;
    const swatch = (color, text) => `<span><i class="sw" style="background:${color}"></i>${text}</span>`;
    const entries = strategy.legend(model.testcase, theme);
    let html = entries.length ? entries.map(([c, t]) => swatch(c, t)).join('') : '<span>此測資沒有這類約束</span>';
    html += swatch(theme.pin, 'Pin');
    if (hasHardIssues) html += `<span><i class="sw" style="border:2px dashed ${theme.bad}"></i>違反 hard</span>`;
    if (view.layers.boundary && model.result.bnd.length) html += swatch(theme.ok, '已貼邊') + swatch(theme.bad, '未貼邊');
    this.legend.innerHTML = html;
  }

  // ---------------------------------------------------------------- tooltip
  showTip(i, sx, sy) {
    const { tip, model } = this;
    if (i < 0 || !this.settings.get('tooltips')) { tip.hidden = true; return; }
    const tc = model.testcase, r = model.positions[i], c = tc.cons[i], nets = this.netsOf(i);
    const boundary = model.result.bnd.find(b => b.i === i), issues = hardIssues(model.result).get(i);
    const err = tc.area[i] > 0 ? (r[2] * r[3] - tc.area[i]) / tc.area[i] : 0;
    const type = isPre(tc, i) ? ['P', 'pre', 'Preplaced'] : isFixed(tc, i) ? ['F', 'fixed', 'Fixed-shape'] : ['S', 'soft', 'Soft'];
    const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    tip.innerHTML = `
      <div class="tip-head"><span>Block #${i}</span><span class="tag tag-${type[1]}">${type[2]}</span></div>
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
      ${model.isMovable(i) ? '<div class="tip-hint">拖曳可移動</div>' : '<div class="tip-hint">Preplaced：位置固定</div>'}`;
    tip.hidden = false;
    const box = this.stage.getBoundingClientRect();
    const left = sx + 16 + tip.offsetWidth > box.width ? sx - tip.offsetWidth - 16 : sx + 16;
    tip.style.left = Math.max(6, left) + 'px';
    tip.style.top = Math.max(6, Math.min(sy + 16, box.height - tip.offsetHeight - 6)) + 'px';
  }

  netsOf(i) {
    const tc = this.model.testcase;
    return { b2b: tc.b2b.filter(e => e[0] === i || e[1] === i), p2b: tc.p2b.filter(e => e[1] === i) };
  }
}

/** Map block index -> list of hard-constraint messages. Shared by canvas, tooltip and table. */
export function hardIssues(result) {
  const issues = new Map();
  const add = (i, message) => issues.set(i, [...(issues.get(i) || []), message]);
  result.overlaps.forEach(([i, j]) => { add(i, `與 #${j} 重疊`); add(j, `與 #${i} 重疊`); });
  result.areaViol.forEach(v => add(v.i, `面積誤差 ${pct(v.err)}`));
  result.dimViol.forEach(v => add(v.i, v.why === 'x,y' ? '位置與輸入不符' : '尺寸與輸入不符'));
  return issues;
}
