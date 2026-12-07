import { PLAYER_SELECTOR } from './player';

export interface PlayerButtonSpec {
  id: string;
  /** Lower comes first (further left). */
  order: number;
  create: (player: HTMLElement) => HTMLElement;
}

const CONTAINER_CLASS = 'yontrols-controls';
const specs = new Map<string, PlayerButtonSpec>();
let observer: MutationObserver | null = null;
let scheduled = false;

function controlsHost(player: Element): Element | null {
  const right = player.querySelector('.ytp-right-controls');
  if (!right) return null;
  // Newer layouts split the right controls into groups; join the left one.
  return right.querySelector(':scope > .ytp-right-controls-left') ?? right;
}

function ensureButtons(): void {
  scheduled = false;
  for (const player of document.querySelectorAll<HTMLElement>(PLAYER_SELECTOR)) {
    const host = controlsHost(player);
    if (!host) continue;
    let container = host.querySelector<HTMLElement>(`:scope > .${CONTAINER_CLASS}`);
    if (specs.size === 0) {
      container?.remove();
      continue;
    }
    if (!container) {
      container = document.createElement('div');
      container.className = CONTAINER_CLASS;
    }
    if (host.firstElementChild !== container) host.prepend(container);

    const wanted = [...specs.values()].sort((a, b) => a.order - b.order);
    for (const el of [...container.children] as HTMLElement[]) {
      if (!specs.has(el.dataset.yontrolsButton ?? '')) el.remove();
    }
    wanted.forEach((spec, i) => {
      let el = container.querySelector<HTMLElement>(`:scope > [data-yontrols-button="${spec.id}"]`);
      if (!el) {
        el = spec.create(player);
        el.dataset.yontrolsButton = spec.id;
      }
      if (container.children[i] !== el) container.insertBefore(el, container.children[i] ?? null);
    });
  }
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(ensureButtons);
}

/**
 * Keeps a button in the right-side controls of every player, re-adding it when
 * YouTube rebuilds the player. Returns a function that removes it again.
 */
export function addPlayerButton(spec: PlayerButtonSpec): () => void {
  specs.set(spec.id, spec);
  if (!observer) {
    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
  schedule();
  return () => {
    specs.delete(spec.id);
    for (const el of document.querySelectorAll(`[data-yontrols-button="${spec.id}"]`)) el.remove();
    if (specs.size === 0) {
      observer?.disconnect();
      observer = null;
    }
    schedule();
  };
}

/** Builds a button with YouTube's own player button class. */
export function createPlayerButton(label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'ytp-button yontrols-button';
  button.type = 'button';
  button.setAttribute('aria-label', label);
  return button;
}
