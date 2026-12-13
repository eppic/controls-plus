import type { Settings } from '@/shared/settings/schema';
import { watchSettings } from '@/shared/settings/store';
import { onSystemMotionChange, reduceMotion } from '@/shared/ui/motion';

/** On `<html>` while on: theater mode fills the window (content/style.css). */
export const FILL_CLASS = 'controlsplus-fill-theater';
/** On `<html>` while on: YouTube's top bar slides up in that theater mode, leaving a strip to hover. */
export const TUCK_CLASS = 'controlsplus-tuck-masthead';
/** On `<html>` while animations are reduced: the top bar jumps instead of sliding. */
export const TUCK_INSTANT_CLASS = 'controlsplus-tuck-masthead-instant';
/** On `<html>` while the page is scrolled to the very top: only then is the top bar tucked away. */
export const PAGE_TOP_CLASS = 'controlsplus-page-top';

/**
 * Theater mode fills the browser window below YouTube's top bar instead of leaving room for the
 * title, likes and so on; they follow when scrolling down. Only CSS: YouTube's player follows the
 * size of its container itself. Only YouTube itself, not embedded players (no theater mode there).
 */
export function startFillTheater(signal: AbortSignal): void {
  if (window !== window.top) return;
  const root = document.documentElement;
  root.classList.add(FILL_CLASS);
  signal.addEventListener('abort', () => root.classList.remove(FILL_CLASS), { once: true });
}

/**
 * In the window-filling theater mode, YouTube's top bar slides up and leaves its lowest quarter
 * visible while the page is at its very top; scrolled down, it is back. It is also back with the
 * mouse on it, while something in it has focus (e.g. the search with "/") or while one of its
 * menus is open. `settings` gives the settings at the start.
 */
export function startTuckMasthead(signal: AbortSignal, settings: Settings): void {
  if (window !== window.top) return;
  const root = document.documentElement;
  let ui = settings.ui;
  const sync = () => root.classList.toggle(TUCK_INSTANT_CLASS, reduceMotion(ui));
  root.classList.add(TUCK_CLASS);
  sync();
  onSystemMotionChange(sync, signal);
  const syncTop = () => root.classList.toggle(PAGE_TOP_CLASS, window.scrollY <= 0);
  syncTop();
  window.addEventListener('scroll', syncTop, { passive: true, signal });
  const unwatch = watchSettings((s) => {
    ui = s.ui;
    sync();
  });
  signal.addEventListener(
    'abort',
    () => {
      unwatch();
      root.classList.remove(TUCK_CLASS, TUCK_INSTANT_CLASS, PAGE_TOP_CLASS);
    },
    { once: true },
  );
}
