import { el } from '@/shared/dom';
import { formatPercent, t } from '@/shared/i18n';
import { type QuickSection, onWheelSteps, quickHeader, textSwitch, valueStepper } from '@/shared/ui/quick-ui';
import { volumeInfo } from './info';
import type { VolumeQuickState } from './logic';

/**
 * Popup card: the speaker (wheel over it steps) and "− 100% +"; below, mono / stereo for this
 * video (once it played) and the booster setting (+ above 100 % only while it is on).
 */
export const volumeQuick: QuickSection = {
  featureId: volumeInfo.id,
  create(api) {
    const stepper = valueStepper({
      decreaseLabel: t('actionVolumeDecrease'),
      increaseLabel: t('actionVolumeIncrease'),
      toggleLabel: t('actionVolumeToggle'),
      onStep: (dir) => api.run('step', dir),
      onToggle: () => api.run('toggle'),
    });
    const header = quickHeader(volumeInfo.id, stepper.root);
    onWheelSteps(header, () => api.settings().input, (dir) => api.run('step', dir));

    const mono = textSwitch({
      label: t('volumeMono'),
      onText: t('volumeMonoBadgeText'),
      offText: t('volumeStereoText'),
      onChange: (on) => api.run('mono', on),
    });
    const boost = el('button', { className: 'chip boost-chip', text: t('popupBoost'), attrs: { title: t('volumeBoost') } });
    boost.addEventListener('click', () => api.updateSettings((s) => (s.volume.boost = !s.volume.boost)));

    return {
      root: el('div', 'quick-volume', header, el('div', 'quick-row', mono.root, boost)),
      update(state, settings) {
        const s = state as VolumeQuickState | null;
        stepper.setValue(!s ? '–' : s.muted ? t('volumeMuted') : formatPercent(s.volume));
        // Turning down a muted video keeps it muted; turning it up unmutes, also at the maximum.
        stepper.setLimits(!!s && !s.muted && s.volume > 0, !!s && (s.muted || s.volume < s.max));
        mono.set(!!s?.mono);
        mono.root.disabled = !s?.monoAvailable;
        mono.root.title = s && !s.monoAvailable ? t('popupMonoNeedsPlay') : '';
        boost.setAttribute('aria-pressed', String(settings.volume.boost));
      },
    };
  },
};
