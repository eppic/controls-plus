import { shortcutLabel } from '@/shared/hotkeys/bindings';
import { t } from '@/shared/i18n';
import { svg } from '@/shared/dom';
import { onPlayerModifierClick, onPlayerWheel } from '@/shared/input/player-gestures';
import { STEP_HOLD_MS, StepHold } from '@/shared/input/step-hold';
import { ValueMemory, numberIn } from '@/shared/memory';
import { addPlayerButton, createPlayerButton } from '@/shared/player/buttons';
import {
  controlsOf,
  currentPlaylistId,
  currentVideoKey,
  getActivePlayer,
  getActiveVideo,
  isMainVideo,
  videoOf,
} from '@/shared/player/player';
import { registerQuickControls } from '@/shared/quick-controls';
import { onSystemMotionChange, reduceMotion } from '@/shared/ui/motion';
import { hideToast, showToast } from '@/shared/ui/toast';
import type { Feature, FeatureContext } from '../types';
import gaugeSvg from './gauge.svg?raw';
import { speedInfo } from './info';
import {
  GAUGE_MAX_SPEED,
  MAX_SPEED,
  MIN_SPEED,
  clampSpeed,
  clickTarget,
  defaultSpeed,
  formatSpeed,
  needleAngle,
  speedForNewVideo,
  stepSpeed,
  type SpeedQuickState,
} from './logic';

const BUTTON_CLASS = 'controlsplus-speed-button';

interface SetOptions {
  toast?: boolean;
  player?: HTMLElement;
  /** Toast at the speed button (input on it) instead of centered near the top. */
  atButton?: boolean;
}
/** A rate change this soon after using YouTube's own controls is accepted as the user's choice. */
const YOUTUBE_INPUT_WINDOW_MS = 1500;
/** Loop guard: give in to YouTube after this many resets within REAPPLY_WINDOW_MS. */
const MAX_REAPPLY_IN_WINDOW = 5;
const REAPPLY_WINDOW_MS = 2000;
/** Click action of the button; its hotkey is shown in the tooltip. */
const CLICK_ACTION = 'speed.toggle';

export const speedFeature: Feature = {
  info: speedInfo,
  isEnabled: (s) => s.speed.enabled,
  start: (ctx) => new SpeedController(ctx).start(),
};

class SpeedController {
  private desired: number;
  private lastNonNormal: number | null = null;
  /** Steps wait at 1× before going on. */
  private readonly normalHold = new StepHold(1);
  private videoKey: string | null = null;
  private playlistId: string | null = null;
  private reapplyTimes: number[] = [];
  private lastYouTubeInput = -Infinity;
  private removeButton: (() => void) | null = null;
  private readonly memory = new ValueMemory('controlsplus.speed', 'controlsplus.speed.global', numberIn(MIN_SPEED, MAX_SPEED));
  /** False until the remembered global speed is loaded. */
  private ready = false;

  constructor(private readonly ctx: FeatureContext) {
    const restored = this.memory.readTab();
    this.desired = clampSpeed(restored ?? defaultSpeed(ctx.settings.speed));
    if (this.desired !== 1) this.lastNonNormal = this.desired;
  }

