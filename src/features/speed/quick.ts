import { t } from '@/shared/i18n';
import { type QuickSection, onWheelSteps, quickHeader, valueStepper } from '@/shared/ui/quick-ui';
import { speedInfo } from './info';
import { GAUGE_MAX_SPEED, MAX_SPEED, MIN_SPEED, type SpeedQuickState, formatSpeed, needleAngle } from './logic';

/** Popup card: the gauge (wheel over the card steps) and "− 1.5× +". */
export const speedQuick: QuickSection = {
  featureId: speedInfo.id,
  create(api) {
    const stepper = valueStepper({
      decreaseLabel: t('actionSpeedDecrease'),
      increaseLabel: t('actionSpeedIncrease'),
      toggleLabel: t('actionSpeedToggle'),
      onStep: (dir) => api.run('step', dir),
      onToggle: () => api.run('toggle'),
    });
    const root = quickHeader(speedInfo.id, stepper.root);
    const gauge = root.querySelector<HTMLElement>('.card-icon')!;
    onWheelSteps(root, () => api.settings().input, (dir) => api.run('step', dir));
    return {
      root,
      update(state) {
        const s = state as SpeedQuickState | null;
        stepper.setValue(s ? formatSpeed(s.speed) : '–');
        stepper.setLimits(!!s && s.speed > MIN_SPEED, !!s && s.speed < MAX_SPEED);
        gauge.style.setProperty('--controlsplus-needle-angle', `${needleAngle(s?.speed ?? 1)}deg`);
        // Stopped by the page's reduce-motion class (see page.css).
        gauge.classList.toggle('controlsplus-shake', !!s && s.speed >= GAUGE_MAX_SPEED);
      },
    };
  },
};
