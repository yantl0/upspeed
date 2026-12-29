import {
  type AppData, type Creator, type Defaults, type Rule, type Settings,
  DEFAULT_SETTINGS, EMPTY_DEFAULTS, cleanName, creatorKey, isCreatorId, isPlatform,
} from './model';
import { parseSpeed } from './speed';

/** The few storage operations each build has to provide. */
export interface KeyValueBackend {
  getAll(): Promise<Record<string, unknown>>;
  set(entries: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  /** Called after any change, including changes made in other tabs. */
  onChange(listener: () => void): void;
}

const PREFIX = 'upspeed:';
const RULE_PREFIX = `${PREFIX}rule:`;
const DEFAULTS_KEY = `${PREFIX}defaults`;
const SETTINGS_KEY = `${PREFIX}settings`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function readRule(value: unknown): Rule | null {
  if (!isRecord(value) || !isPlatform(value.platform) || !isCreatorId(value.platform, value.id)) return null;
  const speed = parseSpeed(value.speed);
  if (speed === null) return null;
  const updatedAt = typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) && value.updatedAt >= 0
    ? Math.min(value.updatedAt, 8.64e15) : 0;
  return { platform: value.platform, id: value.id, name: cleanName(value.name), speed, updatedAt };
}

export function readDefaults(value: unknown): Defaults {
  if (!isRecord(value)) return { ...EMPTY_DEFAULTS };
  return {
    global: parseSpeed(value.global),
    youtube: parseSpeed(value.youtube),
    bilibili: parseSpeed(value.bilibili),
  };
}

function readSettings(value: unknown): Settings {
  const source = isRecord(value) ? value : {};
  return {
    // Version 0.1 wrote `false` here together with any other preference, so a stored `false` may or may
    // not have been a choice. It stays off either way: wrongly saving speeds is worse than not saving them.
    autoRemember: typeof source.autoRemember === 'boolean' ? source.autoRemember : DEFAULT_SETTINGS.autoRemember,
    showInPage: source.showInPage !== false,
    language: source.language === 'zh' || source.language === 'en' ? source.language : DEFAULT_SETTINGS.language,
  };
}

function readAll(raw: Record<string, unknown>): AppData {
  const rules = new Map<string, Rule>();
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith(RULE_PREFIX)) continue;
    const rule = readRule(value);
    if (rule) rules.set(creatorKey(rule), rule);
  }
  return { rules, defaults: readDefaults(raw[DEFAULTS_KEY]), settings: readSettings(raw[SETTINGS_KEY]) };
}

/**
 * In-memory copy of the user's data plus write-through to the backend.
 * Every rule has its own storage key, so two tabs saving different creators
 * at the same moment cannot overwrite each other.
 */
export class Store {
  #data: AppData = { rules: new Map(), defaults: { ...EMPTY_DEFAULTS }, settings: { ...DEFAULT_SETTINGS } };
  /** Only what the user has chosen, so that a default can still change for everyone else. */
  #chosenSettings: Record<string, unknown> = {};
  #listeners = new Set<() => void>();
  #loadId = 0;

  constructor(private readonly backend: KeyValueBackend, private readonly now: () => number = Date.now) {}

  get data(): AppData {
    return this.#data;
  }

  async init(): Promise<void> {
    this.backend.onChange(() => void this.reload());
    await this.reload();
  }

  async reload(): Promise<void> {
    const id = ++this.#loadId;
    const raw = await this.backend.getAll();
    if (id !== this.#loadId) return; // a newer reload is on its way
    this.#data = readAll(raw);
    const settings = raw[SETTINGS_KEY];
    this.#chosenSettings = isRecord(settings) ? settings : {};
    for (const listener of this.#listeners) listener();
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  getRule(creator: Pick<Creator, 'platform' | 'id'>): Rule | null {
    return this.#data.rules.get(creatorKey(creator)) ?? null;
  }

  async saveRule(creator: Creator, speed: number): Promise<void> {
    const rule = readRule({ ...creator, speed, updatedAt: this.now() });
    if (!rule) throw new Error('Invalid rule');
    await this.#write({ [RULE_PREFIX + creatorKey(rule)]: rule });
  }

  /** Writes a rule back exactly as it was (undo) or refreshes its display name. */
  async putRule(rule: Rule): Promise<void> {
    await this.#write({ [RULE_PREFIX + creatorKey(rule)]: rule });
  }

  async removeRule(creator: Pick<Creator, 'platform' | 'id'>): Promise<void> {
    await this.backend.remove([RULE_PREFIX + creatorKey(creator)]);
    await this.reload();
  }

  async setDefaults(defaults: Defaults): Promise<void> {
    await this.#write({ [DEFAULTS_KEY]: readDefaults(defaults) });
  }

  async setSettings(patch: Partial<Settings>): Promise<void> {
    await this.#write({ [SETTINGS_KEY]: { ...this.#chosenSettings, ...patch } });
  }

  /**
   * merge: imported rules win over existing ones with the same creator, others stay;
   * only defaults that are set in the file are taken over.
   * replace: rules and defaults become exactly what the file contains.
   */
  async importRules(rules: readonly Rule[], defaults: Defaults, mode: 'merge' | 'replace'): Promise<void> {
    await this.reload();
    const entries: Record<string, unknown> = {};
    for (const rule of rules) entries[RULE_PREFIX + creatorKey(rule)] = rule;
    const current = this.#data.defaults;
    entries[DEFAULTS_KEY] = mode === 'replace' ? defaults : {
      global: defaults.global ?? current.global,
      youtube: defaults.youtube ?? current.youtube,
      bilibili: defaults.bilibili ?? current.bilibili,
    };
    const stale = mode === 'replace'
      ? [...this.#data.rules.keys()].map((key) => RULE_PREFIX + key).filter((key) => !(key in entries))
      : [];
    // Write first, delete second: a failed write must not leave the user with nothing.
    await this.backend.set(entries);
    if (stale.length) await this.backend.remove(stale);
    await this.reload();
  }

  async #write(entries: Record<string, unknown>): Promise<void> {
    await this.backend.set(entries);
    await this.reload();
  }
}
