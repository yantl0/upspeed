import { describe, expect, it } from 'vitest';
import { ALICE, BOB, setup } from './helpers';

describe('switching creators', () => {
  it('applies each creator’s rule', async () => {
    const s = await setup({ rules: [[ALICE, 2], [BOB, 1.25]] });
    s.open('a1', ALICE);
    expect(s.video.playbackRate).toBe(2);
    s.open('b1', BOB);
    expect(s.video.playbackRate).toBe(1.25);
  });

  it('drops the old speed at once, before the next creator is known', async () => {
    const s = await setup({ rules: [[ALICE, 2]], defaults: { global: 1.5 } });
    s.open('a1', ALICE);
    s.navigate('b1');
    expect(s.video.playbackRate).toBe(1);
    expect(s.engine.state).toMatchObject({ status: 'identifying', creator: null, source: 'none' });
    s.identify(BOB);
    expect(s.video.playbackRate).toBe(1.5);
  });

  it('gives a creator without a rule the player’s own speed back', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.video.playbackRate = 1.25; // the user's own choice, made before
    s.open('a1', ALICE);
    s.open('b1', BOB);
    expect(s.video.playbackRate).toBe(1.25);
  });

  it('notices when the player moves on before the address does', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.navigate('a1'); // same address, but the data no longer matches
    expect(s.video.playbackRate).toBe(1);
  });

  it('does not carry a temporary speed to the next video, even by the same creator', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    void s.pick(3);
    s.open('a2', ALICE);
    expect(s.video.playbackRate).toBe(2);
  });

  it('does not let a temporary speed return through the site after a page load', async () => {
    let stored: number | null = null;
    const memory = { read: () => stored, write: (rate: number | null) => { stored = rate; } };
    const first = await setup({ rules: [[ALICE, 2]], memory });
    first.open('a1', ALICE);
    first.userSets(1.5); // YouTube remembers this for the tab
    const second = await setup({ memory, startRate: 1.5 });
    second.open('b1', BOB);
    expect(second.video.playbackRate).toBe(1);
    // And again, because YouTube still remembers it
    const third = await setup({ memory, startRate: 1.5 });
    third.open('b2', BOB);
    expect(third.video.playbackRate).toBe(1);
    // A choice made while UpSpeed is not involved is the user's own and stays
    third.userSets(1.25);
    const fourth = await setup({ memory, startRate: 1.25 });
    fourth.open('b3', BOB);
    expect(fourth.video.playbackRate).toBe(1.25);
  });

  it('leaves the player alone when nothing is configured', async () => {
    const s = await setup();
    s.open('a1', ALICE);
    s.siteSets(1);
    s.wait(12_000);
    s.open('b1', BOB);
    expect(s.env.writes).toEqual([]);
  });

  it('falls back to the defaults when the creator cannot be identified', async () => {
    const s = await setup({ defaults: { youtube: 1.5 } });
    s.navigate('x1');
    s.page.switching = false;
    s.wait(9000);
    expect(s.video.playbackRate).toBe(1);
    s.wait(2500);
    expect(s.engine.state.status).toBe('unknown');
    expect(s.video.playbackRate).toBe(1.5);
  });
});

describe('temporary and remembered speeds', () => {
  it('treats the site’s own control as temporary and keeps the rule', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.userSets(1.5);
    s.wait(10_000);
    expect(s.video.playbackRate).toBe(1.5);
    expect(s.engine.state).toMatchObject({ temporary: 1.5, rule: 2, source: 'temporary' });
    expect(s.store.getRule(ALICE)?.speed).toBe(2);
  });

  it('clears a rule together with the temporary change', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    void s.pick(3);
    await s.engine.forget(ALICE.id);
    expect(s.video.playbackRate).toBe(1);
    expect(s.store.data.rules.size).toBe(0);
  });

  it('keeps the rule but updates the label after a rename', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', { ...ALICE, name: 'Alice 2.0' });
    await new Promise((resolve) => setTimeout(resolve));
    expect(s.store.getRule(ALICE)).toMatchObject({ name: 'Alice 2.0', speed: 2 });
  });
});

