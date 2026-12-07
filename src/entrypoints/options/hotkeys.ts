import { ALL_ACTIONS } from '@/features/catalog';
import { formatHotkey, hotkeyFromEvent, sameHotkey } from '@/shared/hotkeys/hotkey';
import { YOUTUBE_SHORTCUTS } from '@/shared/hotkeys/youtube-shortcuts';
import { t } from '@/shared/i18n';
import type { Hotkey, HotkeyBinding, Settings } from '@/shared/settings/schema';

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

/** Requires a second click within a few seconds; the first one asks for confirmation. */
function onConfirmedClick(button: HTMLButtonElement, action: () => void): void {
  const label = button.textContent;
  let timer = 0;
  const reset = () => {
    clearTimeout(timer);
    button.textContent = label;
    button.classList.remove('danger');
  };
  button.addEventListener('click', () => {
    if (button.classList.contains('danger')) {
      reset();
      action();
      return;
    }
    button.textContent = t('hotkeyRemoveConfirm');
    button.classList.add('danger');
    timer = window.setTimeout(reset, 4000);
  });
  button.addEventListener('blur', reset);
}

function actionSelect(value: string): HTMLSelectElement {
  const select = document.createElement('select');
  select.setAttribute('aria-label', t('hotkeyAction'));
  for (const action of ALL_ACTIONS) select.add(new Option(t(action.labelKey), action.id, false, action.id === value));
  return select;
}

function warnings(binding: HotkeyBinding, index: number, all: HotkeyBinding[]): string[] {
  const out: string[] = [];
  const yt = YOUTUBE_SHORTCUTS.filter((s) => sameHotkey(s.hotkey, binding.hotkey));
  if (yt.length) out.push(t('hotkeyOverridesYouTube', [...new Set(yt.map((s) => t(s.labelKey)))].join(', ')));
  const dupes = all.filter((b, i) => i !== index && sameHotkey(b.hotkey, binding.hotkey));
  if (dupes.length) out.push(t('hotkeyDuplicate', dupes.map((b) => actionLabel(b.action)).join(', ')));
  return out;
}

export function setupHotkeys(getSettings: () => Settings, save: (s: Settings) => void): (s: Settings) => void {
  const list = document.getElementById('hotkey-list')!;
  const ytList = document.getElementById('youtube-shortcuts')!;
  const addButton = document.getElementById('hotkey-add') as HTMLButtonElement;

  const update = (mutate: (bindings: HotkeyBinding[]) => void) => {
    const s = structuredClone(getSettings());
    mutate(s.hotkeys);
    save(s);
    render(s);
  };

  const row = (binding: HotkeyBinding | null, index: number, all: HotkeyBinding[]) => {
    const el = document.createElement('div');
    el.className = 'hotkey-row';
    const select = actionSelect(binding?.action ?? ALL_ACTIONS[0]!.id);
    const keyButton = document.createElement('button');
    keyButton.type = 'button';
    keyButton.className = 'hotkey-key';
    keyButton.textContent = binding ? formatHotkey(binding.hotkey) : t('hotkeyNone');
    keyButton.setAttribute('aria-label', t('hotkeyKey'));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = t('hotkeyRemove');
    el.append(select, keyButton, remove);

    if (binding) {
      for (const text of warnings(binding, index, all)) {
        const p = document.createElement('p');
        p.className = 'warning';
        p.textContent = text;
        el.append(p);
      }
      select.addEventListener('change', () => update((b) => (b[index]!.action = select.value)));
      keyButton.addEventListener('click', () =>
        captureHotkey(keyButton, (h) => h && update((b) => (b[index]!.hotkey = h))),
      );
      onConfirmedClick(remove, () => update((b) => b.splice(index, 1)));
    } else {
      // Draft row: saved once a key is set.
      remove.addEventListener('click', () => el.remove());
      const capture = () =>
        captureHotkey(keyButton, (h) => h && update((b) => b.push({ action: select.value, hotkey: h })));
      keyButton.addEventListener('click', capture);
      queueMicrotask(() => select.focus());
    }
    return el;
  };

  const render = (s: Settings) => {
    list.replaceChildren(...s.hotkeys.map((b, i, all) => row(b, i, all)));
    ytList.replaceChildren(
      ...YOUTUBE_SHORTCUTS.map((shortcut) => {
        const li = document.createElement('li');
        const kbd = document.createElement('kbd');
        kbd.textContent = formatHotkey(shortcut.hotkey);
        const label = document.createElement('span');
        label.textContent = t(shortcut.labelKey);
        const by = s.hotkeys.find((b) => sameHotkey(b.hotkey, shortcut.hotkey));
        if (by) {
          li.className = 'overridden';
          li.title = actionLabel(by.action);
        }
        li.append(kbd, label);
        return li;
      }),
    );
  };

  addButton.addEventListener('click', () => {
    const s = getSettings();
    list.append(row(null, s.hotkeys.length, s.hotkeys));
  });

  render(getSettings());
  return render;
}
