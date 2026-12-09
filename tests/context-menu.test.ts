import { describe, expect, it } from 'vitest';
import { openMenuOnRelease } from '@/shared/input/context-menu';
import { DEFAULT_SETTINGS, type Settings, type WheelModifier } from '@/shared/settings/schema';

const settings = (speed: WheelModifier[], volume: WheelModifier[], { speedOn = true, volumeOn = true } = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  speed: { ...DEFAULT_SETTINGS.speed, enabled: speedOn, wheelModifiers: speed },
  volume: { ...DEFAULT_SETTINGS.volume, enabled: volumeOn, wheelModifiers: volume },
});

describe('openMenuOnRelease', () => {
  it('is on by default: volume uses the right button', () => {
    expect(openMenuOnRelease(DEFAULT_SETTINGS)).toBe(true);
  });
  it('is on while any feature uses the right button', () => {
    expect(openMenuOnRelease(settings(['rightButton'], ['ctrl']))).toBe(true);
    expect(openMenuOnRelease(settings(['ctrl'], ['shift', 'rightButton']))).toBe(true);
  });
  it('is off without a right-button modifier, or when only a disabled feature uses it', () => {
    expect(openMenuOnRelease(settings(['ctrl'], ['shift']))).toBe(false);
    expect(openMenuOnRelease(settings(['ctrl'], ['rightButton'], { volumeOn: false }))).toBe(false);
  });
});
