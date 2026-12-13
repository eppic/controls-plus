import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { speedQuick } from '@/features/speed/quick';
import { MAX_SPEED, MIN_SPEED } from '@/features/speed/logic';
import { volumeQuick } from '@/features/volume/quick';
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings/schema';
import { textSwitch } from '@/shared/ui/quick-ui';

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
  vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('en');
  document.body.innerHTML = '';
});

function fakeApi(settings: Settings = structuredClone(DEFAULT_SETTINGS)) {
  return { run: vi.fn(), updateSettings: vi.fn((mutate: (s: Settings) => void) => mutate(settings)), settings: () => settings };
}

const q = <T extends Element = HTMLButtonElement>(root: Element, sel: string) => root.querySelector<T>(sel)!;
const wheel = (target: Element, deltaY: number) =>
  target.dispatchEvent(new WheelEvent('wheel', { deltaY, deltaMode: 1, bubbles: true, cancelable: true }));

describe('speed card', () => {
  it('shows the speed, steps with − / + and the wheel, toggles on the value', () => {
    const api = fakeApi();
    const card = speedQuick.create(api);
    document.body.append(card.root);
    card.update({ speed: 1.5 }, api.settings());
    expect(q(card.root, 'h2').textContent).toBe('msg:featureSpeed');
    expect(q(card.root, '.stepper-value').textContent).toBe('1.5×');
    q(card.root, '.stepper-add').click();
    q(card.root, '.stepper-remove').click();
    q(card.root, '.stepper-value').click();
    wheel(q(card.root, '.card-icon'), -3);
    expect(api.run.mock.calls).toEqual([['step', 1], ['step', -1], ['toggle'], ['step', 1]]);
  });

  it('the wheel follows the inversion setting and does nothing in a disabled card', () => {
    const api = fakeApi();
    api.settings().input.invertMouseWheel = true;
    const fieldset = document.createElement('fieldset');
    const card = speedQuick.create(api);
    fieldset.append(card.root);
    document.body.append(fieldset);
    wheel(card.root, -3);
    expect(api.run).toHaveBeenLastCalledWith('step', -1);
    fieldset.disabled = true;
    const event = new WheelEvent('wheel', { deltaY: -3, deltaMode: 1, cancelable: true });
    card.root.dispatchEvent(event);
    expect(api.run).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it('greys out − and + at the limits; the needle follows, the gauge shakes from 4×', () => {
    const api = fakeApi();
    const card = speedQuick.create(api);
    const limits = () => [q(card.root, '.stepper-remove').disabled, q(card.root, '.stepper-add').disabled];
    const gauge = q<HTMLElement>(card.root, '.card-icon');
    card.update({ speed: MIN_SPEED }, api.settings());
    expect(limits()).toEqual([true, false]);
    card.update({ speed: MAX_SPEED }, api.settings());
    expect(limits()).toEqual([false, true]);
    expect(gauge.classList.contains('controlsplus-shake')).toBe(true);
    card.update({ speed: 1 }, api.settings());
    expect(gauge.style.getPropertyValue('--controlsplus-needle-angle')).toBe('0deg');
    expect(gauge.classList.contains('controlsplus-shake')).toBe(false);
    card.update(null, api.settings());
    expect(limits()).toEqual([true, true]);
    expect(q(card.root, '.stepper-value').textContent).toBe('–');
  });
});

describe('volume card', () => {
  const state = (volume: number, more = {}) => ({ volume, muted: false, max: 100, mono: false, monoAvailable: true, ...more });

  it('+ is greyed out at the maximum: 100 % without the booster, above with it', () => {
    const api = fakeApi();
    const card = volumeQuick.create(api);
    const limits = () => [q(card.root, '.stepper-remove').disabled, q(card.root, '.stepper-add').disabled];
    card.update(state(100), api.settings());
    expect(q(card.root, '.stepper-value').textContent).toBe('100%');
    expect(limits()).toEqual([false, true]);
    card.update(state(100, { max: 300 }), api.settings());
    expect(limits()).toEqual([false, false]);
    card.update(state(0), api.settings());
    expect(limits()).toEqual([true, false]);
  });

  it('muted: shows it, − keeps it muted (greyed out), + unmutes even at the maximum', () => {
    const api = fakeApi();
    const card = volumeQuick.create(api);
    card.update(state(100, { muted: true }), api.settings());
    expect(q(card.root, '.stepper-value').textContent).toBe('msg:volumeMuted');
    expect([q(card.root, '.stepper-remove').disabled, q(card.root, '.stepper-add').disabled]).toEqual([true, false]);
  });

  it('MONO / STEREO switch sends mono for this video; the booster chip switches the setting', () => {
    const api = fakeApi();
    const card = volumeQuick.create(api);
    const mono = q(card.root, '.text-switch');
    const boost = q(card.root, '.boost-chip');
    card.update(state(50), api.settings());
    expect([mono.getAttribute('aria-checked'), mono.textContent]).toEqual(['false', 'msg:volumeStereoText']);
    expect(boost.getAttribute('aria-pressed')).toBe('false');
    mono.click();
    expect(api.run).toHaveBeenLastCalledWith('mono', true);
    card.update(state(50, { mono: true }), api.settings());
    expect([mono.getAttribute('aria-checked'), mono.textContent]).toEqual(['true', 'msg:volumeMonoBadgeText']);
    mono.click();
    expect(api.run).toHaveBeenLastCalledWith('mono', false);
    boost.click();
    expect(api.settings().volume.boost).toBe(true);
    card.update(state(50), api.settings());
    expect(boost.getAttribute('aria-pressed')).toBe('true');
  });

  it('mono is greyed out until the video played once, with a note why', () => {
    const api = fakeApi();
    const card = volumeQuick.create(api);
    const mono = q(card.root, '.text-switch');
    card.update(state(50, { monoAvailable: false }), api.settings());
    expect([mono.disabled, mono.title]).toEqual([true, 'msg:popupMonoNeedsPlay']);
    card.update(state(50), api.settings());
    expect([mono.disabled, mono.title]).toEqual([false, '']);
  });

  it('the wheel over the header steps the volume, not over the mono row', () => {
    const api = fakeApi();
    const card = volumeQuick.create(api);
    document.body.append(card.root);
    wheel(q(card.root, '.card-header h2'), 3);
    expect(api.run).toHaveBeenCalledWith('step', -1);
    wheel(q(card.root, '.text-switch'), 3);
    expect(api.run).toHaveBeenCalledOnce();
  });
});

describe('textSwitch', () => {
  it('reports the opposite of its state and shows the state inside', () => {
    const onChange = vi.fn();
    const sw = textSwitch({ label: 'Mono', onText: 'ON', offText: 'OFF', onChange });
    expect([sw.root.getAttribute('role'), sw.root.getAttribute('aria-label'), sw.root.textContent]).toEqual(['switch', 'Mono', 'OFF']);
    sw.root.click();
    expect(onChange).toHaveBeenLastCalledWith(true);
    sw.set(true);
    expect(sw.root.textContent).toBe('ON');
    sw.root.click();
    expect(onChange).toHaveBeenLastCalledWith(false);
  });
});
