import { defineContentScript } from 'wxt/utils/define-content-script';
import { startTheme } from '@/features/theme/inject';

/** Custom theme and system accent color, applied before YouTube paints. */
export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  runAt: 'document_start',

  main(ctx) {
    const root = new AbortController();
    ctx.onInvalidated(() => root.abort());
    void startTheme(root.signal);
  },
});
