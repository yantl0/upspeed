import type { PlatformId } from '../core/model';
import { createAcFunAdapter } from './acfun';
import type { PageBridge, PlatformAdapter } from './adapter';
import { createBilibiliAdapter } from './bilibili';
import { createTikTokAdapter } from './tiktok';
import { createTwitchAdapter } from './twitch';
import { createYouTubeAdapter } from './youtube';

const HOSTS: Record<string, PlatformId> = {
  'www.youtube.com': 'youtube',
  'www.bilibili.com': 'bilibili',
  'www.tiktok.com': 'tiktok',
  'www.acfun.cn': 'acfun',
  'www.twitch.tv': 'twitch',
};

export const platformOf = (hostname: string): PlatformId | null =>
  Object.hasOwn(HOSTS, hostname) ? HOSTS[hostname]! : null;

/** Sites that load a new page for every video; the others need the script on all their pages. */
const PLAYER_PATHS: Partial<Record<PlatformId, RegExp>> = { bilibili: /^\/(video|list)\//, acfun: /^\/v\/ac/ };

/** Whether the extension's content script runs on this page. Has to match the manifest. */
export function runsOn(url: URL): boolean {
  const platform = platformOf(url.hostname);
  return !!platform && (PLAYER_PATHS[platform]?.test(url.pathname) ?? true);
}

const ADAPTERS: Record<PlatformId, (bridge: PageBridge) => PlatformAdapter> = {
  youtube: createYouTubeAdapter,
  bilibili: createBilibiliAdapter,
  tiktok: createTikTokAdapter,
  acfun: createAcFunAdapter,
  twitch: createTwitchAdapter,
};

export const createAdapter = (platform: PlatformId, bridge: PageBridge): PlatformAdapter => ADAPTERS[platform](bridge);
