import type { Hotkey, HotkeyBinding } from '../settings/schema';
import { isTypingTarget } from '../dom';
import { eventMatches } from './hotkey';

export type ActionHandler = (e: KeyboardEvent) => void;

/**
 * Runs registered actions for matching hotkeys and keeps switched-off YouTube shortcuts
 * from YouTube. Listens in the capture phase on `window`, so it comes before YouTube.
 */
export class HotkeyDispatcher {
  private handlers = new Map<string, ActionHandler>();

  constructor(
    /** In order of priority; the first one with a registered action wins. */
    private getBindings: () => HotkeyBinding[],
    /** Our actions only run while this is true (a video is on the page). */
    private isActive: () => boolean,
    /** Keys YouTube must not see. */
    private getBlocked: () => Hotkey[] = () => [],
  ) {}

  register(action: string, handler: ActionHandler): () => void {
    this.handlers.set(action, handler);
    return () => {
      if (this.handlers.get(action) === handler) this.handlers.delete(action);
    };
  }

  /** Registers several actions at once; they are removed again when `signal` aborts. */
  registerAll(signal: AbortSignal, handlers: Record<string, ActionHandler>): void {
    const unregister = Object.entries(handlers).map(([action, handler]) => this.register(action, handler));
    signal.addEventListener('abort', () => unregister.forEach((u) => u()));
  }

  start(signal: AbortSignal): void {
    window.addEventListener('keydown', (e) => this.onKeydown(e), { capture: true, signal });
  }

  /** Returns true if the event was handled or blocked. */
  onKeydown(e: KeyboardEvent): boolean {
    if (e.defaultPrevented || e.isComposing || isTypingTarget(e)) return false;
    if (this.isActive()) {
      for (const binding of this.getBindings()) {
        const handler = this.handlers.get(binding.action);
        if (handler && eventMatches(binding.hotkey, e)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          handler(e);
          return true;
        }
      }
    }
    if (this.getBlocked().some((h) => eventMatches(h, e))) {
      // Only YouTube is kept out: the browser's own handling (e.g. scrolling) stays.
      e.stopImmediatePropagation();
      return true;
    }
    return false;
  }
}
