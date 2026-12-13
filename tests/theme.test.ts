import { describe, expect, it } from 'vitest';
import { applyPageTheme } from '@/features/theme/page-theme';
import { accentForWhiteText, contrastIssues, readableAccent, resolveTheme, themeVariablesCss } from '@/features/theme/palette';
import { accentRule, replaceReds, TokenCollector, tokenRole, tokenScope } from '@/features/theme/remap';
import { contrast, parseColor } from '@/shared/color';
import { DEFAULT_SETTINGS, findTheme, MAX_USER_THEMES, normalizeSettings, type Settings } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';
import { loadSettings, saveSettings } from '@/shared/settings/store';
import { THEME_PRESETS } from '@/shared/settings/theme-presets';
import { bindSettings } from '@/shared/ui/bind-settings';

const rgb = (s: string) => parseColor(s)!;
const WHITE = rgb('#fff');
const settings = (mutate: (s: Settings) => void = () => {}) => {
  const s = structuredClone(DEFAULT_SETTINGS);
  mutate(s);
  return s;
};

describe('color', () => {
  it('parses hex, rgb() and names', () => {
    expect(parseColor('#f03')).toEqual({ r: 255, g: 0, b: 51, a: 1 });
    expect(parseColor('#FF003380')).toMatchObject({ r: 255, g: 0, b: 51, a: 0.502 });
    expect(parseColor('rgb(255, 0, 51)')).toEqual({ r: 255, g: 0, b: 51, a: 1 });
    expect(parseColor('rgba(255,255,255,0.1)')).toEqual({ r: 255, g: 255, b: 255, a: 0.1 });
    expect(parseColor('white')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('var(--x)')).toBeNull();
    expect(parseColor('#12345')).toBeNull();
  });

  it('computes WCAG contrast', () => {
    expect(contrast(WHITE, rgb('#000'))).toBeCloseTo(21);
    expect(contrast(WHITE, WHITE)).toBeCloseTo(1);
  });

  it('adjusts accents in CSS: lightness clamped, hue and chroma kept', () => {
    expect(readableAccent('AccentColor')).toBe('oklch(from AccentColor clamp(0.55, l, 0.65) c h)');
    expect(accentForWhiteText('#3daee9')).toBe('oklch(from #3daee9 calc(min(l, 0.5) - 0) c h)');
    expect(accentForWhiteText('#3daee9', 0.06)).toBe('oklch(from #3daee9 calc(min(l, 0.5) - 0.06) c h)');
  });
});

describe('tokenScope', () => {
  it('recognizes page-wide token rules', () => {
    expect(tokenScope('[dark], html[dark]')).toEqual({ scope: 'dark', variant: '' });
    expect(tokenScope('[light], html')).toEqual({ scope: 'light', variant: '' });
    expect(tokenScope(':root')).toEqual({ scope: 'base', variant: '' });
    expect(tokenScope('[color-version="v2_0"] [dark], html[color-version="v2_0"][dark]')).toEqual({ scope: 'dark', variant: 'v2_0' });
  });
  it('ignores component rules', () => {
    expect(tokenScope('ytd-app')).toBeNull();
    expect(tokenScope('[dark] .foo')).toBeNull();
  });
});

describe('tokenRole', () => {
  it('maps known dark/light pairs to theme colors', () => {
    expect(tokenRole(rgb('#0f0f0f'), rgb('#fff'))).toBe('var(--controlsplus-theme-bg)');
    expect(tokenRole(rgb('#f1f1f1'), rgb('#0f0f0f'))).toBe('var(--controlsplus-theme-text)');
    expect(tokenRole(rgb('#3ea6ff'), rgb('#065fd4'))).toBe('var(--controlsplus-theme-link)');
  });
  it('turns translucent layers into tints of text or background', () => {
    expect(tokenRole(rgb('rgba(255,255,255,0.2)'), rgb('rgba(0,0,0,0.1)'))).toContain('--controlsplus-theme-text) 15%');
    expect(tokenRole(rgb('rgba(15,15,15,0.6)'), rgb('rgba(255,255,255,0.6)'))).toContain('--controlsplus-theme-bg) 60%');
  });
  it('keeps colors that are the same in both modes (video overlays) or unknown', () => {
    expect(tokenRole(WHITE, WHITE)).toBeNull();
    expect(tokenRole(rgb('#2ba640'), rgb('#107516'))).toBeNull();
  });
});

