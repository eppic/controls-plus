import { describe, expect, it } from 'vitest';
import {
  FullVolumeHold,
  clickTarget,
  defaultVolume,
  maxVolume,
  splitVolume,
  stepVolume,
  volumeForNewVideo,
} from '@/features/volume/logic';
import { readVolume, storedVolumeEntries, writeVolume } from '@/features/volume/youtube';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';
import { toggleTarget } from '@/shared/toggle';

const volume = (over: Partial<typeof DEFAULT_SETTINGS.volume> = {}) => ({ ...DEFAULT_SETTINGS.volume, ...over });

describe('toggleTarget', () => {
  it('toggles between normal and the last other value', () => {
    expect(toggleTarget(40, 100, 40, 'toggle', 0)).toBe(100);
    expect(toggleTarget(100, 100, 40, 'toggle', 0)).toBe(40);
    expect(toggleTarget(100, 100, null, 'toggle', 0)).toBeNull();
  });
  it('fixed mode jumps to the fixed value and back to normal', () => {
    expect(toggleTarget(70, 100, 40, 'fixed', 30)).toBe(30);
    expect(toggleTarget(30, 100, 40, 'fixed', 30)).toBe(100);
  });
  it('fixed-stay mode jumps to the fixed value and stays there', () => {
    expect(toggleTarget(70, 100, 40, 'fixedStay', 30)).toBe(30);
    expect(toggleTarget(30, 100, 40, 'fixedStay', 30)).toBe(30);
  });
});

describe('stepVolume', () => {
  it('steps and clamps to 0 and the maximum', () => {
    expect(stepVolume(50, 1, 5, 100)).toBe(55);
    expect(stepVolume(3, -1, 5, 100)).toBe(0);
    expect(stepVolume(98, 1, 5, 100)).toBe(100);
    expect(stepVolume(290, 1, 20, 300)).toBe(300);
  });
  it('fine steps: 1% below 10%, stopping at 10% on the way down', () => {
    expect(stepVolume(0, 1, 5, 100, true)).toBe(1);
    expect(stepVolume(9, 1, 5, 100, true)).toBe(10);
    expect(stepVolume(10, 1, 5, 100, true)).toBe(15);
    expect(stepVolume(13, -1, 5, 100, true)).toBe(10);
    expect(stepVolume(10, -1, 5, 100, true)).toBe(9);
    expect(stepVolume(0, -1, 5, 100, true)).toBe(0);
    expect(stepVolume(9, 1, 5, 100, false)).toBe(14);
  });
  it('stops at 100% when crossing into or out of the boost', () => {
    expect(stepVolume(98, 1, 5, 300)).toBe(100);
    expect(stepVolume(100, 1, 5, 300)).toBe(105);
    expect(stepVolume(103, -1, 5, 300)).toBe(100);
    expect(stepVolume(100, -1, 5, 300)).toBe(95);
  });
});

describe('FullVolumeHold', () => {
  it('stops steps up at 100% after reaching it from below, until a pause', () => {
    const hold = new FullVolumeHold();
    expect(hold.blocks(95, 100, 0, 400)).toBe(false);
    expect(hold.blocks(100, 105, 100, 400)).toBe(true);
    // Each stopped step starts the wait again.
    expect(hold.blocks(100, 105, 450, 400)).toBe(true);
    expect(hold.blocks(100, 105, 900, 400)).toBe(false);
    expect(hold.blocks(105, 110, 950, 400)).toBe(false);
  });
  it('lets steps down and steps that start at 100% through', () => {
    const hold = new FullVolumeHold();
    expect(hold.blocks(95, 100, 0, 400)).toBe(false);
    expect(hold.blocks(100, 95, 10, 400)).toBe(false);
    expect(hold.blocks(95, 100, 20, 400)).toBe(false);
    expect(hold.blocks(100, 95, 30, 400)).toBe(false);
    expect(hold.blocks(95, 90, 40, 400)).toBe(false);
    // Already at 100% (not reached by a step up): no wait.
    expect(hold.blocks(100, 105, 50, 400)).toBe(false);
    // Coming down from the boost to 100% doesn't arm it.
    expect(hold.blocks(105, 100, 60, 400)).toBe(false);
    expect(hold.blocks(100, 105, 70, 400)).toBe(false);
  });
  it('a held key stays at 100% until released, a new press goes on after the short wait', () => {
    const hold = new FullVolumeHold();
    expect(hold.blocks(95, 100, 0, 150, true)).toBe(false);
    expect(hold.blocks(100, 105, 500, 150, true)).toBe(true);
    expect(hold.blocks(100, 105, 530, 150, true)).toBe(true);
    expect(hold.blocks(100, 105, 600, 150)).toBe(true);
    expect(hold.blocks(100, 105, 800, 150)).toBe(false);
  });
});

