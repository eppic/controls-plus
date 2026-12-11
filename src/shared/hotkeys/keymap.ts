import { ALL_ACTIONS } from '@/features/catalog';
import type { Hotkey } from '../settings/schema';
import { sameHotkey } from './hotkey';
import { YOUTUBE_SHORTCUTS } from './youtube-shortcuts';

export type HotkeySource = 'controlsPlus' | 'youtube';

/** Something a key can be put on: one of our actions or one of YouTube's shortcuts. */
export interface HotkeyDef {
  /** Our action id or YouTube's shortcut id. */
  id: string;
  source: HotkeySource;
  labelKey: string;
  labelArgs?: string[];
  /** The key it has until the user changes it; null: none. */
  defaultHotkey: Hotkey | null;
}

/** All of them, in display order: ours, then YouTube's. */
export const HOTKEY_DEFS: HotkeyDef[] = [
  ...ALL_ACTIONS.map((a): HotkeyDef => ({ id: a.id, source: 'controlsPlus', labelKey: a.labelKey, defaultHotkey: a.defaultHotkey ?? null })),
  ...YOUTUBE_SHORTCUTS.map(
    (y): HotkeyDef => ({ id: y.id, source: 'youtube', labelKey: y.labelKey, labelArgs: y.labelArgs, defaultHotkey: y.hotkey }),
  ),
];

const DEFS_BY_ID = new Map(HOTKEY_DEFS.map((d) => [d.id, d]));

/**
 * The keys the user set, by id: a key, or null for none. Everything not in it has its default key.
 * No key is in it twice (see `assignHotkey`).
 */
export type Keymap = Record<string, Hotkey | null>;

/** A key in effect, or why there is none. */
export interface ResolvedKey {
  /** null: no key, or its default key is displaced. */
  hotkey: Hotkey | null;
  /** The user set it (it is in the keymap). */
  changed: boolean;
  /** Id of the one whose key, set by the user, displaces this one's default key. */
  displacedBy?: string;
}

const sameOrNone = (a: Hotkey | null, b: Hotkey | null) => (a && b ? sameHotkey(a, b) : a === b);

/**
 * The key of every action and YouTube shortcut. Keys the user set win over default keys:
 * a default key someone else got is displaced, and comes back once it is free again.
 */
export function resolveKeys(keys: Keymap): Map<string, ResolvedKey> {
  const set = Object.entries(keys).filter((e): e is [string, Hotkey] => e[1] !== null);
  return new Map(
    HOTKEY_DEFS.map((def): [string, ResolvedKey] => {
      if (Object.hasOwn(keys, def.id)) return [def.id, { hotkey: keys[def.id]!, changed: true }];
      const by = def.defaultHotkey && set.find(([, h]) => sameHotkey(h, def.defaultHotkey!));
      return [def.id, by ? { hotkey: null, changed: false, displacedBy: by[0] } : { hotkey: def.defaultHotkey, changed: false }];
    }),
  );
}

/** Stores the key; the default is not stored, so later changes of a default apply. */
function setKey(keys: Keymap, def: HotkeyDef, hotkey: Hotkey | null): void {
  if (sameOrNone(def.defaultHotkey, hotkey)) delete keys[def.id];
  else keys[def.id] = hotkey;
}

/**
 * Puts `id` on `hotkey` (null: no key), in place. A default key of another one is only displaced
 * (see `resolveKeys`); another one the user had set to this key has none afterwards.
 * Returns the ids of those.
 */
export function assignHotkey(keys: Keymap, id: string, hotkey: Hotkey | null): string[] {
  const def = DEFS_BY_ID.get(id);
  if (!def) return [];
  const taken = hotkey ? Object.keys(keys).filter((other) => other !== id && sameOrNone(keys[other]!, hotkey)) : [];
  for (const other of taken) setKey(keys, DEFS_BY_ID.get(other)!, null);
  setKey(keys, def, hotkey);
  return taken;
}

/** Back to the default key; it is displaced if the user gave it to another one. */
export function resetHotkey(keys: Keymap, id: string): void {
  delete keys[id];
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A valid hotkey, copied without extra fields; otherwise undefined. */
function toHotkey(h: unknown): Hotkey | undefined {
  if (!isPlainObject(h) || typeof h.key !== 'string' || !h.key) return undefined;
  const { key, ctrl, alt, shift, meta } = h;
  if (![ctrl, alt, shift, meta].every((m) => typeof m === 'boolean')) return undefined;
  return { key, ctrl, alt, shift, meta } as Hotkey;
}

/**
 * Turns stored or imported `hotkeys` settings into a valid keymap: unknown ids and invalid keys
 * are dropped, and a key set twice stays with the later one.
 * Up to 0.3 there were own hotkeys (`custom`) and switched-off built-in ones (`disabled`):
 * an own hotkey becomes its action's key, a switched-off one has none.
 */
export function normalizeKeymap(raw: unknown): Keymap {
  const keys: Keymap = {};
  if (!isPlainObject(raw)) return keys;
  const set = (id: string, value: unknown) => {
    const hotkey = value === null ? null : toHotkey(value);
    if (hotkey !== undefined && DEFS_BY_ID.has(id)) assignHotkey(keys, id, hotkey);
  };
  if (isPlainObject(raw.keys)) {
    for (const [id, value] of Object.entries(raw.keys)) set(id, value);
    return keys;
  }
  if (Array.isArray(raw.disabled)) {
    for (const id of raw.disabled) {
      if (id === 'youtube.digits') for (let d = 0; d <= 9; d++) set(`youtube.${d}`, null);
      else if (typeof id === 'string') set(id, null);
    }
  }
  if (Array.isArray(raw.custom)) {
    // An action had several own hotkeys: the first one stays.
    const done = new Set<string>();
    for (const b of raw.custom) {
      if (!isPlainObject(b) || typeof b.action !== 'string' || done.has(b.action) || !toHotkey(b.hotkey)) continue;
      done.add(b.action);
      set(b.action, b.hotkey);
    }
  }
  return keys;
}
