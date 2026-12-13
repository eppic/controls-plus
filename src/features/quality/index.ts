import { t } from '@/shared/i18n';
import { currentPlaylistId, currentVideoKey, getActivePlayer, isMainVideo, videoOf } from '@/shared/player/player';
import { notifyQuickChanged, registerQuickControls } from '@/shared/quick-controls';
import { showToast } from '@/shared/ui/toast';
import type { Feature, FeatureContext } from '../types';
import { qualityInfo } from './info';
import {
  AUTO,
  QUALITY_HEIGHTS,
  type PlayerKind,
  type QualityOption,
  type QualityQuickState,
  heightForArea,
  pickOption,
  playlistKeepsChoice,
  stepOption,
  targetFor,
} from './logic';
import { availableQualities, playerVideoId, playingLabel, playingQuality, preferredQuality, setQuality } from './youtube';

/**
 * How often the quality is checked. YouTube resets it for every new video, after ads and in
 * new players; checking regularly covers all of them.
 */
const CHECK_INTERVAL_MS = 1000;
/** Hotkey steps take effect once no further step follows for this long, so quick presses switch (and buffer) only once. */
const HOTKEY_DELAY_MS = 1000;
/** A pick in YouTube's quality menu is read back after this long. */
const MENU_PICK_DELAY_MS = 300;
const QUALITY_MENU_ITEM = '.ytp-quality-menu .ytp-menuitem';

export const qualityFeature: Feature = {
  info: qualityInfo,
  isEnabled: (s) => s.quality.enabled,
  start: (ctx) => new QualityController(ctx).start(),
};

const isEmbedPage = () => location.pathname.startsWith('/embed/');

/** The player whose quality we set: the watch page's, the Shorts player or an embedded player; not previews. */
function mainPlayer(): HTMLElement | null {
  const player = getActivePlayer();
  return player && (player.id === 'movie_player' || player.id === 'shorts-player' || isEmbedPage()) ? player : null;
}

function playerKind(player: HTMLElement): PlayerKind {
  if (isEmbedPage()) return 'embed';
  if (player.id === 'shorts-player') return 'shorts';
  return currentPlaylistId() ? 'playlist' : 'normal';
}

/** A quality the user chose (a quality's name or `auto`); it ends with the video, or with the playlist. */
interface Choice {
  quality: string;
  playlistId: string | null;
}

class QualityController {
  private videoKey: string | null = null;
  private choice: Choice | null = null;
  /** Highest quality computed from the player's size for this video: it only goes up. */
  private sizeHeight = 0;
  /** With `hold` off: the quality YouTube took for this video; it is not set again. */
  private settled: string | null = null;
  /** A hotkey's quality, waiting for further presses. */
  private pending: QualityOption | null = null;
  private pendingTimer = 0;
  /** The user picks in YouTube's quality menu: leave it alone until the pick is read back. */
  private menuPick = false;

  constructor(private readonly ctx: FeatureContext) {}

  private get settings() {
    return this.ctx.settings.quality;
  }

  start(): void {
    const { signal, hotkeys } = this.ctx;
    const capture = { capture: true, signal };

    const timer = window.setInterval(() => this.check(), CHECK_INTERVAL_MS);
    signal.addEventListener('abort', () => {
      clearInterval(timer);
      clearTimeout(this.pendingTimer);
    });
    document.addEventListener('loadedmetadata', (e) => isMainVideo(e.target) && this.check(), capture);
    document.addEventListener('yt-navigate-finish', () => this.check(), { signal });
    // The video's size changes with the quality: an open popup shows the new one.
    document.addEventListener('resize', (e) => isMainVideo(e.target) && notifyQuickChanged(), capture);

    // A pick in YouTube's own quality menu is the user's choice. Before YouTube handles it.
    const onMenuPick = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
      if (!(e.target instanceof Element) || !e.target.closest(QUALITY_MENU_ITEM)) return;
      this.menuPick = true;
      window.setTimeout(() => this.adoptMenuPick(), MENU_PICK_DELAY_MS);
    };
    window.addEventListener('click', onMenuPick, capture);
    window.addEventListener('keydown', onMenuPick, capture);

    hotkeys.registerAll(signal, {
      'quality.increase': () => this.step(1),
      'quality.decrease': () => this.step(-1),
      'quality.default': () => this.resetToDefault(true),
    });
    registerQuickControls(
      qualityInfo.id,
      {
        state: () => this.quickState(),
        run: (command, value) => {
          if (command === 'set' && typeof value === 'string') this.choose(value);
          else if (command === 'default') this.resetToDefault(false);
        },
      },
      signal,
    );

