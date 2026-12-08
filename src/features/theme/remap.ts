import { COLOR_PATTERN, parseColor, type Rgb } from '@/shared/color';
import { THEME_VARS, type ThemeVar } from './palette';

/*
 * YouTube's colors come from CSS variables whose names are hashed (`--t3e41d7b17b187f69`)
 * and may change with any release, plus some hard-coded reds. Instead of relying on names,
 * we read YouTube's stylesheets and recognize colors by value:
 *
 * - Tokens: variables defined for the whole page (`html`, `[dark]`, `[light]`) are identified
 *   by their pair of dark and light values, e.g. #0f0f0f / #fff is the page background.
 *   In theme mode each known pair is overridden with a theme color.
 * - Accent: any declaration containing YouTube's red gets a copy with the accent color instead.
 */

const v = (name: ThemeVar) => `var(${THEME_VARS[name]})`;
const alpha = (name: ThemeVar, percent: number) => `color-mix(in srgb, ${v(name)} ${percent}%, transparent)`;
const mix = (a: ThemeVar, percent: number, b: ThemeVar) => `color-mix(in srgb, ${v(a)} ${percent}%, ${v(b)})`;

const key = (c: Rgb) => `${c.r},${c.g},${c.b},${Math.round(c.a * 1000) / 1000}`;
const pairKey = (dark: Rgb, light: Rgb) => `${key(dark)}|${key(light)}`;

/** [dark value, light value, replacement] for YouTube's design tokens. */
const TOKEN_ROLES: [string, string, string][] = [
  ['#0f0f0f', '#fff', v('bg')],
  ['#000', '#fff', v('bg')],
  ['#f1f1f1', '#0f0f0f', v('text')],
  ['#fff', '#0f0f0f', v('text')],
  ['#fff', '#000', v('text')],
  ['#aaa', '#606060', v('text2')],
  ['#212121', '#fff', v('surface')],
  ['#282828', '#fff', v('surface')],
  ['#181818', '#f9f9f9', v('surface')],
  ['#3ea6ff', '#065fd4', v('link')],
  ['#065fd4', '#3ea6ff', v('link')],
  ['#65b8ff', '#0556bf', mix('link', 80, 'text')],
  ['#263850', '#def1ff', mix('link', 25, 'bg')],
  ['#515561', '#dadfe6', mix('link', 35, 'bg')],
  ['#def1ff', '#263850', mix('link', 25, 'text')],
  ['#717171', '#909090', mix('text2', 60, 'bg')],
  ['#909090', '#717171', mix('bg', 45, 'text')],
  ['#606060', '#aaa', mix('bg', 40, 'text')],
  ['#d9d9d9', '#272727', mix('text', 85, 'bg')],
  ['#d9d9d9', '#3f3f3f', mix('text', 85, 'bg')],
  ['#272727', '#d9d9d9', mix('bg', 85, 'text')],
  ['#3f3f3f', '#e5e5e5', mix('text', 20, 'bg')],
  ['#e5e5e5', '#3f3f3f', mix('bg', 20, 'text')],
  ['#e6e6e6', '#0f0f0f', mix('text', 90, 'bg')],
  ['#0f0f0f', '#e6e6e6', mix('bg', 90, 'text')],
];
const ROLE_BY_PAIR = new Map(TOKEN_ROLES.map(([d, l, css]) => [pairKey(parseColor(d)!, parseColor(l)!), css]));

const isRgb = (c: Rgb, r: number, g: number, b: number) => c.r === r && c.g === g && c.b === b;
const percent = (a: number, b: number) => Math.round(((a + b) / 2) * 100);

/** The theme expression replacing a token with these dark and light values, or null to keep it. */
export function tokenRole(dark: Rgb, light: Rgb): string | null {
  const known = ROLE_BY_PAIR.get(pairKey(dark, light));
  if (known) return known;
  // Translucent layers: white on dark / black on light are tints of the text color, the reverse
  // (and YouTube's #0f0f0f scrims) are tints of the background.
  const darkWhite = isRgb(dark, 255, 255, 255);
  const lightWhite = isRgb(light, 255, 255, 255);
  const translucent = dark.a < 1 || light.a < 1;
  if (!translucent) return null;
  if (darkWhite && isRgb(light, 0, 0, 0)) return alpha('text', percent(dark.a, light.a));
  if ((isRgb(dark, 0, 0, 0) || isRgb(dark, 15, 15, 15)) && lightWhite) return alpha('bg', percent(dark.a, light.a));
  return null;
}

