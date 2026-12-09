import type { Hotkey } from '../settings/schema';
import { plainKey as k } from './hotkey';

export interface YouTubeShortcut {
  /** Stable id, stored in `hotkeys.disabled` when the user switches the shortcut off. */
  id: string;
  /** Usually one key; the digits share one entry. */
  hotkeys: Hotkey[];
  /** i18n message key describing what YouTube does. */
  labelKey: string;
}

/** YouTube's built-in player shortcuts. Each can be switched off; the user's own hotkeys override them. */
export const YOUTUBE_SHORTCUTS: YouTubeShortcut[] = [
  { id: 'youtube.k', hotkeys: [k('k')], labelKey: 'ytPlayPause' },
  { id: 'youtube.space', hotkeys: [k('Space')], labelKey: 'ytPlayPause' },
  { id: 'youtube.j', hotkeys: [k('j')], labelKey: 'ytRewind10' },
  { id: 'youtube.l', hotkeys: [k('l')], labelKey: 'ytForward10' },
  { id: 'youtube.left', hotkeys: [k('ArrowLeft')], labelKey: 'ytRewind5' },
  { id: 'youtube.right', hotkeys: [k('ArrowRight')], labelKey: 'ytForward5' },
  { id: 'youtube.up', hotkeys: [k('ArrowUp')], labelKey: 'ytVolumeUp' },
  { id: 'youtube.down', hotkeys: [k('ArrowDown')], labelKey: 'ytVolumeDown' },
  { id: 'youtube.m', hotkeys: [k('m')], labelKey: 'ytMute' },
  { id: 'youtube.f', hotkeys: [k('f')], labelKey: 'ytFullscreen' },
  { id: 'youtube.t', hotkeys: [k('t')], labelKey: 'ytTheater' },
  { id: 'youtube.i', hotkeys: [k('i')], labelKey: 'ytMiniplayer' },
  { id: 'youtube.c', hotkeys: [k('c')], labelKey: 'ytCaptions' },
  { id: 'youtube.plus', hotkeys: [k('+')], labelKey: 'ytCaptionsLarger' },
  { id: 'youtube.minus', hotkeys: [k('-')], labelKey: 'ytCaptionsSmaller' },
  { id: 'youtube.shift-n', hotkeys: [k('n', true)], labelKey: 'ytNextVideo' },
  { id: 'youtube.shift-p', hotkeys: [k('p', true)], labelKey: 'ytPreviousVideo' },
  { id: 'youtube.comma', hotkeys: [k(',')], labelKey: 'ytFrameBack' },
  { id: 'youtube.period', hotkeys: [k('.')], labelKey: 'ytFrameForward' },
  { id: 'youtube.less', hotkeys: [k('<')], labelKey: 'ytSpeedDown' },
  { id: 'youtube.greater', hotkeys: [k('>')], labelKey: 'ytSpeedUp' },
  { id: 'youtube.home', hotkeys: [k('Home')], labelKey: 'ytSeekStart' },
  { id: 'youtube.end', hotkeys: [k('End')], labelKey: 'ytSeekEnd' },
  { id: 'youtube.digits', hotkeys: '0123456789'.split('').map((d) => k(d)), labelKey: 'ytSeekPercent' },
  { id: 'youtube.slash', hotkeys: [k('/')], labelKey: 'ytSearch' },
  { id: 'youtube.question', hotkeys: [k('?')], labelKey: 'ytShortcutHelp' },
];
