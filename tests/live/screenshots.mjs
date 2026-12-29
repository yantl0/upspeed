/*
 * Takes the pictures in docs/screenshots from the built extension, with invented example data.
 * Also checks link lookup in the manager against the real sites, and import/export in the page.
 *   node tests/live/screenshots.mjs zh|en
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sleep, start } from './browser.mjs';

const lang = process.argv[2] === 'en' ? 'en' : 'zh';
const out = path.resolve('docs/screenshots');
await mkdir(out, { recursive: true });
const browser = await start({ locale: lang === 'zh' ? 'zh-CN' : 'en-US' });
const { context, page, worker, extensionId } = browser;
let failed = 0;
const check = (label, value) => { if (!value) failed++; console.log(`[${lang}] ${value ? 'ok  ' : 'FAIL'} ${label}`); };

const day = 86_400_000;
const uc = (letter) => `UC${letter.repeat(22)}`;
const names = lang === 'zh'
  ? ['示例科技频道', '每日英语听力（示例）', '历史慢慢讲（示例）', '厨房实验室（示例）', '示例音乐现场', '编程入门课（示例）']
  : ['Example Tech Channel', 'Daily Listening (example)', 'Slow History (example)', 'Kitchen Lab (example)', 'Example Live Music', 'Intro to Coding (example)'];
const rules = names.map((name, i) => ({
  platform: ['youtube', 'bilibili', 'tiktok', 'youtube', 'twitch', 'acfun'][i], id: i % 3 ? `10000${i}` : uc('ab'[i / 3]), name,
  speed: [1.75, 1.25, 1.5, 2, 1, 1.35][i], updatedAt: Date.UTC(2026, 11, 26) - i * 3 * day,
}));
// The popup follows the system's language, not the emulated one, so choose it explicitly.
const settings = { 'upspeed:settings': { language: lang } };
const seed = Object.fromEntries(rules.map((rule) => [`upspeed:rule:${rule.platform}:${rule.id}`, rule]));

/**
 * Opens the real toolbar popup over the active tab. Playwright does not expose popups as pages,
 * so this talks to it through the DevTools protocol.
 */
async function openPopup() {
  await page.bringToFront();
  await worker.evaluate(async () => chrome.action.openPopup({ windowId: (await chrome.windows.getLastFocused()).id }));
  const cdp = await context.newCDPSession(page);
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(100);
    target = (await cdp.send('Target.getTargets')).targetInfos.find((info) => info.url.endsWith('/popup.html'));
  }
  if (!target) throw new Error('The popup did not open');
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: false });
  let lastId = 0;
  const waiting = new Map();
  cdp.on('Target.receivedMessageFromTarget', ({ message }) => {
    const { id, result, error } = JSON.parse(message);
    if (error) waiting.get(id)?.reject(new Error(error.message));
    else waiting.get(id)?.resolve(result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++lastId, { resolve, reject });
    cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: lastId, method, params }) }).catch(reject);
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await sleep(500);
  return {
    evaluate,
    async shoot(name) {
      const { width, height } = await evaluate('(({ width, height }) => ({ width, height }))(document.body.firstElementChild.getBoundingClientRect())');
      for (const colorScheme of ['light', 'dark']) {
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: colorScheme }] });
        await sleep(200);
        const { data } = await send('Page.captureScreenshot', { clip: { x: 0, y: 0, width, height, scale: 1 } });
        await writeFile(`${out}/${name}-${lang}-${colorScheme}.png`, Buffer.from(data, 'base64'));
      }
    },
    close: () => evaluate('window.close()').catch(() => {}),
  };
}

const scheme = async (view, colorScheme) => { await view.emulateMedia({ colorScheme }); await sleep(100); };
async function shoot(view, name) {
  for (const colorScheme of ['light', 'dark']) {
    await scheme(view, colorScheme);
    await view.screenshot({ path: `${out}/${name}-${lang}-${colorScheme}.png` });
  }
}