describe('volume settings', () => {
  it('allows going above 100% only with the booster', () => {
    expect(maxVolume(volume())).toBe(100);
    expect(maxVolume(volume({ boost: true, boostMax: 250 }))).toBe(250);
  });
  it('resets to the custom default, else 100%', () => {
    expect(defaultVolume(volume({ defaultVolume: 30 }))).toBe(100);
    expect(defaultVolume(volume({ customDefault: true, defaultVolume: 30 }))).toBe(30);
  });
  it('leaves new videos to YouTube by default', () => {
    expect(volumeForNewVideo({ tab: 40, global: 60 }, volume())).toBeNull();
  });
  it('starts new videos at the default volume (100% without a custom one)', () => {
    const state = { tab: 40, global: 60 };
    expect(volumeForNewVideo(state, volume({ onNewVideo: 'default' }))).toBe(100);
    expect(volumeForNewVideo(state, volume({ onNewVideo: 'default', customDefault: true, defaultVolume: 30 }))).toBe(30);
  });
  it('keeps the volume per tab or globally, else leaves it to YouTube', () => {
    expect(volumeForNewVideo({ tab: 40, global: 60 }, volume({ onNewVideo: 'tab' }))).toBe(40);
    expect(volumeForNewVideo({ tab: 40, global: 60 }, volume({ onNewVideo: 'global' }))).toBe(60);
    expect(volumeForNewVideo({ tab: null, global: null }, volume({ onNewVideo: 'tab' }))).toBeNull();
    expect(volumeForNewVideo({ tab: null, global: null }, volume({ onNewVideo: 'global' }))).toBeNull();
  });
  it('click toggles 100% and the last volume, or jumps to the default volume', () => {
    expect(clickTarget(40, 40, volume())).toBe(100);
    expect(clickTarget(100, 40, volume())).toBe(40);
    expect(clickTarget(150, 150, volume())).toBe(100);
    expect(clickTarget(100, 40, volume({ clickMode: 'fixed', customDefault: true, defaultVolume: 20 }))).toBe(20);
    expect(clickTarget(20, 40, volume({ clickMode: 'fixed', customDefault: true, defaultVolume: 20 }))).toBe(100);
    expect(clickTarget(20, 40, volume({ clickMode: 'fixedStay', customDefault: true, defaultVolume: 20 }))).toBe(20);
    expect(clickTarget(40, 40, volume({ clickMode: 'fixedStay', defaultVolume: 20 }))).toBe(100);
  });
  it('splits a volume into YouTube volume and booster gain', () => {
    expect(splitVolume(40)).toEqual({ youtube: 40, gain: 1 });
    expect(splitVolume(100)).toEqual({ youtube: 100, gain: 1 });
    expect(splitVolume(250)).toEqual({ youtube: 100, gain: 2.5 });
  });
});

describe('YouTube player volume', () => {
  const playerWith = (video: Partial<HTMLVideoElement> = {}) => {
    const player = document.createElement('div');
    player.className = 'html5-video-player';
    const v = document.createElement('video');
    v.className = 'html5-main-video';
    Object.assign(v, video);
    player.append(v);
    return { player, video: v };
  };

  it('uses the player API when YouTube provides it', () => {
    const { player } = playerWith();
    let vol = 80;
    let muted = true;
    Object.assign(player, {
      getVolume: () => vol,
      setVolume: (v: number) => (vol = v),
      isMuted: () => muted,
      unMute: () => (muted = false),
    });
    expect(readVolume(player)).toEqual({ volume: 80, muted: true });
    writeVolume(player, 30, false);
    expect(readVolume(player)).toEqual({ volume: 30, muted: true });
    writeVolume(player, 40, true);
    expect(readVolume(player)).toEqual({ volume: 40, muted: false });
  });

  it('falls back to the video element', () => {
    const { player, video } = playerWith({ volume: 0.5, muted: true });
    expect(readVolume(player)).toEqual({ volume: 50, muted: true });
    writeVolume(player, 20, true);
    expect(video.volume).toBeCloseTo(0.2);
    expect(video.muted).toBe(false);
  });

  it('stores the volume in YouTube\'s own format', () => {
    const { local, session } = storedVolumeEntries({ volume: 42, muted: false }, 1000);
    const l = JSON.parse(local);
    expect(JSON.parse(l.data)).toEqual({ volume: 42, muted: false });
    expect(l.creation).toBe(1000);
    expect(l.expiration).toBe(1000 + 30 * 24 * 60 * 60 * 1000);
    const s = JSON.parse(session);
    expect(s).toEqual({ data: l.data, creation: 1000 });
  });
});
