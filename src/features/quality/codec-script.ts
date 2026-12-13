import { browser } from 'wxt/browser';
import type { Settings } from '@/shared/settings/schema';

const SCRIPT_ID = 'quality-codec';
/** The files WXT builds from entrypoints/codec-*.ts, by codec preference. */
const FILES = { noAv1: 'codec-no-av1.js', h264: 'codec-h264.js' } as const;
const YOUTUBE = '*://www.youtube.com/*';
const YOUTUBE_EMBEDS = '*://www.youtube.com/embed/*';
const NOCOOKIE_EMBEDS = '*://www.youtube-nocookie.com/embed/*';

/** What the registered script must look like for these settings; null: none. */
export function codecScript(s: Settings): { file: string; embeds: boolean } | null {
  if (!s.quality.enabled || s.quality.codec === 'auto') return null;
  return { file: FILES[s.quality.codec], embeds: s.player.embeds };
}

let queue = Promise.resolve();
let current: string | null | undefined;

/**
 * Background: registers the codec filter (codec.ts) for YouTube's pages, in the page itself
 * and before YouTube's scripts, so it is in place when the player picks its formats. Pages
 * opened before a change keep their formats until they are reloaded.
 * Embedded players only while they are switched on; youtube-nocookie.com while its permission is granted.
 */
export function syncCodecScript(s: Settings): Promise<void> {
  const want = codecScript(s);
  const key = want && JSON.stringify(want);
  queue = queue
    .then(async () => {
      if (key === current) return;
      const registered = await browser.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
      if (registered.length) await browser.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
      if (want) {
        await browser.scripting.registerContentScripts([
          {
            id: SCRIPT_ID,
            ...(want.embeds ? { matches: [YOUTUBE, NOCOOKIE_EMBEDS] } : { matches: [YOUTUBE], excludeMatches: [YOUTUBE_EMBEDS] }),
            allFrames: true,
            runAt: 'document_start',
            world: 'MAIN',
            js: [want.file],
          },
        ]);
      }
      current = key;
    })
    .catch((e: unknown) => console.error('Controls Plus: codec preference', e));
  return queue;
}
