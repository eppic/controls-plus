/** SponsorBlock's own buttons in YouTube's player controls (by its element ids). */
export const SB = {
  /** "Start segment" / "End segment now". */
  start: '#startSegmentButton',
  /** Opens SponsorBlock's popup in the page. */
  info: '#infoButton',
  /** Shown while a segment is being recorded or waits to be submitted. */
  editing: '#cancelSegmentButton, #submitButton, #deleteButton',
} as const;

/**
 * - `absent`: SponsorBlock has no buttons in these controls (not installed, or switched off there).
 * - `idle`: only its start button: our compact button stands in for it.
 * - `editing`: recording or submitting a segment: SponsorBlock's own buttons show.
 */
export type SponsorBlockState = 'absent' | 'idle' | 'editing';

/** SponsorBlock shows and hides its buttons with an inline `display`. */
const shown = (el: HTMLElement | null) => !!el && el.style.display !== 'none';

export function sponsorBlockState(controls: ParentNode): SponsorBlockState {
  if (!shown(controls.querySelector<HTMLElement>(SB.start))) return 'absent';
  return [...controls.querySelectorAll<HTMLElement>(SB.editing)].some(shown) ? 'editing' : 'idle';
}
