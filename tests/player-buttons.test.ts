import { beforeEach, describe, expect, it } from 'vitest';
import { buttonSlot, placeContainer } from '@/shared/player/buttons';
import { normalizeSettings } from '@/shared/settings/schema';

/** Current layout: YouTube's buttons in two groups, another extension's button in front of them. */
const MODERN = `
  <div class="ytp-right-controls">
    <button id="sponsorblock" class="ytp-button playerButton"></button>
    <div class="ytp-right-controls-left">
      <button class="ytp-button ytp-subtitles-button"></button>
      <button class="ytp-button ytp-settings-button"></button>
    </div>
    <div class="ytp-right-controls-right">
      <button class="ytp-button ytp-fullscreen-button"></button>
    </div>
  </div>`;

/** Legacy layout: all buttons side by side. */
const LEGACY = `
  <div class="ytp-right-controls">
    <button id="sponsorblock" class="ytp-button playerButton"></button>
    <button class="ytp-button"><div class="ytp-autonav-toggle-button"></div></button>
    <button class="ytp-button ytp-subtitles-button"></button>
    <button class="ytp-button ytp-fullscreen-button"></button>
  </div>`;

const right = () => document.querySelector('.ytp-right-controls')!;
const container = () => Object.assign(document.createElement('div'), { id: 'ours' });
/** Ids or first class of the elements around ours, in order. */
const order = (parent: Element) =>
  [...parent.children].map((el) => el.id || [...el.classList].find((c) => c !== 'ytp-button'));

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('player button position', () => {
  it('first: left of other extensions in both layouts', () => {
    for (const html of [MODERN, LEGACY]) {
      document.body.innerHTML = html;
      const ours = container();
      expect(placeContainer(ours, right(), 'first')).toBe(true);
      expect(right().firstElementChild).toBe(ours);
      expect(placeContainer(ours, right(), 'first')).toBe(false);
    }
  });

  it('youtube: first in YouTube\'s left group, right of other extensions', () => {
    document.body.innerHTML = MODERN;
    const ours = container();
    placeContainer(ours, right(), 'youtube');
    expect(order(right())).toEqual(['sponsorblock', 'ytp-right-controls-left', 'ytp-right-controls-right']);
    expect(order(document.querySelector('.ytp-right-controls-left')!)).toEqual([
      'ours',
      'ytp-subtitles-button',
      'ytp-settings-button',
    ]);
  });

  it('youtube: right before YouTube\'s first button in the legacy layout', () => {
    document.body.innerHTML = LEGACY;
    const ours = container();
    placeContainer(ours, right(), 'youtube');
    expect(order(right())).toEqual(['sponsorblock', 'ours', undefined, 'ytp-subtitles-button', 'ytp-fullscreen-button']);
    expect(placeContainer(ours, right(), 'youtube')).toBe(false);
  });

  it('moves back when another extension inserts in front, and between positions', () => {
    document.body.innerHTML = MODERN;
    const ours = container();
    placeContainer(ours, right(), 'first');
    right().prepend(Object.assign(document.createElement('div'), { id: 'enhancer' }));
    expect(placeContainer(ours, right(), 'first')).toBe(true);
    expect(order(right())[0]).toBe('ours');
    expect(placeContainer(ours, right(), 'youtube')).toBe(true);
    expect(document.querySelector('.ytp-right-controls-left')!.firstElementChild).toBe(ours);
    expect(placeContainer(ours, right(), 'first')).toBe(true);
    expect(right().firstElementChild).toBe(ours);
  });

  it('stops fighting another extension that keeps taking the first spot', () => {
    document.body.innerHTML = MODERN;
    const ours = container();
    placeContainer(ours, right(), 'first');
    let moved = 0;
    for (let i = 0; i < 50; i++) {
      right().prepend(document.getElementById('sponsorblock')!);
      if (placeContainer(ours, right(), 'first')) moved++;
    }
    expect(moved).toBeLessThan(10);
  });

  it('newer embedded player: left of its fullscreen button, in both positions', () => {
    document.body.innerHTML = `
      <div class="player-controls-bottom player-controls-bottom-right">
        <div class="ytwPlayerBottomControlsFullscreenButtonWrapper"><button class="fullscreen-icon"></button></div>
      </div>`;
    const bar = document.querySelector('.player-controls-bottom-right')!;
    const ours = container();
    for (const pos of ['first', 'youtube'] as const) {
      placeContainer(ours, bar, pos);
      expect(order(bar)).toEqual(['ours', 'ytwPlayerBottomControlsFullscreenButtonWrapper']);
    }
  });

  it('an empty slot falls back to the end', () => {
    document.body.innerHTML = '<div class="ytp-right-controls"></div>';
    expect(buttonSlot(right(), 'youtube')).toEqual({ parent: right(), before: null });
  });

  it('setting: defaults to first, unknown values fall back', () => {
    expect(normalizeSettings({}).player.buttonPosition).toBe('first');
    expect(normalizeSettings({ player: { buttonPosition: 'youtube' } }).player.buttonPosition).toBe('youtube');
    expect(normalizeSettings({ player: { buttonPosition: 'middle' } }).player.buttonPosition).toBe('first');
  });
});
