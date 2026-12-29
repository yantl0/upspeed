import type { PlatformId } from '../core/model';
import type { PageBridge, PageFacts } from './adapter';
import { currentVideo, videoIdOf } from './tiktok-feed';

/*
 * Everything here runs against the page's own `window`. The userscript calls it
 * directly through `unsafeWindow`; the extension runs it in the MAIN world and
 * talks to it over synchronous DOM events (see bridge.ts).
 * Page data is untrusted: every field is checked before use.
 */

interface YouTubePlayer extends HTMLElement {
  getPlayerResponse?(): { videoDetails?: Record<string, unknown> } | null | undefined;
  getAvailablePlaybackRates?(): number[];
  setPlaybackRate?(rate: number): void;
}

interface BilibiliVideo { bvid?: unknown; owner?: { mid?: unknown; name?: unknown } }

interface BilibiliWindow {
  __INITIAL_STATE__?: { videoData?: BilibiliVideo };
  player?: {
    getManifest?(): { bvid?: unknown } | null | undefined;
    setPlaybackRate?(rate: number): void;
  };
}

interface BilibiliRoot extends Element {
  __vue__?: { $store?: { state?: { videoData?: BilibiliVideo } } };
}

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

function youtube(win: Window): PageBridge {
  const player = () => win.document.querySelector<YouTubePlayer>('#movie_player');
  return {
    read() {
      const details = player()?.getPlayerResponse?.()?.videoDetails;
      if (!details) return null;
      return {
        videoId: text(details.videoId),
        creatorId: text(details.channelId),
        creatorName: text(details.author),
        live: details.isLive === true || details.isUpcoming === true,
      };
    },
    setRate(rate) {
      const api = player();
      if (!api?.setPlaybackRate || !api.getAvailablePlaybackRates?.().includes(rate)) return false;
      api.setPlaybackRate(rate);
      return true;
    },
  };
}

function bilibili(win: Window): PageBridge {
  const page = win as unknown as BilibiliWindow;
  return {
    read() {
      // The store follows in-page navigation; __INITIAL_STATE__ keeps describing the first video.
      const store = win.document.querySelector<BilibiliRoot>('#app')?.__vue__?.$store?.state?.videoData;
      const sources = [store, page.__INITIAL_STATE__?.videoData].filter((data) => !!data?.bvid);
      const playing = text(page.player?.getManifest?.()?.bvid) || text(sources[0]?.bvid);
      if (!playing) return null;
      // Page data and player are updated separately; only trust data about the video being played.
      const owner = sources.find((data) => text(data?.bvid) === playing)?.owner;
      return { videoId: playing, creatorId: text(owner?.mid), creatorName: text(owner?.name), live: false };
    },
    setRate(rate) {
      if (!page.player?.setPlaybackRate) return false;
      page.player.setPlaybackRate(rate);
      return true;
    },
  };
}

// ---------- Sites built with React ----------

/** React keeps a component's data ("props") in a tree that hangs on its elements under a random key. */
interface Fiber { memoizedProps?: Record<string, unknown> | null; return?: Fiber | null; child?: Fiber | null; sibling?: Fiber | null }

const reactValue = (element: Element, prefix: string): unknown => {
  const key = Object.keys(element).find((name) => name.startsWith(prefix));
  return key && (element as unknown as Record<string, unknown>)[key];
};

/** Looks through the components around an element, from the inside out. */
function findAround<T>(element: Element | null, limit: number, pick: (props: Record<string, unknown>) => T | null): T | null {
  let fiber: Fiber | null | undefined;
  for (let node = element; node && !fiber; node = node.parentElement) fiber = reactValue(node, '__reactFiber$') as Fiber | undefined;
  for (let i = 0; fiber && i < limit; i++, fiber = fiber.return) {
    const found = fiber.memoizedProps && pick(fiber.memoizedProps);
    if (found) return found;
  }
  return null;
}

interface TikTokItem { id?: unknown; author?: unknown; authorId?: unknown; nickname?: unknown; isAd?: unknown }

