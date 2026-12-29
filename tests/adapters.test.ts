// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { MESSAGES, pickLanguage } from '../src/core/i18n';
import type { PageFacts } from '../src/platforms/adapter';
import { createBilibiliAdapter } from '../src/platforms/bilibili';
import { bridgeClient, serveBridge } from '../src/platforms/bridge';
import { createPageAccess } from '../src/platforms/page-access';
import { platformOf, runsOn } from '../src/platforms';
import { createTikTokAdapter } from '../src/platforms/tiktok';
import { createTwitchAdapter } from '../src/platforms/twitch';
import { createAcFunAdapter } from '../src/platforms/acfun';
import { createYouTubeAdapter } from '../src/platforms/youtube';
import manifest from '../src/extension/manifest.json';

const UC = 'UCuAXFkgsw1L7xaCfnd5JJOw';
const go = (url: string) => (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);
const facts = (patch: Partial<PageFacts>): PageFacts => ({ videoId: 'v1', creatorId: UC, creatorName: 'N', live: false, ...patch });
const bridge = (value: PageFacts | null) => ({ read: () => value, setRate: () => false });

beforeEach(() => document.body.replaceChildren());

describe('YouTube', () => {
  it('names the creator only when address and player agree', () => {
    go('https://www.youtube.com/watch?v=v1');
    expect(createYouTubeAdapter(bridge(facts({}))).readPage()).toMatchObject({ videoKey: 'v1', creator: { id: UC }, switching: false });
    expect(createYouTubeAdapter(bridge(facts({ videoId: 'v0' }))).readPage()).toMatchObject({ videoKey: 'v1', creator: null, switching: true });
    expect(createYouTubeAdapter(bridge(null)).readPage()).toMatchObject({ videoKey: 'v1', creator: null, switching: false });
  });
  it('ignores Shorts and other pages, but follows the mini player', () => {
    go('https://www.youtube.com/shorts/abc');
    expect(createYouTubeAdapter(bridge(facts({}))).readPage().videoKey).toBeNull();
    const mini = document.createElement('ytd-miniplayer');
    mini.setAttribute('active', '');
    document.body.append(mini);
    expect(createYouTubeAdapter(bridge(facts({}))).readPage()).toMatchObject({ videoKey: 'v1', creator: { id: UC } });
  });
});

describe('Bilibili', () => {
  it('handles video and list pages', () => {
    const adapter = createBilibiliAdapter(bridge(facts({ videoId: 'BV1GJ411x7h7', creatorId: '42' })));
    for (const path of ['video/BV1GJ411x7h7/?p=2', 'list/watchlater?bvid=BV1GJ411x7h7', 'video/av123', 'list/42']) {
      go(`https://www.bilibili.com/${path}`);
      expect(adapter.readPage(), path).toMatchObject({ videoKey: 'BV1GJ411x7h7', creator: { platform: 'bilibili', id: '42' } });
    }
    go('https://www.bilibili.com/video/BV1p98q6dEdz/');
    expect(adapter.readPage()).toMatchObject({ videoKey: 'BV1p98q6dEdz', creator: null, switching: true });
    go('https://www.bilibili.com/bangumi/play/ep1');
    expect(adapter.readPage().videoKey).toBeNull();
  });
  it('waits until page data and player agree', () => {
    const page = { document, __INITIAL_STATE__: { videoData: { bvid: 'A', owner: { mid: 42, name: 'x' } } }, player: { getManifest: () => ({ bvid: 'B' }) } };
    const access = createPageAccess('bilibili', page as unknown as Window);
    expect(access.read()).toMatchObject({ videoId: 'B', creatorId: '' });
    page.player.getManifest = () => ({ bvid: 'A' });
    expect(access.read()).toMatchObject({ videoId: 'A', creatorId: '42' });
  });
  it('follows the site’s store, because the initial state is never updated', () => {
    const app = Object.assign(document.createElement('div'), {
      id: 'app', __vue__: { $store: { state: { videoData: { bvid: 'B', owner: { mid: 7, name: 'new' } } } } },
    });
    document.body.append(app);
    const page = { document, __INITIAL_STATE__: { videoData: { bvid: 'A', owner: { mid: 42 } } }, player: { getManifest: () => ({ bvid: 'B' }) } };
    expect(createPageAccess('bilibili', page as unknown as Window).read()).toMatchObject({ videoId: 'B', creatorId: '7', creatorName: 'new' });
  });
});

