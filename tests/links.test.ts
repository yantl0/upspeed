import { describe, expect, it } from 'vitest';
import { parseLink, readCreatorFromPage, resolveLink } from '../src/core/links';

const UC = 'UCuAXFkgsw1L7xaCfnd5JJOw';

describe('parseLink', () => {
  it('reads IDs directly where the link has them', () => {
    for (const text of [UC, `https://www.youtube.com/channel/${UC}`, `youtube.com/channel/${UC}/videos?x=1`, ` http://m.youtube.com/channel/${UC} `]) {
      expect(parseLink(text), text).toMatchObject({ kind: 'creator', platform: 'youtube', id: UC });
    }
    for (const text of ['https://space.bilibili.com/486906719?spm_id_from=333', 'space.bilibili.com/486906719/video', 'https://m.bilibili.com/space/486906719', 'UID:486906719', 'uid 486906719']) {
      expect(parseLink(text), text).toMatchObject({ kind: 'creator', platform: 'bilibili', id: '486906719' });
    }
  });

  it('turns everything else into one page to look up', () => {
    const url = (text: string) => { const r = parseLink(text); return r.kind === 'lookup' ? r.lookup.url : r; };
    expect(url('https://www.youtube.com/@RickAstleyYT/videos')).toBe('https://www.youtube.com/@RickAstleyYT');
    expect(url('@老高')).toBe(`https://www.youtube.com/@${encodeURIComponent('老高')}`);
    expect(url(`https://www.youtube.com/@${encodeURIComponent('老高')}`)).toBe(`https://www.youtube.com/@${encodeURIComponent('老高')}`);
    expect(url('youtube.com/c/Name')).toBe('https://www.youtube.com/c/Name');
    expect(url('youtube.com/user/Name')).toBe('https://www.youtube.com/user/Name');
    const watch = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    for (const text of [`${watch}&t=1`, 'https://youtu.be/dQw4w9WgXcQ?si=x', 'youtube.com/shorts/dQw4w9WgXcQ', 'youtube.com/live/dQw4w9WgXcQ']) {
      expect(url(text), text).toBe(watch);
    }
    const bv = 'https://www.bilibili.com/video/BV1GJ411x7h7/';
    expect(url('https://www.bilibili.com/video/BV1GJ411x7h7/?p=2')).toBe(bv);
    expect(url('https://www.bilibili.com/list/watchlater?bvid=BV1GJ411x7h7')).toBe(bv);
    expect(url('bilibili.com/video/av80433022')).toBe('https://www.bilibili.com/video/av80433022/');
  });

  it('understands TikTok, AcFun and Twitch', () => {
    const lookup = (text: string) => { const r = parseLink(text); return r.kind === 'lookup' ? [r.platform, r.page, r.lookup.url] : r; };
    for (const text of ['https://www.tiktok.com/@7amci/video/7723572517574610197?is_from_webapp=1', 'tiktok.com/@7amci', 'https://www.tiktok.com/@7amci/photo/1']) {
      expect(lookup(text), text).toEqual(['tiktok', 'channel', 'https://www.tiktok.com/@7amci']);
    }
    expect(parseLink('https://www.tiktok.com/share/user/7126105719997088769')).toMatchObject({ kind: 'creator', platform: 'tiktok', id: '7126105719997088769' });
    expect(parseLink('https://www.acfun.cn/u/13930978')).toMatchObject({ kind: 'creator', platform: 'acfun', id: '13930978' });
    expect(lookup('https://www.acfun.cn/v/ac48815505_2')).toEqual(['acfun', 'video', 'https://www.acfun.cn/v/ac48815505']);
    const twitch = (text: string) => { const r = parseLink(text); return r.kind === 'lookup' && [r.page, JSON.parse(r.lookup.post!.body).variables.value]; };
    for (const text of ['https://www.twitch.tv/Raineyspring', 'twitch.tv/raineyspring/videos', 'https://m.twitch.tv/raineyspring', 'https://www.twitch.tv/raineyspring/clip/Abc']) {
      expect(twitch(text), text).toEqual(['channel', 'raineyspring']);
    }
    for (const text of ['https://www.twitch.tv/videos/2969051313?t=1h', 'https://www.twitch.tv/raineyspring/video/2969051313']) {
      expect(twitch(text), text).toEqual(['video', '2969051313']);
    }
    for (const text of ['https://www.tiktok.com/', 'https://www.tiktok.com/foryou', 'https://www.tiktok.com/@a%2Fb', 'https://www.acfun.cn/', 'https://www.acfun.cn/bangumi/aa1',
      'https://www.acfun.cn/v/list1/index.htm', 'https://www.twitch.tv/', 'https://www.twitch.tv/directory/all', 'https://www.twitch.tv/videos/abc', 'https://twitch.tv.evil.com/a']) {
      expect(parseLink(text), text).toEqual({ kind: 'invalid', reason: 'unsupported' });
    }
  });

  it('refuses the rest', () => {
    for (const text of ['https://b23.tv/abc', 'https://vm.tiktok.com/ZMabc/', 'https://vt.tiktok.com/ZMabc/', 'https://www.tiktok.com/t/ZMabc/']) {
      expect(parseLink(text), text).toEqual({ kind: 'invalid', reason: 'short-link' });
    }
    for (const text of ['', 'hello', '123', 'https://example.com/@a', 'https://youtube.com.evil.com/@a', 'https://evil.com/youtube.com/@a',
      'javascript:alert(1)', 'https://www.youtube.com/', 'https://www.youtube.com/channel/UCshort', 'https://www.youtube.com/watch?v=x',
      'https://space.bilibili.com/', 'https://space.bilibili.com/0', 'https://www.bilibili.com/bangumi/play/ep1']) {
      expect(parseLink(text), text).toEqual({ kind: 'invalid', reason: 'unsupported' });
    }
  });
});

