// Akara's stats-only reset (HOR-8314, a suggestion on Discord, the owner's yes, 19 Nov): every stat point the hero placed comes back to spend,
// on her bank and her saved run, Lam Esen's Tomes back to Cain; her skills, passives, trees, levels and Books stay. At
// the re-draft's price (meta.ts chargeReset): its free resets, then its rising gold, one count for both.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { AGAIN_RESET, akaraLines, NO_STATS, STATS_BACK, STATS_DONE, STATS_TOMES, type AkaraFacts } from '../src/game/akaraMenu.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { bankHero, keepRun, keptHero, loadSave, pointsOver, resetHero, resetHeroStats, resetPrice, savedRun, spendCampPoints, statsToReset, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { placedPoints, resetStats, restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { apply, type SaveAction } from '../src/game/saveActions.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { beforeRedraft, keepBuild } from '../src/game/buildKept.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, ATTRIBUTES, newBuild, openChest, rollChoices, spendPoints, statPoints, type Build } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const CLS: ClassName = 'sorceress';

/** A run's host without Pixi, as tests/akaraPoints.test.ts has it. */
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

/** `host`'s hero `levels` levels on, a card at random each, a chest now and then. */
function level(host: RunHost, levels: number) {
  const { world, build } = host;
  for (let i = 0; i < levels; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
    // Her banked points placed as she goes, on each attribute in turn, as a player's "+" would.
    spendPoints(build, world.player, ATTRIBUTES[i % ATTRIBUTES.length], build.unspent ?? 0);
  }
}

/** Her bank at level 60 and her saved run on from it at 64, a Lam Esen's Tome read for Vitality and a Book for a tree. */
function heroWithRun(): Save {
  seedRandom(8314);
  const host = fakeHost(CLS);
  level(host, 59);
  host.world.time = 1800;
  const bank: SavedRun = JSON.parse(JSON.stringify(takeSnapshot(host)));
  level(host, 4);
  const run: SavedRun = { ...JSON.parse(JSON.stringify(takeSnapshot(host))), difficulty: 'nightmare', act: 3 };
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' }, gold: 100_000 };
  bankHero(save, bank);
  keepRun(save, run);
  save.cain = { freed: CLS, quests: { [CLS]: { N3: 'v', N6: '2', M3: 'g' } } };
  return save;
}

/** What a re-draft takes back and this reset must keep: everything of the build but its stat points. */
const kept = (hero: SavedRun) => {
  const { attributes: _, unspent: __, history, ...build } = hero.build;
  return { level: hero.run.level, redraft: hero.run.redraft, build, history: history.filter((step) => !step.startsWith('attribute:') && !step.startsWith('point:') && step !== 'bank') };
};

beforeEach(() => localStorage.clear());

