import { describe, expect, it } from 'vitest';
import { blockedTypes, installCodecFilter } from '@/features/quality/codec';
import { codecScript } from '@/features/quality/codec-script';
import {
  type QualityOption,
  heightForArea,
  pickOption,
  playlistKeepsChoice,
  qualityOptions,
  stepOption,
  targetFor,
} from '@/features/quality/logic';
import { DEFAULT_SETTINGS, normalizeSettings } from '@/shared/settings/schema';

const quality = (over: Partial<typeof DEFAULT_SETTINGS.quality> = {}) => ({ ...DEFAULT_SETTINGS.quality, ...over });
const option = (q: string, height: number): QualityOption => ({ quality: q, label: `${height}p`, height });
const OPTIONS = [option('hd1080', 1080), option('hd720', 720), option('large', 480), option('medium', 360)];

describe('quality settings', () => {
  it('default: from the player size, kept, Premium preferred, codec left to YouTube', () => {
    expect(DEFAULT_SETTINGS.quality).toMatchObject({
      enabled: true,
      normal: 'player',
      playlist: 'same',
      shorts: 'same',
      embeds: 'same',
      hold: true,
      preferPremium: true,
      codec: 'auto',
    });
  });
  it('unknown values fall back to the defaults', () => {
    const s = normalizeSettings({ quality: { normal: '999', playlist: 'screen', shorts: 7, codec: 'vp8' } });
    expect(s.quality).toMatchObject({ normal: 'player', playlist: 'screen', shorts: 'same', codec: 'auto' });
  });
});

describe('targetFor', () => {
  it('playlists, Shorts and embedded players use the setting for videos unless they have their own', () => {
    const s = quality({ normal: '1080', shorts: '480' });
    expect(targetFor('normal', s)).toBe('1080');
    expect(targetFor('playlist', s)).toBe('1080');
    expect(targetFor('shorts', s)).toBe('480');
    expect(targetFor('embed', s)).toBe('1080');
    expect(targetFor('embed', quality({ embeds: 'auto' }))).toBe('auto');
  });
  it('a choice carries over in a playlist only with an own playlist setting', () => {
    expect(playlistKeepsChoice(quality())).toBe(false);
    expect(playlistKeepsChoice(quality({ playlist: '1080' }))).toBe(true);
  });
});

describe('heightForArea', () => {
  const hd = { width: 1920, height: 1080 };
  it('fits the video into the area, in device pixels', () => {
    expect(heightForArea({ width: 1280, height: 720 }, hd, 1)).toBe(720);
    expect(heightForArea({ width: 1280, height: 720 }, hd, 1.5)).toBe(1080);
    expect(heightForArea({ width: 2560, height: 1440 }, hd, 1)).toBe(1440);
    expect(heightForArea({ width: 3840, height: 2160 }, hd, 1)).toBe(2160);
  });
  it('rounds up to the next quality, allowing a little upscaling', () => {
    expect(heightForArea({ width: 854, height: 480 }, hd, 1)).toBe(480);
    // 760 px: 720p is stretched by 5 %, close enough.
    expect(heightForArea({ width: 1351, height: 760 }, hd, 1)).toBe(720);
    expect(heightForArea({ width: 1600, height: 900 }, hd, 1)).toBe(1080);
  });
  it('a wide area is limited by its height, a tall one by its width', () => {
    expect(heightForArea({ width: 3000, height: 720 }, hd, 1)).toBe(720);
    expect(heightForArea({ width: 1280, height: 3000 }, hd, 1)).toBe(720);
  });
  it('names qualities like YouTube: by a 16:9 frame, also for wide and portrait videos', () => {
    // A 2.4:1 film 1920 px wide is "1080p".
    expect(heightForArea({ width: 1920, height: 1080 }, { width: 1920, height: 800 }, 1)).toBe(1080);
    // A Short shown 1080 px tall is only 608 px wide: 720p.
    expect(heightForArea({ width: 608, height: 1080 }, { width: 1080, height: 1920 }, 1)).toBe(720);
  });
  it('assumes 16:9 without the video size, and caps at 4320p', () => {
    expect(heightForArea({ width: 1920, height: 1080 }, null, 1)).toBe(1080);
    expect(heightForArea({ width: 1920, height: 1080 }, { width: 0, height: 0 }, 1)).toBe(1080);
    expect(heightForArea({ width: 20000, height: 20000 }, hd, 1)).toBe(4320);
  });
});

describe('qualityOptions', () => {
  it('playable qualities, highest first, without "auto" and unknown ones', () => {
    const data = [
      { quality: 'medium', qualityLabel: '360p' },
      { quality: 'hd1080', qualityLabel: '1080p60' },
      { quality: 'hd720', qualityLabel: '720p60', isPlayable: false },
      { quality: 'weird', qualityLabel: '?' },
    ];
    expect(qualityOptions(data, [], true)).toEqual([
      { quality: 'hd1080', label: '1080p60', height: 1080 },
      { quality: 'medium', label: '360p', height: 360 },
    ]);
  });
  it('falls back to the quality levels without data', () => {
    expect(qualityOptions([], ['hd720', 'large', 'auto'], true).map((o) => [o.quality, o.label])).toEqual([
      ['hd720', '720p'],
      ['large', '480p'],
    ]);
  });
  it('one option per quality: the Premium version only when preferred', () => {
    const data = [
      { quality: 'hd1080', qualityLabel: '1080p Premium', formatId: '356' },
      { quality: 'hd1080', qualityLabel: '1080p' },
      { quality: 'hd720', qualityLabel: '720p' },
    ];
    expect(qualityOptions(data, [], true)[0]).toEqual({ quality: 'hd1080', label: '1080p Premium', height: 1080, formatId: '356' });
    expect(qualityOptions(data, [], false)[0]).toEqual({ quality: 'hd1080', label: '1080p', height: 1080 });
    expect(qualityOptions([...data].reverse(), [], true)[0]!.label).toBe('1080p Premium');
    expect(qualityOptions(data, [], true)).toHaveLength(2);
  });
  it('a Premium version that is not playable (no Premium) leaves the regular one', () => {
    const data = [
      { quality: 'hd1080', qualityLabel: '1080p Premium', isPlayable: false },
      { quality: 'hd1080', qualityLabel: '1080p' },
    ];
    expect(qualityOptions(data, [], true)[0]!.label).toBe('1080p');
  });
});

