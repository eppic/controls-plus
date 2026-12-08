import { svgFromString } from '../dom';
import { t } from '../i18n';
import { openSettings } from '../open-settings';
import iconSvg from './settings-link.svg?raw';

/**
 * "Controls Plus Settings" as the last entry of the player's right-click menu.
 *
 * YouTube creates its menu on the first right click and sizes it to its items each time it
 * opens. So the item is added right before YouTube opens the menu; on the very first open
 * the menu does not exist yet, so the item is added afterwards and the menu grown to fit.
 */
export const ITEM_CLASS = 'yontrols-settings-menuitem';
const MENU = '.ytp-contextmenu';
const PANEL_MENU = `${MENU} .ytp-panel-menu`;

function createItem(): HTMLElement {
  const item = document.createElement('div');
  item.className = `ytp-menuitem ${ITEM_CLASS}`;
  item.setAttribute('role', 'menuitem');
  item.tabIndex = 0;
  const icon = document.createElement('div');
  icon.className = 'ytp-menuitem-icon';
  icon.append(svgFromString(iconSvg));
  const label = document.createElement('div');
  label.className = 'ytp-menuitem-label';
  label.textContent = t('settingsMenuItem');
  const content = document.createElement('div');
  content.className = 'ytp-menuitem-content';
  item.append(icon, label, content);

  const open = () => {
    openSettings();
    const menu = item.closest<HTMLElement>(MENU);
    if (menu) menu.style.display = 'none';
  };
  item.addEventListener('click', open);
  item.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    open();
  });
  return item;
}

/** Makes the item the last entry of every player menu. Returns the items that were newly added. */
export function placeSettingsItems(): HTMLElement[] {
  const added: HTMLElement[] = [];
  for (const list of document.querySelectorAll<HTMLElement>(PANEL_MENU)) {
    let item = list.querySelector<HTMLElement>(`:scope > .${ITEM_CLASS}`);
    if (!item) added.push((item = createItem()));
    if (list.lastElementChild !== item) list.append(item);
  }
  return added;
}

export function removeSettingsItems(): void {
  for (const item of document.querySelectorAll(`.${ITEM_CLASS}`)) item.remove();
}

/** Grows a menu that YouTube already sized without the item, keeping it inside the window. */
export function fitMenu(item: HTMLElement): void {
  const menu = item.closest<HTMLElement>(MENU);
  const extra = item.offsetHeight;
  if (!menu || !extra) return;
  for (const el of [menu, menu.querySelector<HTMLElement>('.ytp-panel'), item.parentElement]) {
    const height = parseFloat(el?.style.height ?? '');
    if (el && height) el.style.height = `${height + extra}px`;
  }
  const overflow = menu.getBoundingClientRect().bottom - window.innerHeight;
  const top = parseFloat(menu.style.top);
  if (overflow > 0 && top) menu.style.top = `${Math.max(0, top - overflow)}px`;
}

export function installSettingsMenuItem(signal: AbortSignal, enabled: () => boolean): void {
  window.addEventListener(
    'contextmenu',
    () => {
      if (!enabled()) return removeSettingsItems();
      placeSettingsItems();
      setTimeout(() => placeSettingsItems().forEach(fitMenu), 0);
    },
    { capture: true, signal },
  );
  signal.addEventListener('abort', removeSettingsItems);
}
