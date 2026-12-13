import { defineContentScript } from 'wxt/utils/define-content-script';
import { openAsVideo, shortIdOf } from '@/features/shorts/logic';
import { loadSettings } from '@/shared/settings/store';

/** A short opened directly goes to the normal video page before YouTube shows it (see features/shorts). */
export default defineContentScript({
  matches: ['*://www.youtube.com/shorts/*'],
  runAt: 'document_start',

  async main() {
    const id = shortIdOf(location.pathname);
    if (!id) return;
    const s = await loadSettings();
    if (s.shorts.openAsVideos) openAsVideo(id, { replace: true, loop: s.shorts.loop });
  },
});
