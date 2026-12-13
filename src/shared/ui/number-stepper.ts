import { el } from '../dom';
import { t } from '../i18n';
import { iconElement } from './icons';

/** Holding a button: first repeat after `delay`, then every `interval` (ms). */
export const STEPPER_REPEAT = { delay: 400, interval: 60 } as const;
/** Steps without a release (keyboard) are saved after this pause, so a held key doesn't write on every step. */
export const STEPPER_COMMIT_MS = 300;

/**
 * Replaces a number input's tiny native spinner with a minus button before it and a plus button
 * after it. A press steps once, holding repeats. The field shows every step (`input`), the value
 * is committed (`change`, which saves it) when the button is released.
 *
 * The buttons stay out of the tab order: in the field, the arrow keys step as before.
 * Returns `sync`, to call after the value was set from outside (disables a button at the limit).
 */
export function addStepButtons(input: HTMLInputElement): { group: HTMLElement; sync: () => void } {
  const button = (dir: -1 | 1) => {
    const label = dir < 0 ? 'numberDecrease' : 'numberIncrease';
    // `data-i18n-aria-label` follows a change of language.
    const attrs = { tabindex: '-1', 'aria-label': t(label), 'data-i18n-aria-label': label, 'aria-controls': input.id };
    return el('button', { className: 'number-step', attrs }, iconElement(dir < 0 ? 'remove' : 'add'));
  };
  const minus = button(-1);
  const plus = button(1);
  const group = el('span', 'number-stepper');
  input.replaceWith(group);
  group.append(minus, input, plus);

  const sync = () => {
    const n = input.valueAsNumber;
    minus.disabled = Number.isFinite(n) && input.min !== '' && n <= Number(input.min);
    plus.disabled = Number.isFinite(n) && input.max !== '' && n >= Number(input.max);
  };

  let commitTimer: ReturnType<typeof setTimeout> | undefined;
  const commit = () => {
    clearTimeout(commitTimer);
    commitTimer = undefined;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  /** One step; false if the value is at its limit. */
  const step = (dir: -1 | 1): boolean => {
    const before = input.value;
    if (dir < 0) input.stepDown();
    else input.stepUp();
    sync();
    if (input.value === before) return false;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };

  let repeat: ReturnType<typeof setTimeout> | undefined;
  let holding = false;
  const release = () => {
    if (!holding) return;
    holding = false;
    clearTimeout(repeat);
    commit();
  };
  for (const [b, dir] of [[minus, -1], [plus, 1]] as const) {
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || b.matches(':disabled')) return;
      e.preventDefault(); // keeps the focus where it is
      holding = true;
      step(dir);
      const again = (wait: number) => {
        repeat = setTimeout(() => {
          if (step(dir)) again(STEPPER_REPEAT.interval);
        }, wait);
      };
      again(STEPPER_REPEAT.delay);
    });
    // Keyboard (screen readers): `click` without a pointer press.
    b.addEventListener('click', (e) => {
      if (e.detail !== 0) return;
      if (step(dir)) {
        clearTimeout(commitTimer);
        commitTimer = setTimeout(commit, STEPPER_COMMIT_MS);
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) b.addEventListener(type, release);
  }
  input.addEventListener('input', sync);
  sync();
  return { group, sync };
}