describe('player quirks', () => {
  it('restores the speed after the site re-initialises its player', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.wait(20_000);
    s.video.playbackRate = 1;
    s.reload();
    expect(s.video.playbackRate).toBe(2);
    s.siteSets(1); // a late reset, still within the guard time
    expect(s.video.playbackRate).toBe(2);
    expect(s.engine.state.temporary).toBeNull();
  });

  it('keeps a temporary speed across parts and quality changes of the same video', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    void s.pick(1.25);
    s.video.playbackRate = 1;
    s.reload();
    expect(s.video.playbackRate).toBe(1.25);
  });

  it('keeps a change the user makes right after loading, even if a timer sees it first', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.engine.onInput(new Event('speed-menu'));
    s.video.playbackRate = 1.5;
    s.engine.tick();
    expect(s.video.playbackRate).toBe(1.5);
    expect(s.engine.state.temporary).toBe(1.5);
  });

  it('accepts the user’s change before the video has any data, but not the browser’s reset', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.wait(6000);
    s.video.readyState = 0;
    s.siteSets(1);
    expect(s.engine.state.temporary).toBeNull();
    s.userSets(1.5);
    s.wait(3000);
    expect(s.video.playbackRate).toBe(1.5);
    expect(s.engine.state.temporary).toBe(1.5);
  });

  it('gives up instead of fighting something that insists', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    const before = s.env.writes.length;
    for (let i = 0; i < 50; i++) s.siteSets(1);
    expect(s.env.writes.length - before).toBeLessThanOrEqual(8);
  });

  it('accepts a change by anything else once the video has settled', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.wait(6000);
    s.siteSets(1.75);
    s.wait(6000);
    expect(s.video.playbackRate).toBe(1.75);
  });

  it('neither changes nor records the speed of ads', async () => {
    const s = await setup({ rules: [[ALICE, 2]], autoRemember: true });
    s.env.ad = true;
    s.open('a1', ALICE);
    s.userSets(1.5);
    void s.pick(3);
    s.wait(6000);
    expect(s.video.playbackRate).toBe(1.5);
    expect(s.engine.state.temporary).toBeNull();
    s.env.ad = false;
    s.wait(500);
    expect(s.video.playbackRate).toBe(2);
    expect(s.store.getRule(ALICE)?.speed).toBe(2);
  });

  it('never speeds up live streams, however they are recognised', async () => {
    const s = await setup({ rules: [[ALICE, 2]], defaults: { global: 1.5 } });
    s.open('l1', ALICE, true);
    void s.pick(3);
    expect(s.video.playbackRate).toBe(1);
    s.video.duration = Infinity;
    s.open('l2', ALICE);
    s.wait(1000);
    expect(s.video.playbackRate).toBe(1);
  });

  it('resumes the same video after leaving the watch page', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    void s.pick(3);
    s.navigate(null);
    expect(s.engine.state.status).toBe('idle');
    s.page.videoKey = 'a1'; // the player never let go of the video
    s.identify(ALICE);
    expect(s.video.playbackRate).toBe(3);
  });
});

