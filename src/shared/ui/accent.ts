import { resolveTheme } from '@/features/theme/palette';
import { darken, fitAccent, readSystemAccent, shadeForWhiteText, toHex } from '../color';
import type { Settings } from '../settings/schema';

const PROPS = ['--accent', '--accent-strong', '--accent-strong-hover'] as const;

/**
 * Uses the custom theme's or the system's accent color on an extension page instead of
 * YouTube's red (see page.css), adjusted so it stays readable in light and dark mode.
 */
export function applyPageAccent(s: Settings, root: HTMLElement = document.documentElement): void {
  const { accent } = resolveTheme(s, readSystemAccent());
  if (!accent) {
    for (const p of PROPS) root.style.removeProperty(p);
    return;
  }
  const fitted = fitAccent(accent);
  const strong = shadeForWhiteText(fitted);
  root.style.setProperty('--accent', toHex(fitted));
  root.style.setProperty('--accent-strong', toHex(strong));
  root.style.setProperty('--accent-strong-hover', toHex(darken(strong, 0.06)));
}

/** Calls `listener` when the system's accent color may have changed (the page regains focus). */
export function onSystemAccentChange(listener: () => void, signal?: AbortSignal): void {
  window.addEventListener('focus', listener, { signal });
}
