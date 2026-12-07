import type { Settings } from '../settings/schema';

export interface ToastOptions {
  /** Element to show the tooltip above. Without a visible anchor the toast is centered in the player. */
  anchor?: HTMLElement | null;
  /** Stay visible until `hideToast` is called (e.g. while hovering). */
  persistent?: boolean;
  /** Keyboard shortcut shown as a badge next to the text, like YouTube's own tooltips. */
  shortcut?: string | null;
}

const TOAST_CLASS = 'yontrols-toast';
/** Distance between the button and the tooltip, as in YouTube's own player. */
const ANCHOR_GAP = 22;
const timers = new WeakMap<HTMLElement, number>();

interface ToastParts {
  root: HTMLElement;
  text: HTMLElement;
  shortcut: HTMLElement;
}

/**
 * Builds the toast from YouTube's own tooltip classes, so YouTube's stylesheet
 * gives it the native look and font.
 */
function toastFor(player: HTMLElement): ToastParts {
  let root = player.querySelector<HTMLElement>(`:scope > .${TOAST_CLASS}`);
  if (!root) {
    root = document.createElement('div');
    root.className = `ytp-tooltip ytp-bottom ${TOAST_CLASS}`;
    root.setAttribute('aria-live', 'polite');
    const wrapper = document.createElement('div');
    wrapper.className = 'ytp-tooltip-text-wrapper';
    const bottom = document.createElement('div');
    bottom.className = 'ytp-tooltip-bottom-text';
    const text = document.createElement('span');
    text.className = 'ytp-tooltip-text';
    const shortcut = document.createElement('div');
    shortcut.className = 'ytp-tooltip-keyboard-shortcut';
    bottom.append(text, shortcut);
    wrapper.append(bottom);
    root.append(wrapper);
    player.append(root);
  }
  return {
    root,
    text: root.querySelector('.ytp-tooltip-text')!,
    shortcut: root.querySelector('.ytp-tooltip-keyboard-shortcut')!,
  };
}

const anchorUsable = (player: HTMLElement, anchor?: HTMLElement | null): anchor is HTMLElement =>
  !!anchor && anchor.isConnected && anchor.getClientRects().length > 0 && !player.classList.contains('ytp-autohide');

/** Shows a short message in the player, above the anchor if it is visible, otherwise centered. */
export function showToast(player: HTMLElement, text: string, ui: Settings['ui'], options: ToastOptions = {}): void {
  const { root, text: textEl, shortcut } = toastFor(player);
  textEl.textContent = text;
  shortcut.textContent = options.shortcut ?? '';
  shortcut.hidden = !options.shortcut;
  root.hidden = false;

  const p = player.getBoundingClientRect();
  const t = root.getBoundingClientRect();
  const atAnchor = anchorUsable(player, options.anchor);
  root.classList.toggle('yontrols-toast--center', !atAnchor);
  if (atAnchor) {
    const a = options.anchor!.getBoundingClientRect();
    const left = a.left + a.width / 2 - t.width / 2 - p.left;
    root.style.left = `${Math.min(Math.max(left, 8), p.width - t.width - 8)}px`;
    root.style.top = `${a.top - p.top - t.height - ANCHOR_GAP}px`;
  } else {
    root.style.left = `${(p.width - t.width) / 2}px`;
    root.style.top = `${p.height * 0.1}px`;
  }

  clearTimeout(timers.get(player));
  if (!options.persistent) timers.set(player, window.setTimeout(() => (root.hidden = true), ui.toastDuration));
}

export function hideToast(player: HTMLElement): void {
  clearTimeout(timers.get(player));
  const el = player.querySelector<HTMLElement>(`:scope > .${TOAST_CLASS}`);
  if (el) el.hidden = true;
}
