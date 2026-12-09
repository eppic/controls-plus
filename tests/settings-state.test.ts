import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';

describe('createSettingsState', () => {
  it('changes a copy, saves it and tells subscribers in order', () => {
    const initial = structuredClone(DEFAULT_SETTINGS);
    const save = vi.fn();
    const state = createSettingsState(initial, save);
    const calls: string[] = [];
    state.subscribe((s) => calls.push(`a:${s.speed.step}`));
    state.subscribe((s) => calls.push(`b:${s.speed.step}`));

    state.update((s) => (s.speed.step = 0.5));
    expect(initial.speed.step).toBe(DEFAULT_SETTINGS.speed.step);
    expect(state.get().speed.step).toBe(0.5);
    expect(save).toHaveBeenCalledWith(state.get());
    expect(calls).toEqual(['a:0.5', 'b:0.5']);
  });

  it('takes settings from elsewhere, saving them only when asked', () => {
    const save = vi.fn();
    const state = createSettingsState(structuredClone(DEFAULT_SETTINGS), save);
    const listener = vi.fn();
    state.subscribe(listener);
    const next = structuredClone(DEFAULT_SETTINGS);
    next.volume.step = 10;

    state.replace(next);
    expect(state.get()).toBe(next);
    expect(listener).toHaveBeenCalledWith(next);
    expect(save).not.toHaveBeenCalled();

    state.replace(next, { save: true });
    expect(save).toHaveBeenCalledWith(next);
  });

  it('reports a failed save instead of losing it silently', async () => {
    const error = new Error('QuotaExceededError');
    const onSaveError = vi.fn();
    const state = createSettingsState(structuredClone(DEFAULT_SETTINGS), () => Promise.reject(error), onSaveError);

    state.update((s) => (s.speed.step = 0.5));
    await vi.waitFor(() => expect(onSaveError).toHaveBeenCalledWith(error));

    // A save function that throws right away is reported the same way.
    const throwing = vi.fn();
    createSettingsState(structuredClone(DEFAULT_SETTINGS), () => {
      throw error;
    }, throwing).replace(structuredClone(DEFAULT_SETTINGS), { save: true });
    await vi.waitFor(() => expect(throwing).toHaveBeenCalledWith(error));
  });
});
