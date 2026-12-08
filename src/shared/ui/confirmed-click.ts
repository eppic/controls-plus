import { t } from '../i18n';

/** Requires a second click within a few seconds; the first one asks for confirmation. */
export function onConfirmedClick(button: HTMLButtonElement, action: () => void): void {
  const label = button.textContent;
  let timer = 0;
  const reset = () => {
    clearTimeout(timer);
    button.textContent = label;
    button.classList.remove('danger');
  };
  button.addEventListener('click', () => {
    if (button.classList.contains('danger')) {
      reset();
      action();
      return;
    }
    button.textContent = t('removeConfirm');
    button.classList.add('danger');
    timer = window.setTimeout(reset, 4000);
  });
  button.addEventListener('blur', reset);
}
