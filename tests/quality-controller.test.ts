import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { qualityFeature } from '@/features/quality';
import type { HotkeyDispatcher } from '@/shared/hotkeys/dispatcher';
import { setLanguage } from '@/shared/i18n';
import { handleQuickRequest } from '@/shared/quick-controls';
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings/schema';

/*
 * The quality controller against a fake YouTube player: the methods of YouTube's player API on
 * the player element, with a quality YouTube "plays" right away. Timers are fake: the controller
 * checks every second, hotkeys take effect a second after the last press.
 */

const LABELS: Record<string, string> = {
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p60',
  hd720: '720p60',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};
const ALL = ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
const UP_TO_1080 = ALL.slice(2);

interface QualityEntry {
  quality: string;
  qualityLabel: string;
  isPlayable?: boolean;
  formatId?: string;
}

class FakePlayer {
  readonly el: HTMLElement;
  /** The quality YouTube was told to play; YouTube itself resets it to auto for every video. */
  preferred = 'auto';
  videoId = 'video1';
  data: QualityEntry[];
  /** Every `setPlaybackQualityRange` call. */
  calls: [string, string, string?][] = [];
  rect = { width: 1280, height: 720 };

  constructor(id = 'movie_player', qualities = UP_TO_1080) {
    document.body.innerHTML = `<div id="${id}" class="html5-video-player"><video class="html5-main-video"></video>
      <div class="ytp-quality-menu"><div class="ytp-menuitem"></div></div></div>`;
    this.el = document.querySelector<HTMLElement>('.html5-video-player')!;
    this.data = qualities.map((q) => ({ quality: q, qualityLabel: LABELS[q]! }));
    this.setVideoSize(1920, 1080);
    // Visible: happy-dom has no layout.
    this.el.getClientRects = () => [this.domRect()] as unknown as DOMRectList;
    this.el.getBoundingClientRect = () => this.domRect();
    Object.assign(this.el, {
      getAvailableQualityData: () => this.data,
      getAvailableQualityLevels: () => [...this.data.map((d) => d.quality), 'auto'],
      getPreferredQuality: () => this.preferred,
      getPlaybackQuality: () => (this.preferred === 'auto' ? 'hd720' : this.preferred),
      getPlaybackQualityLabel: () => LABELS[this.preferred] ?? '720p60',
      getVideoData: () => ({ video_id: this.videoId }),
      setPlaybackQualityRange: (min: string, max: string, formatId?: string) => {
        this.calls.push(formatId === undefined ? [min, max] : [min, max, formatId]);
        this.preferred = min;
      },
    });
  }

  private domRect(): DOMRect {
    const { width, height } = this.rect;
    return { x: 0, y: 0, left: 0, top: 0, width, height, right: width, bottom: height, toJSON: () => ({}) } as DOMRect;
  }

  setVideoSize(width: number, height: number): void {
    const video = this.el.querySelector('video')!;
    Object.defineProperty(video, 'videoWidth', { value: width, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: height, configurable: true });
  }

  /** The player loads the next video: YouTube resets the quality. */
  nextVideo(id: string): void {
    this.videoId = id;
    this.preferred = 'auto';
  }

  /** The visible toast's text, or null. */
  toast(): string | null {
    const t = [...this.el.querySelectorAll<HTMLElement>('.controlsplus-toast')].find((x) => !x.hidden);
    return t?.querySelector('.controlsplus-toast-text')?.textContent ?? null;
  }

  /** The user picks a quality in YouTube's gear menu; YouTube sets it. */
  pickInMenu(quality: string): void {
    this.el.querySelector('.ytp-menuitem')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    this.preferred = quality;
  }
}

/** Sets a property of the page's window, also where the global object is another one. */
function setGlobal(name: string, value: unknown): void {
  for (const target of new Set<object>([window, globalThis])) Object.defineProperty(target, name, { value, configurable: true, writable: true });
}
const setScreen = (width: number, height: number, dpr: number) => {
  setGlobal('screen', { width, height });
  setGlobal('devicePixelRatio', dpr);
};

let player: FakePlayer;
let settings: Settings;
let listeners: ((s: Settings) => void)[];
let keys: Record<string, () => void>;
let controller: AbortController;

function start(quality: Partial<Settings['quality']> = {}, url = '/watch?v=video1'): void {
  history.replaceState(null, '', url);
  settings = { ...DEFAULT_SETTINGS, quality: { ...DEFAULT_SETTINGS.quality, ...quality } };
  const hotkeys = { registerAll: (_: AbortSignal, h: Record<string, () => void>) => Object.assign(keys, h) };
  qualityFeature.start({
    get settings() {
      return settings;
    },
    hotkeys: hotkeys as unknown as HotkeyDispatcher,
    signal: controller.signal,
    onSettingsChange: (l) => listeners.push(l),
  });
}

