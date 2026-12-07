import { formatNumber, t } from '@/shared/i18n';
import { svgFromString } from '@/shared/dom';
import { markRightButtonUsed } from '@/shared/input/context-menu';
import { WheelStepper, wheelModifiersMatch } from '@/shared/input/wheel';
import { addPlayerButton, createPlayerButton } from '@/shared/player/buttons';
import {
  currentPlaylistId,
  currentVideoKey,
  getActivePlayer,
  isMainVideo,
  playerFromNode,
  videoOf,
} from '@/shared/player/player';
import { hideToast, showToast } from '@/shared/ui/toast';
import type { Feature, FeatureContext } from '../types';
import gaugeSvg from './gauge.svg?raw';
import { speedInfo } from './info';
import { GAUGE_MAX_SPEED, clampSpeed, clickTarget, needleAngle, speedForNewVideo, stepSpeed } from './logic';

const BUTTON_CLASS = 'yontrols-speed-button';
/** A rate change this soon after using YouTube's own controls is accepted as the user's choice. */
const YOUTUBE_INPUT_WINDOW_MS = 1500;
/** Stop fighting YouTube after this many resets on one video. */
const MAX_REAPPLY_PER_VIDEO = 10;

export const speedFeature: Feature = {
  info: speedInfo,
  isEnabled: (s) => s.speed.enabled,
  start: (ctx) => new SpeedController(ctx).start(),
};

const formatSpeed = (s: number) => `${formatNumber(s)}×`;

class SpeedController {
  private desired: number;
  private lastNonNormal: number | null = null;
  private videoKey: string | null = null;
  private playlistId: string | null = null;
  private reapplyCount = 0;
  private lastYouTubeInput = -Infinity;
  private readonly stepper: WheelStepper;
  private removeButton: (() => void) | null = null;

  constructor(private readonly ctx: FeatureContext) {
    this.desired = clampSpeed(ctx.settings.speed.defaultSpeed);
    this.stepper = new WheelStepper(() => ctx.settings.input);
  }

  start(): void {
    const { signal, hotkeys } = this.ctx;
    const capture = { capture: true, signal };

    document.addEventListener('loadedmetadata', (e) => isMainVideo(e.target) && this.checkVideo(e.target), capture);
    document.addEventListener('ratechange', (e) => isMainVideo(e.target) && this.onRateChange(e.target), capture);
    document.addEventListener('yt-navigate-finish', () => this.checkVideo(), { signal });
    window.addEventListener('wheel', (e) => this.onWheel(e), { capture: true, passive: false, signal });

    // Remember when the user touches YouTube's own speed controls, so we accept those changes.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target instanceof Element && e.target.closest('.ytp-settings-menu, .ytp-popup')) this.markYouTubeInput();
      },
      capture,
    );
    window.addEventListener('keydown', (e) => (e.key === '<' || e.key === '>') && this.markYouTubeInput(), capture);

    const step = (dir: number) => () => this.setSpeed(stepSpeed(this.desired, dir, this.ctx.settings.speed.step));
    const unregister = [
      hotkeys.register('speed.increase', step(1)),
      hotkeys.register('speed.decrease', step(-1)),
      hotkeys.register('speed.toggle', () => this.toggle()),
      hotkeys.register('speed.default', () => this.setSpeed(this.ctx.settings.speed.defaultSpeed)),
    ];

    this.ctx.onSettingsChange(() => {
      this.syncButton();
      this.updateButtons();
    });
    signal.addEventListener('abort', () => {
      unregister.forEach((u) => u());
      this.removeButton?.();
    });

    this.syncButton();
    this.checkVideo();
  }

  private markYouTubeInput(): void {
    this.lastYouTubeInput = performance.now();
  }

  /** Applies the new-video rules when the shown video changed, then enforces the speed. */
  private checkVideo(video = this.activeVideo()): void {
    if (!video) return;
    const key = currentVideoKey();
    if (key !== this.videoKey) {
      this.videoKey = key;
      this.reapplyCount = 0;
      const playlistId = currentPlaylistId();
      const speed = speedForNewVideo(
        { current: this.desired, playlistId, previousPlaylistId: this.playlistId },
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
    const byUser = performance.now() - this.lastYouTubeInput < YOUTUBE_INPUT_WINDOW_MS;
    if (byUser || this.reapplyCount >= MAX_REAPPLY_PER_VIDEO) {
      this.setSpeed(rate, { toast: false });
    } else {
      this.reapplyCount++;
      this.apply(video);
    }
  }

  private onWheel(e: WheelEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    const button = target?.closest<HTMLElement>(`.${BUTTON_CLASS}`) ?? null;
    const player = playerFromNode(target);
    if (!player) return;
    if (!button) {
      if (!wheelModifiersMatch(e, this.ctx.settings.speed.wheelModifiers)) return;
      // Let YouTube's menus scroll normally.
      if (target?.closest('.ytp-settings-menu, .ytp-popup')) return;
      if (e.buttons & 2) markRightButtonUsed();
    }
    e.preventDefault();
    e.stopPropagation();
    const dir = this.stepper.push(e);
    if (dir !== 0) this.setSpeed(stepSpeed(this.desired, dir, this.ctx.settings.speed.step), { player });
  }

  private toggle(player?: HTMLElement): void {
    const target = clickTarget(this.desired, this.lastNonNormal, this.ctx.settings.speed);
    if (target !== null) this.setSpeed(target, { player });
  }

  private setSpeed(speed: number, { toast = true, player }: { toast?: boolean; player?: HTMLElement } = {}): void {
    this.desired = clampSpeed(speed);
    if (this.desired !== 1) this.lastNonNormal = this.desired;
    const target = player ?? getActivePlayer();
    this.apply(target ? videoOf(target) : null);
    this.updateButtons();
    if (toast && target) {
      const anchor = target.querySelector<HTMLElement>(`.${BUTTON_CLASS}`);
      const hovering = anchor?.matches(':hover') ?? false;
      showToast(target, formatSpeed(this.desired), this.ctx.settings.ui, { anchor, persistent: hovering });
    }
  }

  private activeVideo(): HTMLVideoElement | null {
    const player = getActivePlayer();
    return player ? videoOf(player) : null;
  }

  private apply(video: HTMLVideoElement | null = this.activeVideo()): void {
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
    button.append(svgFromString(gaugeSvg));
    button.addEventListener('click', () => this.toggle(player), { signal });
    button.addEventListener(
      'mouseenter',
      () => showToast(player, formatSpeed(this.desired), this.ctx.settings.ui, { anchor: button, persistent: true }),
      { signal },
    );
    button.addEventListener('mouseleave', () => hideToast(player), { signal });
    this.updateButton(button);
    return button;
  }

  private updateButtons(): void {
    for (const button of document.querySelectorAll<HTMLElement>(`.${BUTTON_CLASS}`)) this.updateButton(button);
  }

  private updateButton(button: HTMLElement): void {
    const { speed, ui } = this.ctx.settings;
    button.style.setProperty('--yontrols-needle-angle', `${needleAngle(this.desired)}deg`);
    button.classList.toggle('yontrols-shake', speed.shake && ui.animations && this.desired >= GAUGE_MAX_SPEED);
    button.setAttribute('aria-label', `${t('speedButtonLabel')}: ${formatSpeed(this.desired)}`);
  }
}
