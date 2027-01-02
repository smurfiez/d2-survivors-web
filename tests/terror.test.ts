// The Terror tiers, part 1 (HOR-558; HOR-531's spec, docs/design/2026-10-17-terror-tiers.md). Hell's Baal opens tier 1
// for the class and keeps its hero for them; the campfire offers three acts at the tier open; a tier run is one act at
// monster level 85 + the tier (monlvl.txt's rows past 99); its boss's death opens the next tier with new offers (NEXT
// TIER), and the best tier is the score. Death costs the offer, rolled anew; a run left other than by Save and Exit counts
// as one. The save and its codes carry it all, read as strictly as the stash (HOR-405). Charsi's gamble follows the best
// tier's monster level, up to 99.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { experienceLevel, xpForLevel } from '../src/game/experience.ts';
import { gambleLevel, bankHero, dropRun, keepRun, loadSave, readSaveCode, saveCode, savedRun, keptHero, writeSave, type Save } from '../src/game/meta.ts';
import { levelRatio, monLvl, MONLVL_TOP } from '../src/game/monlvl.ts';
import { readSavedRun, readSnapshot, type SavedRun } from '../src/game/resume.ts';
import {
  beginTier,
  bestTier,
  bestTierLine,
  freshTierHero,
  openTerror,
  readTerrorRecord,
  rollOffers,
  settleTiers,
  terrorGambleLevel,
  terrorOf,
  tierBossLevel,
  tierCleared,
  tierExitNote,
  tierItemLevel,
  tierLeft,
  tierLevel,
  tierLost,
  TIER_DEATH_XP,
  tierResumed,
  tierRun,
  tierScale,
  tierStart,
  TERROR_OFFERS,
  type TerrorRecord,
} from '../src/game/terror.ts';
import { validAffixes } from '../src/game/terrorAffixes.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
const stored = () => JSON.parse(localStorage.getItem(KEY)!);

