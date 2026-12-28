// HOR-9367: a run whose start re-drafted her after its ticket was said unplayable at once (play.ts, HOR-7600: "no replay
// plays one yet"), though since HOR-7599 every hand and card of it is the server's save action, kept with the run with
// its seed and stamp. 1,483 runs on live by 12 Dec, and a gear run said so held every board place wearing its items for
// good. Its replay now plays the logged steps as the server applied them (tools/replay/redraft.ts), through Game.startAt
// as the page did: the hero they made is the server's, so the run is proven or refused by its batches as any run is.
// Game's own startAt on a stand-in for the rest of it (as online/test/akaraReset.test.ts), the server's rules
// (serverRules.ts apply) the reference.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bankHero, keptHero, loadSave, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { newPlayer } from '../src/game/player.ts';
import { redraftsAfter, type OpenRedrafts } from '../src/game/redraftSteps.ts';
import { takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { commit, type ActionBody } from '../src/game/saveActions.ts';
import { simRandom } from '../src/game/simRandom.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, openChest, rollChoices, type Build } from '../src/game/upgrades.ts';
import { stableJson } from '../online/src/saveHash.ts';
import { loggedRedraft, playLoggedRedraft, redraftAsLogged, type KeptAction, type RedraftRules } from '../tools/replay/redraft.ts';
import { redraftStart } from '../tools/replay/start.ts';
import { seedRandom } from './random.ts';

const CLS: ClassName = 'sorceress';
const rules: RedraftRules = { commit: commit as unknown as RedraftRules['commit'], redraftsAfter: redraftsAfter as unknown as RedraftRules['redraftsAfter'] };

let Game: { prototype: Record<string, any> };
beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: Record<string, any> } });
});
beforeEach(() => localStorage.clear());

/** A run's host without Pixi, as tests/akaraRestore.test.ts has it. */
function fakeHost(cls: ClassName) {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const host: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  host.reset();
  return host;
}

/** Her bank at level 40, reset at Akara (her free reset): a new run's start owes her re-draft. */
function owingBank(): Save {
  seedRandom(23);
  const host = fakeHost(CLS);
  const { world, build } = host;
  for (let i = 0; i < 39; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
  }
  world.time = 1800;
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' }, gold: 50_000 };
  bankHero(save, JSON.parse(JSON.stringify(takeSnapshot(host))) as SavedRun);
  expect(commit(save, { kind: 'akaraReset', cls: CLS, seed: 1 }).ok).toBe(true);
  expect(keptHero(save, CLS)!.run.redraft).toBeGreaterThan(0);
  return save;
}

/**
 * The re-draft as the account object applies it (account.ts act: serverRules.ts apply, each step against the re-draft it
 * holds open), its steps chosen by `choose` from the hand shown: the save it made, and the steps kept with the run as
 * run_actions' rows are (the action as read, its seed and stamp).
 */
function serverRedraft(start: Save, choose: (open: NonNullable<OpenRedrafts[ClassName]>, n: number) => ActionBody, firstSeed = 1000, openedBefore = false) {
  const rules = serverRules;
  let save = structuredClone(start) as unknown as Parameters<typeof rules.apply>[0];
  let open: Record<string, unknown> = {};
  const kept: KeptAction[] = [];
  let seed = firstSeed;
  const take = (body: ActionBody) => {
    const action = readAction(JSON.parse(JSON.stringify(body)))!;
    expect(action).toBeTruthy();
    const stamp = 1_700_000_000_000 + seed;
    const r = rules.apply(save, action as never, seed, stamp, open, undefined, undefined, false);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('refused');
    save = r.save;
    if (r.redrafts) open = r.redrafts as Record<string, unknown>;
    kept.push({ key: stableJson(action), seed, stamp });
    seed += 17;
  };
  // Opened before the run's ticket (`openedBefore`: her app closed on the cards), its hand held by the server: that open
  // is no run's, and the page takes it up where it stood with no redraftOpen (Game.ts redraftOnline; runs.ts
  // redraft_held, HOR-9367), its first logged step a card, Reroll, Skip or Banish.
  let held: unknown;
  take({ kind: 'redraftOpen', cls: CLS, onRun: false, bound: 'hell' });
  if (openedBefore) {
    held = structuredClone(open[CLS]);
    kept.length = 0;
  }
  for (let n = 0; open[CLS] && n < 400; n++) take(choose(open[CLS] as NonNullable<OpenRedrafts[ClassName]>, n));
  expect(open[CLS]).toBeUndefined();
  return { save: save as unknown as Save, kept, held };
}

