import { browser } from 'wxt/browser';

/** Message to the background script, which opens the settings page. */
export const OPEN_SETTINGS_MESSAGE = 'controlsplus:open-settings';
/** Message from the background script to open settings pages: the first one answers with its tab. */
export const FIND_SETTINGS_MESSAGE = 'controlsplus:find-settings';
/** Hotkey action, no key by default. */
export const OPEN_SETTINGS_ACTION = 'settings.open';

interface SettingsTab {
  tabId: number;
  windowId: number;
}

const isMessage = (message: unknown, type: string) => (message as { type?: unknown } | null)?.type === type;

/**
 * Opens the settings page, or switches to an open one. Every way to the settings page
 * (hotkey, player menu, popup) goes through here; content scripts can't open it themselves.
 */
export function openSettings(): Promise<unknown> {
  return browser.runtime.sendMessage({ type: OPEN_SETTINGS_MESSAGE }).catch(() => undefined);
}

/**
 * Background: brings an open settings page to the front, in any window, or opens a new one.
 * Not `runtime.openOptionsPage` alone: it only finds a tab whose URL matches exactly, so a
 * settings page showing another section (`options.html#hotkeys`) would get a second tab.
 */
export async function showSettings(): Promise<void> {
  const open = (await browser.runtime.sendMessage({ type: FIND_SETTINGS_MESSAGE }).catch(() => undefined)) as
    | SettingsTab
    | undefined;
  if (open) {
    try {
      await browser.tabs.update(open.tabId, { active: true });
      await browser.windows.update(open.windowId, { focused: true });
      return;
    } catch {
      // Closed in the meantime: open a new one.
    }
  }
  await browser.runtime.openOptionsPage();
}

/** Background: handles `openSettings` from content scripts and extension pages. */
export function handleOpenSettings(): void {
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (sender.id === browser.runtime.id && isMessage(message, OPEN_SETTINGS_MESSAGE)) void showSettings();
  });
}

/** Settings page: tells the background which tab it is in, so `showSettings` switches to it. */
export function answerSettingsLookups(): void {
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (sender.id !== browser.runtime.id || !isMessage(message, FIND_SETTINGS_MESSAGE)) return;
    return browser.tabs
      .getCurrent()
      .then((tab): SettingsTab | undefined =>
        tab?.id !== undefined && tab.windowId !== undefined ? { tabId: tab.id, windowId: tab.windowId } : undefined,
      );
  });
}
