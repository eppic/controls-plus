import { shortcutLabel } from '@/shared/hotkeys/bindings';
import { isSentToYouTube } from '@/shared/hotkeys/dispatcher';
import { formatPercent, t } from '@/shared/i18n';
import { onPlayerModifierClick, onPlayerWheel } from '@/shared/input/player-gestures';
import { STEP_HOLD_MS, StepHold } from '@/shared/input/step-hold';
import { ValueMemory, numberIn } from '@/shared/memory';
import { attachToPlayers } from '@/shared/player/attach';
import { currentVideoKey, getActivePlayer, isMainVideo, playerFromNode, videoOf } from '@/shared/player/player';
import { notifyQuickChanged, registerQuickControls } from '@/shared/quick-controls';
import { onSystemMotionChange, reduceMotion } from '@/shared/ui/motion';
import { hideToast, showToast } from '@/shared/ui/toast';
import type { Feature, FeatureContext } from '../types';
import { audioEffects } from './audio';
import { BADGES_CLASS, MUTE_BUTTON, VOLUME_AREA, createBadges, onMonoClick, placeBadges, updateBadges } from './badges';
import { volumeInfo } from './info';
import {
  FULL_VOLUME,
  MAX_STORED_VOLUME,
  clampVolume,
  clickTarget,
  defaultVolume,
  maxVolume,
  splitVolume,
  stepVolume,
  volumeForNewVideo,
  type VolumeQuickState,
} from './logic';
import { type PlayerVolume, persistVolume, readVolume, writeVolume } from './youtube';

const TOAST_ANCHOR = `${VOLUME_AREA} ${MUTE_BUTTON}`;
/** Click action; its hotkey is shown in the toast. */
const CLICK_ACTION = 'volume.toggle';
const PERSIST_DELAY_MS = 300;
/** A volume change this soon after user input counts as the user's (e.g. YouTube's slider). */
const USER_INPUT_WINDOW_MS = 1000;

export const volumeFeature: Feature = {
  info: volumeInfo,
  isEnabled: (s) => s.volume.enabled,
  start: (ctx) => new VolumeController(ctx).start(),
};

interface SetOptions {
  toast?: boolean;
  player?: HTMLElement;
  /** Unmute if the new volume is above 0 (not for automatic changes like the default). */
  unmute?: boolean;
  /** Toast at the speaker icon (input on the volume control) instead of centered near the top. */
  atControl?: boolean;
}

class VolumeController {
  /** Volume while YouTube's own volume is at 100 %; above 100 while boosted. */
  private boosted = FULL_VOLUME;
  private mono = false;
  private lastNonFull: number | null = null;
  /** Steps up wait at 100 % before going into the boost. */
  private readonly fullHold = new StepHold(FULL_VOLUME, true);
  private videoKey: string | null = null;
  private persistTimer = 0;
  /** Counts effect changes, so a slow start of the audio graph can't undo a later change. */
  private generation = 0;
  private lastUserInput = -Infinity;
  /** Effects the browser did not allow yet (no user interaction); retried on the next one. */
  private pending: { player: HTMLElement; boosted: number; mono: boolean } | null = null;
  private readonly memory = new ValueMemory('controlsplus.volume', 'controlsplus.volume.global', numberIn(0, MAX_STORED_VOLUME));
  /** False until the remembered global volume is loaded. */
  private ready = false;

  constructor(private readonly ctx: FeatureContext) {}

  private get settings() {
    return this.ctx.settings.volume;
  }

