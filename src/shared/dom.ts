const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image']);
const TEXT_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);

/** True if the event comes from somewhere the user is typing. */
export function isTypingTarget(e: Event): boolean {
  for (const node of e.composedPath()) {
    if (!(node instanceof HTMLElement)) continue;
    if (node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) return true;
    if (node instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(node.type);
    if (node.isContentEditable) return true;
    const role = node.getAttribute('role');
    if (role && TEXT_ROLES.has(role)) return true;
  }
  return false;
}

/** An SVG element from its markup; empty markup gives an empty text node. */
export function svg(markup: string): Node {
  if (!markup) return document.createTextNode('');
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  return document.importNode(doc.documentElement, true);
}

export interface ElementProps {
  className?: string;
  text?: string;
  /** Attributes, e.g. `title` or `aria-label`. */
  attrs?: Record<string, string>;
  dataset?: Record<string, string>;
}

/**
 * Creates an element; `props` may be just a class name. Buttons get `type="button"`, so they
 * never submit a form.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps | string = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const p = typeof props === 'string' ? { className: props } : props;
  if (e instanceof HTMLButtonElement) e.type = 'button';
  if (p.className) e.className = p.className;
  if (p.text !== undefined) e.textContent = p.text;
  for (const [k, v] of Object.entries(p.attrs ?? {})) e.setAttribute(k, v);
  Object.assign(e.dataset, p.dataset);
  e.append(...children);
  return e;
}