/** Attaches React's internal data to an element; `chain` lists the props from the element outwards. */
function react(element: Element, ...chain: object[]) {
  const fibers = chain.map((memoizedProps) => ({ memoizedProps, return: null as unknown }));
  fibers.forEach((fiber, i) => { fiber.return = fibers[i + 1] ?? null; });
  Object.assign(element, { __reactFiber$abc: fibers[0] });
}

describe('TikTok', () => {
  /** A feed like the real one: each video is an article of screen height. */
  function feed(...items: { id: string; authorId: string; top: number; playing?: boolean; isAd?: boolean; itemId?: string }[]) {
    return items.map(({ id, authorId, top, playing = false, isAd, itemId = id }) => {
      const video = document.createElement('video');
      const player = document.createElement('div');
      player.id = `xgwrapper-0-${id}`;
      player.className = 'xgplayer-container';
      const section = document.createElement('section');
      section.dataset.e2e = 'feed-video';
      const article = document.createElement('article');
      article.dataset.e2e = 'recommend-list-item-container';
      player.append(video);
      section.append(player);
      article.append(section);
      document.body.append(article);
      react(player, {}, { item: { id: 'other', authorId: '999' } }, { item: { id: itemId, author: 'login', authorId, nickname: `N${authorId}`, isAd } });
      const place = { top };
      video.getBoundingClientRect = () => ({ top: place.top, bottom: place.top + 700, width: 400, height: 700 }) as DOMRect;
      Object.defineProperty(video, 'paused', { get: () => !state.playing });
      const state = { playing, place, video };
      return state;
    });
  }
  const adapter = () => createTikTokAdapter(createPageAccess('tiktok', window));

  it('follows the current one of several videos, with its own creator', () => {
    go('https://www.tiktok.com/foryou');
    const [a, b] = feed({ id: '11', authorId: '100', top: 0, playing: true }, { id: '22', authorId: '200', top: 760 });
    const tiktok = adapter();
    expect(tiktok.getVideo()).toBe(a!.video);
    expect(tiktok.readPage()).toEqual({ videoKey: '11', creator: { platform: 'tiktok', id: '100', name: 'N100' }, switching: false, live: false });
    // Half-way through a swipe the next one is already playing
    Object.assign(a!, { playing: false });
    Object.assign(b!, { playing: true });
    a!.place.top = -300;
    b!.place.top = 460;
    expect(tiktok.readPage()).toMatchObject({ videoKey: '22', creator: { id: '200' } });
    // Paused by the user: still the one that fills the screen, not the one next to it
    b!.playing = false;
    a!.place.top = -740;
    b!.place.top = 20;
    expect(tiktok.getVideo()).toBe(b!.video);
    // Something off-screen that plays does not count
    a!.playing = true;
    expect(tiktok.getVideo()).toBe(b!.video);
  });

  it('names nobody when the page’s data is about another video', () => {
    feed({ id: '11', itemId: '12', authorId: '100', top: 0, playing: true });
    expect(adapter().readPage()).toMatchObject({ videoKey: '11', creator: null });
  });

  it('recognises advertisements and stays out of pages without a feed', () => {
    expect(adapter().readPage().videoKey).toBeNull();
    feed({ id: '11', authorId: '100', top: 0, playing: true, isAd: true });
    expect(adapter().isAd()).toBe(true);
    const overlay = document.createElement('div');
    overlay.dataset.browserModeOpen = 'true';
    document.body.append(overlay);
    expect(adapter().readPage().videoKey).toBeNull();
    expect(adapter().getVideo()).toBeNull();
  });
});

describe('AcFun', () => {
  it('reads the uploader of the video in the address, in every part', () => {
    const page = { document, pageInfo: { dougaId: '48815505', user: { id: '13930978', name: '橘猫子' } } };
    const adapter = createAcFunAdapter(createPageAccess('acfun', page as unknown as Window));
    for (const path of ['ac48815505', 'ac48815505_2']) {
      go(`https://www.acfun.cn/v/${path}`);
      expect(adapter.readPage(), path).toMatchObject({ videoKey: '48815505', creator: { platform: 'acfun', id: '13930978', name: '橘猫子' } });
    }
    go('https://www.acfun.cn/v/ac1');
    expect(adapter.readPage()).toMatchObject({ videoKey: '1', creator: null, switching: true });
    go('https://www.acfun.cn/bangumi/aa1');
    expect(adapter.readPage().videoKey).toBeNull();
  });
});

