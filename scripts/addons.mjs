#!/usr/bin/env node
/*
 * Third-party add-ons for the test browsers:
 * - uBlock Origin (pnpm start, pnpm test:browser), so YouTube runs without ads. Skip it with NO_UBLOCK=1.
 * - I still don't care about cookies (pnpm start), so the fresh profile skips the cookie consent page.
 * - SponsorBlock (pnpm test:browser; pnpm start only with SPONSORBLOCK=1), for our compact SponsorBlock button.
 *
 * Downloads the current releases from addons.mozilla.org into .cache/addons/ (refreshed weekly),
 * unpacks uBlock Origin and SponsorBlock for the browser test and prepares a Firefox profile for `pnpm start`.
 *
 *   node scripts/addons.mjs      (run automatically by pnpm start / pnpm test:browser)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CACHE = path.join(ROOT, '.cache', 'addons');
/** Firefox profile for `pnpm start` with the add-ons sideloaded; web-ext uses a copy of it. */
export const DEV_PROFILE = path.join(ROOT, '.cache', 'dev-profile');
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const UBLOCK = { id: 'uBlock0@raymondhill.net', slug: 'ublock-origin', name: 'uBlock Origin' };
const SPONSORBLOCK = { id: 'sponsorBlocker@ajay.app', slug: 'sponsorblock', name: 'SponsorBlock' };
const COOKIES = { id: 'idcac-pub@guus.ninja', slug: 'istilldontcareaboutcookies', name: "I still don't care about cookies" };

export const ublockDisabled = () => process.env.NO_UBLOCK === '1';
/** SponsorBlock in the dev profile: it changes YouTube (skips segments, adds its own buttons), so only on request. */
const sponsorBlockInDevProfile = () => process.env.SPONSORBLOCK === '1';

/** Downloads an add-on's XPI unless a fresh copy is cached. Returns its path. */
async function ensureXpi({ slug, name }) {
  fs.mkdirSync(CACHE, { recursive: true });
  const xpi = path.join(CACHE, `${slug}.xpi`);
  const fresh = fs.existsSync(xpi) && Date.now() - fs.statSync(xpi).mtimeMs < MAX_AGE_MS;
  if (!fresh) {
    console.log(`Downloading ${name}…`);
    const res = await fetch(`https://addons.mozilla.org/firefox/downloads/latest/${slug}/latest.xpi`);
    if (!res.ok) throw new Error(`${name} download failed: ${res.status}`);
    fs.writeFileSync(xpi, Buffer.from(await res.arrayBuffer()));
    fs.rmSync(path.join(CACHE, slug), { recursive: true, force: true });
  }
  return xpi;
}

/** Makes sure an add-on is downloaded and unpacked. Returns the unpacked folder. */
async function ensureUnpacked(addon) {
  const xpi = await ensureXpi(addon);
  const unpacked = path.join(CACHE, addon.slug);
  if (!fs.existsSync(path.join(unpacked, 'manifest.json'))) {
    fs.mkdirSync(unpacked, { recursive: true });
    execFileSync('unzip', ['-q', '-o', xpi, '-d', unpacked]);
  }
  return unpacked;
}

/** uBlock Origin, unpacked. */
export const ensureUblock = () => ensureUnpacked(UBLOCK);
/** SponsorBlock, unpacked. */
export const ensureSponsorBlock = () => ensureUnpacked(SPONSORBLOCK);

/** Sideloads the add-ons into the dev profile (uBlock Origin only without NO_UBLOCK=1, SponsorBlock only with SPONSORBLOCK=1). */
export async function prepareDevProfile() {
  const profileExt = path.join(DEV_PROFILE, 'extensions');
  fs.mkdirSync(profileExt, { recursive: true });
  for (const addon of [UBLOCK, COOKIES, SPONSORBLOCK]) {
    const target = path.join(profileExt, `${addon.id}.xpi`);
    const skip = (addon === UBLOCK && ublockDisabled()) || (addon === SPONSORBLOCK && !sponsorBlockInDevProfile());
    if (skip) fs.rmSync(target, { force: true });
    else fs.copyFileSync(await ensureXpi(addon), target);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (ublockDisabled()) console.log('NO_UBLOCK=1: starting without uBlock Origin');
  if (sponsorBlockInDevProfile()) console.log('SPONSORBLOCK=1: starting with SponsorBlock');
  await prepareDevProfile();
  if (!ublockDisabled()) await ensureUblock();
  await ensureSponsorBlock();
}
