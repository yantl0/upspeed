// ==UserScript==
// @name         UpSpeed – playback speed per creator
// @name:zh-CN   博主倍速 UpSpeed
// @namespace    upspeed
// @version      0.2.0
// @description  Adds a speed button to the players of YouTube, Bilibili, TikTok, AcFun and Twitch (recordings) and remembers a playback speed for each creator. Your rules stay in your browser.
// @description:zh-CN  在 YouTube、哔哩哔哩（B 站）、TikTok、AcFun（A 站）和 Twitch 录像的播放器里加一个倍速按钮，为每位博主分别记住播放倍速。数据只保存在本地。
// @author       yantl0
// @license      MIT
// @icon         data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMjggMTI4Ij4KICA8cmVjdCB3aWR0aD0iMTI4IiBoZWlnaHQ9IjEyOCIgcng9IjMwIiBmaWxsPSIjMGI2YjYzIi8+CiAgPGcgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utd2lkdGg9IjEzIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPgogICAgPHBhdGggZD0iTTM0IDY2IDY0IDM2bDMwIDMwIi8+CiAgICA8cGF0aCBkPSJNMzQgOTQgNjQgNjRsMzAgMzAiIHN0cm9rZS1vcGFjaXR5PSIuNTUiLz4KICA8L2c+Cjwvc3ZnPgo=
// @match        https://www.youtube.com/*
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @match        https://www.tiktok.com/*
// @match        https://www.acfun.cn/v/ac*
// @match        https://www.twitch.tv/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      www.youtube.com
// @connect      www.bilibili.com
// @connect      www.tiktok.com
// @connect      www.acfun.cn
// @connect      gql.twitch.tv
// @run-at       document-end
// @noframes
// ==/UserScript==

// Bundled from TypeScript with esbuild, not minified. Contains no third-party libraries.

