import type { PlayerButtonPosition } from '../settings/schema';
import { PLAYER_SELECTOR, controlsOf } from './player';
import { checkPlayersSoon, onPlayersChanged } from './watch';

export interface PlayerButtonSpec {
  id: string;
  /** Lower comes first (further left). */
  order: number;
  create: (player: HTMLElement) => HTMLElement;
}

const CONTAINER_CLASS = 'controlsplus-controls';
/** YouTube's own right-side controls in the legacy layout, which has no groups. */
const NATIVE_CONTROL =
  '.ytp-autonav-toggle-button, .ytp-subtitles-button, .ytp-settings-button, .ytp-miniplayer-button, ' +
  '.ytp-pip-button, .ytp-size-button, .ytp-remote-button, .ytp-fullscreen-button';
/** Right side of the control bar in YouTube's newer embedded player, and its fullscreen button. */
const EMBED_RIGHT = '.player-controls-bottom-right';
const EMBED_FULLSCREEN = '.ytwPlayerBottomControlsFullscreenButtonWrapper';
/** Where buttons go in any layout: the classic right controls or the embed bar's right side. */
const RIGHT_CONTROLS = `.ytp-right-controls, ${EMBED_RIGHT}`;
/** Moves of one container within MOVE_WINDOW_MS before we stop fighting another extension over the spot. */
const MAX_MOVES = 10;
const MOVE_WINDOW_MS = 2000;

const specs = new Map<string, PlayerButtonSpec>();
const moves = new WeakMap<Element, number[]>();
let position: PlayerButtonPosition = 'first';
let stopWatching: (() => void) | null = null;

/**
 * Where our buttons belong in a player's right controls: the parent and the element they go before.
 * Other extensions (SponsorBlock, Enhancer for YouTube) put theirs at the start of `.ytp-right-controls`.
 * - `first`: before everything, so left of other extensions' buttons.
 * - `youtube`: right before YouTube's own buttons, so right of other extensions' buttons.
 * The newer embedded player has only a fullscreen button there: ours go left of it, either way.
 */
export function buttonSlot(
  right: Element,
  pos: PlayerButtonPosition,
  container?: Element | null,
): { parent: Element; before: Element | null } {
  const children = [...right.children].filter((c) => c !== container);
  if (right.matches(EMBED_RIGHT)) return { parent: right, before: right.querySelector(`:scope > ${EMBED_FULLSCREEN}`) };
  if (pos === 'first') return { parent: right, before: children[0] ?? null };
  // Newer layouts split the right controls into groups; join the left one.
  const group = right.querySelector(':scope > .ytp-right-controls-left');
  if (group) return { parent: group, before: [...group.children].find((c) => c !== container) ?? null };
  const native = children.find((c) => c.matches(NATIVE_CONTROL) || c.querySelector(NATIVE_CONTROL));
  return { parent: right, before: native ?? children[0] ?? null };
}

/** Moves `container` into its slot unless it is there. Returns whether it moved. */
export function placeContainer(container: Element, right: Element, pos: PlayerButtonPosition): boolean {
  const { parent, before } = buttonSlot(right, pos, container);
  if (container.parentElement === parent && container.nextElementSibling === before) return false;
  const now = performance.now();
  const recent = (moves.get(container) ?? []).filter((t) => now - t < MOVE_WINDOW_MS);
  // Another extension keeps taking the spot: leave the buttons where they are for now.
  if (container.isConnected && recent.length >= MAX_MOVES) return false;
  moves.set(container, [...recent, now]);
  parent.insertBefore(container, before);
  return true;
}

function ensureButtons(): void {
  for (const player of document.querySelectorAll<HTMLElement>(PLAYER_SELECTOR)) {
    const right = controlsOf(player).querySelector(RIGHT_CONTROLS);
    if (!right) continue;
    let container = right.querySelector<HTMLElement>(`.${CONTAINER_CLASS}`);
    if (!container) {
      container = document.createElement('div');
      container.className = CONTAINER_CLASS;
      // The newer embedded player pauses on clicks that reach its controls overlay.
      if (right.matches(EMBED_RIGHT)) container.addEventListener('click', (e) => e.stopPropagation());
    }
    placeContainer(container, right, position);

    const wanted = [...specs.values()].sort((a, b) => a.order - b.order);
    for (const el of [...container.children] as HTMLElement[]) {
      if (!specs.has(el.dataset.controlsplusButton ?? '')) el.remove();
    }
    wanted.forEach((spec, i) => {
      let el = container.querySelector<HTMLElement>(`:scope > [data-controlsplus-button="${spec.id}"]`);
      if (!el) {
        el = spec.create(player);
        el.dataset.controlsplusButton = spec.id;
      }
      if (container.children[i] !== el) container.insertBefore(el, container.children[i] ?? null);
    });
  }
}

/** Sets where the buttons go relative to other extensions' buttons (`player.buttonPosition`). */
export function setPlayerButtonPosition(pos: PlayerButtonPosition): void {
  if (pos === position) return;
  position = pos;
  checkPlayersSoon();
}

/**
 * Keeps a button in the right-side controls of every player, re-adding it when
 * YouTube rebuilds the player. Returns a function that removes it again.
 */
export function addPlayerButton(spec: PlayerButtonSpec): () => void {
  specs.set(spec.id, spec);
  stopWatching ??= onPlayersChanged(ensureButtons);
  checkPlayersSoon();
  return () => {
    specs.delete(spec.id);
    for (const el of document.querySelectorAll(`[data-controlsplus-button="${spec.id}"]`)) el.remove();
    if (specs.size > 0) return;
    stopWatching?.();
    stopWatching = null;
    for (const el of document.querySelectorAll(`.${CONTAINER_CLASS}`)) el.remove();
  };
}

/** Builds a button with YouTube's own player button class. */
export function createPlayerButton(label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'ytp-button controlsplus-button';
  button.type = 'button';
  button.setAttribute('aria-label', label);
  return button;
}
