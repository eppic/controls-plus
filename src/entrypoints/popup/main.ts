import { browser } from 'wxt/browser';
import { FEATURES } from '@/features/catalog';
import { localizeDocument, setLanguage, t } from '@/shared/i18n';
import { getPath, setPath, type Settings } from '@/shared/settings/schema';
import { loadSettings, updateSettings, watchSettings } from '@/shared/settings/store';
import { applyPageAccent, onSystemAccentChange } from '@/shared/ui/accent';
import { featureIcon } from '@/shared/ui/feature-sections';
import { renderIcons } from '@/shared/ui/icons';
import { applyMotionClass } from '@/shared/ui/motion';
import '@/shared/ui/page.css';
import './style.css';

let settings = await loadSettings();
setLanguage(settings.ui.language);
localizeDocument();
renderIcons();

const list = document.getElementById('features')!;
const switches = new Map<string, HTMLInputElement>();

for (const feature of FEATURES) {
  const li = document.createElement('li');
  const label = document.createElement('label');
  const text = document.createElement('span');
  text.textContent = t(feature.labelKey);
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'switch';
  input.addEventListener('change', () => void updateSettings((s) => setPath(s, feature.enabledPath, input.checked)));
  switches.set(feature.enabledPath, input);
  label.append(featureIcon(feature.id), text, input);
  li.append(label);
  list.append(li);
}

const refresh = (s: Settings) => {
  for (const [path, input] of switches) input.checked = getPath(s, path) === true;
  applyMotionClass(s.ui);
  applyPageAccent(s);
};
refresh(settings);
watchSettings((s) => refresh((settings = s)));
onSystemAccentChange(() => applyPageAccent(settings));

document.getElementById('open-settings')!.addEventListener('click', () => {
  void browser.runtime.openOptionsPage();
  window.close();
});
