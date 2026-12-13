import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { BUTTON_CLASS, STATE_ATTR, startCompactSponsorBlock } from '@/features/sponsorblock';
import { sponsorBlockState } from '@/features/sponsorblock/logic';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';

/** SponsorBlock's buttons as it puts them into the player, idle: only the start button shows. */
const PLAYER = `
  <div id="movie_player" class="html5-video-player">
    <video class="html5-main-video"></video>
    <div class="ytp-right-controls">
      <button id="infoButton" class="playerButton ytp-button autoHiding sbhidden"></button>
      <button id="submitButton" class="playerButton ytp-button" style="display: none;"></button>
      <button id="deleteButton" class="playerButton ytp-button" style="display: none;"></button>
      <button id="cancelSegmentButton" class="playerButton ytp-button" style="display: none;"></button>
      <button id="startSegmentButton" class="playerButton ytp-button" style="display: unset;"></button>
      <button class="ytp-button ytp-fullscreen-button"></button>
    </div>
  </div>`;

const byId = (id: string) => document.getElementById(id)!;
const player = () => byId('movie_player');
const ours = () => document.querySelector<HTMLButtonElement>(`.${BUTTON_CLASS}`);
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const display = (id: string, value: string) => (byId(id).style.display = value);

let ac: AbortController;
beforeEach(() => {
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
  document.body.innerHTML = PLAYER;
  ac = new AbortController();
});
afterEach(() => {
  ac.abort();
  vi.restoreAllMocks();
});

const start = async () => {
  startCompactSponsorBlock(ac.signal, () => DEFAULT_SETTINGS);
  await frame();
};

describe('SponsorBlock state', () => {
  it('absent without its start button or with it switched off', () => {
    document.body.innerHTML = '<div class="ytp-right-controls"></div>';
    expect(sponsorBlockState(document.body)).toBe('absent');
    document.body.innerHTML = PLAYER;
    display('startSegmentButton', 'none');
    expect(sponsorBlockState(document.body)).toBe('absent');
  });

  it('idle with only the start button, editing while any of its other buttons shows', () => {
    expect(sponsorBlockState(document.body)).toBe('idle');
    for (const id of ['cancelSegmentButton', 'submitButton', 'deleteButton']) {
      display(id, 'unset');
      expect(sponsorBlockState(document.body), id).toBe('editing');
      display(id, 'none');
    }
  });
});

describe('compact SponsorBlock button', () => {
  it('is off by default', () => {
    expect(DEFAULT_SETTINGS.sponsorBlock.compactButton).toBe(false);
  });

  it('marks the player idle and adds our button', async () => {
    await start();
    expect(player().getAttribute(STATE_ATTR)).toBe('idle');
    expect(ours()?.getAttribute('aria-label')).toBe('msg:sponsorBlockButtonLabel');
    expect(ours()?.querySelector('svg')).not.toBeNull();
  });

  it('left click starts a segment with SponsorBlock\'s button', async () => {
    await start();
    const started = vi.fn();
    byId('startSegmentButton').addEventListener('click', started);
    ours()!.click();
    expect(started).toHaveBeenCalledOnce();
  });

  it('right and middle click open SponsorBlock\'s popup, not YouTube\'s menu', async () => {
    await start();
    const info = vi.fn();
    const youtubeMenu = vi.fn();
    byId('infoButton').addEventListener('click', info);
    player().addEventListener('contextmenu', youtubeMenu);
    const menu = new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true });
    ours()!.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(youtubeMenu).not.toHaveBeenCalled();
    const middleDown = new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true });
    ours()!.dispatchEvent(middleDown);
    expect(middleDown.defaultPrevented).toBe(true);
    ours()!.dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true }));
    expect(info).toHaveBeenCalledTimes(2);
  });

  it('follows SponsorBlock: editing while recording, idle again afterwards', async () => {
    await start();
    display('cancelSegmentButton', 'unset');
    display('submitButton', 'unset');
    await frame();
    expect(player().getAttribute(STATE_ATTR)).toBe('editing');
    display('cancelSegmentButton', 'none');
    display('submitButton', 'none');
    await frame();
    expect(player().getAttribute(STATE_ATTR)).toBe('idle');
  });

  it('without SponsorBlock\'s buttons the player is not marked', async () => {
    display('startSegmentButton', 'none');
    await start();
    expect(player().hasAttribute(STATE_ATTR)).toBe(false);
  });

  it('switching it off removes our button and the mark', async () => {
    await start();
    ac.abort();
    expect(ours()).toBeNull();
    expect(player().hasAttribute(STATE_ATTR)).toBe(false);
  });

  it('does nothing in embedded players', async () => {
    const top = vi.spyOn(window, 'top', 'get').mockReturnValue({} as Window);
    await start();
    top.mockRestore();
    expect(player().hasAttribute(STATE_ATTR)).toBe(false);
  });
});
