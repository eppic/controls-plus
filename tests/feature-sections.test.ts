import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { renderFeatureSections } from '@/shared/ui/feature-sections';
import { renderIcons } from '@/shared/ui/icons';
import { modifierConflicts, renderModifierConflicts } from '@/shared/ui/modifier-conflicts';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';

beforeEach(() => {
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `msg:${key}`);
});

describe('renderFeatureSections', () => {
  it('builds header with icon, name and switch, and wraps the content', () => {
    document.body.innerHTML = '<section data-feature="speed"><label class="row">x</label></section>';
    renderFeatureSections();
    const section = document.querySelector('section')!;
    const header = section.querySelector(':scope > header.card-header')!;
    expect(header.querySelector('.card-icon svg')).not.toBeNull();
    expect(header.querySelector('h2')!.textContent).toBe('msg:featureSpeed');
    expect(header.querySelector<HTMLInputElement>('input.switch')!.dataset.setting).toBe('speed.enabled');
    const body = section.querySelector(':scope > fieldset')!;
    expect(body.getAttribute('data-requires')).toBe('speed.enabled');
    expect(body.querySelector('.row')).not.toBeNull();
    expect(section.dataset.requires).toBe('speed.enabled');
  });

  it('ignores unknown features', () => {
    document.body.innerHTML = '<section data-feature="nope"><p>x</p></section>';
    renderFeatureSections();
    expect(document.querySelector('header')).toBeNull();
  });
});

describe('renderIcons', () => {
  it('fills known icons and leaves unknown ones empty', () => {
    document.body.innerHTML = '<span data-icon="keyboard"></span><span data-icon="nope"></span>';
    renderIcons();
    const [known, unknown] = document.querySelectorAll('span');
    expect(known!.querySelector('svg')).not.toBeNull();
    expect(unknown!.querySelector('svg')).toBeNull();
  });
});

describe('modifier conflicts', () => {
  const settings = (speed: string[], volume: string[], volumeOn = true) => {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.speed.wheelModifiers = speed as typeof s.speed.wheelModifiers;
    s.volume.wheelModifiers = volume as typeof s.volume.wheelModifiers;
    s.volume.enabled = volumeOn;
    return s;
  };

  it('finds features with exactly the same modifiers; the earlier one wins', () => {
    const s = settings(['rightButton'], ['rightButton']);
    expect(modifierConflicts(s, 'speed')).toEqual([{ with: 'volume', wins: true }]);
    expect(modifierConflicts(s, 'volume')).toEqual([{ with: 'speed', wins: false }]);
  });

  it('ignores different, empty or disabled ones', () => {
    expect(modifierConflicts(settings(['ctrl'], ['rightButton']), 'volume')).toEqual([]);
    expect(modifierConflicts(settings(['ctrl', 'shift'], ['ctrl']), 'volume')).toEqual([]);
    expect(modifierConflicts(settings([], []), 'volume')).toEqual([]);
    expect(modifierConflicts(settings(['ctrl'], ['ctrl'], false), 'speed')).toEqual([]);
  });

  it('shows a notice under every affected choice', () => {
    document.body.innerHTML = ['speed', 'volume']
      .map((id) => `<p data-modifier-conflict="${id}" hidden><span class="caution-text"></span></p>`)
      .join('');
    renderModifierConflicts(settings(['alt'], ['alt']));
    const [speed, volume] = document.querySelectorAll<HTMLElement>('p');
    expect(speed!.hidden).toBe(false);
    expect(speed!.textContent).toBe('msg:modifiersAlsoUsedBy');
    expect(volume!.textContent).toBe('msg:modifiersTakenBy');
    renderModifierConflicts(settings(['alt'], ['ctrl']));
    expect(speed!.hidden).toBe(true);
    expect(volume!.hidden).toBe(true);
  });
});