type Scope = 'dark' | 'light' | 'base';

/**
 * The scope of a rule that defines page-wide tokens (`html`, `:root`, `[dark]`, `html[dark]`,
 * `[light]`, optionally below a `[color-version]`), or null for any other selector.
 */
export function tokenScope(selector: string): { scope: Scope; variant: string } | null {
  let variant = '';
  const parts = selector.split(',').map((p) =>
    p
      .replace(/\[color-version="([^"]*)"\]/g, (_, name: string) => {
        variant = name;
        return '';
      })
      .trim(),
  );
  let scope: Scope = 'base';
  for (const part of parts) {
    if (part === '' || part === 'html' || part === ':root') continue;
    if (part === '[dark]' || part === 'html[dark]') scope = 'dark';
    else if (part === '[light]' || part === 'html[light]') scope = scope === 'dark' ? 'dark' : 'light';
    else return null;
  }
  return { scope, variant };
}

/** Collects token definitions across stylesheets and turns them into theme overrides. */
export class TokenCollector {
  private tokens = new Map<string, Partial<Record<Scope, Rgb>>>();

  /** Feeds one declaration; ignores everything that is not a page-wide color token. */
  add(selector: string, prop: string, value: string): void {
    if (!prop.startsWith('--')) return;
    const color = parseColor(value);
    if (!color) return;
    const where = tokenScope(selector);
    if (!where) return;
    const id = `${prop}\n${where.variant}`;
    const entry = this.tokens.get(id) ?? {};
    entry[where.scope] = color;
    this.tokens.set(id, entry);
  }

  /** One override rule per recognized token, e.g. `:root, [dark], [light] { --tX: var(...) !important }`. */
  rules(): string[] {
    const out = new Map<string, string>();
    for (const [id, entry] of this.tokens) {
      const name = id.split('\n')[0]!;
      if (out.has(name)) continue;
      const dark = entry.dark ?? entry.base;
      const light = entry.light ?? entry.base;
      if (!dark || !light) continue;
      const role = tokenRole(dark, light);
      if (role) out.set(name, `:root, [dark], [light] { ${name}: ${role} !important; }`);
    }
    return [...out.values()];
  }
}

/** YouTube's reds: brand red #f03, the indicator red, pure red and the old dark red. */
const REDS: [number, number, number][] = [
  [255, 0, 51],
  [225, 0, 45],
  [255, 0, 0],
  [204, 0, 0],
];
/** The pink at the end of the progress bar's gradient. */
const MAGENTA: [number, number, number] = [255, 39, 145];

/** Cheap pre-check before parsing colors in a value. */
const MAYBE_RED = /f03|ff0033|e1002d|#f00\b|ff0000|#c00\b|cc0000|255,\s*0,\s*(?:0|51)\b|225,\s*0,\s*45\b|204,\s*0,\s*0\b|(?<![\w-])red(?![\w-])/i;

const isOneOf = (c: Rgb, list: [number, number, number][]) => list.some(([r, g, b]) => isRgb(c, r, g, b));
const withAlpha = (name: ThemeVar, a: number) => (a >= 1 ? v(name) : alpha(name, Math.round(a * 100)));

/** `value` with YouTube's reds replaced by the accent, or null if it has none. */
export function replaceReds(value: string): string | null {
  if (!MAYBE_RED.test(value)) return null;
  let found = false;
  const replaced = value.replace(COLOR_PATTERN, (match) => {
    const c = parseColor(match);
    if (!c || !isOneOf(c, REDS)) return match;
    found = true;
    return withAlpha('accent', c.a);
  });
  if (!found) return null;
  return replaced.replace(COLOR_PATTERN, (match) => {
    const c = parseColor(match);
    return c && isOneOf(c, [MAGENTA]) ? withAlpha('accentEnd', c.a) : match;
  });
}