/** An honest player's steps: a reroll, a skip and a banish early on where she has them, Done on a last hand of evolutions, else a card. */
const honest = (open: NonNullable<OpenRedrafts[ClassName]>, n: number): ActionBody => {
  if (open.hand.every(({ choice }) => choice.type === 'evolve')) return { kind: 'redraftDone', cls: CLS };
  if (n === 1 && open.rerolls > 0) return { kind: 'redraftReroll', cls: CLS };
  if (n === 3 && open.skips > 0) return { kind: 'redraftSkip', cls: CLS };
  if (n === 5 && open.banishes > 0 && open.hand.length > 1) return { kind: 'redraftBanish', cls: CLS, index: 0 };
  return { kind: 'redraftPick', cls: CLS, index: n % open.hand.length };
};
/** Another player's: the last card of each hand. */
const other = (open: NonNullable<OpenRedrafts[ClassName]>): ActionBody =>
  open.hand.every(({ choice }) => choice.type === 'evolve') ? { kind: 'redraftDone', cls: CLS } : { kind: 'redraftPick', cls: CLS, index: open.hand.length - 1 };

/** A sale after it, as a run's kept actions go on (a smith's window mid-run). */
const sale: KeptAction = { key: stableJson({ cls: CLS, item: 'x1', kind: 'sell' }), seed: 7, stamp: 7 };

/** The replay's page: Game's own startAt and redrafting on `save`, a new run on Hell asked from the waypoint after its ticket. */
function replayPage(save: Save, seeds: KeptAction[]) {
  const page = Object.create(Game.prototype) as Record<string, any>;
  const started: string[] = [];
  Object.assign(page, {
    save,
    kit: kitFor(CLS),
    camp: { view: { npc: () => ({}) } },
    hud: { hideNpcMenu() {}, banner() {} },
    cowTrip: { stop() {} },
    state: 'camp',
    onlineReady: true,
    replaySeeds: seeds,
    startRun: (_kit: unknown, difficulty: string) => started.push(difficulty),
  });
  return { page, started };
}

const bank = (save: Save) => stableJson(keptHero(save, CLS));

