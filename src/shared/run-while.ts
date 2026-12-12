import type { Settings } from './settings/schema';
import { loadSettings, watchSettings } from './settings/store';

/**
 * Runs `start` while `enabled` holds for the settings, until `signal` aborts: started when
 * it becomes true, its signal aborted when it becomes false.
 */
export async function runWhile(
  enabled: (s: Settings) => boolean,
  start: (signal: AbortSignal) => void,
  signal: AbortSignal,
): Promise<void> {
  let running: AbortController | null = null;
  const sync = (s: Settings) => {
    if (signal.aborted) return;
    if (enabled(s) && !running) {
      running = new AbortController();
      start(running.signal);
    } else if (!enabled(s) && running) {
      running.abort();
      running = null;
    }
  };
  const unwatch = watchSettings(sync);
  signal.addEventListener(
    'abort',
    () => {
      unwatch();
      running?.abort();
    },
    { once: true },
  );
  sync(await loadSettings());
}
