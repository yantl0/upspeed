import { describe, expect, it } from 'vitest';
import { EMPTY_DEFAULTS } from '../src/core/model';
import { parseSpeed, parseSpeedText, resolveSpeed, stepSpeed } from '../src/core/speed';

const defaults = { ...EMPTY_DEFAULTS, global: 1.1, youtube: 1.2 };

describe('speed precedence', () => {
  it('goes temporary > creator > platform > global > leave alone', () => {
    const base = { defaults, platform: 'youtube' as const };
    expect(resolveSpeed({ ...base, temporary: 2, rule: 1.5 })).toEqual({ speed: 2, source: 'temporary' });
    expect(resolveSpeed({ ...base, temporary: null, rule: 1.5 })).toEqual({ speed: 1.5, source: 'creator' });
    expect(resolveSpeed({ ...base, temporary: null, rule: null })).toEqual({ speed: 1.2, source: 'platform' });
    expect(resolveSpeed({ ...base, platform: 'bilibili', temporary: null, rule: null })).toEqual({ speed: 1.1, source: 'global' });
    expect(resolveSpeed({
      platform: 'youtube', temporary: null, rule: null, defaults: { ...EMPTY_DEFAULTS, bilibili: 3 },
    })).toEqual({ speed: null, source: 'none' });
  });
});

describe('speed values', () => {
  it('accepts only usable numbers', () => {
    expect(parseSpeed(1.2345)).toBe(1.23);
    for (const bad of [0, -1, 0.05, 16.1, NaN, Infinity, '1.5', null, undefined]) expect(parseSpeed(bad)).toBeNull();
  });
  it('reads what people type', () => {
    expect(['1.5', ' 1,5 ', '2x', '2×', '.5'].map(parseSpeedText)).toEqual([1.5, 1.5, 2, 2, 0.5]);
    for (const bad of ['', 'fast', '1.5.2', '-1', '1e1', '99']) expect(parseSpeedText(bad)).toBeNull();
  });
  it('steps without floating point dust and stays in range', () => {
    expect(stepSpeed(1.1, 1)).toBe(1.15);
    expect(stepSpeed(0.1, -1)).toBe(0.1);
    expect(stepSpeed(16, 1)).toBe(16);
  });
});
