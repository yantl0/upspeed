export const PLATFORMS = ['youtube', 'bilibili', 'tiktok', 'acfun', 'twitch'] as const;
export type PlatformId = (typeof PLATFORMS)[number];

/** Stable identity of a creator. The name is only for display and may change. */
export interface Creator {
  platform: PlatformId;
  id: string;
  name: string;
  /** The name in the creator's address, only where the ID alone does not lead to their page (Twitch). */
  handle?: string;
}

export interface Rule extends Creator {
  speed: number;
  /** Milliseconds since the epoch. */
  updatedAt: number;
}

/** `null` means "not set": the next level down decides. */
export type Defaults = Record<'global' | PlatformId, number | null>;

export const DEFAULT_KEYS = ['global', ...PLATFORMS] as const;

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

/** Builds one value per default, so that a new platform cannot be forgotten anywhere. */
export const mapDefaults = (value: (key: keyof Defaults) => number | null): Defaults =>
  Object.fromEntries(DEFAULT_KEYS.map((key) => [key, value(key)])) as Defaults;

export const EMPTY_DEFAULTS: Defaults = mapDefaults(() => null);
export const DEFAULT_SETTINGS: Settings = { autoRemember: true, showInPage: true, language: 'auto' };

export const MAX_NAME_LENGTH = 200;

export const isPlatform = (value: unknown): value is PlatformId =>
  PLATFORMS.includes(value as PlatformId);

const ID_PATTERN: Record<PlatformId, RegExp> = {
  youtube: /^UC[\w-]{22}$/,
  bilibili: /^[1-9]\d{0,19}$/,
  tiktok: /^[1-9]\d{0,24}$/,
  acfun: /^[1-9]\d{0,19}$/,
  twitch: /^[1-9]\d{0,19}$/,
};

export const isCreatorId = (platform: PlatformId, id: unknown): id is string =>
  typeof id === 'string' && ID_PATTERN[platform].test(id);

export const creatorKey = (creator: { platform: PlatformId; id: string }): string =>
  `${creator.platform}:${creator.id}`;

export const cleanName = (name: unknown): string =>
  typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH) : '';

/** For spreading into a creator: `{ handle }` where the platform uses one and the value is valid. */
export const handleOf = (platform: PlatformId, handle: unknown): { handle?: string } =>
  platform === 'twitch' && typeof handle === 'string' && /^[a-z\d]\w{0,24}$/i.test(handle)
    ? { handle: handle.toLowerCase() } : {};

const CREATOR_URL: Record<PlatformId, (creator: Pick<Creator, 'id' | 'handle'>) => string | null> = {
  youtube: ({ id }) => `https://www.youtube.com/channel/${id}`,
  bilibili: ({ id }) => `https://space.bilibili.com/${id}`,
  tiktok: ({ id }) => `https://www.tiktok.com/share/user/${id}`, // redirects to the current @name
  acfun: ({ id }) => `https://www.acfun.cn/u/${id}`,
  twitch: ({ handle }) => (handle ? `https://www.twitch.tv/${handle}` : null),
};

export const creatorUrl = (creator: Pick<Creator, 'platform' | 'id' | 'handle'>): string | null =>
  CREATOR_URL[creator.platform](creator);
