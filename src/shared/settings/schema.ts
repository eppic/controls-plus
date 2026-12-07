export type WheelModifier = 'ctrl' | 'shift' | 'alt' | 'rightButton';
export type ReducedMotion = 'system' | 'on' | 'off';
export type NewVideoSpeed = 'default' | 'tab' | 'global';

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

export interface Settings {
  ui: {
    /** Milliseconds a toast stays visible after a change by wheel or hotkey. */
    toastDuration: number;
    /** 'system' follows the browser's prefers-reduced-motion. */
    reducedMotion: ReducedMotion;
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
  };
  hotkeys: HotkeyBinding[];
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
    clickMode: 'toggle' | 'fixed';
    clickSpeed: number;
    wheelModifiers: WheelModifier[];
  };
}

const key = (k: string, mods: Partial<Omit<Hotkey, 'key'>> = {}): Hotkey => ({
  key: k,
  ctrl: false,
  alt: false,
  shift: false,
  meta: false,
  ...mods,
});

export const DEFAULT_SETTINGS: Settings = {
  ui: {
    toastDuration: 1200,
    reducedMotion: 'system',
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
  },
  hotkeys: [
    { action: 'speed.increase', hotkey: key('d') },
    { action: 'speed.decrease', hotkey: key('s') },
    { action: 'speed.toggle', hotkey: key('r') },
  ],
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

const WHEEL_MODIFIERS: readonly WheelModifier[] = ['ctrl', 'shift', 'alt', 'rightButton'];
export const HIDE_DELAY_MIN = 100;
export const HIDE_DELAY_MAX = 10000;
export const SPEED_STEPS: readonly number[] = [0.01, 0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.5, 0.75, 1];

/** Turns any stored or imported value into a valid `Settings` object. */
export function normalizeSettings(raw: unknown): Settings {
  const s = mergeTyped(DEFAULT_SETTINGS, raw);
  // Renamed in 0.1: 'keep' kept the speed within the tab.
  if ((s.speed.onNewVideo as string) === 'keep') s.speed.onNewVideo = 'tab';
  s.hotkeys = s.hotkeys
    .filter((b): b is HotkeyBinding => isPlainObject(b) && typeof b.action === 'string' && isHotkey(b.hotkey))
    .map((b) => ({ action: b.action, hotkey: { ...b.hotkey } }));
  s.speed.wheelModifiers = [...new Set(s.speed.wheelModifiers)].filter((m) => WHEEL_MODIFIERS.includes(m));
  if (!['system', 'on', 'off'].includes(s.ui.reducedMotion)) s.ui.reducedMotion = DEFAULT_SETTINGS.ui.reducedMotion;
  if (!SPEED_STEPS.includes(s.speed.step)) s.speed.step = DEFAULT_SETTINGS.speed.step;
  if (!['default', 'tab', 'global'].includes(s.speed.onNewVideo)) s.speed.onNewVideo = DEFAULT_SETTINGS.speed.onNewVideo;
  if (!['toggle', 'fixed'].includes(s.speed.clickMode)) s.speed.clickMode = DEFAULT_SETTINGS.speed.clickMode;
  s.player.hideDelay = Math.min(HIDE_DELAY_MAX, Math.max(HIDE_DELAY_MIN, s.player.hideDelay));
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
