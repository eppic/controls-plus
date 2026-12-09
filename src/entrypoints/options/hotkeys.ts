import { ALL_ACTIONS, FEATURES, GENERAL_ACTIONS } from '@/features/catalog';
import { disabledFeature, hotkeyEntries, type HotkeyEntry } from '@/shared/hotkeys/bindings';
import { formatHotkey, hotkeyFromEvent, sameHotkey } from '@/shared/hotkeys/hotkey';
import { t } from '@/shared/i18n';
import type { Hotkey, Settings } from '@/shared/settings/schema';
import { deleteButton } from '@/shared/ui/confirmed-click';
import { materialIcon, svgElement } from '@/shared/ui/icons';
import { reduceMotion } from '@/shared/ui/motion';

/** How long a row stays highlighted after jumping to it. */
const FLASH_MS = 1500;
const DRAFT_ID = 'draft';

const actionLabel = (id: string) => t(ALL_ACTIONS.find((a) => a.id === id)?.labelKey ?? id);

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

/** Actions grouped by feature; without a value it starts on a placeholder. */
function actionSelect(value: string): HTMLSelectElement {
  const select = document.createElement('select');
  select.setAttribute('aria-label', t('hotkeyAction'));
  select.dataset.control = 'action';
  const option = (text: string, id: string) => {
    const o = document.createElement('option');
    o.textContent = text;
    o.value = id;
    return o;
  };
  if (!value) {
    const placeholder = option(t('hotkeyChooseAction'), '');
    placeholder.disabled = true;
    select.append(placeholder);
  }
  const actionOption = (a: { id: string; labelKey: string }) => option(t(a.labelKey), a.id);
  for (const feature of FEATURES) {
    const group = document.createElement('optgroup');
    group.label = t(feature.labelKey);
    group.append(...feature.actions.map(actionOption));
    select.append(group);
  }
  select.append(...GENERAL_ACTIONS.map(actionOption));
  select.value = value;
  return select;
}

function iconButton(icon: string, label: string, control: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `icon-button ${control}`;
  button.dataset.control = control;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.append(svgElement(materialIcon(icon)));
  return button;
}

/** A notice below a row; clicking it jumps to the row it is about. */
function note(kind: 'caution' | 'error', text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `hotkey-note ${kind}`;
  const icon = document.createElement('span');
  icon.className = 'caution-icon';
  icon.append(svgElement(materialIcon('warning')));
  const label = document.createElement('span');
  label.textContent = text;
  button.append(icon, label);
  button.addEventListener('click', onClick);
  return button;
}

