import { describe, expect, it } from 'vitest';
import { clickTarget, defaultSpeed, needleAngle, speedForNewVideo, stepSpeed } from '@/features/speed/logic';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';

const speed = (over: Partial<typeof DEFAULT_SETTINGS.speed> = {}) => ({ ...DEFAULT_SETTINGS.speed, ...over });

describe('stepSpeed', () => {
  it('adds the step without float drift', () => {
    expect(stepSpeed(1, 1, 0.1)).toBe(1.1);
    expect(stepSpeed(1.2, -1, 0.1)).toBe(1.1);
    expect(stepSpeed(0.7, 1, 0.1)).toBe(0.8);
  });
  it('stops at 1× when crossing it', () => {
    expect(stepSpeed(0.75, 1, 0.5)).toBe(1);
    expect(stepSpeed(1, 1, 0.5)).toBe(1.5);
    expect(stepSpeed(1.25, -1, 0.5)).toBe(1);
    expect(stepSpeed(1, -1, 0.5)).toBe(0.5);
  });
  it('clamps to 0.1–16', () => {
    expect(stepSpeed(0.1, -1, 0.1)).toBe(0.1);
    expect(stepSpeed(16, 1, 0.1)).toBe(16);
  });
});

describe('needleAngle', () => {
  it('maps 0.1 left, 1 up, 4 right', () => {
    expect(needleAngle(0.1)).toBe(-85);
    expect(needleAngle(1)).toBe(0);
    expect(needleAngle(4)).toBe(85);
    expect(needleAngle(16)).toBe(85);
    expect(needleAngle(2)).toBeGreaterThan(0);
    expect(needleAngle(0.5)).toBeLessThan(0);
  });
});

describe('clickTarget', () => {
  it('toggles to 1x and back to the last speed', () => {
    expect(clickTarget(1.5, 1.5, speed())).toBe(1);
    expect(clickTarget(1, 1.5, speed())).toBe(1.5);
  });
  it('does nothing at 1x without a stored speed', () => {
    expect(clickTarget(1, null, speed())).toBeNull();
  });
  it('fixed mode jumps to the default speed and back to 1x', () => {
    const fixed = speed({ clickMode: 'fixed', customDefault: true, defaultSpeed: 2.5 });
    expect(clickTarget(1, 1.5, fixed)).toBe(2.5);
    expect(clickTarget(3, null, fixed)).toBe(2.5);
    expect(clickTarget(2.5, 2.5, fixed)).toBe(1);
  });
  it('fixed-stay mode jumps to the default speed and stays there', () => {
    const stay = speed({ clickMode: 'fixedStay', customDefault: true, defaultSpeed: 2.5 });
    expect(clickTarget(1, 1.5, stay)).toBe(2.5);
    expect(clickTarget(2.5, 2.5, stay)).toBe(2.5);
  });
  it('fixed modes go to 1x without a custom default', () => {
    expect(clickTarget(1.5, 1.5, speed({ clickMode: 'fixed', defaultSpeed: 2.5 }))).toBe(1);
    expect(clickTarget(1.5, 1.5, speed({ clickMode: 'fixedStay', defaultSpeed: 2.5 }))).toBe(1);
    expect(clickTarget(1, null, speed({ clickMode: 'fixedStay' }))).toBe(1);
  });
});

describe('defaultSpeed', () => {
  it('is 1x unless a custom default is switched on', () => {
    expect(defaultSpeed(speed({ defaultSpeed: 1.25 }))).toBe(1);
    expect(defaultSpeed(speed({ customDefault: true, defaultSpeed: 1.25 }))).toBe(1.25);
  });
});

describe('speedForNewVideo', () => {
  const state = { current: 1.4, global: 2.2, playlistId: null, previousPlaylistId: null };
  it('uses the default speed by default', () => {
    expect(speedForNewVideo(state, speed({ defaultSpeed: 1.25 }))).toBe(1);
    expect(speedForNewVideo(state, speed({ customDefault: true, defaultSpeed: 1.25 }))).toBe(1.25);
  });
  it('keeps the speed of this tab', () => {
    expect(speedForNewVideo(state, speed({ onNewVideo: 'tab' }))).toBe(1.4);
  });
  it('uses the last speed of any tab globally, else the default', () => {
    expect(speedForNewVideo(state, speed({ onNewVideo: 'global' }))).toBe(2.2);
    expect(speedForNewVideo({ ...state, global: null }, speed({ onNewVideo: 'global', customDefault: true, defaultSpeed: 1.5 }))).toBe(1.5);
  });
  it('starts playlists at 1x and keeps speed inside them', () => {
    const s = speed({ playlistNormalSpeed: true, defaultSpeed: 2 });
    expect(speedForNewVideo({ ...state, playlistId: 'PL1' }, s)).toBe(1);
    expect(speedForNewVideo({ ...state, playlistId: 'PL1', previousPlaylistId: 'PL1' }, s)).toBe(1.4);
    expect(speedForNewVideo({ ...state, playlistId: 'PL2', previousPlaylistId: 'PL1' }, s)).toBe(1);
  });
  it('ignores playlists when the option is off', () => {
    const off = speed({ playlistNormalSpeed: false });
    expect(speedForNewVideo({ ...state, playlistId: 'PL1', previousPlaylistId: 'PL1' }, off)).toBe(1);
  });
});