/** Wraps `rule` in its enclosing `@media` / `@supports` blocks. */
export const wrapConditions = (rule: string, conditions: string[]) =>
  conditions.reduceRight((inner, cond) => `${cond} { ${inner} }`, rule);

/** The accent override for one declaration, or null if it has no red. */
export function accentRule(selector: string, prop: string, value: string, conditions: string[] = []): string | null {
  const replaced = replaceReds(value);
  return replaced === null ? null : wrapConditions(`${selector} { ${prop}: ${replaced} !important; }`, conditions);
}

/** YouTube's search box has its own, readable variable names (and hsl() values). */
const SEARCHBOX: [string, string][] = [
  ['background', v('bg')],
  ['text-color', v('text')],
  ['border-color', alpha('text', 20)],
  ['legacy-border-color', alpha('text', 20)],
  ['legacy-border-shadow-color', 'transparent'],
  ['legacy-button-color', alpha('text', 8)],
  ['legacy-button-hover-color', alpha('text', 12)],
  ['legacy-button-focus-color', alpha('text', 12)],
  ['legacy-button-border-color', alpha('text', 20)],
  ['legacy-button-hover-border-color', alpha('text', 20)],
  ['legacy-button-icon-color', v('text')],
];

/** Inline colors YouTube puts on formatted text (descriptions, comments), per light/dark mode. */
const INLINE_COLORS: [string, string][] = [
  ['color: rgb(255, 255, 255)', v('text')],
  ['color: rgb(241, 241, 241)', v('text')],
  ['color: rgb(15, 15, 15)', v('text')],
  ['color: rgb(3, 3, 3)', v('text')],
  ['color: rgb(19, 19, 19)', v('text')],
  ['color: rgb(62, 166, 255)', v('link')],
  ['color: rgb(6, 95, 212)', v('link')],
  ['color: rgb(170, 170, 170)', v('text2')],
  ['color: rgb(96, 96, 96)', v('text2')],
];
const inlineColorRule = ([decl, css]: [string, string]) => {
  const attr = [`[style^="${decl}"]`, `[style*="; ${decl}"]`];
  const scopes = ['.ytAttributedStringHost', '.ytIconWrapperHost'];
  const selectors = scopes.flatMap((scope) => attr.flatMap((a) => [`${scope}${a}`, `${scope} ${a}`]));
  return `${selectors.join(', ')} { color: ${css} !important; }`;
};

/** Theme overrides that need no scanning. */
export const STATIC_THEME_RULES = [
  `:root, [dark], [light] { ${SEARCHBOX.map(([name, css]) => `--ytd-searchbox-${name}: ${css} !important`).join('; ')}; }`,
  // The newer search box has dark variants with fixed colors.
  `.ytSearchboxComponentInputBox { background-color: ${v('bg')} !important; border-color: ${alpha('text', 20)} !important; }`,
  `.ytSearchboxComponentInputBox.ytSearchboxComponentInputBoxHasFocus { border-color: ${v('link')} !important; }`,
  `.ytSearchboxComponentHost, .ytSearchboxComponentInput { color: ${v('text')} !important; }`,
  `.ytSearchboxComponentSearchButton { background-color: ${alpha('text', 8)} !important; border-color: ${alpha('text', 20)} !important; color: ${v('text')} !important; }`,
  // Ambient mode: a glow of the video around the player, dark and fixed; it doesn't fit a theme.
  '#cinematics, #cinematics-container, #cinematics-full-bleed-container { display: none !important; }',
  ...INLINE_COLORS.map(inlineColorRule),
  ['rgba(255, 255, 255, 0.1)', 'rgba(0, 0, 0, 0.05)']
    .map((c) => `.ytAttributedStringHost [style*="background-color: ${c}"]`)
    .join(', ') + ` { background-color: ${alpha('text', 8)} !important; }`,
];

/** Red in SVG attributes (YouTube's logo, the big play button), which no stylesheet mentions. */
export const STATIC_ACCENT_RULES = [
  `[fill="#ff0033" i], [fill="#f03" i], [fill="#ff0000" i], [fill="red" i] { fill: ${v('accent')} !important; }`,
];
