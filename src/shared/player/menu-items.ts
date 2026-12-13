import { el, svg } from '../dom';
import { t } from '../i18n';

/**
 * Our entries in the player's right-click menu, after YouTube's own.
 *
 * YouTube creates its menu on the first right click and sizes it to its items each time it
 * opens. So the items are placed right before YouTube opens the menu; on the very first open
 * the menu does not exist yet, so they are added afterwards and the menu grown to fit.
 */
export interface MenuItem {
  /** Class of the entry's element, unique per item. */
  className: string;
  /** SVG markup, 24×24. */
  icon: string;
  labelKey: string;
  /** Position among our entries: lower comes first. */
  order: number;
  /** Checked on every right click. */
  shown(): boolean;
  activate(): void;
}

const MENU = '.ytp-contextmenu';
const PANEL_MENU = `${MENU} .ytp-panel-menu`;

const items: MenuItem[] = [];

function createNode(item: MenuItem): HTMLElement {
  const node = el(
    'div',
    { className: `ytp-menuitem ${item.className}`, attrs: { role: 'menuitem', tabindex: '0' } },
    el('div', 'ytp-menuitem-icon', svg(item.icon)),
    el('div', { className: 'ytp-menuitem-label', text: t(item.labelKey) }),
    el('div', 'ytp-menuitem-content'),
  );
  const activate = () => {
    const menu = node.closest<HTMLElement>(MENU);
    if (menu) menu.style.display = 'none';
    item.activate();
  };
  node.addEventListener('click', activate);
  node.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    activate();
  });
  return node;
}

/** Puts the shown items, in order, at the end of every player menu. Returns the entries that were newly added. */
export function placeMenuItems(): HTMLElement[] {
  const added: HTMLElement[] = [];
  const shown = items.filter((i) => i.shown()).sort((a, b) => a.order - b.order);
  for (const list of document.querySelectorAll<HTMLElement>(PANEL_MENU)) {
    for (const item of items) if (!shown.includes(item)) list.querySelector(`:scope > .${item.className}`)?.remove();
    const nodes = shown.map((item) => {
      let node = list.querySelector<HTMLElement>(`:scope > .${item.className}`);
      if (!node) added.push((node = createNode(item)));
      return node;
    });
    const tail = [...list.children].slice(list.children.length - nodes.length);
    if (nodes.some((node, i) => tail[i] !== node)) list.append(...nodes);
  }
  return added;
}

/** Grows a menu that YouTube already sized without the entry, keeping it inside the window. */
export function fitMenu(node: HTMLElement): void {
  const menu = node.closest<HTMLElement>(MENU);
  const extra = node.offsetHeight;
  if (!menu || !extra) return;
  for (const el of [menu, menu.querySelector<HTMLElement>('.ytp-panel'), node.parentElement]) {
    const height = parseFloat(el?.style.height ?? '');
    if (el && height) el.style.height = `${height + extra}px`;
  }
  const overflow = menu.getBoundingClientRect().bottom - window.innerHeight;
  const top = parseFloat(menu.style.top);
  if (overflow > 0 && top) menu.style.top = `${Math.max(0, top - overflow)}px`;
}

/** Adds the item to the player's menu until `signal` aborts. */
export function addMenuItem(item: MenuItem, signal: AbortSignal): void {
  if (signal.aborted) return;
  items.push(item);
  window.addEventListener(
    'contextmenu',
    () => {
      placeMenuItems();
      setTimeout(() => placeMenuItems().forEach(fitMenu), 0);
    },
    { capture: true, signal },
  );
  signal.addEventListener('abort', () => {
    items.splice(items.indexOf(item), 1);
    for (const node of document.querySelectorAll(`.${item.className}`)) node.remove();
  });
}
