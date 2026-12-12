import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { runWhile } from '@/shared/run-while';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';
import { saveSettings } from '@/shared/settings/store';

beforeEach(() => fakeBrowser.reset());

const setEmbeds = async (on: boolean) => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.player.embeds = on;
  await saveSettings(s);
  // watchSettings loads the settings again before it calls back.
  await new Promise((r) => setTimeout(r, 10));
};

describe('runWhile', () => {
  it('starts while the setting is on and stops when it goes off, again and again', async () => {
    const signals: AbortSignal[] = [];
    const root = new AbortController();
    await setEmbeds(true);
    await runWhile((s) => s.player.embeds, (signal) => signals.push(signal), root.signal);
    expect(signals).toHaveLength(1);
    await setEmbeds(true);
    expect(signals).toHaveLength(1);
    await setEmbeds(false);
    expect(signals[0]!.aborted).toBe(true);
    await setEmbeds(true);
    expect(signals).toHaveLength(2);
    expect(signals[1]!.aborted).toBe(false);
    root.abort();
    expect(signals[1]!.aborted).toBe(true);
    await setEmbeds(false);
    await setEmbeds(true);
    expect(signals).toHaveLength(2);
  });

  it('does not start while the setting is off', async () => {
    await setEmbeds(false);
    const start = vi.fn();
    await runWhile((s) => s.player.embeds, start, new AbortController().signal);
    expect(start).not.toHaveBeenCalled();
  });
});
