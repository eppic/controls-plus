import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { renderFeatureSections } from '@/shared/ui/feature-sections';
import { renderIcons } from '@/shared/ui/icons';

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
