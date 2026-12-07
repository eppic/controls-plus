import type { Settings } from '@/shared/settings/schema';

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 16;
/** Speed at which the gauge needle is fully right and the shake starts. */
export const GAUGE_MAX_SPEED = 4;
const NEEDLE_MAX_ANGLE = 85;

export const roundSpeed = (s: number) => Math.round(s * 100) / 100;
export const clampSpeed = (s: number) => roundSpeed(Math.min(MAX_SPEED, Math.max(MIN_SPEED, s)));

export function stepSpeed(current: number, direction: number, step: number): number {
  return clampSpeed(current + direction * step);
}

/** Needle angle in degrees: MIN_SPEED far left, 1x straight up, GAUGE_MAX_SPEED (and above) far right. */
export function needleAngle(speed: number): number {
  const s = Math.min(GAUGE_MAX_SPEED, Math.max(MIN_SPEED, speed));
  const t = s <= 1 ? (s - 1) / (1 - MIN_SPEED) : Math.log(s) / Math.log(GAUGE_MAX_SPEED);
  return roundSpeed(t * NEEDLE_MAX_ANGLE);
}

/**
 * Target speed for a click on the speed button, or null to do nothing.
 * Toggle mode switches between 1x and the last speed that was not 1x.
 * Fixed mode jumps to the fixed speed, or back to 1x when already there.
 */
export function clickTarget(current: number, lastNonNormal: number | null, s: Settings['speed']): number | null {
  if (s.clickMode === 'fixed') {
    const fixed = clampSpeed(s.clickSpeed);
    return current === fixed ? 1 : fixed;
  }
  if (current !== 1) return 1;
  return lastNonNormal;
}

export interface NewVideoState {
  /** Speed in this tab (restored after a reload). */
  current: number;
  /** Last speed used in any tab, if known. */
  global: number | null;
  playlistId: string | null;
  previousPlaylistId: string | null;
}

/** Speed to use when a different video starts. */
export function speedForNewVideo(state: NewVideoState, s: Settings['speed']): number {
  if (s.playlistNormalSpeed && state.playlistId) {
    // Starting a playlist resets to 1x; inside it, the user's speed carries over.
    return state.playlistId === state.previousPlaylistId ? state.current : 1;
  }
  if (s.onNewVideo === 'tab') return state.current;
  if (s.onNewVideo === 'global') return clampSpeed(state.global ?? s.defaultSpeed);
  return clampSpeed(s.defaultSpeed);
}
