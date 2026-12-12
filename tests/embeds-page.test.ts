import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { setupEmbeds } from '@/entrypoints/options/embeds';
import { NOCOOKIE_PERMISSION } from '@/shared/nocookie';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';
import { bindSettings } from '@/shared/ui/bind-settings';

const flush = () => new Promise((r) => setTimeout(r, 0));

/** The settings page with the switch on (`on`) or off and the permission `granted` or not. */
function setup(granted: boolean, on = true) {
  document.body.innerHTML = `
    <input type="checkbox" id="embeds" data-setting="player.embeds" />
    <p id="embeds-nocookie" hidden></p>`;
  let allowed = granted;
  const removed: (() => void)[] = [];
  vi.spyOn(fakeBrowser.permissions.onAdded, 'addListener').mockImplementation(() => {});
  vi.spyOn(fakeBrowser.permissions.onRemoved, 'addListener').mockImplementation((l) => void removed.push(l as () => void));
  const revoke = () => {
    allowed = false;
    removed.forEach((l) => l());
  };
  const api = {
    contains: vi.spyOn(fakeBrowser.permissions, 'contains').mockImplementation(async () => allowed),
    request: vi.spyOn(fakeBrowser.permissions, 'request').mockImplementation(async () => (allowed = true)),
    remove: vi.spyOn(fakeBrowser.permissions, 'remove').mockImplementation(async () => !(allowed = false)),
  };
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.player.embeds = on;
  const state = createSettingsState(settings, () => {});
  bindSettings(document, state);
  setupEmbeds(state);
  return { api, state, revoke, toggle: document.querySelector<HTMLInputElement>('#embeds')!, notice: document.getElementById('embeds-nocookie')! };
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
});

describe('embedded players switch', () => {
  it('off by default without a notice; on asks for the nocookie permission', async () => {
    expect(DEFAULT_SETTINGS.player.embeds).toBe(false);
    const { api, state, toggle, notice } = setup(false, false);
    await flush();
    expect(toggle.checked).toBe(false);
    expect(notice.hidden).toBe(true);
    toggle.click();
    await flush();
    expect(state.get().player.embeds).toBe(true);
    expect(api.request).toHaveBeenCalledWith(NOCOOKIE_PERMISSION);
    expect(notice.hidden).toBe(true);
  });

  it('off gives up the nocookie permission, on asks for it again', async () => {
    const { api, state, toggle } = setup(true);
    expect(toggle.checked).toBe(true);
    toggle.click();
    await flush();
    expect(state.get().player.embeds).toBe(false);
    expect(api.remove).toHaveBeenCalledWith(NOCOOKIE_PERMISSION);
    toggle.click();
    await flush();
    expect(state.get().player.embeds).toBe(true);
    expect(api.request).toHaveBeenCalledWith(NOCOOKIE_PERMISSION);
  });

  it('on without the permission: the notice shows until off and on again gets it', async () => {
    const { toggle, notice } = setup(false);
    await flush();
    expect(notice.hidden).toBe(false);
    toggle.click();
    await flush();
    toggle.click();
    await flush();
    expect(notice.hidden).toBe(true);
  });

  it('asks once while Firefox\'s prompt is open, again after it closed', async () => {
    const { api, toggle } = setup(false, false);
    let answer: (granted: boolean) => void = () => {};
    api.request.mockImplementation(() => new Promise<boolean>((r) => (answer = r)) as never);
    toggle.click();
    toggle.click();
    toggle.click();
    await flush();
    expect(api.request).toHaveBeenCalledOnce();
    answer(false);
    await flush();
    toggle.click();
    toggle.click();
    await flush();
    expect(api.request).toHaveBeenCalledTimes(2);
  });

  it('declined: the switch stays on (youtube.com embeds), the notice shows', async () => {
    const { api, state, toggle, notice } = setup(true);
    toggle.click();
    await flush();
    api.request.mockResolvedValue(false as never);
    toggle.click();
    await flush();
    expect(state.get().player.embeds).toBe(true);
    expect(notice.hidden).toBe(false);
  });

  it('revoked in the add-on manager: the notice shows', async () => {
    const { revoke, notice } = setup(true);
    await flush();
    expect(notice.hidden).toBe(true);
    revoke();
    await flush();
    expect(notice.hidden).toBe(false);
  });

  it('off: no notice, even without the permission', async () => {
    const { toggle, notice } = setup(false);
    toggle.click();
    await flush();
    expect(notice.hidden).toBe(true);
  });
});
