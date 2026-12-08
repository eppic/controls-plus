import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createBadges, placeBadges, updateBadges } from '@/features/volume/badges';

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
  const on = (root: HTMLElement, kind: string) => root.querySelector(`.yontrols-badge--${kind}`)!.classList.contains('yontrols-badge--on');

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
    expect(badges.querySelector<HTMLElement>('.yontrols-badge--mono')!.inert).toBe(true);
    updateBadges(badges, { boosted: false, mono: true, reducedMotion: true });
    expect(on(badges, 'boost')).toBe(false);
    expect(on(badges, 'mono')).toBe(true);
    expect(badges.classList.contains('yontrols-reduced-motion')).toBe(true);
    expect(badges.querySelector('button')!.textContent).toBe('msg:volumeMonoBadgeText');
  });

  it('a click on MONO goes back to stereo', () => {
    const { badges, onMonoClick } = setup();
    badges.querySelector('button')!.click();
    expect(onMonoClick).toHaveBeenCalledOnce();
  });
});
