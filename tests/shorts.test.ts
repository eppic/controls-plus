import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { MENU_ITEM_CLASS, startShorts } from '@/features/shorts';
import { openAsVideo, shortIdOf, takeLoopMark, videoPathOf } from '@/features/shorts/logic';
import { placeMenuItems } from '@/shared/player/menu-items';
import { type Settings, normalizeSettings } from '@/shared/settings/schema';

/** Changes the page's address without loading it. */
const setUrl = (url: string) => (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);

let replace: ReturnType<typeof vi.fn>;
let assign: ReturnType<typeof vi.fn>;
let ac: AbortController;

beforeEach(() => {
  ac = new AbortController();
  sessionStorage.clear();
  document.body.innerHTML = '';
  setUrl('https://www.youtube.com/');
  replace = vi.spyOn(location, 'replace').mockImplementation(() => {}) as never;
  assign = vi.spyOn(location, 'assign').mockImplementation(() => {}) as never;
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
});
afterEach(() => {
  ac.abort();
  vi.restoreAllMocks();
});

describe('shorts logic', () => {
  it('finds the id of a short', () => {
    expect(shortIdOf('/shorts/bGOvqR8Q6hQ')).toBe('bGOvqR8Q6hQ');
    expect(shortIdOf('/shorts/a-b_c/')).toBe('a-b_c');
    expect(shortIdOf('/shorts/')).toBeNull();
    expect(shortIdOf('/watch')).toBeNull();
    expect(shortIdOf('/@channel/shorts')).toBeNull();
  });

  it('builds the video page, with whole seconds', () => {
    expect(videoPathOf('abc')).toBe('/watch?v=abc');
    expect(videoPathOf('abc', 0.7)).toBe('/watch?v=abc');
    expect(videoPathOf('abc', 12.9)).toBe('/watch?v=abc&t=12s');
  });

  it('opens the video, replacing the short in the history if asked', () => {
    openAsVideo('abc');
    expect(assign).toHaveBeenCalledWith('/watch?v=abc');
    openAsVideo('abc', { replace: true, seconds: 5 });
    expect(replace).toHaveBeenCalledWith('/watch?v=abc&t=5s');
  });

  it('marks the video to loop once, for its id only', () => {
    openAsVideo('abc', { loop: true });
    expect(takeLoopMark('other')).toBe(false);
    expect(takeLoopMark('abc')).toBe(true);
    expect(takeLoopMark('abc')).toBe(false);
    openAsVideo('abc');
    expect(takeLoopMark('abc')).toBe(false);
  });
});

/** Starts with "Open Shorts as normal videos" on unless given otherwise. Returns a function that changes the settings. */
function start(shorts: Partial<Settings['shorts']> = {}) {
  let settings = normalizeSettings({ shorts: { openAsVideos: true, ...shorts } });
  startShorts(ac.signal, () => settings);
  return (change: Partial<Settings['shorts']>) => {
    settings = normalizeSettings({ shorts: { ...settings.shorts, ...change } });
  };
}

const click = (target: Element, init: MouseEventInit = {}) => {
  const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};

describe('shorts as videos', () => {
  it('leaves a short it starts on, only while that is on', () => {
    setUrl('https://www.youtube.com/shorts/abc');
    start({ openAsVideos: false });
    expect(replace).not.toHaveBeenCalled();
    ac.abort();
    ac = new AbortController();
    start();
    expect(replace).toHaveBeenCalledWith('/watch?v=abc');
  });

  it('leaves a short YouTube navigated to', () => {
    start();
    expect(replace).not.toHaveBeenCalled();
    setUrl('https://www.youtube.com/shorts/xyz');
    document.dispatchEvent(new Event('yt-navigate-finish'));
    expect(replace).toHaveBeenCalledWith('/watch?v=xyz');
  });

  it('opens a clicked short as a video instead of YouTube', () => {
    start();
    document.body.innerHTML = '<a href="/shorts/abc"><img></a><a href="/watch?v=def">video</a>';
    const youtube = vi.fn();
    document.querySelector('a')!.addEventListener('click', youtube);
    const e = click(document.querySelector('img')!);
    expect(assign).toHaveBeenCalledWith('/watch?v=abc');
    expect(e.defaultPrevented).toBe(true);
    expect(youtube).not.toHaveBeenCalled();

    // New tab (handled there by shorts.content.ts), other links and other buttons: untouched.
    click(document.querySelector('img')!, { ctrlKey: true });
    click(document.querySelector('img')!, { button: 1 });
    click(document.querySelector('a[href^="/watch"]')!);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('leaves clicks alone while opening by hand only', () => {
    start({ openAsVideos: false });
    document.body.innerHTML = '<a href="/shorts/abc">short</a>';
    expect(click(document.querySelector('a')!).defaultPrevented).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it('marks the video to loop when that is on', () => {
    const change = start();
    document.body.innerHTML = '<a href="/shorts/abc">short</a>';
    click(document.querySelector('a')!);
    expect(takeLoopMark('abc')).toBe(false);
    change({ loop: true });
    click(document.querySelector('a')!);
    expect(takeLoopMark('abc')).toBe(true);
  });

  it('loops the marked video with YouTube\'s Loop once it loads, after ads', () => {
    openAsVideo('abc', { loop: true });
    setUrl('https://www.youtube.com/watch?v=abc');
    start();
    document.body.innerHTML = '<div class="html5-video-player ad-showing"><video class="html5-main-video"></video></div>';
    const player = document.querySelector('.html5-video-player')!;
    const video = document.querySelector('video')!;
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(video.loop).toBe(false);
    player.classList.remove('ad-showing');
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(video.loop).toBe(true);
    // Once: the user's own Loop choice stays.
    video.loop = false;
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(video.loop).toBe(false);
  });

  it('always offers "Open as video" in the right-click menu of Shorts, looping too if that is on', () => {
    const menu = '<div class="ytp-contextmenu"><div class="ytp-panel"><div class="ytp-panel-menu"><div class="ytp-menuitem">Loop</div></div></div></div>';
    start({ openAsVideos: false, loop: true });
    document.body.innerHTML = menu;
    placeMenuItems();
    expect(document.querySelector(`.${MENU_ITEM_CLASS}`), 'not on a video page').toBeNull();

    setUrl('https://www.youtube.com/shorts/abc');
    document.body.innerHTML = menu;
    placeMenuItems();
    const item = document.querySelector<HTMLElement>(`.${MENU_ITEM_CLASS}`)!;
    expect(item.textContent!.trim()).toBe('msg:shortsOpenAsVideo');
    item.click();
    // By hand: the short stays in the history.
    expect(assign).toHaveBeenCalledWith('/watch?v=abc');
    expect(takeLoopMark('abc')).toBe(true);
  });

  it('stops everything when the content script stops', () => {
    start();
    ac.abort();
    document.body.innerHTML = '<a href="/shorts/abc">short</a>';
    click(document.querySelector('a')!);
    setUrl('https://www.youtube.com/shorts/abc');
    document.dispatchEvent(new Event('yt-navigate-finish'));
    expect(assign).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
