import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { OPEN_SETTINGS_MESSAGE } from '@/shared/open-settings';

export default defineBackground(() => {
  // Content scripts can't open the settings page themselves (player's right-click menu, hotkey).
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (sender.id !== browser.runtime.id) return;
    if ((message as { type?: unknown } | null)?.type === OPEN_SETTINGS_MESSAGE) void browser.runtime.openOptionsPage();
  });
});
