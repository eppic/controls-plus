import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  clampToRange,
  DEFAULT_SETTINGS,
  getPath,
  MAX_CUSTOM_HOTKEYS,
  normalizeSettings,
  NUMBER_RANGES,
  setPath,
} from '@/shared/settings/schema';
import { exportSettings, loadSettings, parseSettingsExport, saveSettings } from '@/shared/settings/store';

describe('normalizeSettings', () => {
  it('fills defaults for missing or broken data', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('garbage')).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps valid values and drops wrong types and unknown keys', () => {
    const s = normalizeSettings({ speed: { step: 0.25, resetOnPlay: 'yes', unknown: 1 }, extra: true });
    expect(s.speed.step).toBe(0.25);
    expect(s.speed.resetOnPlay).toBe(DEFAULT_SETTINGS.speed.resetOnPlay);
    expect(s).not.toHaveProperty('extra');
  });
  it('filters invalid hotkeys and wheel modifiers', () => {
    const x = { key: 'x', ctrl: false, alt: false, shift: false, meta: false };
    const s = normalizeSettings({
      hotkeys: { custom: [{ action: 'a', hotkey: x }, { action: 'b' }, { action: 'c', hotkey: { ...x, extra: 1 } }], disabled: ['youtube.k', 'youtube.k', 3] },
      speed: { wheelModifiers: ['ctrl', 'ctrl', 'nope'] },
    });
    expect(s.hotkeys.custom).toEqual([{ action: 'a', hotkey: x }]);
    expect(s.hotkeys.disabled).toEqual(['youtube.k']);
    expect(s.speed.wheelModifiers).toEqual(['ctrl']);
  });
  it('never keeps a key twice in the own hotkeys, and limits their number', () => {
    const k = (key: string) => ({ key, ctrl: false, alt: false, shift: false, meta: false });
    const s = normalizeSettings({ hotkeys: { custom: [{ action: 'a', hotkey: k('x') }, { action: 'b', hotkey: k('x') }], disabled: [] } });
    expect(s.hotkeys.custom).toEqual([{ action: 'a', hotkey: k('x') }]);
    const many = Array.from({ length: 80 }, (_, i) => ({ action: 'a', hotkey: { ...k('x'), key: `F${i}` } }));
    expect(normalizeSettings({ hotkeys: { custom: many, disabled: [] } }).hotkeys.custom).toHaveLength(MAX_CUSTOM_HOTKEYS);
  });
  it('rejects unknown enum values and step sizes', () => {
    expect(normalizeSettings({ ui: { reducedMotion: 'maybe' } }).ui.reducedMotion).toBe('system');
    expect(normalizeSettings({ ui: { language: 'fr' } }).ui.language).toBe('system');
    expect(normalizeSettings({ ui: { language: 'de' } }).ui.language).toBe('de');
    expect(normalizeSettings({ speed: { step: 0.11 } }).speed.step).toBe(DEFAULT_SETTINGS.speed.step);
    expect(normalizeSettings({ speed: { step: 0.25 } }).speed.step).toBe(0.25);
  });
  it('clamps the controls hide delay', () => {
    expect(normalizeSettings({ player: { hideDelay: 5 } }).player.hideDelay).toBe(100);
    expect(normalizeSettings({ player: { hideDelay: 99999 } }).player.hideDelay).toBe(10000);
    expect(normalizeSettings({ player: { hideDelay: 700 } }).player.hideDelay).toBe(700);
  });
  it('clamps every numeric setting on import, also those only limited by the page before', () => {
    const s = normalizeSettings({
      ui: { toastDuration: 0 },
      input: { trackpadThreshold: -3 },
      speed: { defaultSpeed: 99 },
    });
    expect(s.ui.toastDuration).toBe(300);
    expect(s.input.trackpadThreshold).toBe(5);
    expect(s.speed.defaultSpeed).toBe(16);
  });
  it('keeps every default within its range', () => {
    for (const [path, range] of Object.entries(NUMBER_RANGES)) {
      const value = getPath(DEFAULT_SETTINGS, path);
      expect(clampToRange(value as number, range), path).toBe(value);
    }
  });
  it('rounds to the decimals of the step', () => {
    expect(clampToRange(1.234, { min: 0.1, max: 16, step: 0.05 })).toBe(1.23);
    expect(clampToRange(42.6, { min: 0, max: 100, step: 1 })).toBe(43);
  });
  it('has a range for every number field of the settings page', () => {
    const html = readFileSync('src/entrypoints/options/index.html', 'utf8');
    const paths = [...html.matchAll(/<input[^>]*type="number"[^>]*data-setting="([^"]+)"/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) expect(Object.keys(NUMBER_RANGES)).toContain(path);
  });
  it('rejects unknown theme modes and button positions', () => {
    expect(normalizeSettings({ theme: { mode: 'neon' } }).theme.mode).toBe('off');
    expect(normalizeSettings({ player: { buttonPosition: 'left' } }).player.buttonPosition).toBe('first');
    expect(normalizeSettings({ speed: { onNewVideo: 'youtube' } }).speed.onNewVideo).toBe('default');
  });
  it('keeps a default speed set before it needed switching on', () => {
    expect(normalizeSettings({ speed: { defaultSpeed: 1.5 } }).speed.customDefault).toBe(true);
    expect(normalizeSettings({ speed: { defaultSpeed: 1 } }).speed.customDefault).toBe(false);
    expect(normalizeSettings({ speed: { customDefault: false, defaultSpeed: 1.5 } }).speed.customDefault).toBe(false);
    expect(normalizeSettings({ speed: {} }).speed.customDefault).toBe(false);
  });
  it('drops the old volume-only wheel option; the wheel over controls is on by default', () => {
    const s = normalizeSettings({ volume: { wheelOverSlider: false } });
    expect(s.volume).not.toHaveProperty('wheelOverSlider');
    expect(s.input.wheelOverControls).toBe(true);
  });
  it('drops the old "open the menu on release" option and fixed click values; keeps the fixed-stay click mode', () => {
    const s = normalizeSettings({
      input: { contextMenuOnRelease: false },
      speed: { clickMode: 'fixedStay', clickSpeed: 2 },
      volume: { clickVolume: 50 },
    });
    expect(s.input).not.toHaveProperty('contextMenuOnRelease');
    expect(s.speed).not.toHaveProperty('clickSpeed');
    expect(s.volume).not.toHaveProperty('clickVolume');
    expect(s.speed.clickMode).toBe('fixedStay');
  });
  it('migrates the old "keep" option to per-tab', () => {
    expect(normalizeSettings({ speed: { onNewVideo: 'keep' } }).speed.onNewVideo).toBe('tab');
  });
  it('validates and clamps the volume settings', () => {
    const s = normalizeSettings({
      volume: { step: 7, clickMode: 'x', defaultVolume: 150, boostMax: 9999, wheelModifiers: ['rightButton', 'rightButton', 'x'] },
    });
    expect(s.volume.step).toBe(DEFAULT_SETTINGS.volume.step);
    expect(s.volume.clickMode).toBe('toggle');
    expect(s.volume.defaultVolume).toBe(100);
    expect(s.volume.boostMax).toBe(600);
    expect(s.volume.wheelModifiers).toEqual(['rightButton']);
    expect(normalizeSettings({ volume: { boostMax: 10 } }).volume.boostMax).toBe(110);
    expect(normalizeSettings({ volume: { onNewVideo: 'sometimes' } }).volume.onNewVideo).toBe('youtube');
    expect(normalizeSettings({ volume: { onNewVideo: 'tab' } }).volume.onNewVideo).toBe('tab');
  });
  it('adds volume defaults to settings saved before the volume feature', () => {
    const s = normalizeSettings({ speed: { step: 0.25 } });
    expect(s.volume).toEqual(DEFAULT_SETTINGS.volume);
    expect(s.volume.boost).toBe(false);
  });
  it('drops the removed meta wheel modifier', () => {
    expect(normalizeSettings({ speed: { wheelModifiers: ['meta', 'alt'] } }).speed.wheelModifiers).toEqual(['alt']);
  });
});

describe('paths', () => {
  it('reads and writes dotted paths', () => {
    const s = structuredClone(DEFAULT_SETTINGS);
    setPath(s, 'speed.step', 0.5);
    expect(getPath(s, 'speed.step')).toBe(0.5);
  });
});

describe('store', () => {
  it('round-trips through storage', async () => {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.speed.defaultSpeed = 1.5;
    await saveSettings(s);
    expect((await loadSettings()).speed.defaultSpeed).toBe(1.5);
  });
  it('exports and imports', () => {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.ui.reducedMotion = 'on';
    expect(parseSettingsExport(exportSettings(s))).toEqual(s);
  });
  it('rejects foreign files', () => {
    expect(() => parseSettingsExport('{"a":1}')).toThrow();
    expect(() => parseSettingsExport('not json')).toThrow();
  });
});
