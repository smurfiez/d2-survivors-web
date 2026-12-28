// The Pandemonium offers (HOR-6176, src/game/pandemonium.ts, cowLevel.ts takeOffer; step 4 of HOR-2136's ubers): one of
// each key adds a row for Matron's Den, the Forgotten Sands or the Furnace of Pain beside the three Terror offers
// (HOR-8160), Wirt's Leg keeping the last offer the farm; taking it spends the set (the level is done this cycle once its
// uber falls, HOR-8936: uberDoneAtFall.test.ts),
// the level playing in an offer's place and keeping the set's ids for the ledger.
// The save and its code keep the cycle; a stored record keeps a taken level's offer, and refuses one that makes no
// sense. The leaderboard takes the three as a tier run's act.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { UBER_LEVELS, UBERS } from '../src/game/acts/pandemonium.ts';
import { stageOf, UBER_TIERS } from '../src/game/acts/index.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { FINALE_ROW, offersShown, takeOffer, UBER_ROW } from '../src/game/cowLevel.ts';
import { wirtsLeg } from '../src/game/items.ts';
import { bankHero, loadSave, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { FINALE_COST, keySet, levelsLeft, organSet, pandemoniumItem, readPandemoniumDone, spendKeys, takePandemonium, uberDown, uberLevel, uberLevelFor, UBER_COST } from '../src/game/pandemonium.ts';
import { FINALE_ACT, FINALE_NAME } from '../src/game/acts/pandemonium.ts';
import { FINALE_TIER } from '../src/game/acts/index.ts';
import { farmOf, freshTierHero, offerLabel, openTerror, readTerrorRecord, terrorOf, tierBossLevel, type TerrorOffer } from '../src/game/terror.ts';
import { waypointStarts } from '../src/game/waypointStarts.ts';
import { FINALE_ACT_NAME, UBER_ACTS, validateRecord } from '../src/leaderboard/record.ts';
import { tierRun } from './leaderboardFixture.ts';
import { seedRandom } from './random.ts';

const CLS: ClassName = 'sorceress';

/** A save with `cls`'s tiers open at 1, its offers rolled by `seed` with no farm of their own. */
function tierSave(cls: ClassName = CLS): Save {
  for (let seed = 0; ; seed++) {
    seedRandom(seed);
    const save = loadSave(cls);
    delete save.pandemonium;
    delete save.pandemoniumDone;
    bankHero(save, freshTierHero(cls));
    openTerror(save, cls);
    if (!terrorOf(save, cls)!.offers.some((o) => o.cow)) return save;
  }
}

/** Walks one of each key onto the save, `n` sets of them. */
function giveKeys(save: Save, n = 1) {
  for (let i = 0; i < n; i++) for (const code of ['pk1', 'pk2', 'pk3'] as const) takePandemonium(save, pandemoniumItem(code, `${code}key${i}x00mhj2k0`));
}

describe('a key set', () => {
  test('is one of each key, the oldest of each; none without all three', () => {
    const save = tierSave();
    expect(keySet(save)).toBeNull();
    takePandemonium(save, pandemoniumItem('pk1', 'pk1a0000mhj2k000'));
    takePandemonium(save, pandemoniumItem('pk2', 'pk2a0000mhj2k000'));
    expect(keySet(save)).toBeNull();
    takePandemonium(save, pandemoniumItem('pk3', 'pk3a0000mhj2k000'));
    takePandemonium(save, pandemoniumItem('pk1', 'pk1b0000mhj2k000'));
    expect(keySet(save)).toEqual(['pk1a0000mhj2k000', 'pk2a0000mhj2k000', 'pk3a0000mhj2k000']);
  });

  test("adds a Pandemonium level's row beside the three offers, the first's tier and affixes; none without one", () => {
    const save = tierSave();
    const offers = terrorOf(save, CLS)!.offers;
    expect(offersShown(save, CLS, terrorOf(save, CLS)!)).toEqual(offers.map((offer, row) => ({ row, offer })));
    giveKeys(save);
    const shown = offersShown(save, CLS, terrorOf(save, CLS)!);
    const level = uberLevelFor(save, keySet(save)!);
    expect(shown.slice(0, 3)).toEqual(offers.map((offer, row) => ({ row, offer })));
    expect(shown[3]).toEqual({ row: UBER_ROW, offer: { ...offers[0], act: UBERS[level].act, uber: level } });
    expect(shown).toHaveLength(4);
    // The same set rolls the same level, wherever it's shown.
    expect(offersShown(save, CLS, terrorOf(save, CLS)!)).toEqual(shown);
    expect(offerLabel(shown[3].offer)).toBe(UBERS[level].name.toUpperCase());
  });

  test("a farm offer the save still holds keeps its place, and Wirt's Leg turns none (HOR-8155); the set's row is the first's", () => {
    const save = tierSave();
    giveKeys(save);
    save.inventoryByClass[CLS] = [{ ...wirtsLeg(), at: { x: 0, y: 0 } }];
    expect(offersShown(save, CLS, terrorOf(save, CLS)!).some((s) => s.offer.cow)).toBe(false);
    const record = terrorOf(save, CLS)!;
    record.offers[2] = farmOf(record.offers[2]);
    const shown = offersShown(save, CLS, record);
    expect(shown[0].offer.uber).toBeUndefined();
    expect(shown[2].offer.cow).toBe(true);
    expect(shown[3]).toMatchObject({ row: UBER_ROW, offer: { tier: shown[0].offer.tier, affixes: shown[0].offer.affixes } });
    expect(shown[3].offer.uber).toBeDefined();
  });

  test('taken, it spends the set, notes the level taken and keeps the ids for the ledger; another offer spends nothing', () => {
    const plain = tierSave();
    giveKeys(plain);
    const kept = structuredClone(plain.pandemonium);
    expect(takeOffer(plain, CLS, 1)!.uber).toBeUndefined();
    expect(plain.pandemonium).toEqual(kept);

    const save = tierSave();
    giveKeys(save, 2);
    const keys = keySet(save)!;
    const level = uberLevelFor(save, keys);
    const offer = takeOffer(save, CLS, UBER_ROW)!;
    expect(offer).toMatchObject({ uber: level, act: UBERS[level].act, keys: [...keys] });
    expect(terrorOf(save, CLS)!.playing).toBe(0);
    expect(save.pandemonium).toEqual({ pk1: ['pk1key1x00mhj2k0'], pk2: ['pk2key1x00mhj2k0'], pk3: ['pk3key1x00mhj2k0'] });
    // Done this cycle only once its uber falls (HOR-8936).
    expect(save.pandemoniumDone).toBeUndefined();
    // Under way, the taken one is the level shown, whatever set is held now.
    expect(offersShown(save, CLS, terrorOf(save, CLS)!).filter((o) => o.offer.uber)).toEqual([{ row: 0, offer }]);
  });

  test('a cycle opens each level once its uber falls, then starts over', () => {
    const save = tierSave();
    const opened: string[] = [];
    for (let i = 0; i < 3; i++) {
      giveKeys(save, 1);
      const keys = keySet(save)!;
      const level = uberLevelFor(save, keys);
      expect(opened).not.toContain(level);
      expect(levelsLeft(save)).toContain(level);
      opened.push(level);
      spendKeys(save, keys, level);
      // Its uber falls (win.ts winAtFall, HOR-8936).
      uberDown(save, level);
      // Fresh ids for the next set.
      for (const code of ['pk1', 'pk2', 'pk3'] as const) delete save.pandemonium?.[code];
      const next = i + 1;
      for (const code of ['pk1', 'pk2', 'pk3'] as const) takePandemonium(save, pandemoniumItem(code, `${code}c${next}000mhj2k000`));
      for (const code of ['pk1', 'pk2', 'pk3'] as const) save.pandemonium![code] = save.pandemonium![code]!.slice(-1);
    }
    expect([...opened].sort()).toEqual([...UBER_LEVELS].sort());
    expect(save.pandemoniumDone).toBeUndefined();
    expect(levelsLeft(save)).toEqual([...UBER_LEVELS]);
  });

  test("the waypoint lists it under its uber's act by name and tier, with what it takes", () => {
    const view = waypointStarts({
      name: 'Sorceress',
      saved: null,
      open: [],
      kept: () => null,
      terror: { tier: 37, hover: ['Terror tier 37: monster level 122'], offers: [{ act: 1, cow: false, uber: 'Forgotten Sands', affixes: '' }, { act: 3, cow: false, affixes: '' }, { act: 4, cow: false, affixes: '' }] },
    });
    const row = view.tabs[1].rows.find((r) => r.start.kind === 'terror')!;
    expect(row.label).toBe('Forgotten Sands · Terror 37');
    expect(row.hover).toEqual(['Terror tier 37: monster level 122', UBER_COST]);
    expect(view.tabs[3].rows.find((r) => r.start.kind === 'terror')!.label).toBe('Terror 37');
  });
});

describe('the save', () => {
  test('keeps the cycle, and a code carries it', async () => {
    const save = tierSave();
    save.pandemoniumDone = ['sands'];
    writeSave(save);
    expect(loadSave(CLS).pandemoniumDone).toEqual(['sands']);
    const read = await readSaveCode(await saveCode(save));
    if (!('save' in read)) throw new Error(read.error);
    expect(read.save.pandemoniumDone).toEqual(['sands']);
  });

  test('reads the cycle as it makes sense: known levels, each once, never all three', () => {
    expect(readPandemoniumDone(['matron', 'matron', 'chaos'])).toEqual(['matron']);
    expect(readPandemoniumDone(['matron', 'sands', 'furnace'])).toBeUndefined();
    expect(readPandemoniumDone('matron')).toBeUndefined();
  });

  test("a stored record keeps a taken level's offer and refuses one that makes no sense", () => {
    const save = tierSave();
    giveKeys(save);
    takeOffer(save, CLS, UBER_ROW);
    const raw = structuredClone(terrorOf(save, CLS)!);
    expect(readTerrorRecord(raw, true)).toEqual(raw);
    const bad = (f: (offer: TerrorOffer & Record<string, unknown>) => void) => {
      const r = structuredClone(raw);
      f(r.offers[0] as TerrorOffer & Record<string, unknown>);
      return readTerrorRecord(r, true);
    };
    expect(bad((o) => (o.uber = 'chaos' as never))).toBeNull();
    expect(bad((o) => (o.act = (UBERS[o.uber!].act + 1) % 5))).toBeNull();
    expect(bad((o) => (o.cow = true))).toBeNull();
    expect(bad((o) => (o.keys = ['a', 'b']))).toBeNull();
    expect(bad((o) => (o.keys = ['a', 'b', '<script>']))).toBeNull();
    expect(bad((o) => delete o.uber)).toBeNull();
    // Two at once.
    const two = structuredClone(raw);
    two.offers[1] = { ...two.offers[0], keys: undefined } as TerrorOffer;
    delete two.offers[1].keys;
    expect(readTerrorRecord(two, true)).toBeNull();
  });
});

describe('the levels', () => {
  test('each plays as a tier of its own monsters, its uber the boss, his organ his drop', () => {
    for (const level of UBER_LEVELS) {
      const stage = UBER_TIERS[level];
      expect(stageOf({ act: UBERS[level].act, terror: { uber: level } })).toBe(stage);
      expect(stage.phases.flatMap((p) => p.monsters)).toEqual(UBERS[level].monsters);
      expect(stage.boss).toMatchObject({ monster: UBERS[level].boss.monster, name: UBERS[level].boss.name, uber: { organ: UBERS[level].organ } });
    }
    expect(UBERS.matron.boss.name).toBe('Lilith');
    expect([UBERS.matron.organ, UBERS.sands.organ, UBERS.furnace.organ]).toEqual(['dhn', 'bey', 'mbr']);
  });

  test("an uber's level is D2's 110 below Terror 25, the tier boss's past it", () => {
    expect(uberLevel(1)).toBe(110);
    expect(uberLevel(60)).toBe(tierBossLevel(60));
  });
});

describe('the leaderboard', () => {
  test("takes a Pandemonium level as a tier run's act, never a difficulty's, and knows the game's three", () => {
    expect([...UBER_ACTS]).toEqual([...UBER_LEVELS]);
    for (const act of UBER_ACTS) expect('error' in validateRecord(tierRun(37, 412.3, { act }))).toBe(false);
    expect(validateRecord(tierRun(37, 412.3, { act: 'chaos' as never }))).toEqual({ error: 'act' });
  });
});

/** Walks one of each organ onto the save, `n` sets of them. */
function giveOrgans(save: Save, n = 1) {
  for (let i = 0; i < n; i++) for (const code of ['mbr', 'dhn', 'bey'] as const) takePandemonium(save, pandemoniumItem(code, `${code}org${i}x00mhj2k0`));
}

describe('an organ set (HOR-6185)', () => {
  test("is one of each organ; it adds Uber Tristram's row, beside a key set's level and a farm offer the save holds", () => {
    const save = tierSave();
    giveOrgans(save);
    expect(organSet(save)).toEqual(['mbrorg0x00mhj2k0', 'dhnorg0x00mhj2k0', 'beyorg0x00mhj2k0']);
    const offers = terrorOf(save, CLS)!.offers;
    let shown = offersShown(save, CLS, terrorOf(save, CLS)!);
    expect(shown.slice(0, 3).map((s) => s.offer)).toEqual(offers);
    expect(shown[3]).toEqual({ row: FINALE_ROW, offer: { ...offers[0], act: FINALE_ACT, finale: true } });
    expect(offerLabel(shown[3].offer)).toBe(FINALE_NAME.toUpperCase());
    giveKeys(save);
    terrorOf(save, CLS)!.offers[2] = farmOf(offers[2]);
    shown = offersShown(save, CLS, terrorOf(save, CLS)!);
    expect(shown.map((s) => s.row)).toEqual([0, 1, 2, UBER_ROW, FINALE_ROW]);
    expect(shown.slice(0, 2).every((s) => !s.offer.uber && !s.offer.finale && !s.offer.cow)).toBe(true);
    expect(shown[2].offer.cow).toBe(true);
    expect(shown[3].offer.uber).toBeDefined();
    // Each plays in its own offer's place: the level the first's, Uber Tristram the second's.
    expect(shown[3].offer.affixes).toEqual(offers[0].affixes);
    expect(shown[4].offer).toMatchObject({ finale: true, affixes: offers[1].affixes });
  });

  test('taken, it spends the set and keeps its ids for the ledger; the keys stay', () => {
    const save = tierSave();
    giveOrgans(save, 2);
    giveKeys(save);
    const organs = organSet(save)!;
    const offer = takeOffer(save, CLS, FINALE_ROW)!;
    expect(offer).toMatchObject({ finale: true, act: FINALE_ACT, organs: [...organs] });
    expect(terrorOf(save, CLS)!.playing).toBe(1);
    expect(save.pandemonium).toMatchObject({ mbr: ['mbrorg1x00mhj2k0'], dhn: ['dhnorg1x00mhj2k0'], bey: ['beyorg1x00mhj2k0'] });
    expect(keySet(save)).not.toBeNull();
    expect(save.pandemoniumDone).toBeUndefined();
    const raw = structuredClone(terrorOf(save, CLS)!);
    expect(readTerrorRecord(raw, true)).toEqual(raw);
    const bad = structuredClone(raw);
    (bad.offers[1] as TerrorOffer & Record<string, unknown>).act = 2;
    expect(readTerrorRecord(bad, true)).toBeNull();
    const cow = structuredClone(raw);
    (cow.offers[1] as TerrorOffer & Record<string, unknown>).cow = true;
    expect(readTerrorRecord(cow, true)).toBeNull();
  });

  test("its waypoint row is under Act I, by name and tier, with what it takes; its stage has no field and no boss", () => {
    const view = waypointStarts({
      name: 'Sorceress',
      saved: null,
      open: [],
      kept: () => null,
      terror: { tier: 12, hover: ['Terror tier 12: monster level 97'], offers: [{ act: FINALE_ACT, cow: false, uber: FINALE_NAME, cost: FINALE_COST, affixes: '' }, { act: 3, cow: false, affixes: '' }, { act: 4, cow: false, affixes: '' }] },
    });
    const row = view.tabs[0].rows.find((r) => r.start.kind === 'terror')!;
    expect(row.label).toBe('Uber Tristram · Terror 12');
    expect(row.hover).toEqual(['Terror tier 12: monster level 97', FINALE_COST]);
    expect(stageOf({ act: FINALE_ACT, terror: { finale: true } })).toBe(FINALE_TIER);
    expect(FINALE_TIER.phases.flatMap((p) => p.monsters)).toEqual([]);
    expect(FINALE_TIER.boss).toBeUndefined();
  });

  test("the leaderboard takes it as a tier run's act", () => {
    expect('error' in validateRecord(tierRun(37, 412.3, { act: FINALE_ACT_NAME }))).toBe(false);
  });
});

// HOR-2136's release review: an offer taken as a level or as Uber Tristram runs in its uber's act, which another offer
// may hold. The build before the ubers (20261103.2) refuses a record whose acts repeat and drops that hero's whole Terror
// record, so a save with one under way, opened there after a rollback, lost its tiers. The other offer takes the act the
// taken one left.
describe('a taken uber offer, in a build from before the ubers', () => {
  /** The rule 20261103.2's readTerrorRecord holds a record's offers to: every act but the farm's its own. */
  const actsOwn = (offers: TerrorOffer[]) => {
    const acts = offers.filter((o) => !o.cow).map((o) => o.act);
    return new Set(acts).size === acts.length;
  };

  test.each([...UBER_LEVELS, 'finale' as const])('%s: the offer on its act takes the one the taken offer left', (kind) => {
    const save = tierSave();
    if (kind === 'finale') giveOrgans(save);
    else {
      giveKeys(save);
      // The cycle's levels before this one opened, so the set opens `kind` (pandemonium.ts uberLevelFor).
      save.pandemoniumDone = UBER_LEVELS.filter((l) => l !== kind);
    }
    const act = kind === 'finale' ? FINALE_ACT : UBERS[kind].act;
    const record = terrorOf(save, CLS)!;
    const others = [0, 1, 2, 3].filter((a) => a !== act);
    record.offers = record.offers.map((o, i) => ({ ...o, act: i === 0 ? others[0] : i === 1 ? act : others[1] }));
    const offer = takeOffer(save, CLS, kind === 'finale' ? FINALE_ROW : UBER_ROW)!;
    expect(kind === 'finale' ? offer.finale : offer.uber).toBe(kind === 'finale' ? true : kind);
    const after = terrorOf(save, CLS)!.offers;
    expect(after[0].act).toBe(act);
    expect(after[1].act).toBe(others[0]);
    expect(after[2].act).toBe(others[1]);
    expect(actsOwn(after)).toBe(true);
    const raw = structuredClone(terrorOf(save, CLS)!);
    expect(readTerrorRecord(raw, true)).toEqual(raw);
  });

  test("a plain offer taken moves no other", () => {
    const save = tierSave();
    const before = structuredClone(terrorOf(save, CLS)!.offers);
    takeOffer(save, CLS, 1);
    expect(terrorOf(save, CLS)!.offers.map((o) => o.act)).toEqual(before.map((o) => o.act));
  });
});
