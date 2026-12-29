/*
 * Checks a finished build against the real sites. Needs a network connection and a Chromium
 * (`pnpm exec playwright install chromium`, or CHROMIUM_PATH). Not part of `pnpm check`,
 * because the sites change and may refuse automated browsers.
 *
 *   node tests/live/check.mjs bilibili|bilibili-parts|youtube [extension|userscript]
 */
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { sleep, start } from './browser.mjs';

const [scenario = 'bilibili', build = 'extension'] = process.argv.slice(2);
if (!['bilibili', 'bilibili-parts', 'youtube'].includes(scenario) || !['extension', 'userscript'].includes(build)) {
  console.error('Usage: node tests/live/check.mjs bilibili|bilibili-parts|youtube [extension|userscript]');
  process.exit(2);
}
const youtube = scenario === 'youtube';
const shots = path.resolve('.tmp/live');
await mkdir(shots, { recursive: true });

const browser = await start({ build, locale: youtube ? 'en-US' : 'zh-CN' });
const { page } = browser;
let failed = 0;
const started = Date.now();
const log = (...args) => console.log(`[${scenario}/${build} ${((Date.now() - started) / 1000).toFixed(1)}s]`, ...args);

/** What the page shows and does right now, read from the outside. */
const look = () => page.evaluate((yt) => {
  const player = document.querySelector(yt ? '#movie_player' : '.bpx-player-container');
  const chip = player?.querySelector('[data-upspeed]')?.shadowRoot.querySelector('.us-chip');
  const panel = [...(player?.querySelectorAll('[data-upspeed]') ?? [])].map((e) => e.shadowRoot.querySelector('.us-panel')).find(Boolean);
  return {
    video: yt ? new URLSearchParams(location.search).get('v') : location.pathname.split('/')[2] + location.search.replace(/[?&](spm_id_from|trackid|vd_source)=[^&]*/g, ''),
    rate: player?.querySelector('video')?.playbackRate ?? null,
    source: chip?.getAttribute('aria-label')?.split(/，|, /)[1] ?? null,
    creator: panel?.querySelector('.us-default b')?.textContent ?? null,
    ad: !!player?.classList.contains('ad-showing'),
    blocked: yt ? player?.getPlayerResponse?.()?.playabilityStatus?.reason ?? null : null,
  };
}, youtube);

async function until(label, test, timeout = 12_000) {
  const end = Date.now() + timeout;
  let state;
  do {
    state = await look().catch(() => ({})); // the page may be navigating
    if (test(state)) {
      log('ok  ', label, JSON.stringify(state));
      return state;
    }
    await sleep(100);
  } while (Date.now() < end);
  failed++;
  log('FAIL', label, JSON.stringify(state));
  await page.screenshot({ path: `${shots}/${scenario}-${build}-fail${failed}.png` });
  return state;
}
function check(label, value) {
  if (!value) failed++;
  log(value ? 'ok  ' : 'FAIL', label);
}

const names = youtube
  ? { temporary: 'This video only', creator: 'Creator speed', none: "Player's own speed" }
  : { temporary: '仅本视频', creator: '博主倍速', none: '播放器原速' };
const area = youtube ? '#movie_player' : '.bpx-player-container';
const showControls = async () => {
  const box = await page.locator(area).boundingBox();
  await page.mouse.move(box.x + 200, box.y + 150);
  await page.mouse.move(box.x + 220, box.y + 170);
};
/** Bilibili asks visitors to sign in after a while; close that dialog like a person would. */
await page.addLocatorHandler(page.locator('.bili-mini-close-icon'), (close) => close.click());

async function openPanel() {
  await showControls();
  await page.locator(`${area} .us-chip`).click({ timeout: 8000 });
  await page.locator('.us-panel').waitFor();
}
const pick = (speed) => page.locator('.us-presets button', { hasText: new RegExp(`^${Number.isInteger(+speed) ? (+speed).toFixed(1) : speed}$`) }).click();
const autoSave = page.locator('.us-check');
const storedRule = async (key) => (await browser.rules())[key];
const waitRule = async (key, speed) => {
  for (let i = 0; i < 40 && await storedRule(key) !== speed; i++) await sleep(100);
  return await storedRule(key) === speed;
};

