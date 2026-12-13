import type { Hotkey } from '../settings/schema';

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'OS', 'Dead', 'Unidentified']);

const isLetter = (k: string) => k.length === 1 && /\p{L}/u.test(k);

/**
 * For single printable symbols the Shift state is already part of the character
 * (`>` vs `.` on a US layout), so Shift is ignored for them. It only matters for
 * letters and named keys.
 */
const shiftMatters = (key: string) => key.length > 1 || isLetter(key);

/** A hotkey without modifiers (Shift only where it matters, see `shiftMatters`). */
export const plainKey = (key: string, shift = false): Hotkey => ({ key, ctrl: false, alt: false, shift, meta: false });

export function normalizeKey(key: string): string {
  if (key === ' ') return 'Space';
  return key.length === 1 ? key.toLowerCase() : key;
}

/** Builds a hotkey from a keydown event. Returns null for lone modifier presses. */
export function hotkeyFromEvent(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): Hotkey | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  const key = normalizeKey(e.key);
  return {
    key,
    ctrl: e.ctrlKey,
    alt: e.altKey,
    shift: shiftMatters(key) && e.shiftKey,
    meta: e.metaKey,
  };
}

export function sameHotkey(a: Hotkey, b: Hotkey): boolean {
  return (
    a.key === b.key &&
    a.ctrl === b.ctrl &&
    a.alt === b.alt &&
    a.meta === b.meta &&
    (!shiftMatters(a.key) || a.shift === b.shift)
  );
}

/**
 * Keys YouTube only takes while the input is in the player (elsewhere they scroll the page, and
 * on Shorts ↑ and ↓ switch shorts). Our actions on them follow YouTube, so the page keeps them.
 */
const PLAYER_ONLY_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
export const isPlayerOnlyKey = (h: Hotkey) => PLAYER_ONLY_KEYS.has(h.key);

export function eventMatches(h: Hotkey, e: KeyboardEvent): boolean {
  const pressed = hotkeyFromEvent(e);
  return pressed !== null && sameHotkey(h, pressed);
}

const KEY_LABELS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
};

export function formatHotkey(h: Hotkey): string {
  const parts: string[] = [];
  if (h.ctrl) parts.push('Ctrl');
  if (h.alt) parts.push('Alt');
  if (h.shift) parts.push('Shift');
  if (h.meta) parts.push('Meta');
  parts.push(KEY_LABELS[h.key] ?? (h.key.length === 1 ? h.key.toUpperCase() : h.key));
  return parts.join('+');
}
