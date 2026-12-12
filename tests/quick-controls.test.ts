import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  QUICK_CHANGED_MESSAGE,
  QUICK_MESSAGE,
  handleQuickRequest,
  installQuickControls,
  onQuickChanged,
  queryTab,
  registerQuickControls,
} from '@/shared/quick-controls';

const rect = { x: 0, y: 0, width: 640, height: 360 } as DOMRect;

/** A visible player with a video, like on a watch page. */
function addPlayer(): void {
  document.body.innerHTML = '<div class="html5-video-player"><video class="html5-main-video"></video></div>';
  const player = document.querySelector<HTMLElement>('.html5-video-player')!;
  player.getClientRects = () => [rect] as unknown as DOMRectList;
  player.getBoundingClientRect = () => rect;
}

const self = { id: fakeBrowser.runtime.id };

beforeEach(() => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('handleQuickRequest', () => {
  it('runs the command of the named feature and answers with the state of all features', async () => {
    addPlayer();
    const ac = new AbortController();
    let speed = 1;
    registerQuickControls('speed', { state: () => ({ speed }), run: (c, v) => void (c === 'step' && (speed += Number(v))) }, ac.signal);
    registerQuickControls('volume', { state: () => null, run: () => {} }, ac.signal);
    expect(await handleQuickRequest({ feature: 'speed', command: 'step', value: 1 })).toEqual({
      video: true,
      features: { speed: { speed: 2 }, volume: null },
    });
    ac.abort();
  });

  it('waits for a command that returns a promise', async () => {
    addPlayer();
    const ac = new AbortController();
    let mono = false;
    const run = () => new Promise<void>((r) => setTimeout(() => ((mono = true), r()), 10));
    registerQuickControls('volume', { state: () => ({ mono }), run }, ac.signal);
    expect((await handleQuickRequest({ feature: 'volume', command: 'mono', value: true })).features).toEqual({ volume: { mono: true } });
    ac.abort();
  });

  it('without a video: nothing runs, no features', async () => {
    const ac = new AbortController();
    const run = vi.fn();
    registerQuickControls('speed', { state: () => ({ speed: 1 }), run }, ac.signal);
    expect(await handleQuickRequest({ feature: 'speed', command: 'toggle' })).toEqual({ video: false, features: {} });
    expect(run).not.toHaveBeenCalled();
    ac.abort();
  });

  it('a stopped feature is gone, a restarted one is back', async () => {
    addPlayer();
    const first = new AbortController();
    registerQuickControls('speed', { state: () => 1, run: () => {} }, first.signal);
    const second = new AbortController();
    registerQuickControls('speed', { state: () => 2, run: () => {} }, second.signal);
    // The old instance stopping late doesn't remove the new one.
    first.abort();
    expect((await handleQuickRequest({})).features).toEqual({ speed: 2 });
    second.abort();
    expect((await handleQuickRequest({})).features).toEqual({});
  });
});

describe('messages', () => {
  it('the content script answers only its own extension, until stopped', async () => {
    let listener: ((message: unknown, sender: { id?: string }) => unknown) | undefined;
    vi.spyOn(fakeBrowser.runtime.onMessage, 'addListener').mockImplementation((l) => (listener = l as typeof listener));
    const remove = vi.spyOn(fakeBrowser.runtime.onMessage, 'removeListener');
    const ac = new AbortController();
    installQuickControls(ac.signal);
    await expect(listener!({ type: QUICK_MESSAGE }, self)).resolves.toEqual({ video: false, features: {} });
    expect(listener!({ type: QUICK_MESSAGE }, { id: 'someone-else' })).toBeUndefined();
    expect(listener!({ type: 'other' }, self)).toBeUndefined();
    ac.abort();
    expect(remove).toHaveBeenCalledWith(listener);
  });

  it('the popup asks the top frame of the tab; no answer or a broken one is null', async () => {
    const send = vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockResolvedValue({ video: true, features: {} } as never);
    expect(await queryTab(5, { feature: 'speed', command: 'toggle' })).toEqual({ video: true, features: {} });
    expect(send).toHaveBeenCalledWith(5, { type: QUICK_MESSAGE, feature: 'speed', command: 'toggle' }, { frameId: 0 });
    send.mockRejectedValue(new Error('Receiving end does not exist.'));
    expect(await queryTab(5)).toBeNull();
    send.mockResolvedValue(undefined as never);
    expect(await queryTab(5)).toBeNull();
  });

  it('the popup follows changes of its own tab only', () => {
    let listener: ((message: unknown, sender: { id?: string; tab?: { id?: number } }) => unknown) | undefined;
    vi.spyOn(fakeBrowser.runtime.onMessage, 'addListener').mockImplementation((l) => (listener = l as typeof listener));
    const onChange = vi.fn();
    onQuickChanged(() => 5, onChange);
    listener!({ type: QUICK_CHANGED_MESSAGE }, { ...self, tab: { id: 6 } });
    listener!({ type: QUICK_CHANGED_MESSAGE }, { id: 'someone-else', tab: { id: 5 } });
    expect(onChange).not.toHaveBeenCalled();
    listener!({ type: QUICK_CHANGED_MESSAGE }, { ...self, tab: { id: 5 } });
    expect(onChange).toHaveBeenCalledOnce();
  });
});