/** A save as this version writes it, with `changes`. */
const current = (changes: Partial<Save> = {}): Save => ({
  version: 27,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

/** The hero Hell's Baal kept for `cls` (a level-1 one does: the rules are the same), and a save with the tiers open. */
function opened(cls: ClassName = 'sorceress', changes: Partial<Save> = {}) {
  const save = current({ unlocked: { [cls]: 'hell' }, ...changes });
  const hero = freshTierHero(cls);
  bankHero(save, hero);
  openTerror(save, cls);
  return { save, hero };
}

const acts = (record: TerrorRecord) => record.offers.map((o) => o.act);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe('the unlock', () => {
  test("Hell's Baal opens tier 1 for the class, with three offers of different acts, and keeps its hero for the tiers", () => {
    seedRandom(1);
    const save = current({ unlocked: { sorceress: 'hell' } });
    expect(terrorOf(save, 'sorceress')).toBeNull();
    const hero = freshTierHero('sorceress');
    bankHero(save, hero);
    expect(keptHero(save, 'sorceress')).toBe(hero);
    expect(openTerror(save, 'sorceress')).toBe(true);
    const record = terrorOf(save, 'sorceress')!;
    expect(record.open).toBe(1);
    expect(record.best).toBe(0);
    expect(record.offers).toHaveLength(TERROR_OFFERS);
    expect(new Set(acts(record)).size).toBe(TERROR_OFFERS);
    // Each with tier 1's one affix (HOR-548).
    for (const offer of record.offers) expect(offer).toEqual({ tier: 1, act: offer.act, affixes: [expect.any(String)] });
    // A second kill opens nothing new, and another class has none.
    expect(openTerror(save, 'sorceress')).toBe(false);
    expect(terrorOf(save, 'amazon')).toBeNull();
  });

  test("the kept hero is Hell's Baal's, read as strictly as the hero for Nightmare or Hell", () => {
    const hero = freshTierHero('sorceress');
    expect(readSnapshot(clone(hero), 'sorceress', 'terror', true)).toEqual(hero);
    // Not one of Nightmare's Baal, one with a tier of its own, or one with a key the game never writes.
    expect(readSnapshot({ ...clone(hero), difficulty: 'nightmare' }, 'sorceress', 'terror', true)).toBeNull();
    expect(readSnapshot({ ...clone(hero), run: { ...hero.run, continuedAt: 0, pastBaal: 1, terror: 3 } }, 'sorceress', 'terror', true)).toBeNull();
    expect(readSnapshot({ ...clone(hero), extra: 1 }, 'sorceress', 'terror', true)).toBeNull();
  });
});

describe('offers and rerolls', () => {
  test('three offers, each a different act, at the tier', () => {
    for (let seed = 0; seed < 20; seed++) {
      seedRandom(seed);
      const offers = rollOffers(4);
      // The Moo Moo Farm's (HOR-551) stands apart: the acts are each their own.
      const acts = offers.filter((o) => !o.cow).map((o) => o.act);
      expect(new Set(acts).size).toBe(acts.length);
      expect(offers.filter((o) => o.cow).length).toBeLessThanOrEqual(1);
      for (const offer of offers) {
        expect(offer.tier).toBe(4);
        expect(offer.act).toBeGreaterThanOrEqual(0);
        expect(offer.act).toBeLessThan(5);
        expect(validAffixes(offer.affixes, 4)).toBe(true);
      }
    }
  });

  test("a death costs the kept hero D2's Hell penalty, 10% of her level's experience, never a level", () => {
    const { save } = opened();
    const hero = keptHero(save, 'sorceress')!;
    hero.run.level = 90;
    hero.run.xp = xpForLevel(90) * 0.5;
    beginTier(save, 'sorceress', 0);
    tierLost(save, 'sorceress');
    expect(TIER_DEATH_XP).toBe(0.1);
    expect(hero.run.xp).toBeCloseTo(xpForLevel(90) * 0.4, 6);
    for (let death = 0; death < 5; death++) {
      beginTier(save, 'sorceress', 0);
      tierLost(save, 'sorceress');
    }
    expect(hero.run.xp).toBe(0);
    expect(hero.run.level).toBe(90);
  });

  test('offers change only once one is lost: a death drops the tier back one (never below 1), its three offers rolled anew (HOR-2240)', () => {
    for (let seed = 0; seed < 10; seed++) {
      seedRandom(seed);
      const { save } = opened();
      const before = clone(terrorOf(save, 'sorceress')!.offers);
      expect(beginTier(save, 'sorceress', 1)).toEqual(before[1]);
      expect(terrorOf(save, 'sorceress')!.playing).toBe(1);
      // Played but not lost: nothing changes.
      expect(terrorOf(save, 'sorceress')!.offers).toEqual(before);
      tierLost(save, 'sorceress');
      const after = terrorOf(save, 'sorceress')!;
      expect(after.playing).toBeUndefined();
      // Tier 1 stays tier 1; its three offers are new ones.
      expect(after.open).toBe(1);
      expect(after.offers).toHaveLength(3);
      for (const offer of after.offers) expect(validAffixes(offer.affixes, 1)).toBe(true);
      expect(after.best).toBe(0);
    }
    // Higher up, the tier drops one, at its offers' tier; the best never falls.
    seedRandom(3);
    const { save } = opened();
    for (let tier = 1; tier <= 6; tier++) tierCleared(save, 'sorceress', tier);
    beginTier(save, 'sorceress', 0);
    tierLost(save, 'sorceress');
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 6, best: 6 });
    expect(terrorOf(save, 'sorceress')!.offers.every((o) => o.tier === 6)).toBe(true);
  });

  test('a tier begun while another is under way (its saved run replaced) loses that one first: a tier death', () => {
    seedRandom(2);
    const { save } = opened();
    for (let tier = 1; tier <= 3; tier++) tierCleared(save, 'sorceress', tier);
    beginTier(save, 'sorceress', 0);
    tierLeft(save, 'sorceress');
    beginTier(save, 'sorceress', 2);
    const record = terrorOf(save, 'sorceress')!;
    expect(record.playing).toBe(2);
    expect(record.left).toBeUndefined();
    expect(record.open).toBe(3);
  });

  test('no offer past the three, and none without the tiers open', () => {
    const { save } = opened();
    expect(beginTier(save, 'sorceress', 3)).toBeNull();
    expect(beginTier(save, 'amazon', 0)).toBeNull();
  });
});