describe('auto-save checkbox', () => {
  const saved = (s: Awaited<ReturnType<typeof setup>>) => Object.fromEntries([...s.store.data.rules.values()].map((rule) => [rule.name, rule.speed]));

  it('unchecked: adjustments stay with the video', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    await s.pick(1.5);
    s.userSets(1.25);
    s.wait(5000);
    await s.settle();
    expect(saved(s)).toEqual({ Alice: 2 });
    expect(s.engine.state).toMatchObject({ autoRemember: false, temporary: 1.25, source: 'temporary' });
  });

  it('checked: adjustments in the panel are saved at once', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    await s.pick(1.5);
    expect(saved(s)).toEqual({ Alice: 1.5 });
    expect(s.engine.state).toMatchObject({ rule: 1.5, temporary: null, source: 'creator' });
  });

  it('checked: choosing the speed that already applies by default is still a choice', async () => {
    const s = await setup({ autoRemember: true, defaults: { youtube: 1.5 } });
    s.open('a1', ALICE);
    await s.pick(1.5);
    expect(saved(s)).toEqual({ Alice: 1.5 });
  });

  it('checked: dragging the slider saves only where it ends', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    await s.pick(1.5, false);
    await s.pick(1.75, false);
    s.wait(3000);
    await s.settle();
    expect(s.video.playbackRate).toBe(1.75);
    expect(saved(s)).toEqual({});
    await s.pick(2, true);
    expect(saved(s)).toEqual({ Alice: 2 });
  });

  it('checked: the site’s own control is saved once it settles, or when the page closes', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    s.userSets(1.25);
    s.userSets(1.5);
    s.wait(500);
    await s.settle();
    expect(saved(s)).toEqual({});
    s.wait(1000);
    await s.settle();
    expect(saved(s)).toEqual({ Alice: 1.5 });
    s.userSets(1.75);
    s.engine.flush();
    await s.settle();
    expect(saved(s)).toEqual({ Alice: 1.75 });
  });

  it('checking saves the current speed; unchecking keeps it', async () => {
    const s = await setup();
    s.open('a1', ALICE);
    await s.pick(1.75);
    await s.engine.setAutoRemember(true, ALICE.id);
    expect(saved(s)).toEqual({ Alice: 1.75 });
    expect(s.engine.state).toMatchObject({ autoRemember: true, temporary: null });
    await s.engine.setAutoRemember(false, ALICE.id);
    await s.pick(3);
    expect(saved(s)).toEqual({ Alice: 1.75 });
    expect(s.engine.state).toMatchObject({ autoRemember: false, temporary: 3 });
  });

  it('checking does not save for a creator the page has already left', async () => {
    const s = await setup();
    s.open('a1', ALICE);
    s.open('b1', BOB);
    await s.engine.setAutoRemember(true, ALICE.id);
    expect(s.engine.state.autoRemember).toBe(true);
    expect(saved(s)).toEqual({});
  });

  it('moving to another creator saves nothing for them until they are adjusted', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    await s.pick(2);
    s.navigate('b1');
    s.empty();
    s.video.readyState = 4;
    s.identify(BOB);
    s.wait(12_000);
    await s.settle();
    expect(saved(s)).toEqual({ Alice: 2 });
    expect(s.video.playbackRate).toBe(1);
    await s.pick(1.25);
    expect(saved(s)).toEqual({ Alice: 2, Bob: 1.25 });
  });

  it('a change made just before moving on is saved for the creator it was made for', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    s.userSets(1.5);
    s.open('b1', BOB);
    s.wait(3000);
    await s.settle();
    expect(saved(s)).toEqual({ Alice: 1.5 });
  });

  it('never saves before the creator is identified, nor afterwards on their behalf', async () => {
    const s = await setup({ autoRemember: true });
    s.navigate('a1');
    await s.pick(2);
    s.userSets(1.5);
    s.identify(ALICE);
    s.wait(5000);
    await s.settle();
    expect(s.video.playbackRate).toBe(1.5);
    expect(saved(s)).toEqual({});
  });

  it('never saves hold-to-speed-up, even right after using the speed control', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    s.wait(6000);
    s.userSets(1.5);
    s.engine.onHoldStart(new Event('hold'));
    s.wait(500);
    s.siteSets(2);
    s.wait(5000);
    await s.settle();
    expect(s.video.playbackRate).toBe(2);
    s.engine.onHoldEnd();
    s.siteSets(1.5);
    s.wait(5000);
    await s.settle();
    expect(saved(s)).toEqual({ Alice: 1.5 });
    expect(s.engine.state).toMatchObject({ temporary: null, rate: 1.5 });
  });

  it('never saves a reset by the site, whenever it happens', async () => {
    const s = await setup({ rules: [[ALICE, 2]], autoRemember: true });
    s.open('a1', ALICE);
    s.siteSets(1); // early
    s.wait(20_000);
    s.siteSets(1); // late and unexplained: respected, but not a choice
    s.wait(5000);
    s.engine.onInput(new Event('speed-menu')); // opened the menu, chose nothing, then the video reloads
    s.empty();
    s.wait(5000);
    await s.settle();
    expect(saved(s)).toEqual({ Alice: 2 });
  });

  it('never saves during ads or live streams', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    s.env.ad = true;
    s.userSets(2);
    await s.pick(3);
    await s.engine.setAutoRemember(true, ALICE.id);
    s.wait(3000);
    s.env.ad = false;
    s.siteSets(1);
    s.wait(3000);
    s.open('l1', BOB, true);
    s.userSets(2);
    await s.pick(3);
    s.wait(3000);
    await s.settle();
    expect(saved(s)).toEqual({});
  });
});

describe('auto-save is on by default, so only the user’s own changes may be saved', () => {
  const fresh = () => setup({ autoRemember: 'default' });
  const rules = (s: Awaited<ReturnType<typeof setup>>) => [...s.store.data.rules.values()].map((rule) => [rule.name, rule.speed]);

  it('saves the first adjustment of a new installation', async () => {
    const s = await fresh();
    s.open('a1', ALICE);
    expect(s.engine.state.autoRemember).toBe(true);
    await s.pick(1.5);
    expect(rules(s)).toEqual([['Alice', 1.5]]);
  });

  it('watching without touching anything saves nothing, whatever the site does', async () => {
    const s = await fresh();
    await s.store.setDefaults({ ...s.store.data.defaults, global: 1.25 });
    s.siteSets(1.5); // while loading
    s.open('a1', ALICE);
    for (const rate of [1, 2, 1.05, 0.95, 1]) { s.siteSets(rate); s.wait(1700); } // menus of its own, catching up with a broadcast
    s.empty();
    s.video.readyState = 4;
    s.reload();
    s.wait(8000);
    s.siteSets(1.75);
    s.engine.flush();
    await s.settle();
    expect(rules(s)).toEqual([]);
  });

  it('an unused click on the speed control does not vouch for the site’s changes around an ad', async () => {
    const s = await fresh();
    s.open('a1', ALICE);
    s.wait(6000);
    s.engine.onInput(new Event('speed-menu'));
    s.env.ad = true;
    s.siteSets(1.1);
    s.env.ad = false;
    s.siteSets(2);
    s.wait(3000);
    await s.settle();
    expect(rules(s)).toEqual([]);
  });

  it('nor for another player that takes over', async () => {
    const s = await fresh();
    s.open('a1', ALICE);
    s.wait(6000);
    s.engine.onInput(new Event('speed-menu'));
    s.replaceVideo();
    s.siteSets(2);
    s.wait(3000);
    await s.settle();
    expect(rules(s)).toEqual([]);
  });

  it('a panel that still shows the previous creator cannot save for the next one', async () => {
    const s = await fresh();
    s.open('a1', ALICE);
    s.page.videoKey = 'b1'; // moved on, not noticed yet
    s.page.creator = BOB;
    await s.engine.setSpeed(2, true, ALICE.id);
    s.wait(3000);
    await s.settle();
    expect(s.engine.state).toMatchObject({ creator: BOB, temporary: 2 });
    expect(rules(s)).toEqual([]);
  });
});

