import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { setupHotkeys } from '@/entrypoints/options/hotkeys';
import { DEFAULT_SETTINGS, type HotkeyBinding, type Settings } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';

const h = (key: string) => ({ key, ctrl: false, alt: false, shift: false, meta: false });

let settings: Settings;

/** Renders the hotkeys card with these own hotkeys. */
function mount(custom: HotkeyBinding[] = [], disabled: string[] = []) {
  document.body.innerHTML = `
    <p id="hotkeys-custom-empty"></p>
    <div id="hotkeys-custom"></div>
    <button id="hotkey-add"></button>
    <div id="hotkeys-controls-plus"></div>
    <div id="hotkeys-youtube"></div>`;
  settings = structuredClone(DEFAULT_SETTINGS);
  settings.hotkeys = { custom, disabled };
  setupHotkeys(createSettingsState(settings, (s) => (settings = s)));
}

const row = (id: string) => document.querySelector<HTMLElement>(`.hotkey-row[data-hotkey-id="${id}"]`)!;
const press = (el: HTMLElement, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

beforeEach(() => {
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string, subs?: string | (string | number)[]) =>
    [key, ...[subs ?? []].flat()].join(':'),
  );
  Element.prototype.scrollIntoView = vi.fn();
});

describe('hotkeys page', () => {
  it('shows three groups; own hotkeys are empty by default', () => {
    mount();
    expect(document.querySelectorAll('#hotkeys-custom .hotkey-row')).toHaveLength(0);
    expect(document.getElementById('hotkeys-custom-empty')!.hidden).toBe(false);
    expect(document.querySelectorAll('#hotkeys-controls-plus .hotkey-row')).toHaveLength(3);
    expect(row('youtube.k').querySelector('kbd')!.textContent).toBe('K');
    expect(row('youtube.digits').querySelectorAll('kbd')).toHaveLength(10);
  });

  it('a new hotkey has no action chosen and is saved once action and key are set', () => {
    mount();
    document.getElementById('hotkey-add')!.click();
    const draft = row('draft');
    const select = draft.querySelector('select')!;
    expect(select.value).toBe('');
    expect(settings.hotkeys.custom).toEqual([]);
    const key = draft.querySelector<HTMLButtonElement>('.hotkey-key')!;
    key.click();
    press(key, 'q');
    expect(settings.hotkeys.custom).toEqual([]);
    select.value = 'volume.mono';
    select.dispatchEvent(new Event('change'));
    expect(settings.hotkeys.custom).toEqual([{ action: 'volume.mono', hotkey: h('q') }]);
    expect(row('draft')).toBeNull();
    expect(row('custom:0').querySelector('select')!.value).toBe('volume.mono');
  });

  it('refuses a key that another own hotkey already uses', () => {
    mount([
      { action: 'volume.mono', hotkey: h('q') },
      { action: 'volume.full', hotkey: h('w') },
    ]);
    const key = row('custom:1').querySelector<HTMLButtonElement>('.hotkey-key')!;
    key.click();
    press(key, 'q');
    expect(settings.hotkeys.custom[1]!.hotkey.key).toBe('w');
    const error = row('custom:1').querySelector<HTMLButtonElement>('.hotkey-note.error')!;
    expect(error.textContent).toBe('hotkeyTaken:Q:actionVolumeMono');
    error.click();
    expect(row('custom:0').classList.contains('flash')).toBe(true);
  });

  it('an own hotkey on K: notice on it, YouTube\'s K struck through, each jumps to the other', () => {
    mount([{ action: 'speed.default', hotkey: h('k') }]);
    const yt = row('youtube.k');
    expect(yt.classList.contains('overridden')).toBe(true);
    const own = row('custom:0').querySelector<HTMLButtonElement>('.hotkey-note.caution')!;
    expect(own.textContent).toBe('hotkeyOverridesYouTube:ytPlayPause');
    own.click();
    expect(yt.classList.contains('flash')).toBe(true);
    const back = yt.querySelector<HTMLButtonElement>('.hotkey-note.caution')!;
    expect(back.textContent).toBe('hotkeyOverriddenByCustom:actionSpeedDefault');
    back.click();
    expect(row('custom:0').classList.contains('flash')).toBe(true);
  });

  it('only the taken digit is struck through', () => {
    mount([{ action: 'speed.default', hotkey: h('5') }]);
    const digits = row('youtube.digits');
    expect(digits.classList.contains('overridden')).toBe(false);
    expect([...digits.querySelectorAll('kbd.overridden')].map((k) => k.textContent)).toEqual(['5']);
  });

  it('the power button switches built-in hotkeys off and on', () => {
    mount();
    const power = () => row('youtube.k').querySelector<HTMLButtonElement>('.power')!;
    expect(power().getAttribute('aria-pressed')).toBe('true');
    power().click();
    expect(settings.hotkeys.disabled).toEqual(['youtube.k']);
    expect(row('youtube.k').classList.contains('off')).toBe(true);
    expect(power().getAttribute('aria-pressed')).toBe('false');
    power().click();
    expect(settings.hotkeys.disabled).toEqual([]);
  });

  it('deleting an own hotkey takes a second click', () => {
    mount([{ action: 'volume.mono', hotkey: h('q') }]);
    const remove = row('custom:0').querySelector<HTMLButtonElement>('.delete-button')!;
    remove.click();
    expect(settings.hotkeys.custom).toHaveLength(1);
    expect(remove.classList.contains('confirming')).toBe(true);
    expect(remove.textContent).toBe('removeConfirm');
    remove.click();
    expect(settings.hotkeys.custom).toHaveLength(0);
    expect(document.getElementById('hotkeys-custom-empty')!.hidden).toBe(false);
  });

  it('shows when the feature of a hotkey is switched off', () => {
    mount();
    settings.speed.enabled = false;
    setupHotkeys(createSettingsState(settings, (s) => (settings = s)));
    expect(row('speed.increase').querySelector('.hotkey-hint')!.textContent).toBe('hotkeyFeatureOff:featureSpeed');
  });
});
