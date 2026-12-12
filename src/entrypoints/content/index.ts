import { defineContentScript } from 'wxt/utils/define-content-script';
import { startContentScript } from './start';
import './style.css';

/** YouTube itself (top frame only; embedded players: see embed.content.ts). */
export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  runAt: 'document_end',

  main(ctx) {
    const root = new AbortController();
    ctx.onInvalidated(() => root.abort());
    void startContentScript(root.signal);
  },
});
