import { FEATURES } from '@/features/catalog';
import { el } from '../dom';
import { t } from '../i18n';
import { WheelStepper } from '../input/wheel';
import type { Settings } from '../settings/schema';
import { featureIcon } from './feature-sections';
import { iconElement } from './icons';

/** Building blocks of the popup's quick controls, one card per feature. */

/** What a feature's card can do; the popup provides it. */
export interface QuickApi {
  /** Sends a command to the feature in the tab; the card is updated with the answer. */
  run(command: string, value?: unknown): void;
  /** Changes the stored settings (only for settings that live in a card, like the booster). */
  updateSettings(mutate: (s: Settings) => void): void;
  settings(): Settings;
}

/** A feature's card content; `update` gets the feature's state, or null without a video. */
export interface QuickCard {
  root: HTMLElement;
  update(state: unknown, settings: Settings): void;
}

export interface QuickSection {
  featureId: string;
  create(api: QuickApi): QuickCard;
}

/** Card header like on the settings page: the feature's icon and name, `controls` on the right. */
export function quickHeader(featureId: string, ...controls: HTMLElement[]): HTMLElement {
  const feature = FEATURES.find((f) => f.id === featureId);
  return el('header', 'card-header', featureIcon(featureId), el('h2', { text: feature ? t(feature.labelKey) : '' }), ...controls);
}

export interface Stepper {
  root: HTMLElement;
  setValue(text: string): void;
  /** Greys out − and + where no further step is possible. */
  setLimits(canDecrease: boolean, canIncrease: boolean): void;
}

/** "− 1.5× +": − and + step, a click on the value toggles (like the player button). */
export function valueStepper(o: {
  decreaseLabel: string;
  increaseLabel: string;
  toggleLabel: string;
  onStep: (direction: number) => void;
  onToggle: () => void;
}): Stepper {
  const iconButton = (icon: string, label: string, onClick: () => void) => {
    const b = el('button', { className: `icon-button stepper-${icon}`, attrs: { 'aria-label': label, title: label } }, iconElement(icon));
    b.addEventListener('click', onClick);
    return b;
  };
  const decrease = iconButton('remove', o.decreaseLabel, () => o.onStep(-1));
  const increase = iconButton('add', o.increaseLabel, () => o.onStep(1));
  const value = el('button', { className: 'stepper-value', attrs: { title: o.toggleLabel } });
  value.addEventListener('click', o.onToggle);
  return {
    root: el('div', 'stepper', decrease, value, increase),
    setValue: (text) => (value.textContent = text),
    setLimits(canDecrease, canIncrease) {
      decrease.disabled = !canDecrease;
      increase.disabled = !canIncrease;
    },
  };
}

/**
 * The wheel over `el` steps (+1 up, -1 down) without any modifier, with the user's wheel
 * settings (inversion, trackpad threshold). Nothing happens inside a disabled fieldset.
 */
export function onWheelSteps(el: HTMLElement, input: () => Settings['input'], onStep: (direction: number) => void): void {
  const stepper = new WheelStepper(input);
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (el.closest('fieldset')?.disabled) return;
      const dir = stepper.push(e);
      if (dir !== 0) onStep(dir);
    },
    { passive: false },
  );
}

export interface TextSwitch {
  root: HTMLButtonElement;
  set(on: boolean): void;
}

/** A switch with its state written inside, e.g. "MONO" / "STEREO". */
export function textSwitch(o: { label: string; onText: string; offText: string; onChange: (on: boolean) => void }): TextSwitch {
  const text = el('span', 'text-switch-text');
  const root = el('button', { className: 'text-switch', attrs: { role: 'switch', 'aria-label': o.label } }, text);
  const set = (on: boolean) => {
    root.setAttribute('aria-checked', String(on));
    text.textContent = on ? o.onText : o.offText;
  };
  root.addEventListener('click', () => o.onChange(root.getAttribute('aria-checked') !== 'true'));
  set(false);
  return { root, set };
}
