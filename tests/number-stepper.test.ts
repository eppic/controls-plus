import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';
import { bindSettings } from '@/shared/ui/bind-settings';
import { addStepButtons, STEPPER_COMMIT_MS, STEPPER_REPEAT } from '@/shared/ui/number-stepper';

function field(value: number, { min = 0, max = 10, step = 1 } = {}) {
  document.body.innerHTML = `<input id="n" type="number" min="${min}" max="${max}" step="${step}" value="${value}" />`;
  const input = document.querySelector<HTMLInputElement>('#n')!;
  const changes: string[] = [];
  input.addEventListener('change', () => changes.push(input.value));
  const { group } = addStepButtons(input);
  const [minus, plus] = group.querySelectorAll('button');
  return { input, group, minus: minus!, plus: plus!, changes };
}

const press = (b: HTMLElement) => b.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
const release = (b: HTMLElement) => b.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('number stepper', () => {
  it('puts minus before and plus after the field, out of the tab order, labeled', () => {
    const { group, input, minus, plus } = field(5);
    expect([...group.children]).toEqual([minus, input, plus]);
    for (const b of [minus, plus]) {
      expect(b.tabIndex).toBe(-1);
      expect(b.getAttribute('aria-controls')).toBe('n');
      expect(b.getAttribute('aria-label')).toBe(b === minus ? 'msg:numberDecrease' : 'msg:numberIncrease');
      expect(b.type).toBe('button');
    }
  });

  it('a press steps once and commits on release', () => {
    const { input, plus, minus, changes } = field(5);
    press(plus);
    expect(input.value).toBe('6');
    expect(changes).toEqual([]);
    release(plus);
    expect(changes).toEqual(['6']);
    press(minus);
    release(minus);
    expect(input.value).toBe('5');
    expect(changes).toEqual(['6', '5']);
  });

  it('holding repeats until the limit and commits once', () => {
    const { input, plus, changes } = field(5);
    press(plus);
    vi.advanceTimersByTime(STEPPER_REPEAT.delay + STEPPER_REPEAT.interval * 10);
    expect(input.value).toBe('10');
    expect(plus.disabled).toBe(true);
    release(plus);
    expect(changes).toEqual(['10']);
  });

  it('leaving the button stops the repeat', () => {
    const { input, plus } = field(1);
    press(plus);
    plus.dispatchEvent(new PointerEvent('pointerleave'));
    vi.advanceTimersByTime(STEPPER_REPEAT.delay * 3);
    expect(input.value).toBe('2');
  });

  it('disables a button at its limit', () => {
    const { minus, plus, input } = field(0);
    expect(minus.disabled).toBe(true);
    expect(plus.disabled).toBe(false);
    input.value = '10';
    input.dispatchEvent(new Event('input'));
    expect(minus.disabled).toBe(false);
    expect(plus.disabled).toBe(true);
  });

  it('keyboard clicks step and commit after a pause', () => {
    const { input, plus, changes } = field(5, { step: 0.5 });
    plus.click();
    plus.click();
    expect(input.value).toBe('6');
    expect(changes).toEqual([]);
    vi.advanceTimersByTime(STEPPER_COMMIT_MS);
    expect(changes).toEqual(['6']);
  });

  it('settings binding: steps by the range and saves the new value', () => {
    document.body.innerHTML = `<input id="d" type="number" data-setting="ui.toastDuration" />`;
    const state = createSettingsState(structuredClone(DEFAULT_SETTINGS), () => {});
    bindSettings(document, state);
    const plus = document.querySelectorAll('.number-step')[1] as HTMLButtonElement;
    press(plus);
    release(plus);
    expect(state.get().ui.toastDuration).toBe(DEFAULT_SETTINGS.ui.toastDuration + 100);
    // Reaching the limit from outside disables the button.
    state.update((s) => (s.ui.toastDuration = 10000));
    expect(plus.disabled).toBe(true);
  });
});
