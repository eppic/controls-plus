import { el } from '@/shared/dom';
import { t } from '@/shared/i18n';
import { type QuickSection, quickHeader } from '@/shared/ui/quick-ui';
import { qualityInfo } from './info';
import { AUTO, type QualityQuickState } from './logic';

/**
 * Popup card: the quality playing now, and one chip per choice: the default, YouTube's
 * "Auto" and every quality the video offers. The chosen one is pressed.
 */
export const qualityQuick: QuickSection = {
  featureId: qualityInfo.id,
  create(api) {
    const playing = el('span', { className: 'quality-playing', attrs: { title: t('qualityPlaying') } });
    const chips = el('div', 'quality-chips');
    const chip = (label: string, value: string | null) => {
      const b = el('button', { className: 'chip quality-chip', text: label, dataset: { quality: value ?? '' } });
      b.addEventListener('click', () => (value === null ? api.run('default') : api.run('set', value)));
      return b;
    };
    let shown = '';
    return {
      root: el('div', 'quick-quality', quickHeader(qualityInfo.id, playing), chips),
      update(state) {
        const s = state as QualityQuickState | null;
        playing.textContent = s?.playing || '–';
        const options = s?.options ?? [];
        // Rebuilt only when the video's qualities change, so a chip keeps the focus.
        const key = JSON.stringify(options);
        if (key !== shown) {
          shown = key;
          chips.replaceChildren(
            chip(t('qualityDefault'), null),
            chip(t('qualityAuto'), AUTO),
            ...options.map((o) => chip(o.label, o.quality)),
          );
        }
        const chosen = s?.chosen ?? '';
        for (const b of chips.querySelectorAll<HTMLElement>('.quality-chip')) {
          b.setAttribute('aria-pressed', String(!!s && b.dataset.quality === chosen));
        }
      },
    };
  },
};
