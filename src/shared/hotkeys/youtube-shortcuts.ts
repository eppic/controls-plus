import type { Hotkey } from '../settings/schema';
import { plainKey as k } from './hotkey';

/**
 * A key press as YouTube sees it from a US keyboard in Firefox. YouTube reads `keyCode` and
 * Shift (e.g. `>` is Shift + `.`), so these are sent along when the shortcut is on another key.
 */
export interface KeyPress {
  key: string;
  code: string;
  keyCode: number;
  shiftKey?: boolean;
  ctrlKey?: boolean;
}

export interface YouTubeShortcut {
  /** Stable id, the key of the user's choice in `hotkeys.keys`. */
  id: string;
  /** YouTube's own key. */
  hotkey: Hotkey;
  /** i18n message key describing what YouTube does. */
  labelKey: string;
  labelArgs?: string[];
  /** What we send to YouTube when the user put the shortcut on another key. */
  press: KeyPress;
}

const letter = (c: string, shiftKey = false): KeyPress => ({
  key: shiftKey ? c.toUpperCase() : c,
  code: `Key${c.toUpperCase()}`,
  keyCode: c.toUpperCase().charCodeAt(0),
  shiftKey,
});
/** Ctrl + a named key (YouTube's chapter jumps; on macOS YouTube wants Alt there, not covered). */
const ctrl = (key: string): Hotkey => ({ ...k(key), ctrl: true });
const named = (key: string, keyCode: number): KeyPress => ({ key, code: key, keyCode });
/** A letter shortcut: the key is the letter itself. */
const yt = (c: string, labelKey: string, shift = false): YouTubeShortcut => ({
  id: `youtube.${shift ? 'shift-' : ''}${c}`,
  hotkey: k(c, shift),
  labelKey,
  press: letter(c, shift),
});

const digits = Array.from({ length: 10 }, (_, d): YouTubeShortcut => ({
  id: `youtube.${d}`,
  hotkey: k(String(d)),
  labelKey: 'ytSeekTo',
  labelArgs: [String(d * 10)],
  press: { key: String(d), code: `Digit${d}`, keyCode: 48 + d },
}));

/** YouTube's built-in player shortcuts. Each can go on another key or none. */
export const YOUTUBE_SHORTCUTS: YouTubeShortcut[] = [
  yt('k', 'ytPlayPause'),
  { id: 'youtube.space', hotkey: k('Space'), labelKey: 'ytPlayPause', press: { key: ' ', code: 'Space', keyCode: 32 } },
  yt('j', 'ytRewind10'),
  yt('l', 'ytForward10'),
  { id: 'youtube.left', hotkey: k('ArrowLeft'), labelKey: 'ytRewind5', press: named('ArrowLeft', 37) },
  { id: 'youtube.right', hotkey: k('ArrowRight'), labelKey: 'ytForward5', press: named('ArrowRight', 39) },
  { id: 'youtube.ctrl-left', hotkey: ctrl('ArrowLeft'), labelKey: 'ytPreviousChapter', press: { ...named('ArrowLeft', 37), ctrlKey: true } },
  { id: 'youtube.ctrl-right', hotkey: ctrl('ArrowRight'), labelKey: 'ytNextChapter', press: { ...named('ArrowRight', 39), ctrlKey: true } },
  { id: 'youtube.up', hotkey: k('ArrowUp'), labelKey: 'ytVolumeUp', press: named('ArrowUp', 38) },
  { id: 'youtube.down', hotkey: k('ArrowDown'), labelKey: 'ytVolumeDown', press: named('ArrowDown', 40) },
  yt('m', 'ytMute'),
  yt('f', 'ytFullscreen'),
  yt('v', 'ytFullscreenGrid'),
  yt('t', 'ytTheater'),
  yt('i', 'ytMiniplayer'),
  yt('c', 'ytCaptions'),
  yt('o', 'ytCaptionsTextOpacity'),
  yt('w', 'ytCaptionsWindowOpacity'),
  { id: 'youtube.plus', hotkey: k('+'), labelKey: 'ytCaptionsLarger', press: { key: '+', code: 'Equal', keyCode: 61, shiftKey: true } },
  { id: 'youtube.minus', hotkey: k('-'), labelKey: 'ytCaptionsSmaller', press: { key: '-', code: 'Minus', keyCode: 173 } },
  yt('n', 'ytNextVideo', true),
  yt('p', 'ytPreviousVideo', true),
  { id: 'youtube.comma', hotkey: k(','), labelKey: 'ytFrameBack', press: { key: ',', code: 'Comma', keyCode: 188 } },
  { id: 'youtube.period', hotkey: k('.'), labelKey: 'ytFrameForward', press: { key: '.', code: 'Period', keyCode: 190 } },
  { id: 'youtube.less', hotkey: k('<'), labelKey: 'ytSpeedDown', press: { key: '<', code: 'Comma', keyCode: 188, shiftKey: true } },
  { id: 'youtube.greater', hotkey: k('>'), labelKey: 'ytSpeedUp', press: { key: '>', code: 'Period', keyCode: 190, shiftKey: true } },
  { id: 'youtube.home', hotkey: k('Home'), labelKey: 'ytSeekStart', press: named('Home', 36) },
  { id: 'youtube.end', hotkey: k('End'), labelKey: 'ytSeekEnd', press: named('End', 35) },
  ...digits,
  { id: 'youtube.slash', hotkey: k('/'), labelKey: 'ytSearch', press: { key: '/', code: 'Slash', keyCode: 191 } },
  { id: 'youtube.question', hotkey: k('?'), labelKey: 'ytShortcutHelp', press: { key: '?', code: 'Slash', keyCode: 191, shiftKey: true } },
];
