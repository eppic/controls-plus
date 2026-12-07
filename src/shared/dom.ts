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

export function svgFromString(markup: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  return document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
}
