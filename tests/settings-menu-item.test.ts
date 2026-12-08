import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { OPEN_SETTINGS_MESSAGE } from '@/shared/open-settings';
import { ITEM_CLASS, fitMenu, installSettingsMenuItem, placeSettingsItems } from '@/shared/player/settings-menu-item';

const MENU = `
  <div class="ytp-popup ytp-contextmenu" style="height: 80px; top: 100px">
    <div class="ytp-panel" style="height: 80px">
      <div class="ytp-panel-menu" style="height: 80px">
        <div class="ytp-menuitem">Loop</div>
        <div class="ytp-menuitem">Stats for nerds</div>
      </div>
    </div>
  </div>`;

const items = () => [...document.querySelectorAll('.ytp-panel-menu > *')].map((el) => el.textContent!.trim());
const item = () => document.querySelector<HTMLElement>(`.${ITEM_CLASS}`)!;

let ac: AbortController;
beforeEach(() => {
  ac = new AbortController();
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
  document.body.innerHTML = '';
});
afterEach(() => {
  ac.abort();
  vi.useRealTimers();
});

describe('settings item in the player menu', () => {
  it('is added as the last entry and moved back there', () => {
    document.body.innerHTML = MENU;
    expect(placeSettingsItems()).toHaveLength(1);
    expect(items()).toEqual(['Loop', 'Stats for nerds', 'msg:settingsMenuItem']);
    document.querySelector('.ytp-panel-menu')!.insertAdjacentHTML('beforeend', '<div class="ytp-menuitem">New</div>');
    expect(placeSettingsItems()).toHaveLength(0);
    expect(items()).toEqual(['Loop', 'Stats for nerds', 'New', 'msg:settingsMenuItem']);
  });

  it('looks like YouTube\'s own entries', () => {
    document.body.innerHTML = MENU;
    placeSettingsItems();
    expect(item().classList.contains('ytp-menuitem')).toBe(true);
    expect(item().getAttribute('role')).toBe('menuitem');
    expect(item().querySelector('.ytp-menuitem-icon svg')).not.toBeNull();
  });

  it('asks the background script to open the settings and closes the menu', () => {
    const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(undefined);
    document.body.innerHTML = MENU;
    placeSettingsItems();
    item().click();
    expect(send).toHaveBeenCalledWith({ type: OPEN_SETTINGS_MESSAGE });
    expect(document.querySelector<HTMLElement>('.ytp-contextmenu')!.style.display).toBe('none');
    item().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('grows a menu YouTube sized without it', () => {
    document.body.innerHTML = MENU;
    const [added] = placeSettingsItems();
    Object.defineProperty(added, 'offsetHeight', { value: 40 });
    fitMenu(added!);
    for (const sel of ['.ytp-contextmenu', '.ytp-panel', '.ytp-panel-menu']) {
      expect(document.querySelector<HTMLElement>(sel)!.style.height, sel).toBe('120px');
    }
  });

  it('is added on right click before YouTube opens the menu, and on the first open right after', () => {
    vi.useFakeTimers();
    let enabled = true;
    installSettingsMenuItem(ac.signal, () => enabled);
    // First right click: YouTube creates the menu while handling the event.
    window.dispatchEvent(new MouseEvent('contextmenu'));
    document.body.innerHTML = MENU;
    vi.runAllTimers();
    expect(items().at(-1)).toBe('msg:settingsMenuItem');

    enabled = false;
    window.dispatchEvent(new MouseEvent('contextmenu'));
    expect(item()).toBeNull();
    enabled = true;
    window.dispatchEvent(new MouseEvent('contextmenu'));
    expect(items().at(-1)).toBe('msg:settingsMenuItem');
    ac.abort();
    expect(item()).toBeNull();
  });
});