  start(): void {
    const { signal, hotkeys } = this.ctx;
    const capture = { capture: true, signal };
    const passive = { capture: true, passive: true, signal };

    onPlayerWheel(signal, {
      hotSelector: VOLUME_AREA,
      modifiers: () => this.settings.wheelModifiers,
      input: () => this.ctx.settings.input,
      // Over the volume control the toast shows there, elsewhere in the video centered.
      onStep: (dir, player, onControl) => this.step(dir, player, onControl),
    });
    onPlayerModifierClick(signal, () => this.settings.wheelModifiers, (player) => this.toggle(player));
    onMonoClick(
      signal,
      () => ({ mono: this.mono, onSpeaker: this.settings.monoOnRightOrMiddleClick }),
      (mono, player) => this.setMono(mono, player, true),
    );

    for (const type of ['pointerdown', 'pointerup', 'keydown'] as const) {
      window.addEventListener(type, (e) => this.onUserInput(e), passive);
    }
    // Dragging YouTube's slider.
    window.addEventListener('pointermove', (e) => e.buttons !== 0 && this.onUserInput(e), passive);

    document.addEventListener('volumechange', (e) => isMainVideo(e.target) && this.onVolumeChange(e.target), capture);
    document.addEventListener('loadedmetadata', (e) => isMainVideo(e.target) && this.checkVideo(e.target), capture);
    document.addEventListener(
      'play',
      (e) => {
        if (!isMainVideo(e.target)) return;
        void audioEffects.resume();
        // An open popup enables mono once the video plays.
        notifyQuickChanged();
      },
      capture,
    );
    document.addEventListener('yt-navigate-finish', () => this.checkVideo(), { signal });

    hotkeys.registerAll(signal, {
      'volume.increase': (e) => this.step(1, undefined, false, e),
      'volume.decrease': (e) => this.step(-1, undefined, false, e),
      'volume.toggle': () => this.toggle(),
      'volume.full': () => this.setVolume(FULL_VOLUME),
      'volume.default': () => this.setVolume(defaultVolume(this.settings)),
      'volume.mono': () => this.setMono(!this.mono),
    });
    registerQuickControls(
      volumeInfo.id,
      {
        state: () => this.quickState(),
        run: (command, value) => {
          if (command === 'step') this.step(value === -1 ? -1 : 1);
          else if (command === 'toggle') this.toggle();
          else if (command === 'mono') return this.setMono(value === true);
        },
      },
      signal,
    );
    const removeBadges = attachToPlayers({
      id: 'volume-badges',
      create: (player) => this.createBadges(player),
      place: placeBadges,
    });

    this.ctx.onSettingsChange(() => {
      // Booster turned off or its maximum lowered: come down into the allowed range.
      const max = maxVolume(this.settings);
      if (this.boosted > max) this.setVolume(max, { toast: false });
      this.updateBadges();
    });
    onSystemMotionChange(() => this.updateBadges(), signal);
    signal.addEventListener('abort', () => {
      removeBadges();
      clearTimeout(this.persistTimer);
      audioEffects.resetAll();
    });

    void this.memory.init(signal).then(() => {
      if (signal.aborted) return;
      this.ready = true;
      this.checkVideo();
    });
  }

  /** The combined volume of a player: YouTube's volume, or the boosted volume at 100 %. */
  private current(player: HTMLElement): PlayerVolume | null {
    const v = readVolume(player);
    if (!v) return null;
    return { volume: v.volume >= FULL_VOLUME ? this.boosted : v.volume, muted: v.muted };
  }

  private quickState(): VolumeQuickState | null {
    const player = getActivePlayer();
    const cur = player && this.current(player);
    const video = player && videoOf(player);
    if (!cur || !video) return null;
    return {
      volume: cur.volume,
      muted: cur.muted,
      max: maxVolume(this.settings),
      mono: this.mono,
      // Before, the page usually had no interaction yet, which Web Audio needs; a click in the popup doesn't count.
      monoAvailable: video.played.length > 0 || !video.paused,
    };
  }

  /** `key`: the hotkey's event; otherwise the step comes from a wheel. */
  private step(direction: number, player = getActivePlayer(), atControl = false, key?: KeyboardEvent): void {
    if (!player) return;
    const cur = this.current(player);
    if (!cur) return;
    // Turning down a muted player keeps it muted.
    if (cur.muted && direction < 0) return this.toast(player, cur, atControl);
    const s = this.settings;
    const next = stepVolume(cur.volume, direction, s.step, maxVolume(s), s.fineSteps);
    const wait = key ? STEP_HOLD_MS.key : STEP_HOLD_MS.wheel;
    if (this.fullHold.blocks(cur.volume, next, performance.now(), wait, key?.repeat)) {
      return this.toast(player, cur, atControl);
    }
    this.setVolume(next, { player, atControl });
  }

  private toggle(player = getActivePlayer(), atControl = false): void {
    if (!player) return;
    const cur = this.current(player);
    const target = cur && clickTarget(cur.volume, this.lastNonFull, this.settings);
    if (target !== null && target !== undefined) this.setVolume(target, { player, atControl });
  }

  private setVolume(
    volume: number,
    { toast = true, player = getActivePlayer() ?? undefined, unmute = true, atControl = false }: SetOptions = {},
  ): void {
    if (!player) return;
    const target = clampVolume(volume, maxVolume(this.settings));
    // Before writing, so the resulting volumechange sees the new state.
    this.boosted = Math.max(target, FULL_VOLUME);
    if (target !== FULL_VOLUME) this.lastNonFull = target;
    this.pending = null;
    writeVolume(player, splitVolume(target).youtube, unmute);
    this.memory.save(target);
    this.persistSoon(player);
    this.applyEffects(player, toast, atControl);
    if (toast) this.toast(player, undefined, atControl);
  }

  /** Resolves once the effects are applied (or refused, see `applyEffects`). */
  private setMono(mono: boolean, player = getActivePlayer(), atControl = false): Promise<void> {
    if (!player) return Promise.resolve();
    this.mono = mono;
    this.pending = null;
    const applied = this.applyEffects(player, true);
    this.toastText(player, t(mono ? 'volumeMono' : 'volumeStereo'), null, atControl);
    return applied;
  }

