import { describe, expect, it } from 'vitest';
import { activeBindings, blockedKeys, hotkeyEntries, shortcutLabel } from '@/shared/hotkeys/bindings';
import { HotkeyDispatcher, type HotkeyBinding, isSentToYouTube, pressForYouTube } from '@/shared/hotkeys/dispatcher';
import { formatHotkey, hotkeyFromEvent, plainKey, sameHotkey } from '@/shared/hotkeys/hotkey';
import { assignHotkey, HOTKEY_DEFS, type Keymap, resetHotkey } from '@/shared/hotkeys/keymap';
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
const keyIn = (keys: Keymap, id: string) => entry(settings(keys), id).hotkey;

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
  it('Controls Plus has D, S and R for speed, the arrow keys for volume and N, B and V for quality, every other action starts without a key', () => {
    const ours = HOTKEY_DEFS.filter((d) => d.source === 'controlsPlus');
    expect(ours.filter((d) => d.defaultHotkey).map((d) => [d.id, d.defaultHotkey!.key])).toEqual([
      ['speed.increase', 'd'],
      ['speed.decrease', 's'],
      ['speed.toggle', 'r'],
      ['volume.increase', 'ArrowUp'],
      ['volume.decrease', 'ArrowDown'],
      ['quality.increase', 'n'],
      ['quality.decrease', 'b'],
      ['quality.default', 'g'],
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
  it("YouTube's grid (V), caption opacity (O, W) and chapter jumps (Ctrl + ←/→) are on YouTube's keys by default", () => {
    const def = (id: string) => HOTKEY_DEFS.find((d) => d.id === id)!;
    expect(def('youtube.v')).toMatchObject({ labelKey: 'ytFullscreenGrid', defaultHotkey: h('v') });
    expect(def('youtube.o')).toMatchObject({ labelKey: 'ytCaptionsTextOpacity', defaultHotkey: h('o') });
    expect(def('youtube.w')).toMatchObject({ labelKey: 'ytCaptionsWindowOpacity', defaultHotkey: h('w') });
    expect(def('youtube.ctrl-left')).toMatchObject({ labelKey: 'ytPreviousChapter', defaultHotkey: h('ArrowLeft', { ctrl: true }) });
    expect(formatHotkey(def('youtube.ctrl-right').defaultHotkey!)).toBe('Ctrl+→');
    expect(YOUTUBE_SHORTCUTS.find((y) => y.id === 'youtube.ctrl-right')!.press).toMatchObject({ key: 'ArrowRight', keyCode: 39, ctrlKey: true });
  });
  it("YouTube's volume shortcuts have no key by default, but know YouTube's own", () => {
    const up = HOTKEY_DEFS.find((d) => d.id === 'youtube.up')!;
    expect(up).toMatchObject({ defaultHotkey: null, youtubeHotkey: h('ArrowUp') });
    expect(HOTKEY_DEFS.find((d) => d.id === 'youtube.left')).toMatchObject({ defaultHotkey: h('ArrowLeft'), youtubeHotkey: h('ArrowLeft') });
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
  it('a default key is taken for good: the other one has none, also once the key is free (mono on F)', () => {
    const keys: Keymap = {};
    expect(assignHotkey(keys, 'volume.mono', h('f'))).toEqual(['youtube.f']);
    expect(keys).toEqual({ 'volume.mono': h('f'), 'youtube.f': null });
    expect(resetHotkey(keys, 'volume.mono')).toEqual([]);
    expect(keys).toEqual({ 'youtube.f': null });
    expect(keyIn(keys, 'youtube.f')).toBeNull();
  });
  it('a key the user had set elsewhere moves: the other one has none, reset gives it its default', () => {
    const keys: Keymap = { 'speed.toggle': h('q') };
    expect(assignHotkey(keys, 'volume.mono', h('q'))).toEqual(['speed.toggle']);
    expect(keys).toEqual({ 'volume.mono': h('q'), 'speed.toggle': null });
    expect(resetHotkey(keys, 'speed.toggle')).toEqual([]);
    expect(keyIn(keys, 'speed.toggle')).toEqual(h('r'));
  });
  it('reset takes the default key back from whoever has it now', () => {
    const keys: Keymap = { 'speed.toggle': h('q'), 'volume.mono': h('r') };
    expect(resetHotkey(keys, 'speed.toggle')).toEqual(['volume.mono']);
    expect(keys).toEqual({});
    expect(keyIn(keys, 'speed.toggle')).toEqual(h('r'));
  });
  it('putting one on its own default key takes it back from whoever the user gave it', () => {
    const keys: Keymap = { 'volume.mono': h('f'), 'youtube.f': null };
    expect(assignHotkey(keys, 'youtube.f', h('f'))).toEqual(['volume.mono']);
    expect(keys).toEqual({});
    expect(keyIn(keys, 'youtube.f')).toEqual(h('f'));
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
    const s = settings({ 'volume.toggle': h('h'), 'speed.decrease': null, 'youtube.j': h('q'), 'youtube.l': null });
    expect(activeBindings(s)).toEqual([
      { action: 'speed.increase', hotkey: h('d') },
      { action: 'speed.toggle', hotkey: h('r') },
      { action: 'volume.increase', hotkey: h('ArrowUp') },
      { action: 'volume.decrease', hotkey: h('ArrowDown') },
      { action: 'volume.toggle', hotkey: h('h') },
      { action: 'quality.increase', hotkey: h('n') },
      { action: 'quality.decrease', hotkey: h('b') },
      { action: 'quality.default', hotkey: h('g') },
      { action: 'youtube.j', hotkey: h('q') },
    ]);
  });
  it("YouTube's own keys of moved or removed shortcuts are kept from YouTube", () => {
    expect(blockedKeys(settings({ 'youtube.j': h('q'), 'youtube.5': null, 'speed.increase': null }))).toEqual([
      plainKey('j'),
      plainKey('ArrowUp'),
      plainKey('ArrowDown'),
      plainKey('5'),
    ]);
    expect(blockedKeys(settings())).toEqual([plainKey('ArrowUp'), plainKey('ArrowDown')]);
  });
  it('our volume actions have the arrow keys by default; YouTube gets them back while volume is off', () => {
    expect(entry(settings(), 'youtube.up')).toMatchObject({ hotkey: null, changed: false, onYouTubeKey: false, replacedByOurs: true });
    expect(entry(settings(), 'volume.increase')).toMatchObject({ replacesYouTube: true });
    expect(entry(settings(), 'volume.toggle').replacesYouTube).toBeUndefined();
    expect(entry(settings(), 'youtube.k').replacedByOurs).toBeUndefined();
    const off = settings({}, (x) => (x.volume.enabled = false));
    expect(entry(off, 'youtube.up')).toMatchObject({ hotkey: h('ArrowUp'), onYouTubeKey: true });
    expect(entry(off, 'youtube.up').replacedByOurs).toBeUndefined();
    expect(entry(off, 'volume.increase').replacesYouTube).toBeUndefined();
    expect(activeBindings(off).map((b) => b.action)).toEqual([
      'speed.increase',
      'speed.decrease',
      'speed.toggle',
      'quality.increase',
      'quality.decrease',
      'quality.default',
    ]);
    expect(blockedKeys(off)).toEqual([]);
  });
  it('a volume arrow key the user chose stays with volume while it is off; YouTube keeps a shortcut the user changed', () => {
    const keys: Keymap = {};
    assignHotkey(keys, 'volume.mono', h('ArrowUp'));
    expect(keys).toEqual({ 'volume.mono': h('ArrowUp'), 'volume.increase': null });
    const off = settings(keys, (x) => (x.volume.enabled = false));
    expect(entry(off, 'youtube.up').hotkey).toBeNull();
    expect(entry(off, 'youtube.up').replacedByOurs).toBeUndefined(); // ↑ was put elsewhere: no longer by default
    expect(blockedKeys(off)).toContainEqual(plainKey('ArrowUp'));
    expect(blockedKeys(off)).not.toContainEqual(plainKey('ArrowDown'));
  });
  it("putting YouTube's shortcut on its own arrow key takes it from volume and leaves it to YouTube", () => {
    const keys: Keymap = {};
    expect(assignHotkey(keys, 'youtube.down', h('ArrowDown'))).toEqual(['volume.decrease']);
    expect(keys).toEqual({ 'youtube.down': h('ArrowDown'), 'volume.decrease': null });
    const s = settings(keys);
    expect(entry(s, 'youtube.down')).toMatchObject({ hotkey: h('ArrowDown'), onYouTubeKey: true });
    expect(activeBindings(s).map((b) => b.action)).not.toContain('youtube.down');
    expect(blockedKeys(s)).toEqual([plainKey('ArrowUp')]);
    expect(resetHotkey(keys, 'youtube.down')).toEqual([]);
    expect(keys).toEqual({ 'volume.decrease': null });
  });
  it('entries tell the key, what is changed, and a switched-off feature', () => {
    const s = settings({ 'speed.default': h('k'), 'youtube.k': null }, (x) => (x.speed.enabled = false));
    expect(entry(s, 'speed.default')).toMatchObject({ hotkey: h('k'), changed: true, onYouTubeKey: false, featureOff: { id: 'speed' } });
    expect(entry(s, 'youtube.k')).toMatchObject({ hotkey: null, changed: true, onYouTubeKey: false, featureOff: undefined });
    expect(entry(s, 'youtube.j')).toMatchObject({ hotkey: h('j'), changed: false, onYouTubeKey: true });
    expect(entry(s, 'volume.mono')).toMatchObject({ hotkey: null, changed: false, onYouTubeKey: false });
    // The feature is off: its key does nothing, but K still belongs to it, not to YouTube.
    expect(activeBindings(s).map((b) => b.action)).toEqual([
      'volume.increase',
      'volume.decrease',
      'quality.increase',
      'quality.decrease',
      'quality.default',
    ]);
    expect(blockedKeys(s)).toEqual([plainKey('k'), plainKey('ArrowUp'), plainKey('ArrowDown')]);
  });
  it("a YouTube key taken by an action goes to that action, not to YouTube", () => {
    const keys: Keymap = {};
    assignHotkey(keys, 'volume.mono', h('f'));
    const s = settings(keys);
    expect(activeBindings(s)).toContainEqual({ action: 'volume.mono', hotkey: h('f') });
    expect(activeBindings(s).map((b) => b.action)).not.toContain('youtube.f');
    expect(blockedKeys(s)).toEqual([plainKey('ArrowUp'), plainKey('ArrowDown'), plainKey('f')]);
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
  it('an action or block on an arrow key, Home or End only applies where YouTube takes that key; elsewhere the page keeps it', () => {
    let ran = 0;
    let inPlayer = false;
    const d = new HotkeyDispatcher(
      () => [{ action: 'test', hotkey: h('ArrowUp') }, { action: 'test', hotkey: h('End') }, ...bindings],
      () => true,
      () => [h('ArrowUp')],
      () => inPlayer,
    );
    d.register('test', () => ran++);
    const outside = kev('ArrowUp');
    expect(d.onKeydown(outside)).toBe(false); // neither run nor blocked
    expect(outside.defaultPrevented).toBe(false);
    expect(d.onKeydown(kev('End'))).toBe(false);
    expect(d.onKeydown(kev('d'))).toBe(true);
    expect(ran).toBe(1);
    inPlayer = true;
    const inside = kev('ArrowUp');
    expect(d.onKeydown(inside)).toBe(true);
    expect(d.onKeydown(kev('End'))).toBe(true);
    expect(inside.defaultPrevented).toBe(true);
    expect(ran).toBe(3);
  });
  it('a press sent to YouTube carries Ctrl', () => {
    const player = document.createElement('div');
    document.body.append(player);
    const seen: [string, boolean][] = [];
    for (const type of ['keydown', 'keyup']) player.addEventListener(type, (e) => seen.push([e.type, (e as KeyboardEvent).ctrlKey]));
    pressForYouTube(player, { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, ctrlKey: true });
    expect(seen).toEqual([['keydown', true], ['keyup', true]]);
    player.remove();
  });
  it('keeps the keyup of a key it ran or blocked from YouTube, once; other keyups pass', () => {
    const d = new HotkeyDispatcher(() => [{ action: 'test', hotkey: h('ArrowRight', { ctrl: true }) }], () => true, () => [h('k')]);
    d.register('test', () => {});
    const up = (key: string, code: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent('keyup', { key, code, ...mods });
    expect(d.onKeyup(up('ArrowRight', 'ArrowRight', { ctrlKey: true }))).toBe(false); // no keydown before
    expect(d.onKeydown(kev('ArrowRight', { code: 'ArrowRight', ctrlKey: true }))).toBe(true);
    // Ctrl released first: still the same key.
    expect(d.onKeyup(up('ArrowRight', 'ArrowRight'))).toBe(true);
    expect(d.onKeyup(up('ArrowRight', 'ArrowRight'))).toBe(false);
    expect(d.onKeydown(kev('k', { code: 'KeyK' }))).toBe(true);
    expect(d.onKeyup(up('K', 'KeyK', { shiftKey: true }))).toBe(true);
    expect(d.onKeydown(kev('j', { code: 'KeyJ' }))).toBe(false);
    expect(d.onKeyup(up('j', 'KeyJ'))).toBe(false);
  });
  it('a keyup sent to YouTube passes, also on a key it ran', () => {
    const d = new HotkeyDispatcher(() => [{ action: 'test', hotkey: h('k') }], () => true);
    d.register('test', () => {});
    expect(d.onKeydown(kev('k', { code: 'KeyK' }))).toBe(true);
    const player = document.createElement('div');
    document.body.append(player);
    const kept: boolean[] = [];
    player.addEventListener('keyup', (e) => kept.push(d.onKeyup(e)));
    pressForYouTube(player, { key: 'k', code: 'KeyK', keyCode: 75 });
    expect(kept).toEqual([false]);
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
