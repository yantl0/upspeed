import { type Creator, type PlatformId, cleanName, isCreatorId } from './model';

export type LinkResult =
  /** The link already contains the stable ID. `lookupUrl` can still provide a display name. */
  | { kind: 'creator'; platform: PlatformId; id: string; lookupUrl?: string }
  /** Handles and video links: one page has to be read to learn the ID. */
  | { kind: 'lookup'; platform: PlatformId; url: string; page: 'channel' | 'video' }
  | { kind: 'invalid'; reason: 'unsupported' | 'short-link' };

const YT = 'https://www.youtube.com';
const VIDEO_ID = /^[\w-]{11}$/;
const HANDLE = /^@[^\s/?#@]{1,100}$/;
const unsupported: LinkResult = { kind: 'invalid', reason: 'unsupported' };

const youtubeCreator = (id: string): LinkResult =>
  ({ kind: 'creator', platform: 'youtube', id, lookupUrl: `${YT}/channel/${id}` });
const youtubePage = (path: string, page: 'channel' | 'video'): LinkResult =>
  ({ kind: 'lookup', platform: 'youtube', url: YT + path, page });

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
  if (host === 'b23.tv') return { kind: 'invalid', reason: 'short-link' };
  if (host === 'space.bilibili.com') return bilibiliCreator(parts[0]);
  if (host === 'bilibili.com' || host === 'm.bilibili.com') {
    if (parts[0] === 'space') return bilibiliCreator(parts[1]);
    const video = parts[0] === 'video' ? parts[1] : url.searchParams.get('bvid') ?? undefined;
    if (video && /^(BV[a-zA-Z\d]{10}|av\d{1,20})$/.test(video)) {
      return { kind: 'lookup', platform: 'bilibili', url: `https://www.bilibili.com/video/${video}/`, page: 'video' };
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

/** Reads the creator out of a page fetched for a 'lookup' link. Data only: nothing is executed. */
export function readCreatorFromPage(html: string, platform: PlatformId, page: 'channel' | 'video'): Creator | null {
  let id: unknown;
  let name: unknown;
  if (platform === 'bilibili') {
    const state = extractJson(html, '__INITIAL_STATE__=') as { videoData?: { owner?: { mid?: unknown; name?: unknown } } } | null;
    id = String(state?.videoData?.owner?.mid ?? '');
    name = state?.videoData?.owner?.name;
  } else if (page === 'video') {
    const details = extractJson(html, '"videoDetails":') as { channelId?: unknown; author?: unknown } | null;
    id = details?.channelId;
    name = details?.author;
  } else {
    id = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/([\w-]+)"/.exec(html)?.[1]
      ?? /"externalId":"([\w-]+)"/.exec(html)?.[1];
    name = decodeEntities(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? '');
  }
  return isCreatorId(platform, id) ? { platform, id, name: cleanName(name) } : null;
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

export type FetchText = (url: string) => Promise<string>;
export type LookupOutcome = { ok: true; creator: Creator } | { ok: false; reason: 'unsupported' | 'short-link' | 'lookup-failed' };

export async function resolveLink(input: string, fetchText: FetchText): Promise<LookupOutcome> {
  const link = parseLink(input);
  if (link.kind === 'invalid') return { ok: false, reason: link.reason };
  if (link.kind === 'creator') {
    const creator: Creator = { platform: link.platform, id: link.id, name: '' };
    if (link.lookupUrl) {
      try {
        const found = readCreatorFromPage(await fetchText(link.lookupUrl), link.platform, 'channel');
        if (found?.id === link.id) creator.name = found.name;
      } catch { /* The name is cosmetic; it is filled in on the next visit. */ }
    }
    return { ok: true, creator };
  }
  try {
    const creator = readCreatorFromPage(await fetchText(link.url), link.platform, link.page);
    if (creator) return { ok: true, creator };
  } catch { /* reported below */ }
  return { ok: false, reason: 'lookup-failed' };
}
