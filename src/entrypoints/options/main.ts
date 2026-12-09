import { browser } from 'wxt/browser';
import { formatNumber, localizeDocument, setLanguage, t } from '@/shared/i18n';
import { SPEED_STEPS, VOLUME_STEPS, type Settings } from '@/shared/settings/schema';
import {
  exportSettings,
  loadSettings,
  parseSettingsExport,
  resetSettings,
  saveSettings,
  watchSettings,
} from '@/shared/settings/store';
import { bindSettings } from '@/shared/ui/bind-settings';
import { renderFeatureSections } from '@/shared/ui/feature-sections';
import { renderIcons, svgElement } from '@/shared/ui/icons';
import { renderModifierConflicts } from '@/shared/ui/modifier-conflicts';
import { applyMotionClass, onSystemMotionChange } from '@/shared/ui/motion';
import '@/shared/ui/page.css';
import controlGuySvg from '@@/assets/control-guy.svg?raw';
import { setupHotkeys } from './hotkeys';
import { setupTheme } from './theme';
import './style.css';

let settings: Settings = await loadSettings();
setLanguage(settings.ui.language);

document.querySelector('.page-logo')!.replaceChildren(svgElement(controlGuySvg));
renderFeatureSections();
renderIcons();

// Number dropdowns, labeled in the user's locale.
const NUMBER_OPTIONS: Record<string, readonly number[]> = { speedSteps: SPEED_STEPS, volumeSteps: VOLUME_STEPS };
for (const select of document.querySelectorAll<HTMLSelectElement>('select[data-number-options]')) {
  for (const n of NUMBER_OPTIONS[select.dataset.numberOptions!] ?? []) select.add(new Option('', String(n)));
}

/** Texts that are not rendered from the settings; again on a change of language. */
const localizePage = () => {
  localizeDocument();
  document.title = `${t('extName')} – ${t('settingsTitle')}`;
  document.getElementById('page-version')!.textContent = t('versionLabel', browser.runtime.getManifest().version);
  for (const option of document.querySelectorAll<HTMLOptionElement>('select[data-number-options] option')) {
    option.textContent = formatNumber(Number(option.value));
  }
};
localizePage();

// Pages (#settings, #theme, #hotkeys)
const showPage = () => {
  const page = location.hash.slice(1) || 'settings';
  for (const el of document.querySelectorAll<HTMLElement>('[data-page]')) el.hidden = el.dataset.page !== page;
  for (const a of document.querySelectorAll<HTMLElement>('[data-page-link]')) {
    if (a.dataset.pageLink === page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
};
window.addEventListener('hashchange', showPage);
showPage();

const getSettings = () => settings;
const save = (s: Settings) => {
  settings = s;
  renderModifierConflicts(s);
  void saveSettings(s);
  applyLanguage(s);
};
renderModifierConflicts(settings);

const refreshForm = bindSettings(document, getSettings, save);
applyMotionClass(settings.ui);
onSystemMotionChange(() => applyMotionClass(settings.ui));
const refreshHotkeys = setupHotkeys(getSettings, save);

const refreshTheme = setupTheme(getSettings, save);

/** Switches the page to another language in place (a reload would flash). */
let language = settings.ui.language;
function applyLanguage(s: Settings) {
  if (s.ui.language === language) return;
  language = s.ui.language;
  setLanguage(language);
  localizePage();
  renderModifierConflicts(s);
  refreshTheme(s);
  if (!document.querySelector('.hotkey-key.capturing')) refreshHotkeys(s);
}

watchSettings((s) => {
  applyLanguage(s);
  settings = s;
  refreshForm(s);
  renderModifierConflicts(s);
  applyMotionClass(s.ui);
  refreshTheme(s);
  if (!document.querySelector('.hotkey-key.capturing')) refreshHotkeys(s);
});

// Backup
const status = document.getElementById('backup-status')!;
const fileInput = document.getElementById('backup-file') as HTMLInputElement;

document.getElementById('backup-export')!.addEventListener('click', () => {
  const blob = new Blob([exportSettings(settings)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `yontrols-settings-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

document.getElementById('backup-import')!.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;
  try {
    save(parseSettingsExport(await file.text()));
    refreshForm(settings);
    refreshHotkeys(settings);
    refreshTheme(settings);
    status.textContent = t('backupImported');
  } catch {
    status.textContent = t('backupImportFailed');
  }
});

document.getElementById('backup-reset')!.addEventListener('click', async () => {
  if (!confirm(t('backupResetConfirm'))) return;
  await resetSettings();
});
