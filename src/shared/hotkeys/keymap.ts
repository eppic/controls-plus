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
  /** YouTube's own key of a YouTube shortcut. */
  youtubeHotkey?: Hotkey;
}

const OUR_DEFAULTS = ALL_ACTIONS.flatMap((a) => (a.defaultHotkey ? [a.defaultHotkey] : []));
/** Our default keys win over YouTube's: a YouTube shortcut on such a key has none by default. */
const takenByOurs = (h: Hotkey) => OUR_DEFAULTS.some((o) => sameHotkey(o, h));

/** All of them, in display order: ours, then YouTube's. */
export const HOTKEY_DEFS: HotkeyDef[] = [
  ...ALL_ACTIONS.map((a): HotkeyDef => ({ id: a.id, source: 'controlsPlus', labelKey: a.labelKey, defaultHotkey: a.defaultHotkey ?? null })),
  ...YOUTUBE_SHORTCUTS.map(
    (y): HotkeyDef => ({
      id: y.id,
      source: 'youtube',
      labelKey: y.labelKey,
      labelArgs: y.labelArgs,
      defaultHotkey: takenByOurs(y.hotkey) ? null : y.hotkey,
      youtubeHotkey: y.hotkey,
    }),
  ),
];

const DEFS_BY_ID = new Map(HOTKEY_DEFS.map((d) => [d.id, d]));

/**
 * The keys the user changed, by id: a key, or null for none. Everything not in it has its default key.
 * No key is in effect twice (see `assignHotkey`).
 */
export type Keymap = Record<string, Hotkey | null>;

const sameOrNone = (a: Hotkey | null, b: Hotkey | null) => (a && b ? sameHotkey(a, b) : a === b);

/** The key in effect for `def`: the user's, else its default. */
export const keyOf = (keys: Keymap, def: HotkeyDef): Hotkey | null =>
  Object.hasOwn(keys, def.id) ? keys[def.id]! : def.defaultHotkey;

/** Stores the key; the default is not stored, so later changes of a default apply. */
function setKey(keys: Keymap, def: HotkeyDef, hotkey: Hotkey | null): void {
  if (sameOrNone(def.defaultHotkey, hotkey)) delete keys[def.id];
  else keys[def.id] = hotkey;
}

/**
 * Puts `id` on `hotkey` (null: no key), in place. Whoever had that key, also as its default,
 * has none afterwards. Returns the ids of those.
 */
export function assignHotkey(keys: Keymap, id: string, hotkey: Hotkey | null): string[] {
  const def = DEFS_BY_ID.get(id);
  if (!def) return [];
  const taken = hotkey ? HOTKEY_DEFS.filter((other) => other.id !== id && sameOrNone(keyOf(keys, other), hotkey)) : [];
  for (const other of taken) setKey(keys, other, null);
  setKey(keys, def, hotkey);
  return taken.map((d) => d.id);
}

/** Back to the default key, taking it from whoever has it now. Returns the ids of those. */
export function resetHotkey(keys: Keymap, id: string): string[] {
  const def = DEFS_BY_ID.get(id);
  return def ? assignHotkey(keys, id, def.defaultHotkey) : [];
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
 * are dropped, and a key set twice (or set on another one's default key) stays with the later one.
 */
export function normalizeKeymap(raw: unknown): Keymap {
  const keys: Keymap = {};
  if (!isPlainObject(raw) || !isPlainObject(raw.keys)) return keys;
  for (const [id, value] of Object.entries(raw.keys)) {
    const hotkey = value === null ? null : toHotkey(value);
    if (hotkey !== undefined && DEFS_BY_ID.has(id)) assignHotkey(keys, id, hotkey);
  }
  return keys;
}
