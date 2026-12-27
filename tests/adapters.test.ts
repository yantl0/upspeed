// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { MESSAGES, pickLanguage } from '../src/core/i18n';
import type { PageFacts } from '../src/platforms/adapter';
import { createBilibiliAdapter } from '../src/platforms/bilibili';
import { bridgeClient, serveBridge } from '../src/platforms/bridge';
import { createPageAccess } from '../src/platforms/page-access';
import { createYouTubeAdapter } from '../src/platforms/youtube';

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
