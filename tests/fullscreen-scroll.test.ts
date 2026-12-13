import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NO_GRID_CLASS, startFullscreenScrollBlock } from '@/features/fullscreen-scroll';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';

let ac: AbortController;
let fullscreen: Element | null;

beforeEach(() => {
  document.body.innerHTML = `
    <div id="movie_player" class="html5-video-player">
      <video></video>
      <div class="ytp-settings-menu"><div id="menu-item"></div></div>
      <div id="panel" style="overflow-y: auto"><div id="panel-item"></div></div>
    </div>
    <div id="page"></div>
    <input id="text" />`;
  fullscreen = document.documentElement;
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreen });
  ac = new AbortController();
  startFullscreenScrollBlock(ac.signal);
});

afterEach(() => ac.abort());

/** Dispatches a wheel event on `id`; returns whether YouTube (a listener after ours) saw it and whether it was prevented. */
function wheel(id: string) {
  let seen = false;
  const listener = () => (seen = true);
  document.addEventListener('wheel', listener);
  const e = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
  document.getElementById(id)!.dispatchEvent(e);
  document.removeEventListener('wheel', listener);
  return { seen, prevented: e.defaultPrevented };
}

function keydown(id: string, key: string, init: KeyboardEventInit = {}) {
  let seen = false;
  const listener = () => (seen = true);
  document.addEventListener('keydown', listener);
  document.getElementById(id)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
  document.removeEventListener('keydown', listener);
  return seen;
}

describe('block scrolling in fullscreen', () => {
  it('is off by default', () => {
    expect(DEFAULT_SETTINGS.player.blockFullscreenScroll).toBe(false);
  });

  it('marks the page while on, so the grid and its button are hidden', () => {
    expect(document.documentElement.classList.contains(NO_GRID_CLASS)).toBe(true);
    ac.abort();
    expect(document.documentElement.classList.contains(NO_GRID_CLASS)).toBe(false);
  });

  it('in fullscreen, the wheel on the player never reaches YouTube', () => {
    expect(wheel('movie_player')).toEqual({ seen: false, prevented: true });
  });

  it('our own wheel controls (window, capture) still get it first', () => {
    let ours = false;
    window.addEventListener('wheel', () => (ours = true), { capture: true, signal: ac.signal });
    wheel('movie_player');
    expect(ours).toBe(true);
  });

  it('outside fullscreen, after switching off, in menus and scrolling panels the wheel works normally', () => {
    expect(wheel('menu-item')).toEqual({ seen: true, prevented: false });
    const panel = document.getElementById('panel')!;
    Object.defineProperty(panel, 'scrollHeight', { value: 500 });
    Object.defineProperty(panel, 'clientHeight', { value: 100 });
    expect(wheel('panel-item')).toEqual({ seen: true, prevented: false });
    expect(wheel('page')).toEqual({ seen: true, prevented: false });
    fullscreen = null;
    expect(wheel('movie_player')).toEqual({ seen: true, prevented: false });
    fullscreen = document.documentElement;
    ac.abort();
    expect(wheel('movie_player')).toEqual({ seen: true, prevented: false });
  });

  it('in fullscreen, YouTube doesn\'t get V; with a modifier, while typing or outside fullscreen it does', () => {
    expect(keydown('movie_player', 'v')).toBe(false);
    expect(keydown('movie_player', 'V', { shiftKey: true })).toBe(false);
    expect(keydown('movie_player', 'v', { ctrlKey: true })).toBe(true);
    expect(keydown('text', 'v')).toBe(true);
    expect(keydown('movie_player', 'f')).toBe(true);
    fullscreen = null;
    expect(keydown('movie_player', 'v')).toBe(true);
  });
});
