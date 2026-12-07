import type { Hotkey } from '../settings/schema';

export interface YouTubeShortcut {
  hotkey: Hotkey;
  /** i18n message key describing what YouTube does. */
  labelKey: string;
}

const k = (key: string, shift = false): Hotkey => ({ key, shift, ctrl: false, alt: false, meta: false });

/** YouTube's built-in player shortcuts. Shown read-only in the settings; ours override them. */
export const YOUTUBE_SHORTCUTS: YouTubeShortcut[] = [
  { hotkey: k('k'), labelKey: 'ytPlayPause' },
  { hotkey: k('Space'), labelKey: 'ytPlayPause' },
  { hotkey: k('j'), labelKey: 'ytRewind10' },
  { hotkey: k('l'), labelKey: 'ytForward10' },
  { hotkey: k('ArrowLeft'), labelKey: 'ytRewind5' },
  { hotkey: k('ArrowRight'), labelKey: 'ytForward5' },
  { hotkey: k('ArrowUp'), labelKey: 'ytVolumeUp' },
  { hotkey: k('ArrowDown'), labelKey: 'ytVolumeDown' },
  { hotkey: k('m'), labelKey: 'ytMute' },
  { hotkey: k('f'), labelKey: 'ytFullscreen' },
  { hotkey: k('t'), labelKey: 'ytTheater' },
  { hotkey: k('i'), labelKey: 'ytMiniplayer' },
  { hotkey: k('c'), labelKey: 'ytCaptions' },
  { hotkey: k('+'), labelKey: 'ytCaptionsLarger' },
  { hotkey: k('-'), labelKey: 'ytCaptionsSmaller' },
  { hotkey: k('n', true), labelKey: 'ytNextVideo' },
  { hotkey: k('p', true), labelKey: 'ytPreviousVideo' },
  { hotkey: k(','), labelKey: 'ytFrameBack' },
  { hotkey: k('.'), labelKey: 'ytFrameForward' },
  { hotkey: k('<'), labelKey: 'ytSpeedDown' },
  { hotkey: k('>'), labelKey: 'ytSpeedUp' },
  { hotkey: k('Home'), labelKey: 'ytSeekStart' },
  { hotkey: k('End'), labelKey: 'ytSeekEnd' },
  ...'0123456789'.split('').map((d) => ({ hotkey: k(d), labelKey: 'ytSeekPercent' })),
  { hotkey: k('/'), labelKey: 'ytSearch' },
  { hotkey: k('?'), labelKey: 'ytShortcutHelp' },
];
