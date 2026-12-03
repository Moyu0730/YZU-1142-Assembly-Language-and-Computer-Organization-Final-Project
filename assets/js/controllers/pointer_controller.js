/**
 * PointerController - canvas interaction implemented with the State pattern.
 *
 *   Idle ──down──▶ Pressed ──move > 3px──▶ DraggingBlock (movable block under pointer)
 *                     │                 └─▶ Panning       (empty space / preplaced block)
 *                     └──up──▶ click: select block, back to Idle
 *
 * Each state handles only the events that matter to it, which keeps the
 * click / pan / drag rules out of one large conditional.
 */
import { snapPosition } from '../core/geometry.js';

const DRAG_THRESHOLD = 3;   // px before a press becomes a drag

class PointerState {
  constructor(ctl) { this.ctl = ctl; }
  down() {}
  move() {}
  up() {}
  leave() {}
}

class IdleState extends PointerState {
  down(e) { this.ctl.transition(new PressedState(this.ctl, e)); }

  move(e) {
    const { canvasView, model, view } = this.ctl;
    const i = canvasView.hitAt(e.offsetX, e.offsetY);
    canvasView.canvas.classList.toggle('can-move', i >= 0 && model.isMovable(i));
    if (i !== view.hover) view.set({ hover: i });
    canvasView.showTip(i, e.offsetX, e.offsetY);
  }

  leave() {
    this.ctl.view.set({ hover: -1 });
    this.ctl.canvasView.showTip(-1);
  }
}

class PressedState extends PointerState {
  constructor(ctl, e) {
    super(ctl);
    this.origin = [e.offsetX, e.offsetY];
    this.target = ctl.canvasView.hitAt(e.offsetX, e.offsetY);
  }

  move(e) {
    if (Math.hypot(e.offsetX - this.origin[0], e.offsetY - this.origin[1]) <= DRAG_THRESHOLD) return;
    const next = this.target >= 0 && this.ctl.model.isMovable(this.target)
      ? new DraggingBlockState(this.ctl, this.target, this.origin)
      : new PanningState(this.ctl, this.origin);
    this.ctl.transition(next);
    next.move(e);
  }

  up() {
    this.ctl.app.select(this.target);
    this.ctl.transition(new IdleState(this.ctl));
  }
}

class PanningState extends PointerState {
  constructor(ctl, origin) {
    super(ctl);
    this.origin = origin;
    this.camera = { ...ctl.view.camera };
    ctl.canvasView.showTip(-1);
  }

  move(e) {
    const { scale } = this.camera;
    this.ctl.view.set({ camera: {
      scale,
      cx: this.camera.cx - (e.offsetX - this.origin[0]) / scale,
      cy: this.camera.cy + (e.offsetY - this.origin[1]) / scale,
    } });
  }

  up() { this.ctl.transition(new IdleState(this.ctl)); }
}

class DraggingBlockState extends PointerState {
  constructor(ctl, index, origin) {
    super(ctl);
    const { model, view, canvasView } = ctl;
    this.index = index;
    this.key = model.activeKey;
    this.from = model.positions[index].slice();
    this.grab = canvasView.toWorld(...origin);
    canvasView.showTip(-1);
    view.set({ selected: index, group: null });
  }

  move(e) {
    const { model, view, canvasView } = this.ctl;
    const [wx, wy] = canvasView.toWorld(e.offsetX, e.offsetY);
    let x = this.from[0] + wx - this.grab[0];
    let y = this.from[1] + wy - this.grab[1];
    let guides = null;
    const { settings } = this.ctl;
    if (settings.get('snap') && !e.altKey) {
      ({ x, y, guides } = snapPosition(model.positions, this.index, x, y, settings.get('snapDistance') / view.camera.scale));
    }
    view.set({ guides });
    model.setRect(this.key, this.index, [x, y, this.from[2], this.from[3]]);
  }

  up() {
    const { model, view, app } = this.ctl;
    const to = model.layouts[this.key][this.index];
    if (to[0] !== this.from[0] || to[1] !== this.from[1]) app.recordMove(this.key, this.index, this.from, to);
    view.set({ guides: null });
    this.ctl.transition(new IdleState(this.ctl));
  }
}

export class PointerController {
  constructor(canvasView, model, view, app, settings) {
    Object.assign(this, { canvasView, model, view, app, settings });
    this.state = new IdleState(this);
    const canvas = canvasView.canvas;

    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('grabbing');
      this.state.down(e);
    });
    canvas.addEventListener('pointermove', e => this.state.move(e));
    canvas.addEventListener('pointerup', e => {
      canvas.classList.remove('grabbing');
      this.state.up(e);
    });
    canvas.addEventListener('pointerleave', e => this.state.leave(e));
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      canvasView.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    canvas.addEventListener('dblclick', () => canvasView.fit());
  }

  transition(state) { this.state = state; }
}
