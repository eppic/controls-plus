import type { QualityTarget, Settings } from '@/shared/settings/schema';

/** YouTube's names of its qualities, with their height in pixels. */
export const QUALITY_HEIGHTS: Readonly<Record<string, number>> = {
  highres: 4320,
  hd2880: 2880,
  hd2160: 2160,
  hd1440: 1440,
  hd1080: 1080,
  hd720: 720,
  large: 480,
  medium: 360,
  small: 240,
  tiny: 144,
};
/** YouTube's name for letting its player decide. */
export const AUTO = 'auto';

/** Heights a quality computed from a size is rounded up to. */
const SIZE_STEPS = [144, 240, 360, 480, 720, 1080, 1440, 2160, 4320];
/** A quality may be shown up to this much larger than it is before the next one is needed. */
const UPSCALE_TOLERANCE = 1.1;

export type PlayerKind = 'normal' | 'playlist' | 'shorts' | 'embed';

/** The quality setting for a kind of player, with 'same' resolved to the one for videos. */
export function targetFor(kind: PlayerKind, s: Settings['quality']): QualityTarget {
  const own = kind === 'playlist' ? s.playlist : kind === 'shorts' ? s.shorts : kind === 'embed' ? s.embeds : 'same';
  return own === 'same' ? s.normal : own;
}

/** A quality choice of the user carries over to the next videos of a playlist only with an own playlist setting. */
export const playlistKeepsChoice = (s: Settings['quality']) => s.playlist !== 'same';

export interface Size {
  width: number;
  height: number;
}

/**
 * The lowest quality (as a height) that shows a video sharply in `area` (CSS pixels): the
 * video fitted into the area, in device pixels. Without the video's size it assumes 16:9.
 */
export function heightForArea(area: Size, video: Size | null, devicePixelRatio: number): number {
  const aspect = video && video.width > 0 && video.height > 0 ? video.width / video.height : 16 / 9;
  const width = Math.min(area.width, area.height * aspect) * devicePixelRatio;
  const height = width / aspect;
  // YouTube names qualities after a 16:9 frame: 1920×800 is "1080p", and so is portrait 1080×1920.
  const needed = Math.max(Math.min(width, height), (Math.max(width, height) * 9) / 16);
  return SIZE_STEPS.find((h) => h * UPSCALE_TOLERANCE >= needed) ?? SIZE_STEPS.at(-1)!;
}

/** A quality the video offers. */
export interface QualityOption {
  /** YouTube's name, e.g. `hd1080`. */
  quality: string;
  /** YouTube's label, e.g. "1080p60" or "1080p Premium". */
  label: string;
  height: number;
  /** Picks a version of the quality, e.g. the Premium one. */
  formatId?: string;
}

/** An entry of YouTube's `getAvailableQualityData()`. */
export interface QualityData {
  quality: string;
  qualityLabel?: string;
  isPlayable?: boolean;
  formatId?: string;
}

/** YouTube labels the higher bitrate versions for Premium members like "1080p Premium". */
const isPremium = (d: QualityData) => /premium/i.test(d.qualityLabel ?? '');

/**
 * The playable qualities, highest first, one per quality: its Premium version with
 * `preferPremium` (where offered), otherwise the regular one. `levels` (YouTube's
 * `getAvailableQualityLevels()`) is used where there is no data.
 */
export function qualityOptions(data: QualityData[], levels: string[], preferPremium: boolean): QualityOption[] {
  const byQuality = new Map<string, QualityOption>();
  const entries: QualityData[] = data.length ? data : levels.map((quality) => ({ quality }));
  for (const d of entries) {
    const height = QUALITY_HEIGHTS[d.quality];
    if (!height || d.isPlayable === false) continue;
    // A second version of a known quality replaces it only if it is the preferred kind.
    if (byQuality.has(d.quality) && isPremium(d) !== preferPremium) continue;
    byQuality.set(d.quality, {
      quality: d.quality,
      label: d.qualityLabel || `${height}p`,
      height,
      ...(isPremium(d) && d.formatId ? { formatId: d.formatId } : {}),
    });
  }
  return [...byQuality.values()].sort((a, b) => b.height - a.height);
}

/** The quality to play for a wanted height: the highest at or below it, else the lowest the video has. */
export function pickOption(options: QualityOption[], height: number): QualityOption | null {
  return options.find((o) => o.height <= height) ?? options.at(-1) ?? null;
}

/** One quality up (+1) or down (−1) from `height`; stays at the highest or lowest. */
export function stepOption(options: QualityOption[], height: number, direction: number): QualityOption | null {
  if (direction > 0) return options.findLast((o) => o.height > height) ?? options[0] ?? null;
  return options.find((o) => o.height < height) ?? options.at(-1) ?? null;
}

/** What the popup's quick controls show. Commands: `set` (a quality's name or `auto`), `default`. */
export interface QualityQuickState {
  /** Playable qualities, highest first. */
  options: { quality: string; label: string }[];
  /** Label of the quality playing now, e.g. "1080p60"; empty if unknown. */
  playing: string;
  /** The user's choice for this video (a quality's name or `auto`), or null: the default applies. */
  chosen: string | null;
}