/** Changes the settings like the settings page does. */
function change(quality: Partial<Settings['quality']>): void {
  settings = { ...settings, quality: { ...settings.quality, ...quality } };
  for (const l of listeners) l(settings);
}

const tick = (ms = 1000) => vi.advanceTimersByTime(ms);
const set = () => player.calls.map((c) => c[0]);
const quick = (command?: string, value?: unknown) =>
  handleQuickRequest(command ? { feature: 'quality', command, value } : {}).then((s) => s.features.quality as { options: { quality: string; label: string }[]; playing: string; chosen: string | null });

beforeEach(() => {
  vi.useFakeTimers();
  setLanguage('en');
  setScreen(1920, 1080, 1);
  listeners = [];
  keys = {};
  controller = new AbortController();
  player = new FakePlayer();
});

afterEach(() => {
  controller.abort();
  vi.useRealTimers();
  history.replaceState(null, '', '/');
});

describe('quality controller: default quality', () => {
  it('a fixed quality is set when the video starts', () => {
    start({ normal: '480' });
    expect(player.calls).toEqual([['large', 'large']]);
  });

  it('missing quality: the next lower one', () => {
    player.data = player.data.filter((d) => d.quality !== 'hd720');
    start({ normal: '720' });
    expect(player.preferred).toBe('large');
  });

  it('below every quality: the lowest; above every quality: the highest', () => {
    player.data = player.data.filter((d) => d.quality !== 'tiny');
    start({ normal: '144' });
    expect(player.preferred).toBe('small');
    change({ normal: '4320' });
    expect(player.preferred).toBe('hd1080');
  });

  it('unplayable qualities are skipped', () => {
    player.data.find((d) => d.quality === 'hd1080')!.isPlayable = false;
    start({ normal: '1080' });
    expect(player.preferred).toBe('hd720');
  });

  it('auto leaves the quality to YouTube', () => {
    start({ normal: 'auto' });
    player.preferred = 'medium';
    tick(5000);
    expect(player.calls).toEqual([]);
  });

  it('waits until the player knows its qualities', () => {
    const data = player.data;
    player.data = [];
    start({ normal: '480' });
    tick(3000);
    expect(player.calls).toEqual([]);
    player.data = data;
    tick();
    expect(player.preferred).toBe('large');
  });

  it('a settings change applies right away', () => {
    start({ normal: '480' });
    change({ normal: '720' });
    expect(player.preferred).toBe('hd720');
  });

  it('"keep the quality": set again when YouTube changes it', () => {
    start({ normal: '480' });
    player.preferred = 'medium';
    tick();
    expect(player.preferred).toBe('large');
    player.preferred = 'auto';
    tick();
    expect(player.preferred).toBe('large');
  });

  it('"keep" off: set once per video, then left alone', () => {
    start({ normal: '480', hold: false });
    tick();
    player.preferred = 'medium';
    tick(5000);
    expect(player.preferred).toBe('medium');
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('large');
    tick();
    player.preferred = 'small';
    tick(3000);
    expect(player.preferred).toBe('small');
    expect(set()).toEqual(['large', 'large']);
  });

  it('nothing happens during an ad', () => {
    start({ normal: '480' });
    player.el.classList.add('ad-showing');
    player.preferred = 'medium';
    tick(3000);
    expect(player.preferred).toBe('medium');
    player.el.classList.remove('ad-showing');
    tick();
    expect(player.preferred).toBe('large');
  });

  it('the next video starts at the default again', () => {
    start({ normal: '480' });
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('large');
  });

  it('stopped (switched off): the quality is left alone', () => {
    start({ normal: '480' });
    controller.abort();
    player.preferred = 'medium';
    tick(3000);
    expect(player.preferred).toBe('medium');
    expect(qualityFeature.isEnabled({ ...DEFAULT_SETTINGS, quality: { ...DEFAULT_SETTINGS.quality, enabled: false } })).toBe(false);
  });

  it('players other than the main one (e.g. previews on the home page) are left alone', () => {
    player = new FakePlayer('inline-preview-player');
    start({ normal: '480' }, '/');
    tick(3000);
    expect(player.calls).toEqual([]);
  });
});

describe('quality controller: Premium', () => {
  beforeEach(() => {
    player.data.splice(1, 0, { quality: 'hd1080', qualityLabel: '1080p Premium', formatId: '616' });
  });

  it('preferred: the Premium version of a quality, with its format id', () => {
    start({ normal: '1080' });
    expect(player.calls).toEqual([['hd1080', 'hd1080', '616']]);
  });

  it('not preferred: the regular version', () => {
    start({ normal: '1080', preferPremium: false });
    expect(player.calls).toEqual([['hd1080', 'hd1080']]);
  });

  it('no Premium version: the regular one, also when preferred', () => {
    start({ normal: '720' });
    expect(player.calls).toEqual([['hd720', 'hd720']]);
  });
});

