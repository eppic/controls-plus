import { describe, expect, it } from 'vitest';
import { activeBindings, blockedKeys, hotkeyEntries, shortcutLabel } from '@/shared/hotkeys/bindings';
import { HotkeyDispatcher, type HotkeyBinding, isSentToYouTube, pressForYouTube } from '@/shared/hotkeys/dispatcher';
import { formatHotkey, hotkeyFromEvent, plainKey, sameHotkey } from '@/shared/hotkeys/hotkey';
import { assignHotkey, HOTKEY_DEFS, type Keymap, resetHotkey, resolveKeys } from '@/shared/hotkeys/keymap';
import { YOUTUBE_SHORTCUTS } from '@/shared/hotkeys/youtube-shortcuts';
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings/schema';

const kev = (key: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });
const h = (key: string, o = {}) => ({ key, ctrl: false, alt: false, shift: false, meta: false, ...o });

/** Settings with these changed keys. */
const settings = (keys: Keymap = {}, mutate?: (s: Settings) => void) => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.hotkeys = { keys };
  mutate?.(s);
  return s;
};
const entry = (s: Settings, id: string) => hotkeyEntries(s).find((e) => e.id === id)!;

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

describe('hotkey list', () => {
  it('Controls Plus has D, S and R for speed, every other action starts without a key', () => {
    const ours = HOTKEY_DEFS.filter((d) => d.source === 'controlsPlus');
    expect(ours.filter((d) => d.defaultHotkey).map((d) => [d.id, d.defaultHotkey!.key])).toEqual([
      ['speed.increase', 'd'],
      ['speed.decrease', 's'],
      ['speed.toggle', 'r'],
    ]);
    expect(ours.map((d) => d.id)).toContain('volume.mono');
  });
  it('YouTube shortcuts have unique ids and keys; each digit is its own', () => {
    const ids = YOUTUBE_SHORTCUTS.map((y) => y.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = YOUTUBE_SHORTCUTS.map((y) => formatHotkey(y.hotkey));
    expect(new Set(keys).size).toBe(keys.length);
    expect(YOUTUBE_SHORTCUTS.find((y) => y.id === 'youtube.5')).toMatchObject({ labelKey: 'ytSeekTo', labelArgs: ['50'], press: { key: '5', keyCode: 53 } });
  });
  it('no key is used twice by default; nothing is changed', () => {
    const keys = HOTKEY_DEFS.flatMap((d) => (d.defaultHotkey ? [formatHotkey(d.defaultHotkey)] : []));
    expect(new Set(keys).size).toBe(keys.length);
    expect(DEFAULT_SETTINGS.hotkeys).toEqual({ keys: {} });
  });
});

describe('assigning keys', () => {
  it('stores only changes: the default key is forgotten', () => {
    const keys: Keymap = {};
    assignHotkey(keys, 'speed.toggle', h('q'));
    expect(keys).toEqual({ 'speed.toggle': h('q') });
    assignHotkey(keys, 'speed.toggle', h('r'));
    expect(keys).toEqual({});
    assignHotkey(keys, 'volume.mono', null);
    expect(keys).toEqual({});
  });
  it('a default key is only displaced: it comes back once the key is free (your example: mono on F)', () => {
    const keys: Keymap = {};
    expect(assignHotkey(keys, 'volume.mono', h('f'))).toEqual([]);
    expect(keys).toEqual({ 'volume.mono': h('f') });
    expect(resolveKeys(keys).get('youtube.f')).toEqual({ hotkey: null, changed: false, displacedBy: 'volume.mono' });
    resetHotkey(keys, 'volume.mono');
    expect(keys).toEqual({});
    expect(resolveKeys(keys).get('youtube.f')).toEqual({ hotkey: h('f'), changed: false });
  });
  it('a key the user set elsewhere stays there when the other one moves on', () => {
    const keys: Keymap = {};
    assignHotkey(keys, 'volume.mono', h('f'));
    assignHotkey(keys, 'youtube.f', h('g'));
    assignHotkey(keys, 'volume.mono', h('q'));
    expect(keys).toEqual({ 'volume.mono': h('q'), 'youtube.f': h('g') });
    expect(resolveKeys(keys).get('youtube.f')!.hotkey).toEqual(h('g'));
  });
  it('a key the user had set elsewhere moves: the other one has none, reset gives it its default', () => {
    const keys: Keymap = { 'speed.toggle': h('q') };
    expect(assignHotkey(keys, 'volume.mono', h('q'))).toEqual(['speed.toggle']);
    expect(keys).toEqual({ 'volume.mono': h('q'), 'speed.toggle': null });
    resetHotkey(keys, 'speed.toggle');
    expect(resolveKeys(keys).get('speed.toggle')!.hotkey).toEqual(h('r'));
  });
  it('a reset default key is displaced if the user gave it to another one', () => {
    const keys: Keymap = { 'speed.toggle': h('q'), 'volume.mono': h('r') };
    resetHotkey(keys, 'speed.toggle');
    expect(keys).toEqual({ 'volume.mono': h('r') });
    expect(resolveKeys(keys).get('speed.toggle')).toEqual({ hotkey: null, changed: false, displacedBy: 'volume.mono' });
  });
  it('putting one on its own default key takes it back from whoever the user gave it', () => {
    const keys: Keymap = { 'volume.mono': h('f') };
    expect(assignHotkey(keys, 'youtube.f', h('f'))).toEqual(['volume.mono']);
    expect(keys).toEqual({});
    expect(resolveKeys(keys).get('youtube.f')!.hotkey).toEqual(h('f'));
  });
  it('removing a key takes nothing from others', () => {
    const keys: Keymap = {};
    expect(assignHotkey(keys, 'youtube.k', null)).toEqual([]);
    expect(keys).toEqual({ 'youtube.k': null });
  });
  it('unknown ids change nothing', () => {
    const keys: Keymap = {};
    expect(assignHotkey(keys, 'nope', h('d'))).toEqual([]);
    expect(keys).toEqual({});
  });
});

describe('keys in effect', () => {
  it('our actions with a key, and YouTube shortcuts only when on another key', () => {
    const s = settings({ 'volume.toggle': h('v'), 'speed.decrease': null, 'youtube.j': h('q'), 'youtube.l': null });
    expect(activeBindings(s)).toEqual([
      { action: 'speed.increase', hotkey: h('d') },
      { action: 'speed.toggle', hotkey: h('r') },
      { action: 'volume.toggle', hotkey: h('v') },
      { action: 'youtube.j', hotkey: h('q') },
    ]);
  });
  it("YouTube's own keys of moved or removed shortcuts are kept from YouTube", () => {
    expect(blockedKeys(settings({ 'youtube.j': h('q'), 'youtube.5': null, 'speed.increase': null }))).toEqual([plainKey('j'), plainKey('5')]);
    expect(blockedKeys(settings())).toEqual([]);
  });
  it('entries tell the key, what is changed or displaced, and a switched-off feature', () => {
    const s = settings({ 'speed.default': h('k') }, (x) => (x.speed.enabled = false));
    expect(entry(s, 'speed.default')).toMatchObject({ hotkey: h('k'), changed: true, atDefault: false, featureOff: { id: 'speed' } });
    expect(entry(s, 'speed.default').displaces?.id).toBe('youtube.k');
    expect(entry(s, 'youtube.k')).toMatchObject({ hotkey: null, changed: false, atDefault: false, featureOff: undefined });
    expect(entry(s, 'youtube.k').displacedBy?.id).toBe('speed.default');
    expect(entry(s, 'youtube.j')).toMatchObject({ hotkey: h('j'), changed: false, atDefault: true, displacedBy: undefined });
    expect(entry(s, 'volume.mono')).toMatchObject({ hotkey: null, changed: false, atDefault: false });
    // The feature is off: its key does nothing, but K still belongs to it, not to YouTube.
    expect(activeBindings(s).map((b) => b.action)).toEqual([]);
    expect(blockedKeys(s)).toEqual([plainKey('k')]);
  });
  it('a displaced YouTube key goes to the action that has it', () => {
    const s = settings({ 'volume.mono': h('f') });
    expect(activeBindings(s)).toContainEqual({ action: 'volume.mono', hotkey: h('f') });
    expect(activeBindings(s).map((b) => b.action)).not.toContain('youtube.f');
    expect(blockedKeys(s)).toEqual([plainKey('f')]);
  });
});

describe('shortcutLabel', () => {
  it('shows the key of an action, if it has one', () => {
    expect(shortcutLabel(settings(), 'speed.toggle')).toBe('R');
    expect(shortcutLabel(settings({ 'speed.toggle': h('t', { ctrl: true }) }), 'speed.toggle')).toBe('Ctrl+T');
    expect(shortcutLabel(settings({ 'speed.toggle': null }), 'speed.toggle')).toBeNull();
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
  it('a press sent to YouTube passes, also on a blocked key, and is marked', () => {
    let ran = 0;
    const d = new HotkeyDispatcher(() => [{ action: 'test', hotkey: h('k') }], () => true, () => [h('k')]);
    d.register('test', () => ran++);
    const player = document.createElement('div');
    document.body.append(player);
    const seen: [string, string, number, boolean, boolean][] = [];
    player.addEventListener('keydown', (e) => seen.push([e.key, e.code, e.keyCode, e.shiftKey, isSentToYouTube(e)]));
    window.addEventListener('keydown', (e) => d.onKeydown(e), { capture: true, once: true });
    pressForYouTube(player, { key: 'k', code: 'KeyK', keyCode: 75 });
    expect(seen).toEqual([['k', 'KeyK', 75, false, true]]);
    expect(ran).toBe(0);
    expect(isSentToYouTube(kev('k'))).toBe(false);
    player.remove();
  });
  it('an action on a blocked key still runs', () => {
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
