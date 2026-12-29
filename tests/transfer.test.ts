import { describe, expect, it } from 'vitest';
import { EMPTY_DEFAULTS, creatorUrl } from '../src/core/model';
import { Store } from '../src/core/store';
import { exportJson, parseImport } from '../src/core/transfer';
import { ALICE, BOB, memoryBackend } from './helpers';

const rule = (patch: object = {}) => ({ ...ALICE, speed: 1.5, updatedAt: 1, ...patch });
const file = (patch: object = {}) => JSON.stringify({ format: 'upspeed', version: 1, rules: [rule()], ...patch });
const preview = (text: string) => {
  const result = parseImport(text, 1000);
  if (!result.ok) throw new Error(result.problem);
  return result.preview;
};
async function storeWith(...rules: [typeof ALICE, number][]) {
  const store = new Store(memoryBackend().backend, () => 5);
  await store.init();
  for (const [creator, speed] of rules) await store.saveRule(creator, speed);
  return store;
}

describe('export and import', () => {
  it('round-trips', async () => {
    const store = await storeWith([ALICE, 1.5], [{ platform: 'bilibili', id: '123', name: '某某' }, 2],
      [{ platform: 'tiktok', id: '7126105719997088769', name: 'タマ' }, 1.25], [{ platform: 'acfun', id: '13930978', name: '橘猫子' }, 1.5],
      [{ platform: 'twitch', id: '1152740752', name: 'Rainey', handle: 'raineyspring' }, 3]);
    await store.setDefaults({ ...EMPTY_DEFAULTS, global: 1.25, bilibili: 1.75, twitch: 1.5 });
    const result = preview(exportJson(store.data));
    expect(result.skipped).toEqual([]);
    expect(result.defaults).toEqual(store.data.defaults);
    expect(new Map(result.rules.map((r) => [`${r.platform}:${r.id}`, r]))).toEqual(store.data.rules);
  });

  it('rejects files that are not ours', () => {
    const problem = (text: string) => { const r = parseImport(text); return r.ok ? null : r.problem; };
    expect(problem('nope')).toBe('not-json');
    for (const text of ['null', '[]', '{}', '"x"', '{"global":1.5}', file({ version: 0 }), file({ version: '1' }), file({ rules: {} }), file({ defaults: [] })]) {
      expect(problem(text), text).toBe('wrong-format');
    }
    expect(problem(file({ version: 2 }))).toBe('newer-version');
    expect(problem(' '.repeat(5 * 1024 * 1024 + 1))).toBe('too-large');
  });

  it('skips and reports invalid entries', () => {
    const result = preview(file({
      rules: [
        rule(), null, rule({ platform: 'vimeo' }), rule({ platform: '__proto__' }), rule({ id: 'UCshort' }),
        rule({ platform: 'bilibili', id: 123 }), rule({ speed: '1.5' }), rule({ speed: 99 }),
      ],
      defaults: { global: 'fast', youtube: 2 },
    }));
    expect(result.rules).toHaveLength(1);
    expect(result.skipped.map((entry) => entry.problem)).toEqual(['shape', 'platform', 'platform', 'id', 'id', 'speed', 'speed', 'speed']);
    expect(result.defaults).toEqual({ ...EMPTY_DEFAULTS, youtube: 2 });
  });

  it('merges: the file wins per creator, the rest stays', async () => {
    const store = await storeWith([ALICE, 3], [BOB, 2]);
    await store.setDefaults({ ...EMPTY_DEFAULTS, global: 1.1, youtube: 1.2, tiktok: 1.3 });
    const { rules, defaults } = preview(file({ defaults: { youtube: 1.75 } }));
    await store.importRules(rules, defaults, 'merge');
    expect(store.getRule(ALICE)?.speed).toBe(1.5);
    expect(store.getRule(BOB)?.speed).toBe(2);
    expect(store.data.defaults).toEqual({ ...EMPTY_DEFAULTS, global: 1.1, youtube: 1.75, tiktok: 1.3 });
  });

  it('replaces everything', async () => {
    const store = await storeWith([ALICE, 3], [BOB, 2]);
    await store.setDefaults({ ...EMPTY_DEFAULTS, global: 1.1 });
    const { rules, defaults } = preview(file());
    await store.importRules(rules, defaults, 'replace');
    expect([...store.data.rules.values()].map((r) => [r.id, r.speed])).toEqual([[ALICE.id, 1.5]]);
    expect(store.data.defaults.global).toBeNull();
  });
});

