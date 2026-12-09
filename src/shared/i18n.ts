import { browser } from 'wxt/browser';
import de from '@@/public/_locales/de/messages.json';
import en from '@@/public/_locales/en/messages.json';
import type { Language } from './settings/schema';

type GetMessage = (key: string, substitutions?: string | string[]) => string;
type Messages = Record<string, { message: string }>;

/**
 * The browser picks the locale of `browser.i18n` itself and can't be told otherwise,
 * so a language chosen in the settings is served from bundled copies of the messages.
 */
const BUNDLED: Record<Exclude<Language, 'system'>, Messages> = { en, de };

let chosen: Exclude<Language, 'system'> | null = null;

/** Switches the language of `t` and the number formats; 'system' follows the browser. */
export function setLanguage(language: Language): void {
  chosen = language === 'system' ? null : language;
}

/** The locale in use, e.g. for `Intl` formats and the `lang` attribute. */
export function currentLocale(): string {
  return chosen ?? browser.i18n.getUILanguage();
}

/** Fills `$1`…`$9` like `browser.i18n.getMessage`; `$$` is a literal `$`. */
function substitute(message: string, substitutions: string | string[] = []): string {
  const subs = Array.isArray(substitutions) ? substitutions : [substitutions];
  return message.replace(/\$(\$|[1-9])/g, (_, c: string) => (c === '$' ? '$' : (subs[Number(c) - 1] ?? '')));
}

export function t(key: string, substitutions?: string | string[]): string {
  if (chosen) {
    const message = BUNDLED[chosen][key]?.message ?? BUNDLED.en[key]?.message;
    return message === undefined ? key : substitute(message, substitutions);
  }
  return (browser.i18n.getMessage as GetMessage)(key, substitutions) || key;
}

/**
 * Fills elements marked with `data-i18n` (text), `data-i18n-title` and `data-i18n-aria-label`.
 */
export function localizeDocument(root: ParentNode = document): void {
  if (root === document) document.documentElement.lang = currentLocale();
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria-label]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel!));
  }
}

export function formatNumber(n: number, maxFractionDigits = 2): string {
  return new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: maxFractionDigits }).format(n);
}

/** Percentage in the user's locale, e.g. "50%" or "50 %"; `n` is in percent. */
export function formatPercent(n: number): string {
  return new Intl.NumberFormat(currentLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(n / 100);
}