describe('TokenCollector', () => {
  it('pairs dark and light definitions from different rules', () => {
    const c = new TokenCollector();
    c.add('[light], html', '--tabc', '#fff');
    c.add('[dark], html[dark]', '--tabc', '#0f0f0f');
    c.add('ytd-app', '--tother', '#0f0f0f');
    c.add('[dark]', 'color', '#0f0f0f');
    expect(c.rules()).toEqual([':root, [dark], [light] { --tabc: var(--controlsplus-theme-bg) !important; }']);
  });
  it('uses the base value for a mode without its own definition', () => {
    const c = new TokenCollector();
    c.add(':root', '--tx', '#aaa');
    c.add('[light]', '--tx', '#606060');
    expect(c.rules()[0]).toContain('--tx: var(--controlsplus-theme-text2)');
  });
});

describe('replaceReds / accentRule', () => {
  it("replaces the progress bar's gradient", () => {
    expect(replaceReds('linear-gradient(90deg, rgb(255, 0, 51) 80%, rgb(255, 39, 145))')).toBe(
      'linear-gradient(90deg, var(--controlsplus-theme-accent) 80%, var(--controlsplus-theme-accent-end))',
    );
  });
  it('replaces reds in fallbacks and keeps their alpha', () => {
    expect(replaceReds('var(--yt-sys-color-baseline--static-brand-red,#f03)')).toBe(
      'var(--yt-sys-color-baseline--static-brand-red,var(--controlsplus-theme-accent))',
    );
    expect(replaceReds('rgba(225,0,45,0.9)')).toBe('color-mix(in srgb, var(--controlsplus-theme-accent) 90%, transparent)');
  });
  it('leaves other colors alone', () => {
    expect(replaceReds('#ff2791')).toBeNull();
    expect(replaceReds('#f57')).toBeNull();
    expect(replaceReds('rgb(255, 0, 510)')).toBeNull();
  });
  it('builds an !important override inside the same media query', () => {
    expect(accentRule('.ytp-swatch-color', 'color', '#f03', ['@media (min-width: 1px)'])).toBe(
      '@media (min-width: 1px) { .ytp-swatch-color { color: var(--controlsplus-theme-accent) !important; } }',
    );
  });
});

const midnight = THEME_PRESETS[0]!.colors;
const own = (id: string, colors = midnight) => ({ id, name: 'Mine', colors: { ...colors } });

describe('resolveTheme', () => {
  it('is off by default', () => {
    expect(resolveTheme(settings()).mode).toBe('off');
    expect(themeVariablesCss(resolveTheme(settings()))).toBe('');
  });
  it("uses the system's accent color, made readable in CSS", () => {
    const state = resolveTheme(settings((s) => (s.theme.mode = 'accent')));
    expect(state.mode).toBe('accent');
    expect(state.accent).toBe(readableAccent('AccentColor'));
    expect(themeVariablesCss(state)).toContain(`--controlsplus-theme-accent: ${readableAccent('AccentColor')}`);
    expect(themeVariablesCss(state)).not.toContain('--controlsplus-theme-bg');
  });
  it('applies the selected built-in theme', () => {
    const css = themeVariablesCss(resolveTheme(settings((s) => (s.theme.mode = 'custom'))));
    expect(css).toContain(`--controlsplus-theme-bg: ${midnight.background}`);
    expect(css).toContain('color-scheme: dark');
  });
  it('applies an own theme', () => {
    const state = resolveTheme(
      settings((s) => {
        s.theme.mode = 'custom';
        s.theme.themes = [own('own-1', THEME_PRESETS[4]!.colors)];
        s.theme.selected = 'own-1';
      }),
    );
    expect(state.colors?.background).toBe('#faf2e2');
    expect(themeVariablesCss(state)).toContain('color-scheme: light');
  });
  it('passes own CSS on, unless empty', () => {
    expect(resolveTheme(settings((s) => ((s.theme.mode = 'css'), (s.theme.css = 'a { b: c }'))))).toMatchObject({ mode: 'css', css: 'a { b: c }' });
    expect(resolveTheme(settings((s) => ((s.theme.mode = 'css'), (s.theme.css = '  ')))).mode).toBe('off');
  });
});

describe('theme presets', () => {
  it('have readable colors', () => {
    // Unicorn is a deliberately loud theme, kept as designed despite its low contrast.
    for (const p of THEME_PRESETS.filter((p) => p.id !== 'unicorn')) expect(contrastIssues(p.colors), p.id).toEqual([]);
  });
  it('report hard-to-read colors', () => {
    expect(contrastIssues({ ...midnight, text: '#161b24' })).toEqual(['text']);
  });
});

