import { PLAYER_SELECTOR } from './player';
import { onPlayersChanged } from './watch';

export interface PlayerElementSpec {
  /** Unique id; the element gets `data-controlsplus-attached="<id>"`. */
  id: string;
  create: (player: HTMLElement) => HTMLElement;
  /** Inserts the element into the player. Returns false if its place does not exist (yet). */
  place: (player: HTMLElement, el: HTMLElement) => boolean;
}

/**
 * Keeps one element per player in a place YouTube may rebuild (e.g. inside its controls),
 * re-adding it when it gets lost. Returns a function that removes it everywhere.
 */
export function attachToPlayers(spec: PlayerElementSpec): () => void {
  const selector = `[data-controlsplus-attached="${spec.id}"]`;
  const stop = onPlayersChanged(() => {
    for (const player of document.querySelectorAll<HTMLElement>(PLAYER_SELECTOR)) {
      if (player.querySelector(selector)) continue;
      const el = spec.create(player);
      el.dataset.controlsplusAttached = spec.id;
      spec.place(player, el);
    }
  });
  return () => {
    stop();
    for (const el of document.querySelectorAll(selector)) el.remove();
  };
}
