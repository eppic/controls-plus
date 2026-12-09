import type { HotkeyDispatcher } from '@/shared/hotkeys/dispatcher';
import type { Hotkey, Settings } from '@/shared/settings/schema';

/** Static description of a hotkey action, shared by the content script and the settings page. */
export interface ActionInfo {
  id: string;
  labelKey: string;
  /** Built-in key: listed under "Controls Plus" on the hotkeys page, where it can be switched off. */
  defaultHotkey?: Hotkey;
}

/** Static description of a feature, safe to import from any extension page. */
export interface FeatureInfo {
  id: string;
  labelKey: string;
  /** Settings path of the feature's on/off switch. */
  enabledPath: string;
  /** SVG markup (24×24 viewBox, currentColor) shown next to the feature's name. */
  icon: string;
  actions: ActionInfo[];
}

export interface FeatureContext {
  /** Always returns the latest settings. */
  readonly settings: Settings;
  readonly hotkeys: HotkeyDispatcher;
  /** Aborted when the feature is stopped; pass it to every event listener. */
  readonly signal: AbortSignal;
  onSettingsChange(listener: (s: Settings) => void): void;
}

export interface Feature {
  info: FeatureInfo;
  isEnabled(s: Settings): boolean;
  /** Sets the feature up. Everything must be torn down when `ctx.signal` aborts. */
  start(ctx: FeatureContext): void;
}