describe('looking up the creator', () => {
  it('reads channel and video pages', () => {
    const channel = `<meta property="og:title" content="Tom &amp; &#39;J&#39;"><link rel="canonical" href="https://www.youtube.com/channel/${UC}">`;
    expect(readCreatorFromPage(channel, 'youtube', 'channel')).toEqual({ platform: 'youtube', id: UC, name: "Tom & 'J'" });
    const video = `x={"videoDetails":{"videoId":"v","shortDescription":"a \\"} {\\"channelId\\":\\"no\\"","channelId":"${UC}","author":"Rick"},"y":1}`;
    expect(readCreatorFromPage(video, 'youtube', 'video')).toEqual({ platform: 'youtube', id: UC, name: 'Rick' });
    const bili = '{"owner":{"mid":1,"name":"related"}}<script>window.__INITIAL_STATE__={"videoData":{"bvid":"BV","owner":{"mid":42,"name":"UP 主"}}};(function(){}())</script>';
    expect(readCreatorFromPage(bili, 'bilibili', 'video')).toEqual({ platform: 'bilibili', id: '42', name: 'UP 主' });
    expect(readCreatorFromPage('<html></html>', 'youtube', 'channel')).toBeNull();
    expect(readCreatorFromPage('<html></html>', 'bilibili', 'video')).toBeNull();
  });

  it('reads TikTok, AcFun and Twitch answers', () => {
    const tiktok = '<script>{"webapp.user-detail":{"userInfo":{"user":{"id":"7126105719997088769","uniqueId":"7amci","nickname":"タマ"},"stats":{}}}}</script>';
    expect(readCreatorFromPage(tiktok, 'tiktok', 'channel')).toEqual({ platform: 'tiktok', id: '7126105719997088769', name: 'タマ' });
    const video = '<script>window.pageInfo = window.videoInfo = {"currentVideoId":1,"user":{"action":3,"href":"13930978","name":"橘猫子"}};</script>';
    expect(readCreatorFromPage(video, 'acfun', 'video')).toEqual({ platform: 'acfun', id: '13930978', name: '橘猫子' });
    const space = '<div id="ac-space-info" data-uid="13930978"><span class="text-overflow name" title="橘&amp;猫">橘&amp;猫</span>';
    expect(readCreatorFromPage(space, 'acfun', 'channel')).toEqual({ platform: 'acfun', id: '13930978', name: '橘&猫' });
    const user = { id: '1152740752', login: 'raineyspring', displayName: 'Raineyspring' };
    const creator = { platform: 'twitch', id: '1152740752', name: 'Raineyspring', handle: 'raineyspring' };
    expect(readCreatorFromPage(JSON.stringify({ data: { user } }), 'twitch', 'channel')).toEqual(creator);
    expect(readCreatorFromPage(JSON.stringify({ data: { video: { owner: user } } }), 'twitch', 'video')).toEqual(creator);
    for (const nothing of ['{"data":{"user":null}}', '{"errors":[]}', '']) expect(readCreatorFromPage(nothing, 'twitch', 'channel')).toBeNull();
    for (const platform of ['tiktok', 'acfun'] as const) expect(readCreatorFromPage('<html>captcha</html>', platform, 'channel')).toBeNull();
  });

  it('works offline when the link already has the ID, and reports failure otherwise', async () => {
    const offline = async () => { throw new Error('offline'); };
    expect(await resolveLink(UC, offline)).toEqual({ ok: true, creator: { platform: 'youtube', id: UC, name: '' } });
    expect(await resolveLink('@someone', offline)).toEqual({ ok: false, reason: 'lookup-failed' });
  });
});
