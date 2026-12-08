import { browser } from 'wxt/browser';

type GetMessage = (key: string, substitutions?: string | string[]) => string;

export function t(key: string, substitutions?: string | string[]): string {
  return (browser.i18n.getMessage as GetMessage)(key, substitutions) || key;
}

/**
 * Fills elements marked with `data-i18n` (text), `data-i18n-title` and `data-i18n-aria-label`.
 */
export function localizeDocument(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria-label]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel!));
  }
}

export function formatNumber(n: number, maxFractionDigits = 2): string {
  return new Intl.NumberFormat(browser.i18n.getUILanguage(), { maximumFractionDigits: maxFractionDigits }).format(n);
}

/** Percentage in the user's locale, e.g. "50%" or "50 %"; `n` is in percent. */
export function formatPercent(n: number): string {
  return new Intl.NumberFormat(browser.i18n.getUILanguage(), { style: 'percent', maximumFractionDigits: 0 }).format(n / 100);
}
