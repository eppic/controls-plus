export const CLICK_MODES = ['toggle', 'fixed', 'fixedStay'] as const;
export type ClickMode = (typeof CLICK_MODES)[number];

/**
 * Target of a "toggle" action (button click, modifier click, hotkey), or null to do nothing.
 * Toggle mode switches between `normal` and the last value that was not normal.
 * Fixed mode jumps to `fixed` (the feature's default), or back to `normal` when already there.
 * Fixed-stay mode always jumps to `fixed`: clicking again changes nothing.
 */
export function toggleTarget(
  current: number,
  normal: number,
  lastNonNormal: number | null,
  mode: ClickMode,
  fixed: number,
): number | null {
  if (mode === 'fixedStay') return fixed;
  if (mode === 'fixed') return current === fixed ? normal : fixed;
  if (current !== normal) return normal;
  return lastNonNormal;
}