describe("a run's start re-drafted after its ticket, its steps kept with the run (HOR-9367)", () => {
  it('is no longer said unplayable where its steps are logged: played as logged, whatever the start', () => {
    const { kept } = serverRedraft(owingBank(), honest);
    for (const kind of ['new', 'terror', 'replay']) expect(redraftStart(kind, [...kept, sale], CLS)).toBe('asLogged');
    // A CONTINUE's start re-drafts her first too: its first action hers, played as logged, the server's own steps.
    expect(redraftStart('continue', [...kept, sale], CLS)).toBe('asLogged');
    // Behind another action: no start's re-draft (its screen is the page's whole screen).
    expect(redraftStart('terror', [sale, ...kept], CLS)).toBe('unplayable');
    // Another hero's re-draft (another device's camp) is none of hers: her start's rules as before.
    expect(redraftStart('new', kept, 'amazon')).toBe('asThePage');
    expect(redraftStart('terror', kept, 'amazon')).toBe('unplayable');
    expect(loggedRedraft(kept, CLS)).toBe(true);
    expect(loggedRedraft([sale], CLS)).toBe(false);
  });

  it("plays the logged steps through the page's start as the server applied them, and the run starts from the hero they made", () => {
    const start = owingBank();
    const server = serverRedraft(start, honest);
    const kinds = new Set(server.kept.map((a) => (JSON.parse(a.key) as { kind: string }).kind));
    // The honest player rerolled, skipped, banished and picked: every step but Done is among them.
    for (const kind of ['redraftOpen', 'redraftPick', 'redraftReroll', 'redraftSkip', 'redraftBanish']) expect(kinds).toContain(kind);
    const seeds = [...server.kept, sale];
    const { page, started } = replayPage(structuredClone(start), seeds);
    const refused = vi.fn();
    const restore = redraftAsLogged(page, rules, refused, null);
    page.startAt(kitFor(CLS), { kind: 'new', difficulty: 'hell' });
    restore();
    expect(refused).not.toHaveBeenCalled();
    expect(started).toEqual(['hell']);
    expect(page.state).toBe('camp');
    // Her bank as the server holds it, every pick and its slot, and nothing owed that had room.
    expect(bank(page.save)).toBe(bank(server.save));
    expect(stableJson(page.save.heroes)).toBe(stableJson(server.save.heroes));
    // Its steps taken out of the run's actions, the sale after them left for the run to press.
    expect(seeds).toEqual([sale]);
    // The page's own redraftKept back once the start is in.
    expect(Object.prototype.hasOwnProperty.call(page, 'redraftKept')).toBe(false);
  });

  it("plays a hero's start re-draft whatever hero the replay's page last had selected (HOR-9536: a player's Warlock, parted at its act's first tick)", () => {
    const start = owingBank();
    const server = serverRedraft(start, honest);
    // The replay's page starts on its default hero (the Sorceress); the run's hero is another: the page's own camp had hers selected.
    const { page, started } = replayPage(structuredClone(start), [...server.kept]);
    page.kit = kitFor('amazon');
    const refused = vi.fn();
    const restore = redraftAsLogged(page, rules, refused, null, CLS);
    page.startAt(kitFor(CLS), { kind: 'new', difficulty: 'hell' });
    restore();
    expect(refused).not.toHaveBeenCalled();
    expect(started).toEqual(['hell']);
    expect(stableJson(page.save.heroes)).toBe(stableJson(server.save.heroes));
    expect(bank(page.save)).toBe(bank(server.save));
  });

  it('starts from the hand the server held as the ticket was taken, a re-draft opened before it: never deals its own', () => {
    const start = owingBank();
    const server = serverRedraft(start, honest, 1000, true);
    expect(server.held).toBeTruthy();
    // Held: the same hero as the server's, byte for byte.
    const { page } = replayPage(structuredClone(start), [...server.kept]);
    const refused = vi.fn();
    const restore = redraftAsLogged(page, rules, refused, server.held);
    page.startAt(kitFor(CLS), { kind: 'new', difficulty: 'hell' });
    restore();
    expect(refused).not.toHaveBeenCalled();
    expect(stableJson(page.save.heroes)).toBe(stableJson(server.save.heroes));
    // Its first logged step a card, not her re-draft opened: the page sent none, taking up the held hand.
    expect((JSON.parse(server.kept[0].key) as { kind: string }).kind).not.toBe('redraftOpen');
    // Not told it (a job with no hand held), the log can't make it: said so, never played from a hand of its own.
    const blind = replayPage(structuredClone(start), [...server.kept]);
    const why = vi.fn();
    const again = redraftAsLogged(blind.page, rules, why, null);
    blind.page.startAt(kitFor(CLS), { kind: 'new', difficulty: 'hell' });
    again();
    expect(why.mock.calls[0][0]).toContain('not her re-draft opened');
    expect(blind.started).toEqual([]);
  });

  it("refuses steps that aren't the run's first actions one after another: the page's re-draft screen is its whole screen", () => {
    const start = owingBank();
    const server = serverRedraft(start, honest);
    for (const seeds of [[sale, ...server.kept], [server.kept[0], sale, ...server.kept.slice(1)]]) {
      const save = structuredClone(start);
      expect(playLoggedRedraft(save, CLS, [...seeds], rules)).toMatchObject({ ok: false });
    }
    // Honest: taken from the front, the run's later actions left in order.
    const seeds = [...server.kept, sale, server.kept[0]];
    expect(playLoggedRedraft(structuredClone(start), CLS, seeds, rules)).toMatchObject({ ok: true });
    expect(seeds).toEqual([sale, server.kept[0]]);
  });

  it('makes the hero the server applied, never the one a forged claim says: a build the steps never made is refused', () => {
    const start = owingBank();
    const server = serverRedraft(start, honest);
    // The build her batches would claim had she picked otherwise (her page's copy forged, the server's steps honest).
    const forged = serverRedraft(start, other);
    expect(bank(forged.save)).not.toBe(bank(server.save));
    const { page, started } = replayPage(structuredClone(start), [...server.kept]);
    const restore = redraftAsLogged(page, rules, () => {}, null);
    page.startAt(kitFor(CLS), { kind: 'new', difficulty: 'hell' });
    restore();
    expect(started).toEqual(['hell']);
    expect(bank(page.save)).toBe(bank(server.save));
    expect(bank(page.save)).not.toBe(bank(forged.save));
  });

  it('a step whose key was changed from what the server applied makes another hero: the honest claim would part', () => {
    const start = owingBank();
    const server = serverRedraft(start, honest);
    const at = server.kept.findIndex((a) => (JSON.parse(a.key) as { kind: string; index?: number }).kind === 'redraftPick');
    const body = JSON.parse(server.kept[at].key) as { index: number };
    const tampered = server.kept.map((a, i) => (i === at ? { ...a, key: stableJson({ ...body, index: body.index === 0 ? 1 : 0 }) } : a));
    const save = structuredClone(start);
    const played = playLoggedRedraft(save, CLS, tampered, rules);
    if (played.ok) expect(bank(save)).not.toBe(bank(server.save));
    else expect(played.why).toMatch(/refused|still open/);
  });

  it('is said unplayable where the log can\'t make it: opened before the run\'s actions, or cut off still open; the run never starts', () => {
    const start = owingBank();
    const { kept } = serverRedraft(start, honest);
    // Each with whether it's a dodge (ReplayVerdict.redraftDodge): left open, or another action among its steps, which no
    // honest page logs; a first step with no open and none held is the log's gap, not one.
    for (const [seeds, why, dodge, held] of [
      [kept.slice(1), /first logged step is redraft\w+, not her re-draft opened/, undefined, null],
      [kept.slice(0, -1), /end with her re-draft still open/, true, null],
      [[kept[0], sale, ...kept.slice(1)], /another action among its logged steps/, true, null],
      // A ticket before the server noted the hand it held: never played from one of its own.
      [kept, /ticket came before the server noted/, undefined, undefined],
    ] as const) {
      const { page, started } = replayPage(structuredClone(start), [...seeds]);
      const refused = vi.fn();
      const restore = redraftAsLogged(page, rules, refused, held);
      page.startAt(kitFor(CLS), { kind: 'new', difficulty: 'hell' });
      restore();
      expect(refused).toHaveBeenCalledTimes(1);
      expect(refused.mock.calls[0][0]).toMatch(why);
      expect(refused.mock.calls[0][1]).toBe(dodge);
      expect(started).toEqual([]);
    }
  });

  it('a start that owes nothing starts at once, the stand-in in place', () => {
    const start = owingBank();
    const server = serverRedraft(start, honest);
    // Drafted already: her bank owes nothing, as a page's re-draft before its ticket leaves her.
    const { page, started } = replayPage(structuredClone(server.save), []);
    const restore = redraftAsLogged(page, rules, () => {}, null);
    page.startAt(kitFor(CLS), { kind: 'new', difficulty: 'hell' });
    restore();
    expect(started).toEqual(['hell']);
  });
});
