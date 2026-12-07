import { playerFromNode, videoOf } from './player';

/**
 * Custom delay for hiding YouTube's player controls after the mouse stops moving.
 *
 * YouTube hides them about 3 s after the last mouse movement while a video plays. It hides
 * them at once on `mouseleave` and keeps them up on any `mousemove` with new coordinates,
 * so both a shorter and a longer delay can be done from outside:
 * - while idle, a synthetic `mousemove` every KEEP_ALIVE_MS keeps them visible,
 * - when the delay is over, a synthetic `mouseleave` hides them.
 * A real mouse movement shows them again as usual.
 */

/** Interval of synthetic moves, well below YouTube's own delay. */
export const KEEP_ALIVE_MS = 1000;
/** Parts of the player YouTube never hides while they are hovered. */
const CONTROLS_SELECTOR = '.ytp-chrome-bottom, .ytp-chrome-top';

export interface AutohideConfig {
  enabled: boolean;
  /** Milliseconds without mouse movement before the controls hide. */
  delay: number;
}

const isPlaying = (player: Element) => {
  const video = videoOf(player);
  return !!video && !video.paused && !video.ended;
};

/** Settings menu and other popups keep the controls up. */
const popupOpen = (player: Element) =>
  [...player.querySelectorAll<HTMLElement>('.ytp-popup')].some((m) => !m.hidden && m.style.display !== 'none');

export function installControlsAutohide(signal: AbortSignal, config: () => AutohideConfig): void {
  const capture = { capture: true, passive: true, signal };
  /** Player under the mouse pointer. */
  let player: HTMLElement | null = null;
  let x = 0;
  let y = 0;
  let lastMove = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let jitter = false;

  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  const tick = () => {
    timer = undefined;
    const { enabled, delay } = config();
    const p = player;
    if (!enabled || !p?.isConnected || !isPlaying(p) || popupOpen(p)) return;
    const idle = Date.now() - lastMove;
    if (idle >= delay) {
      p.dispatchEvent(new MouseEvent('mouseleave'));
      return;
    }
    // YouTube ignores moves to the same position.
    jitter = !jitter;
    p.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x + (jitter ? 1 : 0), clientY: y }));
    timer = setTimeout(tick, Math.min(KEEP_ALIVE_MS, delay - idle));
  };

  /** Restarts the countdown, e.g. after a mouse movement. */
  const restart = () => {
    lastMove = Date.now();
    if (timer !== undefined || !config().enabled) return;
    timer = setTimeout(tick, Math.min(KEEP_ALIVE_MS, config().delay));
  };

  window.addEventListener(
    'pointermove',
    (e) => {
      // Touch shows and hides the controls by tapping; leave that to YouTube.
      if (e.pointerType === 'touch') return;
      player = playerFromNode(e.target);
      x = e.clientX;
      y = e.clientY;
      if (!player || (e.target as Element).closest(CONTROLS_SELECTOR)) cancel();
      else restart();
    },
    capture,
  );

  window.addEventListener(
    'pointerout',
    (e) => {
      if (player && !(e.relatedTarget instanceof Node && player.contains(e.relatedTarget))) {
        player = null;
        cancel();
      }
    },
    capture,
  );

  // Starting playback with the keyboard shows the controls without a mouse movement.
  document.addEventListener(
    'play',
    (e) => {
      if (player && e.target instanceof HTMLVideoElement && videoOf(player) === e.target) restart();
    },
    capture,
  );

  signal.addEventListener('abort', cancel);
}
