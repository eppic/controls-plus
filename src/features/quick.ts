import { qualityQuick } from './quality/quick';
import { speedQuick } from './speed/quick';
import { volumeQuick } from './volume/quick';
import type { QuickSection } from '@/shared/ui/quick-ui';

/** The popup's cards, in display order. Loaded by the popup only. */
export const QUICK_SECTIONS: QuickSection[] = [speedQuick, volumeQuick, qualityQuick];
