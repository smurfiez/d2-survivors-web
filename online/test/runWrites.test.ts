// What a run may write in a save (HOR-7484): another class's records never, an empty list or record where none was
// (an older build's game may send one) as nothing; and a verdict from a build that doesn't take a reading of what she
// reached says nothing of it.
import { describe, expect, it } from 'vitest';
import { judge, type ReplayVerdict, type RunClaims } from '../src/replayJob.ts';

type Op = { path: string[]; value?: unknown };
const { writeFault, diffSave, forbidden, ruleFault, runFault, bodyFault, dropMoved, marksOf, pandemoniumGained } = (await import('../../src/game/online/runPatch.ts' as string)) as {
  writeFault(before: unknown, after: unknown, ops: Op[], cls: string): string | null;
  diffSave(before: unknown, after: unknown, cls?: string): Op[];
  forbidden(op: Op, cls: string): string | null;
  ruleFault(before: unknown, after: unknown, cls: string): string | null;
  runFault(start: unknown, after: unknown, run: { kind: string; acts: number; started?: number }): string | null;
  bodyFault(before: unknown, after: unknown, cls: string): string | null;
  dropMoved(before: unknown, after: unknown, cls: string): string[];
  marksOf(save: unknown, cls: string): string[];
  pandemoniumGained(before: unknown, after: unknown): { code: string; id: string }[];
};
const { serverRules } = (await import('../../src/game/online/serverRules.ts' as string)) as {
  serverRules: {
    runWriteFault(before: unknown, after: unknown, cls: string): string | null;
    heroXp(save: unknown, cls: string): number;
    heroFault(save: unknown, cls: string): string | null;
    useTables(itemStats: unknown, hirelings?: unknown): void;
  };
};
const { hirelingsTable } = await import('./bindings.ts');

const CLS = 'sorceress';
/** A start stamp inside the Christmas event (HOR-9118): a present may come back in its run. */
const CHRISTMAS_EVE = Date.UTC(2026, 11, 24, 12);

describe("a run's writes", () => {
  it("names another class's record written, and passes one that means what it did", () => {
    const before = { terror: { [CLS]: { open: 1 } }, inventoryByClass: { [CLS]: [] } };
    const forged = { ...before, terror: { ...before.terror, barbarian: { open: 500 } } };
    expect(writeFault(before, forged, [{ path: ['terror', 'barbarian', 'open'], value: 500 }], CLS)).toBe('terror.barbarian');
    // An older build's empty grid for another class, which the diff no longer sends: nothing.
    const empty = { ...before, inventoryByClass: { ...before.inventoryByClass, amazon: [] } };
    expect(writeFault(before, empty, [{ path: ['inventoryByClass', 'amazon'], value: [] }], CLS)).toBeNull();
    // Her own, whatever it is.
    const own = { ...before, terror: { [CLS]: { open: 2 } } };
    expect(writeFault(before, own, [{ path: ['terror', CLS, 'open'], value: 2 }], CLS)).toBeNull();
  });

  it("leaves out of the diff an empty list where another class's record had none", () => {
    expect(diffSave({ inventoryByClass: {} }, { inventoryByClass: { amazon: [] } }, CLS)).toEqual([]);
  });
});

describe('a verdict without a reading', () => {
  const verdict: ReplayVerdict = { v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, reach: { level: 5 }, ticks: 900, seconds: 1, bootSeconds: 1, maxRssMB: 1 };
  const claims: RunClaims = { upTo: 1, items: [], gold: 0, xp: 0, reach: { level: 5, modPoints: 0, quests: 0 }, died: null, tail: false };

  it("proves a run whose replay's build takes no reading of Skill Modifier points or Cain's quests", () => {
    expect(judge(verdict, claims).kind).toBe('proven');
  });

  it('refuses one claiming more than a reading the replay took', () => {
    expect(judge({ ...verdict, reach: { level: 5, modPoints: 0 } }, { ...claims, reach: { level: 5, modPoints: 10 } })).toMatchObject({ kind: 'refused', why: 'modPoints 10 claimed, 0 replayed' });
  });
});

