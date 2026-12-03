/**
 * Observer pattern: minimal publish / subscribe base class.
 * Models extend it and emit events; views subscribe and re-render.
 */
export class Observable {
  #listeners = new Map();

  /** Subscribe to an event. Returns an unsubscribe function. */
  on(event, listener) {
    if (!this.#listeners.has(event)) this.#listeners.set(event, new Set());
    this.#listeners.get(event).add(listener);
    return () => this.#listeners.get(event).delete(listener);
  }

  emit(event, payload) {
    this.#listeners.get(event)?.forEach(listener => listener(payload));
  }
}
