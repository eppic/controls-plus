import { describe, expect, it } from 'vitest';
import { controlsOf, currentPlaylistId, currentVideoKey, playerForInput } from '@/shared/player/player';

const loc = (url: string) => {
  const u = new URL(url);
  return { pathname: u.pathname, search: u.search, href: u.href };
};

describe('video and playlist ids', () => {
  it('reads watch, shorts and embed urls', () => {
    expect(currentVideoKey(loc('https://www.youtube.com/watch?v=abc&list=PL1'))).toBe('abc');
    expect(currentVideoKey(loc('https://www.youtube.com/shorts/xyz'))).toBe('xyz');
    expect(currentVideoKey(loc('https://www.youtube.com/embed/emb?x=1'))).toBe('emb');
  });
  it('reads the playlist', () => {
    expect(currentPlaylistId(loc('https://www.youtube.com/watch?v=abc&list=PL1'))).toBe('PL1');
    expect(currentPlaylistId(loc('https://www.youtube.com/watch?v=abc'))).toBeNull();
  });
});

describe('newer embedded player: controls in an overlay next to the player', () => {
  const EMBED = `
    <div class="html5-video-player"><video></video></div>
    <div class="ytPlayerControlsContainerHost"><button id="fullscreen"></button></div>
    <div class="sheet"><button id="sheet-item"></button></div>`;

  it('mouse input on the overlay acts on the embed\'s player, elsewhere on none', () => {
    document.body.innerHTML = EMBED;
    const player = document.querySelector('.html5-video-player');
    expect(playerForInput(document.querySelector('#fullscreen'))).toBe(player);
    expect(playerForInput(document.querySelector('video'))).toBe(player);
    expect(playerForInput(document.querySelector('#sheet-item'))).toBeNull();
    expect(playerForInput(null)).toBeNull();
  });

  it('the overlay holds the controls; other players their own', () => {
    document.body.innerHTML = EMBED;
    const player = document.querySelector<HTMLElement>('.html5-video-player')!;
    expect(controlsOf(player)).toBe(document.querySelector('.ytPlayerControlsContainerHost'));
    document.body.innerHTML = '<div class="html5-video-player"><div class="ytp-right-controls"></div></div>';
    const watch = document.querySelector<HTMLElement>('.html5-video-player')!;
    expect(controlsOf(watch)).toBe(watch);
  });
});
