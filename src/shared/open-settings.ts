import { browser } from 'wxt/browser';

/** Message to the background script, which opens the settings page. */
export const OPEN_SETTINGS_MESSAGE = 'yontrols:open-settings';
/** Hotkey action, no key by default. */
export const OPEN_SETTINGS_ACTION = 'settings.open';

/** Opens the settings page (or switches to an open one). Content scripts can't do this themselves. */
export function openSettings(): void {
  void browser.runtime.sendMessage({ type: OPEN_SETTINGS_MESSAGE });
}
