import { playerFromNode } from '../player/player';
import type { Settings, WheelModifier } from '../settings/schema';
import { markRightButtonUsed } from './context-menu';
import { WheelStepper, wheelModifiersMatch } from './wheel';

/** YouTube's menus scroll and click normally. */
const MENUS = '.ytp-settings-menu, .ytp-popup';
/** Parts of the player where a modifier click keeps its normal meaning. */
const CLICK_EXCLUDE = `.ytp-chrome-bottom, .ytp-chrome-top, ${MENUS}, button, a, input`;

export interface PlayerWheelOptions {
  /**
   * The feature's own control in the player, where the plain wheel (without modifiers) works
   * too, unless the user switched that off (`input.wheelOverControls`).
   */
  hotSelector: string;
  /** Modifiers that make the wheel work anywhere on the player. */
  modifiers: () => WheelModifier[];
  input: () => Settings['input'];
  /**
   * Called per step: +1 = up / increase, -1 = down / decrease. `onControl` is true over the
   * hot elements (the feature's own control), false for modifier + wheel elsewhere on the player.
   */
  onStep: (direction: number, player: HTMLElement, onControl: boolean) => void;
}

/**
 * Turns the wheel on the player into steps. Handled events are swallowed, so the page
 * neither scrolls nor zooms, and later handlers (e.g. another feature with the same
 * modifiers) don't see them: the feature registered first wins.
 */
export function onPlayerWheel(signal: AbortSignal, o: PlayerWheelOptions): void {
  const stepper = new WheelStepper(o.input);
  window.addEventListener(
    'wheel',
    (e) => {
      const target = e.target instanceof Element ? e.target : null;
      const player = playerFromNode(target);
      if (!player || !target) return;
      const onControl = o.input().wheelOverControls && !!target.closest(o.hotSelector);
      if (!onControl) {
        if (!wheelModifiersMatch(e, o.modifiers()) || target.closest(MENUS)) return;
      }
      if (e.buttons & 2) markRightButtonUsed();
      e.preventDefault();
      e.stopImmediatePropagation();
      const dir = stepper.push(e);
      if (dir !== 0) o.onStep(dir, player, onControl);
    },
    { capture: true, passive: false, signal },
  );
}

/**
 * Modifier + left click on the video calls `onClick`. YouTube reacts to the press already
 * (play/pause), so the whole click sequence is swallowed.
 */
export function onPlayerModifierClick(
  signal: AbortSignal,
  modifiers: () => WheelModifier[],
  onClick: (player: HTMLElement) => void,
): void {
  const handler = (e: MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target instanceof Element ? e.target : null;
    const player = playerFromNode(target);
    if (!player || !target || target.closest(CLICK_EXCLUDE)) return;
    if (!wheelModifiersMatch(e, modifiers())) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== 'click') return;
    if (e.buttons & 2) markRightButtonUsed();
    onClick(player);
  };
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick'] as const) {
    window.addEventListener(type, handler, { capture: true, signal });
  }
}
