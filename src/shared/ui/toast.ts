import type { Settings } from '../settings/schema';

export interface ToastOptions {
  /**
   * Control to show the tooltip above: pass it only for input on that control (wheel, click,
   * hover). Without one, or while it is hidden, the message shows centered near the top of the
   * player, like YouTube's own message for the arrow keys.
   */
  anchor?: HTMLElement | null;
  /** Stay visible until `hideToast` is called (e.g. while hovering). */
  persistent?: boolean;
  /** Keyboard shortcut shown as a badge next to the text (only at the anchor, like YouTube's tooltips). */
  shortcut?: string | null;
  /** Text at the anchor instead of `text`, e.g. with a label ("Speed: 1.5×"); centered stays the short `text`. */
  anchorText?: string;
}

const TOAST_CLASS = 'yontrols-toast';
/** Tooltip above a control: YouTube's tooltip classes. */
const TOOLTIP_CLASS = 'yontrols-toast--tooltip';
/** Message centered near the top: YouTube's classes for its own messages (e.g. "60%" for the arrow keys). */
const CENTER_CLASS = 'yontrols-toast--center';
/** Distance between the button and the tooltip, as in YouTube's own player. */
const ANCHOR_GAP = 22;
const timers = new WeakMap<HTMLElement, number>();

const own = (player: HTMLElement, cls: string) => player.querySelector<HTMLElement>(`:scope > .${TOAST_CLASS}.${cls}`);

function el(tag: string, className: string, ...children: Node[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  e.append(...children);
  return e;
}

function create(player: HTMLElement, root: HTMLElement): HTMLElement {
  root.setAttribute('aria-live', 'polite');
  root.hidden = true;
  player.append(root);
  return root;
}

/** Built from YouTube's own classes, so YouTube's stylesheet gives both the native look and font. */
const tooltipFor = (player: HTMLElement) =>
  own(player, TOOLTIP_CLASS) ??
  create(
    player,
    el(
      'div',
      `ytp-tooltip ytp-bottom ${TOAST_CLASS} ${TOOLTIP_CLASS}`,
      el(
        'div',
        'ytp-tooltip-text-wrapper',
        el(
          'div',
          'ytp-tooltip-bottom-text',
          el('span', 'ytp-tooltip-text yontrols-toast-text'),
          el('div', 'ytp-tooltip-keyboard-shortcut'),
        ),
      ),
    ),
  );

function centerFor(player: HTMLElement): HTMLElement {
  const existing = own(player, CENTER_CLASS);
  if (existing) return existing;
  const root = create(
    player,
    el('div', `ytp-bezel-text-wrapper ${TOAST_CLASS} ${CENTER_CLASS}`, el('div', 'ytp-bezel-text yontrols-toast-text')),
  );
  // YouTube's own message (arrow keys) replaces ours, so they never show both.
  const native = player.querySelector(`.ytp-bezel-text-wrapper:not(.${TOAST_CLASS}) .ytp-bezel-text`);
  if (native) new MutationObserver(() => hideCenter(player)).observe(native, { childList: true, characterData: true, subtree: true });
  return root;
}

function hideCenter(player: HTMLElement): void {
  const el = own(player, CENTER_CLASS);
  if (el && !el.hidden) {
    clearTimeout(timers.get(player));
    el.hidden = true;
  }
}

const anchorUsable = (player: HTMLElement, anchor?: HTMLElement | null): anchor is HTMLElement =>
  !!anchor && anchor.isConnected && anchor.getClientRects().length > 0 && !player.classList.contains('ytp-autohide');

/** Shows a short message in the player: above the anchor if it is visible, otherwise centered near the top. */
export function showToast(player: HTMLElement, text: string, ui: Settings['ui'], options: ToastOptions = {}): void {
  const atAnchor = anchorUsable(player, options.anchor);
  const root = atAnchor ? tooltipFor(player) : centerFor(player);
  const other = own(player, atAnchor ? CENTER_CLASS : TOOLTIP_CLASS);
  if (other) other.hidden = true;
  root.querySelector('.yontrols-toast-text')!.textContent = atAnchor ? (options.anchorText ?? text) : text;
  root.hidden = false;

  if (atAnchor) {
    const shortcut = root.querySelector<HTMLElement>('.ytp-tooltip-keyboard-shortcut')!;
    shortcut.textContent = options.shortcut ?? '';
    shortcut.hidden = !options.shortcut;
    const p = player.getBoundingClientRect();
    const t = root.getBoundingClientRect();
    const a = options.anchor!.getBoundingClientRect();
    const left = a.left + a.width / 2 - t.width / 2 - p.left;
    root.style.left = `${Math.min(Math.max(left, 8), p.width - t.width - 8)}px`;
    root.style.top = `${a.top - p.top - t.height - ANCHOR_GAP}px`;
  }

  clearTimeout(timers.get(player));
  if (!options.persistent) timers.set(player, window.setTimeout(() => (root.hidden = true), ui.toastDuration));
}

export function hideToast(player: HTMLElement): void {
  clearTimeout(timers.get(player));
  for (const el of player.querySelectorAll<HTMLElement>(`:scope > .${TOAST_CLASS}`)) el.hidden = true;
}
