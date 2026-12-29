/*
 * Checks the built extension on the sites added in 0.2. YouTube and Bilibili have check.mjs.
 *   node tests/live/extension-sites.mjs tiktok|acfun|twitch
 * A captcha or a login ends the check; it is not bypassed.
 */
import { mkdir } from 'node:fs/promises';
import { sleep, start } from './browser.mjs';

const site = process.argv[2];
const [url, player] = {
  tiktok: ['https://www.tiktok.com/foryou', '[data-e2e="feed-video"]'],
  acfun: ['https://www.acfun.cn/v/ac48815505', '#ACPlayer .container-player'],
  twitch: ['https://www.twitch.tv/videos/2969051313', '[data-a-target="video-player"]'],
}[site];
await mkdir('.tmp/live', { recursive: true });
const { page, rules, close } = await start();
let failed = 0;
const check = (label, ok, detail = '') => { if (!ok) failed++; console.log(`[${site}] ${ok ? 'ok  ' : 'FAIL'} ${label}`, detail); };
const rate = () => page.evaluate((css) => document.querySelector(`${css} video`)?.playbackRate, player);
const chip = page.locator('[data-upspeed] .us-chip');
const row = page.locator('.us-defaults .us-default').nth(1);

async function openPanel() {
  const box = await page.locator(player).first().boundingBox({ timeout: 20_000 });
  await chip.waitFor({ state: 'attached', timeout: 20_000 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 3 + 20, { steps: 3 });
  await chip.click({ timeout: 10_000 });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-upspeed]')].some((host) => {
    const name = host.shadowRoot.querySelectorAll('.us-default')[1]?.querySelector('b')?.textContent;
    return name && !/…|未能识别/.test(name);
  }), null, { timeout: 15_000 });
}

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await openPanel();
  check('creator identified', true, await row.innerText());
  await page.locator('.us-preset button').nth(2).click();
  await sleep(1500);
  const saved = await rules();
  check('speed applied and saved by default', await rate() === 1.5 && Object.values(saved).join() === '1.5' && Object.keys(saved)[0].startsWith(`${site}:`), JSON.stringify(saved));
  await page.screenshot({ path: `.tmp/live/extension-${site}.png` });
  if (site !== 'tiktok') { // the feed starts with another video each time
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openPanel();
    await sleep(1000);
    check('kept after reload', await rate() === 1.5);
  }
  await page.locator('.us-check').uncheck();
  await page.locator('.us-preset button').nth(3).click();
  await sleep(1500);
  check('unchecked: only this video', await rate() === 2 && Object.values(await rules()).join() === '1.5');
} catch (error) {
  const refused = await page.locator('[class*="captcha" i]:visible, [data-e2e="login-title"]:visible').count();
  if (refused) console.log(`[${site}] NOT TESTED: everything after this point, the site asks for a captcha or a login`);
  else check('run completed', false, error.message.split('\n').slice(0, 3).join(' '));
  await page.screenshot({ path: `.tmp/live/extension-${site}-error.png` }).catch(() => {});
}
await close();
process.exit(failed ? 1 : 0);
