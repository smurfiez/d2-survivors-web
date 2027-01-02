// The Secret Cow Level (HOR-215, HOR-375): the leg, the portal where Griswold falls, how saves from before the leg was
// an item keep it, and the Moo Moo Farm as a detour from Act I at the farm's level. The D2 numbers are written out by
// hand from 1.14's tables.
import { describe, expect, test } from 'vitest';
import { COW_KING, COW_KING_AT, COW_LEVEL, cowKingTreasure, FARM_ACT, FARM_LENGTH, FARM_LEVEL, farmLevel, FARM_NAME, farmScale, HERD_SHARE } from '../src/game/acts/cows.ts';
import { ACT_LENGTH, ACTS, stageOf } from '../src/game/acts/index.ts';
import { areaKey } from '../src/game/areas.ts';
import { monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { carriesLeg, COW_MUSIC, useLeg } from '../src/game/cowLevel.ts';
import { densityClock, monsterHitShare, phaseMonsters } from '../src/game/difficulty.ts';
import { killExperience, monsterLevel } from '../src/game/experience.ts';
import { fieldMinimum, OPENING } from '../src/game/field.ts';
import { dropItemLevel, isWirtsLeg, wirtsLeg } from '../src/game/items.ts';
import { baalSlainOn, loadSave, readSaveCode, saveCode, slayBaal, unlockAfter, type Save } from '../src/game/meta.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { sealedJson } from '../src/game/saveSeal.ts';

const KEY = 'd2-survivors/save/v1';
const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";

/** An empty save as this version writes it, with `changes`. */
const save = (changes: Partial<Save> = {}): Save => ({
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
const legs = (s: Save, cls: string) => (s.inventoryByClass[cls as 'sorceress'] ?? []).filter(isWirtsLeg).length;

describe("Baal and Wirt's Leg", () => {
  test("Baal slain on a difficulty: the save's own record, or a difficulty opened after it", () => {
    const s = save();
    expect(baalSlainOn(s, 'sorceress', 'normal')).toBe(false);
    // Killing Baal on Normal opens Nightmare (meta.ts unlockAfter): a save from before HOR-215 knows only that.
    unlockAfter(s, 'sorceress', 'normal');
    expect(baalSlainOn(s, 'sorceress', 'normal')).toBe(true);
    expect(baalSlainOn(s, 'sorceress', 'nightmare')).toBe(false);
    expect(baalSlainOn(s, 'paladin', 'normal')).toBe(false);
    // Hell opens nothing more: only baalSlain says Baal fell there.
    slayBaal(s, 'sorceress', 'hell');
    expect(baalSlainOn(s, 'sorceress', 'hell')).toBe(true);
    expect(baalSlainOn(s, 'sorceress', 'nightmare')).toBe(true);
    // A kill on an easier difficulty never takes the hardest back.
    slayBaal(s, 'sorceress', 'normal');
    expect(s.baalSlain).toEqual({ sorceress: 'hell' });
  });

  test('the leg carried in the inventory opens the portal and is used up; in the stash it opens nothing', () => {
    const s = save({ inventoryByClass: { sorceress: [wirtsLeg()] }, stashTabs: { shared1: [wirtsLeg()] } });
    expect(carriesLeg(s, 'sorceress')).toBe(true);
    expect(carriesLeg(s, 'paladin')).toBe(false);
    expect(useLeg(s, 'sorceress')).toBe(true);
    expect(carriesLeg(s, 'sorceress')).toBe(false);
    expect(s.stashTabs.shared1!.filter(isWirtsLeg)).toHaveLength(1);
    expect(useLeg(s, 'sorceress')).toBe(false);
  });
});

describe('the save keeps the leg of saves from before', () => {
  test('a stored save: the old leg and the old open portals each become a leg in the inventory, once', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        ...save(),
        unlocked: { paladin: 'nightmare' },
        baalSlain: { sorceress: 'nightmare', amazon: 'easy', wizard: 'hell' },
        wirtsLeg: ['sorceress', 'sorceress', 'wizard', 7],
        // The transmute's portals (HOR-215): its leg comes back. Nightmare's without Baal on it, and an unknown
        // difficulty, are dropped as before.
        cowPortals: { sorceress: ['normal', 'easy'], paladin: ['normal', 'nightmare'], amazon: 'normal', druid: ['hell'], wizard: ['normal'] },
      }),
    );
    const loaded = loadSave('sorceress');
    expect(loaded.baalSlain).toEqual({ sorceress: 'nightmare' });
    expect(loaded).not.toHaveProperty('cowPortals');
    expect(loaded).not.toHaveProperty('wirtsLeg');
    expect(['sorceress', 'paladin', 'amazon', 'druid'].map((cls) => legs(loaded, cls))).toEqual([1, 1, 0, 0]);
  });

  test("a save without them has none, and a broken one's are dropped", () => {
    localStorage.setItem(KEY, sealedJson(save()));
    expect(loadSave('sorceress')).toEqual(save({ freshStartOffered: true, born: expect.any(Number) }));
    localStorage.setItem(KEY, JSON.stringify({ ...save(), baalSlain: 'hell', wirtsLeg: { sorceress: true }, cowPortals: ['normal'] }));
    const loaded = loadSave('sorceress');
    expect(loaded.baalSlain).toBeUndefined();
    expect(legs(loaded, 'sorceress')).toBe(0);
  });

  const code = async (raw: unknown) => readSaveCode(await saveCode(raw as Save));

  test('a code carries Baal and the leg; an older one its leg and its portals as legs', async () => {
    const s = save({ unlocked: { sorceress: 'hell' }, baalSlain: { sorceress: 'hell' }, inventoryByClass: { sorceress: [{ ...wirtsLeg(), at: { x: 0, y: 0 } }] } });
    expect(await code(s)).toEqual({ save: s });
    const old = (await code({ ...save({ baalSlain: { paladin: 'normal' } }), wirtsLeg: ['sorceress', 'druid'], cowPortals: { paladin: ['normal'] } })) as { save: Save };
    expect(['sorceress', 'druid', 'paladin', 'amazon'].map((cls) => legs(old.save, cls))).toEqual([1, 1, 1, 0]);
  });

  test("a code's old cow level is refused unless a version could have written it", async () => {
    const base = save({ baalSlain: { sorceress: 'normal' } });
    const refused = [
      { baalSlain: 'hell' },
      { baalSlain: { sorceress: 'easy' } },
      { baalSlain: { sorceress: 2 } },
      { wirtsLeg: 'sorceress' },
      { wirtsLeg: ['wizard'] },
      { wirtsLeg: ['sorceress', 'sorceress'] },
      { wirtsLeg: [{ cls: 'sorceress' }] },
      { wirtsLeg: Array(8).fill('sorceress') },
      { cowPortals: ['normal'] },
      { cowPortals: { sorceress: 'normal' } },
      { cowPortals: { sorceress: ['easy'] } },
      { cowPortals: { sorceress: ['normal', 'normal'] } },
      // Not where Baal hasn't fallen: the game never opened one there.
      { cowPortals: { sorceress: ['nightmare'] } },
      { cowPortals: { paladin: ['normal'] } },
      { continuedBest: { normal: -3 } },
      { continuedBest: { easy: 100 } },
      { continuedBest: 'hell' },
    ];
    for (const changes of refused) expect(await code({ ...base, ...changes }), JSON.stringify(changes)).toEqual({ error: NOT_A_SAVE });
  });

  test("a continued run's best of 0, which the game writes for one that ended where it went on, imports (HOR-871)", async () => {
    const result = await code({ ...save(), continuedBest: { nightmare: 0, hell: 300 } });
    expect((result as { save: Save }).save.continuedBest).toEqual({ hell: 300 });
  });

  test("only the known classes' entries come in, built afresh", async () => {
    const raw = {
      ...save({ baalSlain: { sorceress: 'normal' } }),
      // An own "__proto__" key, as JSON.parse makes one.
      baalSlain: JSON.parse('{"sorceress": "normal", "wizard": "hell", "__proto__": {"polluted": "yes"}}'),
    };
    const result = await code(raw);
    expect(result).toEqual({ save: save({ baalSlain: { sorceress: 'normal' } }) });
    const read = (result as { save: Save }).save;
    expect(Object.keys(read.baalSlain!)).toEqual(['sorceress']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test("continued runs' best times are kept, apart from a fresh run's", async () => {
    const s = save({ bestTimes: { normal: 1900, nightmare: 0, hell: 0 }, continuedBest: { nightmare: 2100 } });
    expect(await code(s)).toEqual({ save: s });
    localStorage.setItem(KEY, JSON.stringify({ ...s, continuedBest: { nightmare: 2100, hell: -1, easy: 4 } }));
    expect(loadSave('sorceress').continuedBest).toEqual({ nightmare: 2100 });
  });
});

describe('the Moo Moo Farm', () => {
  test("a detour from Act I: Hell Bovines, the Cow King at a minute, a champion pack at 90 s, three minutes", () => {
    expect(FARM_LENGTH).toBe(180);
    expect(FARM_LENGTH).toBeLessThan(ACT_LENGTH);
    expect(COW_LEVEL.length).toBe(FARM_LENGTH);
    expect(COW_LEVEL.boss).toBeUndefined();
    // levels.txt Moo Moo Farm: mon1 hellbovine, nothing else.
    expect(COW_LEVEL.phases).toEqual([{ until: Infinity, zone: FARM_NAME, monsters: ['hellbovine'] }]);
    expect(COW_LEVEL.events).toEqual([
      { at: COW_KING_AT, type: 'superUnique', id: COW_KING, name: 'The Cow King', monster: 'hellbovine', treasure: cowKingTreasure, ends: true },
      { at: 90, type: 'champion' },
    ]);
    expect(COW_KING_AT).toBe(60);
    expect(COW_KING).toBe('the-cow-king');
  });

  test("an Act I area with the Chaos Sanctuary's music", () => {
    expect(FARM_LEVEL).toEqual({ normal: 28, nightmare: 64, hell: 81 });
    expect(FARM_ACT).toBe(0);
    expect(COW_MUSIC).toBe('diablo');
    expect(areaKey(FARM_NAME)).toBe('secret cow level');
  });

  test("its level: D2's farm level in a run continued past Baal, else the area the hero left", () => {
    // Tristram, where Griswold falls 4:45 into Act I.
    const area = { level: dropItemLevel(0, 285, 'nightmare'), normal: dropItemLevel(0, 285) };
    expect(farmLevel('nightmare', true, area)).toEqual({ level: 64, normal: 28, share: 1 });
    expect(farmLevel('hell', true, area)).toEqual({ level: 81, normal: 28, share: 1 });
    expect(farmLevel('nightmare', false, area)).toEqual({ ...area, share: HERD_SHARE });
    expect(area.level).toBeGreaterThan(area.normal);
  });

  test("the herd at the farm's level: monlvl.txt's life, damage and experience there over at its own", () => {
    // monlvl.txt L-HP 23 and 120, L-DM 5 and 18, L-XP 90 and 576 at levels 7 and 28: a Hell Bovine (monstats Level 28)
    // set to a level-7 area, its life and experience at a quarter.
    expect(farmScale('normal', 28, { level: 7, normal: 7, share: 0.25 })).toEqual({ life: (23 / 120) * 0.25, damage: 5 / 18, xp: (90 / 576) * 0.25, level: 7 });
    expect(farmScale('normal', 28, { level: 28, normal: 28, share: 1 })).toEqual({ life: 1, damage: 1, xp: 1, level: 28 });
    // Nightmare: monstats Level(N) 61, the farm 64 (L-HP(N) 1379 and 1480).
    expect(farmScale('nightmare', 61, farmLevel('nightmare', true, { level: 0, normal: 0 })).life).toBeCloseTo(1480 / 1379);
    // It hits for the share of a monster at its Normal-scale level, and gives experience as one.
    expect(monsterHitShare(farmScale('normal', 28, { level: 7, normal: 7, share: 0.25 }).level)).toBe(1);
    const world = { difficulty: 'normal', time: 0, act: 0, player: { level: 25 } } as unknown as World;
    const bovine = (level?: number) => ({ rank: 'normal', type: { level: 28 }, xp: 100, ...(level !== undefined && { level }) }) as unknown as Enemy;
    expect(monsterLevel(world, bovine(5))).toBe(5);
    expect(monsterLevel(world, bovine())).toBe(28);
    // A level-25 hero gets less of a level-5 bovine's than of a level-28 one's (D2's level-difference penalty,
    // experience.ts killExperience).
    expect(killExperience(world, bovine(5))).toBeLessThan(killExperience(world, bovine()));
  });

  test('the run plays the farm as its stage, Act I kept', () => {
    expect(stageOf({ act: 0, farm: true })).toBe(COW_LEVEL);
    expect(stageOf({ act: 0 })).toBe(ACTS[0]);
    // Its field fills by its own clock, from an act's opening 25: levels.txt gives the farm the same MonDen (800) as
    // the Outer Steppes to the Chaos Sanctuary.
    const farm = { difficulty: 'normal', act: 0, farm: true, actStart: 300, time: 300 } as World;
    expect(densityClock(farm)).toBe(0);
    expect(fieldMinimum(Math.floor(densityClock(farm) / 60), farm)).toBe(OPENING);
    expect(densityClock({ ...farm, time: 420 })).toBe(120);
  });

  // Hand-written from monstats.txt hellbovine (MinGrp 5, MaxGrp 10, Level 28/61/81, AI Skeleton) and
  // superuniques.txt The Cow King (Mod1 8 Magic Resistant, Mod2 17 Lightning Enchanted, MinGrp/MaxGrp 6).
  const bovine: CatalogMonster = {
    name: 'Hell Bovine',
    base: 'hellbovine',
    type: 'bovine',
    token: 'EC',
    weaponClass: 'HTH',
    level: [28, 61, 81],
    ai: 'Skeleton',
    flags: ['melee'],
    hp: [133, 285],
    damage: { A1: [151, 223], A2: [178, 239] },
    exp: 140,
    speed: [5, 5],
    group: [5, 10],
    size: 2,
    skills: [],
    missiles: {},
    minions: [],
    sprite: 'hellbovine',
  };
  const data: D2MonsterData = {
    catalog: {
      acts: [
        {
          act: 1,
          monsters: [{ base: 'hellbovine', id: 'hellbovine', level: 28, variants: ['hellbovine'], sprite: 'hellbovine' }],
          superUniques: [COW_KING],
          uniques: [],
          boss: 'andariel',
          areas: [{ name: FARM_NAME, levels: [28, 64, 81], mon: ['hellbovine'], nmon: ['hellbovine'] }],
        },
      ],
      superUniques: { [COW_KING]: { name: 'The Cow King', monster: 'hellbovine', act: 1, mods: ['resist', 'lightning'], minions: [6, 6], utrans: 27, sprite: 'su-the-cow-king' } },
      monsters: { hellbovine: bovine },
      sounds: {},
    },
    index: {},
    missiles: {},
  };

  test("Hell Bovines come in D2's packs, and stay the herd on Nightmare and Hell", () => {
    useMonsterData(data);
    useDifficulty('normal');
    const type = monsterType('hellbovine');
    expect(type.group).toEqual([5, 10]);
    expect(type.level).toBe(28);
    // levels.txt nmon1 is hellbovine too: nothing swaps in.
    const [phase] = COW_LEVEL.phases;
    for (const d of ['nightmare', 'hell'] as const) expect(phaseMonsters(phase, data.catalog.acts[FARM_ACT], d)).toEqual(['hellbovine']);
    useMonsterData(null);
  });

  test("the Cow King drops by his own treasure class, at his level", () => {
    // TreasureClassEx.txt Cow King: Unique 850, Rare 983, no NoDrop; his level the farm's +3 (a unique's).
    for (const [d, ilvl] of [['normal', 31], ['nightmare', 67], ['hell', 84]] as const) {
      expect(cowKingTreasure(d)).toEqual({ chance: 1, drop: { uniqueBoost: 1024 / 174, rareBoost: 1024 / 41, itemLevel: ilvl } });
    }
  });
});
