import { browser } from 'wxt/browser';

/**
 * Players embedded from youtube-nocookie.com. Its host permission is optional and asked for
 * when the user switches embedded players on (options/embeds.ts).
 *
 * The embed content script is registered for it at runtime, not in the manifest: Firefox
 * grants every manifest content script's sites at install. Firefox runs it only while the
 * permission is granted.
 */
export const NOCOOKIE_PERMISSION = { origins: ['*://www.youtube-nocookie.com/*'] };
const SCRIPT_ID = 'embed-nocookie';

/** Background: registers the embed content script for youtube-nocookie.com, once. */
export async function registerNocookieEmbeds(): Promise<void> {
  const registered = await browser.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (registered.length) return;
  await browser.scripting.registerContentScripts([
    {
      id: SCRIPT_ID,
      matches: ['*://www.youtube-nocookie.com/embed/*'],
      allFrames: true,
      runAt: 'document_end',
      // The files WXT builds from embed.content.ts.
      js: ['content-scripts/embed.js'],
      css: ['content-scripts/embed.css'],
    },
  ]);
}
