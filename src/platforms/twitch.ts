import { type PageBridge, type PlatformAdapter, NO_PAGE, pageFrom } from './adapter';

const PLAYER = '[data-a-target="video-player"]';

/** Recordings only: /videos/123 and /channel/video/123. Live channels and clips have other addresses. */
export function createTwitchAdapter(bridge: PageBridge): PlatformAdapter {
  const getPlayer = () => document.querySelector<HTMLElement>(PLAYER);

  return {
    platform: 'twitch',
    readPage() {
      const videoKey = /^\/(?:videos|\w+\/v(?:ideo)?)\/(\d+)/.exec(location.pathname)?.[1];
      return videoKey ? pageFrom('twitch', videoKey, bridge.read()) : NO_PAGE;
    },
    getVideo: () => getPlayer()?.querySelector('video') ?? null,
    isAd: () => !!getPlayer()?.querySelector('[data-a-target^="video-ad"]'),
    setRate(video, rate) { video.playbackRate = rate; },
    isSpeedInput(event) {
      if (!(event.target instanceof Element)) return false;
      const option = '[data-a-target="player-settings-submenu-speed-option"]';
      return !!(event.target.closest(option) ?? event.target.closest('[role="menuitemradio"]')?.querySelector(option))
        || (event instanceof KeyboardEvent && (event.key === '<' || event.key === '>'));
    },
    isHoldInput: () => false,
    getControlBar() {
      const bars = [...getPlayer()?.querySelectorAll<HTMLElement>('.player-controls__right-control-group') ?? []];
      return bars.find((bar) => bar.offsetWidth > 0) ?? bars[0] ?? null;
    },
    getControlHeight: () => null,
    getPlayer,
  };
}
