import type { Creator, PlatformId } from '../core/model';

/** What the page is showing right now, as far as the site lets us know. */
export interface PageState {
  /** Identifies the video being watched; null when there is no supported video page. */
  videoKey: string | null;
  /** Null until the site's own data for exactly this video is available. */
  creator: Creator | null;
  /** The address bar and the player disagree: the site is between two videos. */
  switching: boolean;
  live: boolean;
}

export interface PlatformAdapter {
  readonly platform: PlatformId;
  readPage(): PageState;
  getVideo(): HTMLVideoElement | null;
  isAd(): boolean;
  setRate(video: HTMLVideoElement, rate: number): void;
  /** True when this input is the user operating the site's own speed control. */
  isSpeedInput(event: Event): boolean;
  /** True when holding this input makes the site speed up until it is released. */
  isHoldInput(event: Event): boolean;
  /** Where the in-page button and panel go. */
  getControlBar(): Element | null;
  /** Height of the site's buttons if they do not fill the bar, so ours lines up with them. */
  getControlHeight(): number | null;
  getPlayer(): HTMLElement | null;
}

/** Facts only the page's own JavaScript environment can provide. */
export interface PageFacts {
  videoId: string;
  creatorId: string;
  creatorName: string;
  live: boolean;
}

export interface PageBridge {
  read(): PageFacts | null;
  /** Uses the site's player API so its own menu stays in sync. False if that was not possible. */
  setRate(rate: number): boolean;
}

export const NO_PAGE: PageState = { videoKey: null, creator: null, switching: false, live: false };
