import type { QualityCodec } from '@/shared/settings/schema';

/**
 * Codec preference: runs in the page itself (main world) before YouTube's scripts, from
 * scripts the background registers (codec-script.ts). YouTube asks the browser which formats
 * it can play and picks the best one; formats reported as unsupported are never chosen.
 */

/** Media types reported as unsupported, or null to report every type truthfully. */
export function blockedTypes(codec: QualityCodec): RegExp | null {
  switch (codec) {
    case 'noAv1':
      return /av01/i;
    case 'h264':
      // WebM is VP8 / VP9 (and Opus audio); MP4 also carries AV1.
      return /webm|vp0?[89]|av01/i;
    default:
      return null;
  }
}

/** Makes the page's format checks report the blocked types as unsupported. */
export function installCodecFilter(codec: QualityCodec, win: Window & typeof globalThis = window): void {
  const blocked = blockedTypes(codec);
  if (!blocked) return;
  const isBlocked = (type: unknown) => typeof type === 'string' && blocked.test(type);

  const source = win.MediaSource;
  if (source) {
    const isTypeSupported = source.isTypeSupported.bind(source);
    source.isTypeSupported = (type: string) => !isBlocked(type) && isTypeSupported(type);
  }
  const canPlayType = win.HTMLMediaElement.prototype.canPlayType;
  win.HTMLMediaElement.prototype.canPlayType = function (this: HTMLMediaElement, type: string) {
    return isBlocked(type) ? '' : canPlayType.call(this, type);
  };
  const capabilities = win.navigator.mediaCapabilities;
  if (capabilities) {
    const decodingInfo = capabilities.decodingInfo.bind(capabilities);
    capabilities.decodingInfo = (config: MediaDecodingConfiguration) =>
      isBlocked(config.video?.contentType) || isBlocked(config.audio?.contentType)
        ? Promise.resolve({ supported: false, smooth: false, powerEfficient: false } as MediaCapabilitiesDecodingInfo)
        : decodingInfo(config);
  }
}
