export type WheelModifier = 'ctrl' | 'shift' | 'alt' | 'meta' | 'rightButton';
export type ToastPosition = 'button' | 'center';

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
    toastPosition: ToastPosition;
    /** Milliseconds a toast stays visible after a change. */
    toastDuration: number;
    animations: boolean;
  };
  input: {
    invertMouseWheel: boolean;
    /** Pixel-based wheel events (trackpads) usually use natural scrolling, so they are inverted by default. */
    invertTrackpad: boolean;
    /** Accumulated pixels per step for pixel-based wheel events. */
    trackpadThreshold: number;
  };
  hotkeys: HotkeyBinding[];
  speed: {
    enabled: boolean;
    showButton: boolean;
    step: number;
    defaultSpeed: number;
    onNewVideo: 'default' | 'keep';
    playlistNormalSpeed: boolean;
    clickMode: 'toggle' | 'fixed';
    clickSpeed: number;
    wheelModifiers: WheelModifier[];
    shake: boolean;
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
    toastPosition: 'button',
    toastDuration: 1200,
    animations: true,
  },
  input: {
    invertMouseWheel: false,
    invertTrackpad: true,
    trackpadThreshold: 40,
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
    playlistNormalSpeed: false,
    clickMode: 'toggle',
    clickSpeed: 2,
    wheelModifiers: ['ctrl'],
    shake: true,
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

const WHEEL_MODIFIERS: readonly WheelModifier[] = ['ctrl', 'shift', 'alt', 'meta', 'rightButton'];

/** Turns any stored or imported value into a valid `Settings` object. */
export function normalizeSettings(raw: unknown): Settings {
  const s = mergeTyped(DEFAULT_SETTINGS, raw);
  s.hotkeys = s.hotkeys
    .filter((b): b is HotkeyBinding => isPlainObject(b) && typeof b.action === 'string' && isHotkey(b.hotkey))
    .map((b) => ({ action: b.action, hotkey: { ...b.hotkey } }));
  s.speed.wheelModifiers = [...new Set(s.speed.wheelModifiers)].filter((m) => WHEEL_MODIFIERS.includes(m));
  if (!['button', 'center'].includes(s.ui.toastPosition)) s.ui.toastPosition = DEFAULT_SETTINGS.ui.toastPosition;
  if (!['default', 'keep'].includes(s.speed.onNewVideo)) s.speed.onNewVideo = DEFAULT_SETTINGS.speed.onNewVideo;
  if (!['toggle', 'fixed'].includes(s.speed.clickMode)) s.speed.clickMode = DEFAULT_SETTINGS.speed.clickMode;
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