describe('pickOption', () => {
  it('the wanted quality, else the next lower one, else the lowest there is', () => {
    expect(pickOption(OPTIONS, 720)!.quality).toBe('hd720');
    expect(pickOption(OPTIONS, 2160)!.quality).toBe('hd1080');
    expect(pickOption(OPTIONS, 1000)!.quality).toBe('hd720');
    expect(pickOption(OPTIONS, 144)!.quality).toBe('medium');
    expect(pickOption([], 720)).toBeNull();
  });
});

describe('stepOption', () => {
  it('one quality up or down, staying at the ends', () => {
    expect(stepOption(OPTIONS, 720, 1)!.quality).toBe('hd1080');
    expect(stepOption(OPTIONS, 720, -1)!.quality).toBe('large');
    expect(stepOption(OPTIONS, 1080, 1)!.quality).toBe('hd1080');
    expect(stepOption(OPTIONS, 360, -1)!.quality).toBe('medium');
  });
  it('from a quality the video doesn\'t have, to the neighbor in that direction', () => {
    expect(stepOption(OPTIONS, 600, 1)!.quality).toBe('hd720');
    expect(stepOption(OPTIONS, 600, -1)!.quality).toBe('large');
    expect(stepOption(OPTIONS, 0, 1)!.quality).toBe('medium');
    expect(stepOption([], 720, 1)).toBeNull();
  });
});

describe('codec preference', () => {
  it('blocks AV1, or everything but H.264', () => {
    expect(blockedTypes('auto')).toBeNull();
    const noAv1 = blockedTypes('noAv1')!;
    expect(noAv1.test('video/mp4; codecs="av01.0.05M.08"')).toBe(true);
    expect(noAv1.test('video/webm; codecs="vp9"')).toBe(false);
    expect(noAv1.test('video/webm; codecs="vp09.00.51.08"')).toBe(false);
    const h264 = blockedTypes('h264')!;
    for (const type of ['video/webm; codecs="vp9"', 'video/webm; codecs="vp09.00.51.08"', 'video/mp4; codecs="av01.0.05M.08"', 'audio/webm; codecs="opus"', 'video/webm; codecs="vp8"']) {
      expect(h264.test(type), type).toBe(true);
    }
    expect(h264.test('video/mp4; codecs="avc1.4d401f"')).toBe(false);
    expect(h264.test('audio/mp4; codecs="mp4a.40.2"')).toBe(false);
  });

  it('the page\'s format checks report blocked types as unsupported and pass the rest on', async () => {
    class FakeMediaSource {
      static isTypeSupported = (_t: string) => true;
    }
    class FakeMediaElement {
      canPlayType(_t: string) {
        return 'probably';
      }
    }
    const decodingInfo = (_c: MediaDecodingConfiguration) => Promise.resolve({ supported: true, smooth: true, powerEfficient: true });
    const win = {
      MediaSource: FakeMediaSource,
      HTMLMediaElement: FakeMediaElement,
      navigator: { mediaCapabilities: { decodingInfo } },
    } as unknown as Window & typeof globalThis;
    installCodecFilter('noAv1', win);
    expect(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"')).toBe(false);
    expect(win.MediaSource.isTypeSupported('video/webm; codecs="vp9"')).toBe(true);
    const media = new (win.HTMLMediaElement as unknown as typeof FakeMediaElement)();
    expect(media.canPlayType('video/mp4; codecs="av01"')).toBe('');
    expect(media.canPlayType('video/webm; codecs="vp9"')).toBe('probably');
    const caps = win.navigator.mediaCapabilities;
    expect((await caps.decodingInfo({ type: 'media-source', video: { contentType: 'video/mp4; codecs="av01"' } } as MediaDecodingConfiguration)).supported).toBe(false);
    expect((await caps.decodingInfo({ type: 'media-source', video: { contentType: 'video/webm; codecs="vp9"' } } as MediaDecodingConfiguration)).supported).toBe(true);
  });

  it('"auto" leaves the page alone', () => {
    const isTypeSupported = () => true;
    const win = { MediaSource: { isTypeSupported } } as unknown as Window & typeof globalThis;
    installCodecFilter('auto', win);
    expect(win.MediaSource.isTypeSupported).toBe(isTypeSupported);
  });

  it('the registered script follows the settings: none while off or automatic, embedded players only while on', () => {
    const s = (q: Partial<typeof DEFAULT_SETTINGS.quality>, embeds = false) =>
      normalizeSettings({ quality: q, player: { embeds } });
    expect(codecScript(s({}))).toBeNull();
    expect(codecScript(s({ codec: 'h264', enabled: false }))).toBeNull();
    expect(codecScript(s({ codec: 'h264' }))).toEqual({ file: 'codec-h264.js', embeds: false });
    expect(codecScript(s({ codec: 'noAv1' }, true))).toEqual({ file: 'codec-no-av1.js', embeds: true });
  });
});
