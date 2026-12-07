import type { FeatureInfo } from '../types';

export const speedInfo: FeatureInfo = {
  id: 'speed',
  labelKey: 'featureSpeed',
  enabledPath: 'speed.enabled',
  actions: [
    { id: 'speed.increase', labelKey: 'actionSpeedIncrease' },
    { id: 'speed.decrease', labelKey: 'actionSpeedDecrease' },
    { id: 'speed.toggle', labelKey: 'actionSpeedToggle' },
    { id: 'speed.default', labelKey: 'actionSpeedDefault' },
  ],
};
