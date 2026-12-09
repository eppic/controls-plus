import { el } from '../dom';
import { t } from '../i18n';

const ID = 'save-error';
const VISIBLE_MS = 8000;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Tells the user that the settings could not be stored, in a snackbar at the bottom of the page. */
export function showSaveError(doc: Document = document): void {
  const bar = doc.getElementById(ID) ?? doc.body.appendChild(el('div', { className: 'snackbar', attrs: { id: ID, role: 'alert' } }));
  bar.textContent = t('settingsSaveFailed');
  bar.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (bar.hidden = true), VISIBLE_MS);
}
