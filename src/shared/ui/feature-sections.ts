import { FEATURES } from '@/features/catalog';
import { t } from '../i18n';
import { svgElement } from './icons';

/** Random needle angle so the speed gauge (and similar icons) look alive. */
const randomNeedle = (icon: Element) =>
  (icon as HTMLElement).style.setProperty('--yontrols-needle-angle', `${Math.round(Math.random() * 170 - 85)}deg`);

/** The feature's icon as an element, e.g. for lists of features. */
export function featureIcon(featureId: string): HTMLElement {
  const span = document.createElement('span');
  span.className = 'card-icon';
  span.setAttribute('aria-hidden', 'true');
  const feature = FEATURES.find((f) => f.id === featureId);
  if (feature) span.append(svgElement(feature.icon));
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

    const header = document.createElement('header');
    header.className = 'card-header';
    const title = document.createElement('h2');
    title.textContent = t(feature.labelKey);
    title.dataset.i18n = feature.labelKey;
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'switch';
    toggle.dataset.setting = feature.enabledPath;
    toggle.setAttribute('aria-label', t(feature.labelKey));
    toggle.dataset.i18nAriaLabel = feature.labelKey;
    header.append(featureIcon(feature.id), title, toggle);

    const body = document.createElement('fieldset');
    body.dataset.requires = feature.enabledPath;
    body.append(...section.childNodes);

    section.dataset.requires = feature.enabledPath;
    section.append(header, body);
  }
}
