import type { HotkeyBinding } from '../settings/schema';
import { isTypingTarget } from '../dom';
import { eventMatches } from './hotkey';

export type ActionHandler = (e: KeyboardEvent) => void;

/**
 * Runs registered actions for matching hotkeys. Listens in the capture phase on
 * `window`, so our bindings win over YouTube's own shortcuts.
 */
export class HotkeyDispatcher {
  private handlers = new Map<string, ActionHandler>();

  constructor(
    private getBindings: () => HotkeyBinding[],
    private isActive: () => boolean,
  ) {}

  register(action: string, handler: ActionHandler): () => void {
    this.handlers.set(action, handler);
    return () => {
      if (this.handlers.get(action) === handler) this.handlers.delete(action);
    };
  }

  start(signal: AbortSignal): void {
    window.addEventListener('keydown', (e) => this.onKeydown(e), { capture: true, signal });
  }

  /** Returns true if the event was handled. */
  onKeydown(e: KeyboardEvent): boolean {
    if (e.defaultPrevented || e.isComposing || isTypingTarget(e) || !this.isActive()) return false;
    for (const binding of this.getBindings()) {
      const handler = this.handlers.get(binding.action);
      if (handler && eventMatches(binding.hotkey, e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handler(e);
        return true;
      }
    }
    return false;
  }
}
