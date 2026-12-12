import { browser } from 'wxt/browser';
import { FEATURES } from '@/features/catalog';
import { QUICK_SECTIONS } from '@/features/quick';
import { applyPageTheme } from '@/features/theme/page-theme';
import { el } from '@/shared/dom';
import { localizeDocument, setLanguage } from '@/shared/i18n';
import { onQuickChanged, queryTab, type QuickRequest, type QuickState } from '@/shared/quick-controls';
import { getPath, type Settings } from '@/shared/settings/schema';
import { loadSettings, updateSettings, watchSettings } from '@/shared/settings/store';
import { openSettings } from '@/shared/open-settings';
import { renderIcons } from '@/shared/ui/icons';
import { applyMotionClass } from '@/shared/ui/motion';
import type { QuickCard } from '@/shared/ui/quick-ui';
import { showSaveError } from '@/shared/ui/save-error';
import '@/shared/ui/page.css';
import './style.css';

let settings = await loadSettings();
setLanguage(settings.ui.language);
localizeDocument();
renderIcons();

/**
 * The tab whose video the popup controls: the active one. `?tab=<id>` picks another, for the
 * browser test, which opens the popup as a tab of its own.
 */
const tabId =
  Number(new URLSearchParams(location.search).get('tab')) ||
  (await browser.tabs.query({ active: true, currentWindow: true }))[0]?.id;

let quick: QuickState | null = null;

interface Card {
  featureId: string;
  enabledPath: string;
  section: HTMLElement;
  body: HTMLFieldSetElement;
  card: QuickCard;
}

const render = () => {
  const video = quick?.video === true;
  document.getElementById('no-video')!.hidden = video;
  for (const c of cards) {
    // Switched off in the settings: no card.
    c.section.hidden = getPath(settings, c.enabledPath) !== true;
    const state = video ? (quick!.features[c.featureId] ?? null) : null;
    c.body.disabled = state === null;
    c.card.update(state, settings);
  }
};

// One request at a time, so fast wheel steps arrive in order and the last answer wins.
let queue = Promise.resolve();
const request = (req: QuickRequest = {}) => {
  queue = queue.then(async () => {
    quick = tabId === undefined ? null : await queryTab(tabId, req);
    render();
  });
};

const cards: Card[] = QUICK_SECTIONS.flatMap((s) => {
  const info = FEATURES.find((f) => f.id === s.featureId);
  if (!info) return [];
  const card = s.create({
    run: (command, value) => quick?.video && request({ feature: s.featureId, command, value }),
    updateSettings: (mutate) => void updateSettings(mutate).catch(showSaveError),
    settings: () => settings,
  });
  const body = el('fieldset', {}, card.root);
  const section = el('section', { className: 'card', dataset: { feature: s.featureId } }, body);
  return [{ featureId: s.featureId, enabledPath: info.enabledPath, section, body, card }];
});
document.getElementById('sections')!.append(...cards.map((c) => c.section));

const applySettings = (s: Settings) => {
  settings = s;
  applyMotionClass(s.ui);
  applyPageTheme(s);
  render();
};
applySettings(settings);
request();
watchSettings((s) => {
  applySettings(s);
  request();
});
// The tab's features followed a settings change (e.g. the booster's maximum).
onQuickChanged(() => tabId, () => request());

document.getElementById('open-settings')!.addEventListener('click', () => {
  void openSettings().finally(() => window.close());
});
