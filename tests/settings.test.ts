import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, getPath, normalizeSettings, setPath } from '@/shared/settings/schema';
import { exportSettings, loadSettings, parseSettingsExport, saveSettings } from '@/shared/settings/store';

describe('normalizeSettings', () => {
  it('fills defaults for missing or broken data', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('garbage')).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps valid values and drops wrong types and unknown keys', () => {
    const s = normalizeSettings({ speed: { step: 0.25, shake: 'yes', unknown: 1 }, extra: true });
    expect(s.speed.step).toBe(0.25);
    expect(s.speed.shake).toBe(DEFAULT_SETTINGS.speed.shake);
    expect(s).not.toHaveProperty('extra');
  });
  it('filters invalid hotkeys and wheel modifiers', () => {
    const s = normalizeSettings({
      hotkeys: [{ action: 'a', hotkey: { key: 'x', ctrl: false, alt: false, shift: false, meta: false } }, { action: 'b' }],
      speed: { wheelModifiers: ['ctrl', 'ctrl', 'nope'] },
    });
    expect(s.hotkeys).toHaveLength(1);
    expect(s.speed.wheelModifiers).toEqual(['ctrl']);
  });
  it('rejects unknown enum values', () => {
    expect(normalizeSettings({ ui: { toastPosition: 'top' } }).ui.toastPosition).toBe('button');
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
    s.ui.toastPosition = 'center';
    expect(parseSettingsExport(exportSettings(s))).toEqual(s);
  });
  it('rejects foreign files', () => {
    expect(() => parseSettingsExport('{"a":1}')).toThrow();
    expect(() => parseSettingsExport('not json')).toThrow();
  });
});
