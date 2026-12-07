/*
 * End-to-end test in a real (headless) Firefox with the built extension as a temporary add-on.
 * Uses the real youtube.com, so it needs internet access.
 *
 *   pnpm install && pnpm test:browser            (builds first, takes about a minute)
 *   FIREFOX=/path/to/firefox pnpm test:browser   (different Firefox)
 *   VIDEO=<id> pnpm test:browser                 (different video)
 *   HEADLESS=0 pnpm test:browser                 (show the browser window, with sound)
 *   NO_UBLOCK=1 pnpm test:browser                (without uBlock Origin, i.e. with ads)
 *
 * Screenshots of the main steps end up in web-ext-artifacts/browser-test/.
 * Starts with a fresh profile; none of this touches your normal Firefox.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { ensureUblock, ublockDisabled } from '../scripts/ublock.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT = path.join(ROOT, '.output', 'firefox-mv3');
const SHOTS = path.join(ROOT, 'web-ext-artifacts', 'browser-test');
const ID = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).browser_specific_settings.gecko.id;
const UUID = 'e2e00000-0000-4000-8000-000000000002';
const BASE = `moz-extension://${UUID}/`;
const VIDEO = `https://www.youtube.com/watch?v=${process.env.VIDEO || 'jNQXAC9IVRw'}`;
const HEADLESS = process.env.HEADLESS !== '0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await puppeteer.launch({
  browser: 'firefox',
  executablePath: process.env.FIREFOX || '/usr/bin/firefox',
  headless: HEADLESS,
  env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  defaultViewport: { width: 1400, height: 900 },
  extraPrefsFirefox: {
    'extensions.webextensions.uuids': JSON.stringify({ [ID]: UUID }),
    'media.autoplay.default': 0,
    // Silent while running in the background.
    ...(HEADLESS && { 'media.volume_scale': '0.0' }),
    'intl.regional_prefs.use_os_locales': false,
    'intl.locale.requested': 'en-US',
  },
});

let failures = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}\n     ${err.stack.split('\n').slice(0, 3).join('\n     ')}`);
  }
}

try {
  if (!ublockDisabled()) await browser.installExtension(await ensureUblock());
  await browser.installExtension(EXT);
  const page = await browser.newPage();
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
  const hoverButton = async () => {
    await page.evaluate(() => document.querySelector('#movie_player').classList.remove('ytp-autohide'));
    const box = await page.evaluate(() => {
      const r = document.querySelector('.yontrols-speed-button').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.move(box.x, box.y);
    await sleep(300);
  };
  const clickButton = async () => {
    await page.evaluate(() => document.querySelector('.yontrols-speed-button').click());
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
  const settingsTab = await extPage('options.html');
  await page.bringToFront();
  /** Changes stored settings from the extension's own page, like the settings UI does. */
  const setSettings = (mutate) =>
    settingsTab.evaluate(`(async () => {
      const key = 'yontrols.settings';
      const data = (await browser.storage.sync.get(key))[key] ?? {};
      (${mutate})(data);
      await browser.storage.sync.set({ [key]: data });
    })()`);
  const openYouTube = async () => {
    await page.goto(VIDEO, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.yontrols-speed-button', { timeout: 30000 });
    await page
      .waitForFunction(() => document.querySelector('#movie_player video')?.readyState >= 1, { timeout: 30000 })
      .catch(async (err) => {
        console.log('     DEBUG', await page.evaluate(() => {
          const v = document.querySelector('#movie_player video');
          return JSON.stringify({ url: location.href, vis: document.visibilityState, rs: v?.readyState, src: v?.src, paused: v?.paused, cls: document.querySelector('#movie_player')?.className.slice(0, 300) });
        }), (await browser.pages()).map((x) => x.url()));
        throw err;
      });
    await page.evaluate(() => document.querySelector('#movie_player video').play().catch(() => {}));
    await sleep(1000);
  };

  // Skip the cookie consent page.
  await page.goto('https://www.youtube.com/robots.txt');
  // uBlock Origin holds back requests until its filter lists are loaded on a fresh profile.
  if (!ublockDisabled()) await sleep(5000);
  await page.setCookie({ name: 'SOCS', value: 'CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg', domain: '.youtube.com' });

  await step('speed button appears in the player controls', async () => {
    await openYouTube();
    const inControls = await page.evaluate(() => !!document.querySelector('.ytp-right-controls .yontrols-speed-button'));
    assert.ok(inControls);
    assert.equal(await rate(), 1);
  });

  await step('hover shows a native-style tooltip with speed and shortcut', async () => {
    await hoverButton();
    const tip = await page.evaluate(() => {
      const t = document.querySelector('.yontrols-toast');
      const bottom = t.querySelector('.ytp-tooltip-bottom-text');
      return {
        hidden: t.hidden,
        text: t.querySelector('.ytp-tooltip-text').textContent,
        shortcut: t.querySelector('.ytp-tooltip-keyboard-shortcut').textContent,
        background: getComputedStyle(bottom).backgroundColor,
      };
    });
    assert.equal(tip.hidden, false);
    assert.equal(tip.text, '1×');
    assert.equal(tip.shortcut, 'R');
    assert.notEqual(tip.background, 'rgba(0, 0, 0, 0)', 'YouTube styles the tooltip');
    await shot('tooltip', { clip: { x: 600, y: 600, width: 450, height: 180 } });
  });

  await step('wheel over the button changes speed by 0.1 per notch', async () => {
    await wheelSteps('.yontrols-speed-button', 5);
    assert.equal(await rate(), 1.5);
    await wheelSteps('.yontrols-speed-button', -2);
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
    assert.ok(await page.evaluate(() => document.querySelector('.yontrols-speed-button').classList.contains('yontrols-shake')));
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

  await step('settings changes apply live (step size, fixed click speed)', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, step: 0.25, clickMode: 'fixed', clickSpeed: 2 };
    });
    await sleep(500);
    await wheelSteps('.yontrols-speed-button', 1);
    assert.equal(await rate(), 1.15);
    await clickButton();
    assert.equal(await rate(), 2);
    await clickButton();
    assert.equal(await rate(), 1);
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
    await wheelSteps('.yontrols-speed-button', 1);
    const speed = await rate();
    await openYouTube();
    assert.equal(await rate(), speed);
  });

  await step('keep speed globally carries over to a new tab', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, onNewVideo: 'global' };
    });
    await sleep(500);
    await wheelSteps('.yontrols-speed-button', 2);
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
    assert.equal(await page.evaluate(() => document.querySelector('.yontrols-speed-button')), null);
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
    assert.equal(await page.evaluate(() => document.querySelector('.yontrols-speed-button')), null);
  });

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

  await step('removing a hotkey needs a second click', async () => {
    const p = (await browser.pages()).find((x) => x.url().includes('options.html#hotkeys'));
    const rows = () => p.evaluate(() => document.querySelectorAll('.hotkey-row').length);
    const removeButton = () =>
      p.evaluate(() => {
        const b = document.querySelector('.hotkey-row button:last-of-type');
        b.focus();
        b.click();
        return b.textContent;
      });
    const before = await rows();
    const label = await removeButton();
    assert.equal(await rows(), before, 'first click only asks');
    assert.notEqual(label, 'Remove');
    await removeButton();
    await sleep(300);
    assert.equal(await rows(), before - 1);
  });

  await step('popup renders', async () => {
    const p = await extPage('popup.html', { width: 300, height: 220 });
    await p.waitForSelector('#features input');
    await p.screenshot({ path: path.join(SHOTS, 'popup.png') });
  });
} finally {
  await browser.close();
}

console.log(failures ? `\n${failures} step(s) failed` : '\nall steps passed');
console.log(`Screenshots: ${SHOTS}`);
process.exit(failures ? 1 : 0);