  start(): void {
    const { signal, hotkeys } = this.ctx;
    const capture = { capture: true, signal };

    document.addEventListener('loadedmetadata', (e) => isMainVideo(e.target) && this.checkVideo(e.target), capture);
    document.addEventListener('ratechange', (e) => isMainVideo(e.target) && this.onRateChange(e.target), capture);
    document.addEventListener('play', (e) => isMainVideo(e.target) && this.onPlay(e.target), capture);
    document.addEventListener('yt-navigate-finish', () => this.checkVideo(), { signal });
    const speed = () => this.ctx.settings.speed;
    onPlayerWheel(signal, {
      hotSelector: `.${BUTTON_CLASS}`,
      modifiers: () => speed().wheelModifiers,
      input: () => this.ctx.settings.input,
      // Over the button the toast shows at the button, elsewhere in the video centered.
      onStep: (dir, player, onControl) => this.step(dir, { player, atButton: onControl }),
    });
    // Modifier + left click on the video works like clicking the button.
    onPlayerModifierClick(signal, () => speed().wheelModifiers, (player) => this.toggle(player));

    // Remember when the user touches YouTube's own speed controls, so we accept those changes.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target instanceof Element && e.target.closest('.ytp-settings-menu, .ytp-popup')) this.markYouTubeInput();
      },
      capture,
    );
    window.addEventListener('keydown', (e) => (e.key === '<' || e.key === '>') && this.markYouTubeInput(), capture);

    hotkeys.registerAll(signal, {
      'speed.increase': (e) => this.step(1, {}, e),
      'speed.decrease': (e) => this.step(-1, {}, e),
      'speed.toggle': () => this.toggle(),
      'speed.default': () => this.setSpeed(defaultSpeed(this.ctx.settings.speed)),
    });
    registerQuickControls(
      speedInfo.id,
      {
        state: (): SpeedQuickState => ({ speed: this.desired }),
        run: (command, value) => {
          if (command === 'step') this.step(value === -1 ? -1 : 1);
          else if (command === 'toggle') this.toggle();
        },
      },
      signal,
    );

    this.ctx.onSettingsChange(() => {
      this.syncButton();
      this.updateButtons();
    });
    onSystemMotionChange(() => this.updateButtons(), signal);
    signal.addEventListener('abort', () => this.removeButton?.());

    this.syncButton();
    void this.memory.init(signal).then(() => {
      if (signal.aborted) return;
      this.ready = true;
      this.checkVideo();
    });
  }

  private markYouTubeInput(): void {
    this.lastYouTubeInput = performance.now();
  }

  /** Applies the new-video rules when the shown video changed, then enforces the speed. */
  private checkVideo(video = getActiveVideo()): void {
    if (!video || !this.ready) return;
    const key = currentVideoKey();
    if (key !== this.videoKey) {
      this.videoKey = key;
      this.reapplyTimes = [];
      const playlistId = currentPlaylistId();
      const speed = speedForNewVideo(
        { current: this.desired, global: this.memory.global, playlistId, previousPlaylistId: this.playlistId },
        this.ctx.settings.speed,
      );
      this.playlistId = playlistId;
      this.setSpeed(speed, { toast: false });
      return;
    }
    this.apply(video);
  }

  private onRateChange(video: HTMLVideoElement): void {
    const rate = video.playbackRate;
    if (Math.abs(rate - this.desired) < 0.001) return;
    const now = performance.now();
    const byUser = now - this.lastYouTubeInput < YOUTUBE_INPUT_WINDOW_MS;
    this.reapplyTimes = this.reapplyTimes.filter((t) => now - t < REAPPLY_WINDOW_MS);
    if (byUser || this.reapplyTimes.length >= MAX_REAPPLY_IN_WINDOW) {
      this.setSpeed(rate, { toast: false });
    } else {
      this.reapplyTimes.push(now);
      this.apply(video);
    }
  }

  /** Optional: resuming a paused video resets to the default speed (not on a video's first start). */
  private onPlay(video: HTMLVideoElement): void {
    if (!this.ctx.settings.speed.resetOnPlay || video.currentTime < 0.5 || currentVideoKey() !== this.videoKey) return;
    this.setSpeed(defaultSpeed(this.ctx.settings.speed));
  }

  /**
   * At the button for input on it (wheel, click, hover) as "Speed: 1.5×" with the shortcut,
   * otherwise centered near the top of the player as just "1.5×".
   */
  private toast(player: HTMLElement, atButton: boolean, persistent = false): void {
    const speed = formatSpeed(this.desired);
    showToast(player, speed, this.ctx.settings.ui, {
      anchor: atButton ? controlsOf(player).querySelector<HTMLElement>(`.${BUTTON_CLASS}`) : null,
      anchorText: t('speedTooltip', speed),
      persistent,
      shortcut: shortcutLabel(this.ctx.settings, CLICK_ACTION),
    });
  }

  private toggle(player?: HTMLElement, atButton = false): void {
    const target = clickTarget(this.desired, this.lastNonNormal, this.ctx.settings.speed);
    if (target !== null) this.setSpeed(target, { player, atButton });
  }

  /** `key`: the hotkey's event; otherwise the step comes from a wheel. */
  private step(direction: number, options: SetOptions = {}, key?: KeyboardEvent): void {
    const next = stepSpeed(this.desired, direction, this.ctx.settings.speed.step);
    const wait = key ? STEP_HOLD_MS.key : STEP_HOLD_MS.wheel;
    const held = this.normalHold.blocks(this.desired, next, performance.now(), wait, key?.repeat);
    this.setSpeed(held ? this.desired : next, options);
  }

  private setSpeed(speed: number, { toast = true, player, atButton = false }: SetOptions = {}): void {
    this.desired = clampSpeed(speed);
    if (this.desired !== 1) this.lastNonNormal = this.desired;
    this.memory.save(this.desired);
    const target = player ?? getActivePlayer();
    this.apply(target ? videoOf(target) : null);
    this.updateButtons();
    if (toast && target) {
      // With the mouse on the button (e.g. a hotkey while hovering) its tooltip stays there.
      const hovering = controlsOf(target).querySelector(`.${BUTTON_CLASS}:hover`) !== null;
      this.toast(target, atButton || hovering, hovering);
    }
  }

  private apply(video: HTMLVideoElement | null = getActiveVideo()): void {
    if (!video || Math.abs(video.playbackRate - this.desired) < 0.001) return;
    try {
      video.playbackRate = this.desired;
    } catch {
      // Rate not supported by the media element; keep the previous one.
    }
  }

  private syncButton(): void {
    const show = this.ctx.settings.speed.showButton;
    if (show && !this.removeButton) {
      this.removeButton = addPlayerButton({ id: 'speed', order: 10, create: (player) => this.createButton(player) });
    } else if (!show && this.removeButton) {
      this.removeButton();
      this.removeButton = null;
    }
  }

  private createButton(player: HTMLElement): HTMLElement {
    const { signal } = this.ctx;
    const button = createPlayerButton(t('speedButtonLabel'));
    button.classList.add(BUTTON_CLASS);
    button.append(svg(gaugeSvg));
    button.addEventListener('click', () => this.toggle(player, true), { signal });
    button.addEventListener('mouseenter', () => this.toast(player, true, true), { signal });
    button.addEventListener('mouseleave', () => hideToast(player), { signal });
    this.updateButton(button);
    return button;
  }

  private updateButtons(): void {
    for (const button of document.querySelectorAll<HTMLElement>(`.${BUTTON_CLASS}`)) this.updateButton(button);
  }

  private updateButton(button: HTMLElement): void {
    const reduced = reduceMotion(this.ctx.settings.ui);
    button.style.setProperty('--controlsplus-needle-angle', `${needleAngle(this.desired)}deg`);
    button.classList.toggle('controlsplus-reduced-motion', reduced);
    button.classList.toggle('controlsplus-shake', !reduced && this.desired >= GAUGE_MAX_SPEED);
    button.setAttribute('aria-label', `${t('speedButtonLabel')}: ${formatSpeed(this.desired)}`);
  }
}
