/** YouTube's player root class, used on watch pages, Shorts and embeds. */
export const PLAYER_SELECTOR = '.html5-video-player';
/**
 * YouTube's newer embedded player puts its controls in an overlay next to the player element,
 * not inside it. An embed holds a single player, so the overlay belongs to that one.
 */
const EMBED_CONTROLS = '.ytPlayerControlsContainerHost';

const isVisible = (el: Element) => el.getClientRects().length > 0;

/** The player the given node belongs to, if any. */
export function playerFromNode(node: EventTarget | null): HTMLElement | null {
  return node instanceof Element ? node.closest<HTMLElement>(PLAYER_SELECTOR) : null;
}

/** The player that mouse input on this node acts on: the one the node is in, or the embed's player for its controls overlay. */
export function playerForInput(node: EventTarget | null): HTMLElement | null {
  const player = playerFromNode(node);
  if (player || !(node instanceof Element) || !node.closest(EMBED_CONTROLS)) return player;
  return document.querySelector<HTMLElement>(PLAYER_SELECTOR);
}

/**
 * True if YouTube takes the arrow keys, Home and End for this key press: it is in a player,
 * a player is in fullscreen, or the page is an embed (there is nothing else on it). Never on
 * Shorts: there ↑ and ↓ go to the previous and next short.
 */
export function isPlayerKeyPress(e: Event): boolean {
  if (location.pathname.startsWith('/shorts/')) return false;
  if (location.pathname.startsWith('/embed/') || playerForInput(e.target)) return true;
  const fullscreen = document.fullscreenElement;
  return !!fullscreen && (fullscreen.matches(PLAYER_SELECTOR) || !!fullscreen.querySelector(PLAYER_SELECTOR));
}

/** Where the player's controls are: in the player, or in the overlay of the newer embedded player. */
export function controlsOf(player: HTMLElement): HTMLElement {
  return player.ownerDocument.querySelector<HTMLElement>(EMBED_CONTROLS) ?? player;
}

export function videoOf(player: Element): HTMLVideoElement | null {
  return player.querySelector<HTMLVideoElement>('video.html5-main-video') ?? player.querySelector('video');
}

/** The visible player with the largest area that holds a video. */
export function getActivePlayer(): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestArea = 0;
  for (const p of document.querySelectorAll<HTMLElement>(PLAYER_SELECTOR)) {
    if (!isVisible(p) || !videoOf(p)) continue;
    const r = p.getBoundingClientRect();
    const area = r.width * r.height;
    if (area > bestArea) {
      best = p;
      bestArea = area;
    }
  }
  return best;
}

export function getActiveVideo(): HTMLVideoElement | null {
  const player = getActivePlayer();
  return player ? videoOf(player) : null;
}

/** True if this video is a player's main video (not a preview or ad overlay element). */
export function isMainVideo(target: EventTarget | null): target is HTMLVideoElement {
  if (!(target instanceof HTMLVideoElement)) return false;
  const player = playerFromNode(target);
  return player !== null && videoOf(player) === target;
}

/** Stable id of the video currently shown in the page, from the URL. */
export function currentVideoKey(loc: Pick<Location, 'pathname' | 'search' | 'href'> = location): string {
  const v = new URLSearchParams(loc.search).get('v');
  if (v) return v;
  const m = /^\/(?:shorts|embed|live)\/([^/?#]+)/.exec(loc.pathname);
  return m?.[1] ?? loc.href;
}

export function currentPlaylistId(loc: Pick<Location, 'search'> = location): string | null {
  return new URLSearchParams(loc.search).get('list');
}
