import { videoOf } from '@/shared/player/player';

/** The parts of YouTube's player API (methods on the player element) used here. */
interface PlayerApi {
  getVolume?(): number;
  setVolume?(volume: number): void;
  isMuted?(): boolean;
  unMute?(): void;
}

export interface PlayerVolume {
  /** 0–100 */
  volume: number;
  muted: boolean;
}

/** YouTube's key for the volume it starts new players at. */
const STORAGE_KEY = 'yt-player-volume';
/** YouTube's retention for the localStorage copy (30 days). */
const STORAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The page's player API. Content scripts see the page's objects through Xray wrappers
 * (Firefox); `wrappedJSObject` reaches the methods YouTube defines on the element.
 */
function api(player: HTMLElement): PlayerApi {
  return ((player as { wrappedJSObject?: PlayerApi }).wrappedJSObject ?? player) as PlayerApi;
}

export function readVolume(player: HTMLElement): PlayerVolume | null {
  const p = api(player);
  if (typeof p.getVolume === 'function') return { volume: Number(p.getVolume()), muted: !!p.isMuted?.() };
  const video = videoOf(player);
  return video ? { volume: Math.round(video.volume * 100), muted: video.muted } : null;
}

/**
 * Sets the volume (0–100) through YouTube's player API, so its slider and icon follow.
 * With `unmute`, any volume above 0 also unmutes. Falls back to the video element where
 * the API is missing.
 */
export function writeVolume(player: HTMLElement, volume: number, unmute: boolean): void {
  const p = api(player);
  if (typeof p.setVolume === 'function') {
    p.setVolume(volume);
    if (unmute && volume > 0 && p.isMuted?.()) p.unMute?.();
    return;
  }
  const video = videoOf(player);
  if (!video) return;
  video.volume = volume / 100;
  if (unmute && volume > 0) video.muted = false;
}

/** YouTube's stored volume entries, in its own format: { local, session } JSON strings. */
export function storedVolumeEntries(v: PlayerVolume, now: number): { local: string; session: string } {
  const data = JSON.stringify({ volume: v.volume, muted: v.muted });
  return {
    local: JSON.stringify({ data, expiration: now + STORAGE_TTL_MS, creation: now }),
    session: JSON.stringify({ data, creation: now }),
  };
}

/**
 * The player API doesn't store the volume; YouTube only does that for its own controls.
 * Writes it where YouTube reads it when the next player is created (e.g. after a reload).
 */
export function persistVolume(v: PlayerVolume): void {
  const entries = storedVolumeEntries(v, Date.now());
  try {
    localStorage.setItem(STORAGE_KEY, entries.local);
    sessionStorage.setItem(STORAGE_KEY, entries.session);
  } catch {
    // Storage blocked; the volume still applies to this player.
  }
}