describe('Twitch', () => {
  function page(playing: string, videos: object[]) {
    const root = document.createElement('div');
    root.id = 'root';
    const player = document.createElement('div');
    player.dataset.aTarget = 'video-player';
    player.append(document.createElement('video'));
    root.append(player);
    document.body.append(root);
    react(player.firstElementChild!, {}, { content: { vodID: playing } });
    type Node = { memoizedProps: object; child?: Node; sibling?: Node };
    const list = videos.reduceRight<Node | undefined>((sibling, video) => ({ memoizedProps: { video }, ...(sibling && { sibling }) }), undefined);
    Object.assign(root, { __reactContainer$abc: { stateNode: { current: { memoizedProps: {}, child: list } } } });
    return createTwitchAdapter(createPageAccess('twitch', window));
  }
  const owner = (id: string, login: string) => ({ id, login, displayName: login.toUpperCase() });

  it('finds the channel of exactly the recording that is playing', () => {
    const adapter = page('222', [{ id: '111', owner: owner('1', 'one') }, { id: '222', owner: owner('2', 'two') }]);
    for (const path of ['videos/222', 'two/video/222', 'two/v/222']) {
      go(`https://www.twitch.tv/${path}`);
      expect(adapter.readPage(), path).toEqual({
        videoKey: '222', creator: { platform: 'twitch', id: '2', name: 'TWO', handle: 'two' }, switching: false, live: false,
      });
    }
    go('https://www.twitch.tv/videos/111'); // the player has not followed yet
    expect(adapter.readPage()).toMatchObject({ videoKey: '111', creator: null, switching: true });
  });

  it('leaves live channels alone, waits for data, and notices ads', () => {
    const adapter = page('222', [{ id: '111', owner: owner('1', 'one') }]);
    for (const path of ['two', '', 'directory', 'two/clip/222']) {
      go(`https://www.twitch.tv/${path}`);
      expect(adapter.readPage().videoKey, path).toBeNull();
    }
    go('https://www.twitch.tv/videos/222');
    expect(adapter.readPage()).toMatchObject({ videoKey: '222', creator: null, switching: false });
    expect(adapter.isAd()).toBe(false);
    const label = document.createElement('span');
    label.dataset.aTarget = 'video-ad-label';
    document.querySelector('[data-a-target="video-player"]')!.append(label);
    expect(adapter.isAd()).toBe(true);
  });
});

describe('sites', () => {
  it('runs exactly where the manifest says', () => {
    for (const script of manifest.content_scripts) expect(script.matches).toEqual(manifest.content_scripts[0]!.matches);
    const matches = (url: string) => manifest.content_scripts[0]!.matches.some((pattern) =>
      new RegExp(`^${pattern.replace(/[.?+/]/g, '\\$&').replace(/\*/g, '.*')}$`).test(url));
    for (const url of ['https://www.youtube.com/', 'https://www.bilibili.com/', 'https://www.bilibili.com/video/BV1', 'https://www.bilibili.com/list/1',
      'https://www.tiktok.com/foryou', 'https://www.acfun.cn/', 'https://www.acfun.cn/v/ac1', 'https://www.acfun.cn/v/list1/index.htm',
      'https://www.twitch.tv/videos/1', 'https://example.com/']) {
      expect(runsOn(new URL(url)), url).toBe(matches(url));
    }
    expect(platformOf('constructor')).toBeNull();
  });
});

describe('page bridge', () => {
  it('answers synchronously and survives a missing or failing page side', () => {
    expect(bridgeClient.read()).toBeNull();
    let rate = 0;
    serveBridge({ read: () => facts({}), setRate: (value) => { rate = value; return true; } });
    expect(bridgeClient.read()).toEqual(facts({}));
    expect(bridgeClient.setRate(1.5)).toBe(true);
    expect(rate).toBe(1.5);
  });
});

describe('languages', () => {
  it('follows the browser unless set', () => {
    expect(pickLanguage('auto', 'zh-TW')).toBe('zh');
    expect(pickLanguage('auto', 'fr')).toBe('en');
    expect(pickLanguage('en', 'zh-CN')).toBe('en');
  });
  it('uses the same placeholders in both languages', () => {
    const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, text] of Object.entries(MESSAGES.en)) expect(slots(MESSAGES.zh[key as keyof typeof MESSAGES.en]), key).toEqual(slots(text));
  });
});
