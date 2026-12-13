import { FEATURE_IMPLEMENTATIONS } from '@/features';
import { startFillTheater, startTuckMasthead } from '@/features/fill-theater';
import { startFullscreenScrollBlock } from '@/features/fullscreen-scroll';
import { startShorts } from '@/features/shorts';
import { startCompactSponsorBlock } from '@/features/sponsorblock';
import { startStableVolumeOff } from '@/features/stable-volume';
import type { FeatureContext } from '@/features/types';
import { activeBindings, blockedKeys } from '@/shared/hotkeys/bindings';
import { HotkeyDispatcher, pressForYouTube } from '@/shared/hotkeys/dispatcher';
import { YOUTUBE_SHORTCUTS } from '@/shared/hotkeys/youtube-shortcuts';
import { setLanguage } from '@/shared/i18n';
import { installContextMenuGuard, openMenuOnRelease } from '@/shared/input/context-menu';
import { OPEN_SETTINGS_ACTION, openSettings } from '@/shared/open-settings';
import { installControlsAutohide } from '@/shared/player/autohide';
import { setPlayerButtonPosition } from '@/shared/player/buttons';
import { getActivePlayer, isPlayerKeyPress } from '@/shared/player/player';
import { addMenuItem } from '@/shared/player/menu-items';
import { runWhile } from '@/shared/run-while';
import settingsLinkSvg from '@/shared/player/settings-link.svg?raw';
import { installQuickControls, notifyQuickChanged } from '@/shared/quick-controls';
import type { Settings } from '@/shared/settings/schema';
import { loadSettings, watchSettings } from '@/shared/settings/store';

/** "Controls Plus Settings" in the player's right-click menu. */
export const SETTINGS_MENU_ITEM = 'controlsplus-settings-menuitem';

/**
 * Everything the content script does, on YouTube itself and in embedded players (see
 * embed.content.ts), until `root` aborts.
 */
export async function startContentScript(root: AbortSignal): Promise<void> {
  let settings = await loadSettings();
  if (root.aborted) return;
  setLanguage(settings.ui.language);

  const hotkeys = new HotkeyDispatcher(
    () => activeBindings(settings),
    () => getActivePlayer() !== null,
    () => blockedKeys(settings),
    isPlayerKeyPress,
  );
  hotkeys.start(root);
  hotkeys.register(OPEN_SETTINGS_ACTION, openSettings);
  // YouTube's shortcuts on another key: pass the press on with YouTube's own key.
  for (const shortcut of YOUTUBE_SHORTCUTS) {
    hotkeys.register(shortcut.id, () => {
      const player = getActivePlayer();
      if (player) pressForYouTube(player, shortcut.press);
    });
  }
  installContextMenuGuard(root, () => openMenuOnRelease(settings));
  installControlsAutohide(root, () => ({
    enabled: settings.player.customHideDelay,
    delay: settings.player.hideDelay,
  }));
  // After the context menu guard, so a held-back menu event only reaches it when replayed.
  addMenuItem(
    {
      className: SETTINGS_MENU_ITEM,
      icon: settingsLinkSvg,
      labelKey: 'settingsMenuItem',
      // Below the features' entries.
      order: 100,
      shown: () => settings.player.settingsInContextMenu,
      activate: openSettings,
    },
    root,
  );
  // The popup's controls for the video in this tab.
  installQuickControls(root);
  // Not switched on and off as a whole: "Open as video" is always in the menu of Shorts.
  startShorts(root, () => settings);
  void runWhile((s) => s.input.blockFullscreenScroll, startFullscreenScrollBlock, root);
  void runWhile((s) => s.player.stableVolumeOff, startStableVolumeOff, root);
  void runWhile((s) => s.player.fillTheater, startFillTheater, root);
  void runWhile((s) => s.player.fillTheater && s.player.fillTheaterTuckMasthead, (signal) => startTuckMasthead(signal, settings), root);
  void runWhile((s) => s.sponsorBlock.compactButton, (signal) => startCompactSponsorBlock(signal, () => settings), root);

  const settingsListeners = new Set<(s: Settings) => void>();
  const running = new Map<string, AbortController>();

  const syncFeatures = () => {
    for (const feature of FEATURE_IMPLEMENTATIONS) {
      const enabled = feature.isEnabled(settings);
      const controller = running.get(feature.info.id);
      if (enabled && !controller) {
        const ac = new AbortController();
        root.addEventListener('abort', () => ac.abort(), { signal: ac.signal });
        running.set(feature.info.id, ac);
        const featureCtx: FeatureContext = {
          get settings() {
            return settings;
          },
          hotkeys,
          signal: ac.signal,
          onSettingsChange(listener) {
            settingsListeners.add(listener);
            ac.signal.addEventListener('abort', () => settingsListeners.delete(listener));
          },
        };
        feature.start(featureCtx);
      } else if (!enabled && controller) {
        controller.abort();
        running.delete(feature.info.id);
      }
    }
  };

  setPlayerButtonPosition(settings.player.buttonPosition);
  syncFeatures();
  const unwatch = watchSettings((s) => {
    settings = s;
    // Labels made from now on use it; those already in the player follow on their next update.
    setLanguage(s.ui.language);
    setPlayerButtonPosition(s.player.buttonPosition);
    syncFeatures();
    for (const listener of settingsListeners) listener(s);
    // After the features followed the settings (e.g. the booster's maximum), so an open popup sees their state.
    notifyQuickChanged();
  });
  root.addEventListener('abort', unwatch);
}
