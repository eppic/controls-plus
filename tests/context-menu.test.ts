import { describe, expect, it } from 'vitest';
import { installContextMenuGuard, openMenuOnRelease } from '@/shared/input/context-menu';
import { DEFAULT_SETTINGS, type Settings, type WheelModifier } from '@/shared/settings/schema';

const settings = (speed: WheelModifier[], volume: WheelModifier[], { speedOn = true, volumeOn = true } = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  speed: { ...DEFAULT_SETTINGS.speed, enabled: speedOn, wheelModifiers: speed },
  volume: { ...DEFAULT_SETTINGS.volume, enabled: volumeOn, wheelModifiers: volume },
});

describe('openMenuOnRelease', () => {
  it('is on by default: volume uses the right button', () => {
    expect(openMenuOnRelease(DEFAULT_SETTINGS)).toBe(true);
  });
  it('is on while any feature uses the right button', () => {
    expect(openMenuOnRelease(settings(['rightButton'], ['ctrl']))).toBe(true);
    expect(openMenuOnRelease(settings(['ctrl'], ['shift', 'rightButton']))).toBe(true);
  });
  it('is off without a right-button modifier, or when only a disabled feature uses it', () => {
    expect(openMenuOnRelease(settings(['ctrl'], ['shift']))).toBe(false);
    expect(openMenuOnRelease(settings(['ctrl'], ['rightButton'], { volumeOn: false }))).toBe(false);
  });
});

describe('menu held back until release', () => {
  /** Right press and the menu event on `target`; returns whether the menu was held back. */
  const pressRight = (target: Element) => {
    target.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true }));
    const menu = new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true });
    target.dispatchEvent(menu);
    target.dispatchEvent(new MouseEvent('mouseup', { button: 2, bubbles: true }));
    return menu.defaultPrevented;
  };

  it('also on the newer embedded player\'s controls overlay, not elsewhere on the page', () => {
    const ac = new AbortController();
    document.body.innerHTML = `
      <div class="html5-video-player"><video></video></div>
      <div class="ytPlayerControlsContainerHost"><div id="overlay"></div></div>
      <div id="page"></div>`;
    installContextMenuGuard(ac.signal, () => true);
    expect(pressRight(document.querySelector('video')!)).toBe(true);
    expect(pressRight(document.querySelector('#overlay')!)).toBe(true);
    expect(pressRight(document.querySelector('#page')!)).toBe(false);
    ac.abort();
  });
});