export function setupHotkeys(getSettings: () => Settings, save: (s: Settings) => void): (s: Settings) => void {
  const lists = {
    custom: document.getElementById('hotkeys-custom')!,
    controlsPlus: document.getElementById('hotkeys-controls-plus')!,
    youtube: document.getElementById('hotkeys-youtube')!,
  };
  const empty = document.getElementById('hotkeys-custom-empty')!;
  const addButton = document.getElementById('hotkey-add') as HTMLButtonElement;
  /** A new own hotkey; saved once it has both an action and a key. */
  let draft: { action: string; hotkey: Hotkey | null } | null = null;

  const update = (mutate: (s: Settings) => void) => {
    const s = structuredClone(getSettings());
    mutate(s);
    save(s);
    render(s);
  };

  const rowById = (id: string) => document.querySelector<HTMLElement>(`.hotkey-row[data-hotkey-id="${id}"]`);

  /** Scrolls to a row and highlights it briefly. */
  const jumpTo = (id: string) => {
    const row = rowById(id);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: reduceMotion(getSettings().ui) ? 'auto' : 'smooth' });
    row.classList.remove('flash');
    void row.offsetWidth; // restarts the highlight when jumping to the same row again
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), FLASH_MS);
  };

  /** Index of another own hotkey with this key, or -1. */
  const takenBy = (hotkey: Hotkey, except: number) =>
    getSettings().hotkeys.custom.findIndex((b, i) => i !== except && sameHotkey(b.hotkey, hotkey));

  /** Shows that the key is taken, instead of saving it. */
  const showTaken = (row: HTMLElement, hotkey: Hotkey, index: number) => {
    row.querySelector('.hotkey-note.error')?.remove();
    const other = getSettings().hotkeys.custom[index]!;
    row.append(note('error', t('hotkeyTaken', [formatHotkey(hotkey), actionLabel(other.action)]), () => jumpTo(`custom:${index}`)));
  };

  const rowElement = (id: string, cells: HTMLElement[]) => {
    const row = document.createElement('div');
    row.className = 'hotkey-row';
    row.dataset.hotkeyId = id;
    row.append(...cells);
    return row;
  };

  const keyButton = (text: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hotkey-key';
    button.dataset.control = 'key';
    button.textContent = text;
    button.setAttribute('aria-label', t('hotkeyKey'));
    return button;
  };

  /** Notices about overrides and a switched-off feature. */
  const notes = (s: Settings, entry: HotkeyEntry): HTMLElement[] => {
    const out: HTMLElement[] = entry.overrides.map((o) =>
      note('caution', t(o.source === 'youtube' ? 'hotkeyOverridesYouTube' : 'hotkeyOverridesControlsPlus', t(o.labelKey)), () => jumpTo(o.id)),
    );
    for (const by of new Set(entry.overriddenBy.filter((b) => b !== null))) {
      const key = by.source === 'custom' ? 'hotkeyOverriddenByCustom' : 'hotkeyOverriddenByControlsPlus';
      out.push(note('caution', t(key, t(by.labelKey)), () => jumpTo(by.id)));
    }
    const feature = entry.action ? disabledFeature(s, entry.action) : undefined;
    if (feature) {
      const p = document.createElement('p');
      p.className = 'hint hotkey-hint';
      p.textContent = t('hotkeyFeatureOff', t(feature.labelKey));
      out.push(p);
    }
    return out;
  };

  const customRow = (s: Settings, entry: HotkeyEntry, index: number) => {
    const binding = s.hotkeys.custom[index]!;
    const key = keyButton(formatHotkey(binding.hotkey));
    const select = actionSelect(binding.action);
    const remove = deleteButton(t('hotkeyDelete'), () => update((n) => n.hotkeys.custom.splice(index, 1)));
    const row = rowElement(entry.id, [key, select, remove, ...notes(s, entry)]);
    key.addEventListener('click', () =>
      captureHotkey(key, (h) => {
        if (!h) return;
        const taken = takenBy(h, index);
        if (taken >= 0) showTaken(row, h, taken);
        else update((n) => (n.hotkeys.custom[index]!.hotkey = h));
      }),
    );
    select.addEventListener('change', () => update((n) => (n.hotkeys.custom[index]!.action = select.value)));
    return row;
  };

  const draftRow = (d: NonNullable<typeof draft>) => {
    const key = keyButton(d.hotkey ? formatHotkey(d.hotkey) : t('hotkeySetKey'));
    const select = actionSelect(d.action);
    // Nothing is saved yet: discarding needs no confirmation.
    const remove = deleteButton(
      t('hotkeyDelete'),
      () => {
        draft = null;
        render(getSettings());
        addButton.focus();
      },
      { confirm: false },
    );
    const row = rowElement(DRAFT_ID, [key, select, remove]);
    row.classList.add('draft');
    const commit = () => {
      if (!d.action || !d.hotkey) return;
      const binding = { action: d.action, hotkey: d.hotkey };
      draft = null;
      update((n) => n.hotkeys.custom.push(binding));
    };
    key.addEventListener('click', () =>
      captureHotkey(key, (h) => {
        if (!h) return;
        const taken = takenBy(h, -1);
        if (taken >= 0) return showTaken(row, h, taken);
        row.querySelector('.hotkey-note.error')?.remove();
        d.hotkey = h;
        key.textContent = formatHotkey(h);
        commit();
      }),
    );
    select.addEventListener('change', () => {
      d.action = select.value;
      commit();
    });
    return row;
  };

  const builtInRow = (s: Settings, entry: HotkeyEntry) => {
    const keys = document.createElement('span');
    keys.className = 'hotkey-keys';
    entry.hotkeys.forEach((h, i) => {
      const kbd = document.createElement('kbd');
      kbd.textContent = formatHotkey(h);
      kbd.classList.toggle('overridden', entry.overriddenBy[i] !== null);
      keys.append(kbd);
    });
    const label = document.createElement('span');
    label.className = 'hotkey-label';
    label.textContent = t(entry.labelKey);
    const power = iconButton('power', t(entry.enabled ? 'hotkeyTurnOff' : 'hotkeyTurnOn'), 'power');
    power.setAttribute('aria-pressed', String(entry.enabled));
    power.addEventListener('click', () =>
      update((n) => {
        const disabled = new Set(n.hotkeys.disabled);
        if (entry.enabled) disabled.add(entry.id);
        else disabled.delete(entry.id);
        n.hotkeys.disabled = [...disabled];
      }),
    );
    const row = rowElement(entry.id, [keys, label, power, ...notes(s, entry)]);
    row.classList.toggle('off', !entry.enabled);
    // Struck through only if every key is taken over (YouTube's digits: per key).
    row.classList.toggle('overridden', entry.overriddenBy.every((b) => b !== null));
    return row;
  };

  const render = (s: Settings) => {
    // Re-rendering replaces the rows: keep the focus on the same control.
    const focused = document.activeElement?.closest<HTMLElement>('.hotkey-row [data-control]');
    const focusId = focused?.closest<HTMLElement>('.hotkey-row')?.dataset.hotkeyId;
    const focusControl = focused?.dataset.control;

    const entries = hotkeyEntries(s);
    const of = (source: HotkeyEntry['source']) => entries.filter((e) => e.source === source);
    lists.custom.replaceChildren(...of('custom').map((e, i) => customRow(s, e, i)), ...(draft ? [draftRow(draft)] : []));
    lists.controlsPlus.replaceChildren(...of('controlsPlus').map((e) => builtInRow(s, e)));
    lists.youtube.replaceChildren(...of('youtube').map((e) => builtInRow(s, e)));
    empty.hidden = s.hotkeys.custom.length > 0 || draft !== null;

    if (focusId && focusControl) rowById(focusId)?.querySelector<HTMLElement>(`[data-control="${focusControl}"]`)?.focus();
  };

  addButton.addEventListener('click', () => {
    if (!draft) {
      draft = { action: '', hotkey: null };
      render(getSettings());
    }
    rowById(DRAFT_ID)?.querySelector('select')?.focus();
  });

  render(getSettings());
  return render;
}
