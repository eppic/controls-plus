import { hotkeyEntries, type HotkeyEntry } from '@/shared/hotkeys/bindings';
import { formatHotkey, hotkeyFromEvent } from '@/shared/hotkeys/hotkey';
import { assignHotkey, HOTKEY_DEFS, type HotkeyDef, type Keymap, resetHotkey } from '@/shared/hotkeys/keymap';
import { el } from '@/shared/dom';
import { t } from '@/shared/i18n';
import type { Hotkey, Settings } from '@/shared/settings/schema';
import type { SettingsState } from '@/shared/settings/state';
import { iconElement } from '@/shared/ui/icons';
import { reduceMotion } from '@/shared/ui/motion';

/** How long a row stays highlighted after jumping to it. */
const FLASH_MS = 1500;

const label = (e: { labelKey: string; labelArgs?: string[] }) => t(e.labelKey, e.labelArgs);
const keyText = (h: Hotkey | null) => (h ? formatHotkey(h) : t('hotkeyNone'));

/** Key presses that keep their normal meaning while capturing. */
const isNavigationKey = (e: KeyboardEvent) => e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey;

/** Lets the user press a key on `button`; calls `done` with the hotkey, or null on Escape/blur. */
function captureHotkey(button: HTMLButtonElement, done: (h: Hotkey | null) => void): void {
  const previous = button.textContent;
  button.textContent = t('hotkeyPress');
  button.classList.add('capturing');
  button.focus();

  const finish = (h: Hotkey | null) => {
    button.removeEventListener('keydown', onKey, true);
    button.removeEventListener('blur', onBlur);
    button.classList.remove('capturing');
    button.textContent = previous;
    done(h);
  };
  const onKey = (e: KeyboardEvent) => {
    if (isNavigationKey(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) return finish(null);
    const h = hotkeyFromEvent(e);
    if (h) finish(h);
  };
  const onBlur = () => finish(null);
  button.addEventListener('keydown', onKey, true);
  button.addEventListener('blur', onBlur);
}

function iconButton(icon: string, title: string, control: string): HTMLButtonElement {
  return el(
    'button',
    { className: `icon-button ${control}`, attrs: { title, 'aria-label': title }, dataset: { control } },
    iconElement(icon),
  );
}

/** A notice below a row; clicking it jumps to the row it is about. */
function note(text: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', 'hotkey-note caution', el('span', 'caution-icon', iconElement('warning')), el('span', { text }));
  button.addEventListener('click', onClick);
  return button;
}

/**
 * The hotkeys page: every action of Controls Plus and every YouTube shortcut, each with one key
 * or none. Keys the user sets win over default keys (see `resolveKeys`). It follows every change of `state`.
 */
export function setupHotkeys(state: SettingsState): void {
  const lists = {
    controlsPlus: document.getElementById('hotkeys-controls-plus')!,
    youtube: document.getElementById('hotkeys-youtube')!,
  };
  /** The last change and the hotkeys that lost their key to it; shown until the next change. */
  let takeover: { id: string; from: string[] } | null = null;

  const rowById = (id: string) => document.querySelector<HTMLElement>(`.hotkey-row[data-hotkey-id="${id}"]`);

  /** Scrolls to a row and highlights it briefly. */
  const jumpTo = (id: string) => {
    const row = rowById(id);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: reduceMotion(state.get().ui) ? 'auto' : 'smooth' });
    row.classList.remove('flash');
    void row.offsetWidth; // restarts the highlight when jumping to the same row again
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), FLASH_MS);
  };

  const change = (id: string, apply: (keys: Keymap) => string[]) =>
    state.update((n) => {
      const from = apply(n.hotkeys.keys);
      takeover = from.length ? { id, from } : null;
    });

  /** A notice that jumps to `other`; YouTube's shortcuts are named as such. */
  const noteAbout = (other: HotkeyDef, key: string) =>
    note(t(other.source === 'youtube' ? `${key}YouTube` : key, label(other)), () => jumpTo(other.id));

  /** Notices about keys taken from or displaced by others, and a switched-off feature. */
  const notes = (entry: HotkeyEntry): HTMLElement[] => {
    const out: HTMLElement[] = [];
    if (takeover?.id === entry.id) {
      for (const id of takeover.from) out.push(noteAbout(HOTKEY_DEFS.find((d) => d.id === id)!, 'hotkeyTakenFrom'));
    }
    if (entry.displaces) out.push(noteAbout(entry.displaces, 'hotkeyOverrides'));
    if (entry.displacedBy) out.push(noteAbout(entry.displacedBy, 'hotkeyOverriddenBy'));
    if (entry.featureOff) out.push(el('p', { className: 'hint hotkey-hint', text: t('hotkeyFeatureOff', t(entry.featureOff.labelKey)) }));
    return out;
  };

  const row = (entry: HotkeyEntry) => {
    const name = label(entry);
    // A displaced default key is shown struck through: it comes back once it is free.
    const shown = entry.displacedBy ? entry.defaultHotkey : entry.hotkey;
    const key = el('button', {
      className: `hotkey-key${shown ? '' : ' unset'}${entry.displacedBy ? ' displaced' : ''}`,
      text: keyText(shown),
      attrs: { title: t('hotkeyChange'), 'aria-label': `${name}: ${keyText(entry.hotkey)}` },
      dataset: { control: 'key' },
    });
    key.addEventListener('click', () =>
      captureHotkey(key, (h) => {
        if (h) change(entry.id, (keys) => assignHotkey(keys, entry.id, h));
      }),
    );
    const field = el('span', 'hotkey-field', key);
    // Also on a displaced key: then it stays without one when it is free again.
    if (shown) {
      const clear = iconButton('close', t('hotkeyClear'), 'clear');
      clear.addEventListener('click', () => change(entry.id, (keys) => assignHotkey(keys, entry.id, null)));
      field.append(clear);
    }
    const reset = iconButton('reset', t('hotkeyReset', keyText(entry.defaultHotkey)), 'reset');
    reset.disabled = !entry.changed;
    reset.addEventListener('click', () =>
      change(entry.id, (keys) => {
        resetHotkey(keys, entry.id);
        return [];
      }),
    );

    const r = el('div', { className: 'hotkey-row', dataset: { hotkeyId: entry.id } }, field, el('span', { className: 'hotkey-label', text: name }), reset, ...notes(entry));
    r.classList.toggle('off', !!entry.featureOff);
    return r;
  };

  const render = (s: Settings) => {
    // Re-rendering replaces the rows: keep the focus in the same row, on the key if its control is gone.
    const focused = document.activeElement?.closest<HTMLElement>('.hotkey-row [data-control]');
    const focusId = focused?.closest<HTMLElement>('.hotkey-row')?.dataset.hotkeyId;
    const focusControl = focused?.dataset.control;

    const entries = hotkeyEntries(s);
    lists.controlsPlus.replaceChildren(...entries.filter((e) => e.source === 'controlsPlus').map(row));
    lists.youtube.replaceChildren(...entries.filter((e) => e.source === 'youtube').map(row));

    if (focusId && focusControl) {
      const r = rowById(focusId);
      const target = r?.querySelector<HTMLButtonElement>(`[data-control="${focusControl}"]:not(:disabled)`);
      (target ?? r?.querySelector<HTMLElement>('[data-control="key"]'))?.focus();
    }
  };

  // Every change (also of the language) re-renders the rows, but not while a key is being captured.
  state.subscribe((s) => {
    if (!document.querySelector('.hotkey-key.capturing')) render(s);
  });
  render(state.get());
}
