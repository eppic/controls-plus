import { isTypingTarget } from '@/shared/dom';
import { PLAYER_SELECTOR, playerForInput } from '@/shared/player/player';

/** On `<html>` while the block is on: hides the grid and its button (content/style.css). */
export const NO_GRID_CLASS = 'controlsplus-no-fullscreen-grid';
/** YouTube's menus and anything else that scrolls on its own keep the wheel. */
const MENUS = '.ytp-settings-menu, .ytp-popup';

const inFullscreenPlayer = () => {
  const fullscreen = document.fullscreenElement;
  return !!fullscreen && (fullscreen.matches(PLAYER_SELECTOR) || !!fullscreen.querySelector(PLAYER_SELECTOR));
};

/** True if something between `target` and `player` scrolls vertically, like a panel in the player. */
function inScroller(target: Element, player: Element): boolean {
  for (let el: Element | null = target; el && el !== player; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  return false;
}

/**
 * In fullscreen, scrolling down (or YouTube's key V) brings up a grid of recommendations below
 * the video. While on, the wheel never reaches YouTube there and the grid, its "More videos"
 * button and V are gone. Our own wheel controls listen on `window` before this (document,
 * capture phase) and keep working. Only YouTube itself, not embedded players.
 */
export function startFullscreenScrollBlock(signal: AbortSignal): void {
  if (window !== window.top) return;
  const root = document.documentElement;
  root.classList.add(NO_GRID_CLASS);
  signal.addEventListener('abort', () => root.classList.remove(NO_GRID_CLASS), { once: true });

  document.addEventListener(
    'wheel',
    (e) => {
      if (!inFullscreenPlayer() || !(e.target instanceof Element)) return;
      const player = playerForInput(e.target);
      if (!player || e.target.closest(MENUS) || inScroller(e.target, player)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, passive: false, signal },
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'v' && e.key !== 'V') return;
      if (e.ctrlKey || e.altKey || e.metaKey || !inFullscreenPlayer() || isTypingTarget(e)) return;
      e.stopImmediatePropagation();
    },
    { capture: true, signal },
  );
}
