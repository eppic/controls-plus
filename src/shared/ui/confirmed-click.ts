import { t } from '../i18n';
import { materialIcon, svgElement } from './icons';

/** How long the button waits for the confirming second click. */
const CONFIRM_TIMEOUT_MS = 4000;
const CONFIRM_TEXT_CLASS = 'confirm-text';

/**
 * Requires a second click within a few seconds; the first one asks for confirmation, in the
 * button itself so it is readable without hovering. A text button shows the message `confirmKey`
 * instead of its label; an icon button (see `deleteButton`) shows it next to its icon.
 * Blur, Escape or the timeout cancel.
 */
export function onConfirmedClick(button: HTMLButtonElement, action: () => void, confirmKey = 'removeConfirm'): void {
  const slot = button.querySelector<HTMLElement>(`.${CONFIRM_TEXT_CLASS}`);
  /** The normal texts, taken when asking (they may have changed with the language since). */
  let saved = { label: '', title: '', text: '' };
  let timer = 0;

  const setConfirming = (on: boolean) => {
    const confirmText = t(confirmKey);
    if (on) saved = { label: button.getAttribute('aria-label') ?? '', title: button.title, text: button.textContent ?? '' };
    button.classList.toggle('confirming', on);
    if (slot) {
      slot.textContent = on ? confirmText : '';
      button.title = on ? confirmText : saved.title;
      button.setAttribute('aria-label', on ? confirmText : saved.label);
    } else {
      button.textContent = on ? confirmText : saved.text;
    }
  };
  const reset = () => {
    clearTimeout(timer);
    if (button.classList.contains('confirming')) setConfirming(false);
  };

  button.addEventListener('click', () => {
    if (button.classList.contains('confirming')) {
      reset();
      action();
      return;
    }
    setConfirming(true);
    timer = window.setTimeout(reset, CONFIRM_TIMEOUT_MS);
  });
  button.addEventListener('blur', reset);
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && button.classList.contains('confirming')) {
      e.preventDefault();
      reset();
    }
  });
}

/**
 * The round trash button used for every deletable item. With `confirm` (the default) the first
 * click turns it into a red "Delete?" pill and the second one deletes; without, it deletes at once
 * (for things not saved yet).
 */
export function deleteButton(label: string, action: () => void, { confirm = true } = {}): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button delete-button';
  button.dataset.control = 'delete';
  button.title = label;
  button.setAttribute('aria-label', label);
  const text = document.createElement('span');
  text.className = CONFIRM_TEXT_CLASS;
  text.setAttribute('aria-live', 'polite');
  button.append(svgElement(materialIcon('delete')), text);
  if (confirm) onConfirmedClick(button, action);
  else button.addEventListener('click', action);
  return button;
}
