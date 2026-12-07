import type { Settings } from '../settings/schema';

const query = () => window.matchMedia('(prefers-reduced-motion: reduce)');

/** True if animations should be reduced, following the browser unless overridden. */
export function reduceMotion(ui: Settings['ui']): boolean {
  if (ui.reducedMotion === 'system') return query().matches;
  return ui.reducedMotion === 'on';
}

/** Calls `listener` when the browser's reduced-motion preference changes. */
export function onSystemMotionChange(listener: () => void, signal?: AbortSignal): void {
  query().addEventListener('change', listener, { signal });
}

/** Toggles the `reduce-motion` class on the root element for extension pages. */
export function applyMotionClass(ui: Settings['ui'], root: HTMLElement = document.documentElement): void {
  root.classList.toggle('reduce-motion', reduceMotion(ui));
}