describe('monster levels per tier, past 99', () => {
  test("every area at 85 + the tier, past D2's 99 from tier 15", () => {
    expect(tierLevel(1)).toBe(86);
    expect(tierLevel(14)).toBe(99);
    expect(tierLevel(24)).toBe(109);
    expect(tierRun(7)).toEqual({ tier: 7, level: 92, affixes: [] });
    expect(tierRun(7, ['strong', 'fire', 'healing'])).toEqual({ tier: 7, level: 92, affixes: ['strong', 'fire', 'healing'] });
  });

  test("monlvl.txt's real rows 100-109 (1.14d), Hell's L-HP, L-DM and L-XP and the others'", () => {
    // monlvl.txt rows 100 and 109, L-HP(H), L-DM(H), L-XP(H); and Normal's and Nightmare's row 109.
    expect([monLvl('hell', 'hp', 100), monLvl('hell', 'damage', 100), monLvl('hell', 'xp', 100)]).toEqual([7907, 113, 71580]);
    expect([monLvl('hell', 'hp', 109), monLvl('hell', 'damage', 109), monLvl('hell', 'xp', 109)]).toEqual([8942, 124, 83811]);
    expect([monLvl('normal', 'hp', 109), monLvl('nightmare', 'hp', 109)]).toEqual([1137, 3016]);
    // The spec's table: tier 1 and tier 10.
    expect([monLvl('hell', 'hp', 86), monLvl('hell', 'damage', 86), monLvl('hell', 'xp', 86)]).toEqual([6297, 98, 52554]);
    expect([monLvl('hell', 'hp', 95), monLvl('hell', 'damage', 95), monLvl('hell', 'xp', 95)]).toEqual([7332, 107, 64785]);
    expect(MONLVL_TOP).toBe(109);
  });

  test("past 109, each level adds rows 100-109's mean step (row 110's sentinel is skipped)", () => {
    expect(monLvl('hell', 'hp', 110)).toBe(8942 + 115);
    expect(monLvl('hell', 'xp', 119)).toBe(83811 + 1359 * 10);
    expect(monLvl('hell', 'damage', 119)).toBeCloseTo(124 + 13, 6);
    // It keeps climbing, never the sentinel's 10,000 / 130 / 160,000 jump.
    for (let level = 100; level < 200; level++) expect(monLvl('hell', 'hp', level + 1)).toBeGreaterThan(monLvl('hell', 'hp', level));
    expect(monLvl('hell', 'xp', 110)).toBeLessThan(160000);
  });

  test("a monster's life, damage and experience climb by monlvl's ratio from its own level to the tier's", () => {
    // Act I's Hell monsters (level 67) at tier 1: the spec's x1.53 life and x1.29 damage; Act V's (85) x1.02.
    const actI = tierScale(67, tierLevel(1));
    expect(actI.life).toBeCloseTo(6297 / 4112, 6);
    expect(actI.life).toBeCloseTo(1.53, 2);
    expect(actI.damage).toBeCloseTo(98 / 76, 6);
    expect(tierScale(85, tierLevel(1)).life).toBeCloseTo(1.02, 2);
    expect(levelRatio('hell', 'hp', 85, 109)).toBeCloseTo(8942 / 6182, 6);
    // Each tier past the first adds about 2% life.
    expect(tierScale(85, tierLevel(10)).life / tierScale(85, tierLevel(9)).life).toBeCloseTo(1.016, 2);
  });

  test("every act boss at the tier's + 3, uncapped; drops at the tier's level up to 99", () => {
    // Andariel (Hell's 75) and Baal (99) alike (HOR-872).
    expect(tierBossLevel(1)).toBe(89);
    expect(tierBossLevel(11)).toBe(99);
    expect(tierBossLevel(12)).toBe(100);
    expect(tierBossLevel(30)).toBe(118);
    expect(tierItemLevel(tierLevel(5))).toBe(90);
    expect(tierItemLevel(tierLevel(40))).toBe(99);
  });

  test("a kill's experience goes by the tier's level, an elite's 2 or 3 above, the act boss's by his", () => {
    const world = { difficulty: 'hell', pastBaal: 1, terror: tierRun(6), act: 2, time: 100, actStart: 0 } as unknown as World;
    const enemy = (rank: Enemy['rank'], hardLevel = 80) => ({ rank, type: { hardLevel, level: 30 }, leader: null }) as unknown as Enemy;
    expect(experienceLevel(world, enemy('normal'))).toBe(91);
    expect(experienceLevel(world, enemy('champion'))).toBe(93);
    expect(experienceLevel(world, enemy('boss'))).toBe(94);
    expect(experienceLevel(world, enemy('actBoss', 88))).toBe(94);
  });
});

