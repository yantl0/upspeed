import { type PageBridge, type PlatformAdapter, NO_PAGE, pageFrom } from './adapter';
import { currentVideo, videoIdOf } from './tiktok-feed';

/** The "For You" feed and the pages of single videos. Both are lists of <article>s, one per video. */
export function createTikTokAdapter(bridge: PageBridge): PlatformAdapter {
  const getVideo = () => currentVideo(document);
  const getSection = () => getVideo()?.closest<HTMLElement>('[data-e2e="feed-video"]') ?? null;
  /** The feed has one control bar, laid over whichever video is current, with a speed button of its own. */
  const getFeedColumn = () => getVideo()?.closest<HTMLElement>('[data-e2e="anchoring-player-column"]') ?? null;
  const getSpeedButton = () => getFeedColumn()?.querySelector('[data-e2e="cinema-playback-control-speed"]') ?? null;

  return {
    platform: 'tiktok',
    feed: true,
    readPage() {
      const video = getVideo();
      const videoKey = video && videoIdOf(video);
      return videoKey ? pageFrom('tiktok', videoKey, bridge.read()) : NO_PAGE;
    },
    getVideo,
    isAd: () => bridge.read()?.ad === true,
    setRate(video, rate) { video.playbackRate = rate; },
    isSpeedInput: (event) => !(event instanceof KeyboardEvent && !['Enter', ' '].includes(event.key))
      && event.target instanceof Element
      && !!event.target.closest('[data-e2e="cinema-playback-control-speed"], [data-e2e^="more-menu-popover_speed"]'),
    isHoldInput: (event) => !(event instanceof KeyboardEvent)
      && event.target instanceof Element && !!event.target.closest('[data-e2e="feed-video"]'),
    // On the page of a single video there is only a "more" button at the top.
    getControlBar: () => (getSpeedButton() ?? getSection()?.querySelector('[data-e2e="more-menu-icon"]'))?.parentElement ?? null,
    getControlHeight: () => null,
    getPlayer: () => getFeedColumn() ?? getSection(),
  };
}
