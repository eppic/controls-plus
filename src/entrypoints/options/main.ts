import { localizeDocument, t } from '@/shared/i18n';
import type { Settings } from '@/shared/settings/schema';
import {
  exportSettings,
  loadSettings,
  parseSettingsExport,
  resetSettings,
  saveSettings,
  watchSettings,
} from '@/shared/settings/store';
import { bindSettings } from '@/shared/ui/bind-settings';
import '@/shared/ui/page.css';
import { setupHotkeys } from './hotkeys';
import './style.css';

localizeDocument();
document.title = `${t('extName')} – ${t('settingsTitle')}`;

let settings: Settings = await loadSettings();
const getSettings = () => settings;
const save = (s: Settings) => {
  settings = s;
  void saveSettings(s);
};

const refreshForm = bindSettings(document, getSettings, save);
const refreshHotkeys = setupHotkeys(getSettings, save);

watchSettings((s) => {
  settings = s;
  refreshForm(s);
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
    status.textContent = t('backupImported');
  } catch {
    status.textContent = t('backupImportFailed');
  }
});

document.getElementById('backup-reset')!.addEventListener('click', async () => {
  if (!confirm(t('backupResetConfirm'))) return;
  await resetSettings();
});
