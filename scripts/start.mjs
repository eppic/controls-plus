#!/usr/bin/env node
/*
 * Dev browser for any worktree of this repository, started from any of them:
 *
 *   pnpm start                 this folder
 *   pnpm start <worktree>      another worktree, by folder name or branch (e.g. pnpm start main)
 *   pnpm start --list          the names, for shell completion (scripts/start.fish)
 *
 * Further options go to wxt. Several run side by side (wxt takes another port when 3000 is in use);
 * in a worktree, its settings page has the worktree's name as its title (wxt.config.ts). Worktrees
 * share the main checkout's .cache (add-ons, dev profile).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.resolve(import.meta.dirname, '..');

/** The repository's worktrees, the main checkout first. */
const worktrees = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: HERE, encoding: 'utf8' })
  .split('\n\n')
  .filter(Boolean)
  .map((entry) => ({
    dir: /^worktree (.+)$/m.exec(entry)[1],
    branch: /^branch refs\/heads\/(.+)$/m.exec(entry)?.[1],
  }));
const main = worktrees[0];
/** The main checkout goes by its branch, the others by their folder name. */
const shortName = (w) => (w === main && w.branch) || path.basename(w.dir);

const run = (cmd, args, cwd) => {
  const { status } = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (status) process.exit(status);
};

const args = process.argv.slice(2);
if (args[0] === '--list') {
  console.log(worktrees.map(shortName).join('\n'));
  process.exit(0);
}
const name = args[0] && !args[0].startsWith('-') ? args.shift() : null;
const target = name ? worktrees.find((w) => name === shortName(w) || name === w.branch || name === path.basename(w.dir))?.dir : HERE;
if (!target) {
  console.error(`No worktree "${name}". There are: ${worktrees.map(shortName).join(', ')}`);
  process.exit(1);
}

// The main checkout's add-ons and dev profile, instead of downloading them for every worktree.
const cache = path.join(target, '.cache');
if (target !== main.dir && !fs.lstatSync(cache, { throwIfNoEntry: false })) {
  fs.mkdirSync(path.join(main.dir, '.cache'), { recursive: true });
  fs.symlinkSync(path.join(main.dir, '.cache'), cache);
}
if (!fs.existsSync(path.join(target, 'node_modules'))) run('pnpm', ['install'], target);

if (target === HERE) {
  run('node', ['scripts/addons.mjs'], HERE);
  run('pnpm', ['exec', 'wxt', '-b', 'firefox', ...args], HERE);
} else {
  // The worktree's own start script: it may be older than this one.
  run('pnpm', ['start', ...args], target);
}
