import { defineContentScript } from 'wxt/utils/define-content-script';
import { runWhile } from '@/shared/run-while';
import { startContentScript } from './content/start';
import './content/style.css';

/**
 * YouTube players embedded in other websites, while the user allows it (`player.embeds`).
 * Firefox injects it only into frames with a matching URL, so other websites' own pages get
 * nothing. youtube-nocookie.com also needs its host permission (see options/embeds.ts).
 */
export default defineContentScript({
  matches: ['*://www.youtube.com/embed/*', '*://www.youtube-nocookie.com/embed/*'],
  allFrames: true,
  runAt: 'document_end',

  main(ctx) {
    // An embed page of youtube.com opened on its own is YouTube itself (content/index.ts).
    if (window === window.top && location.hostname === 'www.youtube.com') return;
    const root = new AbortController();
    ctx.onInvalidated(() => root.abort());
    void runWhile((s) => s.player.embeds, (signal) => void startContentScript(signal), root.signal);
  },
});
