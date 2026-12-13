import { FEATURES } from '@/features/catalog';
import { el, svg } from '../dom';
import { t } from '../i18n';

/** Random needle angle so the speed gauge (and similar icons) look alive. */
const randomNeedle = (icon: Element) =>
  (icon as HTMLElement).style.setProperty('--controlsplus-needle-angle', `${Math.round(Math.random() * 170 - 85)}deg`);

/** The feature's icon as an element, e.g. for lists of features. */
export function featureIcon(featureId: string): HTMLElement {
  const feature = FEATURES.find((f) => f.id === featureId);
  const span = el('span', { className: 'card-icon', attrs: { 'aria-hidden': 'true' } }, svg(feature?.icon ?? ''));
  randomNeedle(span);
  return span;
}

/**
 * Turns `<section data-feature="<id>">` into a feature card: a header with the
 * feature's icon, name and on/off switch, and the remaining content wrapped in a
 * fieldset that is disabled (greyed out) while the feature is off.
 * Call before `bindSettings`.
 */
export function renderFeatureSections(root: ParentNode = document): void {
  for (const section of root.querySelectorAll<HTMLElement>('section[data-feature]')) {
    const feature = FEATURES.find((f) => f.id === section.dataset.feature);
    if (!feature) continue;

    const header = el(
      'header',
      'card-header',
      featureIcon(feature.id),
      el('h2', { text: t(feature.labelKey), dataset: { i18n: feature.labelKey } }),
      el('input', {
        className: 'switch',
        attrs: { type: 'checkbox', 'aria-label': t(feature.labelKey) },
        dataset: { setting: feature.enabledPath, i18nAriaLabel: feature.labelKey },
      }),
    );
    const body = el('fieldset', { dataset: { requires: feature.enabledPath } }, ...section.childNodes);

    section.dataset.requires = feature.enabledPath;
    section.append(header, body);
  }
}