describe('a tier run', () => {
  test("starts as the kept hero into the offer's act: a continued Hell run with its tier, which a saved run keeps", () => {
    seedRandom(4);
    const { save, hero } = opened();
    const offer = terrorOf(save, 'sorceress')!.offers[2];
    const start = tierStart({ ...hero, time: 1800 }, offer, 2);
    expect(start).toMatchObject({ difficulty: 'hell', act: offer.act + 1, time: 1800, hero: { revives: 2 } });
    expect(start.run).toMatchObject({ terror: 1, continuedAt: 1800, pastBaal: 1 });
    // As the run saves it at its act's start (resume.ts readSavedRun), and the hero is left as she was.
    expect(readSavedRun(clone({ ...start, hero: { revives: 0 } }), 'sorceress')).toMatchObject({ run: { terror: 1 } });
    expect(hero.run.terror).toBeUndefined();
    // A tier only on a continued run, and a whole number from 1.
    expect(readSavedRun({ ...clone(start), run: { ...start.run, continuedAt: undefined, pastBaal: undefined } }, 'sorceress')).toBeNull();
    expect(readSavedRun({ ...clone(start), run: { ...start.run, terror: 0 } }, 'sorceress')).toBeNull();
    expect(readSavedRun({ ...clone(start), run: { ...start.run, terror: 1.5 } }, 'sorceress')).toBeNull();
  });
});

describe('NEXT TIER and the score', () => {
  test('clearing the tier open opens the next, with three new offers at it; the best is the score', () => {
    seedRandom(6);
    const { save } = opened();
    beginTier(save, 'sorceress', 0);
    expect(tierCleared(save, 'sorceress', 1)).toEqual({ best: 1, open: 2 });
    let record = terrorOf(save, 'sorceress')!;
    expect(record.playing).toBeUndefined();
    expect(record.offers.every((o) => o.tier === 2)).toBe(true);
    expect(new Set(acts(record)).size).toBe(3);
    for (let tier = 2; tier <= 20; tier++) tierCleared(save, 'sorceress', tier);
    record = terrorOf(save, 'sorceress')!;
    expect(record).toMatchObject({ open: 21, best: 20 });
    expect(bestTier(save, 'sorceress')).toBe(20);
    // A death on the next drops the tier open back one (HOR-2240), never the best.
    beginTier(save, 'sorceress', 1);
    tierLost(save, 'sorceress');
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 20, best: 20 });
    // An easier tier cleared (a saved run of one) takes nothing back.
    expect(tierCleared(save, 'sorceress', 5)).toEqual({ best: 20, open: 20 });
  });

  test('the score as the campfire and the end screens say it', () => {
    expect(bestTierLine(0)).toBe('No tier cleared yet');
    expect(bestTierLine(7)).toBe('Best tier: 7');
    expect(bestTier(current(), 'sorceress')).toBe(0);
  });
});

