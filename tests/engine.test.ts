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
    s.engine.setTemporary(3);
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

  it('saves only on request, then the temporary change is gone', async () => {
    const s = await setup();
    s.open('a1', ALICE);
    s.engine.setTemporary(1.75);
    expect(s.store.getRule(ALICE)).toBeNull();
    await s.engine.remember(ALICE.id);
    expect(s.store.getRule(ALICE)).toMatchObject({ speed: 1.75, name: 'Alice' });
    expect(s.engine.state).toMatchObject({ temporary: null, source: 'creator' });
  });

  it('does not save for a creator the page has already left', async () => {
    const s = await setup();
    s.open('a1', ALICE);
    s.engine.setTemporary(2);
    s.open('b1', BOB);
    await s.engine.remember(ALICE.id);
    expect(s.store.data.rules.size).toBe(0);
  });

  it('undoes a temporary change and clears a rule', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.engine.setTemporary(3);
    s.engine.clearTemporary();
    expect(s.video.playbackRate).toBe(2);
    await s.engine.forget(ALICE.id);
    expect(s.video.playbackRate).toBe(1);
    expect(s.store.data.rules.size).toBe(0);
  });

  it('remembers automatically only when enabled, after the choice has settled', async () => {
    const s = await setup({ autoRemember: true });
    s.open('a1', ALICE);
    s.userSets(1.25);
    s.userSets(1.5);
    s.wait(1000);
    expect(s.store.getRule(ALICE)).toBeNull();
    s.wait(2000);
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve));
    expect(s.store.getRule(ALICE)?.speed).toBe(1.5);
  });

  it('does not mistake hold-to-speed-up for a choice', async () => {
    const s = await setup({ rules: [[ALICE, 1.5]], autoRemember: true });
    s.open('a1', ALICE);
    s.wait(6000);
    s.engine.onHoldStart(new Event('hold'));
    s.wait(500);
    s.siteSets(2);
    s.wait(5000);
    expect(s.video.playbackRate).toBe(2);
    s.engine.onHoldEnd();
    s.siteSets(1.5);
    s.wait(5000);
    expect(s.engine.state).toMatchObject({ temporary: null, rate: 1.5 });
    expect(s.store.getRule(ALICE)?.speed).toBe(1.5);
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
    s.engine.setTemporary(1.25);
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
    s.engine.setTemporary(3);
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
    s.engine.setTemporary(3);
    expect(s.video.playbackRate).toBe(1);
    s.video.duration = Infinity;
    s.open('l2', ALICE);
    s.wait(1000);
    expect(s.video.playbackRate).toBe(1);
  });

  it('resumes the same video after leaving the watch page', async () => {
    const s = await setup({ rules: [[ALICE, 2]] });
    s.open('a1', ALICE);
    s.engine.setTemporary(3);
    s.navigate(null);
    expect(s.engine.state.status).toBe('idle');
    s.page.videoKey = 'a1'; // the player never let go of the video
    s.identify(ALICE);
    expect(s.video.playbackRate).toBe(3);
  });
});
