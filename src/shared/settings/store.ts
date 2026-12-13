import { browser } from 'wxt/browser';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from './schema';

const STORAGE_KEY = 'controlsplus.settings';
const EXPORT_FORMAT = 'controlsplus-settings';
/**
 * The user's own CSS has no size limit, so it lives in local storage: sync storage allows
 * only 8 KB per item and 100 KB in all. It is not synced, but export and import include it.
 */
const CSS_KEY = 'controlsplus.settings.css';

function fromStorage(raw: unknown, css: unknown): Settings {
  if (typeof raw !== 'object' || raw === null) return normalizeSettings({ theme: { css } });
  const theme = (raw as { theme?: unknown }).theme;
  return normalizeSettings({ ...raw, theme: { ...(typeof theme === 'object' ? theme : {}), css } });
}

export async function loadSettings(): Promise<Settings> {
  const [sync, local] = await Promise.all([browser.storage.sync.get(STORAGE_KEY), browser.storage.local.get(CSS_KEY)]);
  return fromStorage(sync[STORAGE_KEY], local[CSS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  const s = normalizeSettings(settings);
  await Promise.all([
    browser.storage.sync.set({ [STORAGE_KEY]: { ...s, theme: { ...s.theme, css: '' } } }),
    browser.storage.local.set({ [CSS_KEY]: s.theme.css }),
  ]);
}

export async function updateSettings(mutate: (s: Settings) => void): Promise<Settings> {
  const s = await loadSettings();
  mutate(s);
  await saveSettings(s);
  return s;
}

export async function resetSettings(): Promise<void> {
  await saveSettings(structuredClone(DEFAULT_SETTINGS));
}

/** Calls `onChange` with the new settings whenever they change in any context. Returns an unsubscribe function. */
export function watchSettings(onChange: (s: Settings) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (!(area === 'sync' && STORAGE_KEY in changes) && !(area === 'local' && CSS_KEY in changes)) return;
    void loadSettings().then(onChange);
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}

export function exportSettings(settings: Settings): string {
  return JSON.stringify({ format: EXPORT_FORMAT, version: 1, settings }, null, 2);
}

/** Parses an exported settings file. Throws if it is not one. */
export function parseSettingsExport(json: string): Settings {
  const data: unknown = JSON.parse(json);
  if (typeof data !== 'object' || data === null || (data as { format?: unknown }).format !== EXPORT_FORMAT) {
    throw new Error('Not a settings export');
  }
  return normalizeSettings((data as { settings?: unknown }).settings);
}