describe('a tier run left any way waits for CONTINUE (HOR-2242)', () => {
  /** A save with `cls`'s tier run under way on offer 1, its saved run as it would be at its act's start. */
  function underway(left: boolean) {
    seedRandom(8);
    const { save, hero } = opened();
    const offer = beginTier(save, 'sorceress', 1)!;
    keepRun(save, { ...tierStart(hero, offer, 0), hero: { revives: 0 } });
    if (left) tierLeft(save, 'sorceress');
    return { save, hero, before: clone(terrorOf(save, 'sorceress')!.offers) };
  }

  test('left by Save and Exit, it waits for CONTINUE, which puts it under way again', () => {
    const { save, before } = underway(true);
    expect(settleTiers(save)).toBe(false);
    expect(savedRun(save, 'sorceress')?.run.terror).toBe(1);
    expect(terrorOf(save, 'sorceress')).toMatchObject({ playing: 1, left: true, offers: before });
    tierResumed(save, 'sorceress');
    expect(terrorOf(save, 'sorceress')!.left).toBeUndefined();
    // And its tab killed after that, it still waits for CONTINUE.
    expect(settleTiers(save)).toBe(false);
    expect(savedRun(save, 'sorceress')?.run.terror).toBe(1);
  });

  test('left any other way (the tab killed, a crash), it is kept as Save and Exit keeps it: no xp lost, the offer the same', () => {
    const { save, before, hero } = underway(false);
    const xp = keptHero(save, 'sorceress')!.run.xp;
    expect(settleTiers(save)).toBe(false);
    const record = terrorOf(save, 'sorceress')!;
    expect(record.playing).toBe(1);
    expect(record.offers).toEqual(before);
    expect(savedRun(save, 'sorceress')?.run.terror).toBe(1);
    expect(keptHero(save, 'sorceress')!.run.xp).toBe(xp);
    expect(hero.run.level).toBe(savedRun(save, 'sorceress')!.run.level);
  });

  test('gone before its act came in (nothing saved yet), it costs nothing: the offer stays', () => {
    const { save, before } = underway(true);
    dropRun(save, 'sorceress');
    const xp = keptHero(save, 'sorceress')!.run.xp;
    expect(settleTiers(save)).toBe(true);
    const record = terrorOf(save, 'sorceress')!;
    expect(record.playing).toBeUndefined();
    expect(record.offers).toEqual(before);
    expect(keptHero(save, 'sorceress')!.run.xp).toBe(xp);
    // Settled once.
    expect(settleTiers(save)).toBe(false);
  });

  test("another class's saved run, not a tier's, is left alone", () => {
    const { save } = underway(false);
    const other = { ...freshTierHero('amazon'), act: 2, difficulty: 'normal' as const };
    keepRun(save, other as SavedRun);
    settleTiers(save);
    expect(savedRun(save, 'amazon')).toBe(other);
  });

  test("the Esc menu's line says only what CONTINUE does", () => {
    expect(tierExitNote(7, 88)).toBe('CONTINUE starts Terror tier 7 over, at level 88.');
  });
});

