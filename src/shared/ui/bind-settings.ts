import { el as element } from '../dom';
import { getPath, NUMBER_RANGES, setPath, type NumberRange, type Settings } from '../settings/schema';
import type { SettingsState } from '../settings/state';
import { addStepButtons } from './number-stepper';

/**
 * Two-way binds form controls marked with `data-setting="<path>"` to the settings.
 *
 * - checkbox without `value`: boolean
 * - checkbox with `value`: membership in an array
 * - number input: number, clamped to its range in `NUMBER_RANGES` (which also sets min/max/step
 *   and the unit shown after the field); gets minus and plus buttons (see number-stepper.ts)
 * - select / radio / text / textarea: string, or number if the stored value is a number
 *
 * Elements with `data-requires="<condition>"` are disabled while the condition is false,
 * elements with `data-shows="<condition>"` are hidden. A condition is a boolean setting's
 * path, or `<path>=<value>` for other settings (e.g. `theme.mode=custom`).
 * The controls follow every change of `state`.
 */
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Evaluates a `data-requires` / `data-shows` condition. */
export function settingCondition(s: Settings, condition: string): boolean {
  const eq = condition.indexOf('=');
  if (eq === -1) return getPath(s, condition) === true;
  return String(getPath(s, condition.slice(0, eq))) === condition.slice(eq + 1);
}

export function bindSettings(root: ParentNode, state: SettingsState): void {
  const controls = [...root.querySelectorAll<Control>('[data-setting]')];
  const ranges: Record<string, NumberRange | undefined> = NUMBER_RANGES;
  const steppers: (() => void)[] = [];
  for (const el of controls) {
    const range = ranges[el.dataset.setting!];
    if (!(el instanceof HTMLInputElement) || el.type !== 'number' || !range) continue;
    el.min = String(range.min);
    el.max = String(range.max);
    el.step = String(range.step);
    const field = element('span', 'number-field');
    el.replaceWith(field);
    field.append(el, element('span', { className: 'unit', text: range.unit }));
    steppers.push(addStepButtons(el).sync);
  }

  const read = (el: Control, current: unknown): unknown => {
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      if (!el.hasAttribute('value')) return el.checked;
      const list = new Set(Array.isArray(current) ? current : []);
      if (el.checked) list.add(el.value);
      else list.delete(el.value);
      return [...list];
    }
    if (el instanceof HTMLInputElement && el.type === 'number') {
      const n = el.valueAsNumber;
      if (!Number.isFinite(n)) return current;
      const min = el.min === '' ? -Infinity : Number(el.min);
      const max = el.max === '' ? Infinity : Number(el.max);
      return Math.min(max, Math.max(min, n));
    }
    // Selects, radios and text fields keep the stored type (e.g. a numeric dropdown).
    return typeof current === 'number' ? Number(el.value) : el.value;
  };

  const write = (el: Control, value: unknown) => {
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      el.checked = el.hasAttribute('value') ? Array.isArray(value) && value.includes(el.value) : value === true;
    } else if (el instanceof HTMLInputElement && el.type === 'radio') {
      el.checked = el.value === value;
    } else {
      el.value = String(value);
    }
  };

  const refresh = (s: Settings) => {
    for (const el of controls) {
      if (el !== document.activeElement || el.type === 'checkbox' || el.type === 'radio') {
        write(el, getPath(s, el.dataset.setting!));
      }
    }
    steppers.forEach((sync) => sync());
    for (const el of root.querySelectorAll<HTMLElement>('[data-shows]')) el.hidden = !settingCondition(s, el.dataset.shows!);
    for (const el of root.querySelectorAll<HTMLElement>('[data-requires]')) {
      const on = settingCondition(s, el.dataset.requires!);
      el.classList.toggle('disabled', !on);
      if (el instanceof HTMLFieldSetElement) el.disabled = !on;
    }
  };

  for (const el of controls) {
    const path = el.dataset.setting!;
    el.addEventListener('change', () => state.update((s) => setPath(s, path, read(el, getPath(s, path)))));
  }

  state.subscribe(refresh);
  refresh(state.get());
}
