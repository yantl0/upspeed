import { cleanName, isCreatorId } from '../core/model';
import { sameSpeed } from '../core/speed';
import { type PageBridge, type PlatformAdapter, NO_PAGE } from './adapter';

const PLAYER = '.bpx-player-container';

/** /video/BV…, /video/av… and the /list/…?bvid=BV… pages (collections, favourites, watch later). */
function readAddress(): { bvid: string | null } | null {
  const [section, id] = location.pathname.split('/').filter(Boolean);
  if (section === 'video' && id) return { bvid: /^BV\w{10}$/.test(id) ? id : null };
  if (section === 'list') return { bvid: new URLSearchParams(location.search).get('bvid') };
  return null;
}

export function createBilibiliAdapter(bridge: PageBridge): PlatformAdapter {
  const getPlayer = () => document.querySelector<HTMLElement>(PLAYER);

  return {
    platform: 'bilibili',
    readPage() {
      const address = readAddress();
      if (!address) return NO_PAGE;
      const facts = bridge.read();
      const videoKey = address.bvid ?? facts?.videoId;
      if (!videoKey) return NO_PAGE;
      if (!facts?.videoId) return { ...NO_PAGE, videoKey };
      if (facts.videoId !== videoKey) return { ...NO_PAGE, videoKey, switching: true };
      const creator = isCreatorId('bilibili', facts.creatorId)
        ? { platform: 'bilibili' as const, id: facts.creatorId, name: cleanName(facts.creatorName) }
        : null;
      return { videoKey, creator, switching: false, live: false };
    },
    getVideo: () => getPlayer()?.querySelector('video') ?? null,
    isAd: () => false,
    setRate(video, rate) {
      bridge.setRate(rate);
      if (!sameSpeed(video.playbackRate, rate)) video.playbackRate = rate;
    },
    isSpeedInput(event) {
      // Shift+1 / Shift+2 are the site's own speed shortcuts.
      if (event instanceof KeyboardEvent) return event.shiftKey && (event.code === 'Digit1' || event.code === 'Digit2');
      return event.target instanceof Element && !!event.target.closest('.bpx-player-ctrl-playbackrate');
    },
    isHoldInput(event) {
      if (event instanceof KeyboardEvent) return event.key === 'ArrowRight';
      return event.target instanceof Element && !!event.target.closest('.bpx-player-video-area');
    },
    getControlBar: () => getPlayer()?.querySelector('.bpx-player-control-bottom-right') ?? null,
    getControlHeight: () => getPlayer()?.querySelector<HTMLElement>('.bpx-player-ctrl-setting')?.offsetHeight || null,
    getPlayer,
  };
}
