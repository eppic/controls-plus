import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { currentLocale, formatNumber, localizeDocument, setLanguage, t } from '@/shared/i18n';

const ROOT = path.resolve(__dirname, '..');
type Messages = Record<string, { message: string }>;
const load = (lang: string): Messages =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'public', '_locales', lang, 'messages.json'), 'utf8'));
const en = load('en');
const LOCALES = fs.readdirSync(path.join(ROOT, 'public', '_locales')).filter((l) => l !== 'en');
const placeholders = (m: string) => [...new Set(m.match(/\$\d/g) ?? [])].sort();

/** All files below `dir` with one of the given extensions. */
const files = (dir: string, ext: RegExp): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p, ext) : ext.test(e.name) ? [p] : [];
  });

describe('locales', () => {
  it.each(LOCALES)('%s has exactly the English keys and placeholders', (lang) => {
    const other = load(lang);
    expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
    for (const [key, { message }] of Object.entries(en)) {
      expect(other[key]!.message.trim(), key).not.toBe('');
      expect(placeholders(other[key]!.message), key).toEqual(placeholders(message));
    }
  });

  it('every key used in the code exists', () => {
    const used = new Set<string>();
    for (const file of [...files(path.join(ROOT, 'src'), /\.(ts|html)$/), path.join(ROOT, 'wxt.config.ts')]) {
      const text = fs.readFileSync(file, 'utf8');
      for (const re of [
        /\bt\('(\w+)'/g,
        /data-i18n(?:-[\w-]+)?="(\w+)"/g,
        /labelKey: '(\w+)'/g,
        /__MSG_(\w+)__/g,
      ]) {
        for (const m of text.matchAll(re)) used.add(m[1]!);
      }
    }
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((k) => !(k in en))).toEqual([]);
  });
});

describe('chosen language', () => {
  afterEach(() => setLanguage('system'));

  it('serves the chosen locale, with substitutions', () => {
    setLanguage('de');
    expect(t('settingsTitle')).toBe(load('de').settingsTitle!.message);
    expect(t('versionLabel', '1.2.3')).toBe(load('de').versionLabel!.message.replace('$1', '1.2.3'));
    setLanguage('en');
    expect(t('versionLabel', ['1.2.3'])).toBe('Version 1.2.3');
  });

  it('falls back to the key for unknown messages', () => {
    setLanguage('de');
    expect(t('noSuchMessage')).toBe('noSuchMessage');
  });

  it('formats numbers and sets the page language in the chosen locale', () => {
    setLanguage('de');
    expect(currentLocale()).toBe('de');
    expect(formatNumber(1.5)).toBe('1,5');
    setLanguage('en');
    expect(formatNumber(1.5)).toBe('1.5');
    localizeDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('"system" leaves it to the browser', () => {
    setLanguage('de');
    setLanguage('system');
    vi.spyOn(browser.i18n, 'getUILanguage').mockReturnValue('fr');
    expect(currentLocale()).toBe('fr');
    vi.restoreAllMocks();
  });
});