function tiktok(win: Window): PageBridge {
  return {
    read() {
      const video = currentVideo(win.document);
      const videoId = video && videoIdOf(video);
      if (!videoId) return null;
      // Several videos are on the page: take only the data that belongs to exactly this one.
      const item = findAround(video, 60, (props) => {
        const candidate = props.item as TikTokItem | null | undefined;
        return typeof candidate === 'object' && candidate && text(candidate.id) === videoId ? candidate : null;
      });
      const author = (typeof item?.author === 'object' ? item.author : null) as { id?: unknown; nickname?: unknown; uniqueId?: unknown } | null;
      return {
        videoId,
        creatorId: text(item?.authorId) || text(author?.id),
        creatorName: text(item?.nickname) || text(author?.nickname) || text(item?.author) || text(author?.uniqueId),
        live: false,
        ad: item?.isAd === true,
      };
    },
    setRate: () => false,
  };
}

function acfun(win: Window): PageBridge {
  const page = win as unknown as { pageInfo?: { dougaId?: unknown; user?: { id?: unknown; name?: unknown } } };
  return {
    read() {
      const info = page.pageInfo;
      if (!info?.dougaId) return null;
      return { videoId: text(info.dougaId), creatorId: text(info.user?.id), creatorName: text(info.user?.name), live: false };
    },
    setRate: () => false,
  };
}

interface TwitchOwner { id: string; login: string; name: string }

function twitch(win: Window): PageBridge {
  let lastVideo = '';
  let known: TwitchOwner | null = null;
  /** The channel's name arrives a little after its ID. Searching all the page's data for it has to end some time. */
  let searches = 0;
  const MAX_SEARCHES = 40;

  /** The page lists other videos too, so only an entry with this video's ID counts. */
  function findOwner(videoId: string): TwitchOwner | null {
    const root = win.document.querySelector('#root');
    const container = root && reactValue(root, '__reactContainer$') as { stateNode?: { current?: Fiber } } | undefined;
    const stack: (Fiber | null | undefined)[] = [container ? container.stateNode?.current : null];
    let nameless: TwitchOwner | null = null;
    for (let i = 0; stack.length && i < 50_000; i++) {
      const fiber = stack.pop();
      if (!fiber) continue;
      const video = fiber.memoizedProps?.video as { id?: unknown; owner?: { id?: unknown; login?: unknown; displayName?: unknown } } | null | undefined;
      if (video && typeof video === 'object' && text(video.id) === videoId && text(video.owner?.id)) {
        const owner = { id: text(video.owner?.id), login: text(video.owner?.login), name: text(video.owner?.displayName) };
        if (owner.name && owner.login) return owner;
        if (!nameless?.login) nameless = owner;
      }
      stack.push(fiber.sibling, fiber.child);
    }
    return nameless;
  }

  return {
    read() {
      const video = win.document.querySelector('[data-a-target="video-player"] video');
      const videoId = findAround(video, 60, (props) => text((props.content as { vodID?: unknown } | null | undefined)?.vodID) || null);
      if (!videoId) return null;
      if (lastVideo !== videoId) {
        lastVideo = videoId;
        known = null;
        searches = 0;
      }
      if (!known?.name && searches < MAX_SEARCHES) {
        searches++;
        known = findOwner(videoId) ?? known;
      }
      return {
        videoId, creatorId: known?.id ?? '', creatorHandle: known?.login ?? '', live: false,
        // An empty name means "not yet": the login would replace the proper name of a saved rule.
        creatorName: known?.name || (searches >= MAX_SEARCHES && known?.login) || '',
      };
    },
    setRate: () => false,
  };
}

const ACCESS: Record<PlatformId, (win: Window) => PageBridge> = { youtube, bilibili, tiktok, acfun, twitch };

export function createPageAccess(platform: PlatformId, win: Window): PageBridge {
  const access = ACCESS[platform](win);
  return {
    read(): PageFacts | null {
      try {
        return access.read();
      } catch {
        return null;
      }
    },
    setRate(rate) {
      try {
        return access.setRate(rate);
      } catch {
        return false;
      }
    },
  };
}
