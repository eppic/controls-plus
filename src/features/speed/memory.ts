import { browser } from 'wxt/browser';

const TAB_KEY = 'yontrols.speed';
const GLOBAL_KEY = 'yontrols.speed.global';
const GLOBAL_SAVE_DELAY_MS = 500;

const validSpeed = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/**
 * Remembers the last speed per tab (sessionStorage, survives reloads of the tab)
 * and globally across tabs (extension storage, local to this device).
 */
export class SpeedMemory {
  /** Last speed used in any tab. */
  global: number | null = null;
  private saveTimer = 0;

  async init(signal: AbortSignal): Promise<void> {
    const data = await browser.storage.local.get(GLOBAL_KEY);
    this.global = validSpeed(data[GLOBAL_KEY]);
    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && GLOBAL_KEY in changes) this.global = validSpeed(changes[GLOBAL_KEY]!.newValue);
    };
    browser.storage.onChanged.addListener(listener);
    signal.addEventListener('abort', () => {
      browser.storage.onChanged.removeListener(listener);
      clearTimeout(this.saveTimer);
    });
  }

  readTab(): number | null {
    try {
      return validSpeed(Number(sessionStorage.getItem(TAB_KEY)));
    } catch {
      return null;
    }
  }

  save(speed: number): void {
    try {
      sessionStorage.setItem(TAB_KEY, String(speed));
    } catch {
      // Storage blocked; the in-memory speed still works.
    }
    this.global = speed;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void browser.storage.local.set({ [GLOBAL_KEY]: speed }), GLOBAL_SAVE_DELAY_MS);
  }
}
