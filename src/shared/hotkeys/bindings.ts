import { FEATURES } from '@/features/catalog';
import type { FeatureInfo } from '@/features/types';
import { getPath, type Hotkey, type Settings } from '../settings/schema';
import type { HotkeyBinding } from './dispatcher';
import { formatHotkey, sameHotkey } from './hotkey';
import { HOTKEY_DEFS, type HotkeyDef, resolveKeys } from './keymap';

export interface HotkeyEntry extends HotkeyDef {
  /** The key in effect; null: none, or the default key is displaced. */
  hotkey: Hotkey | null;
  /** The user set the key (or none). */
  changed: boolean;
  /** Its default key is in effect. */
  atDefault: boolean;
  /** The one the user gave this one's default key; it comes back once that one moves. */
  displacedBy?: HotkeyDef;
  /** The one whose default key this one's key displaces. */
  displaces?: HotkeyDef;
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
  const resolved = resolveKeys(s.hotkeys.keys);
  const byId = new Map(HOTKEY_DEFS.map((d) => [d.id, d]));
  const displaces = new Map([...resolved].flatMap(([id, r]) => (r.displacedBy ? [[r.displacedBy, byId.get(id)!] as const] : [])));
  return HOTKEY_DEFS.map((def) => {
    const { hotkey, changed, displacedBy } = resolved.get(def.id)!;
    return {
      ...def,
      hotkey,
      changed,
      atDefault: !!hotkey && !!def.defaultHotkey && sameHotkey(hotkey, def.defaultHotkey),
      displacedBy: displacedBy ? byId.get(displacedBy) : undefined,
      displaces: displaces.get(def.id),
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
 * YouTube's own keys of shortcuts that are moved, removed or displaced: YouTube must not see them.
 * A displaced one's key belongs to another action, also while that action's feature is off.
 */
export function blockedKeys(s: Settings): Hotkey[] {
  return hotkeyEntries(s)
    .filter((e) => e.source === 'youtube' && !e.atDefault)
    .map((e) => e.defaultHotkey!);
}