describe('quality controller: from the player size', () => {
  it('the quality that fills the player, in device pixels', () => {
    player.rect = { width: 640, height: 360 };
    start({ normal: 'player' });
    expect(player.preferred).toBe('medium');
  });

  it('goes up with the player (theater mode, fullscreen), never down within a video', () => {
    player.rect = { width: 640, height: 360 };
    start({ normal: 'player' });
    player.rect = { width: 1920, height: 1080 };
    tick();
    expect(player.preferred).toBe('hd1080');
    player.rect = { width: 640, height: 360 };
    tick(3000);
    expect(player.preferred).toBe('hd1080');
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('medium');
  });

  it('display scaling and page zoom: the player\'s real size counts', () => {
    // 640 × 360 CSS pixels at 200 %: 1280 × 720 on the screen.
    player.rect = { width: 640, height: 360 };
    setScreen(1920, 1080, 2);
    start({ normal: 'player' });
    expect(player.preferred).toBe('hd720');
    // Zoomed out to 80 %: the page lays the player out larger in CSS pixels, the same on the screen.
    player.nextVideo('video2');
    player.rect = { width: 1600, height: 900 };
    setScreen(2400, 1350, 0.8);
    tick();
    expect(player.preferred).toBe('hd720');
  });

  it('a portrait video fitted into a wide player needs less', () => {
    player.setVideoSize(1080, 1920);
    player.rect = { width: 1280, height: 720 };
    start({ normal: 'player' });
    // 405 × 720 shown: YouTube calls 1080 × 1920 "1080p", so this is "405p".
    expect(player.preferred).toBe('large');
  });
});

describe('quality controller: from the screen resolution', () => {
  beforeEach(() => {
    player = new FakePlayer('movie_player', ALL);
    player.rect = { width: 640, height: 360 };
  });

  it('the screen\'s resolution, whatever the player\'s size', () => {
    start({ normal: 'screen' });
    expect(player.preferred).toBe('hd1080');
  });

  it('in real pixels: display scaling doesn\'t change it', () => {
    // A 4K screen at 150 % scaling reports 2560 × 1440 CSS pixels.
    setScreen(2560, 1440, 1.5);
    start({ normal: 'screen' });
    expect(player.preferred).toBe('hd2160');
    // The same screen at 100 %.
    setScreen(3840, 2160, 1);
    tick(2000);
    expect(set()).toEqual(['hd2160']);
  });

  it('follows the window to another screen, up and down', () => {
    start({ normal: 'screen' });
    expect(player.preferred).toBe('hd1080');
    setScreen(1920, 1080, 2);
    tick();
    expect(player.preferred).toBe('hd2160');
    setScreen(1280, 720, 1);
    tick();
    expect(player.preferred).toBe('hd720');
  });
});

describe('quality controller: own settings for playlists, Shorts and embedded players', () => {
  it('"same as default" follows the default', () => {
    start({ normal: '480' }, '/watch?v=video1&list=PL1');
    expect(player.preferred).toBe('large');
  });

  it('playlists: their own setting where there is a list', () => {
    start({ normal: '480', playlist: '240' }, '/watch?v=video1&list=PL1');
    expect(player.preferred).toBe('small');
  });

  it('Shorts: the Shorts player uses the Shorts setting', () => {
    player = new FakePlayer('shorts-player');
    start({ normal: '480', shorts: '360' }, '/shorts/video1');
    expect(player.preferred).toBe('medium');
  });

  it('embedded players: the setting for embedded players', () => {
    player = new FakePlayer('player');
    start({ normal: '480', embeds: '144' }, '/embed/video1');
    expect(player.preferred).toBe('tiny');
  });

  it('own setting "auto" leaves it to YouTube while the default is fixed', () => {
    start({ normal: '1080', playlist: 'auto' }, '/watch?v=video1&list=PL1');
    tick(3000);
    expect(player.calls).toEqual([]);
  });
});

