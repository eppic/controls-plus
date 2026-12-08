/** sRGB color with channels 0–255 and alpha 0–1. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED: Record<string, Rgb> = {
  white: { r: 255, g: 255, b: 255, a: 1 },
  black: { r: 0, g: 0, b: 0, a: 1 },
  red: { r: 255, g: 0, b: 0, a: 1 },
  transparent: { r: 0, g: 0, b: 0, a: 0 },
};

/** Matches the color notations `parseColor` understands, for scanning CSS values. */
export const COLOR_PATTERN = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|(?<![\w-])(?:white|black|red|transparent)(?![\w-])/gi;

/** Parses `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`/`rgba()` and a few names. Returns null otherwise. */
export function parseColor(input: string): Rgb | null {
  const s = input.trim().toLowerCase();
  if (s in NAMED) return { ...NAMED[s]! };
  const hex = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (hex) {
    if (![3, 4, 6, 8].includes(hex.length)) return null;
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? Math.round((n(6) / 255) * 1000) / 1000 : 1 };
  }
  const fn = /^rgba?\(([^)]*)\)$/.exec(s)?.[1];
  if (fn) {
    const parts = fn.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    const channel = (p: string) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const [r, g, b] = parts.slice(0, 3).map(channel) as [number, number, number];
    const a = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a };
  }
  return null;
}

const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');

/** `#rrggbb`, ignoring alpha. */
export const toHex = (c: Rgb): string => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;

/** True for a `#rrggbb` string. */
export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(c: Rgb): number {
  return 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

interface Oklch {
  l: number;
  c: number;
  h: number;
}

function toOklch(c: Rgb): Oklch {
  const [r, g, b] = [toLinear(c.r), toLinear(c.g), toLinear(c.b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}

/** Linear sRGB channels of an OKLCH color; may lie outside 0–1 (out of gamut). */
function oklchToLinear({ l: L, c, h }: Oklch): [number, number, number] {
  const A = c * Math.cos(h);
  const B = c * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb: number[]) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** OKLCH to sRGB, reducing chroma until the color fits into sRGB. */
function fromOklch(color: Oklch): Rgb {
  let rgb = oklchToLinear(color);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = color.c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear({ ...color, c: mid }))) lo = mid;
      else hi = mid;
    }
    rgb = oklchToLinear({ ...color, c: lo });
  }
  const [r, g, b] = rgb.map((v) => Math.round(fromLinear(Math.min(1, Math.max(0, v))))) as [number, number, number];
  return { r, g, b, a: 1 };
}

/**
 * The color closest to `color` (same hue and, where possible, chroma; only the
 * lightness changes) that passes `ok`. Returns `color` itself if it already passes,
 * or null if no lightness does.
 */
export function nearestLightness(color: Rgb, ok: (c: Rgb) => boolean): Rgb | null {
  const solid = { ...color, a: 1 };
  if (ok(solid)) return solid;
  const base = toOklch(solid);
  for (let d = 0.005; d <= 1; d += 0.005) {
    for (const l of [base.l - d, base.l + d]) {
      if (l < 0 || l > 1) continue;
      const candidate = fromOklch({ ...base, l });
      if (ok(candidate)) return candidate;
    }
  }
  return null;
}

const WHITE: Rgb = { r: 255, g: 255, b: 255, a: 1 };
/** YouTube's dark background. */
const NEAR_BLACK: Rgb = { r: 15, g: 15, b: 15, a: 1 };
/** Contrast WCAG asks of graphical elements and large text. */
export const UI_CONTRAST = 3;
/** Contrast WCAG asks of normal text. */
export const TEXT_CONTRAST = 4.5;

/**
 * Fits an accent color for use on YouTube and our pages: it must stand out against
 * light and dark backgrounds, and carry white text (badges) as well as YouTube's own red does.
 */
export function fitAccent(color: Rgb): Rgb {
  const ok = (c: Rgb) => contrast(c, WHITE) >= UI_CONTRAST && contrast(c, NEAR_BLACK) >= UI_CONTRAST;
  return nearestLightness(color, ok) ?? { r: 255, g: 0, b: 51, a: 1 };
}

/** A darker shade of `color` that carries white text at normal text size. */
export function shadeForWhiteText(color: Rgb): Rgb {
  const base = toOklch({ ...color, a: 1 });
  for (let l = base.l; l >= 0; l -= 0.005) {
    const c = fromOklch({ ...base, l });
    if (contrast(c, WHITE) >= TEXT_CONTRAST) return c;
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}

/** `color` with its OKLCH lightness lowered by `amount` (0–1). */
export function darken(color: Rgb, amount: number): Rgb {
  const base = toOklch(color);
  return fromOklch({ ...base, l: Math.max(0, base.l - amount) });
}

/**
 * The browser's accent color (CSS `AccentColor`, which follows the operating system),
 * or null if the browser does not provide one.
 */
export function readSystemAccent(doc: Document = document): Rgb | null {
  const root = doc.documentElement;
  if (!root) return null;
  const probe = doc.createElement('span');
  probe.style.color = 'AccentColor';
  if (!probe.style.color) return null;
  probe.style.display = 'none';
  root.append(probe);
  const color = parseColor(getComputedStyle(probe).color);
  probe.remove();
  return color && color.a > 0 ? color : null;
}