describe('the save and its codes', () => {
  test('a stored save keeps the tiers and their hero as they are, and a tier run saved to CONTINUE', () => {
    seedRandom(10);
    const { save, hero } = opened();
    tierCleared(save, 'sorceress', 1);
    const offer = beginTier(save, 'sorceress', 2)!;
    keepRun(save, { ...tierStart(hero, offer, 0), hero: { revives: 0 } });
    tierLeft(save, 'sorceress');
    writeSave(save);
    const loaded = loadSave('sorceress');
    expect(loaded.terror).toEqual(save.terror);
    expect(keptHero(loaded, 'sorceress')).toEqual(hero);
    expect(savedRun(loaded, 'sorceress')?.run.terror).toBe(2);
    expect(stored().version).toBe(27);
  });

  test('a save code carries them to another browser, and back again the same', async () => {
    seedRandom(11);
    // A waves build's save (HOR-3097): its code leaves the ladders' own marks out, and they come back marked.
    const { save } = opened('necromancer', { wavesRestart: { deep: 0 } });
    tierCleared(save, 'necromancer', 1);
    tierCleared(save, 'necromancer', 2);
    const read = await readSaveCode(await saveCode(save));
    expect(read).toEqual({ save });
    const again = (await readSaveCode(await saveCode((read as { save: Save }).save))) as { save: Save };
    expect(again.save).toEqual(save);
    expect(bestTier(again.save, 'necromancer')).toBe(2);
  });

  test('a hostile code is refused: every field checked, nothing it adds kept', async () => {
    seedRandom(12);
    const { save } = opened();
    const record = terrorOf(save, 'sorceress')!;
    const offers = record.offers;
    const bad: unknown[] = [
      [],
      'tiers',
      { sorceress: null },
      { wizard: record },
      { sorceress: { ...record, open: 0 } },
      { sorceress: { ...record, open: 1.5 } },
      { sorceress: { ...record, open: 1e9 } },
      { sorceress: { ...record, best: -1 } },
      { sorceress: { ...record, offers: offers.slice(0, 2) } },
      { sorceress: { ...record, offers: [...offers, offers[0]] } },
      { sorceress: { ...record, offers: [offers[0], offers[0], offers[2]] } },
      { sorceress: { ...record, offers: [{ ...offers[0], tier: 2 }, offers[1], offers[2]] } },
      { sorceress: { ...record, offers: [{ ...offers[0], act: 5 }, offers[1], offers[2]] } },
      // Affixes tier 1 couldn't roll (HOR-548): none, two, an unknown one, an aura before tier 4, not a list.
      { sorceress: { ...record, offers: [{ ...offers[0], affixes: [] }, offers[1], offers[2]] } },
      { sorceress: { ...record, offers: [{ ...offers[0], affixes: ['strong', 'fast'] }, offers[1], offers[2]] } },
      { sorceress: { ...record, offers: [{ ...offers[0], affixes: ['wobbly'] }, offers[1], offers[2]] } },
      { sorceress: { ...record, offers: [{ ...offers[0], affixes: ['might'] }, offers[1], offers[2]] } },
      { sorceress: { ...record, offers: [{ ...offers[0], affixes: 'strong' }, offers[1], offers[2]] } },
      { sorceress: { ...record, offers: [{ ...offers[0], pay: 9 }, offers[1], offers[2]] } },
      { sorceress: { ...record, playing: 3 } },
      { sorceress: { ...record, left: true } },
      { sorceress: { ...record, playing: 0, left: 'yes' } },
      { sorceress: { ...record, score: 99 } },
      JSON.parse(`{"sorceress": ${JSON.stringify(record).replace('{', '{"__proto__": {"best": 9},')}}`),
    ];
    for (const terror of bad) {
      const code = await saveCode({ ...save, terror } as unknown as Save);
      expect(await readSaveCode(code), JSON.stringify(terror)).toEqual({ error: NOT_A_SAVE });
    }
    // A version 7 code (from before the tiers) holds none.
    expect(await readSaveCode(await saveCode({ ...save, version: 7 }))).toEqual({ error: NOT_A_SAVE });
    // The tiers' hero without the tiers open, and a saved tier run past the tier open: left behind, the rest of the
    // save coming over, as any saved run or kept hero this build can't use (HOR-871).
    const { terror: _, ...untiered } = save;
    const withoutTiers = (await readSaveCode(await saveCode(untiered as Save))) as { save: Save };
    expect(keptHero(withoutTiers.save, 'sorceress')).not.toBeNull();
    const hero = keptHero(save, 'sorceress')!;
    const run = { ...tierStart(hero, { ...offers[0], tier: 2 }, 0), hero: { revives: 0 } };
    const pastTier = (await readSaveCode(await saveCode({ ...save, heroes: { sorceress: { kept: hero, run } } }))) as { save: Save };
    expect(savedRun(pastTier.save, 'sorceress')).toBeNull();
    const fair = { ...tierStart(hero, offers[0], 0), hero: { revives: 0 } };
    expect(await readSaveCode(await saveCode({ ...save, heroes: { sorceress: { kept: hero, run: fair } } }))).toMatchObject({ save: { heroes: { sorceress: { run: { run: { terror: 1 } } } } } });
  });

  test("a stored save drops what makes no sense of them, the rest kept", () => {
    const { save } = opened();
    const record = terrorOf(save, 'sorceress')!;
    writeSave({ ...save, terror: { sorceress: record, amazon: { ...record, open: 0 } } } as Save);
    const loaded = loadSave('sorceress');
    expect(loaded.terror).toEqual({ sorceress: record });
    expect(readTerrorRecord({ ...record, extra: 1 }, false)).toEqual(record);
    expect(readTerrorRecord({ ...record, extra: 1 }, true)).toBeNull();
  });
});