describe('quality controller: hotkeys', () => {
  it('N and B: a toast right away, the quality a second after the last press', () => {
    start({ normal: '480' });
    keys['quality.increase']!();
    expect(player.toast()).toBe('720p60');
    tick(500);
    keys['quality.increase']!();
    expect(player.toast()).toBe('1080p60');
    tick(900);
    expect(player.preferred).toBe('large');
    tick(100);
    expect(player.preferred).toBe('hd1080');
    // One switch for both presses.
    expect(set()).toEqual(['large', 'hd1080']);
    keys['quality.decrease']!();
    tick(1000);
    expect(player.preferred).toBe('hd720');
  });

  it('the choice is kept for the video, the next one gets the default', () => {
    start({ normal: '480' });
    keys['quality.decrease']!();
    tick(1000);
    expect(player.preferred).toBe('medium');
    tick(5000);
    expect(player.preferred).toBe('medium');
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('large');
  });

  it('stays at the highest quality', () => {
    start({ normal: '1080' });
    keys['quality.increase']!();
    expect(player.toast()).toBe('1080p60');
  });

  it('stays at the lowest quality', () => {
    start({ normal: '144' });
    keys['quality.decrease']!();
    expect(player.toast()).toBe('144p');
  });

  it('steps from the quality set, also while YouTube still loads it', () => {
    start({ normal: '480' });
    Object.assign(player.el, { getPlaybackQuality: () => 'unknown' });
    keys['quality.increase']!();
    expect(player.toast()).toBe('720p60');
  });

  it('a new video drops a step still waiting', () => {
    start({ normal: '480' });
    keys['quality.increase']!();
    player.nextVideo('video2');
    tick(2000);
    expect(player.preferred).toBe('large');
    expect(set()).not.toContain('hd720');
  });

  it('V: back to the default, with its toast', () => {
    start({ normal: '480' });
    keys['quality.increase']!();
    tick(1000);
    keys['quality.default']!();
    expect(player.preferred).toBe('large');
    expect(player.toast()).toBe('480p');
  });

  it('V with "auto" as default: gives the quality back to YouTube', () => {
    start({ normal: 'auto' });
    keys['quality.increase']!();
    tick(1000);
    expect(player.preferred).not.toBe('auto');
    keys['quality.default']!();
    expect(player.preferred).toBe('auto');
    expect(player.toast()).toBe('Auto');
  });
});

describe('quality controller: YouTube\'s quality menu', () => {
  it('a pick is kept for the video, not set back to the default', () => {
    start({ normal: '480' });
    player.pickInMenu('hd1080');
    tick(300);
    tick(5000);
    expect(player.preferred).toBe('hd1080');
    expect(set()).toEqual(['large']);
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('large');
  });
});

describe('quality controller: playlists keep a choice', () => {
  it('with an own setting: a choice carries over to the next videos of the list', () => {
    start({ normal: '480', playlist: '360' }, '/watch?v=video1&list=PL1');
    keys['quality.increase']!();
    tick(1000);
    expect(player.preferred).toBe('large');
    history.replaceState(null, '', '/watch?v=video2&list=PL1');
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('large');
    // Another playlist: its default again.
    history.replaceState(null, '', '/watch?v=video3&list=PL2');
    player.nextVideo('video3');
    tick();
    expect(player.preferred).toBe('medium');
  });

  it('a menu pick carries over too', () => {
    start({ normal: '480', playlist: '360' }, '/watch?v=video1&list=PL1');
    player.pickInMenu('hd720');
    tick(300);
    history.replaceState(null, '', '/watch?v=video2&list=PL1');
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('hd720');
  });

  it('"same as default": like other videos, the next one gets the default', () => {
    start({ normal: '480' }, '/watch?v=video1&list=PL1');
    keys['quality.increase']!();
    tick(1000);
    history.replaceState(null, '', '/watch?v=video2&list=PL1');
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('large');
  });

  it('leaving the playlist: the default for videos', () => {
    start({ normal: '240', playlist: '360' }, '/watch?v=video1&list=PL1');
    keys['quality.increase']!();
    tick(1000);
    expect(player.preferred).toBe('large');
    history.replaceState(null, '', '/watch?v=video2');
    player.nextVideo('video2');
    tick();
    expect(player.preferred).toBe('small');
  });
});

describe('quality controller: popup', () => {
  it('state: the qualities, the one playing and the choice', async () => {
    start({ normal: '480' });
    const st = await quick();
    expect(st.options.map((o) => o.label)).toEqual(['1080p60', '720p60', '480p', '360p', '240p', '144p']);
    expect(st.playing).toBe('480p');
    expect(st.chosen).toBeNull();
  });

  it('set: a quality or auto for this video; default: back to the default', async () => {
    start({ normal: '480' });
    let st = await quick('set', 'medium');
    expect(player.preferred).toBe('medium');
    expect(st.chosen).toBe('medium');
    st = await quick('set', 'auto');
    expect(player.preferred).toBe('auto');
    tick(3000);
    expect(player.preferred).toBe('auto');
    st = await quick('default');
    expect(player.preferred).toBe('large');
    expect(st.chosen).toBeNull();
    // No toast for the popup.
    expect(player.toast()).toBeNull();
  });

  it('shows a hotkey step still waiting as the choice', async () => {
    start({ normal: '480' });
    keys['quality.increase']!();
    expect((await quick()).chosen).toBe('hd720');
  });
});
