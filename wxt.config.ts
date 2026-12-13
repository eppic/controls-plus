import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'wxt';

// Profile with uBlock Origin (skipped with NO_UBLOCK=1), I still don't care about cookies and, with SPONSORBLOCK=1,
// SponsorBlock, prepared by scripts/addons.mjs.
const devProfile = '.cache/dev-profile';
const useDevProfile = fs.existsSync(devProfile);
/**
 * Worktrees live in .claude/worktrees/ inside the main checkout. Their files must not reach this dev server: WXT matches
 * changed HTML and CSS by file name, so another worktree's options.html would reload this extension. By absolute path,
 * so a dev server running inside a worktree still sees its own files.
 */
const claudeDir = path.resolve('.claude');
const inClaudeDir = (file: string) => file === claudeDir || file.startsWith(`${claudeDir}${path.sep}`);
/** Name of this worktree (a worktree's .git is a file), shown as the settings page's title while developing. */
const worktree = fs.statSync('.git', { throwIfNoEntry: false })?.isFile() ? path.basename(process.cwd()) : '';

export default defineConfig({
  srcDir: 'src',
  imports: false,
  vite: (env) => ({
    define: { 'import.meta.env.WXT_WORKTREE': JSON.stringify(env.command === 'serve' ? worktree : '') },
    // Only scan our own pages; local folders are not part of the build.
    optimizeDeps: { entries: ['src/**/*.html'] },
  }),
  // Here, not in vite.server.watch: WXT replaces that with these options.
  watchOptions: { ignored: ['**/web-ext-artifacts/**', '**/.cache/**', inClaudeDir] },
  webExt: {
    startUrls: ['https://www.youtube.com/watch?v=FZrLLqBEsoM'],
    ...(useDevProfile && {
      firefoxProfile: devProfile,
      // Enable add-ons found in the profile without asking.
      firefoxPref: { 'extensions.autoDisableScopes': 0, 'extensions.enabledScopes': 15 },
    }),
  },
  hooks: {
    // Dev browser only: pin the toolbar button instead of hiding it in the extensions menu.
    'build:manifestGenerated': (wxt, manifest) => {
      if (wxt.config.command === 'serve' && manifest.action) Object.assign(manifest.action, { default_area: 'navbar' });
    },
  },
  zip: {
    excludeSources: ['.cache/**', 'PLAN.md', 'TESTEN.md', 'assets/icons-original/**', 'web-ext-artifacts/**', '.amo-upload-uuid'],
  },
  manifestVersion: 3,
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    icons: { 48: 'icon.svg', 96: 'icon.svg', 128: 'icon.svg' },
    action: { default_icon: 'icon.svg', default_title: '__MSG_extName__' },
    permissions: ['storage', 'scripting'],
    host_permissions: ['*://www.youtube.com/*'],
    // Players embedded from youtube-nocookie.com: asked for when embeds are switched on (options/embeds.ts).
    optional_host_permissions: ['*://www.youtube-nocookie.com/*'],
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
