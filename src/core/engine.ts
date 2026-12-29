import type { PageState, PlatformAdapter } from '../platforms/adapter';
import { type Creator, type PlatformId } from './model';
import { type SpeedSource, parseSpeed, resolveSpeed, sameSpeed } from './speed';
import type { Store } from './store';

/** After a video (re)loads, speed changes nobody asked for are the site resetting its player. */
const GUARD_MS = 5000;
/** A speed change this soon after using the site's speed control is the user's. */
const INTENT_MS = 1500;
/** Holding a key or the mouse this long triggers the sites' "hold to speed up". */
const HOLD_MS = 300;
const HOLD_RELEASE_MS = 800;
/** Our own writes come back as `ratechange` events within this time. */
const ECHO_MS = 1000;
/** Without a creator after this long, carry on with the defaults. */
const IDENTIFY_MS = 10_000;
/** People step through the site's speeds; save only where they stop. */
const AUTO_REMEMBER_MS = 1000;
/** Upper bound on corrections per load, so we can never end up in a tug-of-war. */
const MAX_CORRECTIONS = 8;

export type EngineStatus =
  | 'idle' // not a video page
  | 'identifying' // video found, creator not known yet
  | 'ready'
  | 'unknown'; // creator could not be identified

export interface EngineState {
  platform: PlatformId;
  status: EngineStatus;
  creator: Creator | null;
  /** What the player is doing right now. */
  rate: number | null;
  rule: number | null;
  platformDefault: number | null;
  autoRemember: boolean;
  temporary: number | null;
  source: SpeedSource;
  live: boolean;
  ad: boolean;
}

/**
 * Remembers the site's own rate for this tab across page loads. Needed because YouTube stores the
 * last speed chosen in its menu and starts the next page with it, even if that was a temporary
 * change made while a rule was active.
 */
export interface BaselineMemory {
  read(): number | null;
  write(rate: number | null): void;
}

const NO_MEMORY: BaselineMemory = { read: () => null, write: () => {} };

interface Session {
  key: string;
  startedAt: number;
  creator: Creator | null;
  live: boolean;
  switching: boolean;
  temporary: number | null;
}

/**
 * Decides which speed the current video should have and keeps the player there.
 * Knows nothing about a particular site: that is the adapter's job.
 */
export class SpeedEngine {
  #session: Session | null = null;
  /** False while on a page without a video; the session is kept in case the same video returns. */
  #active = false;
  #video: HTMLVideoElement | null = null;
  #ad = false;
  #lastStatus: EngineStatus = 'idle';

  /** The site's own rate from before we first changed it, or null while we have not. */
  #baseline: number | null;
  #lastWrite = { rate: 0, at: -Infinity };
  #guardUntil = 0;
  #corrections = 0;

  #lastIntent = -Infinity;
  #holdSince: number | null = null;
  #holdEndedAt = -Infinity;
  /** An adjustment waiting to be saved. It keeps its own creator, so moving on cannot redirect it. */
  #pendingRemember: { creator: Creator; rate: number; at: number } | null = null;

  #listeners = new Set<() => void>();
  #published = '';

  constructor(
    private readonly adapter: PlatformAdapter,
    private readonly store: Store,
    private readonly now: () => number = Date.now,
    private readonly memory: BaselineMemory = NO_MEMORY,
  ) {
    this.#baseline = memory.read();
    store.subscribe(() => {
      this.#apply();
      this.#publish();
    });
  }

  // ---------- State for the UI ----------

