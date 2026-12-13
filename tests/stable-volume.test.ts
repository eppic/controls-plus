import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startStableVolumeOff, turnOffStableVolume } from '@/features/stable-volume';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';

/** A player with YouTube's DRC methods; `pref` is what `getDrcUserPreference` returns. */
function player(pref: unknown) {
  document.body.innerHTML = '<div id="movie_player" class="html5-video-player"><video class="html5-main-video"></video></div>';
  const el = document.getElementById('movie_player')!;
  const api = {
    pref,
    getDrcUserPreference: vi.fn(() => api.pref),
    setDrcUserPreference: vi.fn((on: boolean) => (api.pref = on)),
  };
  Object.assign(el, api);
  return { el, api, video: el.querySelector('video')! };
}

let ac: AbortController;
beforeEach(() => (ac = new AbortController()));
afterEach(() => ac.abort());

describe('turn off Stable Volume', () => {
  it('is off by default', () => {
    expect(DEFAULT_SETTINGS.player.stableVolumeOff).toBe(false);
  });

  it('switches it off when on (also YouTube\'s untouched default 1), leaves it alone when off', () => {
    for (const on of [true, 1]) {
      const { el, api } = player(on);
      turnOffStableVolume(el);
      expect(api.setDrcUserPreference).toHaveBeenCalledWith(false);
    }
    const { el, api } = player(false);
    turnOffStableVolume(el);
    expect(api.setDrcUserPreference).not.toHaveBeenCalled();
  });

  it('does nothing without YouTube\'s API', () => {
    document.body.innerHTML = '<div id="p" class="html5-video-player"></div>';
    expect(() => turnOffStableVolume(document.getElementById('p')!)).not.toThrow();
  });

  it('right away and again when the next video starts', () => {
    const { api, video } = player(true);
    startStableVolumeOff(ac.signal);
    expect(api.pref).toBe(false);
    // Switched on in YouTube's menu: stays on for this video, off again with the next.
    api.pref = true;
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(api.pref).toBe(false);
    api.pref = true;
    ac.abort();
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(api.pref).toBe(true);
  });
});
