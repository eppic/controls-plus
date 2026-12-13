import { plainKey } from '@/shared/hotkeys/hotkey';
import type { FeatureInfo } from '../types';
import hdSvg from './hd.svg?raw';

export const qualityInfo: FeatureInfo = {
  id: 'quality',
  labelKey: 'featureQuality',
  enabledPath: 'quality.enabled',
  icon: hdSvg,
  actions: [
    { id: 'quality.increase', labelKey: 'actionQualityIncrease', defaultHotkey: plainKey('n') },
    { id: 'quality.decrease', labelKey: 'actionQualityDecrease', defaultHotkey: plainKey('b') },
    { id: 'quality.default', labelKey: 'actionQualityDefault', defaultHotkey: plainKey('v') },
  ],
};
