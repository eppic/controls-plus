import { browser } from 'wxt/browser';
import { getActivePlayer } from './player/player';

/**
 * Quick controls: the popup controls the video in the active tab through the features
 * running in its content script.
 *
 * Message from the popup to a tab's content script: optionally runs a feature's command,
 * then answers with the state of every feature (`QuickState`).
 */
export const QUICK_MESSAGE = 'yontrols:quick';
/** Message from a content script: its quick state changed, the popup should ask again. */
export const QUICK_CHANGED_MESSAGE = 'yontrols:quick-changed';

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
    if (sender.id !== browser.runtime.id || !isMessage(message, QUICK_MESSAGE)) return;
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

/** Popup: sends a request to the tab's content script; null if it doesn't answer (no YouTube page). */
export async function queryTab(tabId: number, request: QuickRequest = {}): Promise<QuickState | null> {
  try {
    const answer: unknown = await browser.tabs.sendMessage(tabId, { type: QUICK_MESSAGE, ...request }, { frameId: 0 });
    return isQuickState(answer) ? answer : null;
  } catch {
    return null;
  }
}

/** Popup: calls `onChange` when the content script of `tabId` reports a change. */
export function onQuickChanged(tabId: () => number | undefined, onChange: () => void): void {
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (sender.id === browser.runtime.id && isMessage(message, QUICK_CHANGED_MESSAGE) && sender.tab?.id === tabId()) {
      onChange();
    }
  });
}
