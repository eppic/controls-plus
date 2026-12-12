/** How long steps wait at a held value (see `StepHold`): wheel (also in the popup) and hotkeys. */
export const STEP_HOLD_MS = { wheel: 400, key: 150 } as const;

/**
 * Stops stepping at a value (100 % volume, 1× speed) for a moment after a step reached it,
 * so fast scrolling or a held key lands exactly there. Only steps going on in the same
 * direction wait; turning back doesn't. Every step it stops starts the wait again: only a
 * pause (or, for keys, a new press after releasing) goes on.
 */
export class StepHold {
  /** Direction of the step that reached `at` (0: not reached by a step). */
  private arrived = 0;
  private last = -Infinity;

  /** `upOnly`: only reaching `at` from below holds. */
  constructor(
    private readonly at: number,
    private readonly upOnly = false,
  ) {}

  /** True if the step from `current` to `next` must not happen yet. `repeat`: a held key. */
  blocks(current: number, next: number, now: number, wait: number, repeat = false): boolean {
    const dir = Math.sign(next - current);
    if (this.arrived && current === this.at && dir === this.arrived && (repeat || now - this.last < wait)) {
      this.last = now;
      return true;
    }
    this.arrived = next === this.at && dir !== 0 && (!this.upOnly || dir > 0) ? dir : 0;
    this.last = now;
    return false;
  }
}
