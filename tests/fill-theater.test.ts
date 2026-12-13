import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { FILL_CLASS, PAGE_TOP_CLASS, startFillTheater, startTuckMasthead, TUCK_CLASS, TUCK_INSTANT_CLASS } from '@/features/fill-theater';
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings/schema';
import { saveSettings } from '@/shared/settings/store';

const root = document.documentElement;
const has = (cls: string) => root.classList.contains(cls);
const withMotion = (reducedMotion: Settings['ui']['reducedMotion']): Settings => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.ui.reducedMotion = reducedMotion;
  return s;
};

let ac: AbortController;
beforeEach(() => {
  fakeBrowser.reset();
  ac = new AbortController();
});
afterEach(() => ac.abort());

describe('theater mode fills the window', () => {
  it('is on by default, with the top bar tucked away', () => {
    expect(DEFAULT_SETTINGS.player.fillTheater).toBe(true);
    expect(DEFAULT_SETTINGS.player.fillTheaterTuckMasthead).toBe(true);
  });

  it('marks the page while on', () => {
    startFillTheater(ac.signal);
    expect(has(FILL_CLASS)).toBe(true);
    ac.abort();
    expect(has(FILL_CLASS)).toBe(false);
  });

  it('does nothing in embedded players (frames)', () => {
    vi.spyOn(window, 'top', 'get').mockReturnValue({} as Window);
    startFillTheater(ac.signal);
    startTuckMasthead(ac.signal, DEFAULT_SETTINGS);
    vi.restoreAllMocks();
    expect(has(FILL_CLASS) || has(TUCK_CLASS)).toBe(false);
  });
});

describe('tuck away the top bar', () => {
  it('marks the page while on', () => {
    startTuckMasthead(ac.signal, withMotion('off'));
    expect(has(TUCK_CLASS)).toBe(true);
    expect(has(TUCK_INSTANT_CLASS)).toBe(false);
    ac.abort();
    expect(has(TUCK_CLASS)).toBe(false);
  });

  it('only at the very top of the page', () => {
    const scrollTo = (y: number) => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
      window.dispatchEvent(new Event('scroll'));
    };
    scrollTo(0);
    startTuckMasthead(ac.signal, DEFAULT_SETTINGS);
    expect(has(PAGE_TOP_CLASS)).toBe(true);
    scrollTo(1);
    expect(has(PAGE_TOP_CLASS)).toBe(false);
    scrollTo(0);
    expect(has(PAGE_TOP_CLASS)).toBe(true);
    ac.abort();
    expect(has(PAGE_TOP_CLASS)).toBe(false);
    scrollTo(0);
    expect(has(PAGE_TOP_CLASS)).toBe(false);
  });

  it('jumps instead of sliding with reduced motion, also when the setting changes later', async () => {
    startTuckMasthead(ac.signal, withMotion('on'));
    expect(has(TUCK_INSTANT_CLASS)).toBe(true);
    await saveSettings(withMotion('off'));
    await vi.waitFor(() => expect(has(TUCK_INSTANT_CLASS)).toBe(false));
    await saveSettings(withMotion('on'));
    await vi.waitFor(() => expect(has(TUCK_INSTANT_CLASS)).toBe(true));
    ac.abort();
    expect(has(TUCK_INSTANT_CLASS)).toBe(false);
  });
});
