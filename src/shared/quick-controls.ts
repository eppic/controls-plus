import { browser } from 'wxt/browser';
import { getActivePlayer } from './player/player';

/**
 * Quick controls: the popup controls the video in the active tab through the features
 * running in its content script.
 *
 * Message from the popup to a tab's content script: optionally runs a feature's command,
 * then answers with the state of every feature (`QuickState`).
 */
export const QUICK_MESSAGE = 'controlsplus:quick';
/** Message from a content script: its quick state changed, the popup should ask again. */
export const QUICK_CHANGED_MESSAGE = 'controlsplus:quick-changed';
/**
 * Message from the popup to every frame of a tab (YouTube itself, embedded players): frames
 * with a player report themselves with `QUICK_PLAYER_MESSAGE`, so the popup can count them.
 */
export const QUICK_PROBE_MESSAGE = 'controlsplus:quick-probe';
export const QUICK_PLAYER_MESSAGE = 'controlsplus:quick-player';
/** How long the popup waits for the frames' answers after the probe was delivered. */
const PROBE_GRACE_MS = 100;

export interface QuickRequest {
  feature?: string;
  command?: string;
  value?: unknown;
}

export interface QuickState {
  /** False if the tab shows no video: nothing can be controlled. */
  video: boolean;
  /** State of each running feature, by feature id; null where the feature can't tell. */
  features: Record<string, unknown>;
}

/** What a feature offers the popup while it runs. */
export interface QuickControls {
  state(): unknown;
  /** Runs a command; the popup gets the state after a returned promise settles. */
  run(command: string, value: unknown): void | Promise<void>;
}

const registry = new Map<string, QuickControls>();

/** Content script: offers a feature's controls to the popup until `signal` aborts. */
export function registerQuickControls(id: string, controls: QuickControls, signal: AbortSignal): void {
  registry.set(id, controls);
  signal.addEventListener('abort', () => {
    if (registry.get(id) === controls) registry.delete(id);
  });
}

const isMessage = (message: unknown, type: string): boolean => (message as { type?: unknown } | null)?.type === type;

/** Runs the request's command (if any) and returns the state of all features. */
export async function handleQuickRequest(request: QuickRequest): Promise<QuickState> {
  if (!getActivePlayer()) return { video: false, features: {} };
  if (request.feature && request.command) await registry.get(request.feature)?.run(request.command, request.value);
  const features: Record<string, unknown> = {};
  for (const [id, controls] of registry) features[id] = controls.state() ?? null;
  return { video: getActivePlayer() !== null, features };
}

/** Content script: answers the popup. */
export function installQuickControls(signal: AbortSignal): void {
  const listener = (message: unknown, sender: { id?: string }) => {
    if (sender.id !== browser.runtime.id) return;
    if (isMessage(message, QUICK_PROBE_MESSAGE)) {
      // Not as the answer: only the first frame's answer would arrive.
      if (getActivePlayer()) browser.runtime.sendMessage({ type: QUICK_PLAYER_MESSAGE }).catch(() => {});
      return;
    }
    // Sent to all frames: only the one with the player answers (see `queryTab`).
    if (!isMessage(message, QUICK_MESSAGE) || !getActivePlayer()) return;
    return handleQuickRequest(message as QuickRequest);
  };
  browser.runtime.onMessage.addListener(listener);
  signal.addEventListener('abort', () => browser.runtime.onMessage.removeListener(listener));
}

/** Content script: tells an open popup to ask for the state again (e.g. after a settings change). */
export function notifyQuickChanged(): void {
  browser.runtime.sendMessage({ type: QUICK_CHANGED_MESSAGE }).catch(() => {});
}

const isQuickState = (v: unknown): v is QuickState =>
  typeof v === 'object' && v !== null && typeof (v as QuickState).video === 'boolean' && typeof (v as QuickState).features === 'object';

/**
 * Popup: how many players the tab shows, YouTube itself or embedded in another website.
 * Counted by their pages' addresses: an embedded player that is being replaced (YouTube or
 * Firefox load it anew) shows up twice for a moment, with different frame ids.
 */
export async function countPlayers(tabId: number): Promise<number> {
  const players = new Set<string>();
  const listener = (message: unknown, sender: { id?: string; tab?: { id?: number }; url?: string }) => {
    if (sender.id !== browser.runtime.id || sender.tab?.id !== tabId || !isMessage(message, QUICK_PLAYER_MESSAGE)) return;
    players.add(sender.url ?? '');
  };
  browser.runtime.onMessage.addListener(listener);
  try {
    // Resolves once every frame's content script handled it (rejects if there is none).
    await browser.tabs.sendMessage(tabId, { type: QUICK_PROBE_MESSAGE }).catch(() => {});
    await new Promise((r) => setTimeout(r, PROBE_GRACE_MS));
  } finally {
    browser.runtime.onMessage.removeListener(listener);
  }
  return players.size;
}

/**
 * Popup: sends a request to the tab's player; null if none answers. Goes to every frame and
 * only the one with the player answers: frame ids are no lasting address (see `countPlayers`).
 */
export async function queryTab(tabId: number, request: QuickRequest = {}): Promise<QuickState | null> {
  try {
    const answer: unknown = await browser.tabs.sendMessage(tabId, { type: QUICK_MESSAGE, ...request });
    return isQuickState(answer) ? answer : null;
  } catch {
    return null;
  }
}

/** Popup: calls `onChange` when a content script in `tabId` (any frame) reports a change. */
export function onQuickChanged(tabId: () => number | undefined, onChange: () => void): void {
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (sender.id === browser.runtime.id && isMessage(message, QUICK_CHANGED_MESSAGE) && sender.tab?.id === tabId()) {
      onChange();
    }
  });
}
