/*
 * TikTok keeps the previous, current and next video on the page at the same time.
 * Both sides of the bridge have to agree on which one is current, so that is decided here.
 */

const VIDEOS = 'article[data-e2e="recommend-list-item-container"] video';

function visibleHeight(element: Element): number {
  const box = element.getBoundingClientRect();
  const height = element.ownerDocument.defaultView?.innerHeight ?? 0;
  return box.width > 0 ? Math.min(box.bottom, height) - Math.max(box.top, 0) : 0;
}

export function currentVideo(doc: Document): HTMLVideoElement | null {
  // A video opened over the page (from a profile, for example) is a different player; the feed behind it is not in use.
  if (doc.querySelector('[data-browser-mode-open="true"]')) return null;
  const shown = [...doc.querySelectorAll<HTMLVideoElement>(VIDEOS)]
    .map((video) => ({ video, height: visibleHeight(video) }))
    .filter(({ height }) => height > 0);
  // Only one plays at a time, and it starts before scrolling has finished. If none plays, the user paused it.
  const playing = shown.filter(({ video }) => !video.paused);
  const candidates = playing.length ? playing : shown;
  return candidates.reduce<typeof shown[number] | null>((best, next) => (!best || next.height > best.height ? next : best), null)?.video ?? null;
}

export const videoIdOf = (video: Element): string =>
  /^xgwrapper-\d+-(\d+)$/.exec(video.closest('.xgplayer-container')?.id ?? '')?.[1] ?? '';
