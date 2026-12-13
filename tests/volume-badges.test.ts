import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createBadges, monoAfterRightOrMiddleClick, onMonoClick, placeBadges, updateBadges } from '@/features/volume/badges';

beforeEach(() => {
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
});

describe('volume badges', () => {
  const setup = () => {
    document.body.innerHTML = `
      <div class="html5-video-player"><span class="ytp-volume-area">
        <div class="ytp-mute-button"><button></button></div><div class="ytp-volume-panel"></div>
      </span></div>`;
    const onMonoClick = vi.fn();
    const badges = createBadges({ onMonoClick, onMonoHover: vi.fn() }, new AbortController().signal);
    const player = document.querySelector<HTMLElement>('.html5-video-player')!;
    return { badges, player, onMonoClick };
  };
  const on = (root: HTMLElement, kind: string) => root.querySelector(`.controlsplus-badge--${kind}`)!.classList.contains('controlsplus-badge--on');

  it('go right after the speaker icon', () => {
    const { badges, player } = setup();
    expect(placeBadges(player, badges)).toBe(true);
    expect(player.querySelector('.ytp-mute-button')!.nextElementSibling).toBe(badges);
    expect(placeBadges(document.createElement('div'), badges)).toBe(false);
  });

  it('show "!" while boosted and MONO while mono; hidden ones are inert', () => {
    const { badges } = setup();
    updateBadges(badges, { boosted: true, mono: false, reducedMotion: false });
    expect(on(badges, 'boost')).toBe(true);
    expect(on(badges, 'mono')).toBe(false);
    expect(badges.querySelector<HTMLElement>('.controlsplus-badge--mono')!.inert).toBe(true);
    updateBadges(badges, { boosted: false, mono: true, reducedMotion: true });
    expect(on(badges, 'boost')).toBe(false);
    expect(on(badges, 'mono')).toBe(true);
    expect(badges.classList.contains('controlsplus-reduced-motion')).toBe(true);
    expect(badges.querySelector('button')!.textContent).toBe('msg:volumeMonoBadgeText');
  });

  it('a click on MONO goes back to stereo', () => {
    const { badges, onMonoClick } = setup();
    badges.querySelector('button')!.click();
    expect(onMonoClick).toHaveBeenCalledOnce();
  });

  it('a right or middle click on MONO goes back to stereo, on the speaker icon it switches only when enabled', () => {
    const { badges, player } = setup();
    placeBadges(player, badges);
    const mono = badges.querySelector('button')!;
    const icon = player.querySelector('.ytp-mute-button button')!;
    for (const onSpeaker of [true, false]) expect(monoAfterRightOrMiddleClick(mono, true, onSpeaker)).toBe(false);
    expect(monoAfterRightOrMiddleClick(icon, false, true)).toBe(true);
    expect(monoAfterRightOrMiddleClick(icon, true, true)).toBe(false);
    expect(monoAfterRightOrMiddleClick(icon, true, false)).toBeNull();
    expect(monoAfterRightOrMiddleClick(player.querySelector('.ytp-volume-panel')!, true, true)).toBeNull();
  });

  it('middle clicks are handled like right clicks, press and release included', () => {
    const { badges, player } = setup();
    placeBadges(player, badges);
    const icon = player.querySelector('.ytp-mute-button button')!;
    const onMono = vi.fn();
    const ac = new AbortController();
    onMonoClick(ac.signal, () => ({ mono: false, onSpeaker: true }), onMono);
    const fire = (target: Element, type: string, button: number) => {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true, button });
      target.dispatchEvent(e);
      return e.defaultPrevented;
    };

    expect(fire(icon, 'contextmenu', 2)).toBe(true);
    expect(onMono).toHaveBeenLastCalledWith(true, player);
    for (const type of ['mousedown', 'mouseup']) expect(fire(icon, type, 1)).toBe(true);
    expect(onMono).toHaveBeenCalledTimes(1);
    expect(fire(icon, 'auxclick', 1)).toBe(true);
    expect(onMono).toHaveBeenCalledTimes(2);
    expect(onMono).toHaveBeenLastCalledWith(true, player);

    // Other buttons and places are left alone.
    expect(fire(icon, 'mousedown', 0)).toBe(false);
    expect(fire(icon, 'auxclick', 3)).toBe(false);
    expect(fire(player.querySelector('.ytp-volume-panel')!, 'auxclick', 1)).toBe(false);
    expect(onMono).toHaveBeenCalledTimes(2);
    ac.abort();
  });
});
