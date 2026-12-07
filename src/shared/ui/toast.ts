import type { Settings } from '../settings/schema';

export interface ToastOptions {
  /** Element to show the tooltip above (used when the toast position is "button"). */
  anchor?: HTMLElement | null;
  /** Stay visible until `hideToast` is called (e.g. while hovering). */
  persistent?: boolean;
}

const TOAST_CLASS = 'yontrols-toast';
const timers = new WeakMap<HTMLElement, number>();

function toastFor(player: HTMLElement): HTMLElement {
  let el = player.querySelector<HTMLElement>(`:scope > .${TOAST_CLASS}`);
  if (!el) {
    el = document.createElement('div');
    el.className = TOAST_CLASS;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    player.append(el);
  }
  return el;
}

const anchorUsable = (player: HTMLElement, anchor?: HTMLElement | null): anchor is HTMLElement =>
  !!anchor && anchor.isConnected && anchor.getClientRects().length > 0 && !player.classList.contains('ytp-autohide');

/** Shows a short message in the player, either above an anchor (tooltip style) or centered. */
export function showToast(player: HTMLElement, text: string, ui: Settings['ui'], options: ToastOptions = {}): void {
  const el = toastFor(player);
  el.textContent = text;
  const atAnchor = ui.toastPosition === 'button' && anchorUsable(player, options.anchor);
  el.classList.toggle('yontrols-toast--tooltip', atAnchor);
  el.classList.toggle('yontrols-toast--center', !atAnchor);
  el.style.left = '';
  el.style.top = '';
  el.hidden = false;

  if (atAnchor) {
    const p = player.getBoundingClientRect();
    const a = options.anchor!.getBoundingClientRect();
    const t = el.getBoundingClientRect();
    const left = Math.min(Math.max(a.left + a.width / 2 - t.width / 2 - p.left, 8), p.width - t.width - 8);
    el.style.left = `${left}px`;
    el.style.top = `${a.top - p.top - t.height - 8}px`;
  }

  clearTimeout(timers.get(player));
  if (!options.persistent) timers.set(player, window.setTimeout(() => (el.hidden = true), ui.toastDuration));
}

export function hideToast(player: HTMLElement): void {
  clearTimeout(timers.get(player));
  const el = player.querySelector<HTMLElement>(`:scope > .${TOAST_CLASS}`);
  if (el) el.hidden = true;
}
