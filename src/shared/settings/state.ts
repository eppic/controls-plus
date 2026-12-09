import type { Settings } from './schema';
import { saveSettings } from './store';

type Listener = (s: Settings) => void;
/** Stores the settings; a returned promise rejects if storage refuses them (e.g. sync storage is full). */
type Save = (s: Settings) => unknown;

/** The settings of an extension page: one place that changes, saves and announces them. */
export interface SettingsState {
  get(): Settings;
  /** Changes a copy of the settings, saves it and tells every subscriber. */
  update(mutate: (s: Settings) => void): void;
  /** Takes settings from elsewhere (storage, an import) and tells every subscriber; `save` also stores them. */
  replace(s: Settings, options?: { save?: boolean }): void;
  /** Called on every change, in the order of subscription. */
  subscribe(listener: Listener): void;
}

/**
 * `onSaveError` runs when storing fails. The page should then tell the user and show the stored
 * settings again (`replace` with them), so it never shows changes that were not saved.
 */
export function createSettingsState(
  initial: Settings,
  save: Save = saveSettings,
  onSaveError: (error: unknown) => void = () => {},
): SettingsState {
  let current = initial;
  const listeners: Listener[] = [];
  const notify = () => listeners.forEach((l) => l(current));
  const store = (s: Settings) => {
    try {
      Promise.resolve(save(s)).catch(onSaveError);
    } catch (error) {
      onSaveError(error);
    }
  };
  return {
    get: () => current,
    update(mutate) {
      const s = structuredClone(current);
      mutate(s);
      current = s;
      store(s);
      notify();
    },
    replace(s, { save: shouldSave = false } = {}) {
      current = s;
      if (shouldSave) store(s);
      notify();
    },
    subscribe(listener) {
      listeners.push(listener);
    },
  };
}
