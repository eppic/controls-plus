import { describe, expect, it } from 'vitest';
import { HotkeyDispatcher } from '@/shared/hotkeys/dispatcher';
import { formatHotkey, hotkeyFromEvent, sameHotkey } from '@/shared/hotkeys/hotkey';
import type { HotkeyBinding } from '@/shared/settings/schema';

const kev = (key: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });

describe('hotkeyFromEvent', () => {
  it('ignores lone modifiers', () => {
    expect(hotkeyFromEvent(kev('Shift', { shiftKey: true }))).toBeNull();
  });
  it('lowercases letters and keeps Shift for them', () => {
    expect(hotkeyFromEvent(kev('K', { shiftKey: true }))).toMatchObject({ key: 'k', shift: true });
  });
  it('drops Shift for symbols, since it is part of the character', () => {
    expect(hotkeyFromEvent(kev('>', { shiftKey: true }))).toMatchObject({ key: '>', shift: false });
  });
  it('names the space key', () => {
    expect(hotkeyFromEvent(kev(' '))?.key).toBe('Space');
  });
});

describe('sameHotkey / formatHotkey', () => {
  const h = (key: string, o = {}) => ({ key, ctrl: false, alt: false, shift: false, meta: false, ...o });
  it('compares modifiers', () => {
    expect(sameHotkey(h('d'), h('d'))).toBe(true);
    expect(sameHotkey(h('d'), h('d', { ctrl: true }))).toBe(false);
    expect(sameHotkey(h('n', { shift: true }), h('n'))).toBe(false);
  });
  it('formats readable labels', () => {
    expect(formatHotkey(h('d', { ctrl: true, shift: true }))).toBe('Ctrl+Shift+D');
    expect(formatHotkey(h('ArrowUp'))).toBe('↑');
  });
});

describe('HotkeyDispatcher', () => {
  const bindings: HotkeyBinding[] = [{ action: 'test', hotkey: { key: 'd', ctrl: false, alt: false, shift: false, meta: false } }];

  it('runs the bound action and stops the event', () => {
    let ran = 0;
    const d = new HotkeyDispatcher(() => bindings, () => true);
    d.register('test', () => ran++);
    const e = kev('d');
    document.body.dispatchEvent(e);
    expect(d.onKeydown(e)).toBe(true);
    expect(ran).toBe(1);
    expect(e.defaultPrevented).toBe(true);
  });
  it('does nothing while typing in an input', () => {
    let ran = 0;
    const d = new HotkeyDispatcher(() => bindings, () => true);
    d.register('test', () => ran++);
    const input = document.createElement('input');
    document.body.append(input);
    const e = kev('d');
    input.addEventListener('keydown', (ev) => d.onKeydown(ev as KeyboardEvent));
    input.dispatchEvent(e);
    expect(ran).toBe(0);
    input.remove();
  });
  it('does nothing without a video', () => {
    let ran = 0;
    const d = new HotkeyDispatcher(() => bindings, () => false);
    d.register('test', () => ran++);
    expect(d.onKeydown(kev('d'))).toBe(false);
    expect(ran).toBe(0);
  });
});

describe('"Open settings" action', () => {
  it('can be chosen in the hotkey section, but has no key by default', async () => {
    const { ALL_ACTIONS } = await import('@/features/catalog');
    const { DEFAULT_SETTINGS } = await import('@/shared/settings/schema');
    const { OPEN_SETTINGS_ACTION } = await import('@/shared/open-settings');
    expect(ALL_ACTIONS.find((a) => a.id === OPEN_SETTINGS_ACTION)?.labelKey).toBe('actionOpenSettings');
    expect(DEFAULT_SETTINGS.hotkeys.some((b) => b.action === OPEN_SETTINGS_ACTION)).toBe(false);
  });
});
