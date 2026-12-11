import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { setupHotkeys } from '@/entrypoints/options/hotkeys';
import type { Keymap } from '@/shared/hotkeys/keymap';
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';

const h = (key: string, o = {}) => ({ key, ctrl: false, alt: false, shift: false, meta: false, ...o });

let settings: Settings;

/** Renders the hotkeys card with these changed keys. */
function mount(keys: Keymap = {}, mutate?: (s: Settings) => void) {
  document.body.innerHTML = `
    <div id="hotkeys-controls-plus"></div>
    <div id="hotkeys-youtube"></div>`;
  settings = structuredClone(DEFAULT_SETTINGS);
  settings.hotkeys = { keys };
  mutate?.(settings);
  setupHotkeys(createSettingsState(settings, (s) => (settings = s)));
}

const row = (id: string) => document.querySelector<HTMLElement>(`.hotkey-row[data-hotkey-id="${id}"]`)!;
const control = (id: string, name: string) => row(id).querySelector<HTMLButtonElement>(`[data-control="${name}"]`);
const press = (el: HTMLElement, key: string, mods: KeyboardEventInit = {}) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods }));
/** Clicks the key of a row and presses `key`. */
const setKey = (id: string, key: string, mods?: KeyboardEventInit) => {
  const button = control(id, 'key')!;
  button.click();
  press(button, key, mods);
};

beforeEach(() => {
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string, subs?: string | (string | number)[]) =>
    [key, ...[subs ?? []].flat()].join(':'),
  );
  Element.prototype.scrollIntoView = vi.fn();
});

