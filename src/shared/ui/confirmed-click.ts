import { t } from '../i18n';

/**
 * Requires a second click within a few seconds; the first one asks for confirmation.
 * Buttons with the `icon-button` class keep their icon and ask in their title instead.
 */
export function onConfirmedClick(button: HTMLButtonElement, action: () => void): void {
  const iconOnly = button.classList.contains('icon-button');
  const label = iconOnly ? button.title : button.textContent;
  const setLabel = (text: string | null) => {
    if (!iconOnly) {
      button.textContent = text;
      return;
    }
    button.title = text ?? '';
    button.setAttribute('aria-label', text ?? '');
  };
  let timer = 0;
  const reset = () => {
    clearTimeout(timer);
    setLabel(label);
    button.classList.remove('danger');
  };
  button.addEventListener('click', () => {
    if (button.classList.contains('danger')) {
      reset();
      action();
      return;
    }
    setLabel(t('removeConfirm'));
    button.classList.add('danger');
    timer = window.setTimeout(reset, 4000);
  });
  button.addEventListener('blur', reset);
}
