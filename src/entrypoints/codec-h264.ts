import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { installCodecFilter } from '@/features/quality/codec';

/** Codec preference "H.264 only", registered by the background (quality/codec-script.ts). */
export default defineUnlistedScript(() => installCodecFilter('h264'));
