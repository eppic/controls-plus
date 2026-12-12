import { browser } from 'wxt/browser';
import { NOCOOKIE_PERMISSION } from '@/shared/nocookie';
import type { SettingsState } from '@/shared/settings/state';

/*
 * Players embedded from youtube-nocookie.com need its host permission: switching embedded
 * players on asks for it, off gives it up. Players embedded from youtube.com need no more than
 * YouTube itself, so the switch alone decides for them.
 */

/** The switch and the notice shown while embedded players are on but the permission is missing. */
export function setupEmbeds(state: SettingsState, root: ParentNode = document): void {
  const toggle = root.querySelector<HTMLInputElement>('#embeds')!;
  const notice = root.querySelector<HTMLElement>('#embeds-nocookie')!;
  const refresh = async () => {
    const allowed = await browser.permissions.contains(NOCOOKIE_PERMISSION).catch(() => false);
    notice.hidden = allowed || !state.get().player.embeds;
  };
  /** Firefox stacks a new prompt for every request: while one is open, don't ask again. */
  let asking = false;
  // Right in the click: Firefox asks only during user input. Declined, the notice stays.
  const request = () => {
    if (asking) return;
    asking = true;
    void browser.permissions
      .request(NOCOOKIE_PERMISSION)
      .catch(() => false)
      .then(() => {
        asking = false;
        return refresh();
      });
  };
  toggle.addEventListener('change', () => {
    if (toggle.checked) request();
    else void browser.permissions.remove(NOCOOKIE_PERMISSION).catch(() => false).then(refresh);
  });
  // Also when changed in Firefox's add-on manager.
  browser.permissions.onAdded.addListener(() => void refresh());
  browser.permissions.onRemoved.addListener(() => void refresh());
  state.subscribe(() => void refresh());
  void refresh();
}
