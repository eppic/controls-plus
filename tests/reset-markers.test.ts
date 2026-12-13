import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_SETTINGS, isDefaultSetting, resetSetting, type Settings } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';
import { bindSettings } from '@/shared/ui/bind-settings';
import { renderFeatureSections } from '@/shared/ui/feature-sections';
import { renderResetMarkers } from '@/shared/ui/reset-markers';

const settings = (mutate: (s: Settings) => void = () => {}) => {
  const s = structuredClone(DEFAULT_SETTINGS);
  mutate(s);
  return s;
};

describe('isDefaultSetting / resetSetting', () => {
  it('compares values with the defaults', () => {
    expect(isDefaultSetting(settings(), 'speed.step')).toBe(true);
    expect(isDefaultSetting(settings((s) => (s.speed.step = 0.25)), 'speed.step')).toBe(false);
    expect(isDefaultSetting(settings((s) => (s.speed.enabled = false)), 'speed.enabled')).toBe(false);
  });

  it('compares lists in any order', () => {
    const d = DEFAULT_SETTINGS.speed.wheelModifiers;
    expect(isDefaultSetting(settings((s) => (s.speed.wheelModifiers = [...d].reverse())), 'speed.wheelModifiers')).toBe(true);
    expect(isDefaultSetting(settings((s) => (s.speed.wheelModifiers = [...d, 'alt'])), 'speed.wheelModifiers')).toBe(false);
    expect(isDefaultSetting(settings((s) => (s.speed.wheelModifiers = [])), 'speed.wheelModifiers')).toBe(false);
  });

  it('resets one setting and leaves the others', () => {
    const s = settings((s) => {
      s.speed.step = 0.25;
      s.speed.wheelModifiers = ['shift'];
    });
    resetSetting(s, 'speed.wheelModifiers');
    expect(s.speed.wheelModifiers).toEqual(DEFAULT_SETTINGS.speed.wheelModifiers);
    expect(s.speed.wheelModifiers).not.toBe(DEFAULT_SETTINGS.speed.wheelModifiers);
    expect(s.speed.step).toBe(0.25);
  });
});

describe('renderResetMarkers', () => {
  beforeEach(() => {
    vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('en');
    vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string, subs?: string | (string | number)[]) =>
      subs === undefined ? `msg:${key}` : `msg:${key}(${[subs].flat().join('|')})`,
    );
  });

  const setup = (s: Settings) => {
    document.body.innerHTML = `
      <section data-feature="speed">
        <label class="row"><span data-i18n="a">Resume</span><input type="checkbox" class="switch" data-setting="speed.resetOnPlay" /></label>
        <div class="row"><div><label for="step" data-i18n="b">Step</label><p class="hint">h</p></div>
          <select id="step" data-setting="speed.step"><option value="0.1">0.1×</option><option value="0.25">0.25×</option></select></div>
        <div class="row"><label for="def" data-i18n="c">Default</label><input id="def" type="number" data-setting="speed.defaultSpeed" /></div>
        <div class="row row--stack"><span data-i18n="d">Click</span>
          <label class="choice"><input type="radio" name="m" value="toggle" data-setting="speed.clickMode" /><span>Toggle</span></label>
          <label class="choice"><input type="radio" name="m" value="fixed" data-setting="speed.clickMode" /><span>Fixed</span></label></div>
        <div class="row row--stack"><span data-i18n="e">Wheel</span><div class="choices">
          <label class="choice"><input type="checkbox" value="ctrl" data-setting="speed.wheelModifiers" /><span>Ctrl</span></label>
          <label class="choice"><input type="checkbox" value="shift" data-setting="speed.wheelModifiers" /><span>Shift</span></label></div></div>
      </section>
      <input data-setting="volume.step" />`;
    renderFeatureSections();
    const state = createSettingsState(s, () => {});
    bindSettings(document, state);
    renderResetMarkers(document, state);
    return state;
  };
  const marker = (path: string) => document.querySelector<HTMLElement>(`[data-reset-setting="${path}"]`);

  it('puts a marker after the name of every setting, hidden while it has its default', () => {
    setup(settings());
    for (const [path, name] of [
      ['speed.enabled', 'H2'],
      ['speed.resetOnPlay', 'SPAN'],
      ['speed.step', 'LABEL'],
      ['speed.defaultSpeed', 'LABEL'],
      ['speed.clickMode', 'SPAN'],
      ['speed.wheelModifiers', 'SPAN'],
    ] as const) {
      const m = marker(path)!;
      expect(m.hidden, path).toBe(true);
      expect(m.previousElementSibling!.tagName, path).toBe(name);
      expect(m.parentElement!.className).toBe('setting-name');
    }
    // One marker for radios and list checkboxes; none without a name.
    expect(document.querySelectorAll('[data-reset-setting="speed.clickMode"]')).toHaveLength(1);
    expect(marker('volume.step')).toBeNull();
  });

  it('shows changed settings with their default in the tooltip', () => {
    setup(
      settings((s) => {
        s.speed.enabled = false;
        s.speed.resetOnPlay = true;
        s.speed.step = 0.25;
        s.speed.defaultSpeed = 2;
        s.speed.clickMode = 'fixed';
        s.speed.wheelModifiers = ['ctrl', 'shift'];
      }),
    );
    expect(marker('speed.enabled')!.title).toBe('msg:settingReset(msg:settingOn)');
    expect(marker('speed.resetOnPlay')!.title).toBe('msg:settingReset(msg:settingOff)');
    expect(marker('speed.step')!.title).toBe('msg:settingReset(0.1×)');
    expect(marker('speed.defaultSpeed')!.title).toBe('msg:settingReset(1.5×)');
    expect(marker('speed.clickMode')!.title).toBe('msg:settingReset(Toggle)');
    expect(marker('speed.wheelModifiers')!.title).toBe('msg:settingReset(Ctrl)');
    expect(marker('speed.step')!.getAttribute('aria-label')).toBe(marker('speed.step')!.title);
    for (const m of document.querySelectorAll<HTMLElement>('[data-reset-setting]')) expect(m.hidden).toBe(false);
  });

  it('a click resets the setting without toggling the switch of its label', () => {
    const state = setup(settings((s) => (s.speed.resetOnPlay = true)));
    marker('speed.resetOnPlay')!.click();
    expect(state.get().speed.resetOnPlay).toBe(false);
    expect(document.querySelector<HTMLInputElement>('[data-setting="speed.resetOnPlay"]')!.checked).toBe(false);
    expect(marker('speed.resetOnPlay')!.hidden).toBe(true);
  });

  it('Enter resets too; follows changes from elsewhere', () => {
    const state = setup(settings());
    state.update((s) => (s.speed.step = 0.25));
    expect(marker('speed.step')!.hidden).toBe(false);
    marker('speed.step')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(state.get().speed.step).toBe(0.1);
    expect(marker('speed.step')!.hidden).toBe(true);
  });

  it('does nothing inside a disabled fieldset', () => {
    const state = setup(
      settings((s) => {
        s.speed.enabled = false;
        s.speed.step = 0.25;
      }),
    );
    marker('speed.step')!.click();
    expect(state.get().speed.step).toBe(0.25);
    // The feature switch in the header stays usable.
    marker('speed.enabled')!.click();
    expect(state.get().speed.enabled).toBe(true);
  });
});
