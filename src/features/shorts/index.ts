import { addMenuItem } from '@/shared/player/menu-items';
import { getActiveVideo, isMainVideo, playerFromNode } from '@/shared/player/player';
import type { Settings } from '@/shared/settings/schema';
import { materialIcon } from '@/shared/ui/icons';
import { openAsVideo, shortIdOf, takeLoopMark } from './logic';

export const MENU_ITEM_CLASS = 'controlsplus-shorts-menuitem';

/**
 * Shorts on the normal video page: always by hand from the right-click menu of a short, and
 * with `shorts.openAsVideos` for every short. A short opened directly (link from elsewhere,
 * new tab, reload) is sent there before YouTube shows it (shorts.content.ts); within YouTube,
 * a click on a short loads the video page instead, and any other way onto a short (the Shorts
 * tab, Back) leaves it right away.
 */
export function startShorts(signal: AbortSignal, settings: () => Settings): void {
  // Embedded players have no Shorts.
  if (window !== window.top) return;

  const leaveShort = () => {
    const id = shortIdOf(location.pathname);
    const s = settings().shorts;
    if (id && s.openAsVideos) openAsVideo(id, { replace: true, loop: s.loop });
  };
  leaveShort();
  document.addEventListener('yt-navigate-finish', leaveShort, { signal });

  // Before YouTube's own handler, which would open the Shorts player.
  window.addEventListener(
    'click',
    (e) => {
      const s = settings().shorts;
      if (!s.openAsVideos || e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin) return;
      const id = shortIdOf(link.pathname);
      if (!id) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openAsVideo(id, { loop: s.loop });
    },
    { capture: true, signal },
  );

  // YouTube's own Loop is the video's `loop`; it is cleared when the next video starts.
  const loopIfMarked = (video: HTMLVideoElement) => {
    if (playerFromNode(video)?.classList.contains('ad-showing')) return;
    const id = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
    if (id && takeLoopMark(id)) video.loop = true;
  };
  const video = getActiveVideo();
  if (video && video.readyState >= HTMLMediaElement.HAVE_METADATA) loopIfMarked(video);
  document.addEventListener(
    'loadedmetadata',
    (e) => {
      if (isMainVideo(e.target)) loopIfMarked(e.target);
    },
    { capture: true, signal },
  );

  addMenuItem(
    {
      className: MENU_ITEM_CLASS,
      icon: materialIcon('smart_display'),
      labelKey: 'shortsOpenAsVideo',
      order: 0,
      shown: () => shortIdOf(location.pathname) !== null,
      activate: () => {
        const id = shortIdOf(location.pathname);
        if (id) openAsVideo(id, { seconds: getActiveVideo()?.currentTime, loop: settings().shorts.loop });
      },
    },
    signal,
  );
}
