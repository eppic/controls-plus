import { PLAYER_SELECTOR } from './player';

export interface PlayerElementSpec {
  /** Unique id; the element gets `data-yontrols-attached="<id>"`. */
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
  const selector = `[data-yontrols-attached="${spec.id}"]`;
  let scheduled = false;

  const ensure = () => {
    scheduled = false;
    for (const player of document.querySelectorAll<HTMLElement>(PLAYER_SELECTOR)) {
      if (player.querySelector(selector)) continue;
      const el = spec.create(player);
      el.dataset.yontrolsAttached = spec.id;
      spec.place(player, el);
    }
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(ensure);
  };

  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  schedule();
  return () => {
    observer.disconnect();
    for (const el of document.querySelectorAll(selector)) el.remove();
  };
}
