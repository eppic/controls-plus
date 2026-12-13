import { OPEN_SETTINGS_ACTION } from '@/shared/open-settings';
import { qualityInfo } from './quality/info';
import { speedInfo } from './speed/info';
import type { ActionInfo, FeatureInfo } from './types';
import { volumeInfo } from './volume/info';

/** All features, in display order. Static data only, safe for the settings page and popup. */
export const FEATURES: FeatureInfo[] = [speedInfo, volumeInfo, qualityInfo];

/** Actions that belong to no feature. */
export const GENERAL_ACTIONS: ActionInfo[] = [{ id: OPEN_SETTINGS_ACTION, labelKey: 'actionOpenSettings' }];

export const ALL_ACTIONS = [...FEATURES.flatMap((f) => f.actions), ...GENERAL_ACTIONS];
