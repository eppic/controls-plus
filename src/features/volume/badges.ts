import { t } from '@/shared/i18n';

/** YouTube's mute button and volume slider. */
export const VOLUME_AREA = '.ytp-volume-area';
export const MUTE_BUTTON = '.ytp-mute-button';
export const BADGES_CLASS = 'yontrols-volume-badges';
const MONO_BADGE = `.${BADGES_CLASS} .yontrols-badge--mono`;
const ON = 'yontrols-badge--on';

export interface BadgeState {
  boosted: boolean;
  mono: boolean;
  reducedMotion: boolean;
}

export interface BadgeHandlers {
  /** Left click on the MONO badge (right clicks: see monoAfterRightClick). */
  onMonoClick: () => void;
  onMonoHover: (badge: HTMLElement, hovering: boolean) => void;
}

/** A badge that slides in from the speaker icon while it is on. */
function badge(kind: string, inner: HTMLElement): HTMLElement {
  const outer = document.createElement('span');
  outer.className = `yontrols-badge yontrols-badge--${kind}`;
  inner.classList.add('yontrols-badge-inner');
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
 * What a right click on `target` does to mono: the new state, or null to leave the click to YouTube.
 * MONO always goes back to stereo, like a left click; the speaker icon switches only with `onSpeaker`.
 */
export function monoAfterRightClick(target: Element, mono: boolean, onSpeaker: boolean): boolean | null {
  if (target.closest(MONO_BADGE)) return false;
  if (onSpeaker && target.closest(MUTE_BUTTON)) return !mono;
  return null;
}

/** Puts the badges right after the speaker icon. Returns false while the player has none. */
export function placeBadges(player: HTMLElement, badges: HTMLElement): boolean {
  const mute = player.querySelector(`${VOLUME_AREA} ${MUTE_BUTTON}`);
  if (!mute) return false;
  mute.after(badges);
  return true;
}

export function updateBadges(root: HTMLElement, state: BadgeState): void {
  root.classList.toggle('yontrols-reduced-motion', state.reducedMotion);
  const set = (kind: string, on: boolean) => {
    const el = root.querySelector<HTMLElement>(`.yontrols-badge--${kind}`)!;
    el.classList.toggle(ON, on);
    // Hidden badges are out of the tab order and the accessibility tree.
    el.inert = !on;
  };
  set('boost', state.boosted);
  set('mono', state.mono);
}
