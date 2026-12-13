import { isHexColor } from '../color';
import { type Keymap, normalizeKeymap } from '../hotkeys/keymap';
import { CLICK_MODES, type ClickMode } from '../toggle';
import { THEME_PRESETS } from './theme-presets';

// Allowed values of the settings with a fixed set of choices; the types are derived from them.
export const WHEEL_MODIFIERS = ['ctrl', 'shift', 'alt', 'rightButton'] as const;
export type WheelModifier = (typeof WHEEL_MODIFIERS)[number];
export const REDUCED_MOTION = ['system', 'on', 'off'] as const;
export type ReducedMotion = (typeof REDUCED_MOTION)[number];
/** Language of our pages and player UI; 'system' follows the browser's language. */
export const LANGUAGES = ['system', 'en', 'de'] as const;
export type Language = (typeof LANGUAGES)[number];
/** 'first': left of other extensions' player buttons; 'youtube': right of them, next to YouTube's own. */
export const BUTTON_POSITIONS = ['first', 'youtube'] as const;
export type PlayerButtonPosition = (typeof BUTTON_POSITIONS)[number];
export const NEW_VIDEO_SPEED = ['default', 'tab', 'global'] as const;
export type NewVideoSpeed = (typeof NEW_VIDEO_SPEED)[number];
/** 'youtube': leave the volume to YouTube. */
export const NEW_VIDEO_VOLUME = ['youtube', ...NEW_VIDEO_SPEED] as const;
export type NewVideoVolume = (typeof NEW_VIDEO_VOLUME)[number];
/**
 * Quality a video starts at: 'auto' leaves it to YouTube; 'screen' and 'player' are computed
 * from the screen's or the player's size; the others are a resolution (height in pixels).
 */
export const QUALITY_TARGETS = ['auto', 'screen', 'player', '4320', '2160', '1440', '1080', '720', '480', '360', '240', '144'] as const;
export type QualityTarget = (typeof QUALITY_TARGETS)[number];
/** For playlists, Shorts and embedded players: 'same' uses the setting for videos. */
export const QUALITY_OVERRIDES = ['same', ...QUALITY_TARGETS] as const;
export type QualityOverride = (typeof QUALITY_OVERRIDES)[number];
/** 'noAv1': VP9 instead of AV1; 'h264': H.264 (MP4) instead of VP9 and AV1. */
export const QUALITY_CODECS = ['auto', 'noAv1', 'h264'] as const;
export type QualityCodec = (typeof QUALITY_CODECS)[number];

