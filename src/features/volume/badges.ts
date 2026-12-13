import { t } from '@/shared/i18n';
import { playerFromNode } from '@/shared/player/player';

/** YouTube's mute button and volume slider. */
export const VOLUME_AREA = '.ytp-volume-area';
export const MUTE_BUTTON = '.ytp-mute-button';
export const BADGES_CLASS = 'controlsplus-volume-badges';
const MONO_BADGE = `.${BADGES_CLASS} .controlsplus-badge--mono`;
const ON = 'controlsplus-badge--on';

export interface BadgeState {
  boosted: boolean;
  mono: boolean;
  reducedMotion: boolean;
}

export interface BadgeHandlers {
  /** Left click on the MONO badge (right and middle clicks: see monoAfterRightOrMiddleClick). */
  onMonoClick: () => void;
  onMonoHover: (badge: HTMLElement, hovering: boolean) => void;
}

/** A badge that slides in from the speaker icon while it is on. */
function badge(kind: string, inner: HTMLElement): HTMLElement {
  const outer = document.createElement('span');
  outer.className = `controlsplus-badge controlsplus-badge--${kind}`;
  inner.classList.add('controlsplus-badge-inner');
  outer.append(inner);
  return outer;
}

/** The badges right of YouTube's speaker icon: "!" while boosted, "MONO" while mono. */
export function createBadges(handlers: BadgeHandlers, signal: AbortSignal): HTMLElement {
  const root = document.createElement('span');
  root.className = BADGES_CLASS;

  const boost = document.createElement('span');
  boost.textContent = '!';
  boost.setAttribute('role', 'img');
  boost.setAttribute('aria-label', t('volumeBoosted'));

  const mono = document.createElement('button');
  mono.type = 'button';
  mono.textContent = t('volumeMonoBadgeText');
  mono.setAttribute('aria-label', t('volumeMonoBadge'));
  mono.addEventListener(
    'click',
    (e) => {
      e.stopPropagation();
      handlers.onMonoClick();
    },
    { signal },
  );
  mono.addEventListener('mouseenter', () => handlers.onMonoHover(mono, true), { signal });
  mono.addEventListener('mouseleave', () => handlers.onMonoHover(mono, false), { signal });

  root.append(badge('boost', boost), badge('mono', mono));
  return root;
}

/**
 * What a right or middle click on `target` does to mono: the new state, or null to leave the click to YouTube.
 * MONO always goes back to stereo, like a left click; the speaker icon switches only with `onSpeaker`.
 */
export function monoAfterRightOrMiddleClick(target: Element, mono: boolean, onSpeaker: boolean): boolean | null {
  if (target.closest(MONO_BADGE)) return false;
  if (onSpeaker && target.closest(MUTE_BUTTON)) return !mono;
  return null;
}

/**
 * Right and middle clicks on the speaker icon and MONO (see monoAfterRightOrMiddleClick): calls
 * `onMono` with the new state. Handled clicks are swallowed: no menu for the right button, and
 * press and release of the middle one too (no autoscroll).
 */
export function onMonoClick(
  signal: AbortSignal,
  state: () => { mono: boolean; onSpeaker: boolean },
  onMono: (mono: boolean, player: HTMLElement) => void,
): void {
  const handler = (e: MouseEvent) => {
    if (e.type !== 'contextmenu' && e.button !== 1) return;
    const target = e.target instanceof Element ? e.target : null;
    const player = playerFromNode(target);
    if (!player || !target) return;
    const { mono, onSpeaker } = state();
    const next = monoAfterRightOrMiddleClick(target, mono, onSpeaker);
    if (next === null) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'contextmenu' || e.type === 'auxclick') onMono(next, player);
  };
  for (const type of ['contextmenu', 'mousedown', 'mouseup', 'auxclick'] as const) {
    window.addEventListener(type, handler, { capture: true, signal });
  }
}

/** Puts the badges right after the speaker icon. Returns false while the player has none. */
export function placeBadges(player: HTMLElement, badges: HTMLElement): boolean {
  const mute = player.querySelector(`${VOLUME_AREA} ${MUTE_BUTTON}`);
  if (!mute) return false;
  mute.after(badges);
  return true;
}

export function updateBadges(root: HTMLElement, state: BadgeState): void {
  root.classList.toggle('controlsplus-reduced-motion', state.reducedMotion);
  const set = (kind: string, on: boolean) => {
    const el = root.querySelector<HTMLElement>(`.controlsplus-badge--${kind}`)!;
    el.classList.toggle(ON, on);
    // Hidden badges are out of the tab order and the accessibility tree.
    el.inert = !on;
  };
  set('boost', state.boosted);
  set('mono', state.mono);
}
