import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { type MenuItem, addMenuItem, fitMenu, placeMenuItems } from '@/shared/player/menu-items';

const MENU = `
  <div class="ytp-popup ytp-contextmenu" style="height: 80px; top: 100px">
    <div class="ytp-panel" style="height: 80px">
      <div class="ytp-panel-menu" style="height: 80px">
        <div class="ytp-menuitem">Loop</div>
        <div class="ytp-menuitem">Stats for nerds</div>
      </div>
    </div>
  </div>`;

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>';
const entries = () => [...document.querySelectorAll('.ytp-panel-menu > *')].map((el) => el.textContent!.trim());
const node = (className: string) => document.querySelector<HTMLElement>(`.${className}`);

let ac: AbortController;
let shown: Record<string, boolean>;
const activated: string[] = [];
const item = (name: string, order: number): MenuItem => ({
  className: `test-${name}`,
  icon: ICON,
  labelKey: name,
  order,
  shown: () => shown[name] ?? true,
  activate: () => activated.push(name),
});

beforeEach(() => {
  ac = new AbortController();
  shown = {};
  activated.length = 0;
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
  document.body.innerHTML = '';
});
afterEach(() => {
  ac.abort();
  vi.useRealTimers();
});

describe('our entries in the player menu', () => {
  it('come after YouTube\'s, in their order, and are moved back there', () => {
    addMenuItem(item('last', 100), ac.signal);
    addMenuItem(item('first', 0), ac.signal);
    document.body.innerHTML = MENU;
    expect(placeMenuItems()).toHaveLength(2);
    expect(entries()).toEqual(['Loop', 'Stats for nerds', 'msg:first', 'msg:last']);
    document.querySelector('.ytp-panel-menu')!.insertAdjacentHTML('beforeend', '<div class="ytp-menuitem">New</div>');
    expect(placeMenuItems()).toHaveLength(0);
    expect(entries()).toEqual(['Loop', 'Stats for nerds', 'New', 'msg:first', 'msg:last']);
  });

  it('only while shown', () => {
    addMenuItem(item('a', 0), ac.signal);
    addMenuItem(item('b', 1), ac.signal);
    document.body.innerHTML = MENU;
    placeMenuItems();
    shown.a = false;
    placeMenuItems();
    expect(entries()).toEqual(['Loop', 'Stats for nerds', 'msg:b']);
    shown.a = true;
    placeMenuItems();
    expect(entries()).toEqual(['Loop', 'Stats for nerds', 'msg:a', 'msg:b']);
  });

  it('look like YouTube\'s own entries', () => {
    addMenuItem(item('a', 0), ac.signal);
    document.body.innerHTML = MENU;
    placeMenuItems();
    expect(node('test-a')!.classList.contains('ytp-menuitem')).toBe(true);
    expect(node('test-a')!.getAttribute('role')).toBe('menuitem');
    expect(node('test-a')!.querySelector('.ytp-menuitem-icon svg')).not.toBeNull();
  });

  it('run their action on click or Enter and close the menu', () => {
    addMenuItem(item('a', 0), ac.signal);
    document.body.innerHTML = MENU;
    placeMenuItems();
    node('test-a')!.click();
    expect(activated).toEqual(['a']);
    expect(document.querySelector<HTMLElement>('.ytp-contextmenu')!.style.display).toBe('none');
    node('test-a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(activated).toEqual(['a', 'a']);
  });

  it('grow a menu YouTube sized without them', () => {
    addMenuItem(item('a', 0), ac.signal);
    document.body.innerHTML = MENU;
    const [added] = placeMenuItems();
    Object.defineProperty(added, 'offsetHeight', { value: 40 });
    fitMenu(added!);
    for (const sel of ['.ytp-contextmenu', '.ytp-panel', '.ytp-panel-menu']) {
      expect(document.querySelector<HTMLElement>(sel)!.style.height, sel).toBe('120px');
    }
  });

  it('are added on right click before YouTube opens the menu, on the first open right after, and removed on abort', () => {
    vi.useFakeTimers();
    const own = new AbortController();
    addMenuItem(item('a', 0), own.signal);
    addMenuItem(item('b', 1), ac.signal);
    // First right click: YouTube creates the menu while handling the event.
    window.dispatchEvent(new MouseEvent('contextmenu'));
    document.body.innerHTML = MENU;
    vi.runAllTimers();
    expect(entries()).toEqual(['Loop', 'Stats for nerds', 'msg:a', 'msg:b']);

    shown.a = false;
    window.dispatchEvent(new MouseEvent('contextmenu'));
    expect(node('test-a')).toBeNull();
    shown.a = true;
    window.dispatchEvent(new MouseEvent('contextmenu'));
    expect(entries().slice(-2)).toEqual(['msg:a', 'msg:b']);
    own.abort();
    expect(node('test-a')).toBeNull();
    window.dispatchEvent(new MouseEvent('contextmenu'));
    expect(entries()).toEqual(['Loop', 'Stats for nerds', 'msg:b']);
  });
});