  get state(): EngineState {
    const session = this.#active ? this.#session : null;
    const target = this.#target();
    return {
      platform: this.adapter.platform,
      status: this.#status(),
      creator: session?.creator ?? null,
      rate: session && this.#video ? this.#video.playbackRate : null,
      rule: this.#rule(),
      platformDefault: this.store.data.defaults[this.adapter.platform],
      autoRemember: this.store.data.settings.autoRemember,
      temporary: session?.temporary ?? null,
      source: target.source,
      live: session?.live ?? false,
      ad: this.#ad,
    };
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #publish(): void {
    const next = JSON.stringify(this.state);
    if (next === this.#published) return;
    this.#published = next;
    for (const listener of this.#listeners) listener();
  }

  #status(): EngineStatus {
    const session = this.#session;
    if (!this.#active || !session) return 'idle';
    if (session.creator) return 'ready';
    return !session.switching && this.now() - session.startedAt >= IDENTIFY_MS ? 'unknown' : 'identifying';
  }

  #rule(): number | null {
    const creator = this.#active ? this.#session?.creator : null;
    return creator ? this.store.getRule(creator)?.speed ?? null : null;
  }

  #target(ignoreTemporary = false): { speed: number | null; source: SpeedSource } {
    const session = this.#session;
    const none = { speed: null, source: 'none' as const };
    if (!this.#active || !session || session.live) return none;
    const temporary = ignoreTemporary ? null : session.temporary;
    // Until the creator is known, a default could be wrong and the video could be live: only
    // something the user chose for this very video may apply.
    if (this.#status() === 'identifying') {
      return temporary === null ? none : { speed: temporary, source: 'temporary' };
    }
    return resolveSpeed({
      temporary, rule: this.#rule(), defaults: this.store.data.defaults, platform: this.adapter.platform,
    });
  }

  // ---------- Following the page ----------

  /** Call often: on a timer, on navigation events and on media events. */
  tick(): void {
    this.#sync();
    // Outside the guard window a different rate is a deliberate change, handled by onRateChange.
    if (this.now() < this.#guardUntil) {
      // A timer can fire between the user's change and its event; that change must survive too.
      if (this.#video && this.#isUserInput()) this.#handleRateChange(this.#video);
      this.#apply();
    }
    this.#autoRemember();
    this.#publish();
  }

  /** Brings our picture of the page up to date. Only a change of video touches the player here. */
  #sync(): void {
    // The player first: a new speed must not reach the video that was playing before.
    const video = this.adapter.getVideo();
    if (video !== this.#video) {
      if (this.adapter.feed) this.#release();
      this.#video = video;
      this.#lastIntent = -Infinity; // it was meant for the other player
      this.#openGuard();
    }
    const page = this.adapter.readPage();
    this.#active = page.videoKey !== null;
    if (page.videoKey !== null) this.#follow(page, page.videoKey);

    const ad = this.adapter.isAd();
    if (ad !== this.#ad) {
      this.#ad = ad;
      this.#lastIntent = -Infinity; // the site sets its own speed around ads
      this.#openGuard();
    }
    if (this.#session && video?.duration === Infinity) this.#session.live = true;

    const status = this.#status();
    if (status !== this.#lastStatus) {
      this.#lastStatus = status;
      this.#openGuard();
    }
  }

  #follow(page: PageState, key: string): void {
    const previous = this.#session;
    const lostCreator = !!previous?.creator && page.switching && !this.adapter.isAd();
    if (!previous || previous.key !== key || lostCreator) {
      this.#session = {
        key, startedAt: this.now(), creator: page.creator, live: page.live,
        switching: page.switching, temporary: null,
      };
      this.#lastIntent = -Infinity;
      this.#openGuard();
      this.#apply();
    } else {
      if (previous.switching && !page.switching) previous.startedAt = this.now();
      previous.switching = page.switching;
      if (page.creator) {
        previous.creator = page.creator;
        previous.live = page.live;
      }
    }
    if (page.creator) this.#refreshName(page.creator);
  }