    this.ctx.onSettingsChange(() => {
      this.sizeHeight = 0;
      this.settled = null;
      this.check();
    });
    this.check();
  }

  /** Sets the wanted quality where YouTube plays another one (with `hold` off only until it took it once). */
  private check(): void {
    const player = mainPlayer();
    if (!player || player.classList.contains('ad-showing')) return;
    this.followVideo(player);
    if (this.pending || this.menuPick) return;
    const want = this.wanted(player);
    if (!want) return;
    const quality = want === AUTO ? AUTO : want.quality;
    const mark = want === AUTO ? AUTO : `${want.quality}|${want.formatId ?? ''}`;
    if (!this.settings.hold && this.settled === mark) return;
    if (preferredQuality(player) === quality) {
      this.settled = mark;
      return;
    }
    setQuality(player, quality, want === AUTO ? undefined : want.formatId);
    notifyQuickChanged();
  }

  /** A new video starts with the default, unless a choice carries over in the playlist. */
  private followVideo(player: HTMLElement): void {
    // The player's own id: the page's address changes before the player loads the video.
    const key = playerVideoId(player) ?? currentVideoKey();
    if (key === this.videoKey) return;
    this.videoKey = key;
    this.sizeHeight = 0;
    this.settled = null;
    this.cancelPending();
    const c = this.choice;
    const playlistId = currentPlaylistId();
    const keep = c && playerKind(player) === 'playlist' && playlistKeepsChoice(this.settings) && c.playlistId === playlistId;
    if (!keep) this.choice = null;
    notifyQuickChanged();
  }

  /** The quality to play: the user's choice or the default; null leaves it to YouTube. */
  private wanted(player: HTMLElement): QualityOption | typeof AUTO | null {
    const options = availableQualities(player, this.settings.preferPremium);
    if (!options.length) return null;
    const chosen = this.choice?.quality;
    if (chosen === AUTO) return AUTO;
    if (chosen) return options.find((o) => o.quality === chosen) ?? pickOption(options, QUALITY_HEIGHTS[chosen] ?? 0);
    const height = this.defaultHeight(player);
    return height === null ? null : pickOption(options, height);
  }

  /** The default quality's height for this player; null for YouTube's own choice. */
  private defaultHeight(player: HTMLElement): number | null {
    const target = targetFor(playerKind(player), this.settings);
    if (target === 'auto') return null;
    if (target !== 'screen' && target !== 'player') return Number(target);
    const video = videoOf(player);
    const size = video?.videoWidth ? { width: video.videoWidth, height: video.videoHeight } : null;
    // Both in CSS pixels; times the device pixel ratio (display scaling and page zoom) they are the screen's real pixels.
    // The screen the window is on now: moving it to another screen switches, up or down.
    if (target === 'screen') return heightForArea({ width: screen.width, height: screen.height }, size, devicePixelRatio);
    // Only up: leaving fullscreen or the theater mode doesn't switch (and buffer) again.
    this.sizeHeight = Math.max(this.sizeHeight, heightForArea(player.getBoundingClientRect(), size, devicePixelRatio));
    return this.sizeHeight;
  }

  /** The user's choice for this video (and the playlist, see `followVideo`). */
  private choose(quality: string): void {
    this.cancelPending();
    this.choice = { quality, playlistId: currentPlaylistId() };
    this.settled = null;
    this.check();
  }

  private adoptMenuPick(): void {
    this.menuPick = false;
    const player = mainPlayer();
    const quality = player && preferredQuality(player);
    if (!quality) return;
    this.cancelPending();
    this.choice = { quality, playlistId: currentPlaylistId() };
    this.settled = null;
  }

  /** Hotkey: one quality up or down, set once no further press follows (see HOTKEY_DELAY_MS). */
  private step(direction: number): void {
    const player = mainPlayer();
    if (!player) return;
    const options = availableQualities(player, this.settings.preferPremium);
    // From the quality set (the one playing may still be loading, YouTube then reports none), else the one playing.
    const from = this.pending?.height ?? QUALITY_HEIGHTS[preferredQuality(player) ?? ''] ?? QUALITY_HEIGHTS[playingQuality(player) ?? ''] ?? 0;
    const next = stepOption(options, from, direction);
    if (!next) return;
    this.pending = next;
    this.toast(player, next.label);
    clearTimeout(this.pendingTimer);
    this.pendingTimer = window.setTimeout(() => {
      this.pending = null;
      this.choose(next.quality);
    }, HOTKEY_DELAY_MS);
  }

  /** Back to the default quality; a default left to YouTube gives the choice back to it. */
  private resetToDefault(toast: boolean): void {
    this.cancelPending();
    this.choice = null;
    this.sizeHeight = 0;
    this.settled = null;
    const player = mainPlayer();
    if (!player) return;
    if (this.defaultHeight(player) === null) this.choice = { quality: AUTO, playlistId: currentPlaylistId() };
    this.check();
    const want = this.wanted(player);
    if (toast && want) this.toast(player, want === AUTO ? t('qualityAuto') : want.label);
  }

  private cancelPending(): void {
    clearTimeout(this.pendingTimer);
    this.pending = null;
  }

  private toast(player: HTMLElement, text: string): void {
    showToast(player, text, this.ctx.settings.ui);
  }

  private quickState(): QualityQuickState | null {
    const player = mainPlayer();
    if (!player) return null;
    return {
      options: availableQualities(player, this.settings.preferPremium).map(({ quality, label }) => ({ quality, label })),
      playing: playingLabel(player),
      chosen: this.pending?.quality ?? this.choice?.quality ?? null,
    };
  }
}
