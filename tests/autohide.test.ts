import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEP_ALIVE_MS, installControlsAutohide, type AutohideConfig } from '@/shared/player/autohide';

let ac: AbortController;
let config: AutohideConfig;
let player: HTMLElement;
let video: HTMLVideoElement;
let events: string[];

const setPlaying = (playing: boolean) => Object.defineProperty(video, 'paused', { value: !playing, configurable: true });
const move = (target: Element = video) =>
  target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 10, clientY: 10 }));
const hides = () => events.filter((e) => e === 'mouseleave').length;
const keepAlives = () => events.filter((e) => e === 'mousemove').length;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `
    <div class="html5-video-player">
      <video class="html5-main-video"></video>
      <div class="ytp-chrome-bottom"><button class="ytp-play-button"></button></div>
      <div class="ytp-popup ytp-settings-menu" style="display: none"></div>
    </div>`;
  player = document.querySelector('.html5-video-player')!;
  video = player.querySelector('video')!;
  setPlaying(true);
  events = [];
  for (const type of ['mouseleave', 'mousemove']) player.addEventListener(type, () => events.push(type));
  config = { enabled: true, delay: 1500 };
  ac = new AbortController();
  installControlsAutohide(ac.signal, () => config);
});

afterEach(() => {
  ac.abort();
  vi.useRealTimers();
});

describe('installControlsAutohide', () => {
  it('hides the controls after the delay without mouse movement', () => {
    move();
    vi.advanceTimersByTime(1400);
    expect(hides()).toBe(0);
    vi.advanceTimersByTime(100);
    expect(hides()).toBe(1);
  });

  it('restarts the countdown on every movement', () => {
    move();
    vi.advanceTimersByTime(1000);
    move();
    vi.advanceTimersByTime(1000);
    expect(hides()).toBe(0);
    vi.advanceTimersByTime(500);
    expect(hides()).toBe(1);
  });

  it('keeps the controls visible beyond YouTube\'s own delay', () => {
    config.delay = 6000;
    move();
    vi.advanceTimersByTime(5900);
    expect(hides()).toBe(0);
    expect(keepAlives()).toBe(Math.floor(5900 / KEEP_ALIVE_MS));
    vi.advanceTimersByTime(100);
    expect(hides()).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(hides()).toBe(1);
  });

  it('jitters the synthetic moves, YouTube ignores moves to the same spot', () => {
    config.delay = 4000;
    const xs: number[] = [];
    player.addEventListener('mousemove', (e) => xs.push(e.clientX));
    move();
    vi.advanceTimersByTime(3000);
    expect(new Set(xs).size).toBe(2);
  });

  it('does nothing while disabled', () => {
    config.enabled = false;
    move();
    vi.advanceTimersByTime(10000);
    expect(events).toEqual([]);
  });

  it('does not hide while paused', () => {
    setPlaying(false);
    move();
    vi.advanceTimersByTime(10000);
    expect(hides()).toBe(0);
  });

  it('does not hide while hovering the control bar or with a popup open', () => {
    move(player.querySelector('.ytp-play-button')!);
    vi.advanceTimersByTime(10000);
    expect(hides()).toBe(0);
    player.querySelector<HTMLElement>('.ytp-settings-menu')!.style.display = '';
    move();
    vi.advanceTimersByTime(10000);
    expect(hides()).toBe(0);
  });

  it('stops when the mouse leaves the player', () => {
    move();
    video.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body }));
    vi.advanceTimersByTime(10000);
    expect(hides()).toBe(0);
  });

  it('ignores touch input', () => {
    video.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'touch' }));
    vi.advanceTimersByTime(10000);
    expect(hides()).toBe(0);
  });

  it('starts the countdown when playback starts under a resting mouse', () => {
    move();
    setPlaying(false);
    vi.advanceTimersByTime(5000);
    setPlaying(true);
    video.dispatchEvent(new Event('play'));
    vi.advanceTimersByTime(1500);
    expect(hides()).toBe(1);
  });

  it('stops on abort', () => {
    move();
    ac.abort();
    vi.advanceTimersByTime(10000);
    expect(hides()).toBe(0);
  });
});
