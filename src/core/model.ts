export const PLATFORMS = ['youtube', 'bilibili'] as const;
export type PlatformId = (typeof PLATFORMS)[number];

/** Stable identity of a creator. The name is only for display and may change. */
export interface Creator {
  platform: PlatformId;
  id: string;
  name: string;
}

export interface Rule extends Creator {
  speed: number;
  /** Milliseconds since the epoch. */
  updatedAt: number;
}

/** `null` means "not set": the next level down decides. */
export interface Defaults {
  global: number | null;
  youtube: number | null;
  bilibili: number | null;
}

export type LanguageSetting = 'auto' | 'zh' | 'en';

export interface Settings {
  autoRemember: boolean;
  showInPage: boolean;
  language: LanguageSetting;
}

export interface AppData {
  rules: ReadonlyMap<string, Rule>;
  defaults: Defaults;
  settings: Settings;
}

export const EMPTY_DEFAULTS: Defaults = { global: null, youtube: null, bilibili: null };
export const DEFAULT_SETTINGS: Settings = { autoRemember: false, showInPage: true, language: 'auto' };

export const MAX_NAME_LENGTH = 200;

export const isPlatform = (value: unknown): value is PlatformId =>
  PLATFORMS.includes(value as PlatformId);

const ID_PATTERN: Record<PlatformId, RegExp> = {
  youtube: /^UC[\w-]{22}$/,
  bilibili: /^[1-9]\d{0,19}$/,
};

export const isCreatorId = (platform: PlatformId, id: unknown): id is string =>
  typeof id === 'string' && ID_PATTERN[platform].test(id);

export const creatorKey = (creator: { platform: PlatformId; id: string }): string =>
  `${creator.platform}:${creator.id}`;

export const cleanName = (name: unknown): string =>
  typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH) : '';

export const creatorUrl = ({ platform, id }: { platform: PlatformId; id: string }): string =>
  platform === 'youtube'
    ? `https://www.youtube.com/channel/${id}`
    : `https://space.bilibili.com/${id}`;