describe("Akara's stats-only reset (HOR-8314)", () => {
  test('gives back every stat point placed, on her bank and her saved run, her skills, passives and trees untouched', () => {
    const save = heroWithRun();
    const before = { bank: keptHero(save, CLS)!, run: savedRun(save, CLS)! };
    for (const hero of Object.values(before)) {
      expect(placedPoints(hero)).toBeGreaterThanOrEqual(10);
      expect(hero.build.skills.length).toBeGreaterThan(0);
    }
    expect(resetHeroStats(save, CLS)).toBe('free');
    const after = { bank: keptHero(save, CLS)!, run: savedRun(save, CLS)! };
    for (const key of ['bank', 'run'] as const) {
      const [was, now] = [before[key], after[key]];
      // The same hero but her points: skills, passives, trees, level, owed picks, the history's other steps.
      expect(kept(now)).toEqual(kept(was));
      // Every point placed comes back unspent, none lost and none made.
      expect(placedPoints(now)).toBe(0);
      expect(now.build.unspent ?? 0).toBe((was.build.unspent ?? 0) + placedPoints(was));
      expect(statPoints(now.build)).toBe(statPoints(was.build));
      // Her attributes lose exactly what she placed on each (Charsi's ranks stay: none here, so they're at 0).
      for (const a of ATTRIBUTES) expect(now.build.attributes[a]).toBe(0);
    }
    // Lam Esen's Tome read goes back to Cain, owed; the Book's tree stays chosen; a Tome given and unread stays given.
    expect(save.cain!.quests![CLS]).toEqual({ N3: 'o', N6: '2', M3: 'g' });
  });

  test('CONTINUE plays her saved run with the points to spend, and the camp places them', async () => {
    const save = heroWithRun();
    resetHeroStats(save, CLS);
    const unspent = savedRun(save, CLS)!.build.unspent!;
    expect(unspent).toBeGreaterThan(5);
    expect(spendCampPoints(save, CLS, 'vitality', 5)).toBe(5);
    const host = fakeHost(CLS);
    await restoreRun(host, savedRun(save, CLS)!);
    expect(host.build.attributes.vitality).toBe(5);
    expect(host.build.unspent).toBe(unspent - 5);
    expect(host.build.skills.map((s) => s.id)).toEqual(savedRun(save, CLS)!.build.skills.map((s) => s.id));
  });

  test("costs what the re-draft costs: a free one she has left, then the re-draft's gold, one rising count for both", () => {
    const save = heroWithRun();
    // Hell open: Nightmare's and Hell's free resets.
    expect(resetHeroStats(save, CLS)).toBe('free');
    expect(save.resets?.[CLS]).toEqual(['nightmare']);
    spendCampPoints(save, CLS, 'energy', 5);
    expect(resetHeroStats(save, CLS)).toBe('free');
    expect(save.resets?.[CLS]).toEqual(['nightmare', 'hell']);
    spendCampPoints(save, CLS, 'energy', 5);
    const gold = save.gold;
    expect(resetPrice(save, CLS)).toBe(1000);
    expect(resetHeroStats(save, CLS)).toBe('paid');
    expect(save.gold).toBe(gold - 1000);
    // The re-draft's next price counts it.
    expect(resetPrice(save, CLS)).toBe(2000);
    expect(resetHero(save, CLS)).toBe('paid');
    expect(save.gold).toBe(gold - 3000);
    expect(resetPrice(save, CLS)).toBe(3000);
  });

  test('refused, nothing changed: with nothing to give back, with too little gold, with no bank', () => {
    const save = heroWithRun();
    resetHeroStats(save, CLS);
    // Nothing placed and no Tome read since: nothing to give back, and nothing taken for it.
    expect(statsToReset(save, CLS)).toBe(false);
    const nothing = apply(save, { kind: 'akaraStats', cls: CLS, seed: 1 });
    expect(nothing).toMatchObject({ ok: false, error: 'nothing' });
    expect(nothing.save).toBe(save);
    // A point placed, her free resets gone and her gold short.
    spendCampPoints(save, CLS, 'strength', 1);
    save.resets = { [CLS]: ['nightmare', 'hell'] };
    save.gold = 999;
    const short = structuredClone(save);
    expect(apply(save, { kind: 'akaraStats', cls: CLS, seed: 2 })).toMatchObject({ ok: false, error: 'gold' });
    expect(save).toEqual(short);
    expect(resetHeroStats(save, CLS)).toBeNull();
    expect(save).toEqual(short);
    // Before her first Baal: no bank, nothing offered.
    expect(apply(loadSave('amazon'), { kind: 'akaraStats', cls: 'amazon', seed: 3 })).toMatchObject({ ok: false, error: 'nothing' });
  });

  test('an honest reset through the action: the save the rule makes, its answer saying the price', () => {
    const save = heroWithRun();
    const direct = structuredClone(save);
    // The rule: the reset, and the build she had kept for Akara's restore (HOR-7957, buildKept.ts).
    const before = beforeRedraft(direct, CLS)!;
    expect(resetHeroStats(direct, CLS)).toBe('free');
    keepBuild(direct, CLS, before);
    const r = apply(save, { kind: 'akaraStats', cls: CLS, seed: 4 });
    expect(r.ok && r.done.reset).toBe('free');
    expect(r.save).toEqual(direct);
  });

  test("an edited hero's points over D2's come back only as far as a legit hero's, and for nothing", () => {
    const save = heroWithRun();
    const bank = keptHero(save, CLS)!;
    // A hundred more attribute cards than any level gives: 500 points over.
    bank.build.history.push(...Array.from({ length: 100 }, () => 'attribute:strength'));
    bank.build.attributes.strength += 500;
    expect(pointsOver(save, CLS)).toBe(true);
    const legit = statPoints(resetStats(keptHero(save, CLS)!, { points: 0 }).build);
    expect(legit).toBe(0);
    expect(resetHeroStats(save, CLS)).toBe('free');
    // Her free resets kept, as the re-draft keeps them for an older build's points.
    expect(save.resets?.[CLS]).toBeUndefined();
    expect(pointsOver(save, CLS)).toBe(false);
    expect(statPoints(keptHero(save, CLS)!.build)).toBeLessThan(statPoints(bank.build));
  });

  test('a forged body asking for more points carries no more: the server reads only its class', () => {
    const forged = { kind: 'akaraStats', cls: CLS, points: 9999, unspent: 9999, attribute: 'strength' };
    expect(readAction(forged)).toEqual({ kind: 'akaraStats', cls: CLS });
    expect(readAction({ kind: 'akaraStats', cls: 'paladin-and-more' })).toBeNull();
    const save = heroWithRun();
    const placed = placedPoints(keptHero(save, CLS)!);
    const unspent = keptHero(save, CLS)!.build.unspent ?? 0;
    const r = apply(save, { ...(readAction(forged) as object), seed: 5 } as SaveAction);
    expect(r.ok).toBe(true);
    expect(keptHero(r.save, CLS)!.build.unspent).toBe(unspent + placed);
  });
});

