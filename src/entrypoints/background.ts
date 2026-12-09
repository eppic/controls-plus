import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { handleOpenSettings } from '@/shared/open-settings';

export default defineBackground(() => {
  // Content scripts can't open the settings page themselves (player's right-click menu, hotkey).
  handleOpenSettings();

  // Dev browser (pnpm start) only: open the settings page as second tab. Removed from builds.
  if (import.meta.env.COMMAND === 'serve') {
    browser.runtime.onInstalled.addListener(async () => {
      const url = browser.runtime.getURL('/options.html');
      const open = await browser.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
      if (!open.length) await browser.tabs.create({ url, index: 1, active: false });
    });
  }
});
