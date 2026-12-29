import { type Creator, type PlatformId, cleanName, handleOf, isCreatorId } from './model';

/** One request to a site. With `post` it asks the site's data service instead of reading a page. */
export interface Lookup {
  url: string;
  post?: { headers: Record<string, string>; body: string };
}

export type LinkResult =
  /** The link already contains the stable ID. `lookup` can still provide a display name. */
  | { kind: 'creator'; platform: PlatformId; id: string; lookup?: Lookup }
  /** Handles and video links: one page has to be read to learn the ID. */
  | { kind: 'lookup'; platform: PlatformId; lookup: Lookup; page: 'channel' | 'video' }
  | { kind: 'invalid'; reason: 'unsupported' | 'short-link' };

const YT = 'https://www.youtube.com';
const VIDEO_ID = /^[\w-]{11}$/;
const HANDLE = /^@[^\s/?#@]{1,100}$/;
const unsupported: LinkResult = { kind: 'invalid', reason: 'unsupported' };

const youtubeCreator = (id: string): LinkResult =>
  ({ kind: 'creator', platform: 'youtube', id, lookup: { url: `${YT}/channel/${id}` } });
const youtubePage = (path: string, page: 'channel' | 'video'): LinkResult =>
  ({ kind: 'lookup', platform: 'youtube', lookup: { url: YT + path }, page });

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

export function parseLink(input: string): LinkResult {
  const text = input.trim();
  if (isCreatorId('youtube', text)) return youtubeCreator(text);
  if (HANDLE.test(text)) return youtubePage(`/${encodeURIComponent(text).replace('%40', '@')}`, 'channel');
  const uid = /^uid[:：\s]*(\d+)$/i.exec(text)?.[1];
  if (uid) return isCreatorId('bilibili', uid) ? { kind: 'creator', platform: 'bilibili', id: uid } : unsupported;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return unsupported;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return unsupported;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean).map(decode);

  if (host === 'youtube.com' || host === 'm.youtube.com') return parseYouTube(url, parts);
  if (host === 'youtu.be') return youtubeVideo(parts[0]);
  if (['b23.tv', 'vm.tiktok.com', 'vt.tiktok.com'].includes(host)) return { kind: 'invalid', reason: 'short-link' };
  if (host === 'tiktok.com' || host === 'm.tiktok.com') return parseTikTok(parts);
  if (host === 'acfun.cn') return parseAcFun(parts);
  if (host === 'twitch.tv' || host === 'm.twitch.tv') return parseTwitch(parts);
  if (host === 'space.bilibili.com') return bilibiliCreator(parts[0]);
  if (host === 'bilibili.com' || host === 'm.bilibili.com') {
    if (parts[0] === 'space') return bilibiliCreator(parts[1]);
    const video = parts[0] === 'video' ? parts[1] : url.searchParams.get('bvid') ?? undefined;
    if (video && /^(BV[a-zA-Z\d]{10}|av\d{1,20})$/.test(video)) {
      return { kind: 'lookup', platform: 'bilibili', lookup: { url: `https://www.bilibili.com/video/${video}/` }, page: 'video' };
    }
  }
  return unsupported;
}

const youtubeVideo = (id: string | null | undefined): LinkResult =>
  id && VIDEO_ID.test(id) ? youtubePage(`/watch?v=${id}`, 'video') : unsupported;

const bilibiliCreator = (id: string | undefined): LinkResult =>
  isCreatorId('bilibili', id) ? { kind: 'creator', platform: 'bilibili', id } : unsupported;

function parseYouTube(url: URL, parts: string[]): LinkResult {
  const [first, second] = parts;
  if (first === 'watch') return youtubeVideo(url.searchParams.get('v'));
  if (first === 'shorts' || first === 'live') return youtubeVideo(second);
  if (first === 'channel') return isCreatorId('youtube', second) ? youtubeCreator(second) : unsupported;
  if (first && HANDLE.test(first)) return youtubePage(`/@${encodeURIComponent(first.slice(1))}`, 'channel');
  if ((first === 'c' || first === 'user') && second) {
    return youtubePage(`/${first}/${encodeURIComponent(second)}`, 'channel');
  }
  return unsupported;
}

/** Every TikTok link but the short ones names the creator, so the video itself is not needed. */
function parseTikTok([first, second, third]: string[]): LinkResult {
  if (first === 't') return { kind: 'invalid', reason: 'short-link' };
  if (first === 'share' && second === 'user' && isCreatorId('tiktok', third)) {
    return { kind: 'creator', platform: 'tiktok', id: third, lookup: { url: `https://www.tiktok.com/share/user/${third}` } };
  }
  return first && /^@[\w.]{1,40}$/.test(first)
    ? { kind: 'lookup', platform: 'tiktok', lookup: { url: `https://www.tiktok.com/${first}` }, page: 'channel' } : unsupported;
}

function parseAcFun([first, second]: string[]): LinkResult {
  if (first === 'u' && isCreatorId('acfun', second)) {
    return { kind: 'creator', platform: 'acfun', id: second, lookup: { url: `https://www.acfun.cn/u/${second}` } };
  }
  const video = first === 'v' ? /^ac(\d{1,15})(?:_\d+)?$/.exec(second ?? '')?.[1] : null;
  return video ? { kind: 'lookup', platform: 'acfun', lookup: { url: `https://www.acfun.cn/v/ac${video}` }, page: 'video' } : unsupported;
}