"use strict";
(() => {
  // src/core/model.ts
  var PLATFORMS = ["youtube", "bilibili", "tiktok", "acfun", "twitch"];
  var DEFAULT_KEYS = ["global", ...PLATFORMS];
  var mapDefaults = (value) => Object.fromEntries(DEFAULT_KEYS.map((key) => [key, value(key)]));
  var EMPTY_DEFAULTS = mapDefaults(() => null);
  var DEFAULT_SETTINGS = { autoRemember: true, showInPage: true, language: "auto" };
  var MAX_NAME_LENGTH = 200;
  var isPlatform = (value) => PLATFORMS.includes(value);
  var ID_PATTERN = {
    youtube: /^UC[\w-]{22}$/,
    bilibili: /^[1-9]\d{0,19}$/,
    tiktok: /^[1-9]\d{0,24}$/,
    acfun: /^[1-9]\d{0,19}$/,
    twitch: /^[1-9]\d{0,19}$/
  };
  var isCreatorId = (platform, id) => typeof id === "string" && ID_PATTERN[platform].test(id);
  var creatorKey = (creator) => `${creator.platform}:${creator.id}`;
  var cleanName = (name) => typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH) : "";
  var handleOf = (platform, handle) => platform === "twitch" && typeof handle === "string" && /^[a-z\d]\w{0,24}$/i.test(handle) ? { handle: handle.toLowerCase() } : {};
  var CREATOR_URL = {
    youtube: ({ id }) => `https://www.youtube.com/channel/${id}`,
    bilibili: ({ id }) => `https://space.bilibili.com/${id}`,
    tiktok: ({ id }) => `https://www.tiktok.com/share/user/${id}`,
    // redirects to the current @name
    acfun: ({ id }) => `https://www.acfun.cn/u/${id}`,
    twitch: ({ handle }) => handle ? `https://www.twitch.tv/${handle}` : null
  };
  var creatorUrl = (creator) => CREATOR_URL[creator.platform](creator);

  // src/core/speed.ts
  var MIN_SPEED = 0.1;
  var MAX_SPEED = 16;
  var SPEED_STEP = 0.05;
  var PRESETS = [1, 1.25, 1.5, 2, 3];
  var SLIDER_MIN = 0.25;
  var SLIDER_MAX = 3;
  var roundSpeed = (speed) => Math.round(speed * 100) / 100;
  function parseSpeed(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    const rounded = roundSpeed(value);
    return rounded >= MIN_SPEED && rounded <= MAX_SPEED ? rounded : null;
  }
  function parseSpeedText(text2) {
    const match = /^(\d+(?:[.,]\d+)?|[.,]\d+)\s*[x×]?$/i.exec(text2.trim());
    return match ? parseSpeed(Number(match[1].replace(",", "."))) : null;
  }
  var stepSpeed = (speed, direction) => Math.min(MAX_SPEED, Math.max(MIN_SPEED, roundSpeed(speed + direction * SPEED_STEP)));
  var sameSpeed = (a, b) => Math.abs(a - b) < 5e-3;
  var formatSpeed = (speed) => `${roundSpeed(speed)}x`;
  var formatSpeedFixed = (speed) => `${roundSpeed(speed).toFixed(2)}x`;
  function resolveSpeed(input) {
    const { temporary, rule, defaults, platform } = input;
    if (temporary !== null) return { speed: temporary, source: "temporary" };
    if (rule !== null) return { speed: rule, source: "creator" };
    if (defaults[platform] !== null) return { speed: defaults[platform], source: "platform" };
    if (defaults.global !== null) return { speed: defaults.global, source: "global" };
    return { speed: null, source: "none" };
  }

  // src/core/engine.ts
  var GUARD_MS = 5e3;
  var INTENT_MS = 1500;
  var HOLD_MS = 300;
  var HOLD_RELEASE_MS = 800;
  var ECHO_MS = 1e3;
  var IDENTIFY_MS = 1e4;
  var AUTO_REMEMBER_MS = 1e3;
  var MAX_CORRECTIONS = 8;
  var NO_MEMORY = { read: () => null, write: () => {
  } };
  var SpeedEngine = class {
    constructor(adapter, store, now = Date.now, memory = NO_MEMORY) {
      this.adapter = adapter;
      this.store = store;
      this.now = now;
      this.memory = memory;
      this.#baseline = memory.read();
      store.subscribe(() => {
        this.#apply();
        this.#publish();
      });
    }
    adapter;
    store;
    now;
    memory;
    #session = null;
    /** False while on a page without a video; the session is kept in case the same video returns. */
    #active = false;
    #video = null;
    #ad = false;
    #lastStatus = "idle";
    /** The site's own rate from before we first changed it, or null while we have not. */
    #baseline;
    #lastWrite = { rate: 0, at: -Infinity };
    #guardUntil = 0;
    #corrections = 0;
    #lastIntent = -Infinity;
    #holdSince = null;
    #holdEndedAt = -Infinity;
    /** An adjustment waiting to be saved. It keeps its own creator, so moving on cannot redirect it. */
    #pendingRemember = null;
    #listeners = /* @__PURE__ */ new Set();
    #published = "";
    // ---------- State for the UI ----------
    get state() {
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
        ad: this.#ad
      };
    }
    subscribe(listener) {
      this.#listeners.add(listener);
      return () => this.#listeners.delete(listener);
    }
    #publish() {
      const next = JSON.stringify(this.state);
      if (next === this.#published) return;
      this.#published = next;
      for (const listener of this.#listeners) listener();
    }
    #status() {
      const session = this.#session;
      if (!this.#active || !session) return "idle";
      if (session.creator) return "ready";
      return !session.switching && this.now() - session.startedAt >= IDENTIFY_MS ? "unknown" : "identifying";
    }
    #rule() {
      const creator = this.#active ? this.#session?.creator : null;
      return creator ? this.store.getRule(creator)?.speed ?? null : null;
    }
    #target(ignoreTemporary = false) {
      const session = this.#session;
      const none = { speed: null, source: "none" };
      if (!this.#active || !session || session.live) return none;
      const temporary = ignoreTemporary ? null : session.temporary;
      if (this.#status() === "identifying") {
        return temporary === null ? none : { speed: temporary, source: "temporary" };
      }
      return resolveSpeed({
        temporary,
        rule: this.#rule(),
        defaults: this.store.data.defaults,
        platform: this.adapter.platform
      });
    }
    // ---------- Following the page ----------
    /** Call often: on a timer, on navigation events and on media events. */
    tick() {
      this.#sync();
      if (this.now() < this.#guardUntil) {
        if (this.#video && this.#isUserInput()) this.#handleRateChange(this.#video);
        this.#apply();
      }
      this.#autoRemember();
      this.#publish();
    }
    /** Brings our picture of the page up to date. Only a change of video touches the player here. */
    #sync() {
      const video = this.adapter.getVideo();
      if (video !== this.#video) {
        if (this.adapter.feed) this.#release();
        this.#video = video;
        this.#lastIntent = -Infinity;
        this.#openGuard();
      }
      const page = this.adapter.readPage();
      this.#active = page.videoKey !== null;
      if (page.videoKey !== null) this.#follow(page, page.videoKey);
      const ad = this.adapter.isAd();
      if (ad !== this.#ad) {
        this.#ad = ad;
        this.#lastIntent = -Infinity;
        this.#openGuard();
      }
      if (this.#session && video?.duration === Infinity) this.#session.live = true;
      const status = this.#status();
      if (status !== this.#lastStatus) {
        this.#lastStatus = status;
        this.#openGuard();
      }
    }
    #follow(page, key) {
      const previous = this.#session;
      const lostCreator = !!previous?.creator && page.switching && !this.adapter.isAd();
      if (!previous || previous.key !== key || lostCreator) {
        this.#session = {
          key,
          startedAt: this.now(),
          creator: page.creator,
          live: page.live,
          switching: page.switching,
          temporary: null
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
    #refreshName(creator) {
      const rule = this.store.getRule(creator);
      const { name, handle = rule?.handle } = creator;
      if (rule && name && (rule.name !== name || rule.handle !== handle)) {
        void this.store.putRule({ ...rule, name, ...handle && { handle } });
      }
    }
    #openGuard() {
      this.#guardUntil = this.now() + GUARD_MS;
      this.#corrections = 0;
    }
    // ---------- Controlling the player ----------
    #apply() {
      const video = this.#video ?? this.adapter.getVideo();
      if (!video || !this.#active || this.#ad || this.adapter.isAd()) return;
      const { speed } = this.#target();
      if (speed !== null) {
        if (sameSpeed(video.playbackRate, speed)) return;
        if (this.#isHolding()) return;
        if (this.#baseline === null) {
          this.#baseline = video.playbackRate;
          this.memory.write(this.#baseline);
        }
        this.#write(video, speed);
      } else if (this.#baseline !== null) {
        const baseline = this.#baseline;
        this.#baseline = null;
        if (!sameSpeed(video.playbackRate, baseline)) this.#write(video, baseline);
      }
    }
    /** In a feed the previous video stays on the page and may come back: hand it over as we found it. */
    #release() {
      const baseline = this.#baseline;
      if (!this.#video || baseline === null) return;
      this.#baseline = null;
      this.memory.write(null);
      if (!sameSpeed(this.#video.playbackRate, baseline)) this.#write(this.#video, baseline);
      this.#lastWrite.at = -Infinity;
    }
    #write(video, rate) {
      this.#lastWrite = { rate, at: this.now() };
      this.adapter.setRate(video, rate);
    }
    // ---------- Events ----------
    /** Media (re)loaded: a new video, another part, another quality, or the end of an ad. */
    onMediaLoad(video, emptied = false) {
      if (video !== this.adapter.getVideo()) return;
      if (emptied) this.#lastIntent = -Infinity;
      this.#openGuard();
      this.tick();
    }
    onInput(event) {
      if (this.adapter.isSpeedInput(event)) this.#lastIntent = this.now();
    }
    onHoldStart(event) {
      if (this.#holdSince !== null || this.adapter.isSpeedInput(event) || !this.adapter.isHoldInput(event)) return;
      this.#holdSince = this.now();
      this.#lastIntent = -Infinity;
    }
    onHoldEnd() {
      if (this.#isHolding()) this.#holdEndedAt = this.now();
      this.#holdSince = null;
    }
    #isHolding() {
      return this.#holdSince !== null && this.now() - this.#holdSince >= HOLD_MS;
    }
    onRateChange(target) {
      const video = this.adapter.getVideo();
      if (!video || target !== video) return;
      this.#sync();
      this.#handleRateChange(video);
      this.#publish();
    }
    #handleRateChange(video) {
      const session = this.#session;
      if (!this.#active || !session || this.#ad || session.live) return;
      const withControl = this.now() - this.#lastIntent < INTENT_MS;
      const byUser = this.#isUserInput();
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
      if (withControl && chosen !== null) {
        this.#lastIntent = -Infinity;
        this.#scheduleRemember(chosen);
      }
      if (this.#baseline === null) this.memory.write(null);
    }
    #isUserInput() {
      const now = this.now();
      return now - this.#lastIntent < INTENT_MS || this.#isHolding() || now - this.#holdEndedAt < HOLD_RELEASE_MS;
    }
    #setTemporary(rate) {
      const session = this.#session;
      if (!session) return;
      const underlying = this.#target(true).speed;
      session.temporary = rate !== null && underlying !== null && sameSpeed(rate, underlying) ? null : rate;
    }
    #scheduleRemember(rate) {
      const creator = this.#session?.creator;
      this.#pendingRemember = creator && this.store.data.settings.autoRemember ? { creator, rate, at: this.now() } : null;
    }
    #autoRemember() {
      if (this.#pendingRemember && this.now() - this.#pendingRemember.at >= AUTO_REMEMBER_MS) this.flush();
    }
    /** Saves a waiting adjustment now, e.g. because the page is about to close. */
    flush() {
      const pending = this.#pendingRemember;
      this.#pendingRemember = null;
      if (pending && this.store.data.settings.autoRemember) void this.#save(pending.creator, pending.rate);
    }
    async #save(creator, rate) {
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
    #adjustable() {
      this.#sync();
      return this.#active && this.#session && !this.#session.live && !this.#ad ? this.#session : null;
    }
    /**
     * `done` is false while a slider is still being dragged: the speed follows, nothing is saved.
     * `creatorId` is the creator the user was looking at; if the page moved on, nothing is saved either.
     */
    async setSpeed(rate, done, creatorId) {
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
    async setAutoRemember(on, creatorId) {
      const creator = this.#adjustable()?.creator;
      const rate = parseSpeed(this.#video?.playbackRate);
      this.#pendingRemember = null;
      await this.store.setSettings({ autoRemember: on });
      if (on && creator && creator.id === creatorId && rate !== null && !this.#isHolding()) await this.#save(creator, rate);
    }
    /** Makes the current speed the default for this platform. Creator rules are left alone. */
    async setPlatformDefault() {
      const session = this.#adjustable();
      const rate = parseSpeed(this.#video?.playbackRate);
      if (!session || rate === null) return;
      await this.store.setDefaults({ ...this.store.data.defaults, [this.adapter.platform]: rate });
      const underlying = this.#target(true).speed;
      if (session.temporary !== null && underlying !== null && sameSpeed(session.temporary, underlying)) session.temporary = null;
      this.#publish();
    }
    async forget(creatorId) {
      const session = this.#session;
      if (!this.#active || !session?.creator || session.creator.id !== creatorId) return;
      session.temporary = null;
      this.#pendingRemember = null;
      await this.store.removeRule(session.creator);
    }
  };

  // src/core/i18n.ts
  var en = {
    appName: "UpSpeed",
    youtube: "YouTube",
    bilibili: "Bilibili",
    tiktok: "TikTok",
    acfun: "AcFun",
    twitch: "Twitch",
    // Panel (popup and in-page)
    slower: "Slower",
    faster: "Faster",
    customSpeed: "Current speed",
    slider: "Speed slider",
    presets: "Speed presets",
    normal: "Normal",
    source_temporary: "This video only",
    source_creator: "Creator speed",
    source_platform: "Platform default",
    source_global: "Global default",
    source_none: "Player's own speed",
    identifying: "Identifying creator…",
    creatorUnknown: "Creator not identified",
    defaultSpeeds: "Default speeds",
    platformDefault: "{platform} default",
    creatorDefault: "Creator default",
    setPlatformDefault: "Set as {platform} default",
    setPlatformDefaultLabel: "Set {speed} as the {platform} default",
    isPlatformDefault: "{speed} is already the {platform} default",
    clearRule: "Clear this creator’s speed",
    manageRules: "Manage rules",
    openPanel: "UpSpeed: {speed}, {source}",
    close: "Close",
    liveNote: "Live streams always play at their normal speed.",
    adNote: "An ad is playing. Your speed returns after it.",
    waitingForVideo: "Waiting for the video…",
    // Popup empty states
    emptyTitle: "No video on this page",
    emptyBody: "Open a video on YouTube, Bilibili, TikTok, AcFun or Twitch to set its speed here.",
    reloadTitle: "Reload this page",
    reloadBody: "This tab was opened before UpSpeed was installed or updated.",
    reload: "Reload page",
    // Manager
    managerTitle: "Speed rules",
    searchPlaceholder: "Search by name or ID",
    filterLabel: "Platform",
    all: "All",
    ruleCount: "{count} rules",
    ruleCountOne: "1 rule",
    ruleCountFiltered: "{shown} of {count} rules",
    creator: "Creator",
    speed: "Speed",
    updated: "Updated",
    actions: "Actions",
    edit: "Edit",
    delete: "Delete",
    save: "Save",
    cancel: "Cancel",
    name: "Name",
    editRule: "Edit {name}",
    deleteRule: "Delete {name}",
    unnamed: "Unnamed creator",
    openCreatorPage: "Open {name}'s page",
    noRulesTitle: "No rules yet",
    noRulesBody: "Change the speed of a video while “Auto-save for creator” is ticked, or add a creator by link above.",
    noMatches: "No rules match your search.",
    deleted: "Deleted the rule for {name}.",
    undo: "Undo",
    addTitle: "Add a creator",
    addLink: "Link to a creator or video",
    addPlaceholder: "youtube.com/@…, space.bilibili.com/…, tiktok.com/@…",
    add: "Add",
    adding: "Looking up…",
    added: "Saved {speed} for {name}.",
    addUnsupported: "This is not a link to a creator or video on a supported site.",
    addShortLink: "Open this short link in your browser first, then paste the full address.",
    addLookupFailed: "Could not read the creator from this link. Check it, or paste the creator’s page instead.",
    invalidSpeed: "Enter a speed from 0.1 to 16.",
    defaultsTitle: "Default speeds",
    defaultsHelp: "Used for creators without a rule. Leave empty to keep the player’s own speed.",
    globalDefault: "All platforms",
    notSet: "Not set",
    preferencesTitle: "Preferences",
    autoRemember: "Auto-save for creator",
    autoRememberHelp: "On by default. Every speed you choose is saved for the current creator. Same setting as the checkbox in the speed panel.",
    showInPage: "Show button in the player",
    language: "Language",
    languageAuto: "Browser language",
    dataTitle: "Import and export",
    dataHelp: "Everything is stored only in this browser. Use a file to back it up or to move between the extension and the userscript.",
    exportButton: "Export",
    importButton: "Import",
    importTitle: "Import rules",
    importFound: "Valid rules in {file}: {count}",
    importOverlap: "Creators that already have a rule here: {count}",
    importDefaults: "Default speeds in the file: {defaults}",
    importLegacy: "This is data from the older YouTube speed script. Its general speed becomes the YouTube default.",
    importSkipped: "Invalid entries, which will be skipped: {count}",
    importMore: "and {count} more",
    importChoose: "How should they be imported?",
    importMerge: "Merge",
    importMergeHelp: "Keep existing rules. Where both have a rule, the file wins.",
    importReplace: "Replace everything",
    importReplaceHelp: "Delete all existing rules ({count}) and defaults first.",
    importDone: "Rules imported: {count}.",
    importNothing: "The file contains nothing that can be imported.",
    "import_not-json": "This file is not valid JSON.",
    "import_wrong-format": "This file is not an UpSpeed export.",
    "import_newer-version": "This file was made by a newer version of UpSpeed. Update first.",
    "import_too-large": "This file is too large.",
    problem_platform: "unknown platform",
    problem_id: "invalid creator ID",
    problem_speed: "invalid speed",
    problem_shape: "not a rule",
    problem_handle: "no Channel ID; add it by link instead",
    storageError: "Could not save. Please try again."
  };
  var zh = {
    appName: "博主倍速",
    youtube: "YouTube",
    bilibili: "哔哩哔哩",
    tiktok: "TikTok",
    acfun: "AcFun",
    twitch: "Twitch",
    slower: "减速",
    faster: "加速",
    customSpeed: "当前倍速",
    slider: "倍速滑块",
    presets: "常用倍速",
    normal: "正常",
    source_temporary: "仅本视频",
    source_creator: "博主倍速",
    source_platform: "平台默认",
    source_global: "全局默认",
    source_none: "播放器原速",
    identifying: "正在识别博主…",
    creatorUnknown: "未能识别博主",
    defaultSpeeds: "默认倍速",
    platformDefault: "{platform} 默认",
    creatorDefault: "博主默认",
    setPlatformDefault: "设为 {platform} 默认",
    setPlatformDefaultLabel: "将 {speed} 设为 {platform} 默认倍速",
    isPlatformDefault: "{speed} 已是 {platform} 默认倍速",
    clearRule: "清除该博主的倍速",
    manageRules: "管理规则",
    openPanel: "博主倍速：{speed}，{source}",
    close: "关闭",
    liveNote: "直播始终以正常速度播放。",
    adNote: "正在播放广告，结束后恢复你的倍速。",
    waitingForVideo: "正在等待视频…",
    emptyTitle: "当前页面没有视频",
    emptyBody: "打开 YouTube、哔哩哔哩、TikTok、AcFun 或 Twitch 的视频，就可以在这里调整倍速。",
    reloadTitle: "请刷新页面",
    reloadBody: "这个标签页是在安装或更新博主倍速之前打开的。",
    reload: "刷新页面",
    managerTitle: "倍速规则",
    searchPlaceholder: "搜索名称或 ID",
    filterLabel: "平台",
    all: "全部",
    ruleCount: "{count} 条规则",
    ruleCountOne: "1 条规则",
    ruleCountFiltered: "{shown} / {count} 条规则",
    creator: "博主",
    speed: "倍速",
    updated: "更新时间",
    actions: "操作",
    edit: "编辑",
    delete: "删除",
    save: "保存",
    cancel: "取消",
    name: "名称",
    editRule: "编辑 {name}",
    deleteRule: "删除 {name}",
    unnamed: "未命名博主",
    openCreatorPage: "打开 {name} 的主页",
    noRulesTitle: "还没有规则",
    noRulesBody: "勾选“自动保存博主倍速”时，看视频时调一次倍速就会出现在这里；也可以在上方粘贴链接添加博主。",
    noMatches: "没有匹配的规则。",
    deleted: "已删除 {name} 的规则。",
    undo: "撤销",
    addTitle: "添加博主",
    addLink: "博主主页或视频链接",
    addPlaceholder: "youtube.com/@…、space.bilibili.com/…、tiktok.com/@…",
    add: "添加",
    adding: "正在查找…",
    added: "已为 {name} 保存 {speed}。",
    addUnsupported: "这不是受支持网站的博主主页或视频链接。",
    addShortLink: "请先在浏览器中打开这个短链接，再粘贴完整网址。",
    addLookupFailed: "无法从这个链接读取博主。请检查链接，或改用博主主页的链接。",
    invalidSpeed: "请输入 0.1 到 16 之间的倍速。",
    defaultsTitle: "默认倍速",
    defaultsHelp: "用于没有规则的博主。留空则保持播放器自己的速度。",
    globalDefault: "所有平台",
    notSet: "未设置",
    preferencesTitle: "偏好设置",
    autoRemember: "自动保存博主倍速",
    autoRememberHelp: "默认开启。你每次调整倍速都会保存给当前博主，与倍速面板里的勾选框是同一个设置。",
    showInPage: "在播放器中显示按钮",
    language: "语言",
    languageAuto: "跟随浏览器",
    dataTitle: "导入与导出",
    dataHelp: "所有数据只保存在这个浏览器里。可用文件备份，或在扩展与油猴脚本之间迁移。",
    exportButton: "导出",
    importButton: "导入",
    importTitle: "导入规则",
    importFound: "{file} 中有 {count} 条有效规则",
    importOverlap: "其中 {count} 条在这里已有规则",
    importDefaults: "文件中的默认倍速：{defaults}",
    importLegacy: "这是旧版 YouTube 倍速脚本的数据，其中的通用速度会成为 YouTube 的默认倍速。",
    importSkipped: "{count} 条无效，将被跳过：",
    importMore: "另有 {count} 条",
    importChoose: "选择导入方式",
    importMerge: "合并",
    importMergeHelp: "保留现有规则；同一博主以文件为准。",
    importReplace: "全部替换",
    importReplaceHelp: "先删除现有的 {count} 条规则和默认倍速。",
    importDone: "已导入 {count} 条规则。",
    importNothing: "文件中没有可以导入的内容。",
    "import_not-json": "这个文件不是有效的 JSON。",
    "import_wrong-format": "这个文件不是博主倍速的导出文件。",
    "import_newer-version": "这个文件来自更新版本的博主倍速，请先更新。",
    "import_too-large": "文件过大。",
    problem_platform: "未知平台",
    problem_id: "博主 ID 无效",
    problem_speed: "倍速无效",
    problem_shape: "不是规则",
    problem_handle: "缺少频道 ID，请改用链接添加",
    storageError: "保存失败，请重试。"
  };
  var MESSAGES = { en, zh };
  function pickLanguage(setting, browserLanguage) {
    if (setting !== "auto") return setting;
    return browserLanguage.toLowerCase().startsWith("zh") ? "zh" : "en";
  }
  var createTranslate = (language) => (key, values = {}) => MESSAGES[language][key].replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole));

  // src/core/store.ts
  var PREFIX = "upspeed:";
  var RULE_PREFIX = `${PREFIX}rule:`;
  var DEFAULTS_KEY = `${PREFIX}defaults`;
  var SETTINGS_KEY = `${PREFIX}settings`;
  var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
  function readRule(value) {
    if (!isRecord(value) || !isPlatform(value.platform) || !isCreatorId(value.platform, value.id)) return null;
    const speed = parseSpeed(value.speed);
    if (speed === null) return null;
    const updatedAt = typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt) && value.updatedAt >= 0 ? Math.min(value.updatedAt, 864e13) : 0;
    return {
      platform: value.platform,
      id: value.id,
      name: cleanName(value.name),
      ...handleOf(value.platform, value.handle),
      speed,
      updatedAt
    };
  }
  function readDefaults(value) {
    if (!isRecord(value)) return { ...EMPTY_DEFAULTS };
    return mapDefaults((key) => parseSpeed(value[key]));
  }
  function readSettings(value) {
    const source = isRecord(value) ? value : {};
    return {
      // Version 0.1 wrote `false` here together with any other preference, so a stored `false` may or may
      // not have been a choice. It stays off either way: wrongly saving speeds is worse than not saving them.
      autoRemember: typeof source.autoRemember === "boolean" ? source.autoRemember : DEFAULT_SETTINGS.autoRemember,
      showInPage: source.showInPage !== false,
      language: source.language === "zh" || source.language === "en" ? source.language : DEFAULT_SETTINGS.language
    };
  }
  function readAll(raw) {
    const rules = /* @__PURE__ */ new Map();
    for (const [key, value] of Object.entries(raw)) {
      if (!key.startsWith(RULE_PREFIX)) continue;
      const rule = readRule(value);
      if (rule) rules.set(creatorKey(rule), rule);
    }
    return { rules, defaults: readDefaults(raw[DEFAULTS_KEY]), settings: readSettings(raw[SETTINGS_KEY]) };
  }
  var Store = class {
    constructor(backend, now = Date.now) {
      this.backend = backend;
      this.now = now;
    }
    backend;
    now;
    #data = { rules: /* @__PURE__ */ new Map(), defaults: { ...EMPTY_DEFAULTS }, settings: { ...DEFAULT_SETTINGS } };
    /** Only what the user has chosen, so that a default can still change for everyone else. */
    #chosenSettings = {};
    #listeners = /* @__PURE__ */ new Set();
    #loadId = 0;
    get data() {
      return this.#data;
    }
    async init() {
      this.backend.onChange(() => void this.reload());
      await this.reload();
    }
    async reload() {
      const id = ++this.#loadId;
      const raw = await this.backend.getAll();
      if (id !== this.#loadId) return;
      this.#data = readAll(raw);
      const settings = raw[SETTINGS_KEY];
      this.#chosenSettings = isRecord(settings) ? settings : {};
      for (const listener of this.#listeners) listener();
    }
    subscribe(listener) {
      this.#listeners.add(listener);
      return () => this.#listeners.delete(listener);
    }
    getRule(creator) {
      return this.#data.rules.get(creatorKey(creator)) ?? null;
    }
    async saveRule(creator, speed) {
      const rule = readRule({ ...creator, speed, updatedAt: this.now() });
      if (!rule) throw new Error("Invalid rule");
      await this.#write({ [RULE_PREFIX + creatorKey(rule)]: rule });
    }
    /** Writes a rule back exactly as it was (undo) or refreshes its display name. */
    async putRule(rule) {
      await this.#write({ [RULE_PREFIX + creatorKey(rule)]: rule });
    }
    async removeRule(creator) {
      await this.backend.remove([RULE_PREFIX + creatorKey(creator)]);
      await this.reload();
    }
    async setDefaults(defaults) {
      await this.#write({ [DEFAULTS_KEY]: readDefaults(defaults) });
    }
    async setSettings(patch) {
      await this.#write({ [SETTINGS_KEY]: { ...this.#chosenSettings, ...patch } });
    }
    /**
     * merge: imported rules win over existing ones with the same creator, others stay;
     * only defaults that are set in the file are taken over.
     * replace: rules and defaults become exactly what the file contains.
     */
    async importRules(rules, defaults, mode) {
      await this.reload();
      const entries = {};
      for (const rule of rules) entries[RULE_PREFIX + creatorKey(rule)] = rule;
      const current = this.#data.defaults;
      entries[DEFAULTS_KEY] = mode === "replace" ? defaults : mapDefaults((key) => defaults[key] ?? current[key]);
      const stale = mode === "replace" ? [...this.#data.rules.keys()].map((key) => RULE_PREFIX + key).filter((key) => !(key in entries)) : [];
      await this.backend.set(entries);
      if (stale.length) await this.backend.remove(stale);
      await this.reload();
    }
    async #write(entries) {
      await this.backend.set(entries);
      await this.reload();
    }
  };

  // src/core/watch.ts
  var POLL_MS = 500;
  var BASELINE_KEY = "upspeed:baseline";
  var tabMemory = {
    read() {
      try {
        const text2 = sessionStorage.getItem(BASELINE_KEY);
        return text2 === null ? null : parseSpeed(Number(text2));
      } catch {
        return null;
      }
    },
    write(rate) {
      try {
        if (rate === null) sessionStorage.removeItem(BASELINE_KEY);
        else sessionStorage.setItem(BASELINE_KEY, String(rate));
      } catch {
      }
    }
  };
  var isOurs = (event) => event.target instanceof Element && event.target.hasAttribute("data-upspeed");
  var isTyping = (event) => {
    if (!(event instanceof KeyboardEvent)) return false;
    const target = event.composedPath()[0];
    return target instanceof HTMLElement && (target.isContentEditable || target.matches("input:not([type=range]), textarea, select"));
  };
  function watchPage(engine) {
    const on = (type, handler, target = document) => target.addEventListener(type, handler, { capture: true, passive: true });
    for (const type of ["emptied", "loadedmetadata", "playing"]) {
      on(type, (event) => type === "playing" ? engine.tick() : engine.onMediaLoad(event.target, type === "emptied"));
    }
    on("ratechange", (event) => engine.onRateChange(event.target));
    const onWindow = (types, handler) => {
      for (const type of types) on(type, (event) => {
        if (event.isTrusted) handler(event);
      }, window);
    };
    onWindow(["pointerdown", "click", "input", "change", "keydown"], (event) => {
      if (!isOurs(event) && !isTyping(event)) engine.onInput(event);
    });
    onWindow(["pointerdown", "keydown"], (event) => {
      if (!isOurs(event) && !isTyping(event)) engine.onHoldStart(event);
    });
    onWindow(["pointerup", "pointercancel", "keyup"], () => engine.onHoldEnd());
    on("blur", (event) => {
      if (event.target === window) engine.onHoldEnd();
    }, window);
    for (const type of ["yt-navigate-start", "yt-navigate-finish", "yt-page-data-updated"]) on(type, () => engine.tick());
    on("pagehide", () => engine.flush(), window);
    on("popstate", () => engine.tick(), window);
    setInterval(() => engine.tick(), POLL_MS);
    engine.tick();
  }

  // src/platforms/adapter.ts
  var creatorFrom = (platform, facts) => isCreatorId(platform, facts.creatorId) ? { platform, id: facts.creatorId, name: cleanName(facts.creatorName), ...handleOf(platform, facts.creatorHandle) } : null;
  function pageFrom(platform, videoKey, facts) {
    if (!facts?.videoId) return { ...NO_PAGE, videoKey };
    if (facts.videoId !== videoKey) return { ...NO_PAGE, videoKey, switching: true };
    return { videoKey, creator: creatorFrom(platform, facts), switching: false, live: facts.live };
  }
  var NO_PAGE = { videoKey: null, creator: null, switching: false, live: false };

  // src/platforms/acfun.ts
  var PLAYER = "#ACPlayer .container-player";
  function createAcFunAdapter(bridge) {
    const getPlayer = () => document.querySelector(PLAYER);
    return {
      platform: "acfun",
      readPage() {
        const videoKey = /^\/v\/ac(\d+)/.exec(location.pathname)?.[1];
        return videoKey ? pageFrom("acfun", videoKey, bridge.read()) : NO_PAGE;
      },
      getVideo: () => getPlayer()?.querySelector("video") ?? null,
      isAd: () => false,
      // The player's own menu follows the video element.
      setRate(video, rate) {
        video.playbackRate = rate;
      },
      isSpeedInput: (event) => !(event instanceof KeyboardEvent) && event.target instanceof Element && !!event.target.closest(".control-btn.speed"),
      isHoldInput(event) {
        if (event instanceof KeyboardEvent) return event.key === "ArrowRight";
        return event.target instanceof Element && !!event.target.closest(PLAYER) && !event.target.closest(".container-controls");
      },
      getControlBar: () => getPlayer()?.querySelector(".control-bar-top .box-right") ?? null,
      getControlHeight: () => null,
      getPlayer
    };
  }

  // src/platforms/bilibili.ts
  var PLAYER2 = ".bpx-player-container";
  function readAddress() {
    const [section, id] = location.pathname.split("/").filter(Boolean);
    if (section === "video" && id) return { bvid: /^BV\w{10}$/.test(id) ? id : null };
    if (section === "list") return { bvid: new URLSearchParams(location.search).get("bvid") };
    return null;
  }
  function createBilibiliAdapter(bridge) {
    const getPlayer = () => document.querySelector(PLAYER2);
    return {
      platform: "bilibili",
      readPage() {
        const address = readAddress();
        if (!address) return NO_PAGE;
        const facts = bridge.read();
        const videoKey = address.bvid ?? facts?.videoId;
        if (!videoKey) return NO_PAGE;
        return pageFrom("bilibili", videoKey, facts);
      },
      getVideo: () => getPlayer()?.querySelector("video") ?? null,
      isAd: () => false,
      setRate(video, rate) {
        bridge.setRate(rate);
        if (!sameSpeed(video.playbackRate, rate)) video.playbackRate = rate;
      },
      isSpeedInput(event) {
        if (event instanceof KeyboardEvent) return event.shiftKey && (event.code === "Digit1" || event.code === "Digit2");
        return event.target instanceof Element && !!event.target.closest(".bpx-player-ctrl-playbackrate");
      },
      isHoldInput(event) {
        if (event instanceof KeyboardEvent) return event.key === "ArrowRight";
        return event.target instanceof Element && !!event.target.closest(".bpx-player-video-area");
      },
      getControlBar: () => getPlayer()?.querySelector(".bpx-player-control-bottom-right") ?? null,
      getControlHeight: () => getPlayer()?.querySelector(".bpx-player-ctrl-setting")?.offsetHeight || null,
      getPlayer
    };
  }

  // src/platforms/tiktok-feed.ts
  var VIDEOS = 'article[data-e2e="recommend-list-item-container"] video';
  function visibleHeight(element) {
    const box = element.getBoundingClientRect();
    const height = element.ownerDocument.defaultView?.innerHeight ?? 0;
    return box.width > 0 ? Math.min(box.bottom, height) - Math.max(box.top, 0) : 0;
  }
  function currentVideo(doc) {
    if (doc.querySelector('[data-browser-mode-open="true"]')) return null;
    const shown = [...doc.querySelectorAll(VIDEOS)].map((video) => ({ video, height: visibleHeight(video) })).filter(({ height }) => height > 0);
    const playing = shown.filter(({ video }) => !video.paused);
    const candidates = playing.length ? playing : shown;
    return candidates.reduce((best, next) => !best || next.height > best.height ? next : best, null)?.video ?? null;
  }
  var videoIdOf = (video) => /^xgwrapper-\d+-(\d+)$/.exec(video.closest(".xgplayer-container")?.id ?? "")?.[1] ?? "";

  // src/platforms/tiktok.ts
  function createTikTokAdapter(bridge) {
    const getVideo = () => currentVideo(document);
    const getSection = () => getVideo()?.closest('[data-e2e="feed-video"]') ?? null;
    const getFeedColumn = () => getVideo()?.closest('[data-e2e="anchoring-player-column"]') ?? null;
    const getSpeedButton = () => getFeedColumn()?.querySelector('[data-e2e="cinema-playback-control-speed"]') ?? null;
    return {
      platform: "tiktok",
      feed: true,
      readPage() {
        const video = getVideo();
        const videoKey = video && videoIdOf(video);
        return videoKey ? pageFrom("tiktok", videoKey, bridge.read()) : NO_PAGE;
      },
      getVideo,
      isAd: () => bridge.read()?.ad === true,
      setRate(video, rate) {
        video.playbackRate = rate;
      },
      isSpeedInput: (event) => !(event instanceof KeyboardEvent && !["Enter", " "].includes(event.key)) && event.target instanceof Element && !!event.target.closest('[data-e2e="cinema-playback-control-speed"], [data-e2e^="more-menu-popover_speed"]'),
      isHoldInput: (event) => !(event instanceof KeyboardEvent) && event.target instanceof Element && !!event.target.closest('[data-e2e="feed-video"]'),
      // On the page of a single video there is only a "more" button at the top.
      getControlBar: () => (getSpeedButton() ?? getSection()?.querySelector('[data-e2e="more-menu-icon"]'))?.parentElement ?? null,
      getControlHeight: () => null,
      getPlayer: () => getFeedColumn() ?? getSection()
    };
  }

  // src/platforms/twitch.ts
  var PLAYER3 = '[data-a-target="video-player"]';
  function createTwitchAdapter(bridge) {
    const getPlayer = () => document.querySelector(PLAYER3);
    return {
      platform: "twitch",
      readPage() {
        const videoKey = /^\/(?:videos|\w+\/v(?:ideo)?)\/(\d+)/.exec(location.pathname)?.[1];
        return videoKey ? pageFrom("twitch", videoKey, bridge.read()) : NO_PAGE;
      },
      getVideo: () => getPlayer()?.querySelector("video") ?? null,
      isAd: () => !!getPlayer()?.querySelector('[data-a-target^="video-ad"]'),
      setRate(video, rate) {
        video.playbackRate = rate;
      },
      isSpeedInput(event) {
        if (!(event.target instanceof Element)) return false;
        const option = '[data-a-target="player-settings-submenu-speed-option"]';
        return !!(event.target.closest(option) ?? event.target.closest('[role="menuitemradio"]')?.querySelector(option)) || event instanceof KeyboardEvent && (event.key === "<" || event.key === ">");
      },
      isHoldInput: () => false,
      getControlBar() {
        const bars = [...getPlayer()?.querySelectorAll(".player-controls__right-control-group") ?? []];
        return bars.find((bar) => bar.offsetWidth > 0) ?? bars[0] ?? null;
      },
      getControlHeight: () => null,
      getPlayer
    };
  }

  // src/platforms/youtube.ts
  var PLAYER4 = "#movie_player";
  function createYouTubeAdapter(bridge) {
    const getPlayer = () => document.querySelector(PLAYER4);
    const inMiniPlayer = () => !!document.querySelector("ytd-miniplayer[active], ytd-app[miniplayer-is-active]");
    return {
      platform: "youtube",
      readPage() {
        const onWatchPage = location.pathname === "/watch";
        const urlId = onWatchPage ? new URLSearchParams(location.search).get("v") : null;
        if (!urlId && !inMiniPlayer()) return NO_PAGE;
        const facts = bridge.read();
        const videoKey = urlId ?? facts?.videoId;
        if (!videoKey) return NO_PAGE;
        return pageFrom("youtube", videoKey, facts);
      },
      getVideo: () => getPlayer()?.querySelector("video.html5-main-video") ?? getPlayer()?.querySelector("video") ?? null,
      isAd() {
        const classes = getPlayer()?.classList;
        return !!classes && (classes.contains("ad-showing") || classes.contains("ad-interrupting"));
      },
      setRate(video, rate) {
        bridge.setRate(rate);
        if (!sameSpeed(video.playbackRate, rate)) video.playbackRate = rate;
      },
      isSpeedInput(event) {
        if (event instanceof KeyboardEvent) return event.key === "<" || event.key === ">";
        return event.target instanceof Element && !!event.target.closest(".ytp-settings-menu, .ytp-popup") && !event.target.closest(".ytp-quality-menu");
      },
      isHoldInput(event) {
        if (event instanceof KeyboardEvent) return event.key === " ";
        return event.target instanceof Element && !!event.target.closest(PLAYER4);
      },
      getControlBar: () => getPlayer()?.querySelector(".ytp-right-controls") ?? null,
      getControlHeight: () => null,
      getPlayer
    };
  }

  // src/platforms/index.ts
  var HOSTS = {
    "www.youtube.com": "youtube",
    "www.bilibili.com": "bilibili",
    "www.tiktok.com": "tiktok",
    "www.acfun.cn": "acfun",
    "www.twitch.tv": "twitch"
  };
  var platformOf = (hostname) => Object.hasOwn(HOSTS, hostname) ? HOSTS[hostname] : null;
  var ADAPTERS = {
    youtube: createYouTubeAdapter,
    bilibili: createBilibiliAdapter,
    tiktok: createTikTokAdapter,
    acfun: createAcFunAdapter,
    twitch: createTwitchAdapter
  };
  var createAdapter = (platform, bridge) => ADAPTERS[platform](bridge);

  // src/platforms/page-access.ts
  var text = (value) => typeof value === "string" || typeof value === "number" ? String(value) : "";
  function youtube(win) {
    const player = () => win.document.querySelector("#movie_player");
    return {
      read() {
        const details = player()?.getPlayerResponse?.()?.videoDetails;
        if (!details) return null;
        return {
          videoId: text(details.videoId),
          creatorId: text(details.channelId),
          creatorName: text(details.author),
          live: details.isLive === true || details.isUpcoming === true
        };
      },
      setRate(rate) {
        const api = player();
        if (!api?.setPlaybackRate || !api.getAvailablePlaybackRates?.().includes(rate)) return false;
        api.setPlaybackRate(rate);
        return true;
      }
    };
  }
  function bilibili(win) {
    const page = win;
    return {
      read() {
        const store = win.document.querySelector("#app")?.__vue__?.$store?.state?.videoData;
        const sources = [store, page.__INITIAL_STATE__?.videoData].filter((data) => !!data?.bvid);
        const playing = text(page.player?.getManifest?.()?.bvid) || text(sources[0]?.bvid);
        if (!playing) return null;
        const owner = sources.find((data) => text(data?.bvid) === playing)?.owner;
        return { videoId: playing, creatorId: text(owner?.mid), creatorName: text(owner?.name), live: false };
      },
      setRate(rate) {
        if (!page.player?.setPlaybackRate) return false;
        page.player.setPlaybackRate(rate);
        return true;
      }
    };
  }
  var reactValue = (element, prefix) => {
    const key = Object.keys(element).find((name) => name.startsWith(prefix));
    return key && element[key];
  };
  function findAround(element, limit, pick) {
    let fiber;
    for (let node = element; node && !fiber; node = node.parentElement) fiber = reactValue(node, "__reactFiber$");
    for (let i = 0; fiber && i < limit; i++, fiber = fiber.return) {
      const found = fiber.memoizedProps && pick(fiber.memoizedProps);
      if (found) return found;
    }
    return null;
  }
  function tiktok(win) {
    return {
      read() {
        const video = currentVideo(win.document);
        const videoId = video && videoIdOf(video);
        if (!videoId) return null;
        const item = findAround(video, 60, (props) => {
          const candidate = props.item;
          return typeof candidate === "object" && candidate && text(candidate.id) === videoId ? candidate : null;
        });
        const author = typeof item?.author === "object" ? item.author : null;
        return {
          videoId,
          creatorId: text(item?.authorId) || text(author?.id),
          creatorName: text(item?.nickname) || text(author?.nickname) || text(item?.author) || text(author?.uniqueId),
          live: false,
          ad: item?.isAd === true
        };
      },
      setRate: () => false
    };
  }
  function acfun(win) {
    const page = win;
    return {
      read() {
        const info = page.pageInfo;
        if (!info?.dougaId) return null;
        return { videoId: text(info.dougaId), creatorId: text(info.user?.id), creatorName: text(info.user?.name), live: false };
      },
      setRate: () => false
    };
  }
  function twitch(win) {
    let lastVideo = "";
    let known = null;
    let searches = 0;
    const MAX_SEARCHES = 40;
    function findOwner(videoId) {
      const root = win.document.querySelector("#root");
      const container = root && reactValue(root, "__reactContainer$");
      const stack = [container ? container.stateNode?.current : null];
      let nameless = null;
      for (let i = 0; stack.length && i < 5e4; i++) {
        const fiber = stack.pop();
        if (!fiber) continue;
        const video = fiber.memoizedProps?.video;
        if (video && typeof video === "object" && text(video.id) === videoId && text(video.owner?.id)) {
          const owner = { id: text(video.owner?.id), login: text(video.owner?.login), name: text(video.owner?.displayName) };
          if (owner.name && owner.login) return owner;
          if (!nameless?.login) nameless = owner;
        }
        stack.push(fiber.sibling, fiber.child);
      }
      return nameless;
    }
    return {
      read() {
        const video = win.document.querySelector('[data-a-target="video-player"] video');
        const videoId = findAround(video, 60, (props) => text(props.content?.vodID) || null);
        if (!videoId) return null;
        if (lastVideo !== videoId) {
          lastVideo = videoId;
          known = null;
          searches = 0;
        }
        if (!known?.name && searches < MAX_SEARCHES) {
          searches++;
          known = findOwner(videoId) ?? known;
        }
        return {
          videoId,
          creatorId: known?.id ?? "",
          creatorHandle: known?.login ?? "",
          live: false,
          // An empty name means "not yet": the login would replace the proper name of a saved rule.
          creatorName: known?.name || searches >= MAX_SEARCHES && known?.login || ""
        };
      },
      setRate: () => false
    };
  }
  var ACCESS = { youtube, bilibili, tiktok, acfun, twitch };
  function createPageAccess(platform, win) {
    const access = ACCESS[platform](win);
    return {
      read() {
        try {
          return access.read();
        } catch {
          return null;
        }
      },
      setRate(rate) {
        try {
          return access.setRate(rate);
        } catch {
          return false;
        }
      }
    };
  }

  // src/ui/dom.ts
  function assign(element, props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === void 0 || value === null || value === false) continue;
      if (key.startsWith("on") && typeof value === "function") {
        element.addEventListener(key.slice(2), value);
      } else if (key === "class") {
        element.setAttribute("class", String(value));
      } else if (key in element && !key.includes("-") && key !== "list" && !(element instanceof SVGElement)) {
        element[key] = value;
      } else {
        element.setAttribute(key, value === true ? "" : String(value));
      }
    }
  }
  function h(tag, props = {}, ...children) {
    const element = document.createElement(tag);
    assign(element, props);
    element.append(...children.filter((child) => !!child));
    return element;
  }
  function svg(viewBox, className, ...paths) {
    const ns = "http://www.w3.org/2000/svg";
    const root = document.createElementNS(ns, "svg");
    assign(root, { viewBox, class: className, "aria-hidden": "true", focusable: "false" });
    for (const { tag = "path", ...props } of paths) {
      const node = document.createElementNS(ns, String(tag));
      assign(node, props);
      root.append(node);
    }
    return root;
  }
  var logo = () => svg(
    "0 0 128 128",
    "us-logo",
    { tag: "rect", width: 128, height: 128, rx: 30, class: "us-logo-bg" },
    { d: "M34 66 64 36l30 30", class: "us-logo-line" },
    { d: "M34 94 64 64l30 30", class: "us-logo-line us-logo-soft" }
  );
  var ICONS = {
    search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20",
    edit: "M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4",
    trash: "M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5",
    minus: "M6 12h12",
    plus: "M6 12h12M12 6v12",
    close: "M6 6l12 12M18 6 6 18",
    list: "M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01",
    video: "M4 6h16v12H4zM10.5 9.5v5l4-2.5z",
    reload: "M19 12a7 7 0 1 1-2-4.9M19 4v4h-4"
  };
  var icon = (name) => svg("0 0 24 24", "us-icon", { d: ICONS[name] });

  // src/ui/panel.ts
  function createPanel(t, actions) {
    let state = null;
    let sliding = false;
    const shown = () => state?.creator?.id ?? null;
    let startedFor = null;
    const withSite = (...args) => t(...args).replace(new RegExp("(?<=\\p{Script=Han}) (?=\\p{Script=Han})", "gu"), "");
    const input = h("input", {
      class: "us-speed-input",
      type: "text",
      inputMode: "decimal",
      autocomplete: "off",
      "aria-label": t("customSpeed")
    });
    const caption = h("div", { class: "us-source", "aria-live": "polite" });
    const showRate = (rate = state?.rate) => {
      input.value = rate != null ? formatSpeedFixed(rate) : "–";
    };
    input.addEventListener("focus", () => {
      startedFor = shown();
      if (state?.rate != null) input.value = String(roundSpeed(state.rate));
      input.select();
    });
    input.addEventListener("change", () => {
      const speed = parseSpeedText(input.value);
      if (speed !== null) actions.setSpeed(speed, true, startedFor);
      else showRate();
    });
    input.addEventListener("blur", () => showRate());
    const stepButton = (direction) => {
      const label2 = t(direction > 0 ? "faster" : "slower");
      return h("button", {
        class: "us-btn us-round",
        type: "button",
        title: label2,
        "aria-label": label2,
        onclick: () => {
          if (state?.rate != null) actions.setSpeed(stepSpeed(state.rate, direction), true, shown());
        }
      }, icon(direction > 0 ? "plus" : "minus"));
    };
    const slower = stepButton(-1);
    const faster = stepButton(1);
    const slider = h("input", {
      class: "us-slider",
      type: "range",
      min: String(SLIDER_MIN),
      max: String(SLIDER_MAX),
      step: String(SPEED_STEP),
      "aria-label": t("slider")
    });
    const showSlider = (rate) => {
      const position = Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, rate ?? 1));
      if (!sliding) slider.value = String(position);
      slider.style.setProperty("--fill", `${(position - SLIDER_MIN) / (SLIDER_MAX - SLIDER_MIN) * 100}%`);
      slider.setAttribute("aria-valuetext", rate === null ? "–" : formatSpeed(rate));
    };
    const slide = (done) => {
      if (!sliding) startedFor = shown();
      sliding = !done;
      const rate = roundSpeed(slider.valueAsNumber);
      showSlider(rate);
      showRate(rate);
      actions.setSpeed(rate, done, startedFor);
    };
    slider.addEventListener("input", () => slide(false));
    slider.addEventListener("change", () => slide(true));
    const presets = PRESETS.map((speed) => {
      const text2 = Number.isInteger(speed) ? speed.toFixed(1) : String(speed);
      const normal = speed === 1 ? t("normal") : "";
      const button = h("button", {
        class: "us-btn",
        type: "button",
        "aria-label": normal ? `${text2} ${normal}` : text2,
        onclick: () => actions.setSpeed(speed, true, shown())
      }, text2);
      return { speed, button, item: h("div", { class: "us-preset" }, button, normal && h("span", { "aria-hidden": "true" }, normal)) };
    });
    const platformName = h("dt", { class: "us-ellipsis" });
    const platformValue = h("dd", { class: "us-num" });
    const platformRow = h("div", { class: "us-default" }, platformName, platformValue);
    const creatorName = h("b");
    const creatorLabel = h("dt", { class: "us-ellipsis" }, t("creatorDefault"), " · ", creatorName);
    const creatorText = h("span");
    const clear = h("button", {
      class: "us-btn us-plain us-clear",
      type: "button",
      title: t("clearRule"),
      "aria-label": t("clearRule"),
      onclick: () => {
        if (!state?.creator) return;
        actions.forget(state.creator.id);
        autoRemember.focus({ preventScroll: true });
      }
    }, icon("close"));
    const creatorValue = h("dd", { class: "us-num" }, creatorText, clear);
    const creatorRow = h("div", { class: "us-default" }, creatorLabel, creatorValue);
    const setDefault = h("button", {
      class: "us-btn",
      type: "button",
      // aria-disabled instead of disabled, so that using the button does not lose the keyboard focus.
      onclick: () => {
        if (setDefault.getAttribute("aria-disabled") !== "true") actions.setPlatformDefault();
      }
    });
    const autoRemember = h("input", {
      class: "us-check",
      type: "checkbox",
      onchange: () => actions.setAutoRemember(autoRemember.checked, state?.creator?.id ?? null)
    });
    const element = h(
      "div",
      { class: "us-panel" },
      h("div", { class: "us-speed" }, input, caption),
      h("div", { class: "us-slide" }, slower, slider, faster),
      h("div", { class: "us-presets", role: "group", "aria-label": t("presets") }, ...presets.map(({ item }) => item)),
      h("dl", { class: "us-defaults", "aria-label": t("defaultSpeeds") }, platformRow, creatorRow),
      h(
        "div",
        { class: "us-panel-actions" },
        setDefault,
        h("label", { class: "us-btn", title: t("autoRememberHelp") }, autoRemember, h("span", {}, t("autoRemember")))
      ),
      h(
        "div",
        { class: "us-panel-foot" },
        h("button", { class: "us-btn us-plain", type: "button", onclick: () => actions.openManager() }, icon("list"), t("manageRules"))
      )
    );
    const showDefault = (row, value, text2, speed, active) => {
      text2.textContent = speed === null ? t("notSet") : formatSpeedFixed(speed);
      value.classList.toggle("us-unset", speed === null);
      row.dataset.active = String(active);
    };
    return {
      element,
      update(next) {
        state = next;
        const { rate, creator, rule, platformDefault } = next;
        const usable = rate !== null && !next.live && !next.ad;
        const site = t(next.platform);
        if (!sliding) {
          if (input !== input.getRootNode().activeElement) showRate();
          showSlider(rate);
        }
        caption.textContent = next.live ? t("liveNote") : next.ad ? t("adNote") : rate === null ? t("waitingForVideo") : t(`source_${next.source}`);
        for (const control of [slower, faster, input, slider]) control.disabled = !usable;
        for (const { speed: speed2, button } of presets) {
          button.disabled = !usable;
          button.setAttribute("aria-pressed", String(rate !== null && sameSpeed(rate, speed2)));
        }
        platformName.textContent = withSite("platformDefault", { platform: site });
        showDefault(platformRow, platformValue, platformValue, platformDefault, next.source === "platform");
        creatorName.textContent = creator ? creator.name || creator.handle || creator.id : t(next.status === "unknown" ? "creatorUnknown" : "identifying");
        creatorLabel.title = creatorName.textContent;
        showDefault(creatorRow, creatorValue, creatorText, rule, next.source === "creator");
        clear.hidden = rule === null;
        const isDefault = rate !== null && platformDefault !== null && sameSpeed(rate, platformDefault);
        const speed = rate === null ? "" : formatSpeedFixed(rate);
        setDefault.textContent = withSite("setPlatformDefault", { platform: site });
        setDefault.title = withSite(isDefault ? "isPlatformDefault" : "setPlatformDefaultLabel", { speed, platform: site });
        setDefault.setAttribute("aria-disabled", String(!usable || isDefault));
        autoRemember.checked = next.autoRemember;
      }
    };
  }

  // src/ui/styles.ts
  var STYLES = `
.us, .us *, .us *::before, .us *::after { box-sizing: border-box; }
.us {
  color-scheme: light dark;
  --bg: light-dark(#f6f7f7, #141617);
  --surface: light-dark(#ffffff, #1d2021);
  --sunken: light-dark(#eef0f0, #282c2d);
  --hover: light-dark(#e3e7e7, #343939);
  --line: light-dark(#dde1e1, #343939);
  --field-line: light-dark(#8b9494, #6d7777);
  --text: light-dark(#1a1f1f, #eceeee);
  --muted: light-dark(#5a6464, #a3adad);
  --accent: light-dark(#0b6b63, #5fd3c4);
  --accent-hover: light-dark(#095650, #83e0d4);
  --on-accent: light-dark(#ffffff, #0c2421);
  --accent-soft: light-dark(#dff0ee, #1d3936);
  --danger: light-dark(#b3261e, #ff9d94);
  --danger-soft: light-dark(#fbe9e7, #43211e);
  --shadow: 0 8px 28px light-dark(rgb(0 0 0 / .16), rgb(0 0 0 / .5));
  color: var(--text);
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  text-align: left;
  -webkit-font-smoothing: antialiased;
}
.us.us-dark { color-scheme: dark; }
.us [hidden] { display: none !important; }
.us h1, .us h2, .us h3, .us p { margin: 0; }
.us h1 { font-size: 20px; font-weight: 650; line-height: 1.3; }
.us h2 { font-size: 15px; font-weight: 600; }
.us-muted { color: var(--muted); }
.us-small { font-size: 12.5px; }
.us-num { font-variant-numeric: tabular-nums; }
.us-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.us-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.us-icon { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.us-logo { width: 24px; height: 24px; flex: none; }
.us-logo-bg { fill: #0b6b63; }
.us-logo-line { fill: none; stroke: #fff; stroke-width: 13; stroke-linecap: round; stroke-linejoin: round; }
.us-logo-soft { stroke-opacity: .55; }

.us button, .us input, .us select { font: inherit; color: inherit; margin: 0; }
.us :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.us-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 36px; padding: 6px 14px; border: 0; border-radius: 8px;
  background: var(--sunken); font-weight: 550 !important; cursor: pointer; text-decoration: none; white-space: nowrap;
}
.us-btn:hover:not(:disabled) { background: var(--hover); }
.us-btn:disabled { opacity: .5; cursor: default; }
.us .us-primary { background: var(--accent); color: var(--on-accent); }
.us .us-primary:hover:not(:disabled) { background: var(--accent-hover); }
.us .us-danger { background: var(--danger-soft); color: var(--danger); }
.us .us-plain { background: none; }
.us .us-plain:hover:not(:disabled) { background: var(--sunken); }
.us .us-iconbtn { width: 36px; padding: 0; }
.us-field {
  min-height: 36px; padding: 6px 10px; border: 1px solid var(--field-line); border-radius: 8px;
  background: var(--surface); width: 100%; min-width: 0;
}
.us-field::placeholder { color: var(--muted); opacity: 1; }
.us-field[aria-invalid="true"] { border-color: var(--danger); }
.us-field:focus-visible { outline-offset: 0; }

/* ---------- Panel ---------- */
.us-panel { width: 320px; max-width: 100%; background: var(--surface); padding: 12px 16px 10px; display: flex; flex-direction: column; gap: 12px; }
.us-popover .us-panel { width: 100%; }
.us-speed { display: flex; flex-direction: column; align-items: center; }
.us-speed-input {
  width: 132px; border: 1px solid transparent; border-radius: 8px; background: none; text-align: center;
  font-size: 26px !important; font-weight: 650 !important; line-height: 1.25 !important; padding: 0 4px;
  font-variant-numeric: tabular-nums;
}
.us-speed-input:hover:not(:disabled) { border-color: var(--line); }
.us-speed-input:focus { border-color: var(--field-line); }
.us-source { min-height: 18px; font-size: 12.5px; color: var(--muted); text-align: center; }
.us-slide { display: grid; grid-template-columns: 36px minmax(0, 1fr) 36px; align-items: center; gap: 14px; }
.us .us-round { width: 36px; padding: 0; border-radius: 50%; }
.us-slider {
  appearance: none; width: 100%; height: 24px; padding: 0; background: none; cursor: pointer; --fill: 0%;
}
.us-slider::-webkit-slider-runnable-track {
  height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--text) var(--fill), var(--hover) var(--fill));
}
.us-slider::-webkit-slider-thumb {
  appearance: none; width: 16px; height: 16px; margin-top: -6px; border-radius: 50%; background: var(--text);
}
.us-slider:disabled { opacity: .4; cursor: default; }
.us .us-slider:focus-visible { outline-offset: 0; border-radius: 6px; }
.us-presets { display: grid; grid-template-columns: repeat(auto-fit, minmax(44px, 1fr)); gap: 4px 6px; align-items: start; }
.us-preset { display: flex; flex-direction: column; align-items: center; }
.us-preset .us-btn { width: 100%; min-height: 32px; padding: 4px 2px; border-radius: 16px; font-size: 13px; font-variant-numeric: tabular-nums; }
.us .us-preset .us-btn[aria-pressed="true"] { background: var(--text); color: var(--surface); }
.us-preset span { font-size: 11.5px; line-height: 16px; color: var(--muted); }
.us-defaults { margin: 0; border-block: 1px solid var(--line); padding: 5px 0; }
.us-default { display: flex; align-items: center; gap: 8px; min-height: 28px; font-size: 13px; }
.us-default dt { flex: 1; min-width: 0; color: var(--muted); }
.us-default dt b { color: var(--text); font-weight: 550; }
.us-default dd { margin: 0; display: flex; align-items: center; gap: 2px; font-weight: 600; }
.us-default dd.us-unset { font-weight: 400; color: var(--muted); }
.us-default[data-active="true"] dd { color: var(--accent); }
.us .us-clear { width: 24px; min-height: 24px; padding: 0; margin-right: -5px; border-radius: 6px; color: var(--muted); }
.us-clear .us-icon { width: 14px; height: 14px; }
.us-panel-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.us-panel-actions .us-btn { min-height: 40px; padding: 5px 8px; font-size: 13px; line-height: 1.25; white-space: normal; text-wrap: balance; text-align: center; }
.us-panel-actions label.us-btn { text-align: left; }
.us .us-btn[aria-disabled="true"] { opacity: .5; cursor: default; }
.us .us-btn[aria-disabled="true"]:hover { background: var(--sunken); }
.us-check { flex: none; width: 16px; height: 16px; accent-color: var(--accent); cursor: pointer; }
.us .us-panel-actions label:has(:checked) { background: var(--accent-soft); color: var(--accent); }
.us-panel-foot { display: flex; justify-content: center; margin-top: -4px; }
.us-panel-foot .us-btn { min-height: 28px; padding: 2px 10px; font-size: 12.5px; color: var(--muted); }
.us-panel-foot .us-icon { width: 15px; height: 15px; }
@media (max-width: 300px) { .us-panel-actions { grid-template-columns: 1fr; } }
.us-empty { width: 320px; background: var(--surface); padding: 28px 24px 20px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
.us-empty > .us-icon { width: 32px; height: 32px; color: var(--muted); stroke-width: 1.4; }
.us-empty .us-btn { margin-top: 6px; }
.us-empty p + .us-btn { margin-top: 12px; }

/* ---------- Manager ---------- */
.us-manager { background: var(--bg); min-height: 100%; }
.us-page { max-width: 1040px; margin: 0 auto; padding: 28px 24px 48px; }
.us-page-head { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
.us-page-head .us-logo { width: 32px; height: 32px; }
.us-page-head h1 { flex: 1; }
.us-columns { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 24px; align-items: start; }
.us-card { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; }
.us-add { padding: 16px; margin-bottom: 16px; }
.us-form { display: grid; grid-template-columns: minmax(0, 1fr) 88px auto; gap: 10px; align-items: end; }
.us-label { display: flex; flex-direction: column; gap: 5px; font-size: 13px; font-weight: 550; min-width: 0; }
.us-label .us-field { font-weight: 400; font-size: 14px; }
.us-message { margin-top: 10px !important; font-size: 13px; color: var(--muted); }
.us-message[data-kind="error"] { color: var(--danger); }
.us-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.us-search { position: relative; flex: 1 1 200px; }
.us-search .us-icon { position: absolute; left: 10px; top: 9px; color: var(--muted); pointer-events: none; }
.us-search .us-field { padding-left: 36px; }
.us-segments { display: flex; padding: 3px; border-radius: 9px; background: var(--sunken); }
.us-segments button { border: 0; border-radius: 6px; padding: 5px 11px; min-height: 30px; background: none; cursor: pointer; font-size: 13px; color: var(--muted); }
.us-segments button:hover { color: var(--text); }
.us-segments button[aria-pressed="true"] { background: var(--surface); color: var(--text); font-weight: 600; box-shadow: 0 1px 2px rgb(0 0 0 / .14); }
.us-count { padding: 10px 16px 0; font-size: 12.5px; color: var(--muted); }
.us-list { list-style: none; margin: 0; padding: 4px 0 6px; }
.us-rule { display: grid; grid-template-columns: minmax(0, 1fr) 72px 112px 76px; align-items: center; gap: 12px; padding: 9px 10px 9px 16px; }
.us-rule + .us-rule { border-top: 1px solid var(--line); }
.us-rule-name { display: block; max-width: 100%; width: fit-content; font-weight: 550; color: inherit; text-decoration: none; }
.us-rule-name:hover { text-decoration: underline; }
.us-rule-speed { font-weight: 600; font-size: 15px; text-align: right; }
.us-rule-date { text-align: right; white-space: nowrap; }
.us-rule-actions { display: flex; justify-content: flex-end; }
.us .us-rule-actions .us-btn { color: var(--muted); }
.us .us-rule-actions .us-btn:hover { color: var(--text); }
.us-rule-edit { display: grid; grid-template-columns: minmax(0, 1fr) 88px auto auto; gap: 8px; align-items: end; padding: 12px 16px; background: var(--accent-soft); }
.us-nothing { padding: 40px 24px 44px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.us-nothing p { max-width: 380px; }
.us-side { display: flex; flex-direction: column; gap: 16px; }
.us-side section { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.us-side h2 + p { margin-top: -7px; }
.us-setting { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 12px; }
.us-setting .us-field { width: 104px; }
.us-setting select.us-field { width: 168px; }
.us-setting-help { grid-column: 1 / -1; }
.us-switch { appearance: none; position: relative; width: 38px; height: 22px; border-radius: 11px; background: var(--field-line); cursor: pointer; transition: background .15s; }
.us-switch::before { content: ""; position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: light-dark(#fff, #141617); transition: transform .15s; }
.us-switch:checked { background: var(--accent); }
.us-switch:checked::before { transform: translateX(16px); }
.us-buttons { display: flex; gap: 8px; }
.us-buttons .us-btn { flex: 1; }
.us-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 32px); min-height: 48px; padding: 6px 8px 6px 18px; border-radius: 10px; background: light-dark(#202626, #eceeee); color: light-dark(#fff, #161a1a); box-shadow: var(--shadow); z-index: 2; }
.us-toast span { padding-right: 10px; }
.us .us-toast .us-btn { background: none; color: light-dark(#7fe0d3, #0b6b63); min-height: 32px; padding: 4px 10px; }

.us-dialog { border: 0; padding: 0; border-radius: 14px; background: var(--surface); color: var(--text); box-shadow: var(--shadow); width: min(460px, calc(100vw - 32px)); }
.us-dialog::backdrop { background: rgb(0 0 0 / .45); }
.us-dialog-body { padding: 22px; display: flex; flex-direction: column; gap: 12px; }
.us-skipped { margin: 0; padding: 10px 12px 10px 28px; border-radius: 8px; background: var(--sunken); font-size: 13px; overflow-wrap: anywhere; }
.us-choice { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; width: 100%; padding: 11px 14px; text-align: left; border: 1px solid var(--line); border-radius: 10px; background: none; cursor: pointer; }
.us-choice:hover { background: var(--sunken); }
.us-choice b { font-weight: 600; }
.us-choice.us-choice-danger b { color: var(--danger); }
.us-dialog-foot { display: flex; justify-content: flex-end; }

/* Manager opened inside a page by the userscript */
.us-overlay { border: 0; padding: 0; margin: auto; width: min(1080px, calc(100vw - 32px)); height: min(860px, calc(100vh - 32px)); max-width: none; max-height: none; border-radius: 14px; overflow: auto; overscroll-behavior: contain; background: var(--bg); color: var(--text); box-shadow: var(--shadow); }
.us-overlay::backdrop { background: rgb(0 0 0 / .5); }

@media (max-width: 860px) {
  .us-columns { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 560px) {
  .us-page { padding: 18px 14px 40px; }
  .us-form { grid-template-columns: minmax(0, 1fr) auto; }
  .us-form > :first-child { grid-column: 1 / -1; }
  .us-rule { grid-template-columns: minmax(0, 1fr) auto 76px; }
  .us-rule-date { display: none; }
  .us-rule-edit { grid-template-columns: 1fr 1fr; }
}
@media (prefers-reduced-motion: reduce) { .us * { transition: none !important; } }

/* ---------- In-page control ---------- */
.us-chip {
  display: inline-flex; align-items: center; justify-content: center; height: 28px; min-width: 46px; padding: 0 8px;
  border: 0; border-radius: 14px; background: none; color: #fff !important; cursor: pointer;
  font: 600 13px/1 system-ui, -apple-system, sans-serif !important; font-variant-numeric: tabular-nums; opacity: .92;
}
.us-chip:hover, .us-chip[aria-expanded="true"] { background: rgb(255 255 255 / .16); opacity: 1; }
.us .us-chip[data-own="true"] { color: #6fe0d1 !important; }
.us-popover { border-radius: 14px; overflow: auto; overscroll-behavior: contain; box-shadow: 0 8px 28px rgb(0 0 0 / .5); max-height: inherit; }
`;

  // src/ui/in-page.ts
  function createShadowHost(css) {
    const host = h("div", { "data-upspeed": "" });
    host.style.cssText = css;
    const root = host.attachShadow({ mode: "open" });
    root.append(h("style", {}, STYLES));
    return { host, root };
  }
  function shieldInput(owns, onEscape) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      window.addEventListener(type, (event) => {
        if (!owns(event)) return;
        if (type === "keydown" && event.key === "Escape" && onEscape()) event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
    }
  }
  var POINTER_EVENTS = ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend", "wheel", "contextmenu"];
  function mountInPageControl(options) {
    const { adapter, engine, store } = options;
    const chipHost = createShadowHost("all:initial;display:inline-flex;align-items:center;height:100%;vertical-align:top;flex:none");
    const panelHost = createShadowHost("all:initial;position:absolute;right:12px;width:min(320px, calc(100% - 24px));z-index:2147483000;display:none");
    const chip = h("button", { class: "us-chip", type: "button", "aria-expanded": "false", onclick: (event) => {
      openedByKeyboard = event.detail === 0;
      toggle();
    } });
    chipHost.root.append(h("div", { class: "us us-dark" }, chip));
    const popover = h("div", { class: "us us-dark us-popover", role: "dialog" });
    panelHost.root.append(popover);
    let open = false;
    let openedByKeyboard = false;
    let language = null;
    let t = createTranslate("en");
    let panel = null;
    const owns = (event) => {
      const path = event.composedPath();
      return path.includes(chipHost.host) || path.includes(panelHost.host);
    };
    for (const { host } of [chipHost, panelHost]) {
      for (const type of POINTER_EVENTS) host.addEventListener(type, (event) => event.stopPropagation());
    }
    const closeOnEscape = () => {
      if (!open) return false;
      toggle(false);
      if (openedByKeyboard) chip.focus();
      else adapter.getPlayer()?.focus();
      return true;
    };
    shieldInput((event) => {
      const path = event.composedPath();
      if (path.includes(panelHost.host)) return true;
      return path.includes(chipHost.host) && ["Enter", " ", "Tab", "Escape"].includes(event.key);
    }, closeOnEscape);
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && (!document.activeElement || document.activeElement === document.body)) closeOnEscape();
    }, true);
    window.addEventListener("pointerdown", (event) => {
      if (open && !owns(event)) toggle(false);
    }, true);
    function toggle(next = !open) {
      open = next;
      chip.setAttribute("aria-expanded", String(open));
      if (!open) panelHost.root.activeElement?.blur();
      panelHost.host.style.display = open ? "block" : "none";
      if (open) {
        place();
        render();
      }
    }
    function place() {
      const player = adapter.getPlayer();
      const bar = adapter.getControlBar();
      if (!player || !bar) return;
      const frame = player.getBoundingClientRect();
      const buttons = bar.getBoundingClientRect();
      const above = buttons.top - frame.top >= frame.bottom - buttons.bottom;
      const offset = Math.max(12, (above ? frame.bottom - buttons.top : buttons.bottom - frame.top) + 12);
      panelHost.host.style.bottom = above ? `${offset}px` : "auto";
      panelHost.host.style.top = above ? "auto" : `${offset}px`;
      popover.style.maxHeight = `${Math.max(120, frame.height - offset - 12)}px`;
    }
    function render() {
      const next = pickLanguage(store.data.settings.language, navigator.language);
      if (next !== language || !panel) {
        language = next;
        t = createTranslate(next);
        panel = createPanel(t, {
          setSpeed: (rate, done, id) => void engine.setSpeed(rate, done, id),
          setPlatformDefault: () => void engine.setPlatformDefault(),
          setAutoRemember: (on, id) => void engine.setAutoRemember(on, id),
          forget: (id) => void engine.forget(id),
          openManager: () => {
            toggle(false);
            options.openManager();
          }
        });
        popover.lang = next === "zh" ? "zh-CN" : "en";
        popover.setAttribute("aria-label", t("appName"));
        popover.replaceChildren(panel.element);
      }
      const state = engine.state;
      chip.textContent = state.rate === null ? "–" : formatSpeed(state.rate);
      chip.dataset.own = String(state.source === "creator");
      const label2 = t("openPanel", { speed: chip.textContent, source: t(`source_${state.source}`) });
      chip.title = label2;
      chip.setAttribute("aria-label", label2);
      if (open) panel.update(state);
    }
    function attach() {
      const bar = adapter.getControlBar();
      const player = adapter.getPlayer();
      const wanted = store.data.settings.showInPage && engine.state.status !== "idle";
      if (!wanted || !bar || !player) {
        if (open) toggle(false);
        chipHost.host.remove();
        panelHost.host.remove();
        return;
      }
      if (chipHost.host.parentNode !== bar) bar.prepend(chipHost.host);
      const height = adapter.getControlHeight();
      chipHost.host.style.height = height ? `${height}px` : "100%";
      if (panelHost.host.parentNode !== player) player.append(panelHost.host);
    }
    const update = () => {
      attach();
      render();
    };
    engine.subscribe(update);
    store.subscribe(update);
    document.addEventListener("fullscreenchange", () => {
      if (open) toggle(false);
    });
    setInterval(attach, 1e3);
    update();
  }

  // src/core/links.ts
  var YT = "https://www.youtube.com";
  var VIDEO_ID = /^[\w-]{11}$/;
  var HANDLE = /^@[^\s/?#@]{1,100}$/;
  var unsupported = { kind: "invalid", reason: "unsupported" };
  var youtubeCreator = (id) => ({ kind: "creator", platform: "youtube", id, lookup: { url: `${YT}/channel/${id}` } });
  var youtubePage = (path, page) => ({ kind: "lookup", platform: "youtube", lookup: { url: YT + path }, page });
  var decode = (text2) => {
    try {
      return decodeURIComponent(text2);
    } catch {
      return text2;
    }
  };
  function parseLink(input) {
    const text2 = input.trim();
    if (isCreatorId("youtube", text2)) return youtubeCreator(text2);
    if (HANDLE.test(text2)) return youtubePage(`/${encodeURIComponent(text2).replace("%40", "@")}`, "channel");
    const uid = /^uid[:：\s]*(\d+)$/i.exec(text2)?.[1];
    if (uid) return isCreatorId("bilibili", uid) ? { kind: "creator", platform: "bilibili", id: uid } : unsupported;
    let url;
    try {
      url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text2) ? text2 : `https://${text2}`);
    } catch {
      return unsupported;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return unsupported;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const parts = url.pathname.split("/").filter(Boolean).map(decode);
    if (host === "youtube.com" || host === "m.youtube.com") return parseYouTube(url, parts);
    if (host === "youtu.be") return youtubeVideo(parts[0]);
    if (["b23.tv", "vm.tiktok.com", "vt.tiktok.com"].includes(host)) return { kind: "invalid", reason: "short-link" };
    if (host === "tiktok.com" || host === "m.tiktok.com") return parseTikTok(parts);
    if (host === "acfun.cn") return parseAcFun(parts);
    if (host === "twitch.tv" || host === "m.twitch.tv") return parseTwitch(parts);
    if (host === "space.bilibili.com") return bilibiliCreator(parts[0]);
    if (host === "bilibili.com" || host === "m.bilibili.com") {
      if (parts[0] === "space") return bilibiliCreator(parts[1]);
      const video = parts[0] === "video" ? parts[1] : url.searchParams.get("bvid") ?? void 0;
      if (video && /^(BV[a-zA-Z\d]{10}|av\d{1,20})$/.test(video)) {
        return { kind: "lookup", platform: "bilibili", lookup: { url: `https://www.bilibili.com/video/${video}/` }, page: "video" };
      }
    }
    return unsupported;
  }
  var youtubeVideo = (id) => id && VIDEO_ID.test(id) ? youtubePage(`/watch?v=${id}`, "video") : unsupported;
  var bilibiliCreator = (id) => isCreatorId("bilibili", id) ? { kind: "creator", platform: "bilibili", id } : unsupported;
  function parseYouTube(url, parts) {
    const [first, second] = parts;
    if (first === "watch") return youtubeVideo(url.searchParams.get("v"));
    if (first === "shorts" || first === "live") return youtubeVideo(second);
    if (first === "channel") return isCreatorId("youtube", second) ? youtubeCreator(second) : unsupported;
    if (first && HANDLE.test(first)) return youtubePage(`/@${encodeURIComponent(first.slice(1))}`, "channel");
    if ((first === "c" || first === "user") && second) {
      return youtubePage(`/${first}/${encodeURIComponent(second)}`, "channel");
    }
    return unsupported;
  }
  function parseTikTok([first, second, third]) {
    if (first === "t") return { kind: "invalid", reason: "short-link" };
    if (first === "share" && second === "user" && isCreatorId("tiktok", third)) {
      return { kind: "creator", platform: "tiktok", id: third, lookup: { url: `https://www.tiktok.com/share/user/${third}` } };
    }
    return first && /^@[\w.]{1,40}$/.test(first) ? { kind: "lookup", platform: "tiktok", lookup: { url: `https://www.tiktok.com/${first}` }, page: "channel" } : unsupported;
  }
  function parseAcFun([first, second]) {
    if (first === "u" && isCreatorId("acfun", second)) {
      return { kind: "creator", platform: "acfun", id: second, lookup: { url: `https://www.acfun.cn/u/${second}` } };
    }
    const video = first === "v" ? /^ac(\d{1,15})(?:_\d+)?$/.exec(second ?? "")?.[1] : null;
    return video ? { kind: "lookup", platform: "acfun", lookup: { url: `https://www.acfun.cn/v/ac${video}` }, page: "video" } : unsupported;
  }
  var twitchQuery = (query, value) => ({
    url: "https://gql.twitch.tv/gql",
    post: {
      headers: { "Client-ID": "kimne78kx3ncx6brgo4mv6wki5h1ko", "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { value } })
    }
  });
  var TWITCH_PAGES = [
    "directory",
    "downloads",
    "drops",
    "inventory",
    "jobs",
    "p",
    "payments",
    "popout",
    "search",
    "settings",
    "store",
    "subscriptions",
    "team",
    "turbo",
    "videos",
    "wallet"
  ];
  function parseTwitch([first = "", second = "", third = ""]) {
    const video = first === "videos" ? second : /^v(ideo)?$/.test(second) ? third : "";
    if (/^\d{1,15}$/.test(video)) {
      return {
        kind: "lookup",
        platform: "twitch",
        page: "video",
        lookup: twitchQuery("query($value: ID!) { video(id: $value) { owner { id login displayName } } }", video)
      };
    }
    if (!/^[a-z\d]\w{1,24}$/i.test(first) || TWITCH_PAGES.includes(first.toLowerCase())) return unsupported;
    return {
      kind: "lookup",
      platform: "twitch",
      page: "channel",
      lookup: twitchQuery("query($value: String!) { user(login: $value) { id login displayName } }", first.toLowerCase())
    };
  }
  function readCreatorFromPage(html, platform, page) {
    let id;
    let name;
    let handle;
    if (platform === "bilibili") {
      const state = extractJson(html, "__INITIAL_STATE__=");
      id = String(state?.videoData?.owner?.mid ?? "");
      name = state?.videoData?.owner?.name;
    } else if (platform === "tiktok") {
      const info = extractJson(html, '"userInfo":');
      id = info?.user?.id;
      name = info?.user?.nickname || info?.user?.uniqueId;
    } else if (platform === "acfun") {
      if (page === "video") {
        const user = extractJson(html, "window.videoInfo =")?.user;
        id = String(user?.id ?? user?.href ?? "");
        name = user?.name;
      } else {
        id = /id="ac-space-info" data-uid="(\d+)"/.exec(html)?.[1];
        name = decodeEntities(/<span class="text-overflow name" title="([^"]*)"/.exec(html)?.[1] ?? "");
      }
    } else if (platform === "twitch") {
      const data = extractJson(html, '"data":') ?? {};
      const user = page === "video" ? data.video?.owner : data.user;
      id = user?.id;
      name = user?.displayName || user?.login;
      handle = user?.login;
    } else if (page === "video") {
      const details = extractJson(html, '"videoDetails":');
      id = details?.channelId;
      name = details?.author;
    } else {
      id = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/([\w-]+)"/.exec(html)?.[1] ?? /"externalId":"([\w-]+)"/.exec(html)?.[1];
      name = decodeEntities(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? "");
    }
    return isCreatorId(platform, id) ? { platform, id, name: cleanName(name), ...handleOf(platform, handle) } : null;
  }
  function extractJson(text2, marker) {
    const start = text2.indexOf("{", text2.indexOf(marker) + marker.length);
    if (!text2.includes(marker) || start < 0) return null;
    let depth = 0;
    let inString = false;
    for (let i = start; i < text2.length; i++) {
      const char = text2[i];
      if (inString) {
        if (char === "\\") i++;
        else if (char === '"') inString = false;
      } else if (char === '"') inString = true;
      else if (char === "{") depth++;
      else if (char === "}" && --depth === 0) {
        try {
          return JSON.parse(text2.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
    return null;
  }
  var ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  var decodeEntities = (text2) => text2.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, named) => {
    if (named) return ENTITIES[named.toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : whole;
  });
  async function resolveLink(input, fetchText2) {
    const link = parseLink(input);
    if (link.kind === "invalid") return { ok: false, reason: link.reason };
    if (link.kind === "creator") {
      const creator = { platform: link.platform, id: link.id, name: "" };
      if (link.lookup) {
        try {
          const found = readCreatorFromPage(await fetchText2(link.lookup), link.platform, "channel");
          if (found?.id === link.id) creator.name = found.name;
        } catch {
        }
      }
      return { ok: true, creator };
    }
    try {
      const creator = readCreatorFromPage(await fetchText2(link.lookup), link.platform, link.page);
      if (creator) return { ok: true, creator };
    } catch {
    }
    return { ok: false, reason: "lookup-failed" };
  }

  // src/core/transfer.ts
  var FORMAT_ID = "upspeed";
  var FORMAT_VERSION = 1;
  var MAX_IMPORT_BYTES = 5 * 1024 * 1024;
  var isRecord2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
  function exportJson(data, now = /* @__PURE__ */ new Date()) {
    const rules = [...data.rules.values()].sort((a, b) => creatorKey(a).localeCompare(creatorKey(b)));
    return `${JSON.stringify({
      format: FORMAT_ID,
      version: FORMAT_VERSION,
      exportedAt: now.toISOString(),
      defaults: data.defaults,
      rules
    }, null, 2)}
`;
  }
  var label = (value, index) => {
    const text2 = isRecord2(value) ? cleanName(value.name) || cleanName(value.id) : "";
    return text2 ? `#${index + 1} ${text2}` : `#${index + 1}`;
  };
  function parseImport(text2, now = Date.now()) {
    if (text2.length > MAX_IMPORT_BYTES) return { ok: false, problem: "too-large" };
    let json;
    try {
      json = JSON.parse(text2.replace(/^\uFEFF/, ""));
    } catch {
      return { ok: false, problem: "not-json" };
    }
    if (!isRecord2(json)) return { ok: false, problem: "wrong-format" };
    if (json.format === FORMAT_ID) return parseCurrent(json, now);
    return parseLegacy(json, now);
  }
  function parseCurrent(json, now) {
    if (typeof json.version !== "number" || !Number.isInteger(json.version) || json.version < 1) {
      return { ok: false, problem: "wrong-format" };
    }
    if (json.version > FORMAT_VERSION) return { ok: false, problem: "newer-version" };
    if (!Array.isArray(json.rules)) return { ok: false, problem: "wrong-format" };
    const skipped = [];
    const rules = /* @__PURE__ */ new Map();
    json.rules.forEach((entry, index) => {
      const skip = (problem) => skipped.push({ label: label(entry, index), problem });
      if (!isRecord2(entry)) return skip("shape");
      if (!isPlatform(entry.platform)) return skip("platform");
      if (!isCreatorId(entry.platform, entry.id)) return skip("id");
      const speed = parseSpeed(entry.speed);
      if (speed === null) return skip("speed");
      const time = entry.updatedAt;
      const updatedAt = typeof time === "number" && time >= 0 && time <= now ? time : now;
      const { platform, id } = entry;
      const rule = { platform, id, name: cleanName(entry.name), ...handleOf(platform, entry.handle), speed, updatedAt };
      rules.set(creatorKey(rule), rule);
    });
    const defaults = { ...EMPTY_DEFAULTS };
    if (json.defaults !== void 0 && !isRecord2(json.defaults)) return { ok: false, problem: "wrong-format" };
    for (const key of DEFAULT_KEYS) {
      const value = json.defaults?.[key];
      if (value === void 0 || value === null) continue;
      const speed = parseSpeed(value);
      if (speed === null) skipped.push({ label: `defaults.${key}`, problem: "speed" });
      else defaults[key] = speed;
    }
    return { ok: true, preview: { format: "upspeed", rules: [...rules.values()], defaults, skipped } };
  }
  function parseLegacy(json, now) {
    const entries = [];
    const skipped = [];
    let recognised = false;
    if (isRecord2(json.channelSpeeds)) {
      recognised = true;
      for (const [id, value] of Object.entries(json.channelSpeeds)) {
        if (isRecord2(value)) entries.push({ id, name: cleanName(value.name), speed: value.speed });
        else skipped.push({ label: id.slice(0, 80), problem: "shape" });
      }
    }
    for (const [key, speed] of Object.entries(json)) {
      if (!key.startsWith("channel:/")) continue;
      recognised = true;
      const path = key.slice("channel:".length);
      const id = /^\/channel\/([^/]+)$/.exec(path)?.[1];
      if (id) entries.push({ id, name: "", speed });
      else skipped.push({ label: decodePath(path), problem: "handle" });
    }
    const oldGlobal = json.globalSpeed ?? json.global;
    if (!recognised && typeof json.globalSpeed !== "number") return { ok: false, problem: "wrong-format" };
    const rules = [];
    for (const entry of entries) {
      const speed = parseSpeed(entry.speed);
      const name = entry.name || entry.id.slice(0, 80);
      if (!isCreatorId("youtube", entry.id)) skipped.push({ label: name, problem: "id" });
      else if (speed === null) skipped.push({ label: name, problem: "speed" });
      else rules.push({ platform: "youtube", id: entry.id, name: entry.name, speed, updatedAt: now });
    }
    const global = parseSpeed(oldGlobal);
    if (global === null && oldGlobal !== void 0) skipped.push({ label: "global", problem: "speed" });
    return { ok: true, preview: { format: "legacy", rules, defaults: { ...EMPTY_DEFAULTS, youtube: global }, skipped } };
  }
  function decodePath(path) {
    try {
      return decodeURIComponent(path).slice(1, 80);
    } catch {
      return path.slice(1, 80);
    }
  }

  // src/ui/manager.ts
  var LINK_ERRORS = {
    unsupported: "addUnsupported",
    "short-link": "addShortLink",
    "lookup-failed": "addLookupFailed"
  };
  var TOAST_MS = 8e3;
  var MAX_SKIPPED_SHOWN = 5;
  function mountManager(root, options) {
    const { store } = options;
    const filter = { text: "", platform: "all" };
    let editing = null;
    let language = null;
    let t = createTranslate("en");
    let refresh = () => {
    };
    let toastTimer;
    const toastHost = h("div", { role: "status" });
    const displayName = (rule) => rule.name || rule.handle || t("unnamed");
    function toast(text2, action) {
      clearTimeout(toastTimer);
      toastHost.replaceChildren(h(
        "div",
        { class: "us-toast" },
        h("span", {}, text2),
        action && h("button", { class: "us-btn", type: "button", onclick: () => {
          toastHost.replaceChildren();
          action.run();
        } }, action.label)
      ));
      toastTimer = setTimeout(() => toastHost.replaceChildren(), TOAST_MS);
    }
    function run(task, done) {
      task.then(done, () => toast(t("storageError")));
    }
    function addCard() {
      const link = h("input", { class: "us-field", type: "text", placeholder: t("addPlaceholder"), autocomplete: "off", spellcheck: false, required: true });
      const speed = h("input", { class: "us-field us-num", type: "text", inputMode: "decimal", value: "1.5", autocomplete: "off", required: true });
      const submit = h("button", { class: "us-btn us-primary", type: "submit" }, t("add"));
      const message = h("p", { class: "us-message", role: "status", hidden: true });
      const say = (text2, error) => {
        message.textContent = text2;
        message.hidden = !text2;
        message.dataset.kind = error ? "error" : "info";
        for (const field of [link, speed]) field.toggleAttribute("aria-invalid", false);
        error?.setAttribute("aria-invalid", "true");
        error?.focus();
      };
      const onsubmit = async (event) => {
        event.preventDefault();
        const value = parseSpeedText(speed.value);
        if (value === null) return say(t("invalidSpeed"), speed);
        submit.disabled = true;
        say(t("adding"));
        try {
          const outcome = await resolveLink(link.value, options.fetchText);
          if (!outcome.ok) return say(t(LINK_ERRORS[outcome.reason]), link);
          const known = store.getRule(outcome.creator);
          const creator = { ...outcome.creator, name: outcome.creator.name || known?.name || "" };
          await store.saveRule(creator, value);
          say(t("added", { name: creator.name || creator.id, speed: formatSpeed(value) }));
          link.value = "";
        } catch {
          say(t("storageError"), link);
        } finally {
          submit.disabled = false;
        }
      };
      return h(
        "section",
        { class: "us-card us-add" },
        h("h2", { class: "us-sr" }, t("addTitle")),
        h(
          "form",
          { class: "us-form", noValidate: false, onsubmit },
          h("label", { class: "us-label" }, t("addLink"), link),
          h("label", { class: "us-label" }, t("speed"), speed),
          submit
        ),
        message
      );
    }
    function listCard() {
      const search = h("input", {
        class: "us-field",
        type: "search",
        value: filter.text,
        placeholder: t("searchPlaceholder"),
        "aria-label": t("searchPlaceholder"),
        oninput: () => {
          filter.text = search.value;
          refresh();
        }
      });
      const segments = ["all", ...PLATFORMS].map((value) => ({
        value,
        button: h("button", { type: "button", onclick: () => {
          filter.platform = value;
          refresh();
        } }, t(value))
      }));
      const count = h("div", { class: "us-count us-num", role: "status" });
      const list = h("ul", { class: "us-list", "aria-label": t("managerTitle") });
      const nothing = h("div", { class: "us-nothing" });
      const dates = new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en", { year: "numeric", month: "short", day: "numeric" });
      refresh = () => {
        const all = [...store.data.rules.values()];
        const needle = filter.text.trim().toLocaleLowerCase();
        const shown = all.filter((rule) => filter.platform === "all" || rule.platform === filter.platform).filter((rule) => !needle || rule.name.toLocaleLowerCase().includes(needle) || rule.id.toLowerCase().includes(needle)).sort((a, b) => b.updatedAt - a.updatedAt || creatorKey(a).localeCompare(creatorKey(b)));
        for (const { value, button } of segments) button.setAttribute("aria-pressed", String(filter.platform === value));
        count.hidden = all.length === 0;
        count.textContent = shown.length !== all.length ? t("ruleCountFiltered", { shown: shown.length, count: all.length }) : t(all.length === 1 ? "ruleCountOne" : "ruleCount", { count: all.length });
        const open = editing ? list.querySelector("[data-editing]") : null;
        list.replaceChildren(...shown.map((rule) => {
          const key = creatorKey(rule);
          if (key !== editing) return ruleRow(rule, dates);
          return open?.dataset.editing === key ? open : editRow(rule);
        }));
        nothing.hidden = shown.length > 0;
        nothing.replaceChildren(...all.length ? [h("p", { class: "us-muted" }, t("noMatches"))] : [h("h2", {}, t("noRulesTitle")), h("p", { class: "us-muted" }, t("noRulesBody"))]);
      };
      return h(
        "section",
        { class: "us-card" },
        h(
          "div",
          { class: "us-toolbar" },
          h("div", { class: "us-search" }, icon("search"), search),
          h("div", { class: "us-segments", role: "group", "aria-label": t("filterLabel") }, ...segments.map(({ button }) => button))
        ),
        count,
        list,
        nothing
      );
    }
    const focusRow = (key, selector) => root.querySelector(`[data-key="${key}"] ${selector}`)?.focus();
    function ruleRow(rule, dates) {
      const key = creatorKey(rule);
      const name = displayName(rule);
      const url = creatorUrl(rule);
      return h(
        "li",
        { class: "us-rule", "data-key": key },
        h(
          "div",
          { style: "min-width:0" },
          url ? h("a", {
            class: "us-rule-name us-ellipsis",
            href: url,
            target: "_blank",
            rel: "noopener noreferrer",
            title: t("openCreatorPage", { name })
          }, name) : h("span", { class: "us-rule-name us-ellipsis" }, name),
          h("div", { class: "us-small us-muted us-ellipsis" }, `${t(rule.platform)} · ${rule.id}`)
        ),
        h("div", { class: "us-rule-speed us-num" }, formatSpeed(rule.speed)),
        h("div", { class: "us-rule-date us-small us-muted us-num" }, rule.updatedAt ? dates.format(rule.updatedAt) : ""),
        h(
          "div",
          { class: "us-rule-actions" },
          h("button", {
            class: "us-btn us-plain us-iconbtn us-edit",
            type: "button",
            title: t("edit"),
            "aria-label": t("editRule", { name }),
            onclick: () => {
              editing = key;
              refresh();
              focusRow(key, ".us-num");
            }
          }, icon("edit")),
          h("button", {
            class: "us-btn us-plain us-iconbtn",
            type: "button",
            title: t("delete"),
            "aria-label": t("deleteRule", { name }),
            onclick: () => run(store.removeRule(rule), () => toast(t("deleted", { name }), { label: t("undo"), run: () => run(store.putRule(rule)) }))
          }, icon("trash"))
        )
      );
    }
    function editRow(rule) {
      const key = creatorKey(rule);
      const name = h("input", { class: "us-field", type: "text", value: rule.name, maxLength: 200, autocomplete: "off" });
      const speed = h("input", { class: "us-field us-num", type: "text", inputMode: "decimal", value: String(rule.speed), autocomplete: "off" });
      const finish = () => {
        editing = null;
        refresh();
        focusRow(key, ".us-edit");
      };
      return h(
        "li",
        { "data-key": key, "data-editing": key },
        h(
          "form",
          {
            class: "us-rule-edit",
            "aria-label": t("editRule", { name: displayName(rule) }),
            onsubmit: (event) => {
              event.preventDefault();
              const value = parseSpeedText(speed.value);
              if (value === null) {
                speed.setAttribute("aria-invalid", "true");
                speed.focus();
                return toast(t("invalidSpeed"));
              }
              run(store.saveRule({ ...rule, name: cleanName(name.value) }, value), finish);
            }
          },
          h("label", { class: "us-label" }, t("name"), name),
          h("label", { class: "us-label" }, t("speed"), speed),
          h("button", { class: "us-btn us-primary", type: "submit" }, t("save")),
          h("button", { class: "us-btn", type: "button", onclick: finish }, t("cancel"))
        )
      );
    }
    const defaultLabel = (key) => t(key === "global" ? "globalDefault" : key);
    function defaultsCard() {
      const row = (key) => {
        const value = store.data.defaults[key];
        const input = h("input", {
          class: "us-field us-num",
          type: "text",
          inputMode: "decimal",
          autocomplete: "off",
          placeholder: t("notSet"),
          value: value === null ? "" : String(value),
          "data-default": key,
          onchange: () => {
            const text2 = input.value.trim();
            const speed = text2 ? parseSpeedText(text2) : null;
            const invalid = !!text2 && speed === null;
            if (invalid) {
              input.setAttribute("aria-invalid", "true");
              return toast(t("invalidSpeed"));
            }
            input.removeAttribute("aria-invalid");
            run(store.setDefaults({ ...store.data.defaults, [key]: speed }));
          }
        });
        return h("label", { class: "us-setting" }, h("span", {}, defaultLabel(key)), input);
      };
      return h(
        "section",
        { class: "us-card" },
        h("h2", {}, t("defaultsTitle")),
        h("p", { class: "us-small us-muted" }, t("defaultsHelp")),
        ...DEFAULT_KEYS.map(row)
      );
    }
    function preferencesCard() {
      const toggle = (key, help) => {
        const input = h("input", {
          type: "checkbox",
          class: "us-switch",
          role: "switch",
          checked: store.data.settings[key],
          "data-setting": key,
          onchange: () => run(store.setSettings({ [key]: input.checked }))
        });
        return h(
          "label",
          { class: "us-setting" },
          h("span", {}, t(key)),
          input,
          help && h("span", { class: "us-small us-muted us-setting-help" }, t(help))
        );
      };
      const select = h(
        "select",
        {
          class: "us-field",
          onchange: () => run(store.setSettings({ language: select.value }))
        },
        h("option", { value: "auto" }, t("languageAuto")),
        h("option", { value: "zh" }, "简体中文"),
        h("option", { value: "en" }, "English")
      );
      select.value = store.data.settings.language;
      return h(
        "section",
        { class: "us-card" },
        h("h2", {}, t("preferencesTitle")),
        toggle("autoRemember", "autoRememberHelp"),
        toggle("showInPage"),
        h("label", { class: "us-setting" }, h("span", {}, t("language")), select)
      );
    }
    function dataCard() {
      const file = h("input", {
        type: "file",
        accept: ".json,application/json",
        hidden: true,
        onchange: async () => {
          const chosen = file.files?.[0];
          file.value = "";
          if (!chosen) return;
          if (chosen.size > MAX_IMPORT_BYTES) return toast(t("import_too-large"));
          const result = parseImport(await chosen.text());
          if (!result.ok) return toast(t(`import_${result.problem}`));
          openImport(chosen.name, result.preview);
        }
      });
      const download = () => {
        const url = URL.createObjectURL(new Blob([exportJson(store.data)], { type: "application/json" }));
        h("a", { href: url, download: `upspeed-rules-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1e4);
      };
      return h(
        "section",
        { class: "us-card" },
        h("h2", {}, t("dataTitle")),
        h("p", { class: "us-small us-muted" }, t("dataHelp")),
        h(
          "div",
          { class: "us-buttons" },
          h("button", { class: "us-btn", type: "button", onclick: download }, t("exportButton")),
          h("button", { class: "us-btn", type: "button", onclick: () => file.click() }, t("importButton")),
          file
        )
      );
    }
    function openImport(fileName, preview) {
      const { rules, defaults, skipped } = preview;
      const defaultList = DEFAULT_KEYS.filter((key) => defaults[key] !== null).map((key) => `${defaultLabel(key)} ${formatSpeed(defaults[key])}`);
      const overlap = rules.filter((rule) => store.getRule(rule)).length;
      const usable = rules.length > 0 || defaultList.length > 0;
      const dialog = h("dialog", { class: "us-dialog", "aria-label": t("importTitle") });
      const choose = (mode) => run(store.importRules(rules, defaults, mode), () => {
        dialog.close();
        toast(t("importDone", { count: rules.length }));
      });
      const choice = (mode, title, help) => h(
        "button",
        { type: "button", class: `us-choice${mode === "replace" ? " us-choice-danger" : ""}`, "data-mode": mode, onclick: () => choose(mode) },
        h("b", {}, title),
        h("span", { class: "us-small us-muted" }, help)
      );
      dialog.append(h(
        "div",
        { class: "us-dialog-body" },
        h("h2", {}, t("importTitle")),
        preview.format === "legacy" && h("p", { class: "us-small us-muted" }, t("importLegacy")),
        h("p", { style: "overflow-wrap:anywhere" }, t("importFound", { count: rules.length, file: fileName })),
        overlap > 0 && h("p", {}, t("importOverlap", { count: overlap })),
        defaultList.length > 0 && h("p", {}, t("importDefaults", { defaults: defaultList.join(language === "zh" ? "，" : ", ") })),
        skipped.length > 0 && h("p", {}, t("importSkipped", { count: skipped.length })),
        skipped.length > 0 && h(
          "ul",
          { class: "us-skipped" },
          ...skipped.slice(0, MAX_SKIPPED_SHOWN).map((entry) => h("li", {}, `${entry.label} – ${t(`problem_${entry.problem}`)}`)),
          skipped.length > MAX_SKIPPED_SHOWN && h("li", {}, t("importMore", { count: skipped.length - MAX_SKIPPED_SHOWN }))
        ),
        ...usable ? [
          h("h2", {}, t("importChoose")),
          choice("merge", t("importMerge"), t("importMergeHelp")),
          choice("replace", t("importReplace"), t("importReplaceHelp", { count: store.data.rules.size }))
        ] : [h("p", {}, t("importNothing"))],
        h("div", { class: "us-dialog-foot" }, h("button", { class: "us-btn", type: "button", onclick: () => dialog.close() }, t("cancel")))
      ));
      dialog.addEventListener("close", () => dialog.remove());
      root.append(dialog);
      dialog.showModal();
    }
    function build() {
      root.replaceChildren(
        h(
          "div",
          { class: "us-page", lang: language === "zh" ? "zh-CN" : "en" },
          h(
            "header",
            { class: "us-page-head" },
            logo(),
            h("h1", {}, `${t("appName")} · ${t("managerTitle")}`),
            options.onClose && h("button", { class: "us-btn us-plain us-iconbtn", type: "button", title: t("close"), "aria-label": t("close"), onclick: options.onClose }, icon("close"))
          ),
          h(
            "div",
            { class: "us-columns" },
            h("main", {}, addCard(), listCard()),
            h("div", { class: "us-side" }, defaultsCard(), preferencesCard(), dataCard())
          )
        ),
        toastHost
      );
      refresh();
    }
    function syncFields() {
      const active = root.getRootNode().activeElement;
      for (const input of root.querySelectorAll("[data-default]")) {
        const value = store.data.defaults[input.dataset.default];
        if (input !== active) input.value = value === null ? "" : String(roundSpeed(value));
      }
      for (const input of root.querySelectorAll("[data-setting]")) {
        input.checked = store.data.settings[input.dataset.setting];
      }
    }
    function update() {
      const next = pickLanguage(store.data.settings.language, navigator.language);
      if (next !== language) {
        language = next;
        t = createTranslate(next);
        options.onLanguage?.(next);
        build();
      } else {
        refresh();
        syncFields();
      }
    }
    root.classList.add("us", "us-manager");
    const unsubscribe = store.subscribe(update);
    update();
    return () => {
      unsubscribe();
      clearTimeout(toastTimer);
    };
  }

  // src/userscript/main.ts
  var REVISION_KEY = "upspeed:revision";
  var gmBackend = {
    getAll: async () => Object.fromEntries(GM_listValues().map((key) => [key, GM_getValue(key)])),
    set: async (entries) => {
      for (const [key, value] of Object.entries(entries)) GM_setValue(key, value);
      GM_setValue(REVISION_KEY, `${Date.now()}:${Math.random()}`);
    },
    remove: async (keys) => {
      for (const key of keys) GM_deleteValue(key);
      GM_setValue(REVISION_KEY, `${Date.now()}:${Math.random()}`);
    },
    onChange: (listener) => {
      GM_addValueChangeListener(REVISION_KEY, (_key, _old, _new, remote) => {
        if (remote) listener();
      });
    }
  };
  var fetchText = ({ url, post }) => new Promise((resolve, reject) => {
    const fail = () => reject(new Error("Request failed"));
    GM_xmlhttpRequest({
      method: post ? "POST" : "GET",
      url,
      headers: post?.headers,
      data: post?.body,
      anonymous: true,
      timeout: 15e3,
      onload: (response) => response.status === 200 ? resolve(response.responseText) : fail(),
      onerror: fail,
      ontimeout: fail,
      onabort: fail
    });
  });
  function createManagerOverlay(store) {
    const { host, root } = createShadowHost("all:initial");
    const content = h("div");
    const dialog = h("dialog", { class: "us us-overlay" }, content);
    root.append(dialog);
    let unmount = null;
    const nested = () => root.querySelector("dialog.us-dialog[open]");
    shieldInput((event) => event.composedPath().includes(host), () => {
      (nested() ?? dialog).close();
      return true;
    });
    for (const type of ["click", "dblclick", "mousedown", "pointerdown", "wheel", "contextmenu"]) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", (event) => {
      if (event.target !== dialog) return;
      unmount?.();
      unmount = null;
      host.remove();
    });
    return () => {
      if (dialog.open) return;
      document.documentElement.append(host);
      unmount = mountManager(content, { store, fetchText, onClose: () => dialog.close() });
      dialog.showModal();
    };
  }
  async function main() {
    const platform = platformOf(location.hostname);
    if (!platform) return;
    const store = new Store(gmBackend);
    await store.init();
    const adapter = createAdapter(platform, createPageAccess(platform, unsafeWindow));
    const engine = new SpeedEngine(adapter, store, Date.now, tabMemory);
    const openManager = createManagerOverlay(store);
    watchPage(engine);
    mountInPageControl({ adapter, engine, store, openManager });
    const t = createTranslate(pickLanguage(store.data.settings.language, navigator.language));
    GM_registerMenuCommand(t("manageRules"), openManager);
  }
  void main();
})();
