import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { FIND_SETTINGS_MESSAGE, answerSettingsLookups, showSettings } from '@/shared/open-settings';

beforeEach(() => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
});

const mockApis = (answer: unknown) => {
  const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(() => answer as Promise<unknown>);
  const update = vi.spyOn(fakeBrowser.tabs, 'update').mockResolvedValue({} as never);
  const focus = vi.spyOn(fakeBrowser.windows, 'update').mockResolvedValue({} as never);
  const open = vi.spyOn(fakeBrowser.runtime, 'openOptionsPage').mockResolvedValue(undefined);
  return { send, update, focus, open };
};

describe('showSettings', () => {
  it('switches to an open settings page and its window', async () => {
    const m = mockApis(Promise.resolve({ tabId: 7, windowId: 3 }));
    await showSettings();
    expect(m.send).toHaveBeenCalledWith({ type: FIND_SETTINGS_MESSAGE });
    expect(m.update).toHaveBeenCalledWith(7, { active: true });
    expect(m.focus).toHaveBeenCalledWith(3, { focused: true });
    expect(m.open).not.toHaveBeenCalled();
  });

  it('opens the settings page when none answers', async () => {
    const m = mockApis(Promise.reject(new Error('Receiving end does not exist.')));
    await showSettings();
    expect(m.update).not.toHaveBeenCalled();
    expect(m.open).toHaveBeenCalledOnce();
  });

  it('opens a new one when the open tab is gone meanwhile', async () => {
    const m = mockApis(Promise.resolve({ tabId: 7, windowId: 3 }));
    m.update.mockRejectedValue(new Error('Invalid tab ID: 7'));
    await showSettings();
    expect(m.open).toHaveBeenCalledOnce();
  });
});

describe('answerSettingsLookups', () => {
  it('answers the lookup with its own tab, and nothing else', async () => {
    let listener: ((message: unknown, sender: { id?: string }) => unknown) | undefined;
    vi.spyOn(fakeBrowser.runtime.onMessage, 'addListener').mockImplementation((l) => (listener = l as typeof listener));
    vi.spyOn(fakeBrowser.tabs, 'getCurrent').mockResolvedValue({ id: 7, windowId: 3 } as never);
    answerSettingsLookups();
    const self = { id: fakeBrowser.runtime.id };
    await expect(listener!({ type: FIND_SETTINGS_MESSAGE }, self)).resolves.toEqual({ tabId: 7, windowId: 3 });
    expect(listener!({ type: 'other' }, self)).toBeUndefined();
    expect(listener!({ type: FIND_SETTINGS_MESSAGE }, { id: 'someone-else' })).toBeUndefined();
  });
});
