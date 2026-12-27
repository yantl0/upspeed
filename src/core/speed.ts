import type { Defaults, PlatformId } from './model';

/** Chromium refuses rates outside 0.0625–16; stay inside a slightly tidier range. */
export const MIN_SPEED = 0.1;
export const MAX_SPEED = 16;
export const SPEED_STEP = 0.05;
export const PRESETS = [1, 1.25, 1.5, 2, 3] as const;
/** The slider covers the useful range; faster speeds can still be typed or reached with the plus button. */
export const SLIDER_MIN = 0.25;
export const SLIDER_MAX = 3;

export const roundSpeed = (speed: number): number => Math.round(speed * 100) / 100;

/** Returns a storable speed, or null when the value is not a usable number. */
export function parseSpeed(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = roundSpeed(value);
  return rounded >= MIN_SPEED && rounded <= MAX_SPEED ? rounded : null;
}

/** Same, for text typed by a person. Accepts "1.5", "1.5x" and "1,5". */
export function parseSpeedText(text: string): number | null {
  const match = /^(\d+(?:[.,]\d+)?|[.,]\d+)\s*[x×]?$/i.exec(text.trim());
  return match ? parseSpeed(Number(match[1]!.replace(',', '.'))) : null;
}

export const stepSpeed = (speed: number, direction: 1 | -1): number =>
  Math.min(MAX_SPEED, Math.max(MIN_SPEED, roundSpeed(speed + direction * SPEED_STEP)));

export const sameSpeed = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;

export const formatSpeed = (speed: number): string => `${roundSpeed(speed)}x`;

/** Fixed width for places where the number changes while you look at it: 2.00x */
export const formatSpeedFixed = (speed: number): string => `${roundSpeed(speed).toFixed(2)}x`;

export type SpeedSource = 'temporary' | 'creator' | 'platform' | 'global' | 'none';

export interface ResolvedSpeed {
  /** null: leave the player alone. */
  speed: number | null;
  source: SpeedSource;
}

/** Temporary > creator rule > platform default > global default > leave alone. */
export function resolveSpeed(input: {
  temporary: number | null;
  rule: number | null;
  defaults: Defaults;
  platform: PlatformId;
}): ResolvedSpeed {
  const { temporary, rule, defaults, platform } = input;
  if (temporary !== null) return { speed: temporary, source: 'temporary' };
  if (rule !== null) return { speed: rule, source: 'creator' };
  if (defaults[platform] !== null) return { speed: defaults[platform], source: 'platform' };
  if (defaults.global !== null) return { speed: defaults.global, source: 'global' };
  return { speed: null, source: 'none' };
}
