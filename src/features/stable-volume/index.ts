import { playerApi } from '@/shared/player/api';
import { isMainVideo, PLAYER_SELECTOR, playerFromNode } from '@/shared/player/player';

/** YouTube's player API for "Stable Volume" (internally DRC, dynamic range compression). */
interface DrcApi {
  /** True or 1 while on (1 is YouTube's default before anyone chose). */
  getDrcUserPreference?(): unknown;
  /** YouTube stores the choice itself (localStorage `yt-player-drc-pref`, a year) and updates its menu. */
  setDrcUserPreference?(on: boolean): void;
}

/** Switches YouTube's "Stable Volume" off in this player if it is on. */
export function turnOffStableVolume(player: HTMLElement): void {
  const api = playerApi<DrcApi>(player);
  if (typeof api.getDrcUserPreference !== 'function' || typeof api.setDrcUserPreference !== 'function') return;
  if (api.getDrcUserPreference()) api.setDrcUserPreference(false);
}

/**
 * YouTube's "Stable Volume" off whenever a video starts with it on. YouTube remembers the choice
 * in the browser itself, but not in private windows, after site data was cleared or in another
 * browser. Switched on in YouTube's menu, it stays on until the next video.
 * Only YouTube itself, not embedded players.
 */
export function startStableVolumeOff(signal: AbortSignal): void {
  if (window !== window.top) return;
  for (const player of document.querySelectorAll<HTMLElement>(PLAYER_SELECTOR)) turnOffStableVolume(player);
  document.addEventListener(
    'loadedmetadata',
    (e) => {
      const player = isMainVideo(e.target) ? playerFromNode(e.target) : null;
      if (player) turnOffStableVolume(player);
    },
    { capture: true, signal },
  );
}
