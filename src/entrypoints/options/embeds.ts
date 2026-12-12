import { browser } from 'wxt/browser';
import type { SettingsState } from '@/shared/settings/state';

/**
 * Players embedded from youtube-nocookie.com need its host permission. It comes with the
 * extension; the "embedded players" switch gives it up and asks for it again. Players embedded
 * from youtube.com need no more than YouTube itself, so the switch alone decides for them.
 */
export const NOCOOKIE_PERMISSION = { origins: ['*://www.youtube-nocookie.com/*'] };

/** The switch and the notice shown while embedded players are on but the permission is missing. */
export function setupEmbeds(state: SettingsState, root: ParentNode = document): void {
  const toggle = root.querySelector<HTMLInputElement>('#embeds')!;
  const notice = root.querySelector<HTMLElement>('#embeds-nocookie')!;
  const refresh = async () => {
    const allowed = await browser.permissions.contains(NOCOOKIE_PERMISSION).catch(() => false);
    notice.hidden = allowed || !state.get().player.embeds;
  };
  // Right in the click: Firefox asks only during user input. Declined, the notice offers it again.
  const request = () => void browser.permissions.request(NOCOOKIE_PERMISSION).catch(() => false).then(refresh);
  toggle.addEventListener('change', () => {
    if (toggle.checked) request();
    else void browser.permissions.remove(NOCOOKIE_PERMISSION).catch(() => false).then(refresh);
  });
  root.querySelector('#embeds-allow')!.addEventListener('click', request);
  // Also when changed in Firefox's add-on manager.
  browser.permissions.onAdded.addListener(() => void refresh());
  browser.permissions.onRemoved.addListener(() => void refresh());
  state.subscribe(() => void refresh());
  void refresh();
}
