import { defineContentScript } from 'wxt/utils/define-content-script';
import { FEATURE_IMPLEMENTATIONS } from '@/features';
import type { FeatureContext } from '@/features/types';
import { activeBindings, blockedKeys } from '@/shared/hotkeys/bindings';
import { HotkeyDispatcher, pressForYouTube } from '@/shared/hotkeys/dispatcher';
import { YOUTUBE_SHORTCUTS } from '@/shared/hotkeys/youtube-shortcuts';
import { setLanguage } from '@/shared/i18n';
import { installContextMenuGuard, openMenuOnRelease } from '@/shared/input/context-menu';
import { OPEN_SETTINGS_ACTION, openSettings } from '@/shared/open-settings';
import { installControlsAutohide } from '@/shared/player/autohide';
import { setPlayerButtonPosition } from '@/shared/player/buttons';
import { getActivePlayer } from '@/shared/player/player';
import { installSettingsMenuItem } from '@/shared/player/settings-menu-item';
import { installQuickControls, notifyQuickChanged } from '@/shared/quick-controls';
import type { Settings } from '@/shared/settings/schema';
import { loadSettings, watchSettings } from '@/shared/settings/store';
import './style.css';

export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  runAt: 'document_end',

  async main(ctx) {
    let settings = await loadSettings();
    setLanguage(settings.ui.language);
    const root = new AbortController();
    ctx.onInvalidated(() => root.abort());

    const hotkeys = new HotkeyDispatcher(
      () => activeBindings(settings),
      () => getActivePlayer() !== null,
      () => blockedKeys(settings),
    );
    hotkeys.start(root.signal);
    hotkeys.register(OPEN_SETTINGS_ACTION, openSettings);
    // YouTube's shortcuts on another key: pass the press on with YouTube's own key.
    for (const shortcut of YOUTUBE_SHORTCUTS) {
      hotkeys.register(shortcut.id, () => {
        const player = getActivePlayer();
        if (player) pressForYouTube(player, shortcut.press);
      });
    }
    installContextMenuGuard(root.signal, () => openMenuOnRelease(settings));
    installControlsAutohide(root.signal, () => ({
      enabled: settings.player.customHideDelay,
      delay: settings.player.hideDelay,
    }));
    // After the context menu guard, so a held-back menu event only reaches it when replayed.
    installSettingsMenuItem(root.signal, () => settings.player.settingsInContextMenu);
    // The popup's controls for the video in this tab.
    installQuickControls(root.signal);

    const settingsListeners = new Set<(s: Settings) => void>();
    const running = new Map<string, AbortController>();

    const syncFeatures = () => {
      for (const feature of FEATURE_IMPLEMENTATIONS) {
        const enabled = feature.isEnabled(settings);
        const controller = running.get(feature.info.id);
        if (enabled && !controller) {
          const ac = new AbortController();
          root.signal.addEventListener('abort', () => ac.abort(), { signal: ac.signal });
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
    root.signal.addEventListener('abort', unwatch);
  },
});