try {
  await page.goto(`chrome-extension://${extensionId}/manager.html`);
  await page.locator('.us-nothing').waitFor();
  await shoot(page, 'manager-empty');

  // Link lookup against the real sites
  const link = page.locator('.us-add input').first();
  const add = async (text) => {
    await link.fill(text);
    await page.locator('.us-add button[type=submit]').click();
    await page.waitForFunction(() => !document.querySelector('.us-add button[type=submit]').disabled, null, { timeout: 20_000 });
    return page.locator('.us-add .us-message').textContent();
  };
  for (const [text, expected] of [
    ['https://www.youtube.com/@RickAstleyYT', 'Rick Astley'],
    ['https://www.bilibili.com/video/BV1GJ411x7h7/', '索尼音乐中国'],
    ['https://space.bilibili.com/486906719', '索尼音乐中国'],
    ['https://www.tiktok.com/@tiktok', 'TikTok'],
    ['https://www.acfun.cn/v/ac48821655', ''],
    ['https://www.twitch.tv/twitch', 'Twitch'],
  ]) {
    const message = await add(text);
    check(`add ${text}: ${message}`, message.includes(expected) && !await page.locator('.us-add .us-message.us-error').count());
  }
  check('rejects other links', /视频网站|video|支持/i.test(await add('https://example.com/@a')) && await page.locator('.us-rule').count() === 5);

  // Editing, deleting and undo
  await page.locator('.us-rule .us-edit').first().click();
  await page.locator('.us-rule-edit .us-num').fill('2.25');
  await page.keyboard.press('Enter');
  await page.locator('.us-rule-speed', { hasText: '2.25x' }).waitFor({ timeout: 3000 });
  await page.locator('.us-rule-actions button:not(.us-edit)').first().click();
  await page.locator('.us-toast button').click();
  await sleep(300);
  check('edit, delete, undo', await page.locator('.us-rule').count() === 5);

  // Import: preview, then replace; export must give the same rules back
  await worker.evaluate(() => chrome.storage.local.clear());
  await worker.evaluate((data) => chrome.storage.local.set(data), { ...seed, ...settings, 'upspeed:defaults': { global: 1.25, youtube: null, bilibili: null } /* as written by 0.1 */ });
  await page.reload();
  await page.locator('.us-rule').first().waitFor();
  await shoot(page, 'manager');
  const file = { format: 'upspeed', version: 1, defaults: { youtube: 1.5 }, rules: [{ ...rules[0], speed: 3 }, { ...rules[1], id: '777' }, { ...rules[2], speed: 'fast' }] };
  await page.locator('input[type=file]').setInputFiles({ name: 'upspeed-rules.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await page.locator('.us-dialog').waitFor();
  await shoot(page, 'import');
  await page.locator('[data-mode=merge]').click();
  await sleep(500);
  check('merge keeps the others', await page.locator('.us-rule').count() === 7);
  const download = page.waitForEvent('download');
  await page.locator('.us-buttons button').first().click();
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  check('export contains every rule and default', exported.rules.length === 7 && exported.defaults.youtube === 1.5 && exported.defaults.global === 1.25);

  // Narrow window
  await page.setViewportSize({ width: 420, height: 800 });
  await scheme(page, 'light');
  check('no sideways scrolling when narrow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `.tmp/narrow-${lang}.png` });
  await page.setViewportSize({ width: 1280, height: 800 });

  // Popup: empty page, then a real video
  await page.goto('about:blank');
  let popup = await openPopup();
  await popup.shoot('popup-empty');
  void popup.close();
  await worker.evaluate(() => chrome.storage.local.clear());
  await worker.evaluate((data) => chrome.storage.local.set(data), settings);
  await page.goto('https://www.bilibili.com/video/BV1GJ411x7h7', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  popup = await openPopup();
  const clickIn = async (selector) => { await popup.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await sleep(400); };
  const rate = () => page.evaluate(() => document.querySelector('.bpx-player-container video').playbackRate);
  check('auto-save is on by default', await popup.evaluate("document.querySelector('.us-check').checked"));
  await clickIn('.us-check');
  await clickIn('.us-preset:nth-child(3) button');
  check('popup changes the player', await rate() === 1.5);
  await clickIn('.us-panel-actions button');
  await clickIn('.us-preset:nth-child(4) button');
  check('unchecked: nothing saved', Object.keys(await browser.rules()).length === 0);
  await popup.shoot('popup');
  await clickIn('.us-check');
  check('checking again saves the rule', (await browser.rules())['bilibili:486906719'] === 2);
  await popup.shoot('popup-auto');
  await clickIn('.us-check');
  await popup.evaluate("{ const i = document.querySelector('.us-speed-input'); i.value = '1.33'; i.dispatchEvent(new Event('change')); }");
  await sleep(400);
  check('exact speed, rule and default kept', await rate() === 1.33 && (await browser.rules())['bilibili:486906719'] === 2
    && (await worker.evaluate(() => chrome.storage.local.get('upspeed:defaults')))['upspeed:defaults'].bilibili === 1.5);
  await clickIn('.us-clear');
  check('clearing falls back to the platform default', await rate() === 1.5 && Object.keys(await browser.rules()).length === 0);
  void popup.close();

  // The same panel inside the player
  const player = page.locator('.bpx-player-container');
  await page.addLocatorHandler(page.locator('.bili-mini-close-icon'), (close) => close.click()); // sign-in dialog
  await player.locator('.us-chip').click();
  await page.locator('.us-preset button').nth(3).click();
  await page.locator('.us-check').check(); // unticked above
  await sleep(400);
  await page.addStyleTag({ content: '.bpx-player-container > * > * > :not([data-upspeed]) { visibility: hidden }' }); // no video frames in the picture
  await page.locator('.us-popover').screenshot({ path: `${out}/in-page-${lang}.png` });
} catch (error) {
  failed++;
  console.log(`[${lang}] FAIL ${error.message.split('\n').slice(0, 3).join(' | ')}`);
}
await browser.close();
process.exit(failed ? 1 : 0);