describe("Akara's menu line for it (HOR-8314)", () => {
  const korean = new Translator([ko as Record<string, string>]);
  const facts = (over: Partial<AkaraFacts> = {}): AkaraFacts => ({
    name: 'Sorceress',
    level: 60,
    bank: { level: 60, redraft: 0, waiting: false },
    free: true,
    price: 1000,
    affordable: true,
    rise: { step: 1000, cap: 20_000 },
    stats: { any: true, tomes: false },
    saved: null,
    glows: false,
    retired: [],
    ...over,
  });
  const stats = (f: AkaraFacts, armed: Parameters<typeof akaraLines>[2] = null) => akaraLines(f, 'main', armed).find((l) => l.key === 'stats');

  test('beside the re-draft, before the start over: what it keeps, what comes back and its price', () => {
    const lines = akaraLines(facts(), 'main', null);
    expect(lines.map((l) => l.key)).toEqual(['reset', 'stats', 'restart']);
    expect(stats(facts())).toEqual({
      key: 'stats',
      label: 'Reset your stats',
      notes: [
        { text: 'Keeps your skills and level 60 · free', color: 'grey' },
        { text: STATS_BACK, color: 'grey' },
      ],
      disabled: false,
    });
    expect(stats(facts({ free: false, price: 3000, stats: { any: true, tomes: true } }))!.notes).toEqual([
      { text: 'Keeps your skills and level 60 · 3,000 gold', color: 'grey' },
      { text: STATS_BACK, color: 'grey' },
      { text: STATS_TOMES, color: 'grey' },
      { text: 'Each paid reset or re-draft costs 1,000 more, up to 20,000 gold', color: 'grey' },
    ]);
  });

  test('asks a second click, greys with nothing to give back or too little gold, and is absent before her first Baal', () => {
    expect(stats(facts(), 'stats')!.notes).toEqual([{ text: AGAIN_RESET, color: 'red' }]);
    expect(stats(facts({ stats: { any: false, tomes: false } }))).toMatchObject({ disabled: true, notes: [{ text: NO_STATS, color: 'grey' }] });
    expect(stats(facts({ free: false, affordable: false }))!.disabled).toBe(true);
    expect(stats(facts({ bank: null }))).toBeUndefined();
    expect(stats(facts({ stats: undefined }))).toBeUndefined();
  });

  test('every line of it reads in Korean', () => {
    const shown = [
      ...akaraLines(facts({ free: false, price: 3000, stats: { any: true, tomes: true } }), 'main', null),
      ...akaraLines(facts(), 'main', null),
      ...akaraLines(facts({ stats: { any: false, tomes: false } }), 'main', null),
    ].filter((l) => l.key === 'stats');
    const texts = [...shown.flatMap((l) => [l.label, ...l.notes.map((n) => n.text)]), STATS_DONE];
    for (const text of texts) expect(korean.translate(text), text).not.toBe(text);
  });
});