describe("a Horadric Codex's drop (HOR-7684)", () => {
  const verdict: ReplayVerdict = { v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 3000, seconds: 1, bootSeconds: 1, maxRssMB: 1 };
  const claims: RunClaims = { upTo: 1, items: [], gold: 0, xp: 0, died: null, tail: false, codexes: [1500] };

  it("proves a claimed drop the replay had too, within a second's ticks", () => {
    expect(judge({ ...verdict, codexes: [1490] }, claims).kind).toBe('proven');
    expect(judge({ ...verdict, codexes: [] }, { ...claims, codexes: [] }).kind).toBe('proven');
  });

  it('refuses a drop the replay never had, and two claimed for its one', () => {
    expect(judge({ ...verdict, codexes: [] }, claims)).toMatchObject({ kind: 'refused', tick: 1500, why: 'a Horadric Codex the replay never dropped' });
    expect(judge({ ...verdict, codexes: [400] }, claims)).toMatchObject({ kind: 'refused' });
    expect(judge({ ...verdict, codexes: [1500] }, { ...claims, codexes: [1500, 1500] })).toMatchObject({ kind: 'refused' });
  });

  it('says nothing of a verdict from a build before it', () => {
    expect(judge(verdict, claims).kind).toBe('proven');
  });
});

describe("a win's proof (HOR-7484)", () => {
  const verdict: ReplayVerdict = { v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 3000, seconds: 1, bootSeconds: 1, maxRssMB: 1 };
  const claims: RunClaims = { upTo: 1, items: [], gold: 0, xp: 0, died: null, tail: false, lastBosses: [2900], won: true };

  it("proves a win whose last boss fell in the replay too, within a second's ticks", () => {
    expect(judge({ ...verdict, lastBosses: [2899], end: 'won', endTick: 3000 }, claims).kind).toBe('proven');
    // Its replay called no end (the portal past the turns it plays): its boss's fall proves it.
    expect(judge({ ...verdict, lastBosses: [2901] }, claims).kind).toBe('proven');
  });

  it("refuses a last boss's fall the replay never had, and a win the replay ended otherwise", () => {
    expect(judge({ ...verdict, lastBosses: [] }, claims)).toMatchObject({ kind: 'refused', why: "a last boss's fall the replay never had" });
    expect(judge({ ...verdict, lastBosses: [1000] }, claims)).toMatchObject({ kind: 'refused' });
    expect(judge({ ...verdict, lastBosses: [2900], end: 'quit', endTick: 2950 }, claims)).toMatchObject({ kind: 'refused', why: 'a win the replay ended as quit' });
  });

  it("says nothing of a verdict from a build before it", () => {
    expect(judge(verdict, claims).kind).toBe('proven');
  });
});

// ——— What a run may write (HOR-7598): an allowlist, each place with its rule ———

/** A save's own fields a test sets; the rest a fresh save's, empty. */
const saveOf = (fields: Record<string, unknown> = {}) => ({ version: 16, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {}, ...fields });
/** A save after `change`, a copy of `before`. */
const after = (before: Record<string, unknown>, change: (s: any) => void): any => {
  const s = structuredClone(before);
  change(s);
  return s;
};
/** The first fault of a batch that makes `before` into `now`: the places, then each rule, as runs.ts checks them. */
const fault = (before: unknown, now: unknown) => writeFault(before, now, diffSave(before, now, CLS), CLS) ?? serverRules.runWriteFault(before, now, CLS);
const gear = (id: string, base: string, type: string, extra: Record<string, unknown> = {}) => ({ id, base, type, rarity: 'normal', name: base, level: 1, mods: [], ...extra });
const charm = (id: string, name: string, at: { x: number; y: number }) => ({ id, base: 'Small Charm', type: 'charm', rarity: 'unique', name, level: 1, mods: [], at });
/** A saved run of hers in act `act` (resume.ts SavedRun), at `level`. */
const savedRun = (act = 1, level = 1, xp = 0) => ({ version: 1, cls: CLS, difficulty: 'normal', act, time: 0, run: { xp, level, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } });

