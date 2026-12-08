import { browser } from 'wxt/browser';
import { readSystemAccent, type Rgb } from '@/shared/color';
import type { Settings } from '@/shared/settings/schema';
import { loadSettings, watchSettings } from '@/shared/settings/store';
import { resolveTheme, themeVariablesCss, type ThemeState } from './palette';
import { accentRule, STATIC_ACCENT_RULES, STATIC_THEME_RULES, TokenCollector } from './remap';

const CACHE_KEY = 'yontrols.themeCache';
/** Upper bound for cached rules, so rules of old YouTube versions don't pile up. */
const CACHE_MAX_RULES = 3000;
const SCAN_DELAY_MS = 150;
const CACHE_SAVE_DELAY_MS = 3000;
/** Extra scans after load, for rules YouTube inserts without adding a stylesheet. */
const LATE_SCANS_MS = [1000, 4000, 10000];

interface Cache {
  tokens: string[];
  accent: string[];
}

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

async function loadCache(): Promise<Cache> {
  try {
    const raw = (await browser.storage.local.get(CACHE_KEY))[CACHE_KEY] as Partial<Cache> | undefined;
    return { tokens: isStringArray(raw?.tokens) ? raw.tokens : [], accent: isStringArray(raw?.accent) ? raw.accent : [] };
  } catch {
    return { tokens: [], accent: [] };
  }
}

/** Newest first, without duplicates, capped. */
const mergeRules = (fresh: Iterable<string>, old: string[]) => [...new Set([...fresh, ...old])].slice(0, CACHE_MAX_RULES);

/** Cached rules first, so fresh ones win where both define the same thing. */
const withCached = (fresh: Iterable<string>, cached: string[]) => {
  const set = new Set(fresh);
  return [...cached.filter((r) => !set.has(r)), ...set];
};

type Visit = (selector: string, prop: string, value: string, conditions: string[]) => void;

/** Calls `visit` for every declaration of every style rule, with its `@media`/`@supports` conditions. */
function walkRules(list: CSSRuleList, conditions: string[], visit: Visit): void {
  for (const rule of list) {
    if ('selectorText' in rule && 'style' in rule) {
      const { selectorText, style } = rule as CSSStyleRule;
      for (let i = 0; i < style.length; i++) {
        const prop = style.item(i);
        visit(selectorText, prop, style.getPropertyValue(prop), conditions);
      }
    } else if ('cssRules' in rule && !('containerName' in rule)) {
      const group = rule as CSSGroupingRule & { conditionText?: string; media?: MediaList };
      const cond = group.media ? `@media ${group.media.mediaText}` : group.conditionText ? `@supports ${group.conditionText}` : null;
      walkRules(group.cssRules, cond ? [...conditions, cond] : conditions, visit);
    }
  }
}

/**
 * Applies the theme, the system accent color or the user's CSS to YouTube. Runs at document_start,
 * so cached overrides apply before YouTube paints; fresh ones follow as stylesheets load.
 */
export async function startTheme(signal: AbortSignal): Promise<void> {
  const style = document.createElement('style');
  style.id = 'yontrols-theme';

  const tokens = new TokenCollector();
  const accentRules = new Set<string>();
  /** Rule count per scanned sheet; a sheet is scanned again when it grows. */
  const scanned = new WeakMap<CSSStyleSheet, number>();
  let tokenRules: string[] = [];

  const [settings, cache] = await Promise.all([loadSettings(), loadCache()]);
  if (signal.aborted) return;
  let current: Settings = settings;
  let systemAccent: Rgb | null = readSystemAccent();
  let state: ThemeState = resolveTheme(current, systemAccent);

  const render = () => {
    if (state.mode === 'off') {
      style.remove();
      return;
    }
    if (!style.isConnected) document.documentElement.append(style);
    if (state.mode === 'css') {
      style.textContent = state.css;
      return;
    }
    const parts = [themeVariablesCss(state), ...STATIC_ACCENT_RULES];
    if (state.mode === 'theme') parts.push(...STATIC_THEME_RULES, ...withCached(tokenRules, cache.tokens));
    parts.push(...withCached(accentRules, cache.accent));
    style.textContent = parts.join('\n');
  };

  let saveTimer = 0;
  const saveCache = () => {
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      cache.tokens = mergeRules(tokenRules, cache.tokens);
      cache.accent = mergeRules(accentRules, cache.accent);
      void browser.storage.local.set({ [CACHE_KEY]: cache });
    }, CACHE_SAVE_DELAY_MS);
  };

  const scan = () => {
    if (state.mode !== 'accent' && state.mode !== 'theme') return;
    let changed = false;
    for (const sheet of document.styleSheets) {
      if (sheet.ownerNode === style) continue;
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue; // Cross-origin (e.g. Google Fonts): no colors of interest.
      }
      if (scanned.get(sheet) === rules.length) continue;
      scanned.set(sheet, rules.length);
      changed = true;
      walkRules(rules, [], (selector, prop, value, conditions) => {
        tokens.add(selector, prop, value);
        const rule = accentRule(selector, prop, value, conditions);
        if (rule) accentRules.add(rule);
      });
    }
    if (!changed) return;
    tokenRules = tokens.rules();
    render();
    saveCache();
  };

  let scanTimer = 0;
  const scheduleScan = () => {
    clearTimeout(scanTimer);
    scanTimer = window.setTimeout(scan, SCAN_DELAY_MS);
  };

  const update = () => {
    state = resolveTheme(current, systemAccent);
    render();
    scan();
  };

  update();
  // Last in the document, so our rules win over YouTube's at equal specificity.
  document.addEventListener('DOMContentLoaded', () => style.isConnected && document.documentElement.append(style), { signal });

  // New <style> and <link> elements, and stylesheets finishing to load.
  const observer = new MutationObserver((records) => {
    if (records.some((r) => [...r.addedNodes].some((n) => n.nodeName === 'STYLE' || n.nodeName === 'LINK'))) scheduleScan();
  });
  observer.observe(document, { childList: true, subtree: true });
  document.addEventListener('load', (e) => e.target instanceof HTMLLinkElement && scheduleScan(), { capture: true, signal });
  document.addEventListener('yt-navigate-finish', scheduleScan, { signal });
  window.addEventListener('load', () => LATE_SCANS_MS.forEach((ms) => setTimeout(scan, ms)), { once: true, signal });

  // The system accent color can change while YouTube is open.
  window.addEventListener(
    'focus',
    () => {
      const next = readSystemAccent();
      if (next?.r === systemAccent?.r && next?.g === systemAccent?.g && next?.b === systemAccent?.b) return;
      systemAccent = next;
      update();
    },
    { signal },
  );

  const unwatch = watchSettings((s) => {
    current = s;
    update();
  });

  signal.addEventListener('abort', () => {
    observer.disconnect();
    unwatch();
    clearTimeout(scanTimer);
    clearTimeout(saveTimer);
    style.remove();
  });
}
