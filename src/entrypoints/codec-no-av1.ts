import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { installCodecFilter } from '@/features/quality/codec';

/** Codec preference "VP9 instead of AV1", registered by the background (quality/codec-script.ts). */
export default defineUnlistedScript(() => installCodecFilter('noAv1'));
