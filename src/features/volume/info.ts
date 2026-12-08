import type { FeatureInfo } from '../types';
import volumeSvg from './volume.svg?raw';

export const volumeInfo: FeatureInfo = {
  id: 'volume',
  labelKey: 'featureVolume',
  enabledPath: 'volume.enabled',
  icon: volumeSvg,
  actions: [
    { id: 'volume.increase', labelKey: 'actionVolumeIncrease' },
    { id: 'volume.decrease', labelKey: 'actionVolumeDecrease' },
    { id: 'volume.toggle', labelKey: 'actionVolumeToggle' },
    { id: 'volume.full', labelKey: 'actionVolumeFull' },
    { id: 'volume.default', labelKey: 'actionVolumeDefault' },
    { id: 'volume.mono', labelKey: 'actionVolumeMono' },
  ],
};