  /** Rules are keyed by ID, so a rename only means the stored label is out of date. */
  #refreshName(creator: Creator): void {
    const rule = this.store.getRule(creator);
    const { name, handle = rule?.handle } = creator;
    if (rule && name && (rule.name !== name || rule.handle !== handle)) {
      void this.store.putRule({ ...rule, name, ...(handle && { handle }) });
    }
  }

  #openGuard(): void {
    this.#guardUntil = this.now() + GUARD_MS;
    this.#corrections = 0;
  }

  // ---------- Controlling the player ----------

  #apply(): void {
    const video = this.#video ?? this.adapter.getVideo();
    if (!video || !this.#active || this.#ad || this.adapter.isAd()) return;
    const { speed } = this.#target();
    if (speed !== null) {
      if (sameSpeed(video.playbackRate, speed)) return;
      if (this.#isHolding()) return; // the site will restore the speed on release
      if (this.#baseline === null) {
        this.#baseline = video.playbackRate;
        this.memory.write(this.#baseline);
      }
      this.#write(video, speed);
    } else if (this.#baseline !== null) {
      // Some sites carry the current rate over to the next video. If that rate came from us,
      // it belongs to the previous creator and has to go.
      const baseline = this.#baseline;
      this.#baseline = null;
      if (!sameSpeed(video.playbackRate, baseline)) this.#write(video, baseline);
    }
  }

  /** In a feed the previous video stays on the page and may come back: hand it over as we found it. */
  #release(): void {
    const baseline = this.#baseline;
    if (!this.#video || baseline === null) return;
    this.#baseline = null;
    this.memory.write(null);
    if (!sameSpeed(this.#video.playbackRate, baseline)) this.#write(this.#video, baseline);
    this.#lastWrite.at = -Infinity; // says nothing about the next video
  }

  #write(video: HTMLVideoElement, rate: number): void {
    this.#lastWrite = { rate, at: this.now() };
    this.adapter.setRate(video, rate);
  }

  // ---------- Events ----------

  /** Media (re)loaded: a new video, another part, another quality, or the end of an ad. */
  onMediaLoad(video: EventTarget | null, emptied = false): void {
    if (video !== this.adapter.getVideo()) return;
    // The browser resets the rate now; an earlier click must not make that look deliberate.
    if (emptied) this.#lastIntent = -Infinity;
    this.#openGuard();
    this.tick();
  }

  onInput(event: Event): void {
    if (this.adapter.isSpeedInput(event)) this.#lastIntent = this.now();
  }

  onHoldStart(event: Event): void {
    if (this.#holdSince !== null || this.adapter.isSpeedInput(event) || !this.adapter.isHoldInput(event)) return;
    this.#holdSince = this.now();
    this.#lastIntent = -Infinity; // what follows is the hold, not the speed control used before it
  }

  onHoldEnd(): void {
    if (this.#isHolding()) this.#holdEndedAt = this.now();
    this.#holdSince = null;
  }

  #isHolding(): boolean {
    return this.#holdSince !== null && this.now() - this.#holdSince >= HOLD_MS;
  }

  onRateChange(target: EventTarget | null): void {
    const video = this.adapter.getVideo();
    if (!video || target !== video) return;
    // Not tick(): that could undo the user's change before we have looked at it.
    this.#sync();
    this.#handleRateChange(video);
    this.#publish();
  }

  #handleRateChange(video: HTMLVideoElement): void {
    const session = this.#session;
    if (!this.#active || !session || this.#ad || session.live) return;
    const withControl = this.now() - this.#lastIntent < INTENT_MS;
    const byUser = this.#isUserInput();
    // readyState 0: the browser resets the rate while loading. onMediaLoad deals with it.
    if (!byUser && video.readyState === 0) return;

    const rate = video.playbackRate;
    const { speed } = this.#target();
    if (speed !== null && sameSpeed(rate, speed)) return;
    const now = this.now();
    if (sameSpeed(rate, this.#lastWrite.rate) && now - this.#lastWrite.at < ECHO_MS) return;

    if (!byUser && now < this.#guardUntil) {
      if (speed !== null && this.#corrections++ < MAX_CORRECTIONS) this.#apply();
      return;
    }
    const chosen = parseSpeed(rate);
    this.#setTemporary(chosen);
    this.#lastWrite.at = -Infinity;
    // Anything else (holding, scripts, the site itself) may change the speed but is never saved.
    if (withControl && chosen !== null) {
      this.#lastIntent = -Infinity; // one input explains one change
      this.#scheduleRemember(chosen);
    }
    // We are not involved here, so from now on this is the site's own rate.
    if (this.#baseline === null) this.memory.write(null);
  }

  #isUserInput(): boolean {
    const now = this.now();
    return now - this.#lastIntent < INTENT_MS || this.#isHolding() || now - this.#holdEndedAt < HOLD_RELEASE_MS;
  }

  #setTemporary(rate: number | null): void {
    const session = this.#session;
    if (!session) return;
    const underlying = this.#target(true).speed;
    // Going back to the speed that would apply anyway ends the temporary change.
    session.temporary = rate !== null && underlying !== null && sameSpeed(rate, underlying) ? null : rate;
  }

  #scheduleRemember(rate: number): void {
    const creator = this.#session?.creator;
    // Not identified yet: the change stays with this video. Guessing later could hit the wrong creator.
    this.#pendingRemember = creator && this.store.data.settings.autoRemember
      ? { creator, rate, at: this.now() } : null;
  }

  #autoRemember(): void {
    if (this.#pendingRemember && this.now() - this.#pendingRemember.at >= AUTO_REMEMBER_MS) this.flush();
  }

  /** Saves a waiting adjustment now, e.g. because the page is about to close. */
  flush(): void {
    const pending = this.#pendingRemember;
    this.#pendingRemember = null;
    if (pending && this.store.data.settings.autoRemember) void this.#save(pending.creator, pending.rate);
  }

  async #save(creator: Creator, rate: number): Promise<void> {
    await this.store.saveRule(creator, rate);
    const session = this.#session;
    if (session?.creator?.id === creator.id && session.temporary !== null && sameSpeed(session.temporary, rate)) {
      session.temporary = null;
    }
    this.#apply();
    this.#publish();
  }

  // ---------- Commands from the UI ----------

  /** The session if the user may change its speed right now. */
  #adjustable(): Session | null {
    this.#sync();
    return this.#active && this.#session && !this.#session.live && !this.#ad ? this.#session : null;
  }

  /**
   * `done` is false while a slider is still being dragged: the speed follows, nothing is saved.
   * `creatorId` is the creator the user was looking at; if the page moved on, nothing is saved either.
   */
  async setSpeed(rate: number, done: boolean, creatorId: string | null): Promise<void> {
    const speed = parseSpeed(rate);
    const session = this.#adjustable();
    if (speed === null || !session) return;
    this.#setTemporary(speed);
    this.#pendingRemember = null;
    this.#apply();
    this.#publish();
    if (done && session.creator && session.creator.id === creatorId && this.store.data.settings.autoRemember) await this.#save(session.creator, speed);
  }

  /** `creatorId` is the creator the user was looking at; if the page moved on, nothing is saved. */
  async setAutoRemember(on: boolean, creatorId: string | null): Promise<void> {
    const creator = this.#adjustable()?.creator;
    const rate = parseSpeed(this.#video?.playbackRate);
    this.#pendingRemember = null;
    await this.store.setSettings({ autoRemember: on });
    if (on && creator && creator.id === creatorId && rate !== null && !this.#isHolding()) await this.#save(creator, rate);
  }

  /** Makes the current speed the default for this platform. Creator rules are left alone. */
  async setPlatformDefault(): Promise<void> {
    const session = this.#adjustable();
    const rate = parseSpeed(this.#video?.playbackRate);
    if (!session || rate === null) return;
    await this.store.setDefaults({ ...this.store.data.defaults, [this.adapter.platform]: rate });
    const underlying = this.#target(true).speed;
    if (session.temporary !== null && underlying !== null && sameSpeed(session.temporary, underlying)) session.temporary = null;
    this.#publish();
  }

  async forget(creatorId: string): Promise<void> {
    const session = this.#session;
    if (!this.#active || !session?.creator || session.creator.id !== creatorId) return;
    session.temporary = null;
    this.#pendingRemember = null;
    await this.store.removeRule(session.creator);
  }
}
