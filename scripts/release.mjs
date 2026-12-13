#!/usr/bin/env node
/*
 * Has Mozilla sign the extension (channel "unlisted" = not listed in the store)
 * and puts everything for the GitHub Pages site in place:
 *
 *   <eppic.github.io>/public/controls-plus/
 *     controls-plus-<version>.xpi   signed version (kept, for updates)
 *     controls-plus.xpi             always the newest – the install button points here
 *     updates.json                  update manifest (gecko.update_url in wxt.config.ts)
 *     index.html, icon.svg,         install page (template: site/index.html; the other files in site/,
 *     control-guy.svg, avatar.jpg   e.g. og-image.png, are copied as they are)
 *
 * and tags the released commit as v<version>. The tag is pushed to origin if git gets there without
 * asking for credentials (SSH agent, credential helper); otherwise it stays local with a hint.
 * Releases need a clean working tree, so the tag matches the code that gets signed.
 *
 * Usage:       pnpm release [path/to/eppic.github.io]       (default: ../eppic.github.io)
 * Page only:   pnpm release --page-only                       (no signing, for previewing)
 * Already signed (e.g. mailed by AMO): pnpm release --xpi path/to/file.xpi
 *
 * AMO API keys: WEB_EXT_API_KEY and WEB_EXT_API_SECRET as environment variables
 * or as KEY=VALUE lines in ~/.config/web-ext/amo.env
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const BUILD_DIR = path.join(ROOT, '.output', 'firefox-mv3');
const ARTIFACTS_DIR = path.join(ROOT, 'web-ext-artifacts');
const KEY_FILE = path.join(os.homedir(), '.config', 'web-ext', 'amo.env');
const SLUG = 'controls-plus';
const RELEASE_FILE = new RegExp(`^${SLUG}-(\\d+(?:\\.\\d+)*)\\.xpi$`);

const args = process.argv.slice(2);
const pageOnly = args.includes('--page-only');
const xpiIndex = args.indexOf('--xpi');
const givenXpi = xpiIndex >= 0 ? path.resolve(args.splice(xpiIndex, 2)[1] || '') : null;
const pagesRepo = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, '..', 'eppic.github.io'));

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

function step(message) {
  console.log(`\n▸ ${message}`);
}

function run(cmd, cmdArgs) {
  try {
    execFileSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit' });
  } catch {
    fail(`Failed: ${cmd} ${cmdArgs.join(' ')}`);
  }
}

function loadKeys() {
  if (fs.existsSync(KEY_FILE)) {
    for (const line of fs.readFileSync(KEY_FILE, 'utf8').split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?(WEB_EXT_API_KEY|WEB_EXT_API_SECRET)\s*=\s*["']?([^"'\s]+)["']?\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
  if (!process.env.WEB_EXT_API_KEY || !process.env.WEB_EXT_API_SECRET) {
    fail(
      'AMO API keys are missing.\n' +
        '  1. Open https://addons.mozilla.org/developers/addon/api/key/ (log in, accept the developer agreement)\n' +
        '  2. Generate keys and store them like this:\n' +
        `       mkdir -p ${path.dirname(KEY_FILE)}\n` +
        `       printf 'WEB_EXT_API_KEY=user:…\\nWEB_EXT_API_SECRET=…\\n' > ${KEY_FILE}\n` +
        `       chmod 600 ${KEY_FILE}`,
    );
  }
}

function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function git(gitArgs) {
  return execFileSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** Pushes the tag if git reaches origin without prompting; never asks for credentials. */
function pushTag(tag) {
  try {
    execFileSync('git', ['push', 'origin', tag], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes' },
    });
    return true;
  } catch {
    return false;
  }
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/* ---------- Build output ---------- */

step('Build');
run('pnpm', ['build']);

const manifest = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'manifest.json'), 'utf8'));
const { version } = manifest;
const messages = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, '_locales', 'en', 'messages.json'), 'utf8'));
const name = messages.extName.message;
const gecko = manifest.browser_specific_settings.gecko;
if (!gecko.update_url) fail('gecko.update_url is missing in wxt.config.ts.');
const publicUrl = new URL('.', gecko.update_url); // https://eppic.github.io/controls-plus/
const outDir = path.join(pagesRepo, 'public', decodeURIComponent(publicUrl.pathname));

/** Builds updates.json from all published versions in the folder. */
function writeUpdatesJson() {
  const releases = fs
    .readdirSync(outDir)
    .map((file) => file.match(RELEASE_FILE))
    .filter(Boolean)
    .map(([file, v]) => ({ file, version: v }))
    .sort((a, b) => compareVersions(a.version, b.version));
  const updates = releases.map((r) => ({
    version: r.version,
    update_link: new URL(r.file, publicUrl).href,
    update_hash: `sha256:${sha256(path.join(outDir, r.file))}`,
  }));
  const json = { addons: { [gecko.id]: { updates } } };
  fs.writeFileSync(path.join(outDir, 'updates.json'), `${JSON.stringify(json, null, 2)}\n`);
  return releases;
}

