import { isHexColor } from '../color';
import { sameHotkey } from '../hotkeys/hotkey';
import type { ClickMode } from '../toggle';
import { THEME_PRESETS } from './theme-presets';

export type WheelModifier = 'ctrl' | 'shift' | 'alt' | 'rightButton';
export type ReducedMotion = 'system' | 'on' | 'off';
/** Language of our pages and player UI; 'system' follows the browser's language. */
export type Language = 'system' | 'en' | 'de';
export const LANGUAGES: readonly Language[] = ['system', 'en', 'de'];
/** 'first': left of other extensions' player buttons; 'youtube': right of them, next to YouTube's own. */
export type PlayerButtonPosition = 'first' | 'youtube';
export type NewVideoSpeed = 'default' | 'tab' | 'global';
/** 'youtube': leave the volume to YouTube. */
export type NewVideoVolume = 'youtube' | NewVideoSpeed;

export interface Hotkey {
  /** Normalized `KeyboardEvent.key` (single letters lowercase, see `normalizeKey`). */
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

export interface HotkeyBinding {
  action: string;
  hotkey: Hotkey;
}

/**
 * Hotkeys come from three sources, in this order of priority: the user's own ones,
 * ours (`ActionInfo.defaultHotkey`) and YouTube's (`YOUTUBE_SHORTCUTS`). See `hotkeys/bindings.ts`.
 */
export interface HotkeySettings {
  /** The user's own hotkeys, in the order they were added. No key is used twice. */
  custom: HotkeyBinding[];
  /** Ids of built-in hotkeys the user switched off: our action ids and YouTube's shortcut ids. */
  disabled: string[];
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
export type ThemeMode = 'off' | 'accent' | 'custom' | 'css';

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
    /** Open the player's context menu on release of the right button instead of on press. */
    contextMenuOnRelease: boolean;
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
  };
  hotkeys: HotkeySettings;
  speed: {
    enabled: boolean;
    showButton: boolean;
    step: number;
    defaultSpeed: number;
    /** 'tab': last speed of this tab (survives reloads); 'global': last speed of any tab. */
    onNewVideo: NewVideoSpeed;
    playlistNormalSpeed: boolean;
    /** Reset to the default speed when a paused video is resumed. */
    resetOnPlay: boolean;
    clickMode: ClickMode;
    clickSpeed: number;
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
    clickMode: ClickMode;
    clickVolume: number;
    wheelModifiers: WheelModifier[];
    /** The wheel over YouTube's volume control works without modifiers. */
    wheelOverSlider: boolean;
    /** Allow going above 100 % (amplified with Web Audio). */
    boost: boolean;
    boostMax: number;
    /** Right click on YouTube's speaker icon switches between mono and stereo. */
    monoOnRightClick: boolean;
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
    contextMenuOnRelease: true,
  },
  player: {
    customHideDelay: false,
    hideDelay: 1000,
    settingsInContextMenu: true,
    buttonPosition: 'first',
  },
  hotkeys: {
    custom: [],
    disabled: [],
  },
  speed: {
    enabled: true,
    showButton: true,
    step: 0.1,
    defaultSpeed: 1,
    onNewVideo: 'default',
    playlistNormalSpeed: true,
    resetOnPlay: false,
    clickMode: 'toggle',
    clickSpeed: 2,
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
    clickVolume: 50,
    wheelModifiers: ['rightButton'],
    wheelOverSlider: true,
    boost: false,
    boostMax: 300,
    monoOnRightClick: true,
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

const isHotkey = (h: unknown): h is Hotkey =>
  isPlainObject(h) &&
  typeof h.key === 'string' &&
  h.key.length > 0 &&
  ['ctrl', 'alt', 'shift', 'meta'].every((m) => typeof h[m] === 'boolean');

/** Upper limit for own hotkeys, so the settings stay within the sync storage quota. */
export const MAX_CUSTOM_HOTKEYS = 50;

function normalizeHotkeys(h: HotkeySettings): HotkeySettings {
  const custom: HotkeyBinding[] = [];
  for (const b of h.custom) {
    if (!isPlainObject(b) || typeof b.action !== 'string' || !b.action || !isHotkey(b.hotkey)) continue;
    if (custom.some((c) => sameHotkey(c.hotkey, b.hotkey))) continue;
    const { key: k, ctrl, alt, shift, meta } = b.hotkey;
    custom.push({ action: b.action, hotkey: { key: k, ctrl, alt, shift, meta } });
    if (custom.length === MAX_CUSTOM_HOTKEYS) break;
  }
  const disabled = [...new Set(h.disabled.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  return { custom, disabled };
}

const WHEEL_MODIFIERS: readonly WheelModifier[] = ['ctrl', 'shift', 'alt', 'rightButton'];
export const HIDE_DELAY_MIN = 100;
export const HIDE_DELAY_MAX = 10000;
export const SPEED_STEPS: readonly number[] = [0.01, 0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.5, 0.75, 1];
export const VOLUME_STEPS: readonly number[] = [1, 2, 5, 10, 20, 25];
/** Range of the highest boosted volume, in percent. */
export const BOOST_MAX_MIN = 110;
export const BOOST_MAX_MAX = 600;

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

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const uniqueModifiers = (list: WheelModifier[]) => [...new Set(list)].filter((m) => WHEEL_MODIFIERS.includes(m));
const isClickMode = (m: string) => ['toggle', 'fixed'].includes(m);

/** Turns any stored or imported value into a valid `Settings` object. */
export function normalizeSettings(raw: unknown): Settings {
  const s = mergeTyped(DEFAULT_SETTINGS, raw);
  // Renamed in 0.1: 'keep' kept the speed within the tab.
  if ((s.speed.onNewVideo as string) === 'keep') s.speed.onNewVideo = 'tab';
  s.hotkeys = normalizeHotkeys(s.hotkeys);
  s.speed.wheelModifiers = uniqueModifiers(s.speed.wheelModifiers);
  s.volume.wheelModifiers = uniqueModifiers(s.volume.wheelModifiers);
  if (!['system', 'on', 'off'].includes(s.ui.reducedMotion)) s.ui.reducedMotion = DEFAULT_SETTINGS.ui.reducedMotion;
  if (!LANGUAGES.includes(s.ui.language)) s.ui.language = DEFAULT_SETTINGS.ui.language;
  if (!SPEED_STEPS.includes(s.speed.step)) s.speed.step = DEFAULT_SETTINGS.speed.step;
  if (!['default', 'tab', 'global'].includes(s.speed.onNewVideo)) s.speed.onNewVideo = DEFAULT_SETTINGS.speed.onNewVideo;
  if (!isClickMode(s.speed.clickMode)) s.speed.clickMode = DEFAULT_SETTINGS.speed.clickMode;
  if (!isClickMode(s.volume.clickMode)) s.volume.clickMode = DEFAULT_SETTINGS.volume.clickMode;
  if (!VOLUME_STEPS.includes(s.volume.step)) s.volume.step = DEFAULT_SETTINGS.volume.step;
  if (!['youtube', 'default', 'tab', 'global'].includes(s.volume.onNewVideo)) s.volume.onNewVideo = DEFAULT_SETTINGS.volume.onNewVideo;
  s.volume.defaultVolume = Math.round(clamp(s.volume.defaultVolume, 0, 100));
  s.volume.clickVolume = Math.round(clamp(s.volume.clickVolume, 0, 100));
  s.volume.boostMax = Math.round(clamp(s.volume.boostMax, BOOST_MAX_MIN, BOOST_MAX_MAX));
  if (!['first', 'youtube'].includes(s.player.buttonPosition)) s.player.buttonPosition = DEFAULT_SETTINGS.player.buttonPosition;
  s.player.hideDelay = clamp(s.player.hideDelay, HIDE_DELAY_MIN, HIDE_DELAY_MAX);
  if (!['off', 'accent', 'custom', 'css'].includes(s.theme.mode)) s.theme.mode = DEFAULT_SETTINGS.theme.mode;
  s.theme.themes = normalizeUserThemes(s.theme.themes);
  if (!findTheme(s, s.theme.selected)) s.theme.selected = DEFAULT_SETTINGS.theme.selected;
  return s;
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
