import { type QualityData, type QualityOption, qualityOptions } from './logic';

/** The parts of YouTube's player API (methods on the player element) used here. */
interface PlayerApi {
  getAvailableQualityData?(): unknown;
  getAvailableQualityLevels?(): unknown;
  getPlaybackQuality?(): string;
  getPlaybackQualityLabel?(): string;
  getPreferredQuality?(): string;
  setPlaybackQualityRange?(min: string, max: string, formatId?: string): void;
  getVideoData?(): { video_id?: unknown } | undefined;
}

/**
 * The page's player API. Content scripts see the page's objects through Xray wrappers
 * (Firefox); `wrappedJSObject` reaches the methods YouTube defines on the element.
 */
function api(player: HTMLElement): PlayerApi {
  return ((player as { wrappedJSObject?: PlayerApi }).wrappedJSObject ?? player) as PlayerApi;
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? [...(v as unknown[])] : []);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

/** Copies the page's objects into our own: only the fields we read. */
function readData(raw: unknown): QualityData[] {
  return asArray(raw).flatMap((d) => {
    const o = d as Record<string, unknown> | null;
    const quality = str(o?.quality);
    if (!quality) return [];
    return [{ quality, qualityLabel: str(o?.qualityLabel), isPlayable: o?.isPlayable !== false, formatId: str(o?.formatId) }];
  });
}

/** The qualities the player's video offers, highest first; empty until YouTube knows them. */
export function availableQualities(player: HTMLElement, preferPremium: boolean): QualityOption[] {
  const p = api(player);
  const levels = asArray(p.getAvailableQualityLevels?.()).flatMap((l) => (typeof l === 'string' ? [l] : []));
  return qualityOptions(readData(p.getAvailableQualityData?.()), levels, preferPremium);
}

/** The quality the player was told to play (`auto`: its own choice); YouTube resets it for every video. */
export const preferredQuality = (player: HTMLElement): string | undefined => str(api(player).getPreferredQuality?.());

/** The quality playing now, e.g. `hd1080`. */
export const playingQuality = (player: HTMLElement): string | undefined => str(api(player).getPlaybackQuality?.());

/** Label of the quality playing now, e.g. "1080p60". */
export const playingLabel = (player: HTMLElement): string => str(api(player).getPlaybackQualityLabel?.()) ?? '';

/** Id of the video the player has loaded; it changes later than the page's address. */
export const playerVideoId = (player: HTMLElement): string | undefined => str(api(player).getVideoData?.()?.video_id) || undefined;

/**
 * Plays exactly this quality (YouTube no longer adapts it), or `auto`. YouTube also stores it
 * as the quality its next player starts with.
 */
export function setQuality(player: HTMLElement, quality: string, formatId?: string): void {
  const p = api(player);
  if (typeof p.setPlaybackQualityRange !== 'function') return;
  if (formatId) p.setPlaybackQualityRange(quality, quality, formatId);
  else p.setPlaybackQualityRange(quality, quality);
}
