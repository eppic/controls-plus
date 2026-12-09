import { plainKey } from '@/shared/hotkeys/hotkey';
import type { FeatureInfo } from '../types';
import gaugeSvg from './gauge.svg?raw';

export const speedInfo: FeatureInfo = {
  id: 'speed',
  labelKey: 'featureSpeed',
  enabledPath: 'speed.enabled',
  icon: gaugeSvg,
  actions: [
    { id: 'speed.increase', labelKey: 'actionSpeedIncrease', defaultHotkey: plainKey('d') },
    { id: 'speed.decrease', labelKey: 'actionSpeedDecrease', defaultHotkey: plainKey('s') },
    { id: 'speed.toggle', labelKey: 'actionSpeedToggle', defaultHotkey: plainKey('r') },
    { id: 'speed.default', labelKey: 'actionSpeedDefault' },
  ],
};
