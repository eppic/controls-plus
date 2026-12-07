#!/usr/bin/env node
/*
 * uBlock Origin for the test browsers (pnpm start, pnpm test:browser), so YouTube runs without ads.
 *
 * Downloads the current release from addons.mozilla.org into .cache/ublock/ (refreshed weekly),
 * unpacks it for the browser test and prepares a Firefox profile for `pnpm start`.
 * Skip it with NO_UBLOCK=1.
 *
 *   node scripts/ublock.mjs      (run automatically by pnpm start / pnpm test:browser)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const UBLOCK_ID = 'uBlock0@raymondhill.net';
const ROOT = path.resolve(import.meta.dirname, '..');
const CACHE = path.join(ROOT, '.cache', 'ublock');
const XPI = path.join(CACHE, 'ublock-origin.xpi');
const UNPACKED = path.join(CACHE, 'unpacked');
/** Firefox profile for `pnpm start` with uBlock Origin sideloaded; web-ext uses a copy of it. */
export const DEV_PROFILE = path.join(ROOT, '.cache', 'dev-profile');
const DOWNLOAD_URL = 'https://addons.mozilla.org/firefox/downloads/latest/ublock-origin/latest.xpi';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const ublockDisabled = () => process.env.NO_UBLOCK === '1';

/** Makes sure the XPI, the unpacked copy and the dev profile exist. Returns the unpacked folder. */
export async function ensureUblock() {
  fs.mkdirSync(CACHE, { recursive: true });
  const fresh = fs.existsSync(XPI) && Date.now() - fs.statSync(XPI).mtimeMs < MAX_AGE_MS;
  if (!fresh) {
    console.log('Downloading uBlock Origin…');
    const res = await fetch(DOWNLOAD_URL);
    if (!res.ok) throw new Error(`uBlock Origin download failed: ${res.status}`);
    fs.writeFileSync(XPI, Buffer.from(await res.arrayBuffer()));
    fs.rmSync(UNPACKED, { recursive: true, force: true });
  }
  if (!fs.existsSync(path.join(UNPACKED, 'manifest.json'))) {
    fs.mkdirSync(UNPACKED, { recursive: true });
    execFileSync('unzip', ['-q', '-o', XPI, '-d', UNPACKED]);
  }
  const profileExt = path.join(DEV_PROFILE, 'extensions');
  fs.mkdirSync(profileExt, { recursive: true });
  fs.copyFileSync(XPI, path.join(profileExt, `${UBLOCK_ID}.xpi`));
  return UNPACKED;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (ublockDisabled()) console.log('NO_UBLOCK=1: starting without uBlock Origin');
  else await ensureUblock();
}
