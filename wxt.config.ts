import fs from 'node:fs';
import { defineConfig } from 'wxt';

// Profile with uBlock Origin, prepared by scripts/ublock.mjs (skipped with NO_UBLOCK=1).
const devProfile = '.cache/dev-profile';
const useDevProfile = process.env.NO_UBLOCK !== '1' && fs.existsSync(devProfile);

export default defineConfig({
  srcDir: 'src',
  imports: false,
  vite: () => ({
    // Only scan our own pages; local folders like reference/ are not part of the build.
    optimizeDeps: { entries: ['src/**/*.html'] },
    server: { watch: { ignored: ['**/reference/**', '**/web-ext-artifacts/**', '**/.cache/**'] } },
  }),
  webExt: {
    startUrls: ['https://www.youtube.com/'],
    ...(useDevProfile && {
      firefoxProfile: devProfile,
      // Enable add-ons found in the profile (uBlock Origin) without asking.
      firefoxPref: { 'extensions.autoDisableScopes': 0, 'extensions.enabledScopes': 15 },
    }),
  },
  zip: {
    excludeSources: ['.cache/**', 'reference/**', 'PLAN.md', 'assets/icons-original/**', 'web-ext-artifacts/**', '.amo-upload-uuid'],
  },
  manifestVersion: 3,
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    icons: { 48: 'icon.svg', 96: 'icon.svg', 128: 'icon.svg' },
    action: { default_icon: 'icon.svg', default_title: '__MSG_extName__' },
    permissions: ['storage'],
    host_permissions: ['*://www.youtube.com/*', '*://m.youtube.com/*', '*://music.youtube.com/*'],
    browser_specific_settings: {
      gecko: {
        // Fixed once released: changing the ID or update_url breaks updates for installed copies.
        id: 'controls-plus@eppic.github.io',
        update_url: 'https://eppic.github.io/controls-plus/updates.json',
        strict_min_version: '128.0',
        data_collection_permissions: { required: ['none'] },
      },
    },
  },
});
