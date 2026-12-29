/*
 * Installs dist/upspeed.user.js into the real Tampermonkey, in a Chromium with an empty temporary
 * profile, and uses it on the real sites. Nothing of the userscript API is simulated here.
 *
 *   curl -L -o .tmp/tampermonkey.crx "https://clients2.google.com/service/update2/crx?response=redirect&prodversion=148.0.0.0&acceptformat=crx2,crx3&x=id%3Ddhdgffkkebhmkfjojejmpbldmpobfkfo%26uc"
 *   node tests/live/tampermonkey.mjs <scenario> .tmp/tampermonkey.crx
 *
 * Scenarios: youtube, youtube-ads, bilibili, tiktok, tiktok-feed, acfun, twitch. They are independent, so
 * several can run at the same time. If a site asks for a login or a captcha, the run stops and says so.
 *
 * CHROMIUM_PATH picks the browser, HEADLESS=1 hides its window.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const [scenario, crx] = process.argv.slice(2);
const SCENARIOS = ['youtube', 'youtube-ads', 'bilibili', 'tiktok', 'tiktok-feed', 'acfun', 'twitch'];
if (!SCENARIOS.includes(scenario) || !crx) {
  console.error(`Usage: node tests/live/tampermonkey.mjs ${SCENARIOS.join('|')} <tampermonkey.crx>`);
  process.exit(2);
}
const TAMPERMONKEY_ID = 'dhdgffkkebhmkfjojejmpbldmpobfkfo';
const youtube = scenario.startsWith('youtube');

/** `player` holds the current video, `author` is where the site itself names the creator. */
const SITE = {
  youtube: {
    player: '#movie_player', author: 'ytd-watch-metadata #channel-name', start: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    link: 'https://www.youtube.com/@YouTube',
  },
  bilibili: {
    player: '.bpx-player-container', author: '.up-name, .staff-name', start: 'https://www.bilibili.com/video/BV1GJ411x7h7',
    link: 'https://www.bilibili.com/video/BV1bK411W797',
  },
  tiktok: {
    player: 'article[data-e2e="recommend-list-item-container"]', author: 'article[data-e2e="recommend-list-item-container"]',
    start: scenario === 'tiktok-feed' ? 'https://www.tiktok.com/foryou' : 'https://www.tiktok.com/@7amci/video/7723572517574610197',
    link: 'https://www.tiktok.com/@tiktok',
  },
  acfun: {
    player: '#ACPlayer .container-player', author: '.up-area .up-name', start: 'https://www.acfun.cn/v/ac48815505',
    link: 'https://www.acfun.cn/v/ac48821655',
  },
  twitch: {
    player: '[data-a-target="video-player"]', author: 'h1.tw-title', start: 'https://www.twitch.tv/videos/2969051313',
    link: 'https://www.twitch.tv/twitch',
  },
}[scenario.split('-')[0]];
const site = scenario.split('-')[0];
class Refused extends Error {}
const shots = path.resolve('.tmp/live');
const script = path.resolve(import.meta.dirname, '../../dist/upspeed.user.js');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const started = Date.now();
const log = (...args) => console.log(`[${scenario} ${((Date.now() - started) / 1000).toFixed(1)}s]`, ...args);
let failed = 0;
let untested = '';
const check = (label, ok, detail = '') => {
  if (!ok) failed++;
  log(ok ? 'ok  ' : 'FAIL', label, detail);
  return ok;
};

