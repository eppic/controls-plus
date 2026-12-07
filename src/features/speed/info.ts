import type { FeatureInfo } from '../types';
import gaugeSvg from './gauge.svg?raw';

export const speedInfo: FeatureInfo = {
  id: 'speed',
  labelKey: 'featureSpeed',
  enabledPath: 'speed.enabled',
  icon: gaugeSvg,
  actions: [
    { id: 'speed.increase', labelKey: 'actionSpeedIncrease' },
    { id: 'speed.decrease', labelKey: 'actionSpeedDecrease' },
    { id: 'speed.toggle', labelKey: 'actionSpeedToggle' },
    { id: 'speed.default', labelKey: 'actionSpeedDefault' },
  ],
};