describe('data from version 0.1', () => {
  it('imports its files unchanged and leaves the new platforms alone', async () => {
    const old = JSON.stringify({
      format: 'upspeed', version: 1, exportedAt: '2026-12-01T00:00:00.000Z',
      defaults: { global: 1.25, youtube: null, bilibili: 1.5 },
      rules: [rule(), { platform: 'bilibili', id: '486906719', name: '索尼音乐中国', speed: 2, updatedAt: 1 }],
    });
    const { rules, defaults, skipped } = preview(old);
    expect(skipped).toEqual([]);
    const store = await storeWith();
    await store.setDefaults({ ...EMPTY_DEFAULTS, tiktok: 1.75 });
    await store.importRules(rules, defaults, 'merge');
    expect(store.data.rules.size).toBe(2);
    expect(store.data.defaults).toEqual({ ...EMPTY_DEFAULTS, global: 1.25, bilibili: 1.5, tiktok: 1.75 });
  });

  it('reads its storage', async () => {
    const { backend } = memoryBackend({
      [`upspeed:rule:youtube:${ALICE.id}`]: rule(), 'upspeed:defaults': { global: null, youtube: 1.5, bilibili: 2 },
      'upspeed:settings': { autoRemember: true, showInPage: false, language: 'en' },
    });
    const store = new Store(backend);
    await store.init();
    expect(store.getRule(ALICE)?.speed).toBe(1.5);
    expect(store.data.defaults).toEqual({ ...EMPTY_DEFAULTS, youtube: 1.5, bilibili: 2 });
    expect(store.data.settings).toEqual({ autoRemember: true, showInPage: false, language: 'en' });
  });
});

describe('addresses of creators', () => {
  it('leads to the creator on every platform, and drops handles that could lead elsewhere', () => {
    expect(creatorUrl({ platform: 'tiktok', id: '7' })).toBe('https://www.tiktok.com/share/user/7');
    expect(creatorUrl({ platform: 'acfun', id: '7' })).toBe('https://www.acfun.cn/u/7');
    expect(creatorUrl({ platform: 'twitch', id: '7', handle: 'abc' })).toBe('https://www.twitch.tv/abc');
    expect(creatorUrl({ platform: 'twitch', id: '7' })).toBeNull();
    const twitch = (handle: unknown) => preview(file({ rules: [rule({ platform: 'twitch', id: '7', handle })] })).rules[0]?.handle;
    expect(twitch('Abc')).toBe('abc');
    for (const bad of ['../x', 'a/b', '', 5, 'x'.repeat(40)]) expect(twitch(bad)).toBeUndefined();
    expect(preview(file({ rules: [rule({ handle: 'abc' })] })).rules[0]).not.toHaveProperty('handle');
  });
});

describe('older script data', () => {
  it('reads the userscript format', () => {
    const result = preview(JSON.stringify({ globalSpeed: 1.5, channelSpeeds: { [ALICE.id]: { name: 'Alice', speed: 2 }, bad: { name: 'X', speed: 2 } } }));
    expect(result.format).toBe('legacy');
    expect(result.rules).toEqual([{ ...ALICE, speed: 2, updatedAt: 1000 }]);
    expect(result.defaults).toEqual({ ...EMPTY_DEFAULTS, youtube: 1.5 });
    expect(result.skipped).toEqual([{ label: 'X', problem: 'id' }]);
  });

  it('reads the extension format and reports handles it cannot map', () => {
    const result = preview(JSON.stringify({ global: 1.75, [`channel:/channel/${BOB.id}`]: 2, 'channel:/@some%20one': 1.5 }));
    expect(result.rules).toMatchObject([{ id: BOB.id, speed: 2 }]);
    expect(result.defaults.youtube).toBe(1.75);
    expect(result.skipped).toEqual([{ label: '@some one', problem: 'handle' }]);
  });
});

describe('store', () => {
  it('ignores damaged storage and unrelated keys', async () => {
    const { backend } = memoryBackend({
      other: 1, 'upspeed:rule:youtube:x': { platform: 'youtube' }, 'upspeed:defaults': { global: 'x' }, 'upspeed:settings': 7,
    });
    const store = new Store(backend);
    await store.init();
    expect(store.data.rules.size).toBe(0);
    expect(store.data.defaults.global).toBeNull();
    expect(store.data.settings).toEqual({ autoRemember: true, showInPage: true, language: 'auto' });
  });

  it('auto-save: on unless stored otherwise; other preferences do not decide it', async () => {
    const auto = async (settings?: object) => {
      const { backend, data } = memoryBackend(settings ? { 'upspeed:settings': settings } : {});
      const store = new Store(backend);
      await store.init();
      return { store, data, on: store.data.settings.autoRemember };
    };
    // Nothing stored: never changed any preference in 0.1
    const untouched = await auto();
    expect(untouched.on).toBe(true);
    // 0.1 stored all preferences together, so this may be a choice and is respected
    expect((await auto({ autoRemember: false, showInPage: true, language: 'zh' })).on).toBe(false);
    expect((await auto({ autoRemember: true, showInPage: true, language: 'auto' })).on).toBe(true);
    // From now on only what was chosen is written
    await untouched.store.setSettings({ language: 'zh' });
    expect(untouched.data.get('upspeed:settings')).toEqual({ language: 'zh' });
    await untouched.store.setSettings({ autoRemember: false });
    await untouched.store.setSettings({ showInPage: false });
    expect(untouched.data.get('upspeed:settings')).toEqual({ language: 'zh', autoRemember: false, showInPage: false });
    expect(untouched.store.data.settings.autoRemember).toBe(false);
  });

  it('keeps rules saved by two tabs at the same time', async () => {
    const { backend } = memoryBackend();
    const [one, two] = [new Store(backend), new Store(backend)];
    await Promise.all([one.init(), two.init()]);
    await Promise.all([one.saveRule(ALICE, 2), two.saveRule(BOB, 3)]);
    await one.reload();
    expect(one.data.rules.size).toBe(2);
  });
});
