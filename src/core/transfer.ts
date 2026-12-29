import {
  type AppData, type Defaults, type Rule,
  DEFAULT_KEYS, EMPTY_DEFAULTS, cleanName, creatorKey, handleOf, isCreatorId, isPlatform,
} from './model';
import { parseSpeed } from './speed';

export const FORMAT_ID = 'upspeed';
export const FORMAT_VERSION = 1;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

export type ImportProblem = 'not-json' | 'wrong-format' | 'newer-version' | 'too-large';
export type EntryProblem = 'platform' | 'id' | 'speed' | 'shape' | 'handle';

export interface ImportPreview {
  /** 'legacy' covers the two older "YouTube speed memory" formats. */
  format: 'upspeed' | 'legacy';
  rules: Rule[];
  defaults: Defaults;
  skipped: { label: string; problem: EntryProblem }[];
}

export type ImportResult = { ok: true; preview: ImportPreview } | { ok: false; problem: ImportProblem };

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function exportJson(data: AppData, now = new Date()): string {
  const rules = [...data.rules.values()].sort((a, b) => creatorKey(a).localeCompare(creatorKey(b)));
  return `${JSON.stringify({
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    exportedAt: now.toISOString(),
    defaults: data.defaults,
    rules,
  }, null, 2)}\n`;
}

const label = (value: unknown, index: number): string => {
  const text = isRecord(value) ? cleanName(value.name) || cleanName(value.id) : '';
  return text ? `#${index + 1} ${text}` : `#${index + 1}`;
};

export function parseImport(text: string, now = Date.now()): ImportResult {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, problem: 'too-large' };
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, problem: 'not-json' };
  }
  if (!isRecord(json)) return { ok: false, problem: 'wrong-format' };
  if (json.format === FORMAT_ID) return parseCurrent(json, now);
  return parseLegacy(json, now);
}

function parseCurrent(json: Json, now: number): ImportResult {
  if (typeof json.version !== 'number' || !Number.isInteger(json.version) || json.version < 1) {
    return { ok: false, problem: 'wrong-format' };
  }
  if (json.version > FORMAT_VERSION) return { ok: false, problem: 'newer-version' };
  if (!Array.isArray(json.rules)) return { ok: false, problem: 'wrong-format' };

  const skipped: ImportPreview['skipped'] = [];
  const rules = new Map<string, Rule>();
  json.rules.forEach((entry: unknown, index) => {
    const skip = (problem: EntryProblem) => skipped.push({ label: label(entry, index), problem });
    if (!isRecord(entry)) return skip('shape');
    if (!isPlatform(entry.platform)) return skip('platform');
    if (!isCreatorId(entry.platform, entry.id)) return skip('id');
    const speed = parseSpeed(entry.speed);
    if (speed === null) return skip('speed');
    const time = entry.updatedAt;
    const updatedAt = typeof time === 'number' && time >= 0 && time <= now ? time : now;
    const { platform, id } = entry;
    const rule: Rule = { platform, id, name: cleanName(entry.name), ...handleOf(platform, entry.handle), speed, updatedAt };
    rules.set(creatorKey(rule), rule);
  });

  const defaults: Defaults = { ...EMPTY_DEFAULTS };
  if (json.defaults !== undefined && !isRecord(json.defaults)) return { ok: false, problem: 'wrong-format' };
  for (const key of DEFAULT_KEYS) {
    const value = (json.defaults as Json | undefined)?.[key];
    if (value === undefined || value === null) continue;
    const speed = parseSpeed(value);
    if (speed === null) skipped.push({ label: `defaults.${key}`, problem: 'speed' });
    else defaults[key] = speed;
  }
  return { ok: true, preview: { format: 'upspeed', rules: [...rules.values()], defaults, skipped } };
}

/**
 * Older data, both YouTube only:
 *  - userscript storage: { "globalSpeed": 1.5, "channelSpeeds": { "UC…": { "name", "speed" } } }
 *  - extension storage:  { "global": 1.5, "channel:/channel/UC…": 2, "channel:/@handle": 2 }
 * Rules keyed by @handle have no stable Channel ID, so they are reported instead of guessed.
 */
function parseLegacy(json: Json, now: number): ImportResult {
  const entries: { id: string; name: string; speed: unknown }[] = [];
  const skipped: ImportPreview['skipped'] = [];
  let recognised = false;

  if (isRecord(json.channelSpeeds)) {
    recognised = true;
    for (const [id, value] of Object.entries(json.channelSpeeds)) {
      if (isRecord(value)) entries.push({ id, name: cleanName(value.name), speed: value.speed });
      else skipped.push({ label: id.slice(0, 80), problem: 'shape' });
    }
  }
  for (const [key, speed] of Object.entries(json)) {
    if (!key.startsWith('channel:/')) continue;
    recognised = true;
    const path = key.slice('channel:'.length);
    const id = /^\/channel\/([^/]+)$/.exec(path)?.[1];
    if (id) entries.push({ id, name: '', speed });
    else skipped.push({ label: decodePath(path), problem: 'handle' });
  }
  const oldGlobal = json.globalSpeed ?? json.global;
  if (!recognised && typeof json.globalSpeed !== 'number') return { ok: false, problem: 'wrong-format' };

  const rules: Rule[] = [];
  for (const entry of entries) {
    const speed = parseSpeed(entry.speed);
    const name = entry.name || entry.id.slice(0, 80);
    if (!isCreatorId('youtube', entry.id)) skipped.push({ label: name, problem: 'id' });
    else if (speed === null) skipped.push({ label: name, problem: 'speed' });
    else rules.push({ platform: 'youtube', id: entry.id, name: entry.name, speed, updatedAt: now });
  }
  const global = parseSpeed(oldGlobal);
  if (global === null && oldGlobal !== undefined) skipped.push({ label: 'global', problem: 'speed' });
  // The old scripts only ran on YouTube, so their general speed becomes the YouTube default.
  return { ok: true, preview: { format: 'legacy', rules, defaults: { ...EMPTY_DEFAULTS, youtube: global }, skipped } };
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path).slice(1, 80);
  } catch {
    return path.slice(1, 80);
  }
}
