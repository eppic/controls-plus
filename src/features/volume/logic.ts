import { NUMBER_RANGES, type Settings } from '@/shared/settings/schema';
import { toggleTarget } from '@/shared/toggle';

/**
 * What the popup's quick controls show. Commands: `step` (value +1 or -1), `toggle`,
 * `mono` (value true or false).
 */
export interface VolumeQuickState {
  volume: number;
  muted: boolean;
  /** Highest volume allowed now (see `maxVolume`). */
  max: number;
  mono: boolean;
  /** False until the video played once: mono can't be switched before. */
  monoAvailable: boolean;
}

/** YouTube's own maximum; above it the booster amplifies. */
export const FULL_VOLUME = 100;
/** Below this volume, fine steps change by 1. */
export const FINE_BELOW = 10;
/** Highest volume ever stored (the boost maximum's upper limit). */
export const MAX_STORED_VOLUME = NUMBER_RANGES['volume.boostMax'].max;

/** Highest volume the settings allow: 100 %, or the boost maximum while the booster is on. */
export const maxVolume = (s: Settings['volume']) => (s.boost ? s.boostMax : FULL_VOLUME);

export const clampVolume = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));

/**
 * One step up or down.
 * - With `fine`, steps below 10 % are 1, and stepping down stops at 10 % first.
 * - Crossing 100 % stops there first, so going into the boost (or back out of it)
 *   always takes a separate step.
 */
export function stepVolume(current: number, direction: number, step: number, max: number, fine = false): number {
  if (fine && direction > 0 && current < FINE_BELOW) return clampVolume(current + 1, max);
  if (fine && direction < 0 && current <= FINE_BELOW) return clampVolume(current - 1, max);
  const next = clampVolume(current + direction * step, max);
  if (fine && direction < 0 && next < FINE_BELOW) return FINE_BELOW;
  const crosses = (current < FULL_VOLUME && next > FULL_VOLUME) || (current > FULL_VOLUME && next < FULL_VOLUME);
  return crosses ? FULL_VOLUME : next;
}

/** How long steps up wait at 100 % before going into the boost (see `FullVolumeHold`). */
export const FULL_HOLD_MS = { wheel: 400, key: 150 } as const;

/**
 * Stops steps up at 100 % for a moment after reaching it from below, so fast scrolling or a
 * held key lands exactly there. Every step it stops starts the wait again: only a pause
 * (or, for keys, a new press after releasing) goes on into the boost.
 */
export class FullVolumeHold {
  private armed = false;
  private last = -Infinity;

  /** True if the step from `current` to `next` must not happen yet. `repeat`: a held key. */
  blocks(current: number, next: number, now: number, wait: number, repeat = false): boolean {
    if (this.armed && current === FULL_VOLUME && next > FULL_VOLUME && (repeat || now - this.last < wait)) {
      this.last = now;
      return true;
    }
    this.armed = current < FULL_VOLUME && next === FULL_VOLUME;
    this.last = now;
    return false;
  }
}

/**
 * Volume for a click (modifier click, toggle hotkey), or null to do nothing.
 * The fixed modes jump to the default volume (see `defaultVolume`).
 */
export function clickTarget(current: number, lastNonFull: number | null, s: Settings['volume']): number | null {
  return toggleTarget(current, FULL_VOLUME, lastNonFull, s.clickMode, defaultVolume(s));
}

/** The default volume: the custom default if set, otherwise 100 %. */
export const defaultVolume = (s: Settings['volume']) => (s.customDefault ? s.defaultVolume : FULL_VOLUME);

export interface NewVideoState {
  /** Last volume of this tab (survives reloads), if known. */
  tab: number | null;
  /** Last volume of any tab, if known. */
  global: number | null;
}

/** Volume a new video starts at, or null to keep YouTube's. */
export function volumeForNewVideo(state: NewVideoState, s: Settings['volume']): number | null {
  switch (s.onNewVideo) {
    case 'default':
      return defaultVolume(s);
    case 'tab':
      return state.tab;
    case 'global':
      return state.global;
    default:
      return null;
  }
}

/** YouTube's player volume (0–100) and the booster gain for a combined volume. */
export function splitVolume(volume: number): { youtube: number; gain: number } {
  return { youtube: Math.min(volume, FULL_VOLUME), gain: Math.max(volume, FULL_VOLUME) / FULL_VOLUME };
}
