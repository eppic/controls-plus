import { browser } from 'wxt/browser';
import { svg } from '@/shared/dom';
import { formatNumber, formatPercent, localizeDocument, setLanguage, t } from '@/shared/i18n';
import { answerSettingsLookups } from '@/shared/open-settings';
import { QUALITY_OVERRIDES, QUALITY_TARGETS, SPEED_STEPS, VOLUME_STEPS } from '@/shared/settings/schema';
import { createSettingsState } from '@/shared/settings/state';
import { exportSettings, loadSettings, parseSettingsExport, resetSettings, watchSettings } from '@/shared/settings/store';
import { bindSettings } from '@/shared/ui/bind-settings';
import { onConfirmedClick } from '@/shared/ui/confirmed-click';
import { renderFeatureSections } from '@/shared/ui/feature-sections';
import { renderIcons } from '@/shared/ui/icons';
import { renderModifierConflicts } from '@/shared/ui/modifier-conflicts';
import { applyMotionClass, onSystemMotionChange } from '@/shared/ui/motion';
import { renderResetMarkers } from '@/shared/ui/reset-markers';
import { showSaveError } from '@/shared/ui/save-error';
import '@/shared/ui/page.css';
import controlGuySvg from '@@/assets/control-guy.svg?raw';
import { setupEmbeds } from './embeds';
import { setupHotkeys } from './hotkeys';
import { setupTheme } from './theme';
import './style.css';

// Opening the settings again (hotkey, player menu, popup) switches to this tab.
answerSettingsLookups();
// If storing fails, the page goes back to what is stored, so it never shows unsaved changes.
const restoreStored = () => {
  showSaveError();
  void loadSettings().then((s) => state.replace(s));
};
const state = createSettingsState(await loadSettings(), undefined, restoreStored);
setLanguage(state.get().ui.language);

document.querySelector('.page-logo')!.replaceChildren(svg(controlGuySvg));
renderFeatureSections();
renderIcons();

// Number dropdowns, labeled with their unit in the user's locale.
const NUMBER_OPTIONS: Record<string, { values: readonly number[]; format: (n: number) => string }> = {
  speedSteps: { values: SPEED_STEPS, format: (n) => `${formatNumber(n)}×` },
  volumeSteps: { values: VOLUME_STEPS, format: formatPercent },
};
for (const select of document.querySelectorAll<HTMLSelectElement>('select[data-number-options]')) {
  for (const n of NUMBER_OPTIONS[select.dataset.numberOptions!]?.values ?? []) select.add(new Option('', String(n)));
}

// Quality dropdowns: playlists, Shorts and embedded players also offer "Same as default".
const QUALITY_NAMES: Record<string, string> = {
  same: 'qualitySame',
  auto: 'qualityTargetAuto',
  screen: 'qualityTargetScreen',
  player: 'qualityTargetPlayer',
};
/** Resolutions known by a short name. */
const QUALITY_NICKNAMES: Record<string, string> = { '4320': '8K', '2160': '4K' };
const qualityLabel = (value: string) => {
  if (QUALITY_NAMES[value]) return t(QUALITY_NAMES[value]);
  return QUALITY_NICKNAMES[value] ? `${value}p (${QUALITY_NICKNAMES[value]})` : `${value}p`;
};
for (const select of document.querySelectorAll<HTMLSelectElement>('select[data-quality-options]')) {
  for (const value of select.dataset.qualityOptions === 'override' ? QUALITY_OVERRIDES : QUALITY_TARGETS) {
    select.add(new Option('', value));
  }
}

/** Texts that are not rendered from the settings; again on a change of language. */
const localizePage = () => {
  localizeDocument();
  // While developing in a worktree: its name, to tell the dev browsers apart (scripts/start.mjs).
  document.title = import.meta.env.WXT_WORKTREE || `${t('extName')} – ${t('settingsTitle')}`;
  document.getElementById('page-version')!.textContent = t('versionLabel', browser.runtime.getManifest().version);
  for (const select of document.querySelectorAll<HTMLSelectElement>('select[data-number-options]')) {
    const { format } = NUMBER_OPTIONS[select.dataset.numberOptions!]!;
    for (const option of select.options) option.textContent = format(Number(option.value));
  }
  for (const select of document.querySelectorAll<HTMLSelectElement>('select[data-quality-options]')) {
    for (const option of select.options) option.textContent = qualityLabel(option.value);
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

// Every part of the page follows `state`. The language comes first, so the others render in the new one.
let language = state.get().ui.language;
state.subscribe((s) => {
  if (s.ui.language === language) return;
  // Switched in place: a reload would flash.
  language = s.ui.language;
  setLanguage(language);
  localizePage();
});
const renderPage = () => {
  renderModifierConflicts(state.get());
  applyMotionClass(state.get().ui);
};
state.subscribe(renderPage);
renderPage();
onSystemMotionChange(renderPage);

bindSettings(document, state);
// Only on the settings page: the theme and hotkeys pages have their own controls.
renderResetMarkers(document.querySelector('[data-page="settings"]')!, state);
setupHotkeys(state);
setupTheme(state);
setupEmbeds(state);
watchSettings((s) => state.replace(s));

// Backup
const status = document.getElementById('backup-status')!;
const fileInput = document.getElementById('backup-file') as HTMLInputElement;

document.getElementById('backup-export')!.addEventListener('click', () => {
  const blob = new Blob([exportSettings(state.get())], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `controls-plus-settings-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

document.getElementById('backup-import')!.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;
  try {
    state.replace(parseSettingsExport(await file.text()), { save: true });
    status.textContent = t('backupImported');
  } catch {
    status.textContent = t('backupImportFailed');
  }
});

onConfirmedClick(document.getElementById('backup-reset') as HTMLButtonElement, () => void resetSettings().catch(restoreStored), 'backupResetConfirm');
