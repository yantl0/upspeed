import { cleanName, isCreatorId } from '../core/model';
import { sameSpeed } from '../core/speed';
import { type PageBridge, type PlatformAdapter, NO_PAGE } from './adapter';

const PLAYER = '#movie_player';

export function createYouTubeAdapter(bridge: PageBridge): PlatformAdapter {
  const getPlayer = () => document.querySelector<HTMLElement>(PLAYER);
  // While browsing with the mini player open, the address bar no longer names the video.
  const inMiniPlayer = () => !!document.querySelector('ytd-miniplayer[active], ytd-app[miniplayer-is-active]');

  return {
    platform: 'youtube',
    readPage() {
      const onWatchPage = location.pathname === '/watch';
      const urlId = onWatchPage ? new URLSearchParams(location.search).get('v') : null;
      if (!urlId && !inMiniPlayer()) return NO_PAGE;
      const facts = bridge.read();
      const videoKey = urlId ?? facts?.videoId;
      if (!videoKey) return NO_PAGE;
      if (!facts?.videoId) return { ...NO_PAGE, videoKey };
      if (facts.videoId !== videoKey) return { ...NO_PAGE, videoKey, switching: true };
      const creator = isCreatorId('youtube', facts.creatorId)
        ? { platform: 'youtube' as const, id: facts.creatorId, name: cleanName(facts.creatorName) }
        : null;
      return { videoKey, creator, switching: false, live: facts.live };
    },
    getVideo: () => getPlayer()?.querySelector<HTMLVideoElement>('video.html5-main-video')
      ?? getPlayer()?.querySelector('video') ?? null,
    isAd() {
      const classes = getPlayer()?.classList;
      return !!classes && (classes.contains('ad-showing') || classes.contains('ad-interrupting'));
    },
    setRate(video, rate) {
      bridge.setRate(rate);
      // The player API only knows its own steps (up to 2×); set anything else directly.
      if (!sameSpeed(video.playbackRate, rate)) video.playbackRate = rate;
    },
    isSpeedInput(event) {
      if (event instanceof KeyboardEvent) return event.key === '<' || event.key === '>';
      return event.target instanceof Element && !!event.target.closest('.ytp-settings-menu, .ytp-popup')
        && !event.target.closest('.ytp-quality-menu');
    },
    isHoldInput(event) {
      if (event instanceof KeyboardEvent) return event.key === ' ';
      return event.target instanceof Element && !!event.target.closest(PLAYER);
    },
    getControlBar: () => getPlayer()?.querySelector('.ytp-right-controls') ?? null,
    getControlHeight: () => null,
    getPlayer,
  };
}
