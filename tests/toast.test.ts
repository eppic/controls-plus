import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/shared/settings/schema';
import { hideToast, showToast } from '@/shared/ui/toast';

let player: HTMLElement;
let anchor: HTMLElement;
let native: HTMLElement;

const rect = (x: number, y: number, width: number, height: number) =>
  ({ x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => {
  document.body.innerHTML = `
    <div class="html5-video-player">
      <div class="ytp-bezel-text-hide"><div class="ytp-bezel-text-wrapper"><div class="ytp-bezel-text"></div></div></div>
      <button class="anchor"></button>
    </div>`;
  player = document.querySelector('.html5-video-player')!;
  anchor = player.querySelector('.anchor')!;
  native = player.querySelector('.ytp-bezel-text')!;
  player.getBoundingClientRect = () => rect(0, 0, 1000, 500);
  anchor.getBoundingClientRect = () => rect(100, 450, 40, 40);
  // Visible: happy-dom has no layout.
  anchor.getClientRects = () => [rect(100, 450, 40, 40)] as unknown as DOMRectList;
});

/** The visible toast. */
const shown = () => [...player.querySelectorAll<HTMLElement>(':scope > .controlsplus-toast')].filter((t) => !t.hidden);
const ui = DEFAULT_SETTINGS.ui;

describe('showToast', () => {
  it('above a visible anchor: YouTube\'s tooltip with the shortcut', () => {
    showToast(player, '1.5×', ui, { anchor, shortcut: 'R' });
    const [t] = shown();
    expect(shown()).toHaveLength(1);
    expect(t!.classList.contains('ytp-tooltip')).toBe(true);
    expect(t!.querySelector('.ytp-tooltip-text')!.textContent).toBe('1.5×');
    expect(t!.querySelector('.ytp-tooltip-keyboard-shortcut')!.textContent).toBe('R');
  });

  it('by default centered near the top, looking like YouTube\'s own message (no shortcut)', () => {
    showToast(player, '60%', ui, { shortcut: 'R' });
    const [t] = shown();
    expect(shown()).toHaveLength(1);
    expect(t!.classList.contains('controlsplus-toast--center')).toBe(true);
    expect(t!.classList.contains('ytp-bezel-text-wrapper')).toBe(true);
    expect(t!.querySelector('.ytp-bezel-text')!.textContent).toBe('60%');
    expect(t!.textContent).not.toContain('R');
  });

  it('shows `anchorText` at the anchor and the short text centered', () => {
    showToast(player, '1.5×', ui, { anchor, anchorText: 'Speed: 1.5×' });
    expect(shown()[0]!.querySelector('.ytp-tooltip-text')!.textContent).toBe('Speed: 1.5×');
    showToast(player, '1.5×', ui, { anchorText: 'Speed: 1.5×' });
    expect(shown()[0]!.querySelector('.ytp-bezel-text')!.textContent).toBe('1.5×');
  });

  it('centered while the anchor is hidden with the controls', () => {
    player.classList.add('ytp-autohide');
    showToast(player, '1.5×', ui, { anchor });
    expect(shown()[0]!.classList.contains('controlsplus-toast--center')).toBe(true);
  });

  it('switching between the two shows only one', () => {
    showToast(player, '1.5×', ui, { anchor });
    showToast(player, '1.6×', ui);
    expect(shown().map((t) => t.textContent)).toEqual(['1.6×']);
    showToast(player, '1.7×', ui, { anchor });
    expect(shown().map((t) => t.textContent)).toEqual(['1.7×']);
    hideToast(player);
    expect(shown()).toEqual([]);
  });

  it('YouTube\'s own message (arrow keys) replaces the centered one', async () => {
    showToast(player, '60%', ui);
    native.textContent = '65%';
    await new Promise((r) => setTimeout(r, 0));
    expect(shown()).toEqual([]);
  });
});
