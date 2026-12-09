import { contrastIssues } from '@/features/theme/palette';
import { fitAccent, readSystemAccent, toHex } from '@/shared/color';
import { t } from '@/shared/i18n';
import { findTheme, MAX_USER_THEMES, type Settings, type ThemeColors, type UserTheme } from '@/shared/settings/schema';
import { THEME_PRESETS } from '@/shared/settings/theme-presets';
import { applyPageAccent, onSystemAccentChange } from '@/shared/ui/accent';
import { deleteButton } from '@/shared/ui/confirmed-click';

const COLOR_LABELS: Record<keyof ThemeColors, string> = {
  background: 'themeColorBackground',
  surface: 'themeColorSurface',
  text: 'themeColorText',
  textSecondary: 'themeColorTextSecondary',
  accent: 'themeColorAccent',
  link: 'themeColorLink',
};
/** Own CSS is saved this long after the last keystroke. */
const CSS_SAVE_DELAY_MS = 800;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** A theme chip: a dot with the theme's background and accent, and its name. */
function chip(name: string, colors: ThemeColors): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-preset';
  const preview = document.createElement('span');
  preview.className = 'theme-preset-preview';
  preview.style.background = colors.background;
  preview.style.setProperty('--preset-accent', colors.accent);
  const label = document.createElement('span');
  label.textContent = name;
  button.append(preview, label);
  return button;
}

/**
 * The theme page: mode choice (bound by `bindSettings`), the list of built-in and own themes
 * with their colors, and the own CSS. Returns a function that refreshes it from new settings.
 */
export function setupTheme(getSettings: () => Settings, save: (s: Settings) => void): (s: Settings) => void {
  const list = $<HTMLDivElement>('theme-list');
  const colorInputs = [...document.querySelectorAll<HTMLInputElement>('[data-theme-color]')];
  const nameInput = $<HTMLInputElement>('theme-name');

  const ownTheme = (s: Settings): UserTheme | undefined => s.theme.themes.find((x) => x.id === s.theme.selected);
  const change = (mutate: (s: Settings) => void) => {
    const s = structuredClone(getSettings());
    mutate(s);
    save(s);
    refresh(s);
  };

  const renderList = (s: Settings) => {
    const entries = [
      ...THEME_PRESETS.map((p) => ({ id: p.id, name: t(p.labelKey), colors: p.colors })),
      ...s.theme.themes.map((x) => ({ id: x.id, name: x.name || t('themeUnnamed'), colors: x.colors })),
    ];
    const buttons = entries.map(({ id, name, colors }) => {
      const button = chip(name, colors);
      button.dataset.themeId = id;
      button.setAttribute('aria-pressed', String(id === s.theme.selected));
      button.addEventListener('click', () => change((x) => (x.theme.selected = id)));
      return button;
    });
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'theme-preset theme-add';
    add.textContent = '+';
    add.title = t('themeAdd');
    add.setAttribute('aria-label', t('themeAdd'));
    add.disabled = s.theme.themes.length >= MAX_USER_THEMES;
    add.addEventListener('click', () => {
      change((x) => {
        const id = `own-${Date.now().toString(36)}`;
        const colors = { ...(findTheme(x, x.theme.selected) ?? THEME_PRESETS[0]!.colors) };
        x.theme.themes.push({ id, name: t('themeNewName', String(x.theme.themes.length + 1)), colors });
        x.theme.selected = id;
      });
      nameInput.focus();
      nameInput.select();
    });
    list.replaceChildren(...buttons, add);
  };

  const refresh = (s: Settings) => {
    renderList(s);
    const own = ownTheme(s);
    const colors = findTheme(s, s.theme.selected)!;
    for (const input of colorInputs) input.value = colors[input.dataset.themeColor as keyof ThemeColors];
    ($('theme-colors') as HTMLFieldSetElement).disabled = !own;
    $('theme-builtin-hint').hidden = !!own;
    $('theme-own').hidden = !own;
    if (own && document.activeElement !== nameInput) nameInput.value = own.name;

    const issues = contrastIssues(colors);
    const contrastNote = $('theme-contrast');
    contrastNote.hidden = issues.length === 0;
    contrastNote.querySelector('.caution-text')!.textContent = t(
      'themeContrastWarning',
      issues.map((k) => t(COLOR_LABELS[k])).join(', '),
    );

    const system = readSystemAccent();
    const swatch = $('system-accent-swatch');
    swatch.hidden = !system;
    $('system-accent-unavailable').hidden = !!system;
    if (system) {
      const hex = toHex(fitAccent(system));
      swatch.style.background = hex;
      swatch.title = t('themeSystemAccentInUse', hex);
      swatch.setAttribute('aria-label', swatch.title);
    }
    applyPageAccent(s);
  };

  for (const input of colorInputs) {
    input.addEventListener('change', () =>
      change((s) => {
        const own = ownTheme(s);
        if (own) own.colors[input.dataset.themeColor as keyof ThemeColors] = input.value;
      }),
    );
  }
  nameInput.addEventListener('change', () =>
    change((s) => {
      const own = ownTheme(s);
      if (own) own.name = nameInput.value.trim();
    }),
  );
  const remove = deleteButton(t('themeDelete'), () =>
    change((s) => {
      s.theme.themes = s.theme.themes.filter((x) => x.id !== s.theme.selected);
      s.theme.selected = THEME_PRESETS[0]!.id;
    }),
  );
  remove.id = 'theme-delete';
  remove.dataset.i18nTitle = remove.dataset.i18nAriaLabel = 'themeDelete';
  $('theme-delete-slot').replaceWith(remove);

  // Own CSS: bound by `bindSettings` on "change"; also save while typing.
  const css = $<HTMLTextAreaElement>('theme-css');
  let cssTimer = 0;
  css.addEventListener('input', () => {
    clearTimeout(cssTimer);
    cssTimer = window.setTimeout(() => css.dispatchEvent(new Event('change')), CSS_SAVE_DELAY_MS);
  });
  css.addEventListener('change', () => clearTimeout(cssTimer));

  onSystemAccentChange(() => refresh(getSettings()));
  refresh(getSettings());
  return refresh;
}
