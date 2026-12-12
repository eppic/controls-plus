import type { Settings, ThemeColors } from '@/shared/settings/schema';
import { accentForWhiteText, isDark, readableAccent, resolveTheme } from './palette';

const ACCENT_PROPS = ['--accent', '--accent-strong', '--accent-strong-hover'] as const;
const COLOR_PROPS = ['color-scheme', '--bg', '--surface', '--surface-hover', '--text', '--text-secondary', '--border'] as const;

/** The page variables (see page.css) for a custom theme's colors. */
function themeProps(c: ThemeColors): Record<(typeof COLOR_PROPS)[number], string> {
  return {
    // Also switches page.css's light-dark() colors (notices, warnings) to the theme's scheme.
    'color-scheme': isDark(c) ? 'dark' : 'light',
    '--bg': c.background,
    '--surface': c.surface,
    '--surface-hover': `color-mix(in oklab, ${c.surface} 88%, ${c.text})`,
    '--text': c.text,
    '--text-secondary': c.textSecondary,
    '--border': `color-mix(in srgb, ${c.text} 12%, transparent)`,
  };
}

/**
 * Colors an extension page like the theme instead of YouTube's look (see page.css): a custom
 * theme sets all its colors, the system accent mode only the accent. The accent is adjusted so
 * it stays readable in light and dark mode.
 */
export function applyPageTheme(s: Settings, root: HTMLElement = document.documentElement): void {
  const { accent, colors } = resolveTheme(s);
  if (colors) for (const [prop, value] of Object.entries(themeProps(colors))) root.style.setProperty(prop, value);
  else for (const p of COLOR_PROPS) root.style.removeProperty(p);

  if (!accent) {
    for (const p of ACCENT_PROPS) root.style.removeProperty(p);
    return;
  }
  const fitted = readableAccent(accent);
  root.style.setProperty('--accent', fitted);
  root.style.setProperty('--accent-strong', accentForWhiteText(fitted));
  root.style.setProperty('--accent-strong-hover', accentForWhiteText(fitted, 0.06));
}
