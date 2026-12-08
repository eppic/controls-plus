import { browser } from 'wxt/browser';

const GLOBAL_SAVE_DELAY_MS = 500;

/**
 * Remembers a feature's last value per tab (sessionStorage, survives reloads of the tab)
 * and globally across tabs (extension storage, local to this device).
 */
export class ValueMemory {
  /** Last value used in any tab. */
  global: number | null = null;
  private saveTimer = 0;

  /** `valid` turns a stored value into a usable one, or null. */
  constructor(
    private readonly tabKey: string,
    private readonly globalKey: string,
    private readonly valid: (v: unknown) => number | null,
  ) {}

  async init(signal: AbortSignal): Promise<void> {
    const data = await browser.storage.local.get(this.globalKey);
    this.global = this.valid(data[this.globalKey]);
    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && this.globalKey in changes) this.global = this.valid(changes[this.globalKey]!.newValue);
    };
    browser.storage.onChanged.addListener(listener);
    signal.addEventListener('abort', () => {
      browser.storage.onChanged.removeListener(listener);
      clearTimeout(this.saveTimer);
    });
  }

  readTab(): number | null {
    try {
      const raw = sessionStorage.getItem(this.tabKey);
      return raw === null ? null : this.valid(Number(raw));
    } catch {
      return null;
    }
  }

  save(value: number): void {
    try {
      sessionStorage.setItem(this.tabKey, String(value));
    } catch {
      // Storage blocked; the in-memory value still works.
    }
    this.global = value;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(
      () => void browser.storage.local.set({ [this.globalKey]: value }),
      GLOBAL_SAVE_DELAY_MS,
    );
  }
}

/** A finite number within [min, max], else null. */
export const numberIn =
  (min: number, max: number) =>
  (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
