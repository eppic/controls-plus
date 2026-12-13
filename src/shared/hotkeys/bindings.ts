import { FEATURES } from '@/features/catalog';
import type { FeatureInfo } from '@/features/types';
import { getPath, type Hotkey, type Settings } from '../settings/schema';
import type { HotkeyBinding } from './dispatcher';
import { formatHotkey, sameHotkey } from './hotkey';
import { HOTKEY_DEFS, type HotkeyDef, keyOf } from './keymap';

export interface HotkeyEntry extends HotkeyDef {
  /** The key in effect; null: none. */
  hotkey: Hotkey | null;
  /** The user changed the key (or removed it). */
  changed: boolean;
  /** A YouTube shortcut on YouTube's own key: YouTube handles it itself. */
  onYouTubeKey: boolean;
  /** The feature of the action, if it is switched off: the key then does nothing. */
  featureOff?: FeatureInfo;
  /** Our action has a YouTube shortcut's own key by default, in place of that shortcut. */
  replacesYouTube?: boolean;
  /** A YouTube shortcut whose own key one of our actions has by default. */
  replacedByOurs?: boolean;
}

const featureOfAction = (action: string) => FEATURES.find((f) => f.actions.some((a) => a.id === action));

/** The feature an action belongs to, if it is switched off. */
export function disabledFeature(s: Settings, action: string): FeatureInfo | undefined {
  const feature = featureOfAction(action);
  return feature && getPath(s, feature.enabledPath) === false ? feature : undefined;
}

/** Every action and YouTube shortcut with its key, in display order. */
export function hotkeyEntries(s: Settings): HotkeyEntry[] {
  const keys = s.hotkeys.keys;
  const entries = HOTKEY_DEFS.map((def): HotkeyEntry => {
    const hotkey = keyOf(keys, def);
    return {
      ...def,
      hotkey,
      changed: Object.hasOwn(keys, def.id),
      onYouTubeKey: !!hotkey && !!def.youtubeHotkey && sameHotkey(hotkey, def.youtubeHotkey),
      featureOff: def.source === 'controlsPlus' ? disabledFeature(s, def.id) : undefined,
    };
  });
  // A YouTube shortcut whose key is one of our default keys: replaced by that action, or
  // back with YouTube while the action's feature is off.
  for (const e of entries) {
    if (e.changed || e.hotkey || !e.youtubeHotkey) continue;
    const holder = entries.find((o) => o.source === 'controlsPlus' && o.hotkey && sameHotkey(o.hotkey, e.youtubeHotkey!));
    if (!holder || holder.changed) continue;
    if (holder.featureOff) Object.assign(e, { hotkey: e.youtubeHotkey, onYouTubeKey: true });
    else holder.replacesYouTube = e.replacedByOurs = true;
  }
  return entries;
}

/**
 * The keys we handle: our actions, and YouTube's shortcuts on another key than YouTube's
 * (they are passed on to YouTube). On their own key YouTube handles them itself.
 */
export function activeBindings(s: Settings): HotkeyBinding[] {
  return hotkeyEntries(s)
    .filter((e) => e.hotkey && !e.featureOff && !e.onYouTubeKey)
    .map((e) => ({ action: e.id, hotkey: e.hotkey! }));
}

/** The key that runs `action`, formatted for a tooltip; null if it has none. */
export function shortcutLabel(s: Settings, action: string): string | null {
  const binding = activeBindings(s).find((b) => b.action === action);
  return binding ? formatHotkey(binding.hotkey) : null;
}

/**
 * YouTube's own keys of shortcuts that are moved or removed: YouTube must not see them.
 * Such a key may belong to another action, also while that action's feature is off.
 */
export function blockedKeys(s: Settings): Hotkey[] {
  return hotkeyEntries(s)
    .filter((e) => e.youtubeHotkey && !e.onYouTubeKey)
    .map((e) => e.youtubeHotkey!);
}