function writePage() {
  const template = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
  const html = template
    .replaceAll('{{NAME}}', name)
    .replaceAll('{{NAME_MAIN}}', messages.extNameMain.message)
    .replaceAll('{{NAME_PLUS}}', messages.extNamePlus.message)
    .replaceAll('{{NAME_SUFFIX}}', messages.extNameSuffix.message)
    .replaceAll('{{URL}}', publicUrl.href)
    .replaceAll('{{VERSION}}', version)
    .replaceAll('{{MIN_FIREFOX}}', gecko.strict_min_version.replace(/\.0$/, ''))
    .replaceAll('{{XPI}}', `${SLUG}.xpi`);
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  fs.copyFileSync(path.join(ROOT, 'public', 'icon.svg'), path.join(outDir, 'icon.svg'));
  for (const file of ['control-guy.svg', 'avatar.jpg']) fs.copyFileSync(path.join(ROOT, 'assets', file), path.join(outDir, file));
  for (const file of fs.readdirSync(path.join(ROOT, 'site'))) {
    if (file !== 'index.html') fs.copyFileSync(path.join(ROOT, 'site', file), path.join(outDir, file));
  }
}

/* ---------- Flow ---------- */

if (!fs.existsSync(path.join(pagesRepo, 'public'))) fail(`GitHub Pages repo not found (no public/): ${pagesRepo}`);
fs.mkdirSync(outDir, { recursive: true });

if (pageOnly) {
  writePage();
  console.log(`\nInstall page written: ${path.join(outDir, 'index.html')}`);
  process.exit(0);
}

const versionFile = path.join(outDir, `${SLUG}-${version}.xpi`);
if (fs.existsSync(versionFile)) {
  fail(`Version ${version} is already published. Bump "version" in package.json first.`);
}
const tag = `v${version}`;
if (git(['tag', '--list', tag])) fail(`Tag ${tag} already exists. Bump "version" in package.json first.`);
if (git(['status', '--porcelain'])) {
  fail('The working tree has uncommitted changes. Commit them first, so the release tag matches the signed code.');
}

function sign() {
  loadKeys();

  step('Tests and type check');
  run('pnpm', ['test']);
  run('pnpm', ['check']);

  step('web-ext lint');
  run('pnpm', ['dlx', 'web-ext', 'lint', '--self-hosted', '--source-dir', BUILD_DIR]);

  step(`Having Mozilla sign version ${version} (unlisted) – this usually takes a few minutes`);
  const started = Date.now();
  try {
    execFileSync(
      'pnpm',
      ['dlx', 'web-ext', 'sign', '--channel=unlisted', '--source-dir', BUILD_DIR, '--artifacts-dir', ARTIFACTS_DIR],
      { cwd: ROOT, stdio: 'inherit' },
    );
  } catch {
    fail(
      'Signing did not finish (see above). If AMO only timed out, the upload stays there and gets signed later –\n' +
        '  do not upload again. Download the signed .xpi from the AMO developer hub (link above), then run:\n' +
        '    pnpm release --xpi path/to/signed.xpi',
    );
  }

  const newest = fs
    .readdirSync(ARTIFACTS_DIR)
    .filter((f) => f.endsWith('.xpi'))
    .map((f) => path.join(ARTIFACTS_DIR, f))
    .filter((f) => fs.statSync(f).mtimeMs >= started - 1000)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!newest) fail(`No new signed .xpi found in ${ARTIFACTS_DIR}.`);
  return newest;
}

if (givenXpi && !fs.existsSync(givenXpi)) fail(`File not found: ${givenXpi}`);
const signed = givenXpi || sign();

step('Copying into the site');
fs.copyFileSync(signed, versionFile);
fs.copyFileSync(signed, path.join(outDir, `${SLUG}.xpi`));
const releases = writeUpdatesJson();
writePage();

step(`Tagging ${tag}`);
git(['tag', '-a', tag, '-m', `${name} ${version}`]);
const tagNote = pushTag(tag)
  ? `Tag ${tag} pushed to origin.`
  : `Tag ${tag} created locally (could not push without credentials). Push it later: git push origin ${tag}`;

const rel = path.relative(pagesRepo, outDir);
console.log(`
✓ Done: ${rel}/ (${releases.map((r) => r.version).join(', ')})
${tagNote}

Now publish:
  cd ${pagesRepo}
  git add ${rel}
  git commit -m "${name} ${version}"
  git push

Then installable at ${publicUrl.href}
Installed copies fetch new versions automatically via ${gecko.update_url}
`);
