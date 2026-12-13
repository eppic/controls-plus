/** Remembers, for the next page, the video that should loop (survives the page load, not the tab). */
const LOOP_KEY = 'controlsplus.shortsLoop';

/** The id of the short at this path (`/shorts/<id>`), if it is one. */
export function shortIdOf(pathname: string): string | null {
  return /^\/shorts\/([\w-]+)/.exec(pathname)?.[1] ?? null;
}

/** The normal video page of a short, starting at `seconds` (whole seconds only). */
export function videoPathOf(id: string, seconds = 0): string {
  const start = Math.floor(seconds);
  return `/watch?v=${encodeURIComponent(id)}${start > 0 ? `&t=${start}s` : ''}`;
}

export interface OpenOptions {
  /** The short leaves the history, so Back skips it. */
  replace?: boolean;
  /** Where the video starts. */
  seconds?: number;
  /** The video loops (see `takeLoopMark`). */
  loop?: boolean;
}

/** Opens a short on the normal video page. */
export function openAsVideo(id: string, { replace = false, seconds = 0, loop = false }: OpenOptions = {}): void {
  try {
    if (loop) sessionStorage.setItem(LOOP_KEY, id);
  } catch {
    // Storage blocked: the video just doesn't loop.
  }
  const path = videoPathOf(id, seconds);
  if (replace) location.replace(path);
  else location.assign(path);
}

/** True once if the video with this id was opened from a short to loop. */
export function takeLoopMark(id: string): boolean {
  try {
    if (sessionStorage.getItem(LOOP_KEY) !== id) return false;
    sessionStorage.removeItem(LOOP_KEY);
    return true;
  } catch {
    return false;
  }
}