  /** Routes the player's audio through the booster and mono mix when needed. */
  private applyEffects(player: HTMLElement, toast = false, atControl = false): Promise<void> {
    const generation = ++this.generation;
    const video = videoOf(player);
    const effects = { gain: splitVolume(this.boosted).gain, mono: this.mono };
    if (!video || (!audioEffects.isRouted(video) && effects.gain <= 1 && !effects.mono)) {
      this.updateBadges();
      return Promise.resolve();
    }
    return audioEffects.apply(video, effects).then((ok) => {
      if (generation !== this.generation) return;
      if (!ok) {
        // Not allowed before any interaction with the page: stay unchanged, retry on the next one.
        this.pending = { player, boosted: this.boosted, mono: this.mono };
        this.boosted = FULL_VOLUME;
        this.mono = false;
        if (toast) this.toast(player, undefined, atControl);
      }
      this.updateBadges();
    });
  }

  private onUserInput(e: Event): void {
    if (!e.isTrusted && !isSentToYouTube(e)) return;
    this.lastUserInput = performance.now();
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    const cur = readVolume(pending.player);
    // The user changed the volume meanwhile: drop the boost.
    this.boosted = cur && cur.volume >= FULL_VOLUME ? pending.boosted : FULL_VOLUME;
    this.mono = pending.mono;
    this.applyEffects(pending.player);
  }

  /** Follows changes made with YouTube's own controls. */
  private onVolumeChange(video: HTMLVideoElement): void {
    const player = playerFromNode(video);
    const v = player && readVolume(player);
    if (!player || !v) return;
    if (v.volume < FULL_VOLUME) {
      if (this.boosted > FULL_VOLUME) {
        this.boosted = FULL_VOLUME;
        this.applyEffects(player);
      }
      this.lastNonFull = v.volume;
    }
    // Only the user's changes are remembered, not the volume YouTube sets up for a new video.
    if (performance.now() - this.lastUserInput < USER_INPUT_WINDOW_MS) {
      this.memory.save(v.volume >= FULL_VOLUME ? this.boosted : v.volume);
    }
  }

  /** Applies the new-video rule when the shown video changed; a new video element keeps the effects. */
  private checkVideo(video?: HTMLVideoElement): void {
    if (!this.ready) return;
    const player = video ? playerFromNode(video) : getActivePlayer();
    if (!player) return;
    const key = currentVideoKey();
    if (key !== this.videoKey) {
      this.videoKey = key;
      // Mono is never kept: every new video (also in a playlist) starts in stereo.
      if (this.mono || this.pending?.mono) {
        this.mono = false;
        if (this.pending) this.pending.mono = false;
        this.applyEffects(player);
      }
      const start = volumeForNewVideo({ tab: this.memory.readTab(), global: this.memory.global }, this.settings);
      if (start !== null) return this.setVolume(start, { toast: false, player, unmute: false });
    }
    const v = videoOf(player);
    if (v && !audioEffects.isRouted(v) && (this.boosted > FULL_VOLUME || this.mono)) this.applyEffects(player);
  }

  private persistSoon(player: HTMLElement): void {
    clearTimeout(this.persistTimer);
    this.persistTimer = window.setTimeout(() => {
      const v = readVolume(player);
      if (v) persistVolume(v);
    }, PERSIST_DELAY_MS);
  }

  private createBadges(player: HTMLElement): HTMLElement {
    const badges = createBadges(
      {
        onMonoClick: () => this.setMono(false, player, true),
        onMonoHover: (badge, hovering) =>
          hovering
            ? showToast(player, t('volumeMono'), this.ctx.settings.ui, { anchor: badge, persistent: true })
            : hideToast(player),
      },
      this.ctx.signal,
    );
    this.updateBadge(badges, player);
    return badges;
  }

  private updateBadges(): void {
    for (const el of document.querySelectorAll<HTMLElement>(`.${BADGES_CLASS}`)) this.updateBadge(el);
  }

  /** Shows what is actually applied to the player's video. */
  private updateBadge(el: HTMLElement, player = playerFromNode(el)): void {
    const effects = audioEffects.effects(player && videoOf(player));
    updateBadges(el, {
      boosted: effects.gain > 1,
      mono: effects.mono,
      reducedMotion: reduceMotion(this.ctx.settings.ui),
    });
  }

  private toast(player: HTMLElement, v = this.current(player), atControl = false): void {
    if (v) this.toastText(player, v.muted ? t('volumeMuted') : formatPercent(v.volume), shortcutLabel(this.ctx.settings, CLICK_ACTION), atControl);
  }

  /** At the speaker icon for input on the volume control (or with the mouse on it), otherwise centered near the top. */
  private toastText(player: HTMLElement, text: string, shortcut: string | null = null, atControl = false): void {
    const onControl = atControl || player.querySelector(`${VOLUME_AREA}:hover`) !== null;
    const anchor = onControl ? player.querySelector<HTMLElement>(TOAST_ANCHOR) : null;
    showToast(player, text, this.ctx.settings.ui, { anchor, shortcut });
  }
}
