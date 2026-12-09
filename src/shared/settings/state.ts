import type { Settings } from './schema';
import { saveSettings } from './store';

type Listener = (s: Settings) => void;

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

export function createSettingsState(initial: Settings, save: Listener = (s) => void saveSettings(s)): SettingsState {
  let current = initial;
  const listeners: Listener[] = [];
  const notify = () => listeners.forEach((l) => l(current));
  return {
    get: () => current,
    update(mutate) {
      const s = structuredClone(current);
      mutate(s);
      current = s;
      save(s);
      notify();
    },
    replace(s, { save: store = false } = {}) {
      current = s;
      if (store) save(s);
      notify();
    },
    subscribe(listener) {
      listeners.push(listener);
    },
  };
}
