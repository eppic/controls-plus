import { speedInfo } from './speed/info';
import type { FeatureInfo } from './types';
import { volumeInfo } from './volume/info';

/** All features, in display order. Static data only, safe for the settings page and popup. */
export const FEATURES: FeatureInfo[] = [speedInfo, volumeInfo];

export const ALL_ACTIONS = FEATURES.flatMap((f) => f.actions);