describe('feeds with several videos on the page', () => {
  /** Swiping: another <video> becomes the current one and brings its own creator. */
  const swipe = (s: Awaited<ReturnType<typeof setup>>, key: string, creator: typeof ALICE | null) => {
    const old = s.replaceVideo();
    Object.assign(s.page, { videoKey: key, creator, switching: false });
    s.engine.tick();
    return old;
  };

  it('sets only the current video and puts the previous one back', async () => {
    const s = await setup({ feed: true, rules: [[ALICE, 2], [BOB, 1.25]] });
    s.open('a1', ALICE);
    expect(s.video.playbackRate).toBe(2);
    const first = swipe(s, 'b1', BOB);
    expect(s.video.playbackRate).toBe(1.25);
    expect(first.playbackRate).toBe(1);
    const second = swipe(s, 'c1', { ...BOB, id: `UC${'c'.repeat(22)}` });
    expect(s.video.playbackRate).toBe(1);
    expect(second.playbackRate).toBe(1);
  });

  it('never writes the next creator’s speed to the previous video', async () => {
    const s = await setup({ feed: true, rules: [[BOB, 3]] });
    s.open('a1', ALICE);
    const old = swipe(s, 'b1', BOB);
    expect(old.playbackRate).toBe(1);
    expect(s.video.playbackRate).toBe(3);
  });

  it('saves for the creator on screen, and nothing just by swiping', async () => {
    const s = await setup({ feed: true, autoRemember: 'default' });
    const saved = () => [...s.store.data.rules.values()].map((rule) => [rule.name, rule.speed]);
    s.open('a1', ALICE);
    s.userSets(1.5);
    const old = swipe(s, 'b1', BOB); // before the change was saved
    s.engine.onRateChange(old); // late event from the video that is gone
    s.siteSets(1.5); // the site applies the last chosen speed to the next video
    s.wait(4000);
    await s.settle();
    expect(saved()).toEqual([['Alice', 1.5]]);
    swipe(s, 'x1', null); // no data for this one yet
    await s.pick(2);
    s.wait(3000);
    await s.settle();
    expect(saved()).toEqual([['Alice', 1.5]]);
  });
});

describe('platform default button', () => {
  it('takes the current speed and leaves creator rules alone', async () => {
    const s = await setup({ rules: [[ALICE, 2]], defaults: { global: 1.1 }, autoRemember: true });
    s.open('a1', ALICE);
    await s.engine.setPlatformDefault();
    expect(s.store.data.defaults).toMatchObject({ global: 1.1, youtube: 2, bilibili: null });
    expect(s.store.getRule(ALICE)?.speed).toBe(2);
    s.open('b1', BOB);
    expect(s.engine.state).toMatchObject({ rate: 2, source: 'platform', platformDefault: 2, rule: null });
    await s.settle();
    expect(s.store.getRule(BOB)).toBeNull();
  });

  it('turns a temporary speed into the default, but a creator rule still comes first', async () => {
    const s = await setup({ rules: [[BOB, 3]] });
    s.open('a1', ALICE);
    await s.pick(1.5);
    await s.engine.setPlatformDefault();
    expect(s.engine.state).toMatchObject({ temporary: null, source: 'platform', rate: 1.5 });
    s.open('b1', BOB);
    expect(s.video.playbackRate).toBe(3);
  });

  it('does nothing during ads and live streams', async () => {
    const s = await setup();
    s.open('l1', ALICE, true);
    await s.engine.setPlatformDefault();
    s.env.ad = true;
    s.open('a1', ALICE);
    await s.engine.setPlatformDefault();
    expect(s.store.data.defaults.youtube).toBeNull();
  });
});
