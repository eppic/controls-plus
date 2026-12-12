import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { registerNocookieEmbeds } from '@/shared/nocookie';

beforeEach(() => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
});

describe('youtube-nocookie.com embeds', () => {
  it('registers the embed content script once, for its embed pages in every frame', async () => {
    const scripts: { id: string }[] = [];
    const register = vi.fn(async (s: { id: string }[]) => void scripts.push(...s));
    Object.assign(fakeBrowser.scripting, {
      getRegisteredContentScripts: vi.fn(async ({ ids }: { ids: string[] }) => scripts.filter((s) => ids.includes(s.id))),
      registerContentScripts: register,
    });
    await registerNocookieEmbeds();
    await registerNocookieEmbeds();
    expect(register).toHaveBeenCalledOnce();
    expect(register.mock.calls[0]![0]).toEqual([
      expect.objectContaining({
        matches: ['*://www.youtube-nocookie.com/embed/*'],
        allFrames: true,
        js: ['content-scripts/embed.js'],
        css: ['content-scripts/embed.css'],
      }),
    ]);
  });
});
