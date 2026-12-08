/** How long to wait for the audio context to start before giving up. */
const RESUME_TIMEOUT_MS = 500;

export interface AudioEffects {
  /** 1 = unchanged, above 1 amplifies (volume booster). */
  gain: number;
  /** Mix both channels into one, played on both sides. */
  mono: boolean;
}

const NONE: AudioEffects = { gain: 1, mono: false };
const isNone = (e: AudioEffects) => e.gain <= 1 && !e.mono;

interface Route {
  gain: GainNode;
  /** Pass-through, or a mono downmix while its channel count is fixed to 1. */
  mix: GainNode;
}

/**
 * Applies volume boost and mono with Web Audio: video → gain → mix → speakers.
 *
 * A video can be routed through Web Audio only once and stays routed, so it is routed
 * only when an effect is first used, and only while the audio context runs (a suspended
 * context, e.g. before any user interaction, would silence the video). Shared by all
 * controllers of this page, since a restarted feature can't route the same video again.
 */
class AudioEffectsGraph {
  private context: AudioContext | null = null;
  private readonly routes = new Map<HTMLMediaElement, Route>();

  /** Resolves to false if the effects could not be applied (the video stays unchanged). */
  async apply(video: HTMLMediaElement, effects: AudioEffects): Promise<boolean> {
    let route = this.routes.get(video);
    if (!route) {
      if (isNone(effects)) return true;
      const context = await this.runningContext();
      if (!context) return false;
      // Routed meanwhile by an overlapping call.
      route = this.routes.get(video) ?? this.route(context, video) ?? undefined;
      if (!route) return false;
    }
    route.gain.gain.value = effects.gain;
    route.mix.channelCountMode = effects.mono ? 'explicit' : 'max';
    route.mix.channelCount = effects.mono ? 1 : 2;
    if (!isNone(effects)) void this.resume();
    return true;
  }

  /** Effects currently applied to a video. */
  effects(video: HTMLMediaElement | null): AudioEffects {
    const route = video && this.routes.get(video);
    if (!route) return NONE;
    return { gain: route.gain.gain.value, mono: route.mix.channelCountMode === 'explicit' };
  }

  isRouted(video: HTMLMediaElement): boolean {
    return this.routes.has(video);
  }

  /** No effects anywhere (routed videos stay routed, as plain pass-through). */
  resetAll(): void {
    for (const video of [...this.routes.keys()]) {
      if (video.isConnected) void this.apply(video, NONE);
      else this.routes.delete(video);
    }
  }

  /** Resumes the audio context if the browser suspended it. */
  async resume(): Promise<void> {
    if (this.context?.state === 'suspended') await this.context.resume().catch(() => {});
  }

  private route(context: AudioContext, video: HTMLMediaElement): Route | null {
    try {
      const source = context.createMediaElementSource(video);
      const gain = context.createGain();
      const mix = context.createGain();
      // Downmixing by the speaker rules gives (L + R) / 2; the speakers play it on both sides.
      mix.channelInterpretation = 'speakers';
      source.connect(gain).connect(mix).connect(context.destination);
      const route = { gain, mix };
      this.routes.set(video, route);
      return route;
    } catch {
      return null;
    }
  }

  private async runningContext(): Promise<AudioContext | null> {
    try {
      this.context ??= new AudioContext();
    } catch {
      return null;
    }
    if (this.context.state !== 'running') {
      const timeout = new Promise((r) => setTimeout(r, RESUME_TIMEOUT_MS));
      await Promise.race([this.context.resume().catch(() => {}), timeout]);
    }
    return this.context.state === 'running' ? this.context : null;
  }
}

export const audioEffects = new AudioEffectsGraph();