describe('theme settings', () => {
  it('validates the mode and the selected theme', () => {
    expect(normalizeSettings({ theme: { mode: 'rainbow' } }).theme.mode).toBe('off');
    expect(normalizeSettings({ theme: { selected: 'gone' } }).theme.selected).toBe('midnight');
    expect(normalizeSettings({ theme: { selected: 'paper' } }).theme.selected).toBe('paper');
  });
  it('keeps valid own themes and drops broken ones', () => {
    const s = normalizeSettings({
      theme: {
        themes: [
          { ...own('own-1'), colors: { ...midnight, background: '#ABCDEF' } },
          own('own-1'), // duplicate id
          own('midnight'), // built-in id
          { ...own('own-2'), colors: { ...midnight, text: 'red' } },
          { id: 'own-3', name: 5, colors: midnight },
        ],
        selected: 'own-3',
      },
    });
    expect(s.theme.themes.map((x) => x.id)).toEqual(['own-1', 'own-3']);
    expect(s.theme.themes[0]!.colors.background).toBe('#abcdef');
    expect(s.theme.themes[1]!.name).toBe('');
    expect(findTheme(s, 'own-3')).toEqual(midnight);
    expect(s.theme.selected).toBe('own-3');
  });
  it('limits own themes, but not the CSS', () => {
    const many = Array.from({ length: MAX_USER_THEMES + 5 }, (_, i) => own(`own-${i}`));
    const s = normalizeSettings({ theme: { themes: many, css: 'x'.repeat(200_000) } });
    expect(s.theme.themes).toHaveLength(MAX_USER_THEMES);
    expect(s.theme.css).toHaveLength(200_000);
  });
  it('keeps the CSS in local storage, outside the synced settings', async () => {
    const css = 'ytd-app { color: red; }\n'.repeat(5000);
    await saveSettings(settings((s) => ((s.theme.mode = 'css'), (s.theme.css = css))));
    expect((await loadSettings()).theme.css).toBe(css);
    const { browser } = await import('wxt/browser');
    const synced = (await browser.storage.sync.get('controlsplus.settings'))['controlsplus.settings'] as Settings;
    expect(synced.theme).toMatchObject({ mode: 'css', css: '' });
    expect(JSON.stringify(synced).length).toBeLessThan(8192);
  });
});

describe('bindSettings conditions', () => {
  it('shows elements for a matching value and binds text areas', () => {
    document.body.innerHTML = `
      <input type="radio" name="m" value="off" data-setting="theme.mode">
      <input type="radio" name="m" value="css" data-setting="theme.mode">
      <section data-shows="theme.mode=css"><textarea data-setting="theme.css"></textarea></section>`;
    let s = settings();
    bindSettings(document, createSettingsState(s, (next) => (s = next)));
    const section = document.querySelector('section')!;
    expect(section.hidden).toBe(true);
    const css = document.querySelector<HTMLInputElement>('input[value="css"]')!;
    css.checked = true;
    css.dispatchEvent(new Event('change'));
    expect(s.theme.mode).toBe('css');
    expect(section.hidden).toBe(false);
    const area = document.querySelector('textarea')!;
    area.value = 'a { b: c }';
    area.dispatchEvent(new Event('change'));
    expect(s.theme.css).toBe('a { b: c }');
  });
});

describe('applyPageTheme', () => {
  it("sets a custom theme's colors and scheme on extension pages and removes them again", () => {
    const root = document.createElement('div');
    const paper = settings((s) => {
      s.theme.mode = 'custom';
      s.theme.selected = 'paper';
    });
    const colors = findTheme(paper, 'paper')!;
    applyPageTheme(paper, root);
    expect(root.style.getPropertyValue('--bg')).toBe(colors.background);
    expect(root.style.getPropertyValue('--surface')).toBe(colors.surface);
    expect(root.style.getPropertyValue('--text')).toBe(colors.text);
    expect(root.style.getPropertyValue('--text-secondary')).toBe(colors.textSecondary);
    expect(root.style.getPropertyValue('color-scheme')).toBe('light');
    applyPageTheme(settings((s) => ((s.theme.mode = 'custom'), (s.theme.selected = 'black'))), root);
    expect(root.style.getPropertyValue('color-scheme')).toBe('dark');
    applyPageTheme(settings(), root);
    for (const p of ['--bg', '--surface', '--surface-hover', '--text', '--text-secondary', '--border', 'color-scheme']) {
      expect(root.style.getPropertyValue(p)).toBe('');
    }
  });

  it("sets the theme's accent on extension pages and removes it again", () => {
    const root = document.createElement('div');
    const black = settings((s) => {
      s.theme.mode = 'custom';
      s.theme.selected = 'black';
    });
    applyPageTheme(black, root);
    const accent = readableAccent('#ff0033');
    expect(root.style.getPropertyValue('--accent')).toBe(accent);
    expect(root.style.getPropertyValue('--accent-strong')).toBe(accentForWhiteText(accent));
    expect(root.style.getPropertyValue('--accent-strong-hover')).toBe(accentForWhiteText(accent, 0.06));
    applyPageTheme(settings(), root);
    expect(root.style.getPropertyValue('--accent')).toBe('');
  });
});