/** Twitch pages arrive empty and ask this service for their data, with this public ID of the website. */
const twitchQuery = (query: string, value: string): Lookup => ({
  url: 'https://gql.twitch.tv/gql',
  post: {
    headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko', 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { value } }),
  },
});
const TWITCH_PAGES = ['directory', 'downloads', 'drops', 'inventory', 'jobs', 'p', 'payments', 'popout', 'search', 'settings',
  'store', 'subscriptions', 'team', 'turbo', 'videos', 'wallet'];

function parseTwitch([first = '', second = '', third = '']: string[]): LinkResult {
  const video = first === 'videos' ? second : /^v(ideo)?$/.test(second) ? third : '';
  if (/^\d{1,15}$/.test(video)) {
    return {
      kind: 'lookup', platform: 'twitch', page: 'video',
      lookup: twitchQuery('query($value: ID!) { video(id: $value) { owner { id login displayName } } }', video),
    };
  }
  if (!/^[a-z\d]\w{1,24}$/i.test(first) || TWITCH_PAGES.includes(first.toLowerCase())) return unsupported;
  return {
    kind: 'lookup', platform: 'twitch', page: 'channel',
    lookup: twitchQuery('query($value: String!) { user(login: $value) { id login displayName } }', first.toLowerCase()),
  };
}

/** Reads the creator out of the answer to a lookup. Data only: nothing is executed. */
export function readCreatorFromPage(html: string, platform: PlatformId, page: 'channel' | 'video'): Creator | null {
  let id: unknown;
  let name: unknown;
  let handle: unknown;
  if (platform === 'bilibili') {
    const state = extractJson(html, '__INITIAL_STATE__=') as { videoData?: { owner?: { mid?: unknown; name?: unknown } } } | null;
    id = String(state?.videoData?.owner?.mid ?? '');
    name = state?.videoData?.owner?.name;
  } else if (platform === 'tiktok') {
    const info = extractJson(html, '"userInfo":') as { user?: { id?: unknown; nickname?: unknown; uniqueId?: unknown } } | null;
    id = info?.user?.id;
    name = info?.user?.nickname || info?.user?.uniqueId;
  } else if (platform === 'acfun') {
    if (page === 'video') {
      const user = (extractJson(html, 'window.videoInfo =') as { user?: { id?: unknown; href?: unknown; name?: unknown } } | null)?.user;
      id = String(user?.id ?? user?.href ?? '');
      name = user?.name;
    } else {
      id = /id="ac-space-info" data-uid="(\d+)"/.exec(html)?.[1];
      name = decodeEntities(/<span class="text-overflow name" title="([^"]*)"/.exec(html)?.[1] ?? '');
    }
  } else if (platform === 'twitch') {
    type User = { id?: unknown; login?: unknown; displayName?: unknown } | null;
    const data = (extractJson(html, '"data":') ?? {}) as { user?: User; video?: { owner?: User } | null };
    const user = page === 'video' ? data.video?.owner : data.user;
    id = user?.id;
    name = user?.displayName || user?.login;
    handle = user?.login;
  } else if (page === 'video') {
    const details = extractJson(html, '"videoDetails":') as { channelId?: unknown; author?: unknown } | null;
    id = details?.channelId;
    name = details?.author;
  } else {
    id = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/([\w-]+)"/.exec(html)?.[1]
      ?? /"externalId":"([\w-]+)"/.exec(html)?.[1];
    name = decodeEntities(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? '');
  }
  return isCreatorId(platform, id) ? { platform, id, name: cleanName(name), ...handleOf(platform, handle) } : null;
}

/** Parses the JSON object that follows `marker`, ignoring whatever comes after it. */
function extractJson(text: string, marker: string): unknown {
  const start = text.indexOf('{', text.indexOf(marker) + marker.length);
  if (!text.includes(marker) || start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeEntities = (text: string): string =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, named) => {
    if (named) return ENTITIES[named.toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

export type FetchText = (lookup: Lookup) => Promise<string>;
export type LookupOutcome = { ok: true; creator: Creator } | { ok: false; reason: 'unsupported' | 'short-link' | 'lookup-failed' };

export async function resolveLink(input: string, fetchText: FetchText): Promise<LookupOutcome> {
  const link = parseLink(input);
  if (link.kind === 'invalid') return { ok: false, reason: link.reason };
  if (link.kind === 'creator') {
    const creator: Creator = { platform: link.platform, id: link.id, name: '' };
    if (link.lookup) {
      try {
        const found = readCreatorFromPage(await fetchText(link.lookup), link.platform, 'channel');
        if (found?.id === link.id) creator.name = found.name;
      } catch { /* The name is cosmetic; it is filled in on the next visit. */ }
    }
    return { ok: true, creator };
  }
  try {
    const creator = readCreatorFromPage(await fetchText(link.lookup), link.platform, link.page);
    if (creator) return { ok: true, creator };
  } catch { /* reported below */ }
  return { ok: false, reason: 'lookup-failed' };
}
