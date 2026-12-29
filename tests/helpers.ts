import { type BaselineMemory, SpeedEngine } from '../src/core/engine';
import { type Creator, type Defaults, EMPTY_DEFAULTS } from '../src/core/model';
import { type KeyValueBackend, Store } from '../src/core/store';
import type { PageState, PlatformAdapter } from '../src/platforms/adapter';

export function memoryBackend(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(structuredClone(initial)));
  const listeners: (() => void)[] = [];
  const backend: KeyValueBackend = {
    getAll: async () => structuredClone(Object.fromEntries(data)),
    set: async (entries) => { for (const [k, v] of Object.entries(entries)) data.set(k, structuredClone(v)); },
    remove: async (keys) => { for (const key of keys) data.delete(key); },
    onChange: (listener) => { listeners.push(listener); },
  };
  return { backend, data, notify: () => listeners.forEach((listener) => listener()) };
}

export const ALICE: Creator = { platform: 'youtube', id: `UC${'a'.repeat(22)}`, name: 'Alice' };
export const BOB: Creator = { platform: 'youtube', id: `UC${'b'.repeat(22)}`, name: 'Bob' };

/** A player that behaves like the real sites: the rate survives navigation, and changes raise events. */
export async function setup(options: { rules?: [Creator, number][]; defaults?: Partial<Defaults>; autoRemember?: boolean | 'default'; feed?: boolean; memory?: BaselineMemory; startRate?: number } = {}) {
  let time = 1_000_000;
  const now = () => time;
  const store = new Store(memoryBackend().backend, now);
  await store.init();
  for (const [creator, speed] of options.rules ?? []) await store.saveRule(creator, speed);
  await store.setDefaults({ ...EMPTY_DEFAULTS, ...options.defaults });
  // Off unless a test is about saving; 'default' is what a new installation does.
  if (options.autoRemember !== 'default') await store.setSettings({ autoRemember: options.autoRemember ?? false });

  const video = { playbackRate: options.startRate ?? 1, readyState: 4, duration: 600 };
  let element = video as unknown as HTMLVideoElement;
  const page: PageState = { videoKey: null, creator: null, switching: false, live: false };
  const env = { ad: false, writes: [] as number[] };
  const adapter: PlatformAdapter = {
    platform: 'youtube',
    feed: options.feed ?? false,
    readPage: () => ({ ...page }),
    getVideo: () => element,
    isAd: () => env.ad,
    setRate: (target, rate) => { env.writes.push(rate); target.playbackRate = rate; },
    isSpeedInput: (event) => event.type === 'speed-menu',
    isHoldInput: (event) => event.type === 'hold',
    getControlBar: () => null,
    getControlHeight: () => null,
    getPlayer: () => null,
  };
  const engine = new SpeedEngine(adapter, store, now, options.memory);

  return {
    engine, store, video, page, env,
    wait(ms: number) {
      for (let passed = 0; passed < ms; passed += 500) { time += Math.min(500, ms - passed); engine.tick(); }
    },
    /** The address changes; the player and its data still belong to the old video. */
    navigate(videoKey: string | null) {
      Object.assign(page, { videoKey, creator: null, switching: true, live: false });
      engine.tick();
    },
    identify(creator: Creator, live = false) {
      Object.assign(page, { creator, switching: false, live });
      engine.tick();
    },
    open(videoKey: string, creator: Creator, live = false) {
      this.navigate(videoKey);
      this.identify(creator, live);
    },
    /** The rate changes without us, e.g. by the site's own code. */
    siteSets(rate: number) {
      element.playbackRate = rate;
      engine.onRateChange(element);
    },
    /** Uses our panel, which shows the current creator. */
    pick(rate: number, done = true) { return engine.setSpeed(rate, done, engine.state.creator?.id ?? null); },
    userSets(rate: number) {
      engine.onInput(new Event('speed-menu'));
      this.siteSets(rate);
    },
    /** The site switches to another <video>, as feeds do. Returns the old one. */
    replaceVideo() {
      const old = element;
      element = { playbackRate: 1, readyState: 4, duration: 600 } as unknown as HTMLVideoElement;
      this.video = element as unknown as typeof video;
      return old;
    },
    reload() { engine.onMediaLoad(element); },
    /** The browser starts loading other media: the rate falls back to 1. */
    empty() {
      engine.onMediaLoad(element, true);
      this.video.readyState = 0;
      this.siteSets(1);
    },
    /** Lets pending storage writes finish. */
    settle: () => new Promise((resolve) => setTimeout(resolve)),
  };
}
