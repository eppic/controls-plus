/*
 * End-to-end test in a real (headless) Firefox with the built extension as a temporary add-on.
 * Uses the real youtube.com, so it needs internet access.
 *
 *   pnpm install && pnpm test:browser            (builds first, takes about a minute)
 *   FIREFOX=/path/to/firefox pnpm test:browser   (different Firefox)
 *   VIDEO=<id> pnpm test:browser                 (different video)
 *   HEADLESS=0 pnpm test:browser                 (show the browser window, with sound)
 *   NO_UBLOCK=1 pnpm test:browser                (without uBlock Origin, i.e. with ads)
 *   ONLY='hotkey|toast' pnpm test:browser        (only steps whose name matches)
 *
 * Screenshots of the main steps end up in web-ext-artifacts/browser-test/.
 * Starts with a fresh profile; none of this touches your normal Firefox.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { ensureSponsorBlock, ensureUblock, ublockDisabled } from '../scripts/addons.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT = path.join(ROOT, '.output', 'firefox-mv3');
const SHOTS = path.join(ROOT, 'web-ext-artifacts', 'browser-test');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const ID = MANIFEST.browser_specific_settings.gecko.id;
const UUID = 'e2e00000-0000-4000-8000-000000000002';
const BASE = `moz-extension://${UUID}/`;
const VIDEO_ID = process.env.VIDEO || 'jNQXAC9IVRw';
const VIDEO = `https://www.youtube.com/watch?v=${VIDEO_ID}`;

/** Another website with embedded players, served locally (YouTube's embeds need a referrer). */
const embed = (host, query = '') =>
  `<iframe width="640" height="360" src="https://${host}/embed/${VIDEO_ID}${query}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
const SITE_PAGES = {
  '/one.html': embed('www.youtube.com'),
  '/nocookie.html': embed('www.youtube-nocookie.com'),
  // Two different players (the popup counts players by their address).
  '/two.html': embed('www.youtube.com') + embed('www.youtube.com', '?start=1'),
};
const site = http.createServer((req, res) => {
  const body = SITE_PAGES[req.url];
  res.writeHead(body ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body ? `<!doctype html><title>Embed test</title><h1>Another website</h1>${body}` : 'not found');
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
const SITE = `http://127.0.0.1:${site.address().port}`;
const HEADLESS = process.env.HEADLESS !== '0';
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, 'i') : null;
const DOWNLOADS = path.join(SHOTS, 'downloads');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(DOWNLOADS, { recursive: true, force: true });
fs.mkdirSync(DOWNLOADS, { recursive: true });

const launch = (prefs = {}) =>
  puppeteer.launch({
    browser: 'firefox',
    executablePath: process.env.FIREFOX || '/usr/bin/firefox',
    headless: HEADLESS,
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
    defaultViewport: { width: 1400, height: 900 },
    // Fail a stuck step quickly instead of waiting the default 3 minutes per call.
    protocolTimeout: 30000,
    extraPrefsFirefox: {
      'extensions.webextensions.uuids': JSON.stringify({ [ID]: UUID }),
      'media.autoplay.default': 0,
      // Silent while running in the background.
      ...(HEADLESS && { 'media.volume_scale': '0.0' }),
      // Not an OS media player: no media keys, no entry in the system's media controls (MPRIS).
      'media.hardwaremediakeys.enabled': false,
      'intl.regional_prefs.use_os_locales': false,
      'intl.locale.requested': 'en-US',
      // Downloads (settings export) go straight into DOWNLOADS.
      'browser.download.dir': DOWNLOADS,
      'browser.download.folderList': 2,
      'browser.download.useDownloadDir': true,
      'browser.download.always_ask_before_handling_new_types': false,
      'browser.download.start_downloads_in_tmp_dir': false,
      // A "Leave page?" prompt would block the whole headless browser.
      'dom.disable_beforeunload': true,
      // Permission requests (embedded players' switch) are granted without the prompt.
      'extensions.webextOptionalPermissionPrompts': false,
      ...prefs,
    },
  });
/*
 * The steps run in blocks, each in a fresh browser with YouTube open: long sessions on YouTube
 * sometimes freeze headless Firefox. A block's browser starts right before its first step that runs.
 */
let browser, page, settingsTab;
let startBrowser;
let pendingBlock = null;
/** Options of the next block's browser, e.g. `{ sponsorBlock: true }` to install SponsorBlock too. */
let pendingOptions = {};
let blockOptions = {};
const block = (name, options = {}) => {
  pendingBlock = name;
  pendingOptions = options;
};

let failures = 0;
async function step(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  const start = Date.now();
  const took = () => `(${((Date.now() - start) / 1000).toFixed(1)} s)`;
  try {
    if (pendingBlock) {
      console.log(`---- ${pendingBlock}`);
      pendingBlock = null;
      blockOptions = pendingOptions;
      await startBrowser();
    }
    await fn();
    console.log(`ok   ${name} ${took()}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name} ${took()}\n     ${err.stack.split('\n').slice(0, 3).join('\n     ')}`);
  }
}

