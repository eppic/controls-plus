import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { syncCodecScript } from '@/features/quality/codec-script';
import { registerNocookieEmbeds } from '@/shared/nocookie';
import { handleOpenSettings } from '@/shared/open-settings';
import { loadSettings, watchSettings } from '@/shared/settings/store';

export default defineBackground(() => {
  // Content scripts can't open the settings page themselves (player's right-click menu, hotkey).
  handleOpenSettings();
  // Players embedded from youtube-nocookie.com, once its permission is granted.
  void registerNocookieEmbeds().catch((e: unknown) => console.error('Controls Plus: nocookie embeds', e));
  // Quality control's codec preference, in YouTube's pages before its own scripts.
  void loadSettings().then(syncCodecScript);
  watchSettings((s) => void syncCodecScript(s));

  // Dev browser (pnpm start) only: open the settings page as second tab. Removed from builds.
  if (import.meta.env.COMMAND === 'serve') {
    browser.runtime.onInstalled.addListener(async () => {
      const url = browser.runtime.getURL('/options.html');
      const open = await browser.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
      if (!open.length) await browser.tabs.create({ url, index: 1, active: false });
    });
  }
});
