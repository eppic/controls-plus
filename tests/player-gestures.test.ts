import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { onPlayerModifierClick, onPlayerWheel } from '@/shared/input/player-gestures';
import { DEFAULT_SETTINGS, type WheelModifier } from '@/shared/settings/schema';

let ac: AbortController;
let player: HTMLElement;
let video: HTMLElement;
let hot: HTMLElement;
let menu: HTMLElement;
let chromeButton: HTMLElement;

beforeEach(() => {
  ac = new AbortController();
  document.body.innerHTML = `
    <div class="html5-video-player">
      <video></video>
      <div class="ytp-popup"><span class="item"></span></div>
      <div class="ytp-chrome-bottom"><span class="hot"></span><button class="b"></button></div>
    </div>
    <p class="outside"></p>`;
  player = document.querySelector('.html5-video-player')!;
  video = player.querySelector('video')!;
  hot = player.querySelector('.hot')!;
  menu = player.querySelector('.item')!;
  chromeButton = player.querySelector('.b')!;
});
afterEach(() => ac.abort());

const wheel = (el: Element, { ctrlKey = false, ...init }: WheelEventInit = {}) => {
  const e = new WheelEvent('wheel', { deltaY: -3, deltaMode: 1, bubbles: true, cancelable: true, ...init });
  // happy-dom's WheelEvent ignores the modifier fields of its init.
  for (const [k, v] of Object.entries({ ctrlKey, shiftKey: false, altKey: false, metaKey: false, buttons: 0 })) {
    Object.defineProperty(e, k, { value: v });
  }
  el.dispatchEvent(e);
  return e;
};

describe('onPlayerWheel', () => {
  const setup = (modifiers: WheelModifier[] = ['ctrl'], input = DEFAULT_SETTINGS.input) => {
    const steps: number[] = [];
    onPlayerWheel(ac.signal, {
      hotSelector: '.hot',
      modifiers: () => modifiers,
      input: () => input,
      onStep: (dir, p) => {
        expect(p).toBe(player);
        steps.push(dir);
      },
    });
    return steps;
  };

  it('steps over the hot element without modifiers and swallows the event', () => {
    const steps = setup();
    const e = wheel(hot);
    expect(e.defaultPrevented).toBe(true);
    wheel(hot, { deltaY: 3 });
    expect(steps).toEqual([1, -1]);
  });

  it('switched off, the hot element needs the modifiers too and the page scrolls', () => {
    const steps = setup(['ctrl'], { ...DEFAULT_SETTINGS.input, wheelOverControls: false });
    expect(wheel(hot).defaultPrevented).toBe(false);
    expect(wheel(hot, { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(steps).toEqual([1]);
  });

  it('needs the modifiers elsewhere on the player', () => {
    const steps = setup();
    expect(wheel(video).defaultPrevented).toBe(false);
    expect(wheel(video, { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(steps).toEqual([1]);
  });

  it('leaves YouTube menus and the rest of the page alone', () => {
    const steps = setup();
    wheel(menu, { ctrlKey: true });
    wheel(document.querySelector('.outside')!, { ctrlKey: true });
    expect(steps).toEqual([]);
  });

  it('tells whether the wheel was over the control or elsewhere on the player', () => {
    const where: boolean[] = [];
    onPlayerWheel(ac.signal, {
      hotSelector: '.hot',
      modifiers: () => ['ctrl'],
      input: () => DEFAULT_SETTINGS.input,
      onStep: (_dir, _p, onControl) => where.push(onControl),
    });
    wheel(hot);
    wheel(hot, { ctrlKey: true });
    wheel(video, { ctrlKey: true });
    expect(where).toEqual([true, true, false]);
  });

  it('the first handler wins when two use the same modifiers', () => {
    const first = setup();
    const second = setup();
    wheel(video, { ctrlKey: true });
    expect(first).toEqual([1]);
    expect(second).toEqual([]);
  });
});

describe('onPlayerModifierClick', () => {
  const click = (el: Element, init: MouseEventInit = {}) => {
    const events = ['mousedown', 'mouseup', 'click'].map(
      (type) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }),
    );
    for (const e of events) el.dispatchEvent(e);
    return events;
  };

  it('calls back for a modifier click on the video and swallows the whole click', () => {
    const clicks: HTMLElement[] = [];
    onPlayerModifierClick(ac.signal, () => ['rightButton'], (p) => clicks.push(p));
    const events = click(video, { buttons: 2 });
    expect(clicks).toEqual([player]);
    expect(events.every((e) => e.defaultPrevented)).toBe(true);
  });

  it('ignores plain clicks and clicks on player controls', () => {
    const clicks: HTMLElement[] = [];
    onPlayerModifierClick(ac.signal, () => ['rightButton'], (p) => clicks.push(p));
    click(video);
    click(chromeButton, { buttons: 2 });
    expect(clicks).toEqual([]);
  });
});
