/** YouTube's player root class, used on watch pages, Shorts, music.youtube.com and embeds. */
export const PLAYER_SELECTOR = '.html5-video-player';

const isVisible = (el: Element) => el.getClientRects().length > 0;

/** The player the given node belongs to, if any. */
export function playerFromNode(node: EventTarget | null): HTMLElement | null {
  return node instanceof Element ? node.closest<HTMLElement>(PLAYER_SELECTOR) : null;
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