try {
  const shot = (name, opts = {}) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...opts });
  const rate = () => page.evaluate(() => document.querySelector('#movie_player video').playbackRate);
  const wheelOn = (sel, deltaY, mods = {}) =>
    page.evaluate(
      (s, d, m) =>
        document.querySelector(s).dispatchEvent(
          // deltaMode 1 = lines, like a classic mouse wheel
          new WheelEvent('wheel', { deltaY: d, deltaMode: 1, bubbles: true, cancelable: true, ...m }),
        ),
      sel,
      deltaY,
      mods,
    );
  const wheelSteps = async (sel, n, mods) => {
    for (let i = 0; i < Math.abs(n); i++) await wheelOn(sel, n > 0 ? -3 : 3, mods);
    await sleep(200);
  };
  const press = async (key) => {
    await page.keyboard.press(key);
    await sleep(200);
  };
  /** The keydown of a letter key: its first one, or (`repeat`) one sent while the key is held. */
  const keydown = (key, repeat) =>
    page.evaluate(
      (k, r) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: `Key${k.toUpperCase()}`, repeat: r, bubbles: true, cancelable: true })),
      key,
      repeat,
    );
  const hoverButton = async () => {
    const buttonCenter = () =>
      page.evaluate(() => {
        const r = document.querySelector('.controlsplus-speed-button').getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
    // Right after loading, YouTube still adds controls and the button moves: retry until the mouse is on it.
    for (let attempt = 0; attempt < 3; attempt++) {
      // Leave the button first, so a new hover starts.
      await page.mouse.move(5, 300);
      await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
      let box = await buttonCenter();
      for (let i = 0; i < 10; i++) {
        await sleep(150);
        const now = await buttonCenter();
        if (now.x === box.x && now.y === box.y) break;
        box = now;
      }
      await page.mouse.move(box.x, box.y);
      await sleep(300);
      if (await page.evaluate(() => document.querySelector('.controlsplus-speed-button').matches(':hover'))) return;
    }
  };
  const clickButton = async () => {
    await page.evaluate(() => document.querySelector('.controlsplus-speed-button').click());
    await sleep(200);
  };
  // Extension pages: navigation never reports "load" over WebDriver BiDi, so don't wait for it.
  // Set the viewport before navigating; it can't be changed on privileged pages.
  const extPage = async (file, viewport) => {
    const p = await browser.newPage();
    if (viewport) await p.setViewport(viewport);
    await p.goto(BASE + file, { timeout: 3000 }).catch(() => {});
    return p;
  };
  /**
   * Changes stored settings from the extension's own page, like the settings UI does.
   * `mutate` runs in that page: it gets the stored settings and `arg` (JSON), no outer variables.
   */
  const setSettings = (mutate, arg = null) =>
    settingsTab.evaluate(`(async () => {
      const key = 'controlsplus.settings';
      const data = (await browser.storage.sync.get(key))[key] ?? {};
      (${mutate})(data, ${JSON.stringify(arg)});
      await browser.storage.sync.set({ [key]: data });
    })()`);
  const openYouTube = async () => {
    await page.goto(VIDEO, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.controlsplus-speed-button', { timeout: 30000 }).catch(async (err) => {
      await shot('open-failed').catch(() => {});
      console.log('     DEBUG', await page.evaluate(() => JSON.stringify({ url: location.href, ad: document.querySelector('#movie_player')?.classList.contains('ad-showing'), player: !!document.querySelector('#movie_player'), controls: !!document.querySelector('.ytp-right-controls') })).catch((e) => e.message));
      throw err;
    });
    await page
      .waitForFunction(() => document.querySelector('#movie_player video')?.readyState >= 1, { timeout: 30000 })
      .catch(async (err) => {
        console.log('     DEBUG', await page.evaluate(() => {
          const v = document.querySelector('#movie_player video');
          return JSON.stringify({ url: location.href, vis: document.visibilityState, rs: v?.readyState, src: v?.src, paused: v?.paused, cls: document.querySelector('#movie_player')?.className.slice(0, 300) });
        }), (await browser.pages()).map((x) => x.url()));
        throw err;
      });
    // The test video is short: loop it, so it neither ends nor autoplays the next one.
    await page.evaluate(() => {
      const v = document.querySelector('#movie_player video');
      v.loop = true;
      v.play().catch(() => {});
    });
    await sleep(1000);
  };

  startBrowser = async () => {
    await browser?.close().catch(() => {});
    browser = await launch();
    if (!ublockDisabled()) await browser.installExtension(await ensureUblock());
    if (blockOptions.sponsorBlock) await browser.installExtension(await ensureSponsorBlock());
    await browser.installExtension(EXT);
    page = await browser.newPage();
    settingsTab = await extPage('options.html');
    await page.bringToFront();
    // Skip the cookie consent page.
    await page.goto('https://www.youtube.com/robots.txt');
    // uBlock Origin holds back requests until its filter lists are loaded on a fresh profile.
    if (!ublockDisabled()) await sleep(5000);
    await page.setCookie({ name: 'SOCS', value: 'CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg', domain: '.youtube.com' });
    await openYouTube();
  };

  block('player: button, wheel, clicks, menus');
  await step('speed button appears in the player controls', async () => {
    const inControls = await page.evaluate(() => !!document.querySelector('.ytp-right-controls .controlsplus-speed-button'));
    assert.ok(inControls);
    assert.equal(await rate(), 1);
  });

  await step('hover shows a native-style tooltip "Speed: 1×" with the shortcut', async () => {
    await hoverButton();
    const tip = await page.evaluate(() => {
      const t = document.querySelector('.controlsplus-toast--tooltip');
      const bottom = t.querySelector('.ytp-tooltip-bottom-text');
      return {
        hidden: t.hidden,
        text: t.querySelector('.ytp-tooltip-text').textContent,
        shortcut: t.querySelector('.ytp-tooltip-keyboard-shortcut').textContent,
        background: getComputedStyle(bottom).backgroundColor,
      };
    });
    assert.equal(tip.hidden, false);
    assert.equal(tip.text, 'Speed: 1×');
    assert.equal(tip.shortcut, 'R');
    assert.notEqual(tip.background, 'rgba(0, 0, 0, 0)', 'YouTube styles the tooltip');
    await shot('tooltip', { clip: { x: 600, y: 600, width: 450, height: 180 } });
  });

  await step('wheel over the button changes speed by 0.1 per notch', async () => {
    await wheelSteps('.controlsplus-speed-button', 5);
    assert.equal(await rate(), 1.5);
    await wheelSteps('.controlsplus-speed-button', -2);
    assert.equal(await rate(), 1.3);
  });

  await step('click toggles 1× and the last speed', async () => {
    await clickButton();
    assert.equal(await rate(), 1);
    await clickButton();
    assert.equal(await rate(), 1.3);
  });

  await step('pause and play keep the speed', async () => {
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => document.querySelector('.ytp-play-button').click());
      await sleep(400);
    }
    assert.equal(await rate(), 1.3);
  });

  await step('wheel on the player needs Ctrl', async () => {
    await wheelSteps('#movie_player video', 3);
    assert.equal(await rate(), 1.3, 'no modifier: unchanged');
    await wheelSteps('#movie_player video', 30, { ctrlKey: true });
    assert.equal(await rate(), 4.3);
  });

  await step('icon shakes at 4× and above', async () => {
    assert.ok(await page.evaluate(() => document.querySelector('.controlsplus-speed-button').classList.contains('controlsplus-shake')));
    await hoverButton();
    await shot('fast', { clip: { x: 600, y: 600, width: 450, height: 180 } });
  });

  await step('hotkeys R, D, S', async () => {
    await page.evaluate(() => document.activeElement?.blur());
    await press('r');
    assert.equal(await rate(), 1);
    await press('d');
    assert.equal(await rate(), 1.1);
    await press('s');
    await press('s');
    assert.equal(await rate(), 0.9);
  });

  await step('hotkeys are ignored while typing', async () => {
    await page.click('input[name="search_query"]').catch(() => page.focus('input'));
    await press('d');
    assert.equal(await rate(), 0.9);
    await page.evaluate(() => document.activeElement?.blur());
  });

  await step('Ctrl + click on the video toggles like the button, without pausing', async () => {
    const before = await rate();
    const paused = await page.evaluate(() => document.querySelector('#movie_player video').paused);
    const c = await page.evaluate(() => {
      const r = document.querySelector('#movie_player video').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 3 };
    });
    await page.keyboard.down('Control');
    await page.mouse.click(c.x, c.y);
    await sleep(300);
    assert.equal(await rate(), 1);
    await page.mouse.click(c.x, c.y);
    await sleep(300);
    await page.keyboard.up('Control');
    assert.equal(await rate(), before);
    assert.equal(await page.evaluate(() => document.querySelector('#movie_player video').paused), paused, 'play state unchanged');
  });

  const controlsHidden = () => page.evaluate(() => document.querySelector('#movie_player').classList.contains('ytp-autohide'));
  /** Moves the real mouse over the video (playing) and returns when the movement ended. */
  const restMouseOnVideo = async () => {
    await page.evaluate(() => document.querySelector('#movie_player video').play().catch(() => {}));
    const r = await page.evaluate(() => {
      const b = document.querySelector('#movie_player video').getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 3 };
    });
    await page.mouse.move(r.x, r.y);
    await page.mouse.move(r.x + 7, r.y + 3);
  };

  await step('custom delay hides the player controls sooner', async () => {
    await setSettings((s) => {
      s.player = { customHideDelay: true, hideDelay: 800 };
    });
    await sleep(500);
    await restMouseOnVideo();
    await sleep(300);
    assert.equal(await controlsHidden(), false, 'visible right after moving');
    await sleep(1000);
    assert.equal(await controlsHidden(), true, 'hidden after 800 ms');
    await restMouseOnVideo();
    await sleep(100);
    assert.equal(await controlsHidden(), false, 'a real movement shows them again');
  });

  await step('custom delay keeps the player controls longer', async () => {
    await setSettings((s) => {
      s.player = { customHideDelay: true, hideDelay: 5000 };
    });
    await sleep(500);
    await restMouseOnVideo();
    await sleep(4200);
    assert.equal(await controlsHidden(), false, 'still visible after YouTube\'s own ~3 s');
    await sleep(1500);
    assert.equal(await controlsHidden(), true, 'hidden after 5 s');
    await setSettings((s) => {
      s.player = { customHideDelay: false, hideDelay: 1000 };
    });
    await sleep(500);
  });

  await step('settings changes apply live (step size, click to the default speed, also to stay there)', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, step: 0.25, clickMode: 'fixed', customDefault: true, defaultSpeed: 2 };
    });
    await sleep(500);
    await wheelSteps('.controlsplus-speed-button', 1);
    assert.equal(await rate(), 1, 'from 0.9×, crossing 1× stops there first');
    await sleep(500); // the wait at 1×
    await wheelSteps('.controlsplus-speed-button', 1);
    assert.equal(await rate(), 1.25);
    await clickButton();
    assert.equal(await rate(), 2);
    await clickButton();
    assert.equal(await rate(), 1);
    await setSettings((s) => {
      s.speed = { ...s.speed, clickMode: 'fixedStay' };
    });
    await sleep(500);
    await clickButton();
    assert.equal(await rate(), 2);
    await clickButton();
    assert.equal(await rate(), 2, 'second click stays at the default speed');
    await setSettings((s) => {
      s.speed = { ...s.speed, clickMode: 'fixed' };
    });
    await sleep(500);
    await clickButton();
    assert.equal(await rate(), 1);
    await setSettings((s) => {
      s.speed = { ...s.speed, customDefault: false };
    });
    await sleep(500);
  });

  const ytMenuOpen = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.ytp-contextmenu')].some((m) => m.style.display !== 'none' && m.getClientRects().length > 0),
    );
  const videoCenter = () =>
    page.evaluate(() => {
      const r = document.querySelector('#movie_player video').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
  const closeMenu = async () => {
    await page.keyboard.press('Escape');
    await sleep(200);
  };
  const waitFor = async (fn, what, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await fn()) return;
      await sleep(200);
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  // Firefox opens a new tab or switches to an open settings tab. (Extension tabs report
  // about:blank as their URL over WebDriver BiDi, so ask the page itself.)
  const visibleOptions = async () => {
    for (const x of await browser.pages()) {
      const state = await x.evaluate(() => [location.pathname, document.visibilityState]).catch(() => []);
      if (state[0] === '/options.html' && state[1] === 'visible') return true;
    }
    return false;
  };
  /** Entries of the open YouTube player menu; `fits`: the last one is inside the menu's box. */
  const playerMenu = () =>
    page.evaluate(() => {
      const m = [...document.querySelectorAll('.ytp-contextmenu')].find((x) => x.style.display !== 'none' && x.getClientRects().length > 0);
      const items = m ? [...m.querySelectorAll('.ytp-panel-menu > .ytp-menuitem')] : [];
      const last = items.at(-1);
      const r = last?.getBoundingClientRect();
      return {
        labels: items.map((i) => i.querySelector('.ytp-menuitem-label')?.textContent),
        lastIsOurs: !!last?.classList.contains('controlsplus-settings-menuitem'),
        icon: !!last?.querySelector('.ytp-menuitem-icon svg'),
        fits: !!r && r.height > 0 && r.bottom <= m.querySelector('.ytp-panel-menu').getBoundingClientRect().bottom + 1,
      };
    });

  await step('right button + wheel changes speed and opens no menu', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, wheelModifiers: ['rightButton'] };
    });
    await sleep(500);
    const before = await rate();
    const c = await videoCenter();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down({ button: 'right' });
    await sleep(200);
    assert.equal(await ytMenuOpen(), false, 'no menu on press');
    await wheelSteps('#movie_player video', 2, { buttons: 2 });
    await page.mouse.up({ button: 'right' });
    await sleep(300);
    assert.equal(await ytMenuOpen(), false, 'no menu after wheel');
    assert.equal(await rate(), before + 0.5);
  });

  await step('plain right click opens the menu on release', async () => {
    const c = await videoCenter();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down({ button: 'right' });
    await sleep(200);
    assert.equal(await ytMenuOpen(), false, 'not yet on press');
    await page.mouse.up({ button: 'right' });
    await sleep(300);
    assert.equal(await ytMenuOpen(), true, 'open after release');
    await shot('context-menu');
    await closeMenu();
  });

  await step('keep speed per tab survives a reload', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, onNewVideo: 'tab', clickMode: 'toggle', step: 0.1 };
    });
    await sleep(500);
    await wheelSteps('.controlsplus-speed-button', 1);
    const speed = await rate();
    await openYouTube();
    assert.equal(await rate(), speed);
  });

  await step('keep speed globally carries over to a new tab', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, onNewVideo: 'global' };
    });
    await sleep(500);
    await wheelSteps('.controlsplus-speed-button', 2);
    const speed = await rate();
    await sleep(800); // global speed is saved debounced
    const other = await browser.newPage();
    await other.goto(VIDEO, { waitUntil: 'domcontentloaded' });
    await other.waitForFunction(() => document.querySelector('#movie_player video')?.readyState >= 1, { timeout: 30000 });
    await sleep(1000);
    assert.equal(await other.evaluate(() => document.querySelector('#movie_player video').playbackRate), speed);
    await other.close();
    await page.bringToFront();
  });

  await step('hiding the button keeps wheel control', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, showButton: false, wheelModifiers: ['ctrl'], step: 0.1 };
    });
    await sleep(500);
    assert.equal(await page.evaluate(() => document.querySelector('.controlsplus-speed-button')), null);
    const before = await rate();
    await wheelSteps('#movie_player video', 2, { ctrlKey: true });
    assert.equal(await rate(), Math.round((before + 0.2) * 100) / 100);
  });

  await step('disabling the feature removes everything', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, enabled: false, showButton: true };
    });
    await sleep(500);
    const before = await rate();
    await wheelSteps('#movie_player video', 2, { ctrlKey: true });
    assert.equal(await rate(), before);
    assert.equal(await page.evaluate(() => document.querySelector('.controlsplus-speed-button')), null);
  });

  // ---- Further player checks. Each starts from the default settings. ----
  const resetSettings = async () => {
    await setSettings((s) => {
      for (const k of Object.keys(s)) delete s[k];
    });
    await sleep(500);
  };
  const changeSettings = async (mutate, arg) => {
    await setSettings(mutate, arg);
    await sleep(500);
  };
  const hotkey = (key, mods = {}) => ({ key, ctrl: false, alt: false, shift: false, meta: false, ...mods });
  /** ↑ and ↓ back on YouTube's volume shortcuts (by default they are ours). */
  const youtubeArrows = () =>
    changeSettings((s, k) => (s.hotkeys = { keys: k }), {
      'youtube.up': hotkey('ArrowUp'),
      'youtube.down': hotkey('ArrowDown'),
      'volume.increase': null,
      'volume.decrease': null,
    });
  const video = (fn, p = page) => p.evaluate(`(${fn})(document.querySelector('#movie_player video'))`);
  const paused = () => video((v) => v.paused);
  const play = () => video((v) => v.play().catch(() => {}));
  const buttonLabel = () => page.evaluate(() => document.querySelector('.controlsplus-speed-button')?.getAttribute('aria-label'));
  /** Sets the speed with the wheel over the button (needs the default step and click mode). */
  const speedTo = async (target) => {
    const current = await rate();
    // Off the 0.1 grid (e.g. 1.25): a click goes back to 1× first.
    if (Math.abs(current * 10 - Math.round(current * 10)) > 1e-6) await clickButton();
    const from = await rate();
    if ((from - 1) * (target - 1) < 0) {
      // Steps wait at 1× before going on.
      await wheelSteps('.controlsplus-speed-button', Math.round((1 - from) * 10));
      await sleep(500);
    }
    await wheelSteps('.controlsplus-speed-button', Math.round((target - (await rate())) * 10));
    assert.equal(await rate(), target);
  };
  const center = (sel, fy = 0.5, p = page) =>
    p.evaluate(
      (s, f) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height * f };
      },
      sel,
      fy,
    );
  /** Real (pixel based, like a trackpad) wheel events with the mouse at `pos`. */
  const realWheel = async (pos, deltaY, keys = []) => {
    await page.mouse.move(pos.x, pos.y);
    for (const k of keys) await page.keyboard.down(k);
    await page.mouse.wheel({ deltaY });
    for (const k of keys.toReversed()) await page.keyboard.up(k);
    await sleep(400); // longer than the trackpad idle reset
  };
  /** Dispatches a synthetic wheel event; returns false if it was cancelled. */
  const wheelEvent = (sel, init) =>
    page.evaluate(
      (s, i) =>
        document
          .querySelector(s)
          .dispatchEvent(new WheelEvent('wheel', { deltaY: -3, deltaMode: 1, bubbles: true, cancelable: true, ...i })),
      sel,
      init,
    );
  const clickWith = async (pos, keys) => {
    for (const k of keys) await page.keyboard.down(k);
    await page.mouse.click(pos.x, pos.y);
    for (const k of keys.toReversed()) await page.keyboard.up(k);
    await sleep(300);
  };
  const showControls = async () => {
    const c = await center('#movie_player video');
    await page.mouse.move(c.x, c.y);
    await page.mouse.move(c.x + 5, c.y + 5);
    await sleep(300);
  };
  const toastState = () =>
    page.evaluate(() => {
      const player = document.querySelector('#movie_player');
      // The visible one: tooltip at a control, or the message centered near the top.
      const t = [...player.querySelectorAll(':scope > .controlsplus-toast')].find((x) => !x.hidden) ?? null;
      const rect = (el) => el && JSON.parse(JSON.stringify(el.getBoundingClientRect()));
      return {
        visible: !!t && !t.hidden && t.getClientRects().length > 0,
        center: !!t?.classList.contains('controlsplus-toast--center'),
        text: t?.querySelector('.controlsplus-toast-text').textContent,
        style: t && (() => {
          const box = getComputedStyle(t.querySelector('.ytp-bezel-text, .ytp-tooltip-text-wrapper'));
          return { font: parseFloat(box.fontSize), animation: getComputedStyle(t).animationName };
        })(),
        toast: rect(t?.querySelector('.ytp-bezel-text') ?? t),
        button: rect(player.querySelector('.controlsplus-speed-button')),
        player: rect(player),
      };
    });
  const blur = () => page.evaluate(() => document.activeElement?.blur());
  const nextVideo = async (p = page) => {
    const from = await p.evaluate(() => new URLSearchParams(location.search).get('v'));
    // YouTube may load the next video several times (each load resets the rate); wait for the last one's metadata.
    await p.evaluate(() => {
      if (!window.__playerLoads) {
        for (const type of ['emptied', 'loadedmetadata'])
          document.addEventListener(type, (e) => e.target.closest?.('#movie_player') && (window.__playerLoads[type] = performance.now()), true);
      }
      window.__playerLoads = { emptied: 0, loadedmetadata: 0 };
      document.activeElement?.blur();
    });
    await p.keyboard.down('Shift');
    await p.keyboard.press('N');
    await p.keyboard.up('Shift');
    await p.waitForFunction(
      (f) =>
        new URLSearchParams(location.search).get('v') !== f &&
        window.__playerLoads.loadedmetadata > window.__playerLoads.emptied &&
        document.querySelector('#movie_player video')?.readyState >= 1,
      { timeout: 30000 },
      from,
    );
    await sleep(1500);
  };

  await step('reduce motion: on stops shake and needle animation, off animates', async () => {
    const motion = () =>
      page.evaluate(() => {
        const b = document.querySelector('.controlsplus-speed-button');
        return {
          shake: getComputedStyle(b.querySelector('svg')).animationName,
          needle: getComputedStyle(b.querySelector('.controlsplus-needle')).transitionDuration,
        };
      });
    await resetSettings();
    await speedTo(4);
    await changeSettings((s) => {
      s.ui = { reducedMotion: 'on' };
    });
    assert.deepEqual(await motion(), { shake: 'none', needle: '0s' });
    await changeSettings((s) => {
      s.ui = { reducedMotion: 'off' };
    });
    assert.deepEqual(await motion(), { shake: 'controlsplus-shake', needle: '0.15s' });
    await changeSettings((s) => {
      s.ui = { reducedMotion: 'system' };
    });
    const reduce = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    assert.equal(reduce, false, 'this browser does not ask for reduced motion');
    assert.deepEqual(await motion(), { shake: 'controlsplus-shake', needle: '0.15s' }, 'system follows the browser');
    await resetSettings();
    await press('r');
  });

  await step('speed: steps wait at 1× in both directions, with the wheel and a held hotkey', async () => {
    const VIDEO = '#movie_player video';
    await showControls();
    await speedTo(0.8);
    await wheelSteps(VIDEO, 4, { ctrlKey: true });
    assert.equal(await rate(), 1, 'wheel up waits at 1×');
    await sleep(500);
    await wheelSteps(VIDEO, 2, { ctrlKey: true });
    assert.equal(await rate(), 1.2);
    await wheelSteps(VIDEO, -4, { ctrlKey: true });
    assert.equal(await rate(), 1, 'wheel down waits at 1×');
    await sleep(500);
    await wheelSteps(VIDEO, -1, { ctrlKey: true });
    assert.equal(await rate(), 0.9);
    // Held D: the first press, then key repeats.
    await blur();
    await keydown('d', false);
    await keydown('d', true);
    await sleep(300);
    await keydown('d', true);
    await sleep(200);
    assert.equal(await rate(), 1, 'held key waits at 1×');
    await press('d');
    assert.equal(await rate(), 1.1, 'a new press goes on');
    await press('s');
    await keydown('s', true);
    await sleep(200);
    assert.equal(await rate(), 1, 'held key waits at 1× going down');
    await press('s');
    assert.equal(await rate(), 0.9);
    await press('r');
  });

  await step('real wheel over the button changes speed and does not scroll the page', async () => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(
      () => document.documentElement.scrollHeight > innerHeight + 300 && getComputedStyle(document.body).overflowY !== 'hidden',
      { timeout: 20000 },
    );
    await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
    const before = await rate();
    // Pixel based like a trackpad with natural scrolling: positive delta = faster.
    await realWheel(await center('.controlsplus-speed-button'), 100);
    assert.equal(await rate(), Math.round((before + 0.1) * 100) / 100);
    assert.equal(await page.evaluate(() => scrollY), 0, 'page did not scroll');
  });

  await step('real wheel without a modifier scrolls the page normally', async () => {
    const before = await rate();
    await realWheel(await center('#movie_player video'), 300);
    await sleep(300);
    assert.ok((await page.evaluate(() => scrollY)) > 0, 'page scrolled');
    assert.equal(await rate(), before);
    await page.evaluate(() => scrollTo(0, 0));
    await sleep(300);
  });

  await step('wheel over our controls switched off: the page scrolls over the button, the modifier still works', async () => {
    await changeSettings((s) => (s.input = { wheelOverControls: false }));
    await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
    const before = await rate();
    const button = await center('.controlsplus-speed-button');
    await realWheel(button, 300);
    await sleep(300);
    assert.equal(await rate(), before, 'no speed change');
    assert.ok((await page.evaluate(() => scrollY)) > 0, 'page scrolled');
    await page.evaluate(() => scrollTo(0, 0));
    await sleep(300);
    await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
    await realWheel(await center('.controlsplus-speed-button'), 100, ['Control']);
    assert.equal(await rate(), Math.round((before + 0.1) * 100) / 100, 'Ctrl + wheel');
    await resetSettings();
  });

  await step('real Ctrl, Shift and Alt + wheel change speed instead of zooming or scrolling', async () => {
    const pos = await center('#movie_player video');
    let expected = await rate();
    const check = async (keys) => {
      await realWheel(pos, 100, keys);
      expected = Math.round((expected + 0.1) * 100) / 100;
      assert.equal(await rate(), expected, keys.join('+'));
      assert.deepEqual(await page.evaluate(() => [devicePixelRatio, scrollX, scrollY]), [1, 0, 0], `${keys.join('+')}: no zoom or scroll`);
    };
    await check(['Control']);
    await changeSettings((s) => {
      s.speed = { wheelModifiers: ['shift'] };
    });
    await check(['Shift']);
    await changeSettings((s) => {
      s.speed = { wheelModifiers: ['alt'] };
    });
    await check(['Alt']);
    await changeSettings((s) => {
      s.speed = { wheelModifiers: ['ctrl', 'shift'] };
    });
    await check(['Control', 'Shift']);
    // Only some of the configured modifiers: left alone (synthetic, a real Ctrl + wheel would zoom).
    assert.equal(await wheelEvent('#movie_player video', { ctrlKey: true }), true, 'Ctrl alone not used');
    assert.equal(await wheelEvent('#movie_player video', { shiftKey: true }), true, 'Shift alone not used');
    assert.equal(await rate(), expected);
    await changeSettings((s) => {
      s.speed = { wheelModifiers: ['alt', 'rightButton'] };
    });
    assert.equal(await wheelEvent('#movie_player video', { altKey: true, buttons: 2 }), false, 'Alt + right button used');
    await sleep(200);
    assert.equal(await rate(), Math.round((expected + 0.1) * 100) / 100);
    await resetSettings();
  });

  await step('Ctrl + click on player buttons works normally', async () => {
    const before = await rate();
    await play();
    await showControls();
    await clickWith(await center('.ytp-play-button'), ['Control']);
    assert.equal(await paused(), true, 'Ctrl + click on play pauses');
    await clickWith(await center('.ytp-play-button'), ['Control']);
    assert.equal(await paused(), false, 'and plays again');
    await clickWith(await center('.ytp-settings-button'), ['Control']);
    const menuOpen = () => page.evaluate(() => document.querySelector('.ytp-settings-menu')?.getClientRects().length > 0);
    assert.equal(await menuOpen(), true, 'settings menu opens');
    await closeMenu();
    await showControls();
    const bar = await page.evaluate(() => {
      const r = document.querySelector('.ytp-progress-bar').getBoundingClientRect();
      return { x: r.x + r.width * 0.75, y: r.y + r.height / 2 };
    });
    await clickWith(bar, ['Control']);
    const pos = await video((v) => v.currentTime / v.duration);
    assert.ok(Math.abs(pos - 0.75) < 0.15, `seeked to 75 %, got ${pos}`);
    assert.equal(await rate(), before);
  });

  await step('second right click with the YouTube menu open is left to Firefox', async () => {
    await page.evaluate(() => {
      window.__menuEvents = [];
      window.addEventListener('contextmenu', (e) => window.__menuEvents.push(e.defaultPrevented));
    });
    const c = await videoCenter();
    await page.mouse.click(c.x, c.y, { button: 'right' });
    await sleep(300);
    assert.equal(await ytMenuOpen(), true, 'YouTube menu after the first click');
    await page.evaluate(() => (window.__menuEvents = []));
    await page.mouse.move(c.x + 30, c.y + 30);
    await page.mouse.down({ button: 'right' });
    await sleep(200);
    assert.deepEqual(await page.evaluate(() => window.__menuEvents), [false], 'browser menu not suppressed');
    await page.mouse.up({ button: 'right' });
    await closeMenu();
    await closeMenu();
  });

  await step('"Controls Plus Settings" is the last entry of the player menu, fits in and opens the settings page', async () => {
    await resetSettings();
    const c = await videoCenter();
    // Also the very first menu of the page (YouTube creates it on the first right click).
    for (let i = 0; i < 2; i++) {
      await page.mouse.click(c.x, c.y + i * 20, { button: 'right' });
      await sleep(400);
      const menu = await playerMenu();
      assert.equal(menu.labels.at(-1), 'Controls Plus Settings', `open ${i + 1}: last entry`);
      assert.ok(menu.lastIsOurs && menu.icon && menu.fits, `open ${i + 1}: icon, fits in the menu`);
      assert.equal(menu.labels.filter((l) => l === 'Controls Plus Settings').length, 1, 'only once');
      if (i === 0) await closeMenu();
    }
    await shot('player-menu-settings');
    assert.equal(await visibleOptions(), false);
    await page.evaluate(() => document.querySelector('.controlsplus-settings-menuitem').click());
    await waitFor(visibleOptions, 'settings tab');
    await page.bringToFront();
    assert.equal(await ytMenuOpen(), false, 'menu closed');
  });

  await step('"Open settings" hotkey: none by default, opens the settings page once set', async () => {
    await resetSettings();
    await page.bringToFront();
    await blur();
    await press('o');
    assert.equal(await visibleOptions(), false, 'no key by default');
    await changeSettings((s, k) => {
      s.hotkeys = { keys: { 'settings.open': k } };
    }, hotkey('o', { shift: true }));
    await blur();
    await page.keyboard.down('Shift');
    await page.keyboard.press('O');
    await page.keyboard.up('Shift');
    await waitFor(visibleOptions, 'settings tab');
    await page.bringToFront();
    await resetSettings();
  });

  await step('opening the settings again switches to the open page, also when it shows another section', async () => {
    const optionsPages = async () => {
      const found = [];
      for (const x of await browser.pages()) {
        if ((await x.evaluate(() => location.pathname).catch(() => '')) === '/options.html') found.push(x);
      }
      return found;
    };
    await settingsTab.evaluate(() => (location.hash = 'hotkeys'));
    await changeSettings((s, k) => {
      s.hotkeys = { keys: { 'settings.open': k } };
    }, hotkey('o', { shift: true }));
    await page.bringToFront();
    await waitFor(async () => !(await visibleOptions()), 'settings page in the background');
    const before = (await optionsPages()).length;
    await blur();
    await page.keyboard.down('Shift');
    await page.keyboard.press('O');
    await page.keyboard.up('Shift');
    await waitFor(visibleOptions, 'settings tab');
    assert.equal((await optionsPages()).length, before, 'no second settings tab');
    assert.deepEqual(await settingsTab.evaluate(() => [document.visibilityState, location.hash]), ['visible', '#hotkeys']);
    await settingsTab.evaluate(() => (location.hash = ''));
    await page.bringToFront();
    await resetSettings();
  });

  await step('"Controls Plus Settings" in the player menu can be switched off', async () => {
    await changeSettings((s) => {
      s.player = { settingsInContextMenu: false };
    });
    const c = await videoCenter();
    await page.mouse.click(c.x, c.y, { button: 'right' });
    await sleep(400);
    const menu = await playerMenu();
    assert.ok(menu.labels.length > 0, 'menu open');
    assert.ok(!menu.labels.includes('Controls Plus Settings'), 'no entry');
    await closeMenu();
    await resetSettings();
  });

  await step('player buttons: left of other extensions\' buttons by default, next to YouTube\'s as an option', async () => {
    // Like SponsorBlock and Enhancer for YouTube: a button at the start of the right controls.
    await page.evaluate(() => {
      const right = document.querySelector('#movie_player .ytp-right-controls');
      const other = Object.assign(document.createElement('button'), { id: 'other-extension', className: 'ytp-button' });
      right.insertBefore(other, right.firstChild);
    });
    await sleep(300);
    const layout = () =>
      page.evaluate(() => {
        const x = (sel) => document.querySelector(`#movie_player ${sel}`).getBoundingClientRect().x;
        return { ours: x('.controlsplus-speed-button'), other: x('#other-extension'), youtube: x('.ytp-settings-button') };
      });
    let l = await layout();
    assert.ok(l.ours < l.other && l.other < l.youtube, `first: ${JSON.stringify(l)}`);
    await shot('button-position-first');
    await changeSettings((s) => {
      s.player = { buttonPosition: 'youtube' };
    });
    l = await layout();
    assert.ok(l.other < l.ours && l.ours < l.youtube, `youtube: ${JSON.stringify(l)}`);
    await shot('button-position-youtube');
    await resetSettings();
    l = await layout();
    assert.ok(l.ours < l.other, `back to first: ${JSON.stringify(l)}`);
    await page.evaluate(() => document.getElementById('other-extension').remove());
  });

  await step('no right-button modifier anywhere: menu opens on press', async () => {
    await changeSettings((s) => {
      s.volume = { wheelModifiers: ['shift'] };
    });
    const c = await videoCenter();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down({ button: 'right' });
    await sleep(300);
    assert.equal(await ytMenuOpen(), true, 'open on press');
    await page.mouse.up({ button: 'right' });
    await closeMenu();
    await resetSettings();
  });

  await step('wheel in YouTube\'s settings menu is left alone', async () => {
    await showControls();
    await page.evaluate(() => document.querySelector('.ytp-settings-button').click());
    await sleep(400);
    const before = await rate();
    assert.equal(await wheelEvent('.ytp-settings-menu', { ctrlKey: true }), true, 'Ctrl + wheel not cancelled');
    assert.equal(await wheelEvent('.ytp-settings-menu', {}), true, 'plain wheel not cancelled');
    assert.equal(await rate(), before);
    await closeMenu();
  });

  await step('toast: hotkeys show it centered near the top, also while the controls show; at the button only with the mouse on it', async () => {
    await play();
    await showControls();
    assert.equal(await controlsHidden(), false, 'controls shown');
    await blur();
    await press('d');
    let t = await toastState();
    assert.ok(t.visible && t.center, 'centered while the controls show');
    assert.match(t.text, /^\d+(\.\d+)?×$/, 'centered: just the speed, no label');
    assert.ok(Math.abs(t.toast.left + t.toast.width / 2 - (t.player.left + t.player.width / 2)) < 2, 'horizontally centered');
    const top = (t.toast.top - t.player.top) / t.player.height;
    assert.ok(top > 0.12 && top < 0.2, `a bit below the top (${top.toFixed(3)})`);
    await shot('toast-center');
    await hoverButton();
    await blur();
    await press('s');
    t = await toastState();
    assert.ok(t.visible && !t.center, 'with the mouse on the button: at the button');
    assert.match(t.text, /^Speed: \d+(\.\d+)?×$/, 'at the button: with the label');
    assert.ok(t.toast.bottom <= t.button.top, 'above the button');
    assert.ok(t.toast.left < t.button.right && t.toast.right > t.button.left, 'over the button');
    await shot('toast-button');
    await page.mouse.move(700, 20); // leave the player: YouTube hides the controls
    await page.waitForFunction(() => document.querySelector('#movie_player').classList.contains('ytp-autohide'), { timeout: 5000 });
    await press('d');
    t = await toastState();
    assert.ok(t.visible && t.center, 'centered while the controls are hidden');
  });

  await step('toast: the centered message looks like YouTube\'s own for the arrow keys, which replaces it', async () => {
    await youtubeArrows();
    await play();
    const look = (sel) =>
      page.evaluate((x) => {
        const cs = getComputedStyle(document.querySelector(x));
        return ['fontSize', 'fontFamily', 'color', 'backgroundColor', 'padding', 'borderRadius'].map((k) => cs[k]).join(' | ');
      }, sel);
    await page.evaluate(() => document.querySelector('#movie_player').focus());
    await press('ArrowDown');
    const youtube = await look('#movie_player .ytp-bezel-text-wrapper:not(.controlsplus-toast) .ytp-bezel-text');
    await blur();
    await press('d');
    let t = await toastState();
    assert.ok(t.visible && t.center);
    assert.equal(await look('#movie_player .controlsplus-toast--center .ytp-bezel-text'), youtube, 'same look');
    assert.equal(t.style.animation, 'none', 'no fade-out of its own: the toast duration decides');
    await page.evaluate(() => document.querySelector('#movie_player').focus());
    await press('ArrowUp');
    t = await toastState();
    assert.ok(!t.visible, 'YouTube\'s message replaces ours');
    await blur();
    await resetSettings();
  });

  await step('toast: wheel over the button at the button, Ctrl + wheel on the video centered, also after moving the mouse', async () => {
    await play();
    await showControls();
    await wheelSteps('.controlsplus-speed-button', 1);
    let t = await toastState();
    assert.ok(t.visible && !t.center && t.toast.bottom <= t.button.top, 'at the button');
    await showControls();
    assert.equal(await controlsHidden(), false, 'controls shown');
    await wheelSteps('#movie_player video', 1, { ctrlKey: true });
    t = await toastState();
    assert.ok(t.visible && t.center, 'centered while the controls show');
    const top = (t.toast.top - t.player.top) / t.player.height;
    assert.ok(top > 0.12 && top < 0.2, `a bit below the top (${top.toFixed(3)})`);
    await showControls();
    await wheelSteps('#movie_player video', -1, { ctrlKey: true });
    t = await toastState();
    assert.ok(t.visible && t.center, 'still centered after moving the mouse');
    await wheelSteps('.controlsplus-speed-button', 1);
    assert.equal((await toastState()).center, false, 'at the button again');
    const transition = await page.evaluate(() => getComputedStyle(document.querySelector('.controlsplus-toast--tooltip')).transitionDuration);
    assert.ok(transition.split(',').every((d) => parseFloat(d) === 0), `jumps between positions, no slide (${transition})`);
    await shot('toast-wheel-center');
  });

  block('hotkeys, navigation, player modes');
  await step('hotkeys are ignored while typing in a contenteditable (like comments)', async () => {
    const before = await rate();
    await page.evaluate(() => {
      const div = document.createElement('div');
      div.id = 'controlsplus-test-editable';
      div.contentEditable = 'true';
      div.style.cssText = 'position:fixed;top:0;left:0;width:200px;height:40px;z-index:99999;background:#fff';
      document.body.append(div);
      div.focus();
    });
    await page.keyboard.type('dsr');
    assert.equal(await rate(), before);
    assert.equal(await page.evaluate(() => document.getElementById('controlsplus-test-editable').textContent), 'dsr');
    await page.evaluate(() => document.getElementById('controlsplus-test-editable').remove());
  });

  await step('hotkeys do nothing on pages without a video', async () => {
    await page.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('ytd-app', { timeout: 30000 });
    await sleep(3000);
    assert.equal(
      await page.evaluate(() => [...document.querySelectorAll('.html5-video-player')].some((p) => p.getClientRects().length && p.querySelector('video'))),
      false,
      'no visible player',
    );
    await page.evaluate(() => {
      window.__keys = [];
      document.addEventListener('keydown', (e) => window.__keys.push([e.key, e.defaultPrevented]), true);
    });
    await page.mouse.click(5, 500);
    for (const k of ['d', 's', 'r']) await press(k);
    assert.deepEqual(await page.evaluate(() => window.__keys), [['d', false], ['s', false], ['r', false]]);
    await openYouTube();
  });

  await step('own hotkey on YouTube\'s K wins over YouTube', async () => {
    await changeSettings((s, k) => (s.hotkeys = { keys: k }), { 'speed.toggle': hotkey('k') });
    await speedTo(1.5);
    await play();
    await sleep(300);
    await blur();
    await press('k');
    assert.equal(await rate(), 1);
    assert.equal(await paused(), false, 'YouTube did not pause');
    await press('k');
    assert.equal(await rate(), 1.5);
    assert.equal(await paused(), false);
    await resetSettings();
  });

  await step('new video starts with the default speed', async () => {
    await changeSettings((s) => {
      s.speed = { customDefault: true, defaultSpeed: 1.5 };
    });
    await speedTo(2);
    await nextVideo();
    assert.equal(await rate(), 1.5);
    await resetSettings();
    await openYouTube();
  });

  await step('reset on resume: play after pause resets, a new video does not', async () => {
    await changeSettings((s) => {
      s.speed = { resetOnPlay: true, onNewVideo: 'tab' };
    });
    await speedTo(2);
    await blur();
    await press('k');
    assert.equal(await paused(), true);
    assert.ok((await video((v) => v.currentTime)) > 0.5);
    await press('k');
    await sleep(300);
    assert.equal(await rate(), 1, 'resumed at the default speed');
    await speedTo(2);
    await nextVideo();
    assert.equal(await rate(), 2, 'a new video keeps the speed (tab mode)');
    await resetSettings();
    await openYouTube();
  });

  await step('speed changes with YouTube\'s own > key and menu are kept', async () => {
    await speedTo(1);
    await blur();
    // YouTube only reacts to > with Shift actually held.
    await page.keyboard.down('Shift');
    await page.keyboard.press('.');
    await page.keyboard.up('Shift');
    await sleep(1500);
    assert.equal(await rate(), 1.25, '> (YouTube)');
    assert.match(await buttonLabel(), /1\.25×$/, 'our button shows it');
    await showControls();
    await page.evaluate(() => document.querySelector('.ytp-settings-button').click());
    await sleep(400);
    /** Real click (YouTube's own menus are recognized by the pointer press) on a menu entry. */
    const clickMenuItem = async (match) => {
      const pos = await page.evaluate((m) => {
        const re = new RegExp(m, 'i');
        const item = [...document.querySelectorAll('.ytp-settings-menu :is(.ytp-menuitem, [role^="menuitem"], button)')]
          .reverse()
          .find((i) => i.getClientRects().length && (re.test(i.textContent.trim()) || re.test(i.getAttribute('aria-label') ?? '')));
        if (!item) return null;
        const r = item.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, match);
      assert.ok(pos, `menu entry ${match}`);
      await page.mouse.click(pos.x, pos.y);
      await sleep(400);
    };
    await clickMenuItem('^playback speed');
    await clickMenuItem('^1\\.5$'); // preset chip (or menu entry in older layouts)
    await sleep(1500);
    assert.equal(await rate(), 1.5, 'YouTube menu');
    assert.match(await buttonLabel(), /1\.5×$/);
    if (await page.evaluate(() => !!document.querySelector('.ytp-variable-speed-panel-increment-button'))) {
      await clickMenuItem('^increase playback speed');
      await sleep(1500);
      assert.equal(await rate(), 1.55, 'YouTube menu + button');
    }
    await closeMenu();
  });

  await step('custom hide delay: paused or hovering the controls keeps them', async () => {
    await changeSettings((s) => {
      s.player = { customHideDelay: true, hideDelay: 800 };
    });
    await blur();
    await press('k');
    assert.equal(await paused(), true);
    await restMouseOnVideo();
    await video((v) => v.pause());
    await sleep(1500);
    assert.equal(await controlsHidden(), false, 'paused');
    await play();
    const bottom = await center('.ytp-chrome-bottom', 0.8);
    await page.mouse.move(bottom.x, bottom.y);
    await page.mouse.move(bottom.x + 3, bottom.y);
    await sleep(1500);
    assert.equal(await controlsHidden(), false, 'mouse over the bottom bar');
    await page.evaluate(() => document.querySelector('.ytp-settings-button').click());
    await restMouseOnVideo();
    await sleep(1500);
    assert.equal(await controlsHidden(), false, 'settings menu open');
    await closeMenu();
  });

  await step('fullscreen: the mouse pointer hides with the controls', async () => {
    await blur();
    await press('f');
    await page.waitForFunction(() => !!document.fullscreenElement, { timeout: 5000 });
    await sleep(800);
    await restMouseOnVideo();
    await sleep(1500);
    assert.equal(await controlsHidden(), true);
    const c = await videoCenter();
    const cursor = await page.evaluate((p) => getComputedStyle(document.elementFromPoint(p.x, p.y)).cursor, c);
    assert.equal(cursor, 'none');
    await press('f');
    await page.waitForFunction(() => !document.fullscreenElement, { timeout: 5000 });
    await resetSettings();
  });

  await step('block scrolling in fullscreen: off by default the wheel and V (also put on another key) open YouTube\'s grid; on, neither the wheel nor V do, "More videos" is gone, Ctrl + wheel still works', async () => {
    await resetSettings();
    /** YouTube's grid of recommendations came up into view (it scrolls up from below the video). */
    const gridOpen = () =>
      page.evaluate(() => {
        const grid = document.querySelector('.ytp-fullscreen-grid');
        return !!grid && grid.getClientRects().length > 0 && grid.getBoundingClientRect().top < innerHeight * 0.8;
      });
    const enterFullscreen = async () => {
      await blur();
      await press('f');
      await page.waitForFunction(() => !!document.fullscreenElement, { timeout: 5000 });
      await sleep(1000);
    };
    const leaveFullscreen = async () => {
      await page.evaluate(() => document.exitFullscreen());
      await page.waitForFunction(() => !document.fullscreenElement, { timeout: 5000 });
      await sleep(500);
    };
    const scrollDown = async () => {
      const pos = await center('#movie_player video', 0.4);
      for (let i = 0; i < 3; i++) await realWheel(pos, 120);
      await sleep(800);
    };
    try {
      await enterFullscreen();
      await scrollDown();
      assert.equal(await gridOpen(), true, 'YouTube\'s own behavior while off');
      await leaveFullscreen();

      // V is YouTube's grid key, nothing of ours is on it; moved to H, H brings up the grid and V nothing.
      await enterFullscreen();
      await press('v');
      await sleep(800);
      assert.equal(await gridOpen(), true, 'V opens the grid');
      await leaveFullscreen();
      await changeSettings((s, k) => (s.hotkeys = { keys: k }), { 'youtube.v': hotkey('h') });
      await enterFullscreen();
      await press('v');
      await sleep(800);
      assert.equal(await gridOpen(), false, 'V moved away: nothing');
      await press('h');
      await sleep(800);
      assert.equal(await gridOpen(), true, 'H opens the grid');
      await leaveFullscreen();
      await changeSettings((s) => (s.hotkeys = { keys: {} }));

      await changeSettings((s) => {
        s.input = { blockFullscreenScroll: true };
      });
      await page.waitForSelector('html.controlsplus-no-fullscreen-grid', { timeout: 5000 });
      await enterFullscreen();
      await scrollDown();
      assert.equal(await gridOpen(), false, 'wheel blocked');
      assert.equal(await page.evaluate(() => scrollY), 0);
      const before = await rate();
      await realWheel(await center('#movie_player video', 0.4), 100, ['Control']);
      assert.notEqual(await rate(), before, 'Ctrl + wheel changes the speed');
      // Controls showing: no "More videos" button, no grid peeking in.
      await page.mouse.move(683, 740);
      await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
      await sleep(300);
      const hidden = await page.evaluate(() =>
        ['.ytp-fullscreen-grid', '.ytp-fullscreen-grid-expand-button'].map((sel) => {
          const el = document.querySelector(sel);
          return !el || el.getClientRects().length === 0;
        }),
      );
      assert.deepEqual(hidden, [true, true], 'grid and "More videos" button hidden');
      await shot('fullscreen-scroll-blocked');
      await blur();
      await press('v');
      await sleep(800);
      assert.equal(await gridOpen(), false, 'V does nothing');
      assert.equal(await page.evaluate(() => document.querySelector('#movie_player').classList.contains('ytp-fullscreen-grid-active')), false, 'V: grid not active');

      // Switched off live: YouTube's grid is back.
      await changeSettings((s) => {
        s.input = {};
      });
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('controlsplus-no-fullscreen-grid')), false);
      await scrollDown();
      assert.equal(await gridOpen(), true, 'wheel opens the grid again');
    } finally {
      if (await page.evaluate(() => !!document.fullscreenElement)) await leaveFullscreen();
      await resetSettings();
    }
  });

  await step('theater mode and fullscreen: button and toast', async () => {
    await blur();
    await press('t');
    await page.waitForFunction(() => document.querySelector('ytd-watch-flexy')?.hasAttribute('theater'), { timeout: 5000 });
    await sleep(500);
    await hoverButton();
    let t = await toastState();
    assert.ok(t.visible && !t.center && t.toast.bottom <= t.button.top, 'theater: tooltip above the button');
    await shot('theater');
    await blur();
    await press('t');
    await press('f');
    await page.waitForFunction(() => !!document.fullscreenElement, { timeout: 5000 });
    await sleep(800);
    await hoverButton();
    t = await toastState();
    assert.ok(t.button.width > 0, 'button in fullscreen');
    assert.ok(t.visible && !t.center && t.toast.bottom <= t.button.top, 'fullscreen: tooltip above the button');
    await shot('fullscreen');
    await blur();
    await press('f');
    await page.waitForFunction(() => !document.fullscreenElement, { timeout: 5000 });
  });

  await step('theater mode fills the window: on by default; at the top of the page the top bar slides up to a strip, back when scrolled, on hover, focus or its open menu; both can be switched off; only on the watch page', async () => {
    await resetSettings();
    await page.mouse.move(700, 400);
    /** Tops and heights of the player's container and the top bar, the window's height, whether the title is out of view. */
    const layout = () =>
      page.evaluate(() => {
        const r = (sel) => document.querySelector(sel).getBoundingClientRect();
        return {
          theater: document.querySelector('ytd-watch-flexy').hasAttribute('theater'),
          player: { top: Math.round(r('#full-bleed-container').top), height: Math.round(r('#full-bleed-container').height) },
          video: Math.round(r('#movie_player').height),
          bar: Math.round(r('#masthead-container').top),
          window: innerHeight,
          titleBelow: r('#below').top >= innerHeight,
        };
      });
    const barAt = (top, what) => waitFor(async () => (await layout()).bar === top, what);
    const theater = async (on) => {
      if ((await layout()).theater === on) return;
      await blur();
      await press('t');
      await page.waitForFunction((x) => document.querySelector('ytd-watch-flexy')?.hasAttribute('theater') === x, { timeout: 5000 }, on);
      await sleep(800);
    };
    try {
      // Outside theater mode nothing changes.
      await theater(false);
      let l = await layout();
      assert.equal(l.bar, 0, 'normal: top bar in place');
      assert.ok(!l.titleBelow, 'normal: title in view');

      await theater(true);
      await barAt(-42, 'top bar tucked away');
      l = await layout();
      assert.deepEqual(l.player, { top: 14, height: l.window - 14 }, 'player fills the window below the strip');
      assert.equal(l.video, l.window - 14, 'YouTube\'s player follows');
      assert.ok(l.titleBelow, 'title below the window');
      await shot('fill-theater');

      await page.mouse.move(700, 5);
      await barAt(0, 'top bar back with the mouse on the strip');
      await shot('fill-theater-hover');
      await page.mouse.move(700, 400);
      await barAt(-42, 'top bar away again after leaving it');

      // Scrolled down, the bar is back; the page doesn't jump. At the top again, it slides away.
      await page.evaluate(() => window.scrollTo(0, 5));
      await barAt(0, 'top bar back when scrolled a bit');
      assert.equal((await layout()).player.top, 9, 'page keeps its place');
      await page.evaluate(() => window.scrollTo(0, 600));
      await sleep(300);
      assert.equal((await layout()).bar, 0, 'top bar stays further down');
      await page.evaluate(() => window.scrollTo(0, 0));
      await barAt(-42, 'top bar away again at the top');

      await blur();
      await page.keyboard.press('/');
      await barAt(0, 'top bar back while the search has focus (YouTube\'s key /)').catch(async (err) => {
        console.log('     DEBUG', await page.evaluate(() => `${document.activeElement?.tagName}.${document.activeElement?.className} in masthead: ${!!document.activeElement?.closest('#masthead-container')}`));
        throw err;
      });
      await blur();
      await barAt(-42, 'top bar away after the search lost focus');

      // Reduced motion: it jumps.
      const transition = () => page.evaluate(() => getComputedStyle(document.querySelector('#masthead-container')).transitionDuration);
      assert.notEqual(await transition(), '0s', 'slides');
      await changeSettings((s) => (s.ui = { reducedMotion: 'on' }));
      assert.equal(await transition(), '0s', 'jumps with reduced motion');
      await changeSettings((s) => delete s.ui);

      // Another page: the top bar is in place, also with theater mode on.
      await page.mouse.move(100, 5);
      await sleep(400);
      await page.evaluate(() => document.querySelector('#masthead #logo a').click());
      await page.waitForFunction(() => location.pathname === '/' && !document.querySelector('ytd-app').hasAttribute('is-watch-page'), { timeout: 10000 });
      await page.mouse.move(700, 400);
      await sleep(800);
      assert.equal((await layout()).bar, 0, 'home page: top bar in place');
      await page.goBack();
      await page.waitForFunction(() => location.pathname === '/watch', { timeout: 10000 });
      await barAt(-42, 'back on the video: tucked away again');

      // Tucking switched off: the player fills the window below the whole bar.
      await changeSettings((s) => (s.player = { fillTheaterTuckMasthead: false }));
      await barAt(0, 'top bar stays');
      l = await layout();
      assert.deepEqual(l.player, { top: 56, height: l.window - 56 }, 'player fills the window below the top bar');

      // Switched off: YouTube's own theater mode, with room for the title.
      await changeSettings((s) => (s.player = { fillTheater: false }));
      l = await layout();
      assert.equal(l.bar, 0, 'off: top bar in place');
      assert.ok(l.player.height < l.window - 56 - 30, 'off: YouTube\'s height');
      assert.ok(!l.titleBelow, 'off: title in view');

      // A menu of the top bar keeps it out while the mouse is elsewhere. Last: Escape also ends YouTube's theater mode.
      await changeSettings((s) => delete s.player);
      await barAt(-42, 'on again');
      await page.mouse.move(700, 5);
      await barAt(0, 'top bar back for its menu');
      const menu = await page.evaluate(() => {
        const r = document.querySelector('#masthead #end button[aria-label="Settings"]').getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      await page.mouse.click(menu.x, menu.y);
      await sleep(500);
      await page.mouse.move(menu.x - 100, menu.y + 150);
      await sleep(800);
      assert.equal((await layout()).bar, 0, 'top bar stays while its menu is open');
      await page.keyboard.press('Escape');
      await page.mouse.move(700, 400);
    } finally {
      await page.keyboard.press('Escape');
      await theater(false);
      await resetSettings();
    }
  });

  await step('miniplayer: wheel, hotkeys and toast', async () => {
    await resetSettings();
    await blur();
    await press('i');
    await page.waitForFunction(() => document.querySelector('#movie_player')?.classList.contains('ytp-player-minimized'), {
      timeout: 10000,
    });
    await sleep(800);
    const c = await center('#movie_player video');
    await page.mouse.move(c.x, c.y);
    await page.mouse.move(c.x + 5, c.y + 5);
    // YouTube hides the whole control bar in its miniplayer, its own buttons as well.
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.ytp-chrome-bottom')).display), 'none');
    const before = await rate();
    await blur();
    await press('d');
    assert.equal(await rate(), Math.round((before + 0.1) * 100) / 100, 'hotkey');
    const t = await toastState();
    assert.ok(t.visible && t.center, 'toast centered in the miniplayer');
    assert.ok(t.toast.left >= t.player.left && t.toast.right <= t.player.right, 'inside the miniplayer');
    await shot('miniplayer');
    await wheelSteps('#movie_player video', 1, { ctrlKey: true });
    assert.equal(await rate(), Math.round((before + 0.2) * 100) / 100, 'Ctrl + wheel');
    await openYouTube();
  });

  block('volume control and booster');
  const VOLUME_AREA = '#movie_player .ytp-volume-area';
  /** YouTube's own view of the volume: player API and its slider. */
  const ytVolume = () =>
    page.evaluate(() => {
      const p = document.querySelector('#movie_player');
      return { volume: p.getVolume(), muted: p.isMuted(), slider: Number(p.querySelector('.ytp-volume-panel')?.getAttribute('aria-valuenow')) };
    });
  const setYtVolume = async (v) => {
    await page.evaluate((x) => {
      const p = document.querySelector('#movie_player');
      p.unMute();
      p.setVolume(x);
    }, v);
    await sleep(300);
  };
  const volume = async () => (await ytVolume()).volume;
  /** Which volume badges are shown, and whether the "!" sits right of the speaker icon. */
  const badges = () =>
    page.evaluate(() => {
      const root = document.querySelector('#movie_player .controlsplus-volume-badges');
      const on = (k) => !!root?.querySelector(`.controlsplus-badge--${k}.controlsplus-badge--on`);
      // The speaker icon has 12px padding; the "!" may sit in it.
      const mute = document.querySelector('#movie_player .ytp-mute-button').getBoundingClientRect();
      const boost = root?.querySelector('.controlsplus-badge--boost').getBoundingClientRect();
      return { boost: on('boost'), mono: on('mono'), rightOfIcon: !!boost && boost.width > 0 && boost.left >= mute.right - 12, reduced: !!root?.classList.contains('controlsplus-reduced-motion') };
    });
  /** Makes YouTube start new players at `v`, as another tab would. */
  const setYtStoredVolume = (v, p = page) =>
    p.evaluate((x) => {
      const data = JSON.stringify({ volume: x, muted: false });
      const now = Date.now();
      localStorage.setItem('yt-player-volume', JSON.stringify({ data, expiration: now + 1e9, creation: now }));
      sessionStorage.setItem('yt-player-volume', JSON.stringify({ data, creation: now }));
    }, v);
  /** Screenshot of the bottom left of the player: volume control and toast. */
  const volumeShot = async (name) => {
    const r = await page.evaluate(() => JSON.parse(JSON.stringify(document.querySelector('#movie_player').getBoundingClientRect())));
    await shot(name, { clip: { x: r.x, y: r.y + r.height - 200, width: 500, height: 200 } });
  };
  /** Left click while holding the right button, on the video. */
  const rightPlusLeftClick = async () => {
    const c = await videoCenter();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down({ button: 'right' });
    await sleep(100);
    await page.mouse.down({ button: 'left' });
    await page.mouse.up({ button: 'left' });
    await sleep(100);
    await page.mouse.up({ button: 'right' });
    await sleep(300);
  };

  await step('volume: wheel over YouTube\'s volume control changes it by 5% per notch, the slider follows', async () => {
    await resetSettings();
    await setYtVolume(50);
    await showControls();
    await wheelSteps('#movie_player .ytp-mute-button', 3);
    assert.deepEqual(await ytVolume(), { volume: 65, muted: false, slider: 65 });
    await wheelSteps(VOLUME_AREA, -1);
    assert.equal(await volume(), 60);
    const t = await toastState();
    assert.ok(t.visible, 'toast shown');
    assert.equal(t.text, '60%');
    await volumeShot('volume-toast');
  });

  await step('volume: right button + wheel on the player changes it and opens no menu', async () => {
    const c = await videoCenter();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down({ button: 'right' });
    await sleep(200);
    await wheelSteps('#movie_player video', -2, { buttons: 2 });
    await page.mouse.up({ button: 'right' });
    await sleep(300);
    assert.equal(await ytMenuOpen(), false, 'no menu');
    assert.equal(await volume(), 50);
    assert.equal(await rate(), 1, 'speed unchanged');
  });

  await step('volume: right button + left click toggles 100% and back, without pausing or a menu', async () => {
    await play();
    await sleep(300);
    await rightPlusLeftClick();
    assert.equal(await volume(), 100);
    await rightPlusLeftClick();
    assert.equal(await volume(), 50);
    assert.equal(await ytMenuOpen(), false, 'no menu');
    assert.equal(await paused(), false, 'still playing');
  });

  await step('volume: YouTube\'s own volume changes are the "last volume" for toggling', async () => {
    await setYtVolume(35);
    await rightPlusLeftClick();
    assert.equal(await volume(), 100);
    await rightPlusLeftClick();
    assert.equal(await volume(), 35);
  });

  await step('volume hotkeys: up, down, 100%, default', async () => {
    await changeSettings(
      (s, h) => {
        s.hotkeys = { keys: h };
        s.volume = { customDefault: true, defaultVolume: 30 };
      },
      { 'volume.increase': hotkey('u'), 'volume.decrease': hotkey('y'), 'volume.full': hotkey('o'), 'volume.default': hotkey('h') },
    );
    await setYtVolume(50);
    await blur();
    await press('u');
    assert.equal(await volume(), 55);
    await press('y');
    await press('y');
    assert.equal(await volume(), 45);
    await press('o');
    assert.equal(await volume(), 100);
    await press('h');
    assert.equal(await volume(), 30);
    await resetSettings();
  });

  await step('volume hotkeys: ↑ and ↓ by default, like YouTube only in the player (the page scrolls elsewhere); YouTube has them while volume is off', async () => {
    await resetSettings();
    await setYtVolume(50);
    const focusPlayer = () => page.evaluate(() => document.querySelector('#movie_player').focus());
    await focusPlayer();
    await press('ArrowUp');
    assert.equal(await volume(), 55);
    assert.equal((await toastState()).text, '55%', 'our message');
    await press('ArrowDown');
    await press('ArrowDown');
    assert.equal(await volume(), 45);

    await blur();
    await page.evaluate(() => window.scrollTo(0, 0));
    await press('ArrowDown');
    await sleep(300);
    assert.equal(await volume(), 45, 'outside the player nothing changes');
    assert.ok((await page.evaluate(() => window.scrollY)) > 0, 'the page scrolled');
    await page.evaluate(() => window.scrollTo(0, 0));

    await changeSettings((s) => {
      s.volume = { enabled: false };
    });
    await focusPlayer();
    await press('ArrowUp');
    assert.equal(await volume(), 50, 'YouTube\'s ↑');
    await blur();
    await resetSettings();
  });

  await step('volume: a change survives a reload', async () => {
    await setYtVolume(40);
    await wheelSteps(VOLUME_AREA, -2);
    assert.equal(await volume(), 30);
    await sleep(600); // stored debounced
    await openYouTube();
    assert.equal(await volume(), 30);
  });

  await step('volume: muted, the wheel down keeps it muted and up unmutes', async () => {
    await page.evaluate(() => document.querySelector('#movie_player').mute());
    await sleep(300);
    await wheelSteps(VOLUME_AREA, -1);
    assert.equal(await volume(), 30);
    assert.equal((await ytVolume()).muted, true);
    assert.equal((await toastState()).text, 'Muted');
    await wheelSteps(VOLUME_AREA, 1);
    assert.equal(await volume(), 35);
    assert.equal((await ytVolume()).muted, false);
  });

  await step('default volume: a new video starts at it', async () => {
    await changeSettings((s) => {
      s.volume = { customDefault: true, defaultVolume: 25, onNewVideo: 'default' };
    });
    await setYtVolume(80);
    await nextVideo();
    assert.equal(await volume(), 25);
    await resetSettings();
    await openYouTube();
  });

  await step('booster off: the wheel stops at 100%', async () => {
    await setYtVolume(95);
    await wheelSteps(VOLUME_AREA, 3);
    assert.equal(await volume(), 100);
    assert.equal((await toastState()).text, '100%');
  });

  await step('booster on: past 100% it amplifies up to the maximum; YouTube\'s own controls end the boost', async () => {
    await changeSettings((s) => {
      s.volume = { boost: true, boostMax: 200, step: 20 };
    });
    await setYtVolume(90);
    await wheelSteps(VOLUME_AREA, 1);
    assert.equal(await volume(), 100, 'stops at 100% first');
    // Scrolling on without a pause stays at 100%.
    await wheelSteps(VOLUME_AREA, 3);
    assert.equal((await toastState()).text, '100%', 'waits at 100%');
    await sleep(500);
    await wheelSteps(VOLUME_AREA, 3);
    await sleep(800); // a failed boost falls back to 100%
    assert.equal((await toastState()).text, '160%');
    assert.equal(await volume(), 100, 'YouTube stays at 100%');
    const b = await badges();
    assert.ok(b.boost && !b.mono, '"!" shown');
    assert.ok(b.rightOfIcon, '"!" right of the speaker icon');
    await showControls();
    await wheelSteps(VOLUME_AREA, 5);
    assert.equal((await toastState()).text, '200%', 'capped at the maximum');
    await volumeShot('volume-boost');
    // Hovered: YouTube opens its slider right of the badge.
    const area = await center(VOLUME_AREA);
    await page.mouse.move(area.x, area.y);
    await sleep(600);
    await volumeShot('volume-boost-hover');
    // YouTube's own arrow key lowers its volume: the boost is gone.
    await youtubeArrows();
    await page.evaluate(() => document.querySelector('#movie_player').focus());
    await page.keyboard.press('ArrowDown');
    await sleep(300);
    assert.equal(await volume(), 95);
    await blur();
    await wheelSteps(VOLUME_AREA, 1);
    assert.equal((await toastState()).text, '100%');
    assert.equal((await badges()).boost, false, '"!" gone');
  });

  await step('booster: switching it off comes back to 100%', async () => {
    await sleep(500); // the wait at 100%
    await wheelSteps(VOLUME_AREA, 2);
    await sleep(500);
    assert.equal((await toastState()).text, '140%');
    await changeSettings((s) => {
      s.volume = { boost: false, step: 20 };
    });
    await wheelSteps(VOLUME_AREA, 1);
    assert.equal((await toastState()).text, '100%');
    assert.equal((await badges()).boost, false, '"!" gone');
    await resetSettings();
  });

  await step('booster: a held volume hotkey stops at 100%, a new press goes on', async () => {
    await changeSettings(
      (s, h) => {
        s.hotkeys = { keys: h };
        s.volume = { boost: true, boostMax: 200 };
      },
      { 'volume.increase': hotkey('u') },
    );
    await setYtVolume(90);
    await blur();
    // Held: the first press, then key repeats.
    await keydown('u', false);
    await keydown('u', true);
    await sleep(300);
    await keydown('u', true);
    await keydown('u', true);
    await sleep(200);
    assert.equal((await toastState()).text, '100%', 'held key stays at 100%');
    await press('u');
    assert.equal((await toastState()).text, '105%', 'a new press goes on');
    await sleep(800); // a failed boost falls back to 100%
    assert.equal((await badges()).boost, true, 'boosted');
    await resetSettings();
  });

  await step('volume: below 10% the wheel goes in steps of 1%, unless switched off', async () => {
    await setYtVolume(13);
    await wheelSteps(VOLUME_AREA, -1);
    assert.equal(await volume(), 10);
    await wheelSteps(VOLUME_AREA, -2);
    assert.equal(await volume(), 8);
    await wheelSteps(VOLUME_AREA, 3);
    assert.equal(await volume(), 15, '9, 10, then the normal step');
    await changeSettings((s) => {
      s.volume = { fineSteps: false };
    });
    await setYtVolume(8);
    await wheelSteps(VOLUME_AREA, 1);
    assert.equal(await volume(), 13);
    await resetSettings();
  });

  await step('volume per tab survives a reload, even when YouTube would start elsewhere', async () => {
    await changeSettings((s) => {
      s.volume = { onNewVideo: 'tab' };
    });
    await setYtVolume(50);
    await wheelSteps(VOLUME_AREA, -2);
    assert.equal(await volume(), 40);
    await sleep(600);
    await setYtStoredVolume(80);
    await openYouTube();
    assert.equal(await volume(), 40);
  });

  await step('volume globally carries over to a new tab; YouTube\'s own slider counts too', async () => {
    await changeSettings((s) => {
      s.volume = { onNewVideo: 'global' };
    });
    // Like dragging YouTube's slider: user input, then YouTube changes its volume.
    await page.mouse.click(5, 300);
    await setYtVolume(33);
    await sleep(800); // saved debounced
    await setYtStoredVolume(80);
    const other = await browser.newPage();
    await other.goto(VIDEO, { waitUntil: 'domcontentloaded' });
    await other.waitForFunction(() => document.querySelector('#movie_player video')?.readyState >= 1, { timeout: 30000 });
    await sleep(1500);
    assert.equal(await other.evaluate(() => document.querySelector('#movie_player').getVolume()), 33);
    await other.close();
    await page.bringToFront();
    await resetSettings();
  });

  await step('mono: right or middle click on the speaker icon switches to mono and shows MONO; left, right or middle click on it goes back to stereo; a new video is stereo', async () => {
    const mute = await center('#movie_player .ytp-mute-button');
    const rightClickIcon = async () => {
      await page.mouse.move(mute.x, mute.y);
      await page.mouse.down({ button: 'right' });
      await sleep(100);
      await page.mouse.up({ button: 'right' });
      await sleep(600);
    };
    // Switched off: YouTube's menu as usual.
    await changeSettings((s) => {
      s.volume = { monoOnRightOrMiddleClick: false };
    });
    await showControls();
    await rightClickIcon();
    assert.equal((await badges()).mono, false);
    assert.equal(await ytMenuOpen(), true, 'YouTube menu while the option is off');
    await closeMenu();

    // On by default.
    await changeSettings((s) => {
      delete s.volume;
      s.ui = { reducedMotion: 'off' };
    });
    await showControls();
    await rightClickIcon();
    assert.equal(await ytMenuOpen(), false, 'no menu');
    let b = await badges();
    assert.ok(b.mono && !b.boost, 'MONO shown');
    assert.equal(b.reduced, false);
    assert.equal((await toastState()).text, 'Mono audio');
    await volumeShot('volume-mono');
    await page.evaluate(() => document.querySelector('#movie_player .controlsplus-badge--mono button').click());
    await sleep(500);
    assert.equal((await badges()).mono, false, 'stereo again');
    assert.equal((await toastState()).text, 'Stereo audio');
    // A right click on MONO goes back to stereo too, without YouTube's menu.
    await showControls();
    await rightClickIcon();
    assert.equal((await badges()).mono, true);
    const badge = await center('#movie_player .controlsplus-badge--mono button');
    await page.mouse.click(badge.x, badge.y, { button: 'right' });
    await sleep(500);
    assert.equal((await badges()).mono, false, 'stereo after a right click on MONO');
    assert.equal(await ytMenuOpen(), false, 'no menu on MONO');
    // A middle click works like a right click, on the icon and on MONO.
    await showControls();
    await page.mouse.click(mute.x, mute.y, { button: 'middle' });
    await sleep(500);
    assert.equal((await badges()).mono, true, 'mono after a middle click on the icon');
    assert.equal((await toastState()).text, 'Mono audio');
    const middleBadge = await center('#movie_player .controlsplus-badge--mono button');
    await page.mouse.click(middleBadge.x, middleBadge.y, { button: 'middle' });
    await sleep(500);
    assert.equal((await badges()).mono, false, 'stereo after a middle click on MONO');
    assert.equal(await ytMenuOpen(), false, 'no menu after middle clicks');
    // Never kept for the next video, not even in a playlist.
    await showControls();
    await rightClickIcon();
    assert.equal((await badges()).mono, true);
    await nextVideo();
    assert.equal((await badges()).mono, false, 'next video in stereo');
    await openYouTube();
  });

  await step('mono hotkey; badges follow "reduce motion"', async () => {
    await changeSettings(
      (s, h) => {
        s.hotkeys = { keys: h };
        s.ui = { reducedMotion: 'on' };
      },
      { 'volume.mono': hotkey('u') },
    );
    await blur();
    await press('u');
    await sleep(300);
    const b = await badges();
    assert.ok(b.mono && b.reduced);
    await press('u');
    await sleep(300);
    assert.equal((await badges()).mono, false);
    await resetSettings();
  });

  await step('volume: disabling the feature leaves the wheel to the page', async () => {
    await changeSettings((s) => {
      s.volume = { enabled: false };
    });
    await setYtVolume(50);
    assert.equal(await wheelEvent(VOLUME_AREA, {}), true, 'not cancelled');
    assert.equal(await volume(), 50);
    await resetSettings();
  });

  await step('Stable Volume: off by default left to YouTube; on, it is switched off right away and again when a video starts with it on', async () => {
    await resetSettings();
    const drc = () => page.evaluate(() => document.querySelector('#movie_player').getDrcUserPreference());
    const setDrc = (on) => page.evaluate((v) => document.querySelector('#movie_player').setDrcUserPreference(v), on);
    const menuChecked = async () => {
      await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
      await page.click('.ytp-settings-button');
      await sleep(600);
      const checked = await page.evaluate(() => document.querySelector('.ytp-settings-menu .ytp-drc-menu-item')?.getAttribute('aria-checked'));
      await page.keyboard.press('Escape');
      await sleep(300);
      return checked;
    };
    try {
      await setDrc(true);
      await openYouTube();
      assert.ok(await drc(), 'YouTube\'s own choice while off');
      await changeSettings((s) => {
        s.player = { stableVolumeOff: true };
      });
      assert.equal(await drc(), false, 'switched off live');
      assert.equal(await menuChecked(), 'false', 'YouTube\'s menu follows');
      // On again (as in YouTube's menu): the next video starts without it.
      await setDrc(true);
      await openYouTube();
      assert.equal(await drc(), false, 'off again for the next video');
      await changeSettings((s) => {
        s.player = {};
      });
      await setDrc(true);
      await openYouTube();
      assert.ok(await drc(), 'left alone once switched off');
    } finally {
      await setDrc(true).catch(() => {});
      await resetSettings();
    }
  });

  block('settings page and popup');
  await step('settings page renders both pages', async () => {
    const p = await extPage('options.html', { width: 900, height: 1900 });
    await p.waitForSelector('#speed-step option');
    const steps = await p.evaluate(() => [...document.querySelectorAll('#speed-step option')].map((o) => o.value));
    assert.ok(steps.includes('0.01') && steps.includes('1'));
    const delayDisabled = () => p.evaluate(() => document.querySelector('#hide-delay').closest('fieldset').disabled);
    assert.equal(await delayDisabled(), true, 'hide delay greyed out while its switch is off');
    await p.click('input[data-setting="player.customHideDelay"]');
    assert.equal(await delayDisabled(), false, 'hide delay editable once switched on');
    await p.click('input[data-setting="player.customHideDelay"]');
    await p.screenshot({ path: path.join(SHOTS, 'settings.png') });
    await p.evaluate(() => (location.hash = 'hotkeys'));
    await sleep(300);
    assert.ok(await p.evaluate(() => !document.querySelector('[data-page="hotkeys"]').hidden));
    await p.screenshot({ path: path.join(SHOTS, 'hotkeys.png') });
  });

  await step('popup renders', async () => {
    const p = await extPage('popup.html', { width: 340, height: 340 });
    await p.waitForSelector('#sections .card');
    assert.equal(await p.evaluate(() => document.querySelector('.popup-header .hint').textContent), 'for YouTube™ · by eppic');
    await p.close();
  });
  // ---- Settings page, popup ----
  /** Raw stored settings (only what differs from a reset is guaranteed to be there). */
  const stored = () => settingsTab.evaluate(`browser.storage.sync.get('controlsplus.settings').then((d) => d['controlsplus.settings'] ?? {})`);
  let opts;
  /**
   * Opens a new settings tab and closes the previous one. Extension tabs can't be brought to the
   * front over WebDriver BiDi, and clicks in a background tab stall, so every step starts a new one.
   */
  const freshOptions = async (hash = '', viewport = { width: 900, height: 1900 }) => {
    await opts?.close().catch(() => {});
    opts = await extPage(`options.html${hash}`, viewport);
    await opts.waitForSelector('#speed-step option');
  };

  await step('settings page header: favicon, large control guy logo, large name with red Plus, "for YouTube™" below, version in grey; author and inspiration credits, links and disclaimer at the bottom', async () => {
    await resetSettings();
    await freshOptions();
    const info = await opts.evaluate(async () => {
      const icon = document.querySelector('link[rel="icon"]');
      const svg = await fetch(icon.href).then((r) => (r.ok ? r.text() : ''));
      const h1 = document.querySelector('.page-header h1');
      const footer = document.querySelector('.page-footer');
      return {
        icon: svg.includes('<svg'),
        logo: document.querySelector('.page-header .page-logo svg')?.getBoundingClientRect().width ?? 0,
        logoColor: getComputedStyle(document.querySelector('.page-header .page-logo svg path') ?? document.body).fill,
        textColor: getComputedStyle(document.body).color,
        h1: h1.textContent,
        h1Size: parseFloat(getComputedStyle(h1).fontSize),
        mainSize: parseFloat(getComputedStyle(h1.querySelector('.page-title-main')).fontSize),
        suffixSize: parseFloat(getComputedStyle(h1.querySelector('.page-title-suffix')).fontSize),
        suffixBelow:
          h1.querySelector('.page-title-suffix').getBoundingClientRect().top >=
          h1.querySelector('.page-title-main').getBoundingClientRect().bottom - 1,
        plusColor: getComputedStyle(h1.querySelector('.page-title-plus')).color,
        controlsColor: getComputedStyle(h1.querySelector('.page-title-main')).color,
        h2Size: parseFloat(getComputedStyle(document.querySelector('.card h2')).fontSize),
        footer: footer.querySelector('.disclaimer').textContent.trim(),
        author: (() => {
          const p = footer.querySelector('.credits.author');
          const a = p?.querySelector('a');
          const inspiration = footer.querySelector('.credits.inspiration');
          return {
            text: p?.textContent.replace(/\s+/g, ' ').trim(),
            plusColor: getComputedStyle(p.querySelector('.page-title-plus')).color,
            href: a?.href,
            linkText: a?.textContent.trim(),
            newTab: a?.target === '_blank',
            above: p.getBoundingClientRect().bottom <= inspiration.getBoundingClientRect().top,
            sameFont: ['fontSize', 'fontFamily', 'color'].every((k) => getComputedStyle(a)[k] === getComputedStyle(inspiration.querySelector('a'))[k]),
          };
        })(),
        credit: (() => {
          const p = footer.querySelector('.credits.inspiration');
          const a = p?.querySelector('a');
          const linksBottom = footer.querySelector('.footer-links').getBoundingClientRect().bottom;
          const disclaimer = footer.querySelector('.disclaimer');
          return {
            text: p?.textContent.replace(/\s+/g, ' ').trim(),
            href: a?.href,
            newTab: a?.target === '_blank',
            between: p.getBoundingClientRect().top >= linksBottom && p.getBoundingClientRect().bottom <= disclaimer.getBoundingClientRect().top,
            sameFont: ['fontSize', 'fontFamily', 'color'].every((k) => getComputedStyle(a)[k] === getComputedStyle(disclaimer)[k]),
          };
        })(),
        links: [...footer.querySelectorAll('.footer-links a')].map((a) => ({
          href: a.href,
          text: a.textContent.trim(),
          icon: !!a.querySelector('.link-icon svg'),
          newTab: a.target === '_blank',
        })),
        footerLast: footer.getBoundingClientRect().top >= document.querySelector('main').getBoundingClientRect().bottom,
        title: document.title,
        version: (() => {
          const v = document.getElementById('page-version');
          return {
            text: v.textContent,
            grey: getComputedStyle(v).color === getComputedStyle(document.querySelector('.hint')).color,
            underName: v.getBoundingClientRect().top >= h1.getBoundingClientRect().bottom - 1,
          };
        })(),
      };
    });
    assert.ok(info.icon, 'favicon loads');
    assert.deepEqual(info.version, { text: `Version ${MANIFEST.version}`, grey: true, underName: true });
    assert.ok(info.logo >= 150, `large logo (${info.logo}px)`);
    assert.equal(info.logoColor, info.textColor, 'logo follows the text color (light and dark mode)');
    assert.equal(info.h1, 'Controls Plus for YouTube™');
    assert.ok(info.h1Size > info.h2Size * 1.5, 'heading larger than the card titles');
    assert.ok(info.mainSize >= info.suffixSize * 2, `"Controls Plus" much larger (${info.mainSize}px vs ${info.suffixSize}px)`);
    assert.equal(info.suffixSize, info.h1Size, '"for YouTube™" keeps the heading size');
    assert.ok(info.suffixBelow, '"for YouTube™" on its own line below');
    assert.equal(info.plusColor, 'rgb(255, 0, 51)', '"Plus" in the accent red');
    assert.notEqual(info.controlsColor, info.plusColor, '"Controls" in the text color');
    assert.match(info.footer, /^Not affiliated with or endorsed by YouTube or Google/);
    assert.ok(info.footerLast, 'notice below everything else');
    assert.deepEqual(info.author, {
      text: 'Controls Plus for YouTube™ by eppic',
      plusColor: 'rgb(255, 0, 51)',
      href: 'https://github.com/eppic',
      linkText: 'eppic',
      newTab: true,
      above: true,
      sameFont: true,
    });
    assert.deepEqual(info.credit, {
      text: 'Inspired by Enhancer for YouTube™ by mrfdev',
      href: 'https://addons.mozilla.org/firefox/addon/enhancer-for-youtube/',
      newTab: true,
      between: true,
      sameFont: true,
    });
    assert.deepEqual(info.links, [
      { href: 'https://eppic.github.io/controls-plus/', text: 'Website', icon: true, newTab: true },
      { href: 'https://github.com/eppic/controls-plus', text: 'Source code', icon: true, newTab: true },
    ]);
    assert.match(info.title, /^Controls Plus for YouTube™/);
    await opts.screenshot({ path: path.join(SHOTS, 'settings-header.png'), clip: { x: 0, y: 0, width: 900, height: 300 } });
  });

  await step('"reduce motion" shows "System default"', async () => {
    assert.equal(await opts.evaluate(() => document.querySelector('#reduced-motion').selectedOptions[0].textContent), 'System default');
  });

  await step('language: dropdown right of the tabs switches the settings page and the player to German and back', async () => {
    await resetSettings();
    await freshOptions();
    const info = () =>
      opts.evaluate(() => {
        const select = document.querySelector('#language');
        const tabs = [...document.querySelectorAll('.tabs a')].map((a) => a.getBoundingClientRect());
        const box = select.getBoundingClientRect();
        return {
          lang: document.documentElement.lang,
          nav: document.querySelector('[data-page-link="settings"]').textContent,
          value: select.value,
          options: [...select.options].map((o) => o.textContent),
          rightOfTabs: box.left > Math.max(...tabs.map((r) => r.right)) + 100,
          sameRow: Math.abs(box.top + box.height / 2 - (tabs[0].top + tabs[0].height / 2)) < 8,
        };
      });
    const before = await info();
    assert.equal(before.value, 'system');
    assert.deepEqual(before.options, ['System default', 'English', 'Deutsch']);
    assert.ok(before.rightOfTabs && before.sameRow, 'right of the tabs, on their row');
    assert.equal(before.nav, 'Settings');
    await opts.screenshot({ path: path.join(SHOTS, 'settings-language.png'), clip: { x: 0, y: 0, width: 900, height: 320 } });

    // Switched in place: a reload would flash.
    await opts.evaluate(() => (window.controlsplusNoReload = true));
    await opts.select('#language', 'de');
    await waitFor(async () => (await info())?.nav === 'Einstellungen', 'German settings page');
    assert.equal(await opts.evaluate(() => window.controlsplusNoReload), true, 'not reloaded');
    const de = await info();
    const deMessages = JSON.parse(fs.readFileSync(path.join(EXT, '_locales', 'de', 'messages.json'), 'utf8'));
    assert.equal(await opts.evaluate(() => document.querySelector('[data-feature="speed"] h2').textContent), deMessages.featureSpeed.message);
    assert.equal(await opts.evaluate(() => document.querySelector('#speed-step option[value="0.05"]').textContent), '0,05×');
    assert.equal(de.lang, 'de');
    assert.equal(de.value, 'de');
    assert.deepEqual(de.options, ['Systemstandard', 'English', 'Deutsch']);
    assert.equal((await stored()).ui.language, 'de');

    // The player uses it too: labels and number formats.
    await page.bringToFront();
    await speedTo(1);
    await page.mouse.move(5, 300);
    await blur();
    await press('d');
    await sleep(200);
    assert.match((await toastState()).text, /^1,1/);
    assert.match(await buttonLabel(), /^Wiedergabegeschwindigkeit/);

    await opts.select('#language', 'system');
    await waitFor(async () => (await info())?.nav === 'Settings', 'English settings page again');
    assert.equal(await opts.evaluate(() => document.querySelector('#speed-step option[value="0.05"]').textContent), '0.05×');
    await resetSettings();
  });

  await step('volume card: default and booster maximum greyed out until switched on; same modifiers as speed warn', async () => {
    await resetSettings();
    await freshOptions();
    const steps = await opts.evaluate(() => [...document.querySelectorAll('#volume-step option')].map((o) => [o.value, o.textContent]));
    assert.deepEqual(steps.filter(([v]) => ['1', '5', '25'].includes(v)), [['1', '1%'], ['5', '5%'], ['25', '25%']], 'steps with unit');
    const disabled = (sel) => opts.evaluate((s) => document.querySelector(s).closest('fieldset').disabled, sel);
    assert.equal(await disabled('#volume-default'), true);
    assert.equal(await disabled('#volume-boost-max'), true);
    assert.equal(await disabled('#speed-default'), true, 'speed: same pattern');
    await opts.click('input[data-setting="speed.clickMode"][value="fixedStay"]');
    await opts.click('input[data-setting="volume.clickMode"][value="fixed"]');
    await opts.click('input[data-setting="volume.customDefault"]');
    await opts.click('input[data-setting="volume.boost"]');
    await opts.click('input[data-setting="speed.customDefault"]');
    assert.equal(await disabled('#volume-default'), false);
    assert.equal(await disabled('#volume-boost-max'), false);
    assert.equal(await disabled('#speed-default'), false);
    const field = (sel) =>
      opts.evaluate((x) => {
        const input = document.querySelector(x);
        return { unit: input.closest('.number-field').querySelector('.unit')?.textContent, min: input.min, max: input.max, step: input.step };
      }, sel);
    assert.deepEqual(await field('#volume-default'), { unit: '%', min: '0', max: '100', step: '1' });
    assert.deepEqual(await field('#speed-default'), { unit: '×', min: '0.1', max: '16', step: '0.05' });
    assert.deepEqual(await field('#toast-duration'), { unit: 'ms', min: '300', max: '10000', step: '100' });
    const warning = (id = 'volume') => opts.evaluate((x) => !document.querySelector(`[data-modifier-conflict="${x}"]`).hidden, id);
    assert.equal(await warning(), false);
    assert.equal(await warning('speed'), false);
    await opts.click('input[data-setting="speed.wheelModifiers"][value="ctrl"]');
    await opts.click('input[data-setting="speed.wheelModifiers"][value="rightButton"]');
    assert.equal(await warning(), true, 'speed and volume both on the right button');
    assert.equal(await warning('speed'), true, 'shown under both choices');
    const caution = (id) =>
      opts.evaluate((x) => {
        const el = document.querySelector(`[data-modifier-conflict="${x}"]`);
        return { icon: !!el.querySelector('.caution-icon svg'), bg: getComputedStyle(el).backgroundColor, text: el.textContent };
      }, id);
    const volumeNotice = await caution('volume');
    assert.ok(volumeNotice.icon, 'warning triangle');
    assert.notEqual(volumeNotice.bg, 'rgba(0, 0, 0, 0)', 'yellow box');
    assert.equal(volumeNotice.text, 'Already taken by “Speed control” (takes precedence).');
    assert.equal((await caution('speed')).text, 'Also used by “Volume control” (this one takes precedence).');
    await opts.evaluate(() => document.querySelector('section[data-feature="volume"]').scrollIntoView());
    await sleep(300);
    await opts.screenshot({ path: path.join(SHOTS, 'settings-volume.png') });
    await sleep(500);
    const s = await stored();
    assert.equal(s.volume.customDefault, true);
    assert.equal(s.volume.boost, true);
    assert.equal(s.speed.customDefault, true);
    assert.equal(s.speed.clickMode, 'fixedStay');
    assert.equal(s.volume.clickMode, 'fixed');
    await resetSettings();
  });

  await step('number fields: − left and + right of the value, unit after them; a click steps and saves, holding repeats, greyed out at the limit', async () => {
    await resetSettings();
    await freshOptions();
    const layout = await opts.evaluate(() => {
      const input = document.querySelector('#toast-duration');
      const field = input.closest('.number-field');
      const [minus, plus] = field.querySelectorAll('.number-step');
      const box = (e) => e.getBoundingClientRect();
      return {
        order: minus && plus ? box(minus).right <= box(input).left && box(input).right <= box(plus).left : false,
        unitAfter: box(plus).right <= box(field.querySelector('.unit')).left,
        nativeSpinner: getComputedStyle(input).appearance,
        size: [box(plus).width, box(plus).height],
        icons: !!minus.querySelector('svg') && !!plus.querySelector('svg'),
        labels: [minus.getAttribute('aria-label'), plus.getAttribute('aria-label')],
        tab: [minus.tabIndex, plus.tabIndex],
        controls: plus.getAttribute('aria-controls'),
        every: [...document.querySelectorAll('input[type="number"]')].every((i) => i.parentElement.matches('.number-stepper')),
      };
    });
    assert.equal(layout.order, true, '[−] value [+]');
    assert.equal(layout.unitAfter, true);
    assert.equal(layout.nativeSpinner, 'textfield', 'Firefox spinner hidden');
    assert.ok(layout.size[0] >= 28 && layout.size[1] >= 28, `buttons big enough: ${layout.size}`);
    assert.equal(layout.icons, true);
    assert.deepEqual(layout.labels, ['Decrease', 'Increase']);
    assert.deepEqual(layout.tab, [-1, -1], 'arrow keys in the field instead');
    assert.equal(layout.controls, 'toast-duration');
    assert.equal(layout.every, true, 'every number field');
    const center = (sel) =>
      opts.evaluate((x) => {
        const r = document.querySelector(x).getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, sel);
    const value = () => opts.evaluate(() => Number(document.querySelector('#toast-duration').value));
    await opts.evaluate(() => document.querySelector('#toast-duration').scrollIntoView({ block: 'center' }));
    await sleep(300);
    const start = await value();
    const plus = await center('#toast-duration ~ .number-step');
    await opts.mouse.click(plus.x, plus.y);
    assert.equal(await value(), start + 100, 'one step');
    await sleep(500);
    assert.equal((await stored()).ui?.toastDuration, start + 100, 'saved');
    // Holding the minus button repeats down to the minimum, which greys it out.
    const minus = await opts.evaluate(() => {
      const r = document.querySelector('#toast-duration').previousElementSibling.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await opts.mouse.move(minus.x, minus.y);
    await opts.mouse.down();
    await sleep(1200);
    const during = await value();
    assert.ok(during < start, `repeats while held: ${during}`);
    await sleep(1500);
    await opts.mouse.up();
    assert.equal(await value(), 300, 'stops at the minimum');
    assert.equal(await opts.evaluate(() => document.querySelector('#toast-duration').previousElementSibling.disabled), true);
    await sleep(500);
    assert.equal((await stored()).ui?.toastDuration, 300, 'saved on release');
    // Keyboard in the field still works.
    await opts.click('#toast-duration');
    await opts.keyboard.press('ArrowUp');
    assert.equal(await value(), 400);
    assert.equal(await opts.evaluate(() => document.querySelector('#toast-duration').previousElementSibling.disabled), false);
    const cardHandle = await opts.evaluateHandle(() => document.querySelector('#toast-duration').closest('.card'));
    await cardHandle.screenshot({ path: path.join(SHOTS, 'settings-number-fields.png') });
    await resetSettings();
  });

  await step('settings page: block scrolling in fullscreen is the last row of the Input card, off by default', async () => {
    await freshOptions('');
    const row = await opts.evaluate(() => {
      const input = document.querySelector('input[data-setting="input.blockFullscreenScroll"]');
      const r = input.closest('.row');
      const c = r.closest('.card');
      return {
        card: c.querySelector('h2').textContent,
        last: c.lastElementChild === r,
        checked: input.checked,
        hint: r.querySelector('.hint').textContent,
      };
    });
    assert.ok(row.hint.includes('mouse wheel'), 'says how it works');
    delete row.hint;
    assert.deepEqual(row, { card: 'Input', last: true, checked: false });
    await opts.click('input[data-setting="input.blockFullscreenScroll"]');
    await sleep(500);
    assert.equal((await stored()).input?.blockFullscreenScroll, true, 'saved under input');
    await resetSettings();
  });

  await step('settings page: the Advanced card right below Display (Shorts, Stable Volume, filling theater mode, SponsorBlock), only theater mode on by default; tucking the top bar greyed out without it', async () => {
    await freshOptions('');
    const card = await opts.evaluate(() => {
      const c = document.querySelector('input[data-setting="shorts.openAsVideos"]').closest('.card');
      const on = (x) => c.querySelector(`input[data-setting="${x}"]`).checked;
      return {
        title: c.querySelector('h2').textContent,
        icon: !!c.querySelector('.card-icon svg'),
        after: c.previousElementSibling.querySelector('h2').textContent,
        page: c.closest('[data-page]').dataset.page,
        options: [on('shorts.openAsVideos'), on('shorts.loop'), on('player.stableVolumeOff'), on('player.fillTheater'), on('player.fillTheaterTuckMasthead'), on('sponsorBlock.compactButton')],
      };
    });
    assert.deepEqual(card, { title: 'Advanced', icon: true, after: 'Display', page: 'settings', options: [false, false, false, true, true, false] });
    const tuckDisabled = () => opts.evaluate(() => document.querySelector('input[data-setting="player.fillTheaterTuckMasthead"]').closest('fieldset').disabled);
    assert.equal(await tuckDisabled(), false, 'tucking available');
    await opts.click('input[data-setting="player.fillTheater"]');
    await sleep(300);
    assert.equal(await tuckDisabled(), true, 'tucking greyed out without filling');
    assert.equal((await stored()).player.fillTheater, false);
    await resetSettings();
    await freshOptions('');
    await opts.click('input[data-setting="shorts.openAsVideos"]');
    await sleep(500);
    const cardHandle = await opts.evaluateHandle(() => document.querySelector('input[data-setting="shorts.openAsVideos"]').closest('.card'));
    await cardHandle.screenshot({ path: path.join(SHOTS, 'settings-advanced.png') });
    const { shorts } = await stored();
    assert.deepEqual(shorts, { openAsVideos: true, loop: false });
    await resetSettings();
  });

  await step('changes in the settings form apply live in the YouTube tab', async () => {
    await freshOptions('');
    await opts.click('input[data-setting="speed.wheelModifiers"][value="ctrl"]');
    await opts.click('input[data-setting="speed.wheelModifiers"][value="shift"]');
    await opts.select('#reduced-motion', 'on');
    await opts.focus('#toast-duration');
    await opts.keyboard.down('Control');
    await opts.keyboard.press('a');
    await opts.keyboard.up('Control');
    await opts.keyboard.type('3000');
    await opts.keyboard.press('Tab');
    await sleep(500);
    await page.bringToFront();
    const before = await rate();
    assert.equal(await wheelEvent('#movie_player video', { ctrlKey: true }), true, 'Ctrl no longer used');
    assert.equal(await wheelEvent('#movie_player video', { shiftKey: true }), false, 'Shift used');
    await sleep(200);
    assert.equal(await rate(), Math.round((before + 0.1) * 100) / 100);
    assert.ok(await page.evaluate(() => document.querySelector('.controlsplus-speed-button').classList.contains('controlsplus-reduced-motion')));
    // Toast duration of 3 s.
    await page.mouse.move(5, 300);
    await blur();
    await press('d');
    await sleep(2300);
    assert.equal((await toastState()).visible, true, 'toast still visible after 2.5 s');
    await sleep(1000);
    assert.equal((await toastState()).visible, false, 'toast gone after 3.5 s');
    await resetSettings();
    await press('d');
    await sleep(1500);
    assert.equal((await toastState()).visible, false, 'default: gone after 1.2 s');
  });

  await step('settings page: a small grey reset icon after the name of a changed setting puts it back; not on the theme and hotkeys pages', async () => {
    await resetSettings();
    await freshOptions('');
    const markers = () =>
      opts.evaluate(() => {
        const visible = [...document.querySelectorAll('.reset-setting')].filter((m) => !m.hidden);
        return {
          all: document.querySelectorAll('[data-page="settings"] .reset-setting').length,
          elsewhere: document.querySelectorAll('[data-page="theme"] .reset-setting, [data-page="hotkeys"] .reset-setting, .page-nav .reset-setting').length,
          visible: visible.map((m) => m.dataset.resetSetting),
        };
      });
    const fresh = await markers();
    assert.ok(fresh.all > 25, `a marker per setting (${fresh.all})`);
    assert.equal(fresh.elsewhere, 0);
    assert.deepEqual(fresh.visible, [], 'nothing changed: no marker');

    // Showing a marker moves nothing: it is taller than the name, but stays out of the line height.
    const layout = () =>
      opts.evaluate(() =>
        [...document.querySelectorAll('section[data-feature="speed"] *:not(.reset-setting, .reset-setting *)')]
          .map((e) => Math.round(e.getBoundingClientRect().top * 10) / 10)
          .join(),
      );
    const headerHeight = () => opts.evaluate(() => document.querySelector('section[data-feature="speed"] .card-header').getBoundingClientRect().height);
    const layoutBefore = await layout();
    const headerBefore = await headerHeight();
    await opts.click('input[data-setting="speed.resetOnPlay"]');
    await sleep(300);
    assert.equal(await layout(), layoutBefore, 'a marker appearing moves no content of the card');

    await opts.select('#speed-step', '0.25');
    await opts.click('input[data-setting="speed.wheelModifiers"][value="shift"]');
    await sleep(300);
    assert.deepEqual((await markers()).visible, ['speed.step', 'speed.resetOnPlay', 'speed.wheelModifiers']);
    const look = await opts.evaluate(() => {
      const m = document.querySelector('[data-reset-setting="speed.resetOnPlay"]');
      const name = m.previousElementSibling;
      const mr = m.getBoundingClientRect();
      const nr = name.getBoundingClientRect();
      const experimental = document.createElement('span');
      experimental.className = 'experimental';
      document.body.append(experimental);
      const grey = getComputedStyle(experimental).color;
      experimental.remove();
      return {
        name: name.textContent,
        title: m.title,
        gap: Math.round(mr.left - nr.right),
        height: mr.height,
        centered: Math.abs(mr.top + mr.height / 2 - (nr.top + nr.height / 2)) <= 2,
        sameGrey: getComputedStyle(m).color === grey,
        modifiersTitle: document.querySelector('[data-reset-setting="speed.wheelModifiers"]').title,
        stepTitle: document.querySelector('[data-reset-setting="speed.step"]').title,
      };
    });
    assert.deepEqual(look, {
      name: 'Reset to default speed when resuming a paused video',
      title: 'Reset to default (Off)',
      gap: 4,
      height: 20,
      centered: true,
      sameGrey: true,
      modifiersTitle: 'Reset to default (Ctrl)',
      stepTitle: 'Reset to default (0.1×)',
    });

    // Feature switched off: its marker sits right after the title and is not greyed out like the card.
    await opts.click('input[data-setting="speed.enabled"]');
    await sleep(300);
    const header = await opts.evaluate(() => {
      const m = document.querySelector('[data-reset-setting="speed.enabled"]');
      const h2 = m.previousElementSibling;
      let opacity = 1;
      for (let e = m; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
      return { hidden: m.hidden, after: h2.tagName, gap: Math.round(m.getBoundingClientRect().left - h2.getBoundingClientRect().right), opacity };
    });
    assert.deepEqual(header, { hidden: false, after: 'H2', gap: 4, opacity: 1 });
    assert.equal(await headerHeight(), headerBefore, 'the marker in the card header does not make it taller');
    const cardHandle = await opts.evaluateHandle(() => document.querySelector('section[data-feature="speed"]'));
    await cardHandle.screenshot({ path: path.join(SHOTS, 'settings-reset-markers.png') });
    // Greyed out with the card: a click does nothing.
    await opts.click('[data-reset-setting="speed.resetOnPlay"]').catch(() => {});
    await sleep(300);
    assert.equal((await stored()).speed.resetOnPlay, true);

    await opts.click('[data-reset-setting="speed.enabled"]');
    await opts.click('[data-reset-setting="speed.resetOnPlay"]');
    await opts.click('[data-reset-setting="speed.wheelModifiers"]');
    await sleep(500);
    const { speed } = await stored();
    assert.equal(speed.enabled, true);
    assert.equal(speed.resetOnPlay, false, 'reset, and the click did not toggle the switch of the row');
    assert.deepEqual(speed.wheelModifiers, ['ctrl']);
    assert.equal(speed.step, 0.25, 'other settings stay');
    assert.equal(await opts.evaluate(() => document.querySelector('input[data-setting="speed.resetOnPlay"]').checked), false);
    assert.deepEqual((await markers()).visible, ['speed.step']);
    // Keyboard: Tab reaches it, Enter resets.
    await opts.focus('[data-reset-setting="speed.step"]');
    await opts.keyboard.press('Enter');
    await sleep(500);
    assert.equal((await stored()).speed.step, 0.1);
    assert.deepEqual((await markers()).visible, []);
    await resetSettings();
  });

  // ---- Hotkeys page ----
  const row = (id) => `.hotkey-row[data-hotkey-id="${id}"]`;
  const pressAltW = async (p) => {
    await p.keyboard.down('Alt');
    await p.keyboard.press('w');
    await p.keyboard.up('Alt');
  };

  const keyOf = (id) => opts.evaluate((r) => document.querySelector(`${r} .hotkey-key`).textContent, row(id));
  /** Clicks the key of a row on the settings page and presses `key` (puppeteer key name). */
  const setKeyOnPage = async (id, key) => {
    await opts.click(`${row(id)} .hotkey-key`);
    await opts.keyboard.press(key);
    await sleep(300);
  };

  await step('hotkeys page: Controls Plus and YouTube, every action listed, no power buttons, reset only after a change', async () => {
    await resetSettings();
    await freshOptions('#hotkeys');
    const info = await opts.evaluate(() => ({
      custom: !!document.querySelector('#hotkeys-custom, #hotkey-add'),
      ours: [...document.querySelectorAll('#hotkeys-controls-plus .hotkey-key')].map((k) => k.textContent),
      youtube: document.querySelectorAll('#hotkeys-youtube .hotkey-row').length,
      youtubeArrows: ['up', 'down'].map((d) => document.querySelector(`[data-hotkey-id="youtube.${d}"] .hotkey-key`).textContent),
      youtubeExtra: ['v', 'o', 'w', 'ctrl-left', 'ctrl-right'].map((id) => document.querySelector(`[data-hotkey-id="youtube.${id}"] .hotkey-key`).textContent),
      replaceHints: ['volume.increase', 'volume.decrease', 'youtube.up', 'youtube.down'].map((id) => document.querySelector(`[data-hotkey-id="${id}"] .hotkey-hint`)?.textContent),
      power: document.querySelectorAll('.hotkey-row .power').length,
      clear: document.querySelectorAll('.hotkey-row .clear').length,
      keys: [...document.querySelectorAll('.hotkey-key')].filter((k) => !k.classList.contains('unset')).length,
      resetVisible: [...document.querySelectorAll('.hotkey-row .reset')].filter((b) => getComputedStyle(b).visibility !== 'hidden').length,
    }));
    assert.equal(info.custom, false, 'no "Your hotkeys" section');
    assert.deepEqual(info.ours, ['D', 'S', 'R', 'No key', '↑', '↓', ...Array(4).fill('No key'), 'N', 'B', 'G', 'No key']);
    assert.deepEqual(info.youtubeArrows, ['No key', 'No key'], 'YouTube\'s ↑ and ↓ are ours');
    assert.deepEqual(info.youtubeExtra, ['V', 'O', 'W', 'Ctrl+←', 'Ctrl+→'], 'grid, caption opacity and chapters on YouTube\'s keys');
    assert.deepEqual(info.replaceHints, [
      ...Array(2).fill('Replaces the YouTube hotkey, same functionality.'),
      ...Array(2).fill('Replaced by Controls Plus.'),
    ]);
    assert.ok(info.youtube > 30, 'each digit has its own row');
    assert.equal(info.power, 0);
    assert.equal(info.clear, info.keys, '× on every key');
    assert.equal(info.resetVisible, 0);
    await opts.screenshot({ path: path.join(SHOTS, 'hotkeys-page.png') });
  });

  await step('giving an action a key: Escape cancels, saved and working right away', async () => {
    await resetSettings();
    await freshOptions('#hotkeys');
    await opts.click(`${row('speed.toggle')} .hotkey-key`);
    assert.equal(await keyOf('speed.toggle'), 'Press a key…');
    await opts.keyboard.press('Escape');
    assert.equal(await keyOf('speed.toggle'), 'R', 'Escape cancels');
    await opts.click(`${row('speed.toggle')} .hotkey-key`);
    await pressAltW(opts);
    await sleep(300);
    assert.equal(await keyOf('speed.toggle'), 'Alt+W');
    assert.deepEqual((await stored()).hotkeys, { keys: { 'speed.toggle': hotkey('w', { alt: true }) } });
    assert.equal(await opts.evaluate((r) => getComputedStyle(document.querySelector(`${r} .reset`)).visibility, row('speed.toggle')), 'visible');

    await page.bringToFront();
    await speedTo(1.5);
    await blur();
    await pressAltW(page);
    await sleep(200);
    assert.equal(await rate(), 1, 'Alt+W toggles');
    await press('r');
    assert.equal(await rate(), 1, 'R no longer does');
    await resetSettings();
  });

  await step('YouTube\'s K for an action: taken (notice jumps), reset on YouTube\'s shortcut takes K back', async () => {
    await resetSettings();
    await freshOptions('#hotkeys', { width: 900, height: 600 });
    await setKeyOnPage('speed.toggle', 'k');
    assert.deepEqual((await stored()).hotkeys, { keys: { 'speed.toggle': hotkey('k'), 'youtube.k': null } });
    const note = (r) => opts.evaluate((sel) => document.querySelector(`${sel} .hotkey-note`)?.textContent ?? null, r);
    assert.equal(await keyOf('youtube.k'), 'No key');
    assert.equal(await note(row('youtube.k')), null);
    assert.equal(await note(row('speed.toggle')), 'Taken from YouTube\'s “Play / pause”, which now has no key');

    const inView = (r) =>
      opts.evaluate((sel) => {
        const el = document.querySelector(sel);
        const box = el.getBoundingClientRect();
        return { visible: box.top >= 0 && box.bottom <= innerHeight, flash: el.classList.contains('flash') };
      }, r);
    assert.equal((await inView(row('youtube.k'))).visible, false, 'YouTube\'s K starts out of view');
    await opts.click(`${row('speed.toggle')} .hotkey-note`);
    await sleep(800);
    assert.deepEqual(await inView(row('youtube.k')), { visible: true, flash: true });
    await opts.screenshot({ path: path.join(SHOTS, 'hotkeys-taken.png') });
    await sleep(1500);
    assert.equal((await inView(row('youtube.k'))).flash, false, 'the highlight goes away');

    // K toggles the speed, YouTube does not pause.
    await page.bringToFront();
    await speedTo(1.5);
    await play();
    await sleep(300);
    await blur();
    await press('k');
    assert.equal(await rate(), 1);
    assert.equal(await paused(), false, 'YouTube did not pause');

    await freshOptions('#hotkeys');
    await opts.click(`${row('youtube.k')} .reset`);
    await sleep(300);
    assert.deepEqual((await stored()).hotkeys, { keys: { 'speed.toggle': null } });
    assert.equal(await keyOf('youtube.k'), 'K');
    assert.equal(await keyOf('speed.toggle'), 'No key');
    assert.equal(await note(row('youtube.k')), 'Taken from “Toggle normal speed”, which now has no key');
    await page.bringToFront();
    await blur();
    await press('k');
    assert.equal(await paused(), true, 'YouTube has K again');
    await play();
    await resetSettings();
  });

  await step('YouTube shortcuts on other keys: the new key does it, YouTube\'s own key nothing; J and L swapped', async () => {
    await resetSettings();
    await changeSettings((s, k) => (s.hotkeys = { keys: k }), {
      'youtube.k': hotkey('p'),
      'youtube.greater': hotkey('h'),
      'youtube.up': hotkey('u'),
      'youtube.j': hotkey('l'),
      'youtube.l': hotkey('j'),
    });
    await page.bringToFront();
    await speedTo(1);
    await play();
    await sleep(300);
    await blur();
    await press('k');
    assert.equal(await paused(), false, 'K does nothing');
    await press('p');
    assert.equal(await paused(), true, 'P pauses');
    await press('p');
    assert.equal(await paused(), false, 'P plays');

    // YouTube's speed change, accepted by our speed control as the user's.
    await press('h');
    await sleep(500);
    assert.equal(await rate(), 1.25, 'H is YouTube\'s >');

    // Arrow keys only work in the player: the key is pressed there.
    await setYtVolume(50);
    await blur();
    await press('u');
    assert.equal(await volume(), 55, 'U is YouTube\'s ↑');

    // Swapped: L goes back 10 s, J forward.
    await video((v) => (v.currentTime = 15));
    await sleep(300);
    await press('l');
    const back = await video((v) => v.currentTime);
    assert.ok(back < 10, `L went back (${back})`);
    await press('j');
    const forward = await video((v) => v.currentTime);
    assert.ok(forward > back + 5, `J went forward (${forward})`);
    await speedTo(1);
    await resetSettings();
  });

  await step('YouTube\'s Ctrl + → on another key: that key sends Ctrl + → to YouTube; Ctrl + → itself, also its keyup, does not reach YouTube', async () => {
    await resetSettings();
    await changeSettings((s, k) => (s.hotkeys = { keys: k }), { 'youtube.ctrl-right': hotkey('x') });
    await page.bringToFront();
    // What reaches YouTube's listeners on the page (ours run before them, on window).
    await page.evaluate(() => {
      window.__arrowRight = [];
      for (const type of ['keydown', 'keyup'])
        document.addEventListener(type, (e) => e.key === 'ArrowRight' && window.__arrowRight.push(`${e.type}${e.ctrlKey ? ' ctrl' : ''}`));
    });
    const seen = () => page.evaluate(() => window.__arrowRight.splice(0));
    await blur();
    await press('x');
    assert.deepEqual(await seen(), ['keydown ctrl', 'keyup ctrl'], 'X sends Ctrl + →');
    await page.evaluate(() => document.querySelector('#movie_player').focus());
    await page.keyboard.down('Control');
    await press('ArrowRight');
    await page.keyboard.up('Control');
    assert.deepEqual(await seen(), [], 'Ctrl + → kept from YouTube');
    await press('ArrowRight');
    assert.deepEqual(await seen(), ['keydown', 'keyup'], '→ alone still YouTube\'s');
    await blur();
    await resetSettings();
  });

  await step('× removes a key: YouTube ignores K, D does nothing; reset brings them back', async () => {
    await resetSettings();
    await freshOptions('#hotkeys');
    // Each click re-renders the rows once it is saved: wait before the next one.
    await opts.click(`${row('youtube.k')} .clear`);
    await sleep(300);
    await opts.click(`${row('speed.increase')} .clear`);
    await sleep(300);
    assert.deepEqual((await stored()).hotkeys, { keys: { 'youtube.k': null, 'speed.increase': null } });
    assert.equal(await keyOf('youtube.k'), 'No key');
    assert.equal(await opts.evaluate((r) => !!document.querySelector(`${r} .clear`), row('youtube.k')), false, 'no × without a key');

    await page.bringToFront();
    await speedTo(1);
    await play();
    await sleep(300);
    await blur();
    await press('k');
    assert.equal(await paused(), false, 'YouTube ignores K');
    await press('d');
    assert.equal(await rate(), 1, 'D does nothing');

    await freshOptions('#hotkeys');
    await opts.click(`${row('youtube.k')} .reset`);
    await sleep(300);
    await opts.click(`${row('speed.increase')} .reset`);
    await sleep(300);
    assert.deepEqual((await stored()).hotkeys, { keys: {} });
    await page.bringToFront();
    await blur();
    await press('d');
    assert.equal(await rate(), 1.1, 'D works again');
    await press('k');
    assert.equal(await paused(), true, 'K pauses again');
    await play();
    await speedTo(1);
    await resetSettings();
  });

  await step('export downloads a JSON file', async () => {
    await freshOptions('');
    await opts.click('#backup-export');
    let file;
    await waitFor(() => (file = fs.readdirSync(DOWNLOADS).find((f) => /^controls-plus-settings-.*\.json$/.test(f))), 'download');
    await sleep(300);
    const data = JSON.parse(fs.readFileSync(path.join(DOWNLOADS, file), 'utf8'));
    assert.equal(data.format, 'controlsplus-settings');
    assert.deepEqual(data.settings.hotkeys, (await stored()).hotkeys ?? { keys: {} }, 'current settings');
  });

  await step('import applies settings; a broken file shows an error', async () => {
    await freshOptions('');
    const status = () => opts.evaluate(() => document.querySelector('#backup-status').textContent);
    // Choosing a file: WebDriver BiDi can't set files on extension pages, so hand the input a File directly.
    const choose = (content) =>
      opts.evaluate((c) => {
        const input = document.querySelector('#backup-file');
        const dt = new DataTransfer();
        dt.items.add(new File([c], 'settings.json', { type: 'application/json' }));
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
      }, content);
    await choose(JSON.stringify({ format: 'controlsplus-settings', version: 1, settings: { speed: { step: 0.5 } } }));
    await sleep(500);
    assert.equal(await status(), 'Settings imported.');
    assert.equal((await stored()).speed.step, 0.5);
    assert.equal(await opts.evaluate(() => document.querySelector('#speed-step').value), '0.5', 'form updated');
    await choose('{ "format": "controlsplus-settings", broken');
    await sleep(500);
    assert.equal(await status(), 'This file is not a valid settings export.');
    assert.equal((await stored()).speed.step, 0.5, 'unchanged');
  });

  await step('"reset all settings" asks first, in the button', async () => {
    await freshOptions('');
    const button = () => opts.evaluate(() => document.querySelector('#backup-reset').textContent);
    await opts.click('#backup-reset');
    await sleep(500);
    assert.equal(await button(), 'Really reset everything?', 'asked');
    assert.equal((await stored()).speed.step, 0.5, 'not yet');
    await opts.keyboard.press('Escape');
    assert.equal(await button(), 'Reset all settings', 'cancelled');
    await opts.click('#backup-reset');
    await opts.click('#backup-reset');
    await sleep(500);
    const s = await stored();
    assert.equal(s.speed.step, 0.1, 'reset');
    assert.deepEqual(s.hotkeys, { keys: {} });
    assert.equal(await opts.evaluate(() => document.querySelector('#speed-step').value), '0.1', 'form updated');
  });

  // ---- Popup quick controls. The test opens the popup as a tab of its own: `?tab=` names the YouTube tab. ----
  const youTubeTabId = () =>
    settingsTab.evaluate(
      `browser.tabs.query({ url: '*://www.youtube.com/*' }).then((t) => (t.find((x) => x.url === ${JSON.stringify(page.url())}) ?? t[0])?.id)`,
    );
  /** Opens the popup for the YouTube tab (or for `tab`) and waits for its first answer. */
  const openPopup = async (tab) => {
    const p = await extPage(`popup.html?tab=${tab ?? (await youTubeTabId())}`, { width: 340, height: 340 });
    await p.waitForSelector('#sections .card');
    await waitFor(async () => {
      const st = await popupState(p);
      return st.noVideo || st.severalPlayers || st.speed.value !== '–' || st.volume.value !== '–';
    }, 'popup state');
    return p;
  };
  /** What the popup shows, per card. */
  const popupState = (p) =>
    p.evaluate(() => {
      const card = (c) => ({
        hidden: c.hidden,
        disabled: c.querySelector('fieldset').disabled,
        value: c.querySelector('.stepper-value').textContent,
        canDown: !c.querySelector('.stepper-remove').disabled,
        canUp: !c.querySelector('.stepper-add').disabled,
        needle: c.querySelector('.card-icon').style.getPropertyValue('--controlsplus-needle-angle'),
        mono: c.querySelector('.text-switch')?.getAttribute('aria-checked') ?? null,
        boost: c.querySelector('.boost-chip')?.getAttribute('aria-pressed') ?? null,
      });
      return {
        noVideo: !document.getElementById('no-video').hidden,
        severalPlayers: !document.getElementById('several-players').hidden,
        speed: card(document.querySelector('[data-feature="speed"]')),
        volume: card(document.querySelector('[data-feature="volume"]')),
      };
    });
  const popupClick = async (p, sel) => {
    await p.click(sel);
    await sleep(400);
  };
  const closePopup = async (p) => {
    await p.close();
    await page.bringToFront();
  };

  await step('popup: quick controls for the video in the tab, cards like the settings page, no on/off switches', async () => {
    await resetSettings();
    await setYtVolume(100);
    const p = await openPopup();
    const st = await popupState(p);
    assert.equal(st.noVideo, false);
    assert.equal(st.speed.disabled || st.volume.disabled, false);
    assert.equal(st.volume.value, '100%');
    assert.equal(await p.$('input.switch'), null, 'no on/off switches');
    assert.equal(await p.$('.page-logo'), null, 'no control guy');
    await p.screenshot({ path: path.join(SHOTS, 'popup.png') });
    await closePopup(p);
  });

  await step('popup: without a video every control is greyed out, the settings button works', async () => {
    // The popup's own tab has no video.
    const p = await extPage('popup.html', { width: 340, height: 340 });
    await p.waitForSelector('#sections .card');
    await waitFor(async () => (await popupState(p)).noVideo, 'no-video hint');
    const st = await popupState(p);
    assert.equal(st.speed.disabled && st.volume.disabled, true, 'cards greyed out');
    assert.equal(await p.evaluate(() => document.getElementById('open-settings').disabled), false);
    await p.screenshot({ path: path.join(SHOTS, 'popup-no-video.png') });
    await closePopup(p);
  });

  await step('popup: speed − / + / click on the value / wheel over the gauge change the speed of the video', async () => {
    await resetSettings();
    const p = await openPopup();
    const SPEED = '[data-feature="speed"]';
    if ((await rate()) !== 1) await popupClick(p, `${SPEED} .stepper-value`);
    assert.equal(await rate(), 1);
    await popupClick(p, `${SPEED} .stepper-add`);
    assert.equal(await rate(), 1.1);
    assert.equal((await popupState(p)).speed.value, '1.1×');
    await popupClick(p, `${SPEED} .stepper-remove`);
    assert.equal(await rate(), 1);
    for (let i = 0; i < 2; i++) {
      await p.evaluate((sel) =>
        document.querySelector(sel).dispatchEvent(new WheelEvent('wheel', { deltaY: -3, deltaMode: 1, bubbles: true, cancelable: true })),
      `${SPEED} .card-icon`);
    }
    await sleep(400);
    assert.equal(await rate(), 1.2, 'wheel over the gauge, no modifier');
    const st = await popupState(p);
    assert.equal(st.speed.value, '1.2×');
    assert.notEqual(st.speed.needle, '0deg', 'needle follows');
    await popupClick(p, `${SPEED} .stepper-value`);
    assert.equal(await rate(), 1, 'click on the value toggles to 1×');
    await popupClick(p, `${SPEED} .stepper-value`);
    assert.equal(await rate(), 1.2, 'and back');
    await popupClick(p, `${SPEED} .stepper-value`);
    await closePopup(p);
  });

  await step('popup: volume − / +, + greyed out at 100% until the booster button is on (saved globally)', async () => {
    await resetSettings();
    await setYtVolume(90);
    const p = await openPopup();
    const VOL = '[data-feature="volume"]';
    assert.equal((await popupState(p)).volume.value, '90%');
    await popupClick(p, `${VOL} .stepper-add`);
    await popupClick(p, `${VOL} .stepper-add`);
    assert.equal(await volume(), 100);
    let st = await popupState(p);
    assert.deepEqual([st.volume.value, st.volume.canUp, st.volume.boost], ['100%', false, 'false']);
    await popupClick(p, `${VOL} .boost-chip`);
    assert.equal((await stored()).volume.boost, true, 'booster saved in the settings');
    await waitFor(async () => (await popupState(p)).volume.canUp, '+ enabled with the booster');
    await popupClick(p, `${VOL} .stepper-add`);
    assert.equal((await popupState(p)).volume.value, '105%');
    await waitFor(async () => (await badges()).boost, 'boost badge');
    await popupClick(p, `${VOL} .boost-chip`);
    assert.equal((await stored()).volume.boost, false);
    await waitFor(async () => (await popupState(p)).volume.value === '100%', 'back to 100% without the booster');
    st = await popupState(p);
    assert.deepEqual([st.volume.canUp, st.volume.boost], [false, 'false']);
    await popupClick(p, `${VOL} .stepper-remove`);
    assert.equal(await volume(), 95);
    await popupClick(p, `${VOL} .stepper-value`);
    assert.equal(await volume(), 100, 'click on the value toggles to 100%');
    await closePopup(p);
    await resetSettings();
  });

  await step('popup: MONO/STEREO switch puts the video into mono and back', async () => {
    await resetSettings();
    const p = await openPopup();
    const SWITCH = '[data-feature="volume"] .text-switch';
    assert.equal(await p.evaluate((s) => document.querySelector(s).textContent, SWITCH), 'STEREO');
    await popupClick(p, SWITCH);
    await waitFor(async () => (await badges()).mono, 'MONO badge in the player');
    assert.equal((await popupState(p)).volume.mono, 'true');
    assert.equal(await p.evaluate((s) => document.querySelector(s).textContent, SWITCH), 'MONO');
    await p.screenshot({ path: path.join(SHOTS, 'popup-mono.png') });
    await popupClick(p, SWITCH);
    await waitFor(async () => !(await badges()).mono, 'stereo again');
    assert.equal((await popupState(p)).volume.mono, 'false');
    await closePopup(p);
  });

  await step('popup: MONO/STEREO is greyed out until the video played once (no interaction with the page before)', async () => {
    // Firefox allows Web Audio only after the user interacted with the page; a click in the popup doesn't count.
    // Puppeteer's evaluate counts as interaction, so the YouTube page is only looked at through the popup until it played.
    const b2 = await launch({ 'media.autoplay.default': 1 });
    try {
      if (!ublockDisabled()) await b2.installExtension(await ensureUblock());
      await b2.installExtension(EXT);
      const ext = await b2.newPage();
      await ext.goto(BASE + 'options.html', { timeout: 3000 }).catch(() => {});
      const cookiePage = await b2.newPage();
      await cookiePage.goto('https://www.youtube.com/robots.txt');
      if (!ublockDisabled()) await sleep(5000);
      await cookiePage.setCookie({ name: 'SOCS', value: 'CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg', domain: '.youtube.com' });
      await cookiePage.close();
      const tab = await ext.evaluate(`browser.tabs.create({ url: ${JSON.stringify(VIDEO)} }).then((t) => t.id)`);
      const SWITCH = '[data-feature="volume"] .text-switch';
      const pop = await b2.newPage();
      await pop.setViewport({ width: 340, height: 340 });
      const openPop = async () => {
        for (let i = 0; i < 30; i++) {
          await pop.goto(`${BASE}popup.html?tab=${tab}`, { timeout: 3000 }).catch(() => {});
          await sleep(1000);
          if (await pop.evaluate(() => !!document.querySelector('[data-feature="volume"] fieldset:not(:disabled)')).catch(() => false)) return;
        }
        throw new Error('popup never controlled the video');
      };
      const switchState = () =>
        pop.evaluate((s) => {
          const b = document.querySelector(s);
          return { disabled: b.disabled, title: b.title };
        }, SWITCH);
      await openPop();
      assert.deepEqual(await switchState(), { disabled: true, title: 'Available once the video has played' });
      await pop.screenshot({ path: path.join(SHOTS, 'popup-mono-unavailable.png') });

      // The user starts the video.
      const yt = (await b2.pages()).find((x) => x.url().startsWith(VIDEO));
      assert.equal(await yt.evaluate(() => document.querySelector('#movie_player video').paused), true, 'video not started');
      await yt.bringToFront();
      // Not started, the video element isn't laid out yet: click the middle of the player.
      const play = await yt.evaluate(() => {
        const r = document.querySelector('#movie_player').getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      await yt.mouse.click(play.x, play.y);
      await yt.waitForFunction(() => !document.querySelector('#movie_player video').paused, { timeout: 5000 });

      await openPop();
      assert.equal((await switchState()).disabled, false, 'mono available once the video played');
      await pop.click(SWITCH);
      await sleep(500);
      assert.equal(await pop.evaluate((s) => document.querySelector(s).getAttribute('aria-checked'), SWITCH), 'true');
      assert.equal(await yt.evaluate(() => !!document.querySelector('#movie_player .controlsplus-badge--mono.controlsplus-badge--on')), true, 'mono applied');
    } finally {
      await b2.close().catch(() => {});
    }
  });

  await step('popup: a feature switched off in the settings is hidden, live', async () => {
    await resetSettings();
    const p = await openPopup();
    await changeSettings((s) => {
      s.speed = { enabled: false };
    });
    await waitFor(async () => (await popupState(p)).speed.hidden, 'speed card hidden');
    assert.equal((await popupState(p)).volume.hidden, false);
    await resetSettings();
    await waitFor(async () => {
      const st = await popupState(p);
      return !st.speed.hidden && !st.speed.disabled;
    }, 'speed card back and usable');
    await closePopup(p);
  });

  await step('"Open settings" in the popup opens the settings page', async () => {
    const pop = await extPage('popup.html', { width: 340, height: 340 });
    await pop.waitForSelector('#open-settings');
    assert.ok(await pop.$('#open-settings .button-icon svg'), 'gear icon in the button');
    assert.equal(await visibleOptions(), false);
    await pop.click('#open-settings');
    await waitFor(visibleOptions, 'settings tab');
    await page.bringToFront();
  });

  block('quality control');
  // A video with several qualities: the default test video has only 240p and 144p.
  const QUALITY_VIDEO = `https://www.youtube.com/watch?v=${process.env.QUALITY_VIDEO || 'FZrLLqBEsoM'}`;
  /** The visible player's quality: what it was told to play, what it plays, what it offers. */
  const qualityOf = (p = page) =>
    p.evaluate(() => {
      const player = [...document.querySelectorAll('.html5-video-player')].find((x) => x.getClientRects().length);
      return { preferred: player.getPreferredQuality(), playing: player.getPlaybackQuality(), levels: player.getAvailableQualityLevels() };
    });
  const waitForQuality = (q, what, p = page, timeout = 8000) =>
    waitFor(async () => (await qualityOf(p)).preferred === q, `${what} (${q})`, timeout).catch(async (err) => {
      console.log('     DEBUG', JSON.stringify(await qualityOf(p)));
      throw err;
    });
  /** Sets the quality like YouTube does on its own, e.g. after an ad. */
  const setYtQuality = (q, p = page) =>
    p.evaluate((x) => [...document.querySelectorAll('.html5-video-player')].find((y) => y.getClientRects().length).setPlaybackQualityRange(x, x), q);
  const openQualityVideo = async (url = QUALITY_VIDEO) => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#movie_player')?.getAvailableQualityLevels?.().length > 2, { timeout: 30000 });
    // Loop it, so it neither ends nor autoplays the next one.
    await page.evaluate(() => {
      const v = document.querySelector('#movie_player video');
      v.loop = true;
      v.play().catch(() => {});
    });
  };
  const toastTexts = (p = page) =>
    p.evaluate(() => [...document.querySelectorAll('.controlsplus-toast')].filter((t) => !t.hidden).map((t) => t.querySelector('.controlsplus-toast-text').textContent));
  /** Picks a quality in YouTube's own gear menu. */
  const pickInMenu = async (label) => {
    await page.evaluate(() => document.querySelector('.ytp-settings-button').click());
    await sleep(400);
    await page.evaluate(() => [...document.querySelectorAll('.ytp-settings-menu .ytp-menuitem')].find((m) => m.querySelector('.ytp-menuitem-label')?.textContent === 'Quality').click());
    await sleep(400);
    await page.evaluate((l) => [...document.querySelectorAll('.ytp-quality-menu .ytp-menuitem')].find((m) => m.textContent.startsWith(l)).click(), label);
  };

  await step('quality: by default from the player size; a fixed quality is set and set again when YouTube changes it, with "keep" off only at the start', async () => {
    await resetSettings();
    await openQualityVideo();
    // The player is about 967 × 645 px in the 1400 × 900 window.
    await waitForQuality('hd720', 'from the player size');
    await changeSettings((s) => (s.quality = { normal: '480' }));
    await waitForQuality('large', 'a fixed quality, live');
    await setYtQuality('medium');
    await waitForQuality('large', 'set again');
    await changeSettings((s) => (s.quality = { normal: '480', hold: false }));
    await sleep(1500);
    await setYtQuality('medium');
    await sleep(2500);
    assert.equal((await qualityOf()).preferred, 'medium', '"keep" off: left alone after the start');
    // More than the video has: its highest.
    await changeSettings((s) => (s.quality = { normal: '4320' }));
    await waitForQuality('hd1080', 'the highest there is');
    await resetSettings();
    // A larger player (here: window) goes up, a smaller one doesn't go back down for the same video.
    try {
      await page.setViewport({ width: 700, height: 600 });
      await openQualityVideo();
      await waitForQuality('large', 'small player');
      await page.setViewport({ width: 1400, height: 900 });
      await waitForQuality('hd720', 'larger player: higher');
      await page.setViewport({ width: 700, height: 600 });
      await sleep(2500);
      assert.equal((await qualityOf()).preferred, 'hd720', 'smaller again: no change');
    } finally {
      await page.setViewport({ width: 1400, height: 900 });
    }
  });

  /** The quality the extension picks for an area in device pixels, among the video's qualities (its `heightForArea` and `pickOption`). */
  const QUALITY_NAMES = { 4320: 'highres', 2160: 'hd2160', 1440: 'hd1440', 1080: 'hd1080', 720: 'hd720', 480: 'large', 360: 'medium', 240: 'small', 144: 'tiny' };
  const qualityForArea = ({ width, height, aspect, levels }) => {
    const w = Math.min(width, height * aspect);
    const h = w / aspect;
    const needed = Math.max(Math.min(w, h), (Math.max(w, h) * 9) / 16);
    const steps = [144, 240, 360, 480, 720, 1080, 1440, 2160, 4320];
    const target = steps.find((x) => x * 1.1 >= needed) ?? 4320;
    const offered = steps.filter((x) => levels.includes(QUALITY_NAMES[x])).reverse();
    return QUALITY_NAMES[offered.find((x) => x <= target) ?? offered.at(-1)];
  };
  /** The screen's and the player's size in device pixels, and the video's qualities. */
  const sizes = () =>
    page.evaluate(() => {
      const player = document.querySelector('#movie_player');
      const video = player.querySelector('video');
      const r = player.getBoundingClientRect();
      // A copy each: WebDriver BiDi doesn't send an object twice.
      const base = () => ({ aspect: video.videoWidth / video.videoHeight || 16 / 9, levels: [...player.getAvailableQualityLevels()] });
      const dpr = devicePixelRatio;
      return {
        dpr,
        screen: { ...base(), width: screen.width * dpr, height: screen.height * dpr },
        player: { ...base(), width: r.width * dpr, height: r.height * dpr },
      };
    });

  await step('quality: from the screen resolution in real pixels; another screen (display scaling) switches it, up and down', async () => {
    await resetSettings();
    await changeSettings((s) => (s.quality = { normal: 'screen' }));
    try {
      await openQualityVideo();
      const at1 = await sizes();
      console.log('     screen at 100 %:', JSON.stringify({ dpr: at1.dpr, w: at1.screen.width, h: at1.screen.height }));
      const q1 = qualityForArea(at1.screen);
      await waitForQuality(q1, 'the screen');
      // Like moving the window to a screen with twice the pixel density.
      await page.setViewport({ width: 1400, height: 900, deviceScaleFactor: 2 });
      const at2 = await sizes();
      console.log('     screen at 200 %:', JSON.stringify({ dpr: at2.dpr, w: at2.screen.width, h: at2.screen.height }));
      const q2 = qualityForArea(at2.screen);
      await waitForQuality(q2, 'the other screen');
      // Without a factor: the screen's own density again.
      await page.setViewport({ width: 1400, height: 900 });
      await waitForQuality(q1, 'back on the first screen');
    } finally {
      await page.setViewport({ width: 1400, height: 900 });
      await resetSettings();
    }
  });

  await step('quality: page zoom: the player\'s size counts in real pixels, the screen\'s resolution stays the same', async () => {
    await resetSettings();
    const zoom = (factor) =>
      settingsTab.evaluate(`browser.tabs.query({ url: '*://www.youtube.com/*' }).then((tabs) => Promise.all(tabs.map((t) => browser.tabs.setZoom(t.id, ${factor}))))`);
    try {
      await openQualityVideo();
      const base = await sizes();
      for (const factor of [0.5, 1.4]) {
        await zoom(factor);
        // A new video: the quality from the player's size only goes up within a video.
        await openQualityVideo();
        const z = await sizes();
        console.log(`     zoom ${factor * 100} %:`, JSON.stringify({ dpr: z.dpr, player: [Math.round(z.player.width), Math.round(z.player.height)] }));
        assert.ok(Math.abs(z.dpr - factor * base.dpr) < 0.01, `zoom shows in devicePixelRatio: ${z.dpr}`);
        assert.ok(Math.abs(z.screen.width - base.screen.width) <= 2 && Math.abs(z.screen.height - base.screen.height) <= 2, 'the screen in real pixels');
        await waitForQuality(qualityForArea(z.player), `player size at ${factor * 100} %`);
      }
    } finally {
      await zoom(0);
    }
  });

  await step('quality: hotkeys N and B step after a pause, with a toast right away; G goes back to the default', async () => {
    await resetSettings();
    await changeSettings((s) => (s.quality = { normal: '480' }));
    await openQualityVideo();
    await waitForQuality('large', 'default');
    await blur();
    await press('n');
    assert.ok((await toastTexts()).includes('720p'), `toast: ${await toastTexts()}`);
    await press('n');
    assert.ok((await toastTexts()).includes('1080p'), `toast: ${await toastTexts()}`);
    assert.equal((await qualityOf()).preferred, 'large', 'waits for further presses');
    await waitForQuality('hd1080', 'set after the pause', page, 3000);
    await sleep(2000);
    assert.equal((await qualityOf()).preferred, 'hd1080', 'the choice is kept for this video');
    await press('b');
    await waitForQuality('hd720', 'B: one lower', page, 3000);
    await press('g');
    await waitForQuality('large', 'G: the default', page, 3000);
    assert.ok((await toastTexts()).includes('480p'), `toast: ${await toastTexts()}`);
    await shot('quality-toast');
    await resetSettings();
  });

  await step('quality: a pick in YouTube\'s menu is kept for the video; the next video starts at the default', async () => {
    await resetSettings();
    await changeSettings((s) => (s.quality = { normal: '360' }));
    await openQualityVideo();
    await waitForQuality('medium', 'default');
    await pickInMenu('480p');
    await sleep(3000);
    assert.equal((await qualityOf()).preferred, 'large', 'kept, not set back to the default');
    await nextVideo();
    await waitForQuality('medium', 'next video: the default');
    await resetSettings();
  });

  await step('quality: playlists: with an own setting a choice carries over to the next video; "same as default" doesn\'t', async () => {
    await resetSettings();
    await changeSettings((s) => (s.quality = { normal: '240', playlist: '360' }));
    // Blender's open movies: a public playlist whose videos have several qualities (YouTube's mixes don't show up here).
    await openQualityVideo('https://www.youtube.com/watch?v=l5OZu-IrXpw&list=PL6B3937A5D230E335');
    await waitForQuality('medium', 'own playlist setting');
    await blur();
    await press('n');
    await waitForQuality('large', 'N in the playlist', page, 3000);
    await nextVideo();
    assert.ok(await page.evaluate(() => new URLSearchParams(location.search).has('list')), 'still in the playlist');
    await waitForQuality('large', 'carried over to the next video');
    await changeSettings((s) => (s.quality = { normal: '240' }));
    await blur();
    await press('n');
    await sleep(1500);
    const chosen = (await qualityOf()).preferred;
    assert.notEqual(chosen, 'small', 'N chose another quality');
    await nextVideo();
    await waitForQuality('small', '"same as default": the default for the next video');
    await resetSettings();
  });

  await step('quality: popup shows the quality playing; chips for default, auto and every quality set it', async () => {
    await resetSettings();
    await changeSettings((s) => (s.quality = { normal: '480' }));
    await openQualityVideo();
    await waitForQuality('large', 'default');
    const p = await openPopup();
    const card = () =>
      p.evaluate(() => {
        const c = document.querySelector('[data-feature="quality"]');
        return {
          hidden: c.hidden,
          disabled: c.querySelector('fieldset').disabled,
          playing: c.querySelector('.quality-playing').textContent,
          chips: [...c.querySelectorAll('.quality-chip')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')),
        };
      });
    await waitFor(async () => (await card()).playing === '480p', 'playing 480p');
    let st = await card();
    assert.equal(st.hidden || st.disabled, false);
    assert.deepEqual(st.chips.slice(0, 2), ['Default*', 'Auto']);
    assert.ok(['720p', '480p', '360p'].every((l) => st.chips.includes(l)), st.chips.join(' '));
    await p.screenshot({ path: path.join(SHOTS, 'popup-quality.png') });
    await popupClick(p, '.quality-chip[data-quality="medium"]');
    await waitForQuality('medium', 'chip 360p');
    await waitFor(async () => (await card()).chips.includes('360p*'), '360p pressed');
    await popupClick(p, '.quality-chip[data-quality="auto"]');
    await waitForQuality('auto', 'chip Auto');
    await sleep(2000);
    assert.equal((await qualityOf()).preferred, 'auto', 'Auto is kept');
    await popupClick(p, '.quality-chip[data-quality=""]');
    await waitForQuality('large', 'chip Default');
    st = await card();
    assert.equal(st.chips[0], 'Default*');
    await closePopup(p);
    await resetSettings();
  });

  await step('quality: switched off, the quality and the keys N, B and V are left alone', async () => {
    await resetSettings();
    await changeSettings((s) => (s.quality = { enabled: false }));
    await openQualityVideo();
    await setYtQuality('medium');
    await sleep(2500);
    assert.equal((await qualityOf()).preferred, 'medium');
    await blur();
    await press('n');
    await sleep(1500);
    assert.equal((await qualityOf()).preferred, 'medium', 'N does nothing');
    assert.deepEqual(await toastTexts(), []);
    await resetSettings();
  });

  await step('quality: Shorts use their own setting', async () => {
    await resetSettings();
    await changeSettings((s) => (s.quality = { normal: '720', shorts: '360' }));
    const p = await browser.newPage();
    try {
      await p.goto('https://www.youtube.com/shorts/', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => document.querySelector('#shorts-player')?.getAvailableQualityLevels?.().length > 2, { timeout: 30000 });
      await waitForQuality('medium', 'Shorts setting', p);
    } finally {
      await p.close();
      await page.bringToFront();
      await resetSettings();
    }
  });

  await step('quality: settings card: quality dropdowns, a neutral box explains screen and player size, codec is experimental, Premium untested', async () => {
    await resetSettings();
    await freshOptions('');
    const card = () =>
      opts.evaluate(() => {
        const c = document.querySelector('[data-feature="quality"]');
        const info = [...c.querySelectorAll('.info')].filter((e) => !e.hidden && e.getClientRects().length);
        return {
          normal: [...document.querySelector('#quality-normal').options].map((o) => o.textContent),
          playlist: [...document.querySelector('#quality-playlist').options].map((o) => o.textContent),
          value: document.querySelector('#quality-normal').value,
          info: info.map((e) => e.textContent),
          infoBackground: info[0] && getComputedStyle(info[0]).backgroundColor,
          embedsDisabled: document.querySelector('#quality-embeds').closest('fieldset').disabled,
          experimental: document.querySelector('#quality-codec').closest('.row').querySelector('.experimental')?.textContent,
          untested: (({ textContent: text, title }) => ({ text, title }))(document.querySelector('[data-setting="quality.preferPremium"]').closest('.row').querySelector('.untested')),
        };
      });
    let st = await card();
    assert.deepEqual(st.normal, [
      'Auto (YouTube decides)',
      'From screen resolution',
      'From player size',
      '4320p (8K)',
      '2160p (4K)',
      '1440p',
      '1080p',
      '720p',
      '480p',
      '360p',
      '240p',
      '144p',
    ]);
    assert.deepEqual(st.playlist, ['Same as default', ...st.normal]);
    assert.deepEqual(st.untested, { text: 'Untested', title: 'Not fully tested yet: expect bugs.' }, 'Premium is marked untested');
    assert.equal(st.value, 'player');
    assert.equal(st.info.length, 1);
    assert.match(st.info[0], /player's size/);
    assert.equal(st.infoBackground, await opts.evaluate(() => getComputedStyle(document.body).backgroundColor), 'neutral, not the yellow notice');
    assert.equal(st.embedsDisabled, true, 'embedded players greyed out while off');
    assert.equal(st.experimental, 'Experimental');
    const clip = await opts.evaluate(() => JSON.parse(JSON.stringify(document.querySelector('[data-feature="quality"]').getBoundingClientRect())));
    await opts.screenshot({ path: path.join(SHOTS, 'settings-quality.png'), clip });

    await opts.select('#quality-normal', 'screen');
    await sleep(500);
    assert.equal((await stored()).quality.normal, 'screen');
    st = await card();
    assert.equal(st.info.length, 1);
    assert.match(st.info[0], /resolution of the screen/);
    await opts.select('#quality-normal', '1080');
    await opts.select('#quality-shorts', 'player');
    await sleep(500);
    st = await card();
    assert.equal(st.info.length, 1, 'only under Shorts');
    await opts.select('#quality-codec', 'h264');
    await sleep(500);
    st = await card();
    assert.equal(st.info.length, 2);
    assert.match(st.info[1], /1080p at most/);
    await resetSettings();
  });

  await step('quality: codec preference "H.264 only" and "VP9 instead of AV1" after a reload, automatic again after one', async () => {
    await resetSettings();
    const formats = () =>
      page.evaluate(() => ({
        codecs: document.querySelector('#movie_player').getStatsForNerds?.()?.codecs ?? '',
        vp9: MediaSource.isTypeSupported('video/webm; codecs="vp09.00.51.08"'),
        av1: MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'),
        avc: MediaSource.isTypeSupported('video/mp4; codecs="avc1.4d401f"'),
      }));
    const reloadWith = async (codec) => {
      await changeSettings((s, c) => (s.quality = { codec: c }), codec);
      // The background registers the script for the next page load.
      await sleep(1000);
      await openQualityVideo();
      await waitFor(async () => (await formats()).codecs !== '', 'codecs in the stats', 10000);
      return formats();
    };
    let f = await reloadWith('h264');
    assert.deepEqual([f.vp9, f.av1, f.avc], [false, false, true], 'only H.264 reported');
    assert.match(f.codecs, /^avc1/, f.codecs);
    f = await reloadWith('noAv1');
    assert.deepEqual([f.vp9, f.av1, f.avc], [true, false, true], 'all but AV1');
    assert.doesNotMatch(f.codecs, /av01/, f.codecs);
    f = await reloadWith('auto');
    assert.deepEqual([f.vp9, f.av1], [true, true], 'nothing blocked');
    await resetSettings();
  });

  block('embedded players on other websites');
  /*
   * YouTube's newer embeds have their own control bar, in an overlay next to the player element:
   * our buttons go left of its fullscreen button. It has no volume button of its own, so no volume
   * badges there, and no right-click menu, so no settings entry.
   */
  /** The id of the tab in front, as the popup would see it. */
  const frontTabId = () => settingsTab.evaluate(`browser.tabs.query({ active: true }).then((t) => t[0].id)`);
  /** What our content script in the tab answers the popup (any frame), or null if none runs. */
  const quickAnswer = (tab) =>
    settingsTab.evaluate(`browser.tabs.sendMessage(${tab}, { type: 'controlsplus:quick' }).then((a) => a ?? null, () => null)`);
  /** Opens a page of the local website, in front, once our content script runs in its embedded players. */
  const openSite = async (file, players = 1) => {
    const p = await browser.newPage();
    await p.goto(`${SITE}/${file}`, { waitUntil: 'domcontentloaded' });
    await p.bringToFront();
    await waitFor(async () => p.frames().filter((f) => f.url().includes('/embed/')).length === players, 'embedded players', 20000);
    const frames = p.frames().filter((f) => f.url().includes('/embed/'));
    const tab = await frontTabId();
    await waitFor(async () => (await quickAnswer(tab))?.video === true, 'content script in the embedded player', 30000);
    return { p, frames, tab };
  };
  const frameRate = (f) => f.evaluate(() => document.querySelector('.html5-video-player video').playbackRate);
  const ctrlWheelIn = (f) =>
    f.evaluate(() =>
      document
        .querySelector('.html5-video-player video')
        .dispatchEvent(new WheelEvent('wheel', { deltaY: -3, deltaMode: 1, ctrlKey: true, bubbles: true, cancelable: true })),
    );

  /** Embedded players are off by default (experimental). */
  const embedsOn = () =>
    changeSettings((s) => {
      s.player = { embeds: true };
    });
  const nocookieAllowed = () => settingsTab.evaluate(`browser.permissions.contains({ origins: ['*://www.youtube-nocookie.com/*'] })`);

  await step('embedded players: off by default; on asks for youtube-nocookie.com and starts them live, off stops them and gives it up', async () => {
    await resetSettings();
    const p = await browser.newPage();
    await p.goto(`${SITE}/one.html`, { waitUntil: 'domcontentloaded' });
    await p.bringToFront();
    await waitFor(async () => p.frames().some((f) => f.url().includes('/embed/')), 'embedded player', 20000);
    const f = p.frames().find((x) => x.url().includes('/embed/'));
    await f.waitForSelector('.html5-video-player video', { timeout: 20000 });
    await sleep(1500);
    const tab = await frontTabId();
    assert.equal(await quickAnswer(tab), null, 'off by default: nothing runs in the embedded player');
    assert.equal(await nocookieAllowed(), false, 'youtube-nocookie.com not granted at install');
    await freshOptions('');
    assert.equal(await opts.evaluate(() => document.querySelector('#embeds').checked), false, 'switch off');
    assert.equal(await opts.evaluate(() => document.querySelector('#embeds').closest('.row').querySelector('.experimental')?.textContent), 'Experimental');

    await opts.click('#embeds');
    await sleep(800);
    assert.equal((await stored()).player.embeds, true);
    assert.equal(await nocookieAllowed(), true, 'permission asked for');
    assert.equal(await opts.evaluate(() => document.querySelector('#embeds-nocookie').hidden), true, 'no notice');
    const row = await opts.evaluate(() => JSON.parse(JSON.stringify(document.querySelector('#embeds').closest('.row').getBoundingClientRect())));
    await opts.screenshot({ path: path.join(SHOTS, 'settings-embeds.png'), clip: { x: row.x, y: row.y, width: row.width, height: row.height } });
    await waitFor(async () => (await quickAnswer(tab))?.video === true, 'started live in the open embedded player', 30000);
    const rate = await frameRate(f);
    await ctrlWheelIn(f);
    await sleep(300);
    assert.equal(await frameRate(f), Math.round((rate + 0.1) * 100) / 100, 'wheel works');

    await opts.click('#embeds');
    await sleep(800);
    assert.equal((await stored()).player.embeds, false);
    assert.equal(await nocookieAllowed(), false, 'permission given up');
    assert.equal(await opts.evaluate(() => document.querySelector('#embeds-nocookie').hidden), true, 'no notice while off');
    await waitFor(async () => (await quickAnswer(tab)) === null, 'embedded player no longer answers');
    const off = await frameRate(f);
    await ctrlWheelIn(f);
    await sleep(300);
    assert.equal(await frameRate(f), off, 'wheel left alone');

    await opts.click('#embeds');
    await sleep(800);
    assert.equal(await nocookieAllowed(), true, 'asked for again');
    await waitFor(async () => (await quickAnswer(tab))?.video === true, 'embedded player back');
    // Taken away in Firefox's add-on manager: the notice offers it again.
    await settingsTab.evaluate(`browser.permissions.remove({ origins: ['*://www.youtube-nocookie.com/*'] })`);
    await waitFor(() => opts.evaluate(() => !document.querySelector('#embeds-nocookie').hidden), 'notice');
    const notice = await opts.evaluate(() => JSON.parse(JSON.stringify(document.querySelector('#embeds-nocookie').closest('.card').getBoundingClientRect())));
    await opts.screenshot({ path: path.join(SHOTS, 'settings-embeds-notice.png'), clip: { x: notice.x, y: notice.y, width: notice.width, height: notice.height } });
    // No button of its own (Firefox stacks a prompt per click): off and on asks again.
    assert.equal(await opts.evaluate(() => document.querySelector('#embeds-nocookie button')), null, 'no button in the notice');
    await opts.click('#embeds');
    await sleep(500);
    await opts.click('#embeds');
    await waitFor(async () => (await nocookieAllowed()) && opts.evaluate(() => document.querySelector('#embeds-nocookie').hidden), 'allowed again');
    await p.close();
    await page.bringToFront();
  });

  await step('embedded player on another website: Ctrl + wheel and hotkeys work inside it', async () => {
    await resetSettings();
    await embedsOn();
    const { p, frames } = await openSite('one.html');
    const [f] = frames;
    await ctrlWheelIn(f);
    await sleep(300);
    assert.equal(await frameRate(f), 1.1, 'Ctrl + wheel on the video');
    // Keys reach the player while it has the focus: click into it (starts the video).
    const box = await (await p.$('iframe')).boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(1500);
    await p.keyboard.press('d');
    await sleep(300);
    assert.equal(await frameRate(f), 1.2, 'hotkey D');
    const before = await f.evaluate(() => Math.round(document.querySelector('.html5-video-player video').volume * 100));
    await p.keyboard.press('ArrowDown');
    await sleep(300);
    const toasts = await f.evaluate(() => [...document.querySelectorAll('.controlsplus-toast')].filter((t) => !t.hidden).map((t) => t.querySelector('.controlsplus-toast-text').textContent));
    assert.ok(toasts.includes(`${before - 5}%`), `our ↓, also with the focus outside the player element (${toasts})`);
    await p.screenshot({ path: path.join(SHOTS, 'embed.png') });
    await p.close();
    await page.bringToFront();
  });

  await step('embedded player from youtube-nocookie.com works too', async () => {
    await resetSettings();
    // Switched on in the settings, so youtube-nocookie.com is asked for.
    await freshOptions('');
    await opts.click('#embeds');
    await waitFor(nocookieAllowed, 'youtube-nocookie.com allowed');
    const { p, frames } = await openSite('nocookie.html');
    assert.ok(frames[0].url().startsWith('https://www.youtube-nocookie.com/embed/'));
    const before = await frameRate(frames[0]);
    await ctrlWheelIn(frames[0]);
    await sleep(300);
    assert.equal(await frameRate(frames[0]), Math.round((before + 0.1) * 100) / 100);
    await p.close();
    await page.bringToFront();
  });

  /** Page coordinates of the center of an element in the embedded player. */
  const centerIn = async (p, f, sel) => {
    const box = await (await p.$('iframe')).boundingBox();
    const r = await f.evaluate((s) => {
      const b = document.querySelector(s).getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, sel);
    return { x: box.x + r.x, y: box.y + r.y };
  };
  /** Starts the embedded video with a real click and leaves the mouse on it, so its controls show. */
  const startEmbed = async (p) => {
    const box = await (await p.$('iframe')).boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(2000);
    await p.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 10);
    await sleep(300);
  };

  await step('embedded player: speed button left of fullscreen with YouTube\'s circle; real wheel over it, Ctrl + wheel on the video and a click (without pausing) change the speed', async () => {
    await resetSettings();
    await embedsOn();
    const { p, frames } = await openSite('one.html');
    const [f] = frames;
    await startEmbed(p);
    const layout = await f.evaluate(() => {
      const b = document.querySelector('.controlsplus-speed-button');
      const r = b?.getBoundingClientRect();
      const fs = document.querySelector('.fullscreen-icon').getBoundingClientRect();
      const circle = (e) => {
        const c = getComputedStyle(e);
        const q = e.getBoundingClientRect();
        return [c.backgroundColor, c.borderRadius, q.width, q.height];
      };
      return {
        next: b?.closest('.controlsplus-controls').nextElementSibling?.matches('.ytwPlayerBottomControlsFullscreenButtonWrapper'),
        size: r && [r.width, r.height],
        fs: [fs.width, fs.height],
        row: r && Math.abs(r.top - fs.top),
        circle: b && circle(b.querySelector('svg')),
        fsCircle: circle(document.querySelector('.player-bottom-controls-fullscreen-icon-visible-area')),
      };
    });
    assert.equal(layout.next, true, 'right before the fullscreen button');
    assert.deepEqual(layout.size, layout.fs, 'as big as the fullscreen button');
    assert.equal(layout.row, 0, 'same row');
    assert.deepEqual(layout.circle, layout.fsCircle, 'the same translucent circle as the fullscreen button');

    const button = await centerIn(p, f, '.controlsplus-speed-button');
    await p.mouse.move(button.x, button.y);
    await sleep(500);
    assert.equal(await f.evaluate(() => document.querySelector('.controlsplus-toast')?.textContent.includes('Speed: 1×')), true, 'tooltip at the button');
    await p.screenshot({ path: path.join(SHOTS, 'embed-speed-button.png'), clip: await (await p.$('iframe')).boundingBox() });
    await p.mouse.wheel({ deltaY: 100 });
    await sleep(400);
    assert.equal(await frameRate(f), 1.1, 'wheel over the button');
    // The controls overlay lies over the video: the wheel still reaches the player.
    const box = await (await p.$('iframe')).boundingBox();
    await p.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 - 40);
    await p.keyboard.down('Control');
    await p.mouse.wheel({ deltaY: 100 });
    await p.keyboard.up('Control');
    await sleep(400);
    assert.equal(await frameRate(f), 1.2, 'Ctrl + wheel on the video');
    assert.equal(await p.evaluate(() => devicePixelRatio), 1, 'no zoom');
    assert.equal(await f.evaluate(() => document.querySelector('video').paused), false, 'playing');
    await p.mouse.click(button.x, button.y);
    await sleep(500);
    assert.equal(await frameRate(f), 1, 'click toggles to 1×');
    assert.equal(await f.evaluate(() => document.querySelector('video').paused), false, 'the click does not pause');
    await p.close();
    await page.bringToFront();
  });

  await step('embedded player: right button + wheel changes the volume, also over YouTube\'s controls', async () => {
    await resetSettings();
    await embedsOn();
    const { p, frames } = await openSite('one.html');
    const [f] = frames;
    await startEmbed(p);
    const volume = () => f.evaluate(() => Math.round(document.querySelector('.html5-video-player video').volume * 100));
    const before = await volume();
    // Over the video, where YouTube's controls overlay lies. Puppeteer's wheel carries no buttons
    // and its menu event comes on release, so both are dispatched while the right button is down.
    const box = await (await p.$('iframe')).boundingBox();
    await p.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 - 40);
    await p.mouse.down({ button: 'right' });
    await sleep(200);
    const target = '.player-controls-background';
    const shown = await f.evaluate((sel) => document.querySelector(sel).dispatchEvent(new MouseEvent('contextmenu', { button: 2, buttons: 2, bubbles: true, cancelable: true })), target);
    assert.equal(shown, false, 'the menu on press is held back');
    for (let i = 0; i < 2; i++) {
      await f.evaluate((sel) => document.querySelector(sel).dispatchEvent(new WheelEvent('wheel', { deltaY: 3, deltaMode: 1, buttons: 2, bubbles: true, cancelable: true })), target);
    }
    await p.mouse.up({ button: 'right' });
    await sleep(400);
    assert.equal(await volume(), before - 10, 'two steps down');
    assert.equal(await f.evaluate(() => document.querySelector('video').paused), false, 'still playing');
    await p.close();
    await page.bringToFront();
  });

  await step('embedded player: quality uses the setting for embedded players; hotkey N with a toast', async () => {
    await resetSettings();
    await changeSettings((s) => {
      s.player = { embeds: true };
      s.quality = { normal: '240', embeds: '144' };
    });
    const { p, frames } = await openSite('one.html');
    const [f] = frames;
    try {
      // The embedded player knows its qualities once the video plays.
      await startEmbed(p);
      await f.waitForFunction(() => document.querySelector('.html5-video-player')?.getAvailableQualityLevels?.().length > 1, { timeout: 20000 });
      await waitForQuality('tiny', 'embed setting', f);
      await p.keyboard.press('n');
      await sleep(200);
      assert.ok((await toastTexts(f)).includes('240p'), `toast: ${await toastTexts(f)}`);
      await waitForQuality('small', 'N', f, 3000);
    } finally {
      await p.close();
      await page.bringToFront();
      await resetSettings();
    }
  });

  await step('popup: controls the only embedded player of a website, greyed out with several', async () => {
    await resetSettings();
    await embedsOn();
    const one = await openSite('one.html');
    const pop = await openPopup(one.tab);
    let st = await popupState(pop);
    assert.equal(st.speed.disabled, false, 'controls the embedded player');
    const before = await frameRate(one.frames[0]);
    await popupClick(pop, '[data-feature="speed"] .stepper-add');
    assert.equal(await frameRate(one.frames[0]), Math.round((before + 0.1) * 100) / 100);
    await pop.screenshot({ path: path.join(SHOTS, 'popup-embed.png') });
    await pop.close();
    await one.p.close();

    const two = await openSite('two.html', 2);
    const pop2 = await openPopup(two.tab);
    st = await popupState(pop2);
    assert.equal(st.speed.disabled && st.volume.disabled, true, 'greyed out');
    assert.equal(st.severalPlayers, true, 'several players hint');
    assert.equal(st.noVideo, false, 'not the no-video hint');
    await pop2.screenshot({ path: path.join(SHOTS, 'popup-several-players.png') });
    await pop2.close();
    await two.p.close();
    await page.bringToFront();
  });

  block('theme and accent color');
  /** Computed colors of the page background, the played part of the progress bar and the logo. */
  const themeColors = (p = page) =>
    p.evaluate(() => ({
      style: !!document.getElementById('controlsplus-theme'),
      background: getComputedStyle(document.querySelector('ytd-app')).backgroundColor,
      progress: getComputedStyle(document.querySelector('.ytp-play-progress')).backgroundImage,
      logo: [...document.querySelectorAll('#logo-icon path')].map((x) => getComputedStyle(x).fill),
    }));
  const waitForBackground = (color, p = page) =>
    p.waitForFunction((c) => getComputedStyle(document.querySelector('ytd-app')).backgroundColor === c, { timeout: 10000 }, color);

  await step('theme: built-in themes recolor YouTube, also below the player, and survive a reload', async () => {
    await resetSettings();
    const original = await themeColors();
    assert.equal(original.style, false, 'nothing injected while off');
    await changeSettings((s) => (s.theme = { mode: 'custom' }));
    await waitForBackground('rgb(11, 17, 27)');
    const themed = await themeColors();
    assert.match(themed.progress, /rgb\(79, 140, 255\)/, 'accent replaces the red progress bar');
    assert.ok(themed.logo.includes('rgb(79, 140, 255)'), `logo: ${themed.logo}`);
    await shot('theme');
    // Cached overrides apply before YouTube's own scripts run.
    await page.reload({ waitUntil: 'domcontentloaded' });
    const early = await page.evaluate(() => document.getElementById('controlsplus-theme')?.textContent ?? '');
    assert.ok(early.includes(':root, [dark], [light] {'), 'token overrides from the cache');
    await openYouTube();
    // A light theme: no dark ambient glow, search box and formatted text follow the theme.
    await changeSettings((s) => (s.theme = { mode: 'custom', selected: 'paper' }));
    await waitForBackground('rgb(250, 242, 226)');
    const paper = await page.evaluate(() => ({
      ambient: getComputedStyle(document.querySelector('#cinematics') ?? document.body).display,
      search: getComputedStyle(document.querySelector('.ytSearchboxComponentInputBox') ?? document.body).backgroundColor,
      inline: [...document.querySelectorAll('.ytAttributedStringHost [style*="color: rgb"], .ytAttributedStringHost[style*="color: rgb"]')]
        .map((e) => getComputedStyle(e).color),
    }));
    assert.equal(paper.ambient, 'none');
    assert.equal(paper.search, 'rgb(250, 242, 226)');
    const paperColors = ['rgb(43, 33, 24)', 'rgb(107, 90, 72)', 'rgb(154, 52, 18)'];
    assert.ok(paper.inline.every((c) => paperColors.includes(c)), paper.inline.join(' '));
    await shot('theme-paper');
    await changeSettings((s) => (s.theme = { mode: 'off' }));
    await waitForBackground(original.background);
    assert.equal((await themeColors()).style, false);
  });

  await step('theme page: system accent, own themes (add, rename, recolor, delete) and own CSS', async () => {
    await resetSettings();
    const p = await extPage('options.html#theme', { width: 900, height: 1900 });
    const mode = async (m) => {
      await p.click(`input[name="theme-mode"][value="${m}"]`);
      await sleep(500);
    };
    try {
      await p.waitForSelector('#theme-list .theme-preset');
      assert.equal(await p.evaluate(() => document.querySelector('[data-shows="theme.mode=custom"]').hidden), true, 'theme card hidden while off');

      // Accents are made readable in CSS: lightness clamped, roughly 3:1 on white and on YouTube's dark background.
      const contrasts = await p.evaluate((colors) => {
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const lum = (c) => {
          ctx.fillStyle = c;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => {
            const x = v / 255;
            return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return colors.map((c) => {
          const l = lum(`oklch(from ${c} clamp(0.55, l, 0.65) c h)`);
          return [c, Math.min(ratio(l, 1), ratio(l, lum('#0f0f0f')))];
        });
      }, ['#ffffff', '#000000', '#b3e5fc', '#ffd700', '#1a0033', '#3daee9']);
      for (const [c, r] of contrasts) assert.ok(r >= 2.5, `${c} made readable: ${r.toFixed(2)}`);

      // System accent: the settings page and YouTube use the same readable version of it.
      const accent = await p.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'oklch(from AccentColor clamp(0.55, l, 0.65) c h)';
        document.body.append(probe);
        return getComputedStyle(probe).color;
      });
      await mode('accent');
      assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.page-title-plus')).color), accent, 'settings page uses the accent');
      const swatch = await p.evaluate(() => {
        const el = document.getElementById('system-accent-swatch');
        return { bg: getComputedStyle(el).backgroundColor, title: el.title, hidden: el.hidden };
      });
      assert.deepEqual(swatch, { bg: accent, title: 'Accent color in use', hidden: false });
      await page.waitForFunction(
        () => {
          const probe = document.createElement('span');
          probe.style.color = 'var(--controlsplus-theme-accent)';
          document.body.append(probe);
          const c = getComputedStyle(probe).color;
          probe.remove();
          return getComputedStyle(document.querySelector('.ytp-play-progress')).backgroundImage.includes(c);
        },
        { timeout: 10000 },
      );
      await shot('accent');

      // Own theme: "+" copies the selected one; built-in themes can't be edited.
      await mode('custom');
      const ownRow = () => p.evaluate(() => getComputedStyle(document.getElementById('theme-own')).display !== 'none');
      assert.equal(await p.evaluate(() => document.getElementById('theme-colors').disabled), true, 'built-in theme locked');
      assert.equal(await ownRow(), false, 'no name / delete for built-in themes');
      await p.click('.theme-preset[data-theme-id="paper"]');
      await sleep(300);
      // The settings page takes on the whole theme, not only its accent.
      const pageLook = () =>
        p.evaluate(() => {
          const body = getComputedStyle(document.body);
          return { bg: body.backgroundColor, text: body.color, scheme: getComputedStyle(document.documentElement).colorScheme };
        });
      assert.deepEqual(await pageLook(), { bg: 'rgb(250, 242, 226)', text: 'rgb(43, 33, 24)', scheme: 'light' }, 'settings page in the theme');
      await p.click('.theme-add');
      await sleep(500);
      const own = await p.evaluate(() => ({
        selected: document.querySelector('.theme-preset[aria-pressed="true"]').textContent,
        locked: document.getElementById('theme-colors').disabled,
        background: document.getElementById('theme-color-background').value,
        focused: document.activeElement.id,
      }));
      assert.deepEqual(own, { selected: 'My theme 1', locked: false, background: '#faf2e2', focused: 'theme-name' });
      assert.equal(await ownRow(), true, 'name / delete for own themes');
      await p.evaluate(() => {
        const name = document.getElementById('theme-name');
        name.value = 'Sand';
        name.dispatchEvent(new Event('change'));
        const bg = document.getElementById('theme-color-background');
        bg.value = '#203040';
        bg.dispatchEvent(new Event('change'));
      });
      await waitForBackground('rgb(32, 48, 64)');
      assert.deepEqual(await pageLook(), { bg: 'rgb(32, 48, 64)', text: 'rgb(43, 33, 24)', scheme: 'dark' }, 'settings page follows own colors');
      assert.equal(await p.evaluate(() => document.querySelector('.theme-preset[aria-pressed="true"]').textContent), 'Sand');
      await p.screenshot({ path: path.join(SHOTS, 'settings-theme.png') });
      await p.click('#theme-delete');
      await sleep(200);
      assert.equal(await p.evaluate(() => document.querySelectorAll('.theme-preset[data-theme-id^="own-"]').length), 1, 'first click only asks');
      assert.equal(await p.evaluate(() => document.getElementById('theme-delete').textContent), 'Delete?', 'asks in visible text');
      await p.screenshot({ path: path.join(SHOTS, 'theme-delete-confirm.png') });
      await p.click('#theme-delete');
      await sleep(500);
      assert.equal(await p.evaluate(() => document.querySelectorAll('.theme-preset[data-theme-id^="own-"]').length), 0, 'deleted');
      await waitForBackground('rgb(11, 17, 27)');

      // Own CSS, applied while typing.
      await mode('css');
      assert.notEqual((await pageLook()).bg, 'rgb(11, 17, 27)', 'settings page drops the theme in own CSS mode');
      await p.click('#theme-css');
      await p.keyboard.type('ytd-app { outline: 3px solid rgb(1, 2, 3) !important; }');
      await page.waitForFunction(() => getComputedStyle(document.querySelector('ytd-app')).outlineColor === 'rgb(1, 2, 3)', { timeout: 10000 });
      assert.equal(await p.evaluate(() => document.querySelector('[data-shows="theme.mode=custom"]').hidden), true);
      await p.screenshot({ path: path.join(SHOTS, 'settings-theme-css.png') });
    } finally {
      await p.close();
      await page.bringToFront();
      await resetSettings();
    }
  });

  block('Shorts as videos');
  const href = () => page.evaluate(() => location.href).catch(() => '');
  const waitForUrl = async (re, what, timeout = 20000) => {
    try {
      await waitFor(async () => re.test(await href()), what, timeout);
    } catch (err) {
      // E.g. google.com/sorry: YouTube took the test for a bot.
      err.message += ` (at ${(await href()) || page.url()})`;
      throw err;
    }
  };
  const watchUrl = (id) => new RegExp(`/watch\\?v=${id}(&|$)`);
  /** Loads a page without waiting for it: ours may leave it right away. */
  const goto = (url) => page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => {});
  const visibleVideo = (fn) =>
    page.evaluate(`(${fn})([...document.querySelectorAll('.html5-video-player video')].find((v) => v.getClientRects().length > 0))`);
  const waitForVideo = () => waitFor(() => visibleVideo((v) => v?.readyState >= 1).catch(() => false), 'video', 30000);
  const rightClickVideo = async () => {
    const c = await visibleVideo((v) => {
      const r = v.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(c.x, c.y, { button: 'right' });
    await sleep(500);
  };
  /** A short YouTube offers now (the Shorts tab opens one); found while the feature is off. */
  let shortId = null;

  await step('Shorts as videos: off by default; "Open as video", always in the Shorts menu, opens the video at its time, Back returns to the short', async () => {
    await resetSettings();
    await goto('https://www.youtube.com/shorts/');
    await waitForUrl(/\/shorts\/[\w-]+/, 'a short');
    shortId = /\/shorts\/([\w-]+)/.exec(await href())[1];
    await waitForVideo();
    await sleep(1500);
    assert.match(await href(), /\/shorts\//, 'stays a short');
    await visibleVideo((v) => (v.currentTime = 3));
    await rightClickVideo();
    const menu = await playerMenu();
    assert.deepEqual(menu.labels.slice(-2), ['Open as video', 'Controls Plus Settings']);
    assert.ok(menu.fits, 'fits in the menu');
    await shot('shorts-menu');
    await page.evaluate(() => document.querySelector('.controlsplus-shorts-menuitem').click());
    await waitForUrl(new RegExp(`/watch\\?v=${shortId}&t=[2-5]s`), 'video page at the time');
    await waitForVideo();
    await page.goBack().catch(() => {});
    await waitForUrl(new RegExp(`/shorts/${shortId}`), 'back on the short');
  });

  await step('Shorts as videos: a short opened directly goes to the video page, Back skips it', async () => {
    assert.ok(shortId, 'needs a short from the step before');
    await changeSettings((s) => (s.shorts = { openAsVideos: true }));
    await goto(VIDEO);
    await waitForVideo();
    await goto(`https://www.youtube.com/shorts/${shortId}`);
    await waitForUrl(watchUrl(shortId), 'video page');
    await waitForVideo();
    await shot('shorts-as-video');
    assert.equal(await page.evaluate(() => document.querySelector('#movie_player video').loop), false, 'no loop by default');
    await page.goBack().catch(() => {});
    await waitForUrl(new RegExp(`/watch\\?v=${VIDEO_ID}`), 'back on the page before');
  });

  await step('Shorts as videos: a click on a short in YouTube opens it as a video', async () => {
    await changeSettings((s) => (s.shorts = { openAsVideos: true }));
    await goto('https://www.youtube.com/results?search_query=shorts');
    await page.waitForSelector('a[href^="/shorts/"]', { timeout: 30000 });
    const id = await page.evaluate(() => {
      const a = document.querySelector('a[href^="/shorts/"]');
      a.scrollIntoView({ block: 'center' });
      return /\/shorts\/([\w-]+)/.exec(a.getAttribute('href'))[1];
    });
    await sleep(500);
    await page.click(`a[href^="/shorts/${id}"]`);
    await waitForUrl(watchUrl(id), 'video page');
    await waitForVideo();
  });

  await step('Shorts as videos: YouTube\'s own way onto a short (the Shorts tab) leaves it', async () => {
    await changeSettings((s) => (s.shorts = { openAsVideos: true }));
    await goto('https://www.youtube.com/results?search_query=shorts');
    // The Shorts tab in the sidebar has no address: YouTube opens the Shorts player first.
    const tab = 'ytd-guide-entry-renderer a[title="Shorts"]';
    await page.waitForSelector(tab, { visible: true, timeout: 30000 });
    await page.click(tab);
    await waitForUrl(/\/watch\?v=/, 'video page');
  });

  await step('Shorts as videos: loop on: the video loops with YouTube\'s own Loop', async () => {
    assert.ok(shortId, 'needs a short from the first step');
    await changeSettings((s) => (s.shorts = { openAsVideos: true, loop: true }));
    await goto(`https://www.youtube.com/shorts/${shortId}`);
    await waitForUrl(watchUrl(shortId), 'video page');
    await waitForVideo();
    await waitFor(() => page.evaluate(() => document.querySelector('#movie_player video').loop), 'loop');
    await sleep(2000);
    assert.equal(await page.evaluate(() => document.querySelector('#movie_player video').loop), true, 'YouTube keeps it');
    await rightClickVideo();
    assert.deepEqual(
      await page.evaluate(() => [...document.querySelectorAll('.ytp-contextmenu .ytp-menuitem')].map((i) => i.getAttribute('aria-checked')).find((c) => c)),
      'true',
      'YouTube\'s Loop is checked',
    );
    await closeMenu();
    // Only the short opened as a video: a reload of the page does not loop again.
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    await waitForVideo();
    await sleep(2000);
    assert.equal(await page.evaluate(() => document.querySelector('#movie_player video').loop), false, 'once');
    await resetSettings();
  });

  block('compact SponsorBlock button', { sponsorBlock: true });
  const sbVisible = () =>
    page.evaluate(() =>
      Object.fromEntries(
        ['.controlsplus-sponsorblock-button', '#startSegmentButton', '#infoButton', '#cancelSegmentButton', '#submitButton', '#deleteButton'].map((sel) => {
          const el = document.querySelector(`#movie_player .ytp-right-controls ${sel}`);
          return [sel.replace(/^[#.]/, ''), !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0];
        }),
      ),
    );
  const sbShowControls = async () => {
    await page.mouse.move(400, 400);
    await page.mouse.move(420, 420);
    await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
    await sleep(300);
  };
  const sbButton = '#movie_player .controlsplus-sponsorblock-button';
  const popupOpen = () => page.evaluate(() => !!document.getElementById('sponsorBlockPopupContainer'));
  const youtubeMenuOpen = () =>
    page.evaluate(() => [...document.querySelectorAll('.ytp-contextmenu')].some((m) => m.style.display !== 'none' && m.getClientRects().length > 0));
  const enableCompactSponsorBlock = async () => {
    await changeSettings((s) => {
      s.sponsorBlock = { compactButton: true };
    });
    await page.waitForSelector(sbButton, { timeout: 5000 });
  };

  await step('SponsorBlock: off by default its own buttons show; on, our shield button with a three-line tooltip stands in for them', async () => {
    await resetSettings();
    await page.waitForSelector('#movie_player #startSegmentButton', { timeout: 20000 });
    await sbShowControls();
    const before = await sbVisible();
    assert.equal(before['startSegmentButton'], true, 'SponsorBlock\'s start button');
    assert.equal(before['controlsplus-sponsorblock-button'], false, 'no button of ours');
    await enableCompactSponsorBlock();
    await sbShowControls();
    const on = await sbVisible();
    assert.deepEqual(on, {
      'controlsplus-sponsorblock-button': true,
      startSegmentButton: false,
      infoButton: false,
      cancelSegmentButton: false,
      submitButton: false,
      deleteButton: false,
    });
    const pos = await center(sbButton);
    await page.mouse.move(pos.x, pos.y);
    await sleep(400);
    const tooltip = await page.evaluate(() => {
      const t = document.querySelector('#movie_player .controlsplus-toast--tooltip');
      return { shown: !!t && !t.hidden, text: t?.querySelector('.controlsplus-toast-text').textContent, lines: t ? Math.round(t.querySelector('.controlsplus-toast-text').getBoundingClientRect().height / parseFloat(getComputedStyle(t.querySelector('.controlsplus-toast-text')).lineHeight)) : 0 };
    });
    assert.equal(tooltip.shown, true);
    assert.equal(tooltip.text, 'SponsorBlock\nLeft click to record a section\nMiddle or right click to open the popup');
    assert.equal(tooltip.lines, 3, 'three lines');
    await shot('sponsorblock-compact', { clip: { x: 0, y: 600, width: 1000, height: 220 } });
  });

  await step('SponsorBlock: left click records a segment with SponsorBlock\'s own buttons; ours is back once it is deleted', async () => {
    await resetSettings();
    await enableCompactSponsorBlock();
    await sbShowControls();
    const pos = await center(sbButton);
    await page.mouse.click(pos.x, pos.y);
    await sleep(800);
    await sbShowControls();
    const recording = await sbVisible();
    assert.equal(recording['controlsplus-sponsorblock-button'], false, 'ours hidden while recording');
    assert.equal(recording.startSegmentButton, true, 'SponsorBlock\'s end button');
    assert.equal(recording.cancelSegmentButton, true);
    assert.equal(recording.infoButton, false, 'no sliding info button');
    assert.equal(await page.evaluate(() => document.querySelector('#startSegmentButton').title), 'End Segment Now');
    await shot('sponsorblock-recording', { clip: { x: 0, y: 600, width: 1000, height: 220 } });
    await page.evaluate(() => document.querySelector('#startSegmentButton').click());
    await sleep(800);
    const ended = await sbVisible();
    assert.equal(ended.deleteButton, true, 'submit or delete the segment');
    assert.equal(ended['controlsplus-sponsorblock-button'], false);
    page.once('dialog', (d) => d.accept());
    await page.evaluate(() => document.querySelector('#deleteButton').click());
    await sleep(1000);
    await sbShowControls();
    const idle = await sbVisible();
    assert.equal(idle['controlsplus-sponsorblock-button'], true, 'ours is back');
    assert.equal(idle.startSegmentButton, false);
    assert.equal(idle.deleteButton, false);
  });

  await step('SponsorBlock: right and middle click on our button open SponsorBlock\'s popup, without YouTube\'s menu', async () => {
    await resetSettings();
    await enableCompactSponsorBlock();
    for (const button of ['right', 'middle']) {
      await openYouTube();
      await page.waitForSelector(sbButton, { timeout: 20000 });
      await sbShowControls();
      assert.equal(await popupOpen(), false);
      const pos = await center(sbButton);
      await page.mouse.click(pos.x, pos.y, { button });
      await page.waitForFunction(() => !!document.getElementById('sponsorBlockPopupContainer'), { timeout: 5000 }).catch(() => {});
      assert.equal(await popupOpen(), true, `${button} click opens the popup`);
      assert.equal(await youtubeMenuOpen(), false, `${button} click: no YouTube menu`);
      assert.equal(await page.evaluate(() => scrollY), 0, 'no autoscroll');
    }
    await shot('sponsorblock-popup');
  });

  await step('SponsorBlock: switched off, its own buttons are back', async () => {
    await openYouTube();
    await enableCompactSponsorBlock();
    await changeSettings((s) => {
      s.sponsorBlock = {};
    });
    await sbShowControls();
    const off = await sbVisible();
    assert.equal(off['controlsplus-sponsorblock-button'], false);
    assert.equal(off.startSegmentButton, true);
    assert.equal(await page.evaluate(() => document.querySelector('#movie_player').hasAttribute('data-controlsplus-sponsorblock')), false);
  });

  block('other pages, browser preferences');
  /** Opens a YouTube page that is not a normal watch page in a new tab and checks wheel + hotkeys there. */
  const checkOtherPlayer = async (url, name) => {
    await resetSettings();
    const p = await browser.newPage();
    try {
      await p.goto(url, { waitUntil: 'domcontentloaded' });
      const sel = '.html5-video-player video';
      await p.waitForFunction(
        (s) => [...document.querySelectorAll(s)].some((v) => v.readyState >= 1 && v.getClientRects().length),
        { timeout: 30000 },
        sel,
      );
      await sleep(2000);
      const r = () => p.evaluate((s) => [...document.querySelectorAll(s)].find((v) => v.getClientRects().length).playbackRate, sel);
      const before = await r();
      const cancelled = await p.evaluate((s) => {
        const v = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length);
        return !v.dispatchEvent(new WheelEvent('wheel', { deltaY: -3, deltaMode: 1, ctrlKey: true, bubbles: true, cancelable: true }));
      }, sel);
      await sleep(200);
      assert.ok(cancelled, 'Ctrl + wheel taken');
      assert.equal(await r(), Math.round((before + 0.1) * 100) / 100, 'Ctrl + wheel');
      await p.evaluate(() => document.activeElement?.blur());
      await p.keyboard.press('d');
      await sleep(200);
      assert.equal(await r(), Math.round((before + 0.2) * 100) / 100, 'hotkey D');
      await p.screenshot({ path: path.join(SHOTS, `${name}.png`) });
      await p.keyboard.press('r');
      await sleep(200);
      assert.equal(await r(), 1, 'hotkey R');
      if (name === 'shorts') {
        // ↑ and ↓ switch shorts there: our volume keys leave them to YouTube, also in the player.
        for (const inPlayer of [false, true]) {
          await p.evaluate((focusPlayer) => {
            document.activeElement?.blur();
            if (focusPlayer) [...document.querySelectorAll('.html5-video-player')].find((x) => x.getClientRects().length).focus();
            window.__arrow = null;
            document.addEventListener('keydown', (e) => (window.__arrow ??= { key: e.key, prevented: e.defaultPrevented }), { capture: true, once: true });
          }, inPlayer);
          await p.keyboard.press('ArrowDown');
          await sleep(200);
          assert.deepEqual(await p.evaluate(() => window.__arrow), { key: 'ArrowDown', prevented: false }, `↓ reaches YouTube (in the player: ${inPlayer})`);
        }
      }
    } finally {
      await p.close();
      await page.bringToFront();
    }
  };

  // Only without uBlock Origin; YouTube does not show an ad every time.
  await step('ads: the speed is right after the ad', async () => {
    if (!ublockDisabled()) return console.log('     skipped: needs NO_UBLOCK=1');
    await changeSettings((s) => (s.speed = { customDefault: true, defaultSpeed: 1.5 }));
    const p = await browser.newPage();
    try {
      // A popular music video gets ads more often than the default test video.
      await p.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('#movie_player', { timeout: 30000 });
      const ad = () => p.evaluate(() => document.querySelector('#movie_player').classList.contains('ad-showing'));
      const end = Date.now() + 8000;
      while (!(await ad()) && Date.now() < end) await sleep(300);
      if (!(await ad())) return console.log('     skipped: YouTube showed no ad this time');
      await p.screenshot({ path: path.join(SHOTS, 'ad.png') });
      const adEnd = Date.now() + 90000;
      while ((await ad()) && Date.now() < adEnd) {
        await p.evaluate(() => document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click());
        await sleep(500);
      }
      assert.equal(await ad(), false, 'ad over');
      await sleep(2000);
      assert.equal(await video((v) => v.playbackRate, p), 1.5, 'default speed after the ad');
      assert.equal(await p.evaluate(() => !!document.querySelector('.controlsplus-speed-button')), true, 'button there');
    } finally {
      await p.close();
      await page.bringToFront();
      await resetSettings();
    }
  });

  await step('Shorts: wheel with modifier and hotkeys', async () => {
    await checkOtherPlayer('https://www.youtube.com/shorts/', 'shorts');
  });

  await step('follows the browser: dark mode and reduced motion', async () => {
    const b2 = await launch({
      'ui.systemUsesDarkTheme': 1,
      'layout.css.prefers-color-scheme.content-override': 0,
      'ui.prefersReducedMotion': 1,
    });
    try {
      if (!ublockDisabled()) await b2.installExtension(await ensureUblock());
      await b2.installExtension(EXT);
      const p = await b2.newPage();
      await p.setViewport({ width: 900, height: 1900 });
      await p.goto(BASE + 'options.html', { timeout: 3000 }).catch(() => {});
      await p.waitForSelector('#speed-step option');
      const look = await p.evaluate(() => ({
        dark: matchMedia('(prefers-color-scheme: dark)').matches,
        background: getComputedStyle(document.body).backgroundColor,
        reduce: document.documentElement.classList.contains('reduce-motion'),
      }));
      assert.deepEqual(look, { dark: true, background: 'rgb(15, 15, 15)', reduce: true });
      await p.screenshot({ path: path.join(SHOTS, 'settings-dark.png') });
      await p.evaluate(() => (location.hash = 'hotkeys'));
      await sleep(300);
      await p.screenshot({ path: path.join(SHOTS, 'hotkeys-dark.png'), clip: { x: 0, y: 0, width: 900, height: 1200 } });
      const pop = await b2.newPage();
      await pop.setViewport({ width: 340, height: 340 });
      await pop.goto(BASE + 'popup.html', { timeout: 3000 }).catch(() => {});
      await pop.waitForSelector('#sections .card');
      await pop.screenshot({ path: path.join(SHOTS, 'popup-dark.png') });
      // Player: "System default" follows the browser's reduced motion.
      await p.evaluate(`browser.storage.sync.set({ 'controlsplus.settings': { speed: { customDefault: true, defaultSpeed: 4 } } })`);
      let yt = await b2.newPage();
      await yt.goto('https://www.youtube.com/robots.txt');
      if (!ublockDisabled()) await sleep(5000);
      await yt.setCookie({ name: 'SOCS', value: 'CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg', domain: '.youtube.com' });
      await yt.goto(VIDEO, { waitUntil: 'domcontentloaded' });
      await yt.waitForSelector('.controlsplus-speed-button', { timeout: 30000 });
      await yt.waitForFunction(() => document.querySelector('#movie_player video')?.playbackRate === 4, { timeout: 30000 });
      const cls = await yt.evaluate(() => [...document.querySelector('.controlsplus-speed-button').classList]);
      assert.ok(cls.includes('controlsplus-reduced-motion') && !cls.includes('controlsplus-shake'), cls.join(' '));
    } finally {
      await b2.close();
    }
  });
} finally {
  await browser?.close();
  site.close();
}

console.log(failures ? `\n${failures} step(s) failed` : '\nall steps passed');
console.log(`Screenshots: ${SHOTS}`);
process.exit(failures ? 1 : 0);