describe('hotkeys page', () => {
  it('lists every action of Controls Plus and every YouTube shortcut, with its key or none', () => {
    mount();
    const ids = (list: string) => [...document.querySelectorAll<HTMLElement>(`#${list} .hotkey-row`)].map((r) => r.dataset.hotkeyId);
    expect(ids('hotkeys-controls-plus')).toEqual([
      'speed.increase',
      'speed.decrease',
      'speed.toggle',
      'speed.default',
      'volume.increase',
      'volume.decrease',
      'volume.toggle',
      'volume.full',
      'volume.default',
      'volume.mono',
      'settings.open',
    ]);
    expect(ids('hotkeys-youtube')).toContain('youtube.k');
    expect(ids('hotkeys-youtube')).toContain('youtube.9');
    expect(control('speed.increase', 'key')!.textContent).toBe('D');
    expect(control('volume.mono', 'key')!.textContent).toBe('hotkeyNone');
    expect(control('volume.mono', 'key')!.classList.contains('unset')).toBe(true);
    expect(control('youtube.5', 'key')!.textContent).toBe('5');
    expect(row('youtube.5').querySelector('.hotkey-label')!.textContent).toBe('ytSeekTo:50');
    // No power or delete buttons; reset only where something changed, remove only where there is a key.
    expect(document.querySelector('.power, .delete-button')).toBeNull();
    expect(control('speed.increase', 'reset')!.disabled).toBe(true);
    expect(control('speed.increase', 'clear')).not.toBeNull();
    expect(control('volume.mono', 'clear')).toBeNull();
  });

  it('gives an action a key', () => {
    mount();
    setKey('volume.mono', 'm', { ctrlKey: true });
    expect(settings.hotkeys.keys).toEqual({ 'volume.mono': h('m', { ctrl: true }) });
    expect(control('volume.mono', 'key')!.textContent).toBe('Ctrl+M');
    expect(control('volume.mono', 'reset')!.disabled).toBe(false);
  });

  it('Escape cancels without a change', () => {
    mount();
    setKey('speed.increase', 'Escape');
    expect(settings.hotkeys.keys).toEqual({});
    expect(control('speed.increase', 'key')!.textContent).toBe('D');
  });

  it('puts a YouTube shortcut on another key', () => {
    mount();
    setKey('youtube.k', 'p');
    expect(settings.hotkeys.keys).toEqual({ 'youtube.k': h('p') });
    expect(control('youtube.k', 'key')!.textContent).toBe('P');
  });

  it('× removes the key, also of a YouTube shortcut; reset brings it back', () => {
    mount();
    control('youtube.k', 'clear')!.click();
    expect(settings.hotkeys.keys).toEqual({ 'youtube.k': null });
    expect(control('youtube.k', 'key')!.textContent).toBe('hotkeyNone');
    expect(control('youtube.k', 'clear')).toBeNull();
    const reset = control('youtube.k', 'reset')!;
    expect(reset.title).toBe('hotkeyReset:K');
    reset.click();
    expect(settings.hotkeys.keys).toEqual({});
    expect(control('youtube.k', 'key')!.textContent).toBe('K');
  });

  it('a default key in use is displaced: struck through, notices jump between both, back once free', () => {
    mount();
    setKey('volume.mono', 'f');
    expect(settings.hotkeys.keys).toEqual({ 'volume.mono': h('f') });
    const yt = control('youtube.f', 'key')!;
    expect(yt.textContent).toBe('F');
    expect(yt.classList.contains('displaced')).toBe(true);
    const own = row('volume.mono').querySelector<HTMLButtonElement>('.hotkey-note')!;
    expect(own.textContent).toBe('hotkeyOverridesYouTube:ytFullscreen');
    own.click();
    expect(row('youtube.f').classList.contains('flash')).toBe(true);
    const back = row('youtube.f').querySelector<HTMLButtonElement>('.hotkey-note')!;
    expect(back.textContent).toBe('hotkeyOverriddenBy:actionVolumeMono');
    back.click();
    expect(row('volume.mono').classList.contains('flash')).toBe(true);
    // YouTube's shortcut itself is unchanged: no reset there.
    expect(control('youtube.f', 'reset')!.disabled).toBe(true);

    control('volume.mono', 'reset')!.click();
    expect(settings.hotkeys.keys).toEqual({});
    expect(control('youtube.f', 'key')!.classList.contains('displaced')).toBe(false);
    expect(document.querySelector('.hotkey-note')).toBeNull();
  });

  it('a YouTube shortcut put elsewhere meanwhile stays there', () => {
    mount();
    setKey('volume.mono', 'f');
    setKey('youtube.f', 'g');
    setKey('volume.mono', 'q');
    expect(settings.hotkeys.keys).toEqual({ 'volume.mono': h('q'), 'youtube.f': h('g') });
    expect(control('youtube.f', 'key')!.textContent).toBe('G');
  });

  it('× on a displaced key: no key, also once it is free', () => {
    mount({ 'volume.mono': h('f') });
    control('youtube.f', 'clear')!.click();
    expect(settings.hotkeys.keys).toEqual({ 'volume.mono': h('f'), 'youtube.f': null });
    control('volume.mono', 'reset')!.click();
    expect(control('youtube.f', 'key')!.textContent).toBe('hotkeyNone');
  });

  it('a key set for another action moves here; that one has none, with a notice until the next change', () => {
    mount({ 'speed.toggle': h('q') });
    setKey('volume.mono', 'q');
    expect(settings.hotkeys.keys).toEqual({ 'volume.mono': h('q'), 'speed.toggle': null });
    expect(control('speed.toggle', 'key')!.textContent).toBe('hotkeyNone');
    const notice = row('volume.mono').querySelector<HTMLButtonElement>('.hotkey-note')!;
    expect(notice.textContent).toBe('hotkeyTakenFrom:actionSpeedToggle');
    notice.click();
    expect(row('speed.toggle').classList.contains('flash')).toBe(true);
    setKey('volume.full', 'w');
    expect(document.querySelector('.hotkey-note')).toBeNull();
  });

  it('keeps the focus in the row when its button goes away', () => {
    mount();
    const clear = control('speed.increase', 'clear')!;
    clear.focus();
    clear.click();
    expect(document.activeElement).toBe(control('speed.increase', 'key'));
  });

  it('shows when the feature of an action is switched off', () => {
    mount({}, (s) => (s.speed.enabled = false));
    expect(row('speed.increase').querySelector('.hotkey-hint')!.textContent).toBe('hotkeyFeatureOff:featureSpeed');
    expect(row('speed.increase').classList.contains('off')).toBe(true);
    expect(row('youtube.k').querySelector('.hotkey-hint')).toBeNull();
  });
});
