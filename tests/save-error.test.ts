import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { showSaveError } from '@/shared/ui/save-error';

describe('showSaveError', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('shows one snackbar, announced as an alert, and hides it after a while', () => {
    vi.useFakeTimers();
    vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => key);
    showSaveError();
    showSaveError();
    const bars = document.querySelectorAll<HTMLElement>('.snackbar');
    expect(bars).toHaveLength(1);
    expect(bars[0]!.getAttribute('role')).toBe('alert');
    expect(bars[0]!.hidden).toBe(false);
    expect(bars[0]!.textContent).toBe('settingsSaveFailed');

    vi.advanceTimersByTime(10_000);
    expect(bars[0]!.hidden).toBe(true);
  });
});