export interface Hotkey {
  /** Normalized `KeyboardEvent.key` (single letters lowercase, see `normalizeKey`). */
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

/**
 * Every one of our actions and YouTube's shortcuts has one key or none: its default
 * (`ActionInfo.defaultHotkey`, `YOUTUBE_SHORTCUTS`) unless the user changed it. See `hotkeys/keymap.ts`.
 */
export interface HotkeySettings {
  /** The user's changes, by action or shortcut id; null: no key. */
  keys: Keymap;
}

/** Colors of a custom YouTube theme, as `#rrggbb`. */
export interface ThemeColors {
  background: string;
  /** Raised surfaces: menus, dialogs, cards. */
  surface: string;
  text: string;
  textSecondary: string;
  /** Replaces YouTube's red (progress bar, logo, badges). */
  accent: string;
  link: string;
}

/** A theme the user made: a copy of another theme, with its own name and colors. */
export interface UserTheme {
  id: string;
  name: string;
  colors: ThemeColors;
}

/**
 * - `off`: YouTube's own colors.
 * - `accent`: the system's accent color replaces YouTube's red, on YouTube and in our pages.
 * - `custom`: a built-in or own theme recolors YouTube.
 * - `css`: the user's own CSS is added to YouTube.
 */
export const THEME_MODES = ['off', 'accent', 'custom', 'css'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export interface Settings {
  ui: {
    /** Milliseconds a toast stays visible after a change by wheel or hotkey. */
    toastDuration: number;
    /** 'system' follows the browser's prefers-reduced-motion. */
    reducedMotion: ReducedMotion;
    language: Language;
  };
  input: {
    invertMouseWheel: boolean;
    /** Pixel-based wheel events (trackpads) usually use natural scrolling, so they are inverted by default. */
    invertTrackpad: boolean;
    /** Accumulated pixels per step for pixel-based wheel events. */
    trackpadThreshold: number;
    /** The wheel over player controls that react to it (e.g. speed button, volume control) works without a modifier. */
    wheelOverControls: boolean;
    /** In fullscreen, the wheel doesn't scroll to YouTube's recommendations (see features/fullscreen-scroll). */
    blockFullscreenScroll: boolean;
  };
  player: {
    /** Hide YouTube's player controls after `hideDelay` instead of YouTube's own delay (about 3 s). */
    customHideDelay: boolean;
    /** Milliseconds without mouse movement before the player controls hide. */
    hideDelay: number;
    /** "Controls Plus Settings" as the last entry of the player's right-click menu. */
    settingsInContextMenu: boolean;
    /** Where our player buttons go relative to other extensions' buttons. */
    buttonPosition: PlayerButtonPosition;
    /** Also work in YouTube players embedded in other websites (see embed.content.ts). */
    embeds: boolean;
    /** Switch YouTube's "Stable Volume" off whenever a video starts with it on (see features/stable-volume). */
    stableVolumeOff: boolean;
    /** Theater mode fills the browser window (see features/fill-theater). */
    fillTheater: boolean;
    /** In that theater mode, YouTube's top bar slides up until hovered (see features/fill-theater). */
    fillTheaterTuckMasthead: boolean;
  };
  hotkeys: HotkeySettings;
  speed: {
    enabled: boolean;
    showButton: boolean;
    step: number;
    /** Use `defaultSpeed` as the default; otherwise the default is 1×. */
    customDefault: boolean;
    defaultSpeed: number;
    /** 'tab': last speed of this tab (survives reloads); 'global': last speed of any tab. */
    onNewVideo: NewVideoSpeed;
    playlistNormalSpeed: boolean;
    /** Reset to the default speed when a paused video is resumed. */
    resetOnPlay: boolean;
    /** The fixed modes jump to the default speed. */
    clickMode: ClickMode;
    wheelModifiers: WheelModifier[];
  };
  volume: {
    enabled: boolean;
    /** Percentage points per wheel notch or hotkey press. */
    step: number;
    /** Below 10 %, steps of 1. */
    fineSteps: boolean;
    /** Use `defaultVolume` as the default; otherwise the default is 100 %. */
    customDefault: boolean;
    defaultVolume: number;
    /** 'tab': last volume of this tab (survives reloads); 'global': last volume of any tab. */
    onNewVideo: NewVideoVolume;
    /** The fixed modes jump to the default volume. */
    clickMode: ClickMode;
    wheelModifiers: WheelModifier[];
    /** Allow going above 100 % (amplified with Web Audio). */
    boost: boolean;
    boostMax: number;
    /** Right or middle click on YouTube's speaker icon switches between mono and stereo. */
    monoOnRightOrMiddleClick: boolean;
  };
  quality: {
    enabled: boolean;
    /** Videos on watch pages (and everywhere else without an own setting below). */
    normal: QualityTarget;
    /** Videos in a playlist; with an own setting, a quality chosen in the playlist carries over to its next videos. */
    playlist: QualityOverride;
    shorts: QualityOverride;
    /** Players embedded in other websites (only while `player.embeds` is on). */
    embeds: QualityOverride;
    /** Set the quality again whenever YouTube changes it; otherwise only when a video starts. */
    hold: boolean;
    /** YouTube Premium's higher bitrate version ("1080p Premium") where it is offered. */
    preferPremium: boolean;
    /** Takes effect on the next page load (see quality/codec.ts). */
    codec: QualityCodec;
  };
  shorts: {
    /** Open every short on the normal video page (by hand: "Open as video" in its right-click menu). */
    openAsVideos: boolean;
    /** Shorts opened as videos, either way, loop with YouTube's own Loop. */
    loop: boolean;
  };
  sponsorBlock: {
    /** One button of ours instead of SponsorBlock's player buttons (see features/sponsorblock). */
    compactButton: boolean;
  };
  theme: {
    mode: ThemeMode;
    /** Id of the theme in use: a built-in one (`THEME_PRESETS`) or one of `themes`. */
    selected: string;
    themes: UserTheme[];
    /** Stored on this device only (storage.local), not synced; see store.ts. */
    css: string;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  ui: {
    toastDuration: 1200,
    reducedMotion: 'system',
    language: 'system',
  },
  input: {
    invertMouseWheel: false,
    invertTrackpad: true,
    trackpadThreshold: 40,
    wheelOverControls: true,
    blockFullscreenScroll: false,
  },
  player: {
    customHideDelay: false,
    hideDelay: 1000,
    settingsInContextMenu: true,
    buttonPosition: 'first',
    embeds: false,
    stableVolumeOff: false,
    fillTheater: true,
    fillTheaterTuckMasthead: true,
  },
  hotkeys: {
    keys: {},
  },
  speed: {
    enabled: true,
    showButton: true,
    step: 0.1,
    customDefault: false,
    defaultSpeed: 1.5,
    onNewVideo: 'default',
    playlistNormalSpeed: true,
    resetOnPlay: false,
    clickMode: 'toggle',
    wheelModifiers: ['ctrl'],
  },
  volume: {
    enabled: true,
    step: 5,
    fineSteps: true,
    customDefault: false,
    defaultVolume: 50,
    onNewVideo: 'youtube',
    clickMode: 'toggle',
    wheelModifiers: ['rightButton'],
    boost: false,
    boostMax: 300,
    monoOnRightOrMiddleClick: true,
  },
  quality: {
    enabled: true,
    normal: 'player',
    playlist: 'same',
    shorts: 'same',
    embeds: 'same',
    hold: true,
    preferPremium: true,
    codec: 'auto',
  },
  shorts: {
    openAsVideos: false,
    loop: false,
  },
  sponsorBlock: {
    compactButton: false,
  },
  theme: {
    mode: 'off',
    selected: 'midnight',
    themes: [],
    css: '',
  },
};

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Deep-merges `raw` onto `defaults`, keeping only known keys with matching types. */
function mergeTyped<T>(defaults: T, raw: unknown): T {
  if (isPlainObject(defaults)) {
    if (!isPlainObject(raw)) return structuredClone(defaults);
    const out: Record<string, unknown> = {};
    for (const [k, def] of Object.entries(defaults)) out[k] = mergeTyped(def, raw[k]);
    return out as T;
  }
  if (Array.isArray(defaults)) return (Array.isArray(raw) ? structuredClone(raw) : structuredClone(defaults)) as T;
  if (typeof raw === typeof defaults && !(typeof raw === 'number' && !Number.isFinite(raw))) return raw as T;
  return defaults;
}

export const SPEED_STEPS: readonly number[] = [0.01, 0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.5, 0.75, 1];
export const VOLUME_STEPS: readonly number[] = [1, 2, 5, 10, 20, 25];

export interface NumberRange {
  min: number;
  max: number;
  /** Step of the input field; stored values are rounded to its decimals. */
  step: number;
  /** Shown after the input field. */
  unit: string;
}

const SPEED_RANGE: NumberRange = { min: 0.1, max: 16, step: 0.05, unit: '×' };
const PERCENT_RANGE: NumberRange = { min: 0, max: 100, step: 1, unit: '%' };

/**
 * Every numeric setting with its allowed range: stored and imported values are clamped to it,
 * and the settings page takes the limits of its number fields from here.
 */
export const NUMBER_RANGES = {
  'ui.toastDuration': { min: 300, max: 10000, step: 100, unit: 'ms' },
  'input.trackpadThreshold': { min: 5, max: 500, step: 5, unit: 'px' },
  'player.hideDelay': { min: 100, max: 10000, step: 100, unit: 'ms' },
  'speed.defaultSpeed': SPEED_RANGE,
  'volume.defaultVolume': PERCENT_RANGE,
  /** Highest boosted volume, in percent. */
  'volume.boostMax': { min: 110, max: 600, step: 10, unit: '%' },
} as const satisfies Record<string, NumberRange>;

export const MAX_USER_THEMES = 20;
export const THEME_NAME_MAX_LENGTH = 40;

const THEME_COLOR_KEYS: readonly (keyof ThemeColors)[] = ['background', 'surface', 'text', 'textSecondary', 'accent', 'link'];

/** The colors of the theme with this id (built-in or own), if it exists. */
export function findTheme(s: Settings, id: string): ThemeColors | undefined {
  return THEME_PRESETS.find((p) => p.id === id)?.colors ?? s.theme.themes.find((t) => t.id === id)?.colors;
}

function normalizeUserThemes(list: unknown[]): UserTheme[] {
  const ids = new Set(THEME_PRESETS.map((p) => p.id));
  const out: UserTheme[] = [];
  for (const raw of list) {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || !raw.id || ids.has(raw.id) || !isPlainObject(raw.colors)) continue;
    const colors = raw.colors;
    if (!THEME_COLOR_KEYS.every((k) => isHexColor(colors[k]))) continue;
    ids.add(raw.id);
    out.push({
      id: raw.id,
      name: typeof raw.name === 'string' ? raw.name.slice(0, THEME_NAME_MAX_LENGTH) : '',
      colors: Object.fromEntries(THEME_COLOR_KEYS.map((k) => [k, (colors[k] as string).toLowerCase()])) as unknown as ThemeColors,
    });
    if (out.length === MAX_USER_THEMES) break;
  }
  return out;
}

/** `value` if it is one of `allowed`, else `fallback`. */
const oneOf = <T extends string | number>(value: T, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value) ? value : fallback;

const decimals = (n: number) => (String(n).split('.')[1] ?? '').length;

/** Clamps `n` into the range and rounds it to the decimals of the range's step. */
export function clampToRange(n: number, r: Pick<NumberRange, 'min' | 'max' | 'step'>): number {
  const f = 10 ** decimals(r.step);
  return Math.round(Math.min(r.max, Math.max(r.min, n)) * f) / f;
}

const uniqueModifiers = (list: WheelModifier[]) => [...new Set(list)].filter((m) => WHEEL_MODIFIERS.includes(m));

/** Turns any stored or imported value into a valid `Settings` object. */
export function normalizeSettings(raw: unknown): Settings {
  const s = mergeTyped(DEFAULT_SETTINGS, raw);
  const d = DEFAULT_SETTINGS;
  // Not merged with the defaults: the keymap's keys are ids, not known in advance.
  s.hotkeys = { keys: normalizeKeymap(isPlainObject(raw) ? raw.hotkeys : undefined) };
  s.speed.wheelModifiers = uniqueModifiers(s.speed.wheelModifiers);
  s.volume.wheelModifiers = uniqueModifiers(s.volume.wheelModifiers);
  s.ui.reducedMotion = oneOf(s.ui.reducedMotion, REDUCED_MOTION, d.ui.reducedMotion);
  s.ui.language = oneOf(s.ui.language, LANGUAGES, d.ui.language);
  s.player.buttonPosition = oneOf(s.player.buttonPosition, BUTTON_POSITIONS, d.player.buttonPosition);
  s.speed.step = oneOf(s.speed.step, SPEED_STEPS, d.speed.step);
  s.speed.onNewVideo = oneOf(s.speed.onNewVideo, NEW_VIDEO_SPEED, d.speed.onNewVideo);
  s.speed.clickMode = oneOf(s.speed.clickMode, CLICK_MODES, d.speed.clickMode);
  s.volume.step = oneOf(s.volume.step, VOLUME_STEPS, d.volume.step);
  s.volume.onNewVideo = oneOf(s.volume.onNewVideo, NEW_VIDEO_VOLUME, d.volume.onNewVideo);
  s.volume.clickMode = oneOf(s.volume.clickMode, CLICK_MODES, d.volume.clickMode);
  s.quality.normal = oneOf(s.quality.normal, QUALITY_TARGETS, d.quality.normal);
  s.quality.playlist = oneOf(s.quality.playlist, QUALITY_OVERRIDES, d.quality.playlist);
  s.quality.shorts = oneOf(s.quality.shorts, QUALITY_OVERRIDES, d.quality.shorts);
  s.quality.embeds = oneOf(s.quality.embeds, QUALITY_OVERRIDES, d.quality.embeds);
  s.quality.codec = oneOf(s.quality.codec, QUALITY_CODECS, d.quality.codec);
  s.theme.mode = oneOf(s.theme.mode, THEME_MODES, d.theme.mode);
  for (const [path, range] of Object.entries(NUMBER_RANGES)) {
    setPath(s, path, clampToRange(getPath(s, path) as number, range));
  }
  s.theme.themes = normalizeUserThemes(s.theme.themes);
  if (!findTheme(s, s.theme.selected)) s.theme.selected = DEFAULT_SETTINGS.theme.selected;
  return s;
}

/** Whether the setting at `path` has its default value; lists count as equal in any order. */
export function isDefaultSetting(s: Settings, path: string): boolean {
  const value = getPath(s, path);
  const def = getPath(DEFAULT_SETTINGS, path);
  if (Array.isArray(value) && Array.isArray(def)) {
    return value.length === def.length && def.every((v) => value.includes(v));
  }
  return value === def;
}

/** Puts the setting at `path` back to its default value. */
export function resetSetting(s: Settings, path: string): void {
  setPath(s, path, structuredClone(getPath(DEFAULT_SETTINGS, path)));
}

/** Reads a dotted path like `speed.step`. */
export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (isPlainObject(o) ? o[k] : undefined), obj);
}

/** Writes a dotted path like `speed.step` in place. */
export function setPath(obj: object, path: string, value: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  let o = obj as Record<string, unknown>;
  for (const k of keys) {
    if (!isPlainObject(o[k])) o[k] = {};
    o = o[k] as Record<string, unknown>;
  }
  o[last] = value;
}
