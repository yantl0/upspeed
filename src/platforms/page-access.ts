import type { PlatformId } from '../core/model';
import type { PageBridge, PageFacts } from './adapter';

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

export function createPageAccess(platform: PlatformId, win: Window): PageBridge {
  const access = platform === 'youtube' ? youtube(win) : bilibili(win);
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
