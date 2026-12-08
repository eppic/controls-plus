import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ValueMemory, numberIn } from '@/shared/memory';

beforeEach(() => {
  fakeBrowser.reset();
  sessionStorage.clear();
});

describe('ValueMemory', () => {
  const memory = () => new ValueMemory('test.tab', 'test.global', numberIn(0, 100));

  it('remembers per tab and globally', async () => {
    vi.useFakeTimers();
    const m = memory();
    await m.init(new AbortController().signal);
    expect(m.readTab()).toBeNull();
    m.save(40);
    expect(m.readTab()).toBe(40);
    expect(m.global).toBe(40);
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    const other = memory();
    await other.init(new AbortController().signal);
    expect(other.global).toBe(40);
  });

  it('keeps 0 and ignores invalid stored values', async () => {
    const m = memory();
    m.save(0);
    expect(m.readTab()).toBe(0);
    sessionStorage.setItem('test.tab', 'abc');
    expect(m.readTab()).toBeNull();
    await fakeBrowser.storage.local.set({ 'test.global': 500 });
    await m.init(new AbortController().signal);
    expect(m.global).toBeNull();
  });
});
