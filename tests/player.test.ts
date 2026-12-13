import { describe, expect, it } from 'vitest';
import { controlsOf, currentPlaylistId, currentVideoKey, isPlayerKeyPress, playerForInput } from '@/shared/player/player';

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

describe('key presses YouTube takes in the player only (arrows, Home, End)', () => {
  const pressOn = (target: Element) => {
    let seen = false;
    target.addEventListener('keydown', (e) => (seen = isPlayerKeyPress(e)), { once: true });
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    return seen;
  };

  it('count in the player and on the embed controls overlay, not elsewhere on the page', () => {
    document.body.innerHTML = `
      <div class="html5-video-player"><button id="in"></button></div>
      <div class="ytPlayerControlsContainerHost"><button id="overlay"></button></div>
      <div id="comments"></div>`;
    expect(pressOn(document.querySelector('#in')!)).toBe(true);
    expect(pressOn(document.querySelector('#overlay')!)).toBe(true);
    expect(pressOn(document.querySelector('#comments')!)).toBe(false);
    expect(pressOn(document.body)).toBe(false);
  });
  it('never count on Shorts, where ↑ and ↓ switch shorts', () => {
    history.replaceState(null, '', '/shorts/abc');
    document.body.innerHTML = '<div class="html5-video-player"><button id="in"></button></div>';
    expect(pressOn(document.querySelector('#in')!)).toBe(false);
    history.replaceState(null, '', '/embed/abc');
    expect(pressOn(document.body)).toBe(true); // an embed is all player
    history.replaceState(null, '', '/');
  });
});