describe('what a run may write (HOR-7598)', () => {
  it('refuses every place a run never writes, and passes the ones it does', () => {
    for (const path of [['pandemoniumDone2'], ['waypointFound'], ['searchAsked', CLS], ['redraftsRepaired'], ['lifeOut'], ['gen']]) expect(forbidden({ path, value: 1 }, CLS)).not.toBeNull();
    for (const path of [['gold'], ['cursor', 'item'], ['pandemonium', 'pk1'], ['light', 'shards'], ['heroes', CLS, 'run'], ['terror', CLS, 'offers'], ['cain', 'quests', CLS, 'N2'], ['stashTabs', 'shared1']]) expect(forbidden({ path, value: 1 }, CLS)).toBeNull();
    expect(forbidden({ path: ['lives', CLS, 'x'], value: 1 }, CLS)).toBe(`lives.${CLS}`);
    expect(forbidden({ path: ['lives', CLS] }, CLS)).toBeNull();
    // The class's craft (HOR-8625): a burial takes it out (meta.ts buryHero), and nothing else of it is a batch's.
    expect(forbidden({ path: ['crafts', CLS] }, CLS)).toBeNull();
    expect(forbidden({ path: ['crafts'] }, CLS)).toBeNull();
    expect(forbidden({ path: ['crafts', CLS, 'claimed'], value: 'x' }, CLS)).toBe(`crafts.${CLS}`);
    expect(forbidden({ path: ['crafts', CLS], value: { seed: 1, magicFind: 0, steps: [] } }, CLS)).toBe(`crafts.${CLS}`);
    expect(forbidden({ path: ['crafts', 'paladin'] }, CLS)).toBe('crafts.paladin');
  });

  it("writes none of the seen notes the copy alone holds, and still takes her camp note out as a burial does (HOR-7748)", () => {
    // The camp writes its notes on the copy alone (the Dark Wanderer named, the waypoint found, her one-hero note): the
    // server's save may lack them, and a batch re-based on it (`differs`, run.ts) wrote them, which no run may: refused.
    const before = saveOf({ oneHeroNote: { [CLS]: true } });
    const now = after(before, (s) => {
      s.wandererNamed = true;
      s.waypointFound = true;
      s.freshStartOffered = true;
      s.oneHeroNote.paladin = true;
      s.gold = 5;
    });
    const ops = diffSave(before, now, CLS);
    expect(ops.map((op) => op.path.join('.'))).toEqual(['gold']);
    expect(fault(before, now)).toBeNull();
    // Her own taken out (meta.ts buryHero): a run's to send, as before.
    const buried = after(before, (s) => delete s.oneHeroNote[CLS]);
    expect(diffSave(before, buried, CLS)).toEqual([{ path: ['oneHeroNote', CLS] }]);
    expect(fault(before, buried)).toBeNull();
  });

  it("the waves' mark: set once to { deep: 0 } as Hell's Baal opens her tiers, and never otherwise (HOR-7707)", () => {
    const both = (before: unknown, now: unknown) => fault(before, now) ?? ruleFault(before, now, CLS);
    const before = saveOf({});
    expect(both(before, after(before, (s) => (s.wavesRestart = { deep: 0 })))).toBeNull();
    expect(both(before, after(before, (s) => (s.wavesRestart = { deep: 40 })))).toBe('wavesRestart');
    const marked = saveOf({ wavesRestart: { deep: 0 } });
    expect(both(marked, after(marked, (s) => (s.wavesRestart = { deep: 12 })))).toBe('wavesRestart');
    expect(both(marked, after(marked, (s) => delete s.wavesRestart))).toBe('wavesRestart');
  });

  it('refuses her own glow (runPatch.ts looked it up at the top of the save, and passed it)', () => {
    const before = saveOf({ heroes: { [CLS]: { run: savedRun() } } });
    expect(fault(before, after(before, (s) => (s.heroes[CLS].glow = true)))).toBe(`heroes.${CLS}.glow`);
    // A burial takes it with her.
    const glowing = saveOf({ heroes: { [CLS]: { glow: true, run: savedRun() } } });
    expect(fault(glowing, after(glowing, (s) => delete s.heroes[CLS]))).toBeNull();
  });

  it("refuses Akara's potions raised and her free re-drafts given back; passes them taken, and a burial", () => {
    const before = saveOf({ heroes: { [CLS]: { run: savedRun() } }, beltBought: { [CLS]: ['hp1', 'hp1'] }, resets: { [CLS]: ['nightmare'] } });
    expect(ruleFault(before, after(before, (s) => s.beltBought[CLS].push('rvl'), ), CLS)).toBe(`beltBought.${CLS}`);
    expect(ruleFault(before, after(before, (s) => (s.beltBought[CLS] = [])), CLS)).toBeNull();
    expect(ruleFault(before, after(before, (s) => delete s.resets), CLS)).toBe(`resets.${CLS}`);
    expect(ruleFault(before, after(before, (s) => s.resets[CLS].push('hell')), CLS)).toBeNull();
    expect(ruleFault(before, after(before, (s) => (delete s.resets, delete s.heroes[CLS])), CLS)).toBeNull();
  });

  it('opens the hire list no further than the act past the one her saved run reached', () => {
    const before = saveOf({ heroes: { [CLS]: { run: savedRun(2) } } });
    expect(ruleFault(before, after(before, (s) => (s.hireOpen = 5)), CLS)).toBe('hireOpen');
    expect(ruleFault(before, after(before, (s) => (s.hireOpen = 4)), CLS)).toBe('hireOpen');
    // Act III reached, her saved run of it not yet written (a batch as the act loads).
    expect(ruleFault(before, after(before, (s) => (s.hireOpen = 3)), CLS)).toBeNull();
    expect(ruleFault(before, after(before, (s) => ((s.heroes[CLS].run.act = 4), (s.hireOpen = 5))), CLS)).toBeNull();
  });

  it('makes no retired copy, changes none, and plays out only the one playing out', () => {
    const copy = { kept: savedRun(5, 40), reached: {}, why: 'restart' };
    const before = saveOf({ retired: { [CLS]: [copy, { run: savedRun(2, 10), reached: {}, why: 'migration', playOut: true }] } });
    // A level-99 copy made, or one changed, for Akara to swap in.
    expect(ruleFault(before, after(before, (s) => s.retired[CLS].push({ kept: savedRun(5, 99), reached: {}, why: 'swap' })), CLS)).toBe(`retired.${CLS}`);
    expect(ruleFault(before, after(before, (s) => (s.retired[CLS][0].kept.run.level = 99)), CLS)).toBe(`retired.${CLS}`);
    expect(ruleFault(before, after(before, (s) => (s.retired[CLS][1].playOut = undefined, s.retired[CLS][0].playOut = true)), CLS)).not.toBeNull();
    // Her play-out: her saved run moves on, then she goes, with nothing of her left.
    expect(ruleFault(before, after(before, (s) => (s.retired[CLS][1].run = savedRun(3, 12))), CLS)).toBeNull();
    expect(ruleFault(before, after(before, (s) => s.retired[CLS].pop()), CLS)).toBeNull();
    expect(ruleFault(before, after(before, (s) => s.retired[CLS].shift()), CLS)).toBe(`retired.${CLS}`);
  });

  it("counts every copy of her in her experience and her build's faults", () => {
    const hero = saveOf({ heroes: { [CLS]: { run: savedRun(1, 10, 100) } } });
    const copies = saveOf({ ...hero, retired: { [CLS]: [{ run: savedRun(2, 20, 100), reached: {}, why: 'migration', playOut: true }] } });
    expect(serverRules.heroXp(copies, CLS)).toBeGreaterThan(serverRules.heroXp(hero, CLS));
    // The play-out's experience counts against the cap as hers does.
    const played = after(copies, (s) => (s.retired[CLS][0].run.run.xp += 5000));
    expect(serverRules.heroXp(played, CLS) - serverRules.heroXp(copies, CLS)).toBe(5000);
    // A retired copy's build no play gives (another class's skill), which Akara would swap in.
    const build = { level: 2, skills: [{ id: 'whirlwind', level: 1 }], passives: {}, trees: [0, 0, 0], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, banished: [], history: [] };
    expect(serverRules.heroFault(after(copies, (s) => (s.retired[CLS][0].run.build = build)), CLS)).toMatch(/whirlwind/);
    expect(serverRules.heroFault(after(copies, (s) => (s.retired[CLS][0].run.build = { ...build, skills: [] })), CLS)).toBeNull();
  });

  // HOR-8930: a Terror death takes a tenth of a level from a level-99 hero's bank (terror.ts tierLost), and the game
  // fills her bar again at the next run's start with nothing played (experience.ts gainExperience: a 99 holds a full
  // bar). Counted as earned, that tenth (586,560) was refused at a 0-tick batch ("586560 experience in 0.0 minutes"),
  // and every retry failed the same way. A 99 is counted at a full bar, as the game holds her.
  it('counts a level-99 hero at a full bar, as the game holds her (HOR-8930)', () => {
    const full = 5_865_600; // xpForLevel(99)
    const fell = saveOf({ heroes: { [CLS]: { kept: savedRun(5, 99, full - 586_560) } } });
    const started = after(fell, (s) => (s.heroes[CLS].run = savedRun(5, 99, full)));
    expect(serverRules.heroXp(started, CLS) - serverRules.heroXp(fell, CLS)).toBe(0);
    // Below 99 every point still counts.
    const low = saveOf({ heroes: { [CLS]: { kept: savedRun(5, 98, 1000) } } });
    expect(serverRules.heroXp(after(low, (s) => (s.heroes[CLS].run = savedRun(5, 98, 6000))), CLS) - serverRules.heroXp(low, CLS)).toBe(5000);
  });

  it("takes Pandemonium's keys and organs only as a set spent on an offer it opens", () => {
    const keys = { pk1: ['k1'], pk2: ['k2'], pk3: ['k3'] };
    const organs = { mbr: ['o1'], dhn: ['o2'], bey: ['o3'] };
    const offer = (act: number, extra: Record<string, unknown> = {}) => ({ tier: 3, act, affixes: [], ...extra });
    const before = saveOf({ pandemonium: { ...keys, ...organs }, terror: { [CLS]: { open: 3, best: 2, cleared: 2, offers: [offer(0), offer(1), offer(2)] } } });
    // An Uber level set ahead, no key spent; a key taken out alone; the levels opened changed alone.
    expect(ruleFault(before, after(before, (s) => (s.terror[CLS].offers[0] = offer(0, { uber: 'matron', keys: ['k1', 'k2', 'k3'] }))), CLS)).toBe(`terror.${CLS}.offers`);
    expect(ruleFault(before, after(before, (s) => (s.terror[CLS].offers[0] = offer(0, { finale: true, organs: ['o1', 'o2', 'o3'] }))), CLS)).toBe(`terror.${CLS}.offers`);
    expect(ruleFault(before, after(before, (s) => delete s.pandemonium.pk1), CLS)).toBe('pandemonium');
    expect(ruleFault(before, after(before, (s) => (s.pandemoniumDone = ['matron'])), CLS)).toBe('pandemoniumDone');
    // Taken as the game takes it (cowLevel.ts takeOffer): the offer holds the set spent.
    const taken = after(before, (s) => {
      s.terror[CLS].offers[1] = offer(1, { uber: 'sands', keys: ['k1', 'k2', 'k3'] });
      s.terror[CLS].playing = 1;
      for (const code of ['pk1', 'pk2', 'pk3']) delete s.pandemonium[code];
      s.pandemoniumDone = ['sands'];
    });
    expect(ruleFault(before, taken, CLS)).toBeNull();
    // Played and lost, the offer it was moves to the open tier, the same level and keys.
    expect(ruleFault(taken, after(taken, (s) => (s.terror[CLS].offers[1].tier = 2)), CLS)).toBeNull();
    const finale = after(before, (s) => {
      s.terror[CLS].offers[2] = offer(4, { finale: true, organs: ['o1', 'o2', 'o3'] });
      for (const code of ['mbr', 'dhn', 'bey']) delete s.pandemonium[code];
    });
    expect(ruleFault(before, finale, CLS)).toBeNull();
  });

  it('finds a key or an organ in a Terror tier alone, each counted as found', () => {
    const start = saveOf();
    const found = after(start, (s) => (s.pandemonium = { pk1: ['dropaaaaaaaaaaaa'], bey: ['eyeaaaaaaaaaaaaa'] }));
    expect(runFault(start, found, { kind: 'run', acts: 3 })).toBe('pandemonium');
    expect(runFault(start, found, { kind: 'continue', acts: 3 })).toBe('pandemonium');
    expect(runFault(start, found, { kind: 'terror', acts: 1 })).toBeNull();
    expect(pandemoniumGained(start, found)).toEqual([{ code: 'pk1', id: 'dropaaaaaaaaaaaa' }, { code: 'bey', id: 'eyeaaaaaaaaaaaaa' }]);
    expect(marksOf(found, CLS)).toEqual(['pk1:dropaaaaaaaaaaaa', 'bey:eyeaaaaaaaaaaaaa']);
  });

  it('finds a Worldstone Shard an act at most, and never loses one', () => {
    const start = saveOf({ light: { shards: 2 } });
    expect(runFault(start, after(start, (s) => (s.light.shards = 10)), { kind: 'run', acts: 1 })).toBe('light.shards');
    expect(runFault(start, after(start, (s) => (s.light.shards = 4)), { kind: 'run', acts: 2 })).toBeNull();
    expect(ruleFault(start, after(start, (s) => (s.light.shards = 1)), CLS)).toBe('light.shards');
    expect(ruleFault(start, after(start, (s) => (s.light.wings = true)), CLS)).toBe('light.wings');
    const ten = saveOf({ light: { shards: 10 } });
    expect(ruleFault(ten, after(ten, (s) => ((s.light.wings = true), (s.light.worn = { [CLS]: true }))), CLS)).toBeNull();
    expect(ruleFault(ten, after(ten, (s) => ((s.light.wings = true), (s.light.worn = { amazon: true }))), CLS)).toBe('light.worn.amazon');
  });

  it('takes a stolen present back from Krampus once a run at most, and never loses one (HOR-9088)', () => {
    const start = saveOf({});
    const one = after(start, (s) => (s.christmas = { presents: 1 }));
    expect(fault(start, one)).toBeNull();
    expect(runFault(start, one, { kind: 'run', acts: 5, started: CHRISTMAS_EVE })).toBeNull();
    expect(runFault(start, after(start, (s) => (s.christmas = { presents: 2 })), { kind: 'run', acts: 5, started: CHRISTMAS_EVE })).toBe('christmas.presents');
    const five = saveOf({ christmas: { presents: 5 } });
    expect(fault(five, after(five, (s) => (s.christmas.presents = 6)))).toBeNull();
    expect(ruleFault(five, after(five, (s) => (s.christmas.presents = 4)), CLS)).toBe('christmas.presents');
    expect(ruleFault(five, after(five, (s) => delete s.christmas), CLS)).toBe('christmas.presents');
  });

  it('takes a present only in a run the server started inside the event, by its UTC day: a saved run CONTINUEd outside it brings no Krampus (HOR-9118)', () => {
    const start = saveOf({ christmas: { presents: 3 } });
    const four = after(start, (s) => (s.christmas.presents = 4));
    for (const kind of ['run', 'continue', 'terror']) {
      expect(runFault(start, four, { kind, acts: 1, started: Date.UTC(2026, 11, 6, 0, 0) })).toBeNull();
      expect(runFault(start, four, { kind, acts: 1, started: Date.UTC(2027, 0, 1, 23, 59) })).toBeNull();
      expect(runFault(start, four, { kind, acts: 1, started: Date.UTC(2026, 11, 5, 23, 59) })).toBe('christmas.presents');
      expect(runFault(start, four, { kind, acts: 1, started: Date.UTC(2027, 0, 2, 0, 0) })).toBe('christmas.presents');
      expect(runFault(start, four, { kind, acts: 1, started: Date.UTC(2027, 6, 14) })).toBe('christmas.presents');
      // With no stamp, none.
      expect(runFault(start, four, { kind, acts: 1 })).toBe('christmas.presents');
    }
    // A run outside it that takes none is no fault.
    expect(runFault(start, after(start, (s) => (s.gold = 5)), { kind: 'run', acts: 1, started: Date.UTC(2027, 6, 14) })).toBeNull();
  });

  it("never takes the Christmas tree's present a day nor moves its day: the camp's (HOR-9090)", () => {
    const save = saveOf({});
    expect(fault(save, after(save, (s) => (s.christmasGift = 20811)))).not.toBeNull();
    const given = saveOf({ christmasGift: 20811 });
    expect(fault(given, after(given, (s) => delete s.christmasGift))).not.toBeNull();
    expect(fault(given, after(given, (s) => (s.gold += 1)))).toBeNull();
  });

  it("never marks Krampus's Horns given nor takes the mark back: the tree's (HOR-9089)", () => {
    const eleven = saveOf({ christmas: { presents: 11 } });
    expect(fault(eleven, after(eleven, (s) => (s.christmas.presents = 12)))).toBeNull();
    expect(ruleFault(eleven, after(eleven, (s) => (s.christmas = { presents: 12, given: true })), CLS)).toBe('christmas.given');
    const given = saveOf({ christmas: { presents: 12, given: true } });
    expect(fault(given, after(given, (s) => (s.gold += 1)))).toBeNull();
    expect(ruleFault(given, after(given, (s) => delete s.christmas.given), CLS)).toBe('christmas.given');
  });

  it("moves Cain's quests on only, but for a burial's gifts given back and a Token's choices", () => {
    const before = saveOf({ heroes: { [CLS]: { run: savedRun() } }, cain: { freed: CLS, quests: { [CLS]: { N2: 'u', N3: 's', N6: '2', M2: 'g' } } } });
    // A Malus used flipped back to owed, for Cain to hand over a new one.
    expect(fault(before, after(before, (s) => (s.cain.quests[CLS].N2 = 'o')))).toBe(`cain.quests.${CLS}.N2`);
    expect(fault(before, after(before, (s) => (s.cain.quests[CLS].N3 = 'v')))).toBe(`cain.quests.${CLS}.N3`);
    expect(fault(before, after(before, (s) => (s.cain.freed = 'amazon')))).toBe('cain.freed');
    expect(fault(before, after(before, (s) => (s.cain.quests[CLS].N4 = 'o')))).toBeNull();
    // A Token of Absolution read (M2 is the Token's): her Book's and Tome's choices go back to owed.
    const token = after(before, (s) => Object.assign(s.cain.quests[CLS], { M2: 'u', N3: 'o', N6: 'g' }));
    expect(fault(before, token)).toBeNull();
    // A Hardcore burial: a gift she carried unread goes back to Cain.
    const buried = after(before, (s) => ((s.cain.quests[CLS].M2 = 'o'), delete s.heroes[CLS]));
    expect(fault(before, buried)).toBeNull();
  });

  it("keeps her hireling's picks the camp's and Blood Raven's Rogue for a hero with none", () => {
    const before = saveOf({ mercs: { [CLS]: { active: 'rogue', hired: { rogue: { name: 3, picks: ['fireArrow', 'innerSight'] } } } } });
    expect(fault(before, after(before, (s) => (s.mercs[CLS].hired.rogue.picks = ['coldArrow', 'innerSight'])))).toBe(`mercs.${CLS}.hired.rogue.picks`);
    expect(fault(before, after(before, (s) => (s.mercs[CLS].freeRogue = true)))).toBe(`mercs.${CLS}.freeRogue`);
    const none = saveOf();
    expect(fault(none, after(none, (s) => (s.mercs = { [CLS]: { hired: {}, freeRogue: true } })))).toBeNull();
  });

  it('calls the Clone only for a Stone of Jordan sold in the batch', () => {
    const soj = { id: 'sojaaaaaaaaaaaaa', base: 'Ring', type: 'ring', rarity: 'unique', name: 'The Stone of Jordan', level: 29, mods: [] };
    const before = saveOf({ terror: { [CLS]: { open: 1, best: 0, cleared: 0, offers: [] } } });
    expect(fault(before, after(before, (s) => (s.clones = { [CLS]: { soj: 'sojaaaaaaaaaaaaa' } })))).toBe(`clones.${CLS}`);
    // AUTO SELL's sale of one in the run (Game.ts autoSell): onto Charsi's page, counted, and the Clone called.
    const sold = after(before, (s) => Object.assign(s, { sold: [{ item: soj, cls: CLS }], sojSold: [soj.id], clones: { [CLS]: { soj: soj.id } } }));
    expect(fault(before, sold)).toBeNull();
    // A ring of another name sold calls none.
    const ring = { ...soj, name: 'Nagelring' };
    expect(fault(before, after(before, (s) => Object.assign(s, { sold: [{ item: ring, cls: CLS }], sojSold: [ring.id], clones: { [CLS]: { soj: ring.id } } })))).toBe(`clones.${CLS}`);
  });

  // AUTO SELL in a Terror tier (HOR-7710): the Stone sold, then a page's worth of big gear before the next batch (30 s
  // of a farm, or batches merged on a flaky line). Charsi's Buy Back page keeps one page (meta.ts setSold), the Stone
  // fell off it, and the Clone it called was refused as no Stone sold: the run ended.
  it('calls the Clone for a Stone sold and pushed off the Buy Back page in the same batch (HOR-7710)', async () => {
    const { soldOff } = (await import('../../src/game/meta.ts' as string)) as { soldOff(save: unknown, cls: string, item: unknown): number };
    const { sojSold } = (await import('../../src/game/clone.ts' as string)) as { sojSold(save: unknown, cls: string, item: unknown): unknown };
    const soj = { id: 'sojbbbbbbbbbbbbb', base: 'Ring', type: 'ring', rarity: 'unique', name: 'The Stone of Jordan', level: 29, mods: [] };
    const before = saveOf({ terror: { [CLS]: { open: 1, best: 0, cleared: 0, offers: [] } } });
    const both = (a: unknown, b: unknown) => fault(a, b) ?? ruleFault(a, b, CLS);
    const now = after(before, (s) => {
      soldOff(s, CLS, { ...soj });
      sojSold(s, CLS, soj);
      for (let i = 0; i < 20; i++) soldOff(s, CLS, gear(`plate${String(i).padStart(2, '0')}aaaaaaaaaa`, 'Full Plate Mail', 'body'));
    });
    expect(now.clones[CLS].soj).toBe(soj.id);
    expect(now.sold.some((x: { item: { id: string } }) => x.item.id === soj.id)).toBe(false);
    expect(both(before, now)).toBeNull();
    // A Stone never counted sold calls none, as before.
    expect(both(before, after(before, (s) => (s.clones = { [CLS]: { soj: soj.id } })))).toBe(`clones.${CLS}`);
  });

  it('lays her items out where the game puts them', () => {
    const before = saveOf({ inventoryByClass: { [CLS]: [gear('swordaaaaaaaaaaa', 'Short Sword', 'weapon', { at: { x: 0, y: 0 } }), gear('capaaaaaaaaaaaaa', 'Cap', 'head', { at: { x: 3, y: 0 } })] } });
    // A weapon in the shield's slot, a two-handed staff beside a shield.
    expect(fault(before, after(before, (s) => (s.equippedByClass[CLS] = { shield: gear('swordaaaaaaaaaaa', 'Short Sword', 'weapon') }, s.inventoryByClass[CLS].shift())))).toMatch(/^equippedByClass\.sorceress/);
    const staff = gear('staffaaaaaaaaaaa', 'Long Staff', 'weapon');
    const buckler = gear('buckleraaaaaaaaa', 'Buckler', 'shield');
    const worn = saveOf({ equippedByClass: { [CLS]: { weapon: staff } }, inventoryByClass: { [CLS]: [{ ...buckler, at: { x: 0, y: 0 } }] } });
    expect(fault(worn, after(worn, (s) => ((s.equippedByClass[CLS].shield = buckler), (s.inventoryByClass[CLS] = []))))).toMatch(/both hands/);
    // Two items on the same cells.
    expect(fault(before, after(before, (s) => (s.inventoryByClass[CLS][1].at = { x: 0, y: 1 })))).toMatch(/^inventoryByClass\.sorceress \(cells\)/);
    // A second Torch in her charms.
    const charms = saveOf({ charmsByClass: { [CLS]: [charm('torch1aaaaaaaaaa', 'Hellfire Torch', { x: 0, y: 0 })] } });
    expect(fault(charms, after(charms, (s) => s.charmsByClass[CLS].push(charm('torch2aaaaaaaaaa', 'Hellfire Torch', { x: 1, y: 0 }))))).toMatch(/^charmsByClass\.sorceress/);
    // A move the game makes: the cap from her bag onto her head.
    expect(fault(before, after(before, (s) => ((s.equippedByClass[CLS] = { head: gear('capaaaaaaaaaaaaa', 'Cap', 'head') }), s.inventoryByClass[CLS].pop())))).toBeNull();
  });

  it.skipIf(!hirelingsTable())("lays her hireling's gear on his doll alone", () => {
    serverRules.useTables(null, hirelingsTable());
    try {
      const helm = gear('helmaaaaaaaaaaaa', 'Cap', 'head');
      const before = saveOf({ mercs: { [CLS]: { active: 'rogue', hired: { rogue: { name: 3, picks: ['fireArrow', 'innerSight'] } } } }, inventoryByClass: { [CLS]: [{ ...helm, at: { x: 0, y: 0 } }] } });
      expect(fault(before, after(before, (s) => ((s.mercs[CLS].hired.rogue.worn = { weapon: helm }), (s.inventoryByClass[CLS] = []))))).toMatch(/^mercs\.sorceress .*in his weapon/);
      expect(fault(before, after(before, (s) => ((s.mercs[CLS].hired.rogue.worn = { head: helm }), (s.inventoryByClass[CLS] = []))))).toBeNull();
    } finally {
      serverRules.useTables(null, null);
    }
  });

  it("keeps a Hardcore hero's gear on her: taken off and kept elsewhere is refused, and dies with her", () => {
    const sword = gear('hcswordaaaaaaaaa', 'Short Sword', 'weapon');
    const ring = gear('hcringaaaaaaaaaa', 'Ring', 'ring', { at: { x: 0, y: 0 } });
    const before = saveOf({ mode: 'hc', heroes: { [CLS]: { run: savedRun() } }, equippedByClass: { [CLS]: { weapon: sword } }, inventoryByClass: { [CLS]: [ring] } });
    const stashed = after(before, (s) => {
      s.stashTabs.shared1 = [{ ...s.equippedByClass[CLS].weapon, at: { x: 0, y: 0 } }, { ...s.inventoryByClass[CLS][0], at: { x: 2, y: 0 } }];
      s.equippedByClass[CLS] = {};
      s.inventoryByClass[CLS] = [];
    });
    expect(bodyFault(before, stashed, CLS)).toBe(sword.id);
    // A death batch that did: what it took off her goes with her.
    const dying = structuredClone(stashed);
    expect(dropMoved(before, dying, CLS).sort()).toEqual([ring.id, sword.id].sort());
    expect(dying.stashTabs.shared1).toEqual([]);
    // What play does with it: worn, dropped, used.
    expect(bodyFault(before, after(before, (s) => ((s.equippedByClass[CLS].ring1 = s.inventoryByClass[CLS][0]), (s.inventoryByClass[CLS] = []))), CLS)).toBeNull();
    expect(bodyFault(before, after(before, (s) => (s.inventoryByClass[CLS] = [])), CLS)).toBeNull();
  });
});

describe('what the replay must hold (HOR-7598)', () => {
  const verdict: ReplayVerdict = { v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 900, seconds: 1, bootSeconds: 1, maxRssMB: 1 };
  const claims: RunClaims = { upTo: 1, items: [], gold: 0, xp: 0, died: null, tail: false };

  it('refuses a key, the Clone or the Moo Moo Farm claimed that the replay never held', () => {
    for (const mark of ['pk1:forgedaaaaaaaaa', 'clone:sojaaaaaaaaaaaaa', 'cow:12:3']) {
      expect(judge({ ...verdict, marks: ['pk2:other'] }, { ...claims, marks: [mark] })).toMatchObject({ kind: 'refused', why: `${mark} claimed, never replayed` });
    }
  });

  it('proves one the replay held, and says nothing where its build took no reading', () => {
    expect(judge({ ...verdict, marks: ['pk1:keyaaaaaaaaaaaaa'] }, { ...claims, marks: ['pk1:keyaaaaaaaaaaaaa'] }).kind).toBe('proven');
    expect(judge(verdict, { ...claims, marks: ['pk1:keyaaaaaaaaaaaaa'] }).kind).toBe('proven');
  });
});