/** The public key in the CRX header gives the unpacked copy the extension's official ID. */
async function unpack(file, target) {
  const data = await readFile(file);
  const header = data.subarray(12, 12 + data.readUInt32LE(8));
  const toId = (key) => createHash('sha256').update(key).digest('hex').slice(0, 32)
    .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
  let key;
  for (let i = 0; i < header.length - 4 && !key; i++) {
    // A DER sequence with a length of one or two bytes
    const size = header[i] !== 0x30 ? 0 : header[i + 1] === 0x81 ? 3 + header[i + 2]
      : header[i + 1] === 0x82 ? 4 + header.readUInt16BE(i + 2) : 0;
    if (!size) continue;
    const candidate = header.subarray(i, i + size);
    if (toId(candidate) === TAMPERMONKEY_ID) key = candidate.toString('base64');
  }
  if (!key) throw new Error('This is not the Tampermonkey package from the Chrome Web Store');
  try {
    execFileSync('unzip', ['-q', path.resolve(file), '-d', target]);
  } catch (error) {
    if (error.status !== 1) throw error; // 1: only a warning about the CRX header before the archive
  }
  const manifest = path.join(target, 'manifest.json');
  await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, 'utf8')), key }));
}

const temp = await mkdtemp(path.join(tmpdir(), 'upspeed-tm-'));
const extension = path.join(temp, 'tampermonkey');
await mkdir(shots, { recursive: true });
await unpack(crx, extension);
const server = http.createServer(async (_request, response) => {
  response.setHeader('content-type', 'text/javascript; charset=utf-8');
  response.end(await readFile(script));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
const context = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
  executablePath: process.env.CHROMIUM_PATH,
  headless: false,
  locale: 'zh-CN',
  viewport: { width: 1280, height: 800 },
  proxy: proxy ? { server: proxy, bypass: '127.0.0.1' } : undefined,
  ignoreDefaultArgs: ['--disable-extensions'],
  args: [...(process.env.HEADLESS === '1' ? ['--headless=new'] : []), '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
let page = context.pages()[0];
context.setDefaultTimeout(10_000); // a site that refuses to go on should not hold up the run

async function install() {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
  check('Tampermonkey runs with its official ID', worker.url().split('/')[2] === TAMPERMONKEY_ID);
  await page.goto('chrome://extensions');
  await page.evaluate(async (extensionId) => { // the switches "Developer mode" and "Allow user scripts"
    await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
    await chrome.developerPrivate.updateExtensionConfiguration({ extensionId, userScriptsAccess: true });
  }, TAMPERMONKEY_ID);
  let ask;
  for (let i = 0; i < 100 && !ask; i++) {
    // Tampermonkey takes the address over, but only once it has finished starting.
    if (i % 20 === 0) await page.goto(`http://127.0.0.1:${server.address().port}/upspeed.user.js`).catch(() => {});
    await sleep(200);
    ask = context.pages().find((p) => p.url().includes('/ask.html'));
  }
  if (!ask) throw new Error(`Tampermonkey did not open its installation page: ${context.pages().map((p) => p.url()).join(' ')}`);
  const button = ask.locator('input[type=button][value="安装"], button:text-is("安装")').first();
  await button.waitFor();
  await ask.screenshot({ path: `${shots}/tm-${scenario}-install.png` });
  await button.click();
  await sleep(1500);
  page = await context.newPage();
  for (const other of context.pages()) if (other !== page) await other.close().catch(() => {});
  log('ok   script installed through Tampermonkey’s own dialog');
}

// ---------- Looking at the page from the outside ----------

const area = SITE.player;
const look = () => page.evaluate(([selector, author, name]) => {
  // Feeds have several players: the current one is on screen, and only one of them plays.
  const shown = (element) => {
    const box = element.getBoundingClientRect();
    return box.width ? Math.min(box.bottom, innerHeight) - Math.max(box.top, 0) : 0;
  };
  const players = [...document.querySelectorAll(selector)].filter((e) => e.querySelector('video') && shown(e) > 0);
  const player = players.sort((a, b) => shown(b) - shown(a))[0];
  const video = player?.querySelector('video');
  const roots = [...document.querySelectorAll('[data-upspeed]')].map((host) => host.shadowRoot);
  const find = (css) => roots.map((root) => root.querySelector(css)).find(Boolean);
  const defaults = [...(find('.us-defaults')?.querySelectorAll('.us-default') ?? [])];
  const value = (row) => row?.querySelector('dd')?.textContent.replace(/x$/, '') ?? null;
  const creator = defaults[1]?.querySelector('b')?.textContent ?? null;
  const response = name === 'youtube' ? player?.getPlayerResponse?.() : null;
  const captcha = [...document.querySelectorAll('[class*="captcha" i], [id*="captcha" i]')].some((e) => e.offsetWidth > 100 && e.offsetHeight > 100);
  return {
    video: name === 'youtube' ? new URLSearchParams(location.search).get('v')
      : name === 'tiktok' ? video?.closest('.xgplayer-container')?.id.split('-').pop() : location.pathname.match(/^\/(?:video|videos|v)\/(\w+)/)?.[1] ?? null,
    rate: video?.playbackRate ?? null,
    source: find('.us-chip')?.getAttribute('aria-label')?.split(/，|, /)[1] ?? null,
    creator,
    /** Does the site show the same name next to this video? */
    named: !!creator && [...(name === 'tiktok' ? [player, ...document.querySelectorAll('[data-e2e="cinema-creator-identity"]')] : document.querySelectorAll(author))].some((e) => e?.textContent.replace(/\s+/g, ' ').includes(creator)),
    platformDefault: value(defaults[0]),
    creatorDefault: value(defaults[1]),
    others: [...document.querySelectorAll('video')].filter((v) => v !== video).map((v) => v.playbackRate),
    ad: name === 'youtube' ? !!player?.classList.contains('ad-showing') : name === 'twitch' && !!player?.querySelector('[data-a-target^="video-ad"]'),
    adsSent: response ? !!response.adPlacements?.length : null,
    refused: response?.playabilityStatus?.reason ?? (captcha ? 'captcha'
      : name === 'tiktok' && [...document.querySelectorAll('[role=dialog] h2, [data-e2e="login-title"], #login-modal-title')].some((e) => e.offsetWidth && /登录|Log in/.test(e.textContent)) ? 'login' : null),
  };
}, [area, SITE.author, site]);

async function until(label, test, timeout = 15_000) {
  const end = Date.now() + timeout;
  let state;
  do {
    state = await look().catch(() => ({})); // the page may be navigating
    if (state.refused === 'captcha' || state.refused === 'login') throw new Refused(`the site asks for a ${state.refused}`);
    if (test(state)) {
      if (label) check(label, true, JSON.stringify(state));
      return state;
    }
    await sleep(100);
  } while (Date.now() < end);
  if (label) {
    check(label, false, JSON.stringify(state));
    await page.screenshot({ path: `${shots}/tm-${scenario}-fail${failed}.png` });
  }
  return state;
}

const panel = () => page.locator('[data-upspeed] .us-popover');
async function openPanel() {
  if (await panel().isVisible()) return;
  if (site === 'tiktok' && await hint().isVisible()) await closeHint();
  const chip = page.locator('[data-upspeed] .us-chip');
  const box = await chip.evaluate((e) => {
    const { x, y, width, height } = e.getRootNode().host.closest('article, [data-e2e="anchoring-player-column"], #movie_player, .bpx-player-container, .container-player, [data-a-target="video-player"]').getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 3 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.move(box.x + 20, box.y + 20, { steps: 3 });
  await chip.click({ timeout: 8000 });
  await panel().waitFor();
}
const pick = async (speed) => {
  await openPanel();
  await page.locator('.us-presets button', { hasText: new RegExp(`^${speed}$`) }).click();
};
const autoSave = () => page.locator('.us-panel .us-check');
const known = (state) => !!state.creator && !/…|未能识别/.test(state.creator);
const NOT_SET = '未设置';

async function visit(url) {
  if (url) await page.goto(url, { waitUntil: 'domcontentloaded' });
  else await page.reload({ waitUntil: 'domcontentloaded' });
  const ready = await until('', (s) => s.source !== null && !s.ad, youtube ? 90_000 : 12_000);
  if (ready.source == null) throw new Error(`no button in the player: ${JSON.stringify(ready)}`);
  await openPanel();
  return until('', known);
}
/**
 * Bilibili asks visitors to sign in after a while. Close that dialog like a person would. It is a
 * click outside our panel, which closes the panel, so open it again.
 */
const signIn = () => page.locator('.bili-mini-close-icon');
async function closeSignIn() {
  const wasOpen = await panel().isVisible();
  await signIn().click();
  await signIn().waitFor({ state: 'hidden' });
  if (wasOpen) await openPanel();
}
/** TikTok explains scrolling to new visitors and asks what they like. Both can be dismissed; neither is a login. */
const hint = () => page.getByText('知道了', { exact: true });
/** It may go away by itself first. */
const closeHint = () => hint().click({ timeout: 1000 }).catch(() => {});
const interests = () => page.getByRole('heading', { name: /你希望在 TikTok 上看到哪些/ }).or(page.locator(':text("你希望在 TikTok 上看到哪些"):visible')).first();
async function closeInterests() {
  log('info closing TikTok’s question about interests');
  const title = await interests().boundingBox();
  for (const button of await page.locator('button:visible, [role=button]:visible').all()) {
    const box = await button.boundingBox();
    if (box && box.width < 60 && box.x > title.x + title.width && box.x < title.x + title.width + 120 && Math.abs(box.y - title.y) < 60) {
      await button.click();
      return;
    }
  }
}
const watchDialogs = async () => {
  await page.addLocatorHandler(signIn(), closeSignIn);
  if (site !== 'tiktok') return;
  await page.addLocatorHandler(hint(), closeHint);
  await page.addLocatorHandler(interests(), closeInterests);
};

/** Goes to a video by somebody else the way a visitor would. Returns how to come back. */
async function openOtherCreator(first) {
  await page.evaluate(() => { window.sameDocument = true; });
  const next = async () => {
    const state = await until('', (s) => s.video && s.video !== first.video, 10_000);
    if (!state.video || state.video === first.video) throw new Error('did not get to another video');
  };
  if (site === 'tiktok') {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => [...document.querySelectorAll('article video')].some((v) => v.getBoundingClientRect().top > innerHeight / 2), null, { timeout: 8000 })
      .catch(async () => { await look(); throw new Refused('site that offered no next video here'); });
    await page.keyboard.press('ArrowDown');
    await next();
    return () => page.keyboard.press('ArrowUp');
  }
  if (site === 'acfun') {
    const figure = page.locator('.recommendation figure:visible', { hasText: 'UP：' }).filter({ hasNotText: first.creator });
    await figure.locator('a[title]').first().click();
    await next();
    return () => page.goBack();
  }
  if (site === 'twitch') { // through the category; the site never loads a new page
    await page.keyboard.press('Escape');
    await page.locator('[data-a-target="video-info-game-boxart-link"]').last().click();
    await page.locator('a[href*="/videos"][href*="/directory/category/"]').first().click();
    await page.locator('article', { has: page.locator('a[href^="/videos/"]') }).filter({ hasNotText: first.creator })
      .locator('a[href^="/videos/"]').first().click();
    await next();
    return async () => { for (let i = 0; i < 4 && page.url() !== first.url; i++) { await page.goBack(); await sleep(700); } };
  }
  const links = youtube
    ? page.locator('#related a[href^="/watch"]:visible').filter({ hasNotText: new RegExp(`${first.creator}|Mix|合辑`) }).filter({ hasText: /\w/ })
    : page.locator('.rec-list a[href*="/video/BV"], .recommend-list-v1 a[href*="/video/BV"]');
  await links.first().click({ timeout: 20_000 });
  await next();
  return () => page.goBack();
}

/** The manager, and the one feature that makes a request (GM_xmlhttpRequest and @connect). */
async function manage(creators) {
  await openPanel();
  await page.locator('.us-panel-foot button').click();
  const manager = page.locator('dialog.us-overlay');
  await manager.waitFor();
  const text = await manager.innerText();
  check('manager lists the creators', creators.every((name) => text.includes(name)));
  await manager.getByPlaceholder(/youtube\.com/).fill(SITE.link);
  await page.keyboard.press('Enter');
  const added = await manager.getByText(/已.*保存|已为/).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
  const ask = context.pages().find((p) => p.url().startsWith('chrome-extension:'));
  check('creator added by link', added, ask ? 'Tampermonkey asks for permission' : '');
  await page.screenshot({ path: `${shots}/tm-${scenario}-manager.png` });
}

async function everydayUse() {
  await visit(SITE.start);
  const first = await until('panel shows; creator identified; nothing set', (s) => known(s) && s.named && s.creatorDefault === NOT_SET && s.platformDefault === NOT_SET);
  first.url = page.url();
  await page.screenshot({ path: `${shots}/tm-${scenario}-panel.png` });

  check('auto-save is on by default', await autoSave().isChecked());
  await autoSave().uncheck();
  await pick('1.5');
  await until('unchecked: speed changes for this video only', (s) => s.rate === 1.5 && s.source === '仅本视频' && s.creatorDefault === NOT_SET);
  await sleep(1500);
  await visit();
  await until('unchecked: nothing was saved (after reload)', (s) => s.creatorDefault === NOT_SET && s.source === '播放器原速');

  await pick('1.25');
  await page.locator('.us-panel-actions button').click();
  await until('platform default set', (s) => s.platformDefault === '1.25' && s.source === '平台默认');
  await visit();
  await until('platform default kept and applied after reload', (s) => s.rate === 1.25 && s.source === '平台默认' && s.platformDefault === '1.25');

  await autoSave().check();
  await pick('2.0');
  await until('checked: adjustment saved for the creator', (s) => s.rate === 2 && s.creatorDefault === '2.00' && s.source === '博主倍速');
  await page.screenshot({ path: `${shots}/tm-${scenario}-panel-saved.png` });
  if (youtube) { // the site's own shortcut counts as an adjustment too
    await page.keyboard.press('Escape');
    await page.locator('ytd-watch-metadata h1').waitFor({ timeout: 20_000 });
    await page.keyboard.press('Shift+<');
    await openPanel();
    await until('checked: the site’s own shortcut is saved', (s) => s.rate === 1.75 && s.creatorDefault === '1.75');
    await pick('2.0');
    await until('', (s) => s.creatorDefault === '2.00');
  }
  await visit();
  await until('creator speed kept and applied after reload', (s) => s.rate === 2 && s.creatorDefault === '2.00' && s.source === '博主倍速');
  // Not just the property: the picture has to move at that speed.
  const pace = async () => {
    if (await signIn().isVisible()) await closeSignIn();
    return page.evaluate(measure, area);
  };
  const measure = async (selector) => {
    const video = [...document.querySelectorAll(`${selector} video`)].find((v) => v.getBoundingClientRect().top < innerHeight / 2);
    if (video.paused) await video.play();
    const from = [video.currentTime, performance.now()];
    await new Promise((resolve) => setTimeout(resolve, 3000));
    if (video.currentTime < from[0]) return 0; // short videos start over
    return (video.currentTime - from[0]) / ((performance.now() - from[1]) / 1000);
  };
  let speed = 0;
  for (let i = 0; i < 6 && Math.abs(speed - 2) > 0.1; i++) speed = await pace(); // it may still be buffering
  check('video really advances at 2×', Math.abs(speed - 2) <= 0.1, `measured ${speed.toFixed(2)}`);
  check('checkbox kept after reload', await autoSave().isChecked());

  const back = await openOtherCreator(first);
  const same = await page.evaluate(() => window.sameDocument === true);
  if (site === 'acfun') log('info switching', same ? 'kept the page' : 'loaded a new page');
  else check('switched inside the site, without a page load', same);
  await until('', (s) => !s.ad, 90_000);
  await openPanel();
  const { refused } = await until('', (s) => known(s) || s.refused);
  if (refused) { // happens after a number of runs; nothing can be learned from such a page
    untested = `everything from the second creator on, YouTube refused to play: ${refused}`;
    return;
  }
  const second = await until('other creator: platform default, not the first one’s speed', (s) => known(s) && s.named && s.creator !== first.creator && s.rate === 1.25 && s.creatorDefault === NOT_SET);
  await sleep(3000);
  await until('still so 3 s later; switching saved nothing', (s) => s.rate === 1.25 && s.creatorDefault === NOT_SET, 100);
  await pick('1.5');
  await until('other creator gets a speed of their own', (s) => s.rate === 1.5 && s.creatorDefault === '1.50');

  await back();
  await until('', (s) => s.video === first.video && !s.ad, youtube ? 90_000 : 10_000);
  await openPanel();
  await until('back to the first creator: their speed', (s) => s.creator === first.creator && s.rate === 2 && s.creatorDefault === '2.00');
  await autoSave().uncheck();
  await pick('3.0');
  await until('unchecked again: temporary, saved speed untouched', (s) => s.rate === 3 && s.source === '仅本视频' && s.creatorDefault === '2.00');
  await sleep(1500);
  await visit();
  await until('and the saved speed is back after reload', (s) => s.rate === 2 && s.creatorDefault === '2.00');

  await manage([first.creator, second.creator]);
}

/** Scrolls through a feed: every video has to get the speed of its own creator, and nobody else's. */
async function feed() {
  await visit(SITE.start);
  await until('creator identified', (s) => known(s) && s.named);
  const expected = new Map();
  const press = async (key, previous) => {
    if (await interests().isVisible()) await closeInterests();
    if (key === 'ArrowDown') { // the next one has to be there
      await page.waitForFunction(() => [...document.querySelectorAll('article video')].some((v) => v.getBoundingClientRect().top > innerHeight / 2));
    }
    await page.keyboard.press('Escape'); // closes the panel, so that the site gets the key
    await page.keyboard.press(key);
    await until('', (s) => s.video && s.video !== previous && s.source !== null, 8000);
    await sleep(700);
    await openPanel();
    return until('', known, 6000);
  };
  let state = await look();
  const right = (s) => known(s) && s.named && s.rate === Number(expected.get(s.creator) ?? 1) && s.others.every((rate) => rate === 1)
    && s.creatorDefault === (expected.has(s.creator) ? Number(expected.get(s.creator)).toFixed(2) : NOT_SET);
  const save = async (speed) => {
    const { creator } = await look();
    await pick(speed);
    expected.set(creator, speed);
    await until(`saved ${speed} for them only`, (s) => s.creator === creator && right(s), 3000);
  };
  // TikTok asks visitors to log in after a few videos, and the test ends there. So first things first.
  const first = state;
  await save('1.5');
  state = await press('ArrowDown', state.video);
  await until('next video: right creator, normal speed, others untouched', right, 3000);
  await save('2.0');
  const second = state;
  state = await press('ArrowUp', state.video);
  await until('back at the first: their speed', (s) => s.video === first.video && right(s), 3000);
  await autoSave().uncheck();
  await pick('3.0');
  await until('unchecked: for this video only', (s) => s.rate === 3 && s.source === '仅本视频' && s.creatorDefault === '1.50' && s.others.every((rate) => rate === 1), 3000);
  await autoSave().check();
  state = await press('ArrowDown', state.video);
  await until('down again: the second creator’s speed', (s) => s.video === second.video && right(s), 3000);
  // The site's own speed menu opens above its button while the mouse is there
  await page.keyboard.press('Escape');
  const button = await page.locator('[data-e2e="cinema-playback-control-speed"]').boundingBox();
  await page.mouse.move(button.x + 20, button.y - 80);
  await page.mouse.move(button.x + 20, button.y + 15, { steps: 5 });
  await sleep(500);
  const option = await page.locator('[data-e2e="cinema-playback-panel-speed"] [role=option]', { hasText: '1.25' }).boundingBox();
  await page.mouse.move(option.x + option.width / 2, option.y + option.height / 2, { steps: 8 });
  await page.screenshot({ path: `${shots}/tm-${scenario}-menu.png` });
  await sleep(200); // the menu ignores a press while it is still opening
  await page.mouse.down();
  await sleep(60);
  await page.mouse.up();
  await sleep(1500);
  await openPanel();
  await until('the site’s own menu is saved too', (s) => s.rate === 1.25 && s.creatorDefault === '1.25', 3000);
  await page.screenshot({ path: `${shots}/tm-${scenario}-panel.png` });
  expected.set((await look()).creator, '1.25');
  await manage([first.creator, second.creator]);
  await page.keyboard.press('Escape');
  await page.locator('dialog.us-overlay').waitFor({ state: 'hidden' });
  for (const speed of [null, '1.25', null]) {
    state = await press('ArrowDown', state.video);
    await until('further down: right creator and speed, others untouched', right, 3000);
    if (speed) await save(speed);
  }
}

/** With auto-save on, tries to change the speed during an ad. Whether there is an ad is up to YouTube. */
async function ads() {
  const videos = ['9bZkp7q19f0', 'kJQP7kiw5Fk', 'JGwWNGJdvx8', 'OPf0YbXqDm0', 'RgKAFK5djSk', 'fRh_vgS2dFE'];
  await visit('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  check('auto-save is on by default', await autoSave().isChecked());
  await pick('1.0');
  await until('auto-save is on', (s) => s.creatorDefault === '1.00');
  let seen = 0;
  for (const id of videos) {
    if (seen === 2 || Date.now() - started > 100_000) break;
    await page.goto(`https://www.youtube.com/watch?v=${id}`, { waitUntil: 'domcontentloaded' });
    const state = await until('', (s) => s.ad, 8000);
    if (!state.ad) {
      log('no ad on', id, `ads in YouTube's answer: ${state.adsSent}`, state.refused ?? '');
      continue;
    }
    seen++;
    await page.locator(area).focus();
    await page.keyboard.press('Shift+>');
    await page.evaluate(() => { document.querySelector('#movie_player video').playbackRate = 1.75; });
    await openPanel().catch(() => {});
    await page.screenshot({ path: `${shots}/tm-ad${seen}.png` });
    await sleep(2500);
    const during = await look();
    log('during the ad', JSON.stringify(during));
    const after = await until('', (s) => !s.ad, 60_000);
    if (after.ad) { log('ad did not end in time'); continue; }
    await openPanel();
    await sleep(2000);
    await until('changes during the ad were not saved', (s) => known(s) && s.creatorDefault === NOT_SET, 3000);
  }
  if (!seen) untested = 'YouTube showed no ad';
}

try {
  await install();
  page.on('pageerror', (error) => { if (/upspeed/i.test(error.stack ?? '')) check('no error in the script', false, error.message); });
  await watchDialogs();
  await ({ 'youtube-ads': ads, 'tiktok-feed': feed }[scenario] ?? everydayUse)();
} catch (error) {
  if (error instanceof Refused) untested = `everything after this point, ${error.message}`;
  else check('run completed', false, error.message.split('\n').slice(0, 3).join(' '));
  await page.screenshot({ path: `${shots}/tm-${scenario}-error.png` }).catch(() => {});
}
await context.close();
server.close();
await rm(temp, { recursive: true, force: true });
if (untested) log(`NOT TESTED: ${untested}`);
log(failed ? `${failed} problem(s)` : untested ? 'no problem in what was tested' : 'all checks passed');
process.exit(failed || untested ? 1 : 0);
