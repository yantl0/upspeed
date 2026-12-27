// Shared by the live checks: starts a real Chromium with an empty temporary profile.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const dist = path.resolve(import.meta.dirname, '../../dist');
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Just enough of the userscript API, kept in localStorage. Tampermonkey itself is not involved. */
function gmShim() {
  const PREFIX = 'gm-shim:';
  Object.assign(window, {
    unsafeWindow: window,
    GM_getValue: (key) => JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') ?? undefined,
    GM_setValue: (key, value) => localStorage.setItem(PREFIX + key, JSON.stringify(value)),
    GM_deleteValue: (key) => localStorage.removeItem(PREFIX + key),
    GM_listValues: () => Object.keys(localStorage).filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length)),
    GM_addValueChangeListener: () => 0,
    GM_registerMenuCommand: (_name, run) => { window.openUpSpeedManager = run; },
    GM_xmlhttpRequest: ({ url, onload, onerror }) => {
      fetch(url).then(async (r) => onload({ status: r.status, responseText: await r.text() })).catch(onerror);
    },
  });
}

export async function start({ build = 'extension', locale = 'zh-CN', colorScheme = 'light' } = {}) {
  const profile = await mkdtemp(path.join(tmpdir(), 'upspeed-live-'));
  const extension = path.join(dist, 'extension');
  const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_PATH,
    headless: process.env.HEADLESS === '1',
    locale, colorScheme,
    viewport: { width: 1280, height: 800 },
    proxy: proxy ? { server: proxy } : undefined,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required',
      ...(build === 'extension' ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : [])],
  });
  let worker = null;
  if (build === 'extension') {
    worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  } else {
    const script = await readFile(path.join(dist, 'upspeed.user.js'), 'utf8');
    await context.addInitScript(`if (window === top && /^www\\.(youtube|bilibili)\\.com$/.test(location.hostname)) {
      (${gmShim})();
      document.addEventListener('DOMContentLoaded', () => { ${script}
      });
    }`);
  }
  const page = context.pages()[0];
  return {
    context, page, worker,
    extensionId: worker?.url().split('/')[2],
    /** All stored rules as { "platform:id": speed }. */
    async rules() {
      const all = worker
        ? await worker.evaluate(() => chrome.storage.local.get(null))
        : await page.evaluate(() => Object.fromEntries(GM_listValues().map((key) => [key, GM_getValue(key)])));
      return Object.fromEntries(Object.entries(all).filter(([key]) => key.startsWith('upspeed:rule:'))
        .map(([key, rule]) => [key.slice('upspeed:rule:'.length), rule.speed]));
    },
    async close() {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    },
  };
}
