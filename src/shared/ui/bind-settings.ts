import { getPath, setPath, type Settings } from '../settings/schema';

/**
 * Two-way binds form controls marked with `data-setting="<path>"` to the settings.
 *
 * - checkbox without `value`: boolean
 * - checkbox with `value`: membership in an array
 * - number input: number (clamped to min/max)
 * - select / radio: string, or number if the stored value is a number
 *
 * Elements with `data-requires="<path>"` are disabled while that boolean setting is false.
 * Returns a function that refreshes the controls from new settings.
 */
export function bindSettings(
  root: ParentNode,
  getSettings: () => Settings,
  save: (s: Settings) => void,
): (s: Settings) => void {
  const controls = [...root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')];

  const read = (el: HTMLInputElement | HTMLSelectElement, current: unknown): unknown => {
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
    // Selects and radios keep the stored type (e.g. a numeric dropdown).
    return typeof current === 'number' ? Number(el.value) : el.value;
  };

  const write = (el: HTMLInputElement | HTMLSelectElement, value: unknown) => {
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
    for (const el of root.querySelectorAll<HTMLElement>('[data-requires]')) {
      const on = getPath(s, el.dataset.requires!) === true;
      el.classList.toggle('disabled', !on);
      if (el instanceof HTMLFieldSetElement) el.disabled = !on;
    }
  };

  for (const el of controls) {
    el.addEventListener('change', () => {
      const s = structuredClone(getSettings());
      const path = el.dataset.setting!;
      setPath(s, path, read(el, getPath(s, path)));
      save(s);
      refresh(s);
    });
  }

  refresh(getSettings());
  return refresh;
}
