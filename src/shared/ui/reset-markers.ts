import { el } from '../dom';
import { formatNumber, t } from '../i18n';
import { DEFAULT_SETTINGS, getPath, isDefaultSetting, NUMBER_RANGES, type NumberRange, resetSetting } from '../settings/schema';
import type { SettingsState } from '../settings/state';
import { iconElement } from './icons';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** The element that names a control's setting: a card header's title or the row's label. */
function nameOf(control: Control): HTMLElement | null {
  const header = control.closest('.card-header');
  if (header) return header.querySelector('h2');
  return (
    control
      .closest('.row')
      ?.querySelector<HTMLElement>(
        ':scope > label[for], :scope > span[data-i18n], :scope > div > label[for], :scope > div > span[data-i18n]',
      ) ?? null
  );
}

/** The default value as the page shows it: an option's or choice's text, a number with its unit, On/Off. */
function defaultText(controls: Control[], value: unknown): string {
  const first = controls[0]!;
  if (first instanceof HTMLSelectElement) {
    return [...first.options].find((o) => o.value === String(value))?.textContent ?? String(value);
  }
  if (first.type === 'radio' || (first.type === 'checkbox' && first.hasAttribute('value'))) {
    return controls
      .filter((c) => (Array.isArray(value) ? value.includes(c.value) : c.value === value))
      .map((c) => c.closest('label')?.textContent?.trim() ?? c.value)
      .join(', ');
  }
  if (first.type === 'checkbox') return t(value ? 'settingOn' : 'settingOff');
  if (typeof value === 'number') {
    const unit = (NUMBER_RANGES as Record<string, NumberRange | undefined>)[first.dataset.setting!]?.unit ?? '';
    return `${formatNumber(value)}${unit && unit !== '×' ? ' ' : ''}${unit}`;
  }
  return String(value);
}

/**
 * Adds a small reset button after the name of every setting in `root` (controls with
 * `data-setting`), shown while the setting differs from its default. A click puts it back.
 * Call after `renderFeatureSections`, so the feature switches in the card headers get one too.
 */
export function renderResetMarkers(root: ParentNode, state: SettingsState): void {
  const byPath = new Map<string, Control[]>();
  for (const control of root.querySelectorAll<Control>('[data-setting]')) {
    const path = control.dataset.setting!;
    byPath.set(path, [...(byPath.get(path) ?? []), control]);
  }

  const markers: { path: string; controls: Control[]; marker: HTMLElement }[] = [];
  for (const [path, controls] of byPath) {
    const name = nameOf(controls[0]!);
    if (!name) continue;
    // Not a <button>: inside a <label class="row"> it would become the labeled control instead of the switch.
    const marker = el('span', {
      className: 'icon-button reset-setting',
      attrs: { role: 'button', tabindex: '0' },
      dataset: { resetSetting: path },
    }, iconElement('reset'));
    const reset = (e: Event) => {
      // Keeps the surrounding <label> from toggling its switch.
      e.preventDefault();
      e.stopPropagation();
      if (marker.closest('fieldset:disabled')) return;
      state.update((s) => resetSetting(s, path));
    };
    marker.addEventListener('click', reset);
    marker.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') reset(e);
    });
    // Name and marker stay together, also where the name is a flex item of the row or header.
    const wrapper = el('span', 'setting-name');
    name.replaceWith(wrapper);
    wrapper.append(name, marker);
    markers.push({ path, controls, marker });
  }

  const refresh = () => {
    const s = state.get();
    for (const { path, controls, marker } of markers) {
      marker.hidden = isDefaultSetting(s, path);
      if (marker.hidden) continue;
      const title = t('settingReset', defaultText(controls, getPath(DEFAULT_SETTINGS, path)));
      marker.title = title;
      marker.setAttribute('aria-label', title);
    }
  };
  state.subscribe(refresh);
  refresh();
}
