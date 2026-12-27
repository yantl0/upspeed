import type { PlatformId } from '../core/model';
import type { PageBridge, PlatformAdapter } from './adapter';
import { createBilibiliAdapter } from './bilibili';
import { createYouTubeAdapter } from './youtube';

export function platformOf(hostname: string): PlatformId | null {
  if (hostname === 'www.youtube.com') return 'youtube';
  if (hostname === 'www.bilibili.com') return 'bilibili';
  return null;
}

export const createAdapter = (platform: PlatformId, bridge: PageBridge): PlatformAdapter =>
  platform === 'youtube' ? createYouTubeAdapter(bridge) : createBilibiliAdapter(bridge);
