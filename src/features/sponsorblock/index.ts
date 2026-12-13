import { svg } from '@/shared/dom';
import { t } from '@/shared/i18n';
import { addPlayerButton, createPlayerButton } from '@/shared/player/buttons';
import { controlsOf, PLAYER_SELECTOR } from '@/shared/player/player';
import { onPlayersChanged } from '@/shared/player/watch';
import type { Settings } from '@/shared/settings/schema';
import { hideToast, showToast } from '@/shared/ui/toast';
import { SB, sponsorBlockState } from './logic';
import shieldSvg from './shield.svg?raw';

export const BUTTON_CLASS = 'controlsplus-sponsorblock-button';
/** On a player: SponsorBlock's state there (see logic.ts). content/style.css shows and hides the buttons by it. */
export const STATE_ATTR = 'data-controlsplus-sponsorblock';
const RIGHT_CONTROLS = '.ytp-right-controls';

/**
 * Compact SponsorBlock button (experimental): if SponsorBlock put its buttons into the player,
 * one button of ours stands in for them. A left click starts a segment (SponsorBlock's start
 * button), a middle or right click opens SponsorBlock's popup (its info button). While a segment
 * is recorded or waits to be submitted, SponsorBlock's own buttons show instead of ours.
 * Kept simple on purpose: it only clicks SponsorBlock's buttons and reads whether they show.
 * Only YouTube itself, not embedded players.
 */
export function startCompactSponsorBlock(signal: AbortSignal, settings: () => Settings): void {
  if (window !== window.top) return;

  // SponsorBlock switches its buttons with their inline style: watch it in every player's controls.
  const watched = new WeakSet<Element>();
  const styles = new MutationObserver(() => update());
  const update = () => {
    for (const player of document.querySelectorAll<HTMLElement>(PLAYER_SELECTOR)) {
      const right = controlsOf(player).querySelector(RIGHT_CONTROLS);
      const state = right ? sponsorBlockState(right) : 'absent';
      if (state === 'absent') player.removeAttribute(STATE_ATTR);
      else if (player.getAttribute(STATE_ATTR) !== state) player.setAttribute(STATE_ATTR, state);
      if (right && !watched.has(right)) {
        watched.add(right);
        styles.observe(right, { attributes: true, attributeFilter: ['style'], subtree: true });
      }
    }
  };
  const stopWatching = onPlayersChanged(update);

  const removeButton = addPlayerButton({
    id: 'sponsorblock',
    // After our other buttons, next to where SponsorBlock's were.
    order: 100,
    create: (player) => {
      const button = createPlayerButton(t('sponsorBlockButtonLabel'));
      button.classList.add(BUTTON_CLASS);
      button.append(svg(shieldSvg));
      const click = (selector: string) => {
        hideToast(player);
        controlsOf(player).querySelector<HTMLElement>(`${RIGHT_CONTROLS} ${selector}`)?.click();
      };
      button.addEventListener('click', () => click(SB.start), { signal });
      // No autoscroll on a middle press.
      button.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault(), { signal });
      button.addEventListener('auxclick', (e) => e.button === 1 && click(SB.info), { signal });
      button.addEventListener(
        'contextmenu',
        (e) => {
          e.preventDefault();
          e.stopPropagation(); // not YouTube's menu
          click(SB.info);
        },
        { signal },
      );
      button.addEventListener('mouseenter', () => showToast(player, t('sponsorBlockTooltip'), settings().ui, { anchor: button, persistent: true }), { signal });
      button.addEventListener('mouseleave', () => hideToast(player), { signal });
      return button;
    },
  });

  signal.addEventListener(
    'abort',
    () => {
      stopWatching();
      styles.disconnect();
      removeButton();
      for (const player of document.querySelectorAll(`[${STATE_ATTR}]`)) player.removeAttribute(STATE_ATTR);
    },
    { once: true },
  );
}
