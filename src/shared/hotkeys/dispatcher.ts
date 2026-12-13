import type { Hotkey } from '../settings/schema';
import { isTypingTarget } from '../dom';
import { eventMatches, isPlayerOnlyKey } from './hotkey';
import type { KeyPress } from './youtube-shortcuts';

export type ActionHandler = (e: KeyboardEvent) => void;

/** A key and what it runs: one of our actions or a YouTube shortcut id. */
export interface HotkeyBinding {
  action: string;
  hotkey: Hotkey;
}

/** Key presses we send to YouTube: the dispatcher lets them through untouched. */
const sentToYouTube = new WeakSet<Event>();

/**
 * Presses a key for YouTube (a shortcut the user put on another key). Sent to the player,
 * which handles every shortcut there, also those it ignores elsewhere (arrows, Home, End).
 */
export function pressForYouTube(player: HTMLElement, press: KeyPress): void {
  for (const type of ['keydown', 'keyup']) {
    const e = new KeyboardEvent(type, {
      key: press.key,
      code: press.code,
      keyCode: press.keyCode,
      which: press.keyCode,
      shiftKey: press.shiftKey ?? false,
      ctrlKey: press.ctrlKey ?? false,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    sentToYouTube.add(e);
    player.dispatchEvent(e);
  }
}

/** The key pressed, the same on keydown and keyup whatever the modifiers. */
const physicalKey = (e: KeyboardEvent) => e.code || e.key.toLowerCase();

/** Is this a key press we sent to YouTube? Counts as the user's input. */
export const isSentToYouTube = (e: Event) => sentToYouTube.has(e);

/**
 * Runs registered actions for matching hotkeys and keeps YouTube's moved or removed shortcuts
 * from YouTube. Listens in the capture phase on `window`, so it comes before YouTube.
 */
export class HotkeyDispatcher {
  private handlers = new Map<string, ActionHandler>();

  constructor(
    /** No key is in it twice. */
    private getBindings: () => HotkeyBinding[],
    /** Actions only run while this is true (a video is on the page). */
    private isActive: () => boolean,
    /** Keys YouTube must not see. */
    private getBlocked: () => Hotkey[] = () => [],
    /** The key press is where YouTube takes the arrow keys, Home and End (see `isPlayerOnlyKey`). */
    private inPlayer: (e: KeyboardEvent) => boolean = () => true,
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

  /** Physical keys whose keydown we ran or blocked: YouTube must not see their keyup either. */
  private held = new Set<string>();

  start(signal: AbortSignal): void {
    window.addEventListener('keydown', (e) => this.onKeydown(e), { capture: true, signal });
    window.addEventListener('keyup', (e) => this.onKeyup(e), { capture: true, signal });
  }

  /** Arrow keys, Home and End only count where YouTube takes them; elsewhere they stay the page's. */
  private matches(h: Hotkey, e: KeyboardEvent): boolean {
    return eventMatches(h, e) && (!isPlayerOnlyKey(h) || this.inPlayer(e));
  }

  /** Returns true if the event was handled or blocked. */
  onKeydown(e: KeyboardEvent): boolean {
    if (e.defaultPrevented || e.isComposing || isSentToYouTube(e) || isTypingTarget(e)) return false;
    if (this.isActive()) {
      for (const binding of this.getBindings()) {
        const handler = this.handlers.get(binding.action);
        if (handler && this.matches(binding.hotkey, e)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.held.add(physicalKey(e));
          handler(e);
          return true;
        }
      }
    }
    if (this.getBlocked().some((h) => this.matches(h, e))) {
      // Only YouTube is kept out: the browser's own handling (e.g. scrolling) stays.
      e.stopImmediatePropagation();
      this.held.add(physicalKey(e));
      return true;
    }
    return false;
  }

  /**
   * Keeps the keyup of a key we ran or blocked from YouTube: it acts on some keyups too
   * (Ctrl + → jumps to the next chapter, Space plays or pauses). Returns true if kept.
   */
  onKeyup(e: KeyboardEvent): boolean {
    if (isSentToYouTube(e) || !this.held.delete(physicalKey(e))) return false;
    e.stopImmediatePropagation();
    return true;
  }
}
