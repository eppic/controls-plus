import { describe, expect, it } from 'vitest';
import { activeBindings, blockedKeys, CONTROLS_PLUS_HOTKEYS, hotkeyEntries, shortcutLabel } from '@/shared/hotkeys/bindings';
import { HotkeyDispatcher } from '@/shared/hotkeys/dispatcher';
import { formatHotkey, hotkeyFromEvent, plainKey, sameHotkey } from '@/shared/hotkeys/hotkey';
import { YOUTUBE_SHORTCUTS } from '@/shared/hotkeys/youtube-shortcuts';
import { DEFAULT_SETTINGS, type HotkeyBinding, type Settings } from '@/shared/settings/schema';

const kev = (key: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });
const h = (key: string, o = {}) => ({ key, ctrl: false, alt: false, shift: false, meta: false, ...o });

/** Settings with these own hotkeys and switched-off built-in ones. */
const settings = (custom: HotkeyBinding[] = [], disabled: string[] = [], mutate?: (s: Settings) => void) => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.hotkeys = { custom, disabled };
  mutate?.(s);
  return s;
};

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

describe('built-in hotkeys', () => {
  it('Controls Plus has D, S and R for speed', () => {
    expect(CONTROLS_PLUS_HOTKEYS.map((a) => [a.id, a.defaultHotkey!.key])).toEqual([
      ['speed.increase', 'd'],
      ['speed.decrease', 's'],
      ['speed.toggle', 'r'],
    ]);
  });
  it('YouTube shortcuts have unique ids, the digits share one', () => {
    const ids = YOUTUBE_SHORTCUTS.map((y) => y.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(YOUTUBE_SHORTCUTS.find((y) => y.id === 'youtube.digits')!.hotkeys).toHaveLength(10);
  });
  it('own hotkeys are empty by default', () => {
    expect(DEFAULT_SETTINGS.hotkeys).toEqual({ custom: [], disabled: [] });
  });
});

describe('priority', () => {
  it('own hotkeys first, then the Controls Plus ones they do not take over', () => {
    const s = settings([{ action: 'volume.toggle', hotkey: h('d') }]);
    expect(activeBindings(s)).toEqual([
      { action: 'volume.toggle', hotkey: h('d') },
      { action: 'speed.decrease', hotkey: h('s') },
      { action: 'speed.toggle', hotkey: h('r') },
    ]);
  });
  it('switched-off Controls Plus hotkeys are not in effect', () => {
    expect(activeBindings(settings([], ['speed.toggle'])).map((b) => b.action)).toEqual(['speed.increase', 'speed.decrease']);
  });
  it('marks what overrides what, in both directions', () => {
    const entries = hotkeyEntries(settings([{ action: 'speed.default', hotkey: h('k') }, { action: 'speed.default', hotkey: h('d') }]));
    const byId = (id: string) => entries.find((e) => e.id === id)!;
    expect(byId('custom:0').overrides.map((e) => e.id)).toEqual(['youtube.k']);
    expect(byId('youtube.k').overriddenBy[0]?.id).toBe('custom:0');
    expect(byId('speed.increase').overriddenBy[0]?.id).toBe('custom:1');
    expect(byId('youtube.j').overriddenBy).toEqual([null]);
  });
  it('an own hotkey also overrides a switched-off one', () => {
    const entries = hotkeyEntries(settings([{ action: 'speed.default', hotkey: h('k') }], ['youtube.k']));
    expect(entries.find((e) => e.id === 'youtube.k')!.overriddenBy[0]?.id).toBe('custom:0');
  });
  it('only the taken digit of YouTube\'s 0–9 is overridden', () => {
    const digits = hotkeyEntries(settings([{ action: 'speed.default', hotkey: h('5') }])).find((e) => e.id === 'youtube.digits')!;
    expect(digits.overriddenBy.map((b) => b?.id ?? null)).toEqual([null, null, null, null, null, 'custom:0', null, null, null, null]);
  });
  it('a hotkey of a switched-off feature overrides nothing', () => {
    const s = settings([{ action: 'speed.default', hotkey: h('k') }], [], (x) => (x.speed.enabled = false));
    const entries = hotkeyEntries(s);
    expect(entries.find((e) => e.id === 'custom:0')!.featureOff).toBe(true);
    expect(entries.find((e) => e.id === 'youtube.k')!.overriddenBy).toEqual([null]);
    expect(activeBindings(s)).toEqual([]);
  });
  it('blocks the keys of switched-off YouTube shortcuts', () => {
    expect(blockedKeys(settings([], ['youtube.k', 'speed.increase']))).toEqual([plainKey('k')]);
  });
});

describe('shortcutLabel', () => {
  it('shows the key in effect for an action, the own one first', () => {
    expect(shortcutLabel(settings(), 'speed.toggle')).toBe('R');
    expect(shortcutLabel(settings([{ action: 'speed.toggle', hotkey: h('t', { ctrl: true }) }]), 'speed.toggle')).toBe('Ctrl+T');
    expect(shortcutLabel(settings([], ['speed.toggle']), 'speed.toggle')).toBeNull();
    expect(shortcutLabel(settings(), 'volume.toggle')).toBeNull();
  });
});

describe('HotkeyDispatcher', () => {
  const bindings: HotkeyBinding[] = [{ action: 'test', hotkey: h('d') }];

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
  it('registers several actions until the signal aborts', () => {
    const ran: string[] = [];
    const d = new HotkeyDispatcher(() => [...bindings, { action: 'other', hotkey: h('x') }], () => true);
    const ac = new AbortController();
    d.registerAll(ac.signal, { test: () => ran.push('test'), other: () => ran.push('other') });
    expect(d.onKeydown(kev('d'))).toBe(true);
    expect(d.onKeydown(kev('x'))).toBe(true);
    ac.abort();
    expect(d.onKeydown(kev('d'))).toBe(false);
    expect(ran).toEqual(['test', 'other']);
  });
  it('does nothing while typing in an input', () => {
    let ran = 0;
    const d = new HotkeyDispatcher(() => bindings, () => true, () => [h('d')]);
    d.register('test', () => ran++);
    const input = document.createElement('input');
    document.body.append(input);
    const e = kev('d');
    let handled = true;
    input.addEventListener('keydown', (ev) => (handled = d.onKeydown(ev as KeyboardEvent)));
    input.dispatchEvent(e);
    expect(ran).toBe(0);
    expect(handled).toBe(false);
    input.remove();
  });
  it('does nothing without a video', () => {
    let ran = 0;
    const d = new HotkeyDispatcher(() => bindings, () => false);
    d.register('test', () => ran++);
    expect(d.onKeydown(kev('d'))).toBe(false);
    expect(ran).toBe(0);
  });
  it('keeps a blocked key from YouTube but leaves the browser default', () => {
    const d = new HotkeyDispatcher(() => [], () => false, () => [h('k')]);
    const e = kev('k');
    let reached = false;
    document.body.addEventListener('keydown', () => (reached = true), { once: true });
    window.addEventListener('keydown', (ev) => d.onKeydown(ev), { capture: true, once: true });
    document.body.dispatchEvent(e);
    expect(reached).toBe(false);
    expect(e.defaultPrevented).toBe(false);
  });
  it('an own hotkey on a blocked key still runs', () => {
    let ran = 0;
    const d = new HotkeyDispatcher(() => [{ action: 'test', hotkey: h('k') }], () => true, () => [h('k')]);
    d.register('test', () => ran++);
    const e = kev('k');
    expect(d.onKeydown(e)).toBe(true);
    expect(ran).toBe(1);
    expect(e.defaultPrevented).toBe(true);
  });
});

describe('"Open settings" action', () => {
  it('can be chosen in the hotkey section, but has no key by default', async () => {
    const { ALL_ACTIONS } = await import('@/features/catalog');
    const { OPEN_SETTINGS_ACTION } = await import('@/shared/open-settings');
    const action = ALL_ACTIONS.find((a) => a.id === OPEN_SETTINGS_ACTION);
    expect(action?.labelKey).toBe('actionOpenSettings');
    expect(action?.defaultHotkey).toBeUndefined();
  });
});
