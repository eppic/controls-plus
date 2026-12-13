import { contrast, luminance, parseColor } from '@/shared/color';
import { findTheme, type Settings, type ThemeColors } from '@/shared/settings/schema';

/**
 * What gets applied to YouTube:
 * - `off`: nothing.
 * - `accent`: only YouTube's red is replaced (by the system's accent color, CSS `AccentColor`).
 * - `theme`: a theme recolors the whole site.
 * - `css`: the user's own CSS, as it is.
 */
export interface ThemeState {
  mode: 'off' | 'accent' | 'theme' | 'css';
  /** Replaces YouTube's red, in `accent` and `theme` mode: any CSS color. */
  accent: string | null;
  /** Set in `theme` mode. */
  colors: ThemeColors | null;
  /** Set in `css` mode. */
  css: string;
}

const OFF: ThemeState = { mode: 'off', accent: null, colors: null, css: '' };

/**
 * `color` moved into a lightness range where it stands out on light and dark backgrounds alike
 * (roughly 3:1 against white and YouTube's near-black), keeping its hue.
 */
export const readableAccent = (color: string) => `oklch(from ${color} clamp(0.55, l, 0.65) c h)`;

/** A darker shade of `color` that carries white text. */
export const accentForWhiteText = (color: string, darker = 0) => `oklch(from ${color} calc(min(l, 0.5) - ${darker}) c h)`;

/** What to apply, given the settings. */
export function resolveTheme(s: Settings): ThemeState {
  switch (s.theme.mode) {
    case 'accent':
      return { ...OFF, mode: 'accent', accent: readableAccent('AccentColor') };
    case 'custom': {
      const colors = findTheme(s, s.theme.selected);
      return colors ? { ...OFF, mode: 'theme', accent: colors.accent, colors } : OFF;
    }
    case 'css':
      return s.theme.css.trim() ? { ...OFF, mode: 'css', css: s.theme.css } : OFF;
    default:
      return OFF;
  }
}

/** True if the theme's background is dark. */
export const isDark = (colors: ThemeColors): boolean => luminance(parseColor(colors.background)!) < 0.2;

/** Names of the CSS variables the remapped YouTube styles refer to. */
export const THEME_VARS = {
  bg: '--controlsplus-theme-bg',
  surface: '--controlsplus-theme-surface',
  text: '--controlsplus-theme-text',
  text2: '--controlsplus-theme-text2',
  link: '--controlsplus-theme-link',
  accent: '--controlsplus-theme-accent',
  accentEnd: '--controlsplus-theme-accent-end',
} as const;
export type ThemeVar = keyof typeof THEME_VARS;

/** The `:root` block defining the variables for `state`; empty while off. */
export function themeVariablesCss(state: ThemeState): string {
  if (!state.accent) return '';
  const decls: string[] = [
    `${THEME_VARS.accent}: ${state.accent}`,
    // YouTube's progress bar fades from red into pink; ours from the accent into a lighter shade.
    `${THEME_VARS.accentEnd}: color-mix(in oklab, var(${THEME_VARS.accent}) 70%, #fff)`,
  ];
  if (state.colors) {
    const c = state.colors;
    decls.push(
      `${THEME_VARS.bg}: ${c.background}`,
      `${THEME_VARS.surface}: ${c.surface}`,
      `${THEME_VARS.text}: ${c.text}`,
      `${THEME_VARS.text2}: ${c.textSecondary}`,
      `${THEME_VARS.link}: ${c.link}`,
      `color-scheme: ${isDark(c) ? 'dark' : 'light'}`,
    );
  }
  return `:root { ${decls.join('; ')}; }`;
}

export type ContrastIssue = 'text' | 'textSecondary' | 'accent' | 'link';

/** Color pairs of a theme that are hard to read. */
export function contrastIssues(c: ThemeColors): ContrastIssue[] {
  const bg = parseColor(c.background)!;
  const checks: [ContrastIssue, number][] = [
    ['text', 4.5],
    ['textSecondary', 3],
    ['accent', 3],
    ['link', 3],
  ];
  return checks.filter(([key, min]) => contrast(parseColor(c[key])!, bg) < min).map(([key]) => key);
}
