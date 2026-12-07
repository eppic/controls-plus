import { speedInfo } from './speed/info';
import type { FeatureInfo } from './types';

/** All features, in display order. Static data only, safe for the settings page and popup. */
export const FEATURES: FeatureInfo[] = [speedInfo];

export const ALL_ACTIONS = FEATURES.flatMap((f) => f.actions);
