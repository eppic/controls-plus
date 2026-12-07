import type { Settings, WheelModifier } from '../settings/schema';

const DOM_DELTA_PIXEL = 0;
/** Pause after which a partial trackpad gesture is discarded. */
const IDLE_RESET_MS = 300;

export interface WheelSample {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  timeStamp: number;
}

/**
 * Converts wheel events into discrete steps (+1 = up / increase, -1 = down / decrease).
 *
 * Line/page based events (classic mouse wheels) give one step per event.
 * Pixel based events (trackpads, smooth scrolling) are accumulated until the
 * threshold is reached, at most one step per event.
 */
export class WheelStepper {
  private accumulated = 0;
  private lastTime = -Infinity;

  constructor(private getConfig: () => Settings['input']) {}

  push(e: WheelSample): number {
    // Firefox reports line-based deltas only if deltaMode is read before any delta value.
    const deltaMode = e.deltaMode;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.deltaY === 0) return 0;
    const config = this.getConfig();

    if (deltaMode !== DOM_DELTA_PIXEL) {
      this.reset();
      const dir = e.deltaY < 0 ? 1 : -1;
      return config.invertMouseWheel ? -dir : dir;
    }

    if (e.timeStamp - this.lastTime > IDLE_RESET_MS || Math.sign(e.deltaY) !== Math.sign(this.accumulated)) {
      this.accumulated = 0;
    }
    this.lastTime = e.timeStamp;
    this.accumulated += e.deltaY;

    const threshold = Math.max(1, config.trackpadThreshold);
    if (Math.abs(this.accumulated) < threshold) return 0;
    const dir = this.accumulated < 0 ? 1 : -1;
    this.accumulated -= Math.sign(this.accumulated) * threshold;
    if (Math.abs(this.accumulated) >= threshold) this.accumulated = Math.sign(this.accumulated) * (threshold - 1);
    return config.invertTrackpad ? -dir : dir;
  }

  reset(): void {
    this.accumulated = 0;
    this.lastTime = -Infinity;
  }
}

/**
 * True if exactly the configured modifiers are held. An empty configuration never matches,
 * so plain scrolling is never captured by accident.
 */
export function wheelModifiersMatch(
  e: Pick<WheelEvent, 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'buttons'>,
  required: WheelModifier[],
): boolean {
  if (required.length === 0) return false;
  const held: Record<WheelModifier, boolean> = {
    ctrl: e.ctrlKey,
    shift: e.shiftKey,
    alt: e.altKey,
    meta: e.metaKey,
    rightButton: (e.buttons & 2) !== 0,
  };
  return (Object.keys(held) as WheelModifier[]).every((m) => held[m] === required.includes(m));
}
