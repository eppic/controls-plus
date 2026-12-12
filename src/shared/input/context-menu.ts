import { playerForInput } from '../player/player';
import type { Settings } from '../settings/schema';

/**
 * Context menu handling for the right mouse button as a wheel modifier.
 *
 * - A right-button press used for "right button + wheel" never opens a menu.
 * - With `openOnRelease`, the player's menu opens when the button is released
 *   instead of when it is pressed (Linux and macOS open it on press). The menu
 *   event is held back on press and dispatched again on release.
 */

/** The menu opens on release while an enabled feature uses the right button as a modifier. */
export function openMenuOnRelease(s: Settings): boolean {
  return (
    (s.speed.enabled && s.speed.wheelModifiers.includes('rightButton')) ||
    (s.volume.enabled && s.volume.wheelModifiers.includes('rightButton'))
  );
}

let rightDown = false;
let usedDuringPress = false;
let deferred: { target: EventTarget; init: MouseEventInit } | null = null;
const replayed = new WeakSet<Event>();

const youtubeMenuOpen = () =>
  [...document.querySelectorAll<HTMLElement>('.ytp-contextmenu')].some(
    (m) => m.style.display !== 'none' && m.getClientRects().length > 0,
  );

export function markRightButtonUsed(): void {
  usedDuringPress = true;
  deferred = null;
  // Menu already open (opened on press without the release option): close it.
  for (const menu of document.querySelectorAll<HTMLElement>('.ytp-contextmenu')) menu.style.display = 'none';
}

export function installContextMenuGuard(signal: AbortSignal, openOnRelease: () => boolean): void {
  const capture = { capture: true, signal };

  window.addEventListener(
    'mousedown',
    (e) => {
      if (e.button !== 2) return;
      rightDown = true;
      usedDuringPress = false;
      deferred = null;
    },
    capture,
  );

  window.addEventListener(
    'contextmenu',
    (e) => {
      if (replayed.has(e)) return;
      if (usedDuringPress) {
        usedDuringPress = false;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      // While YouTube's menu is open, a second right click shows the browser menu: leave it alone.
      // The newer embedded player has no menu of its own: a plain right click there shows none
      // (Shift + right click still shows Firefox's).
      if (rightDown && openOnRelease() && playerForInput(e.target) && !youtubeMenuOpen()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const { clientX, clientY, screenX, screenY } = e;
        deferred = { target: e.target!, init: { clientX, clientY, screenX, screenY } };
      }
    },
    capture,
  );

  window.addEventListener(
    'mouseup',
    (e) => {
      if (e.button !== 2) return;
      rightDown = false;
      const pending = deferred;
      deferred = null;
      if (!pending || usedDuringPress) return;
      const menuEvent = new MouseEvent('contextmenu', {
        ...pending.init,
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 2,
      });
      replayed.add(menuEvent);
      pending.target.dispatchEvent(menuEvent);
    },
    capture,
  );
}
