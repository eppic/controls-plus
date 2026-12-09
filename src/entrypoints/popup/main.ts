import { FEATURES } from '@/features/catalog';
import { applyPageAccent, onSystemAccentChange } from '@/features/theme/page-accent';
import { el } from '@/shared/dom';
import { localizeDocument, setLanguage, t } from '@/shared/i18n';
import { getPath, setPath, type Settings } from '@/shared/settings/schema';
import { loadSettings, updateSettings, watchSettings } from '@/shared/settings/store';
import { openSettings } from '@/shared/open-settings';
import { featureIcon } from '@/shared/ui/feature-sections';
import { renderIcons } from '@/shared/ui/icons';
import { applyMotionClass } from '@/shared/ui/motion';
import { showSaveError } from '@/shared/ui/save-error';
import '@/shared/ui/page.css';
import './style.css';

let settings = await loadSettings();
setLanguage(settings.ui.language);
localizeDocument();
renderIcons();

const list = document.getElementById('features')!;
const switches = new Map<string, HTMLInputElement>();

for (const feature of FEATURES) {
  const input = el('input', { className: 'switch', attrs: { type: 'checkbox' } });
  input.addEventListener('change', () => {
    // Not stored: show the switch as it was again.
    updateSettings((s) => setPath(s, feature.enabledPath, input.checked)).catch(() => {
      refresh(settings);
      showSaveError();
    });
  });
  switches.set(feature.enabledPath, input);
  list.append(el('li', {}, el('label', {}, featureIcon(feature.id), el('span', { text: t(feature.labelKey) }), input)));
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
  void openSettings().finally(() => window.close());
});
