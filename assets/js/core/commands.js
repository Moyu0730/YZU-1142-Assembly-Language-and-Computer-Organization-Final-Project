/**
 * Command pattern for layout edits.
 *
 * Each command knows how to apply and revert itself; CommandHistory keeps
 * the undo stack. A drag is previewed live through FloorplanModel.setRect and
 * recorded with `history.record()` once the pointer is released.
 */
import { Observable } from './observable.js';
import { cloneLayout } from './floorplan_model.js';

export class MoveBlockCommand {
  constructor(model, key, index, from, to) {
    Object.assign(this, { model, key, index, from: from.slice(), to: to.slice() });
  }
  execute() { this.model.setRect(this.key, this.index, this.to); }
  undo() {
    this.model.setActiveLayout(this.key);
    this.model.setRect(this.key, this.index, this.from);
  }
}

export class ResetLayoutCommand {
  constructor(model, key) {
    Object.assign(this, { model, key, before: cloneLayout(model.layouts[key]) });
  }
  execute() { this.model.replaceLayout(this.key, this.model.originalOf(this.key)); }
  undo() {
    this.model.setActiveLayout(this.key);
    this.model.replaceLayout(this.key, this.before);
  }
}

export class CommandHistory extends Observable {
  #stack = [];

  get canUndo() { return this.#stack.length > 0; }

  execute(command) {
    command.execute();
    this.record(command);
  }

  /** Push a command whose effect is already applied (e.g. a finished drag). */
  record(command) {
    this.#stack.push(command);
    this.emit('change');
  }

  undo() {
    const command = this.#stack.pop();
    if (!command) return;
    command.undo();
    this.emit('change');
  }

  clear() {
    this.#stack = [];
    this.emit('change');
  }
}
