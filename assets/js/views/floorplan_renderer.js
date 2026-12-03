/**
 * Floorplan renderer - draws one floorplan scene onto any 2D context.
 *
 * Shared by the on-screen CanvasView and the image / PDF export, so both
 * always look the same. A scene is plain data (model, camera, size, layers,
 * theme colours ...); the renderer owns no state.
 * World coordinates are y-up (origin at lower-left), screen coordinates are y-down.
 */
import { cx, cy } from '../core/engine.js';
import { COLOR_STRATEGIES } from './color_strategies.js';
import { cssVar, pct } from '../utils.js';

export const THEME_KEYS = ['bg', 'canvas', 'border', 'text', 'muted', 'accent', 'ok', 'bad', 'soft', 'fixed', 'pre', 'pin', 'net', 'axis', 'panel'];

/** Current theme colours from the CSS custom properties. */
export const readTheme = () => Object.fromEntries(THEME_KEYS.map(k => [k, cssVar(`--${k}`)]));

/** Map block index -> list of hard-constraint messages. Shared by canvas, tooltip, table and export. */
export function hardIssues(result) {
  const issues = new Map();
  const add = (i, message) => issues.set(i, [...(issues.get(i) || []), message]);
  result.overlaps.forEach(([i, j]) => { add(i, `與 #${j} 重疊`); add(j, `與 #${i} 重疊`); });
  result.areaViol.forEach(v => add(v.i, `面積誤差 ${pct(v.err)}`));
  result.dimViol.forEach(v => add(v.i, v.why === 'x,y' ? '位置與輸入不符' : '尺寸與輸入不符'));
  return issues;
}

export const netsOf = (tc, i) => ({ b2b: tc.b2b.filter(e => e[0] === i || e[1] === i), p2b: tc.p2b.filter(e => e[1] === i) });

/** Legend entries [{ color, label, dashed? }] for the current colouring mode and layers. */
export function legendEntries(model, colorMode, layers, theme) {
  const entries = COLOR_STRATEGIES[colorMode].legend(model.testcase, theme).map(([color, label]) => ({ color, label }));
  entries.push({ color: theme.pin, label: 'Pin' });
  if (hardIssues(model.result).size) entries.push({ color: theme.bad, label: '違反 hard', dashed: true });
  if (layers.boundary && model.result.bnd.length) entries.push({ color: theme.ok, label: '已貼邊' }, { color: theme.bad, label: '未貼邊' });
  return entries;
}

/**
 * @param {CanvasRenderingContext2D} ctx  already transformed so 1 unit = 1 CSS px
 * @param {object} scene { model, width, height, camera, focus, group, guides, layers, colorMode, theme, netOpacity, showAxes }
 */
export function drawFloorplan(ctx, scene) {
  const { model, width: W, height: H, camera, focus, group, guides, layers, theme } = scene;
  const pos = model.positions, tc = model.testcase, res = model.result, scale = camera.scale;
  const strategy = COLOR_STRATEGIES[scene.colorMode];
  const toScreen = (x, y) => [(x - camera.cx) * scale + W / 2, H / 2 - (y - camera.cy) * scale];
  const rectOnScreen = r => { const [x, y] = toScreen(r[0], r[1] + r[3]); return [x, y, r[2] * scale, r[3] * scale]; };
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  const focusNets = focus >= 0 ? netsOf(tc, focus) : null;
  const neighbours = focusNets ? new Set(focusNets.b2b.flatMap(e => [e[0], e[1]])) : null;
  const inGroup = i => !group || tc.cons[i][group[0]] === group[1];
  const dimmed = i => (focus >= 0 && focus !== i && !neighbours.has(i)) || !inGroup(i);
  const issues = hardIssues(res);

  // origin axes
  if (scene.showAxes) {
    ctx.strokeStyle = theme.axis; ctx.lineWidth = 1;
    const [ox, oy] = toScreen(0, 0);
    line([ox, 0], [ox, H]); line([0, oy], [W, oy]);
  }

  // bounding box
  if (layers.bbox) {
    const bb = res.bbox, [x, y] = toScreen(bb.x0, bb.y1);
    ctx.strokeStyle = theme.muted; ctx.lineWidth = 1; ctx.setLineDash([6, 5]);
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
    const [sx, sy] = toScreen(x0, y1);
    ctx.fillRect(sx, sy, (x1 - x0) * scale, (y1 - y0) * scale);
  });

  // boundary markers: a thick segment on every required side (green = touching, red = not)
  if (layers.boundary) res.bnd.forEach(b => {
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
  const nets = focusNets || { b2b: layers.b2b ? tc.b2b : [], p2b: layers.p2b ? tc.p2b : [] };
  const maxWeight = Math.max(1, ...tc.b2b.map(e => e[2]), ...tc.p2b.map(e => e[2]));
  const width = w => (focusNets ? 1.2 : 0.6) + 2.2 * w / maxWeight;
  ctx.globalAlpha = focusNets ? 0.9 : scene.netOpacity;
  ctx.strokeStyle = focusNets ? theme.accent : theme.net;
  nets.b2b.forEach(([i, j, w]) => {
    if (i >= pos.length || j >= pos.length) return;
    ctx.lineWidth = width(w);
    line(toScreen(cx(pos[i]), cy(pos[i])), toScreen(cx(pos[j]), cy(pos[j])));
  });
  ctx.strokeStyle = theme.pin; ctx.setLineDash([4, 3]);
  nets.p2b.forEach(([p, b, w]) => {
    if (b >= pos.length || !tc.pins[p]) return;
    ctx.lineWidth = width(w);
    line(toScreen(...tc.pins[p]), toScreen(cx(pos[b]), cy(pos[b])));
  });
  ctx.setLineDash([]); ctx.globalAlpha = 1;

  // pins (diamonds)
  if (layers.pins) {
    const linked = focusNets ? new Set(focusNets.p2b.map(e => e[0])) : null;
    tc.pins.forEach((p, k) => {
      if (p[0] === -1 && p[1] === -1) return;
      const [x, y] = toScreen(...p), r = linked?.has(k) ? 6 : 4;
      ctx.globalAlpha = linked && !linked.has(k) ? 0.35 : 1;
      ctx.fillStyle = theme.pin; ctx.strokeStyle = theme.panel; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
      ctx.fill(); ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  // block indices
  if (layers.labels) {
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
  if (guides) {
    ctx.strokeStyle = theme.accent; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    if (guides.x != null) { const [gx] = toScreen(guides.x, 0); line([gx, 0], [gx, H]); }
    if (guides.y != null) { const [, gy] = toScreen(0, guides.y); line([0, gy], [W, gy]); }
    ctx.setLineDash([]);
  }
}
