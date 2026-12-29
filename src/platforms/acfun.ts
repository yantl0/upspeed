import { type PageBridge, type PlatformAdapter, NO_PAGE, pageFrom } from './adapter';

const PLAYER = '#ACPlayer .container-player';

/** /v/ac123 and /v/ac123_2 (its second part). */
export function createAcFunAdapter(bridge: PageBridge): PlatformAdapter {
  const getPlayer = () => document.querySelector<HTMLElement>(PLAYER);

  return {
    platform: 'acfun',
    readPage() {
      const videoKey = /^\/v\/ac(\d+)/.exec(location.pathname)?.[1];
      return videoKey ? pageFrom('acfun', videoKey, bridge.read()) : NO_PAGE;
    },
    getVideo: () => getPlayer()?.querySelector('video') ?? null,
    isAd: () => false,
    // The player's own menu follows the video element.
    setRate(video, rate) { video.playbackRate = rate; },
    isSpeedInput: (event) => !(event instanceof KeyboardEvent)
      && event.target instanceof Element && !!event.target.closest('.control-btn.speed'),
    isHoldInput(event) {
      if (event instanceof KeyboardEvent) return event.key === 'ArrowRight';
      return event.target instanceof Element && !!event.target.closest(PLAYER) && !event.target.closest('.container-controls');
    },
    getControlBar: () => getPlayer()?.querySelector('.control-bar-top .box-right') ?? null,
    getControlHeight: () => null,
    getPlayer,
  };
}