try {
  if (scenario === 'bilibili') {
    await page.goto('https://www.bilibili.com/video/BV1GJ411x7h7', { waitUntil: 'domcontentloaded' });
    await until('button appears, player untouched', (s) => s.source === names.none && s.rate === 1);
    await openPanel();
    const first = await until('creator identified', (s) => s.creator === '索尼音乐中国');
    check('auto-save is on by default', await autoSave.isChecked());
    await autoSave.uncheck();
    await pick('1.5');
    await until('preset is temporary', (s) => s.rate === 1.5 && s.source === names.temporary);
    check('nothing saved yet', Object.keys(await browser.rules()).length === 0);
    await autoSave.check();
    await until('checking saves for the creator', (s) => s.source === names.creator);
    check('rule stored by UID', await waitRule('bilibili:486906719', 1.5));
    // Drag the slider: the speed follows, the end position is saved
    const track = await page.locator('.us-slider').boundingBox();
    await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width * 0.8, track.y + track.height / 2, { steps: 8 });
    const dragged = await until('player follows the slider', (s) => s.rate > 2 && s.rate < 3);
    check('not saved while dragging', await storedRule('bilibili:486906719') === 1.5);
    await page.mouse.up();
    check('saved on release', await waitRule('bilibili:486906719', dragged.rate));
    await pick('1.5');
    check('checked: preset saved', await waitRule('bilibili:486906719', 1.5));
    await page.keyboard.press('Escape');
    check('Escape closes the panel', await page.locator('.us-popover').isHidden());

    await page.locator('.rec-list a[href*="/video/BV"], .recommend-list-v1 a[href*="/video/BV"]').first().click();
    await until('next video starts at 1×, not at the old speed', (s) => s.video !== first.video && s.rate === 1 && s.source === names.none, 3000);
    await openPanel();
    await until('new creator identified, still 1×', (s) => s.creator && s.creator !== first.creator && !s.creator.includes('…') && s.rate === 1);
    await sleep(3000);
    await until('stays 1×', (s) => s.rate === 1, 100);
    check('switching while checked saved nothing', Object.keys(await browser.rules()).length === 1);
    await autoSave.uncheck();

    await page.goBack();
    await until('back to the first creator: rule applied', (s) => s.video === first.video && s.rate === 1.5 && s.source === names.creator, 15_000);
    await sleep(5500);
    await showControls();
    const choice = page.locator('.bpx-player-ctrl-playbackrate-menu-item[data-value="2"]');
    await page.locator('.bpx-player-ctrl-playbackrate').hover();
    await sleep(500);
    // Visitors who are not signed in may be refused the menu and the shortcut (since late 2026).
    // The site's player API then stands in for them.
    if (await choice.isVisible()) await choice.click();
    else {
      log('LIMIT', 'Bilibili offers its speed menu only after signing in; using its player API instead');
      await page.evaluate(() => window.player.setPlaybackRate(2));
    }
    await until('change by the site’s own control is temporary', (s) => s.rate === 2 && s.source === names.temporary);
    await sleep(3000);
    await until('and is not fought', (s) => s.rate === 2, 100);
    check('rule unchanged', (await browser.rules())['bilibili:486906719'] === 1.5);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await until('rule applied after a reload', (s) => s.rate === 1.5 && s.source === names.creator);
  } else if (scenario === 'bilibili-parts') {
    await page.goto('https://www.bilibili.com/video/BV1bK411W797', { waitUntil: 'domcontentloaded' });
    await until('button appears', (s) => s.source === names.none);
    await openPanel();
    const first = await until('creator identified', (s) => s.creator && !s.creator.includes('…'));
    await pick('2'); // auto-save is on by default
    await until('rule saved', (s) => s.source === names.creator && s.rate === 2);
    await autoSave.uncheck();
    await pick('1.25');
    await until('temporary change on top', (s) => s.rate === 1.25 && s.source === names.temporary);
    await sleep(2500); // until the page's own scripts are running
    // The list scrolls inside its own box, so use the element's own click.
    await page.locator('.video-pod__item').nth(3).evaluate((item) => item.click());
    await until('another part of the same video keeps the temporary speed', (s) => s.video !== first.video && s.rate === 1.25);
    await sleep(4000);
    await until('still so after loading', (s) => s.rate === 1.25 && s.source === names.temporary, 100);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await until('rule applies after a reload', (s) => s.rate === 2 && s.source === names.creator);
  } else {
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { waitUntil: 'domcontentloaded' });
    const shown = await until('button appears', (s) => s.source !== null || s.blocked, 20_000);
    if (shown.blocked) throw new Error(`YouTube refuses to play: ${shown.blocked}`);
    await until('no ad', (s) => !s.ad, 40_000);
    await openPanel();
    await page.screenshot({ path: `${shots}/youtube-${build}-panel.png` });
    const first = await until('creator identified', (s) => s.creator === 'Rick Astley');
    check('auto-save is on by default', await autoSave.isChecked());
    await autoSave.uncheck();
    await pick('1.5');
    await until('preset is temporary', (s) => s.rate === 1.5 && s.source === names.temporary);
    check('nothing saved yet', Object.keys(await browser.rules()).length === 0);
    await autoSave.check();
    await until('checking saves for the creator', (s) => s.source === names.creator);
    check('rule stored by Channel ID', await waitRule('youtube:UCuAXFkgsw1L7xaCfnd5JJOw', 1.5));
    await page.keyboard.press('Escape');
    check('Escape closes the panel', await page.locator('.us-popover').isHidden());
    await page.locator('ytd-watch-metadata h1').waitFor({ timeout: 20_000 });
    await page.keyboard.press('Shift+<');
    check('checked: site shortcut saved', await waitRule('youtube:UCuAXFkgsw1L7xaCfnd5JJOw', 1.25));
    await page.keyboard.press('Shift+>');
    check('checked: and back', await waitRule('youtube:UCuAXFkgsw1L7xaCfnd5JJOw', 1.5));
    await openPanel();
    await autoSave.uncheck();
    await page.keyboard.press('Escape');

    await sleep(5500);
    await page.keyboard.press('Shift+<');
    await until('site shortcut is temporary', (s) => s.rate === 1.25 && s.source === names.temporary);
    check('rule unchanged', (await browser.rules())['youtube:UCuAXFkgsw1L7xaCfnd5JJOw'] === 1.5);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('ytd-watch-metadata h1').waitFor({ timeout: 20_000 });
    await until('no ad after the reload', (s) => s.source !== null && !s.ad, 90_000);
    await until('rule applied after a reload', (s) => s.rate === 1.5 && s.source === names.creator);
    await page.keyboard.press('Shift+<');
    await sleep(1500);
    await until('site shortcut right after loading is respected', (s) => s.rate === 1.25 && s.source === names.temporary, 100);

    const next = page.locator('#related a[href^="/watch"]:visible').filter({ hasNotText: /Rick Astley|Mix/ }).filter({ hasText: /\w/ }).first();
    await next.click();
    await until('address changed: old speed gone', (s) => s.video !== first.video && s.rate === 1, 5000);
    await sleep(1500);
    await openPanel().catch(() => {}); // the player has no controls if YouTube refuses the video
    const second = await until('next video loads or is refused', (s) => s.blocked || (s.creator && s.creator !== first.creator && !s.creator.includes('…')), 15_000);
    if (second.blocked) log('LIMIT', `YouTube refused the second video: ${second.blocked}`);
    await until('no rule for this creator: 1×', (s) => s.rate === 1, 1000);
    await page.goBack();
    const back = await until('back to the first creator: rule applied', (s) => s.blocked || (s.video === first.video && s.rate === 1.5 && s.source === names.creator), 15_000);
    if (back.blocked) log('LIMIT', `YouTube refused to play again: ${back.blocked}`);
  }
} catch (error) {
  failed++;
  log('FAIL', error.message.split('\n')[0]);
  await page.screenshot({ path: `${shots}/${scenario}-${build}-error.png` }).catch(() => {});
}
await browser.close();
log(failed ? `${failed} problem(s)` : 'all checks passed');
process.exit(failed ? 1 : 0);
