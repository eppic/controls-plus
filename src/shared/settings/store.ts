import { browser } from 'wxt/browser';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from './schema';

const STORAGE_KEY = 'yontrols.settings';
const EXPORT_FORMAT = 'yontrols-settings';

export async function loadSettings(): Promise<Settings> {
  const data = await browser.storage.sync.get(STORAGE_KEY);
  return normalizeSettings(data[STORAGE_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.sync.set({ [STORAGE_KEY]: normalizeSettings(settings) });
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
    if (area === 'sync' && STORAGE_KEY in changes) onChange(normalizeSettings(changes[STORAGE_KEY].newValue));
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
