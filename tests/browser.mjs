/*
 * End-to-end test in a real (headless) Firefox with the built extension as a temporary add-on.
 * Uses the real youtube.com, so it needs internet access.
 *
 *   pnpm install && pnpm test:browser            (builds first, takes about a minute)
 *   FIREFOX=/path/to/firefox pnpm test:browser   (different Firefox)
 *   VIDEO=<id> pnpm test:browser                 (different video)
 *   HEADLESS=0 pnpm test:browser                 (show the browser window)
 *
 * Screenshots of the main steps end up in web-ext-artifacts/browser-test/.
 * Starts with a fresh profile; none of this touches your normal Firefox.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT = path.join(ROOT, '.output', 'firefox-mv3');
const SHOTS = path.join(ROOT, 'web-ext-artifacts', 'browser-test');
const ID = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).browser_specific_settings.gecko.id;
const UUID = 'e2e00000-0000-4000-8000-000000000002';
const BASE = `moz-extension://${UUID}/`;
const VIDEO = `https://www.youtube.com/watch?v=${process.env.VIDEO || 'jNQXAC9IVRw'}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await puppeteer.launch({
  browser: 'firefox',
  executablePath: process.env.FIREFOX || '/usr/bin/firefox',
  headless: process.env.HEADLESS !== '0',
  env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  defaultViewport: { width: 1400, height: 900 },
  extraPrefsFirefox: {
    'extensions.webextensions.uuids': JSON.stringify({ [ID]: UUID }),
    'media.autoplay.default': 0,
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
    await page.waitForFunction(() => document.querySelector('#movie_player video')?.readyState >= 1, { timeout: 30000 });
    await page.evaluate(() => document.querySelector('#movie_player video').play().catch(() => {}));
    await sleep(1000);
  };

  // Skip the cookie consent page.
  await page.goto('https://www.youtube.com/robots.txt');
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

  await step('hiding the button keeps wheel control', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, showButton: false };
    });
    await sleep(500);
    assert.equal(await page.evaluate(() => document.querySelector('.yontrols-speed-button')), null);
    await wheelSteps('#movie_player video', 2, { ctrlKey: true });
    assert.equal(await rate(), 1.5);
  });

  await step('disabling the feature removes everything', async () => {
    await setSettings((s) => {
      s.speed = { ...s.speed, enabled: false, showButton: true };
    });
    await sleep(500);
    await wheelSteps('#movie_player video', 2, { ctrlKey: true });
    assert.equal(await rate(), 1.5);
    assert.equal(await page.evaluate(() => document.querySelector('.yontrols-speed-button')), null);
  });

  await step('settings page renders both pages', async () => {
    const p = await extPage('options.html', { width: 900, height: 1900 });
    await p.waitForSelector('#speed-step option');
    const steps = await p.evaluate(() => [...document.querySelectorAll('#speed-step option')].map((o) => o.value));
    assert.ok(steps.includes('0.01') && steps.includes('1'));
    await p.screenshot({ path: path.join(SHOTS, 'settings.png') });
    await p.evaluate(() => (location.hash = 'hotkeys'));
    await sleep(300);
    assert.ok(await p.evaluate(() => !document.querySelector('[data-page="hotkeys"]').hidden));
    await p.screenshot({ path: path.join(SHOTS, 'hotkeys.png') });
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
