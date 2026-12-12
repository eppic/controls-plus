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
  /** Its default key is in effect. */
  atDefault: boolean;
  /** The feature of the action, if it is switched off: the key then does nothing. */
  featureOff?: FeatureInfo;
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
  return HOTKEY_DEFS.map((def) => {
    const hotkey = keyOf(keys, def);
    return {
      ...def,
      hotkey,
      changed: Object.hasOwn(keys, def.id),
      atDefault: !!hotkey && !!def.defaultHotkey && sameHotkey(hotkey, def.defaultHotkey),
      featureOff: def.source === 'controlsPlus' ? disabledFeature(s, def.id) : undefined,
    };
  });
}

/**
 * The keys we handle: our actions, and YouTube's shortcuts on another key than YouTube's
 * (they are passed on to YouTube). On their own key YouTube handles them itself.
 */
export function activeBindings(s: Settings): HotkeyBinding[] {
  return hotkeyEntries(s)
    .filter((e) => e.hotkey && !e.featureOff && !(e.source === 'youtube' && e.atDefault))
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
    .filter((e) => e.source === 'youtube' && !e.atDefault)
    .map((e) => e.defaultHotkey!);
}
