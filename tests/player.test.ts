import { describe, expect, it } from 'vitest';
import { currentPlaylistId, currentVideoKey } from '@/shared/player/player';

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
