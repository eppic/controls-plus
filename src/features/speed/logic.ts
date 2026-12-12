import { formatNumber } from '@/shared/i18n';
import { NUMBER_RANGES, type Settings } from '@/shared/settings/schema';
import { toggleTarget } from '@/shared/toggle';

export const { min: MIN_SPEED, max: MAX_SPEED } = NUMBER_RANGES['speed.defaultSpeed'];
/** Speed at which the gauge needle is fully right and the shake starts. */
export const GAUGE_MAX_SPEED = 4;
const NEEDLE_MAX_ANGLE = 85;

/** What the popup's quick controls show. Commands: `step` (value +1 or -1), `toggle`. */
export interface SpeedQuickState {
  speed: number;
}

export const formatSpeed = (s: number) => `${formatNumber(s)}×`;

export const roundSpeed = (s: number) => Math.round(s * 100) / 100;
export const clampSpeed = (s: number) => roundSpeed(Math.min(MAX_SPEED, Math.max(MIN_SPEED, s)));

/** One step up or down. Crossing 1× stops there first. */
export function stepSpeed(current: number, direction: number, step: number): number {
  const next = clampSpeed(current + direction * step);
  return (current < 1 && next > 1) || (current > 1 && next < 1) ? 1 : next;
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
 * The fixed modes jump to the default speed (see `defaultSpeed`).
 */
export function clickTarget(current: number, lastNonNormal: number | null, s: Settings['speed']): number | null {
  return toggleTarget(current, 1, lastNonNormal, s.clickMode, defaultSpeed(s));
}

export interface NewVideoState {
  /** Speed in this tab (restored after a reload). */
  current: number;
  /** Last speed used in any tab, if known. */
  global: number | null;
  playlistId: string | null;
  previousPlaylistId: string | null;
}

/** The default speed: the custom default if set, otherwise 1×. */
export const defaultSpeed = (s: Settings['speed']) => (s.customDefault ? clampSpeed(s.defaultSpeed) : 1);

/** Speed to use when a different video starts. */
export function speedForNewVideo(state: NewVideoState, s: Settings['speed']): number {
  if (s.playlistNormalSpeed && state.playlistId) {
    // Starting a playlist resets to 1x; inside it, the user's speed carries over.
    return state.playlistId === state.previousPlaylistId ? state.current : 1;
  }
  if (s.onNewVideo === 'tab') return state.current;
  if (s.onNewVideo === 'global') return clampSpeed(state.global ?? defaultSpeed(s));
  return defaultSpeed(s);
}