describe("Charsi's gamble", () => {
  test("follows the best tier's monster level, up to 99, in Hell, with the tier that prices it; until one is cleared, the best times as before", () => {
    const { save } = opened('sorceress', { bestTimes: { normal: 1800, nightmare: 1800, hell: 1800 } });
    const before = gambleLevel(save, 'sorceress');
    expect(terrorGambleLevel(save, 'sorceress')).toBe(0);
    tierCleared(save, 'sorceress', 1);
    expect(gambleLevel(save, 'sorceress')).toEqual(86 > before.clvl ? { clvl: 86, difficulty: 'hell', tier: 1 } : before);
    for (let tier = 2; tier <= 10; tier++) tierCleared(save, 'sorceress', tier);
    expect(gambleLevel(save, 'sorceress')).toEqual({ clvl: 95, difficulty: 'hell', tier: 10 });
    for (let tier = 11; tier <= 30; tier++) tierCleared(save, 'sorceress', tier);
    expect(gambleLevel(save, 'sorceress')).toEqual({ clvl: 99, difficulty: 'hell', tier: 30 });
  });
});

describe('a class that beat Hell before the tiers came (HOR-955)', () => {
  test("its tiers open as its version 9 save is read, started by its one hero (HOR-2275); a class without Hell's Baal stays shut", () => {
    seedRandom(3);
    localStorage.clear();
    const hell = freshTierHero('sorceress');
    hell.difficulty = 'nightmare';
    localStorage.setItem(KEY, JSON.stringify({ ...current({ unlocked: { sorceress: 'hell', amazon: 'hell' } }), version: 9, baalSlain: { sorceress: 'hell', amazon: 'nightmare' }, snapshots: { sorceress: { hell } } }));
    const save = loadSave('sorceress');
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 1, best: 0 });
    expect(keptHero(save, 'sorceress')).toEqual(hell);
    // She starts the tiers from her bank, as Nightmare's Baal fell.
    expect(tierStart(keptHero(save, 'sorceress')!, terrorOf(save, 'sorceress')!.offers[0], 0)).toMatchObject({ difficulty: 'hell', run: { terror: 1 } });
    expect(terrorOf(save, 'amazon')).toBeNull();
  });

  test("a class that slew Hell's Baal but has no hero at all waits for its next Hell's Baal", () => {
    localStorage.clear();
    localStorage.setItem(KEY, JSON.stringify({ ...current({ unlocked: { necromancer: 'hell' } }), version: 9, baalSlain: { necromancer: 'hell' } }));
    expect(terrorOf(loadSave('necromancer'), 'necromancer')).toBeNull();
  });
});

describe('a kept hero the save keeps however long she plays (HOR-1017, HOR-1005)', () => {
  test("a build that banked more chests' stat points than it levelled is read", () => {
    const hero = freshTierHero('sorceress');
    hero.build.history = ['bank', 'bank', 'bank', 'point:strength'];
    hero.build.attributes = { ...hero.build.attributes, strength: 1 };
    hero.build.unspent = 14;
    expect(readSavedRun(JSON.parse(JSON.stringify(hero)), 'sorceress')).not.toBeNull();
    // A point never banked is still refused.
    hero.build.history = ['point:strength'];
    delete hero.build.unspent;
    expect(readSavedRun(JSON.parse(JSON.stringify(hero)), 'sorceress')).toBeNull();
  });

  test('a world clock past six hours, a long Terror climb\'s, is read', () => {
    const hero = { ...freshTierHero('sorceress'), time: 30 * 3600 };
    expect(readSavedRun(JSON.parse(JSON.stringify(hero)), 'sorceress')).not.toBeNull();
  });
});
