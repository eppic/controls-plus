import { ALL_ACTIONS, FEATURES } from '@/features/catalog';
import { getPath, type Hotkey, type HotkeyBinding, type Settings } from '../settings/schema';
import { formatHotkey, sameHotkey } from './hotkey';
import { YOUTUBE_SHORTCUTS } from './youtube-shortcuts';

/** In order of priority: the user's own hotkeys win over ours, ours over YouTube's. */
export type HotkeySource = 'custom' | 'controlsPlus' | 'youtube';

export interface HotkeyEntry {
  /** Own hotkeys: `custom:<index>`; built-in ones: our action id or YouTube's shortcut id. */
  id: string;
  source: HotkeySource;
  /** One key, except for YouTube's digits. */
  hotkeys: Hotkey[];
  labelKey: string;
  /** Our action, for own and Controls Plus hotkeys. */
  action?: string;
  /** Switched on; own hotkeys always are. */
  enabled: boolean;
  /** The action's feature is switched off, so the hotkey does nothing. */
  featureOff: boolean;
  /** Per key (same index as `hotkeys`): the entry that takes it over, if any. */
  overriddenBy: (HotkeyEntry | null)[];
  /** Entries whose keys this one takes over. */
  overrides: HotkeyEntry[];
}

/** Our built-in hotkeys: actions with a default key. */
export const CONTROLS_PLUS_HOTKEYS = ALL_ACTIONS.filter((a) => a.defaultHotkey);

const featureOfAction = (action: string) => FEATURES.find((f) => f.actions.some((a) => a.id === action));

/** The feature an action belongs to, if it is switched off. */
export function disabledFeature(s: Settings, action: string) {
  const feature = featureOfAction(action);
  return feature && getPath(s, feature.enabledPath) === false ? feature : undefined;
}

const actionLabelKey = (action: string) => ALL_ACTIONS.find((a) => a.id === action)?.labelKey ?? action;

/** Does the entry handle its keys? Overridden keys are not taken into account here. */
const isActive = (e: HotkeyEntry) => e.enabled && !e.featureOff;

/** All hotkeys of the three sources, with what overrides what. */
export function hotkeyEntries(s: Settings): HotkeyEntry[] {
  const disabled = new Set(s.hotkeys.disabled);
  const entry = (e: Omit<HotkeyEntry, 'overriddenBy' | 'overrides' | 'featureOff'>): HotkeyEntry => ({
    ...e,
    featureOff: e.action !== undefined && disabledFeature(s, e.action) !== undefined,
    overriddenBy: e.hotkeys.map(() => null),
    overrides: [],
  });
  const entries = [
    ...s.hotkeys.custom.map((b, i) =>
      entry({ id: `custom:${i}`, source: 'custom', hotkeys: [b.hotkey], labelKey: actionLabelKey(b.action), action: b.action, enabled: true }),
    ),
    ...CONTROLS_PLUS_HOTKEYS.map((a) =>
      entry({ id: a.id, source: 'controlsPlus', hotkeys: [a.defaultHotkey!], labelKey: a.labelKey, action: a.id, enabled: !disabled.has(a.id) }),
    ),
    ...YOUTUBE_SHORTCUTS.map((y) =>
      entry({ id: y.id, source: 'youtube', hotkeys: y.hotkeys, labelKey: y.labelKey, enabled: !disabled.has(y.id) }),
    ),
  ];
  // Entries are in order of priority: the first active one with the same key wins.
  entries.forEach((e, i) => {
    if (e.source === 'custom') return;
    e.hotkeys.forEach((h, k) => {
      const by = entries.slice(0, i).find((o) => o.source !== e.source && isActive(o) && o.hotkeys.some((oh) => sameHotkey(oh, h)));
      if (!by) return;
      e.overriddenBy[k] = by;
      if (!by.overrides.includes(e)) by.overrides.push(e);
    });
  });
  return entries;
}

/** The hotkeys of our actions that are in effect, the user's own first. */
export function activeBindings(s: Settings): HotkeyBinding[] {
  return hotkeyEntries(s)
    .filter((e) => e.source !== 'youtube' && isActive(e) && !e.overriddenBy[0])
    .map((e) => ({ action: e.action!, hotkey: e.hotkeys[0]! }));
}

/** The key that runs `action`, formatted for a tooltip; null if no hotkey does. */
export function shortcutLabel(s: Settings, action: string): string | null {
  const binding = activeBindings(s).find((b) => b.action === action);
  return binding ? formatHotkey(binding.hotkey) : null;
}

/** Keys of YouTube shortcuts the user switched off: YouTube must not see them. */
export function blockedKeys(s: Settings): Hotkey[] {
  const disabled = new Set(s.hotkeys.disabled);
  return YOUTUBE_SHORTCUTS.filter((y) => disabled.has(y.id)).flatMap((y) => y.hotkeys);
}
