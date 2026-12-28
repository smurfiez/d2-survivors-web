// HOR-8160 (the owner's option c): a key set's Pandemonium level and an organ set's Uber Tristram are rows of their own
// under the three Terror offers, never in one's place. A set took the first offer that wasn't the farm's, Act I's most
// often, so a hero holding one never saw Act I and couldn't farm its key. The three offers stay acts; spending a set
// stays the player's choice, as only that row's run spends it. The record keeps three offers (the build before reads
// nothing else), the taken level playing in an offer's place; online, the row is the offer the header names, the server
// and the replay take it as the game does, and a run started on the build before is read as it was.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { FINALE_ACT, UBERS } from '../src/game/acts/pandemonium.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { FINALE_ROW, legacyRow, offersShown, takeOffer, UBER_ROW } from '../src/game/cowLevel.ts';
import { bankHero, bankSavedRun, loadSave, type Save } from '../src/game/meta.ts';
import { ruleFault, runFault } from '../src/game/online/runPatch.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { keySet, organSet, pandemoniumItem, takePandemonium, uberLevelFor, uberOf } from '../src/game/pandemonium.ts';
import { freshTierHero, openTerror, readTerrorRecord, startRoll, TERROR_OFFERS, terrorOf, tierCleared, type TerrorOffer } from '../src/game/terror.ts';
import { waypointStarts } from '../src/game/waypointStarts.ts';
import { legacyOffer, waypointStart } from '../tools/replay/start.ts';
import type { GameSave } from '../online/src/rules.ts';
import { seedRandom } from './random.ts';

const CLS: ClassName = 'sorceress';

/** A save with the class's tiers open at 1, its three offers Acts I, III and IV (no farm), with no keys or organs. */
function tierSave(): Save {
  seedRandom(7);
  const save = loadSave(CLS);
  delete save.pandemonium;
  delete save.pandemoniumDone;
  bankHero(save, freshTierHero(CLS));
  openTerror(save, CLS);
  const record = terrorOf(save, CLS)!;
  record.offers = [0, 2, 3].map((act, i) => ({ ...record.offers[i], act, tier: record.open }));
  delete record.offers.find((o) => o.cow)?.cow;
  return save;
}

const giveKeys = (save: Save, n = 1) => {
  for (let i = 0; i < n; i++) for (const code of ['pk1', 'pk2', 'pk3'] as const) takePandemonium(save, pandemoniumItem(code, `${code}key${i}x00mhj2k0`));
};
const giveOrgans = (save: Save, n = 1) => {
  for (let i = 0; i < n; i++) for (const code of ['mbr', 'dhn', 'bey'] as const) takePandemonium(save, pandemoniumItem(code, `${code}org${i}x00mhj2k0`));
};
/** The offers as shown (a build before returned them bare; since, each with its row). */
const shownOffers = (save: Save): TerrorOffer[] => offersShown(save, CLS, terrorOf(save, CLS)!).map((s) => ('offer' in s ? s.offer : (s as TerrorOffer)));

describe('a key set held (HOR-8160)', () => {
  test("Act I's offer is still shown, an act, and the Pandemonium level is a fourth row beside it", () => {
    const save = tierSave();
    giveKeys(save);
    const offers = shownOffers(save);
    expect(offers.slice(0, 3).map((o) => o.act)).toEqual([0, 2, 3]);
    expect(offers.slice(0, 3).some((o) => o.uber || o.finale)).toBe(false);
    expect(offers).toHaveLength(4);
    expect(offers[3].uber).toBe(uberLevelFor(save, keySet(save)!));
    // On the waypoint: Act I's tab has its Terror offer, and the level's row starts by its own row.
    const view = waypointStarts({
      name: 'Sorceress',
      saved: null,
      open: ['normal', 'nightmare', 'hell'],
      kept: () => 90,
      terror: {
        tier: 1,
        hover: [],
        offers: offersShown(save, CLS, terrorOf(save, CLS)!).map(({ row, offer }) => ({ row, act: offer.act, cow: !!offer.cow, ...(offer.uber && { uber: UBERS[offer.uber].name }), affixes: '' })),
      },
    });
    const terrorRows = view.tabs.flatMap((tab) => tab.rows.filter((r) => r.start.kind === 'terror').map((r) => ({ tab: tab.act, label: r.label, start: r.start })));
    expect(terrorRows).toContainEqual({ tab: 0, label: 'Terror 1', start: { kind: 'terror', offer: 0 } });
    expect(terrorRows).toContainEqual({ tab: UBERS[offers[3].uber!].act, label: `${UBERS[offers[3].uber!].name} · Terror 1`, start: { kind: 'terror', offer: UBER_ROW } });
    expect(terrorRows).toHaveLength(4);
  });

  test("Act I's offer taken plays Act I and spends nothing", () => {
    const save = tierSave();
    giveKeys(save);
    const held = structuredClone(save.pandemonium);
    const offer = takeOffer(save, CLS, 0)!;
    expect(offer.act).toBe(0);
    expect(offer.uber).toBeUndefined();
    expect(save.pandemonium).toEqual(held);
  });

  test('the level row spends the keys only as its run begins, in an offer of the three, and is taken again by its row', () => {
    const save = tierSave();
    giveKeys(save, 2);
    const keys = keySet(save)!;
    // Shown again and again, nothing is spent.
    shownOffers(save);
    shownOffers(save);
    expect(keySet(save)).toEqual(keys);
    const offer = takeOffer(save, CLS, UBER_ROW, startRoll(11))!;
    expect(offer).toMatchObject({ uber: uberLevelFor({ ...save, pandemoniumDone: [] } as Save, keys), keys: [...keys] });
    const record = terrorOf(save, CLS)!;
    expect(record.offers).toHaveLength(TERROR_OFFERS);
    expect(record.offers[record.playing!]).toEqual(offer);
    expect(keySet(save)).toEqual(['pk1key1x00mhj2k0', 'pk2key1x00mhj2k0', 'pk3key1x00mhj2k0']);
    // Under way, it's its own row by the offer it plays in; no second level row for the set still held.
    const shown = offersShown(save, CLS, record);
    expect(shown.filter((s) => s.offer.uber)).toEqual([{ row: record.playing, offer }]);
    expect(shown).toHaveLength(3);
    // CONTINUE's way again by its row: the same run, no second set spent.
    const again = takeOffer(save, CLS, UBER_ROW, startRoll(12))!;
    expect(again.uber).toBe(offer.uber);
    expect(keySet(save)).toEqual(['pk1key1x00mhj2k0', 'pk2key1x00mhj2k0', 'pk3key1x00mhj2k0']);
  });

  test('without a set its row is none, and taking it starts nothing', () => {
    const save = tierSave();
    expect(shownOffers(save)).toHaveLength(3);
    const before = structuredClone(terrorOf(save, CLS));
    expect(takeOffer(save, CLS, UBER_ROW)).toBeNull();
    expect(takeOffer(save, CLS, FINALE_ROW)).toBeNull();
    expect(terrorOf(save, CLS)).toEqual(before);
  });
});

describe('an organ set and a key set together', () => {
  test('two rows under the three acts; each spends only its own set, the other row staying', () => {
    const save = tierSave();
    giveKeys(save);
    giveOrgans(save);
    const shown = offersShown(save, CLS, terrorOf(save, CLS)!);
    expect(shown.map((s) => s.row)).toEqual([0, 1, 2, UBER_ROW, FINALE_ROW]);
    expect(shown.slice(0, 3).map((s) => s.offer.act)).toEqual([0, 2, 3]);
    expect(shown[4].offer).toMatchObject({ finale: true, act: FINALE_ACT });
    const organs = organSet(save);
    // The level first: the organs stay, and Uber Tristram's row with them.
    const level = takeOffer(save, CLS, UBER_ROW)!;
    expect(level.uber).toBeDefined();
    expect(keySet(save)).toBeNull();
    expect(organSet(save)).toEqual(organs);
    expect(offersShown(save, CLS, terrorOf(save, CLS)!).map((s) => s.row)).toContain(FINALE_ROW);
    const raw = structuredClone(terrorOf(save, CLS)!);
    expect(readTerrorRecord(raw, true)).toEqual(raw);
    // Cleared: new offers, three acts, and Uber Tristram's row still there.
    tierCleared(save, CLS, 1);
    const next = offersShown(save, CLS, terrorOf(save, CLS)!);
    expect(next.map((s) => s.row)).toEqual([...next.slice(0, 3).map((s) => s.row), FINALE_ROW]);
    expect(next.slice(0, 3).every((s) => !s.offer.uber && !s.offer.finale)).toBe(true);
    const finale = takeOffer(save, CLS, FINALE_ROW)!;
    expect(finale).toMatchObject({ finale: true, organs: [...organs!] });
    expect(organSet(save)).toBeNull();
    expect(terrorOf(save, CLS)!.offers).toHaveLength(TERROR_OFFERS);
  });
});

describe('the record, read by the build before and by this one', () => {
  test('a record from the build before, a level taken in the first offer, reads the same and is taken again by its row', () => {
    const save = tierSave();
    giveKeys(save);
    const keys = keySet(save)!;
    // As the build before wrote it: the first offer turned into the level, the keys spent.
    const record = terrorOf(save, CLS)!;
    const level = uberLevelFor(save, keys);
    record.offers[0] = uberOf(record.offers[0], level, keys);
    delete save.pandemonium;
    const raw = structuredClone(record);
    expect(readTerrorRecord(raw, true)).toEqual(raw);
    const shown = offersShown(save, CLS, record);
    expect(shown.find((s) => s.offer.uber)).toEqual({ row: 0, offer: record.offers[0] });
    expect(takeOffer(save, CLS, UBER_ROW)).toMatchObject({ uber: level, keys: [...keys] });
    expect(terrorOf(save, CLS)!.playing).toBe(0);
  });

  test('every row this build takes leaves three offers, each read the same (the reader is the build before\'s)', () => {
    for (const row of [0, 1, 2, UBER_ROW, FINALE_ROW]) {
      const save = tierSave();
      giveKeys(save);
      giveOrgans(save);
      expect(takeOffer(save, CLS, row)).not.toBeNull();
      const raw = structuredClone(terrorOf(save, CLS)!);
      expect(raw.offers).toHaveLength(TERROR_OFFERS);
      expect(readTerrorRecord(raw, true)).toEqual(raw);
      // Stored and read back (not strict), as the save's load reads it.
      expect(readTerrorRecord(JSON.parse(JSON.stringify(raw)), false)).toEqual(raw);
    }
  });
});

describe('online', () => {
  /** A job for the replay's start: a Terror run whose act header names `offer`, with this build's `rows` or not. */
  const job = (offer: number, rows: boolean) => ({ kind: 'terror', difficulty: 'hell', tier: 1, cls: CLS, acts: [{ n: 1, header: { act: 0, online: { offer, ...(rows && { rows: true }) } } }], batches: [{ act: 1, count: 30 }] });

  test("the level row's start: allowed, read as an uber, its batch's keys and offer accepted, and replayed the same", () => {
    const start = tierSave();
    giveKeys(start);
    const seed = 0x5eed;
    start.unlocked = { ...start.unlocked, [CLS]: 'hell' };
    expect(serverRules.mayStart(start as unknown as GameSave, CLS, 'terror', 'hell', 1)).toBeNull();
    expect(serverRules.uberRun(start as unknown as GameSave, CLS, { offer: UBER_ROW, seed })).toBe(true);
    expect(serverRules.uberRun(start as unknown as GameSave, CLS, { offer: 0, seed })).toBe(false);
    // The live game takes it (Game.ts startTerror) and writes the save; the server's rules accept what changed.
    const live = structuredClone(start);
    bankSavedRun(live, CLS);
    const offer = takeOffer(live, CLS, UBER_ROW, startRoll(seed))!;
    expect(offer.uber).toBeDefined();
    expect(ruleFault(start, live, CLS)).toBeNull();
    expect(runFault(start, live, { kind: 'terror', acts: 1, tier: 1 })).toBeNull();
    // The replay starts as the header names it, and takes the same.
    const named = job(UBER_ROW, true);
    expect(legacyOffer(named)).toBe(false);
    const begin = waypointStart(named, start as unknown as Record<string, unknown>);
    expect(begin).toEqual({ kind: 'terror', offer: UBER_ROW });
    const replay = structuredClone(start);
    bankSavedRun(replay, CLS);
    expect(takeOffer(replay, CLS, (begin as { offer: number }).offer, startRoll(seed))).toEqual(offer);
    expect(replay).toEqual(live);
  });

  test('a run started on the build before, its first offer taken as the level, is read as the level', () => {
    const start = tierSave();
    giveKeys(start);
    const named = job(0, false);
    expect(legacyOffer(named)).toBe(true);
    expect(legacyOffer({ acts: [{ n: 1, header: { act: 0 } }] })).toBe(true);
    expect(legacyRow(start, CLS, 0)).toBe(UBER_ROW);
    expect(legacyRow(start, CLS, 1)).toBe(1);
    expect(serverRules.uberRun(start as unknown as GameSave, CLS, { offer: 0, seed: 1, legacy: true })).toBe(true);
    expect(serverRules.uberRun(start as unknown as GameSave, CLS, { offer: 1, seed: 1, legacy: true })).toBe(false);
    // The organs, the next offer, as that build turned it.
    giveOrgans(start);
    expect(legacyRow(start, CLS, 1)).toBe(FINALE_ROW);
    expect(legacyRow(start, CLS, 2)).toBe(2);
    // What it took, the save it wrote, as that build wrote it: the level in the first offer.
    const live = structuredClone(start);
    const offer = takeOffer(live, CLS, legacyRow(start, CLS, 0))!;
    expect(terrorOf(live, CLS)!.playing).toBe(0);
    expect(offer.uber).toBeDefined();
    expect(ruleFault(start, live, CLS)).toBeNull();
  });
});

// HOR-8460: Uber Tristram from a Terror offer, refused "a run can't change pandemonium" at batch 2 on live. A batch held
// on a stale copy (sync.ts pendingBase, a re-draft's roll waiting) carried no take, so the take first reached the server
// in the batch of the Prime Evils' fall, whose clear (win.ts winAtFall, tierCleared) had rolled the offers anew: the
// organs spent, no offer holding them. A player's run, its offers as logged.
describe('the take and the fall in one batch (HOR-8460)', () => {
  const seed = 0x8460;
  /** The server's save before the batch: T200 open, offers Acts III, IV and V, an organ set and two Terror keys. */
  const before = () => {
    const save = tierSave();
    const record = terrorOf(save, CLS)!;
    record.open = record.best = 200;
    record.cleared = 199;
    record.offers = [2, 3, 4].map((act) => ({ tier: 200, act, affixes: [] }));
    for (const [code, id] of [['bey', '92ej5108mwu5cclr'], ['dhn', 'bl62dqizmwu8m49h'], ['mbr', 'he5euur4mwu8e0j5'], ['pk3', '60i2bxugmwtbmco5'], ['pk3', 'wkkjubjimwu7fm7h']] as const) takePandemonium(save, pandemoniumItem(code, id));
    return save;
  };
  /** The page's save at the fall: the row `row` taken as Game.ts startTerror takes it, then its tier cleared. */
  const fallen = (start: Save, row: number) => {
    const live = structuredClone(start);
    bankSavedRun(live, CLS);
    const offer = takeOffer(live, CLS, row, startRoll(seed))!;
    tierCleared(live, CLS, offer.uber || offer.finale ? Math.min(offer.tier, 100) : offer.tier);
    return live;
  };
  const writes = (start: Save, after: Save, take: { offer: number; seed: number } | null) => serverRules.runWriteFault(start as unknown as GameSave, after as unknown as GameSave, CLS, { start: start as unknown as GameSave, found: 0, take });

  test("its own organ set spent with its offer rolled away by the fall: accepted, as logged", () => {
    const start = before();
    const live = fallen(start, FINALE_ROW);
    // What the refusal logged: the organs gone, the keys kept, three new offers at T200 with no Uber Tristram, none playing.
    expect(live.pandemonium).toEqual({ pk3: ['60i2bxugmwtbmco5', 'wkkjubjimwu7fm7h'] });
    expect(terrorOf(live, CLS)!.offers.map((o) => [o.tier, !!o.finale])).toEqual([[200, false], [200, false], [200, false]]);
    expect(terrorOf(live, CLS)!.playing).toBeUndefined();
    // Without the run's take the set is no offer's, as it was refused; with it, the run's own.
    expect(ruleFault(start, live, CLS)).toBe('pandemonium');
    expect(writes(start, live, { offer: FINALE_ROW, seed })).toBeNull();
  });

  test('a set the run never took is still refused', () => {
    const start = before();
    // An act's offer taken, the organs taken out all the same.
    const live = fallen(start, 0);
    delete live.pandemonium!.mbr;
    delete live.pandemonium!.dhn;
    delete live.pandemonium!.bey;
    expect(writes(start, live, { offer: 0, seed })).toBe('pandemonium');
    expect(writes(start, live, null)).toBe('pandemonium');
    // Uber Tristram taken, and a second organ set spent beside its own: its own set is one, never two.
    const two = before();
    for (const code of ['mbr', 'dhn', 'bey'] as const) takePandemonium(two, pandemoniumItem(code, `${code}org9x00mhj2k0`));
    const both = fallen(two, FINALE_ROW);
    for (const code of ['mbr', 'dhn', 'bey'] as const) delete both.pandemonium![code];
    expect(writes(two, both, { offer: FINALE_ROW, seed })).toBe('pandemonium');
    // Its own set once more, after a batch carried its take: the server holds it spent, so nothing is spent again.
    const taken = structuredClone(two);
    bankSavedRun(taken, CLS);
    takeOffer(taken, CLS, FINALE_ROW, startRoll(seed));
    const again = structuredClone(taken);
    for (const code of ['mbr', 'dhn', 'bey'] as const) delete again.pandemonium![code];
    expect(writes(taken, again, { offer: FINALE_ROW, seed })).toBe('pandemonium');
  });

  test("a Pandemonium level's key set, the same", () => {
    const start = before();
    giveKeys(start);
    const live = fallen(start, UBER_ROW);
    expect(keySet(live)).toBeNull();
    expect(terrorOf(live, CLS)!.offers.some((o) => o.uber)).toBe(false);
    expect(ruleFault(start, live, CLS)).toBe('pandemonium');
    expect(writes(start, live, { offer: UBER_ROW, seed })).toBeNull();
  });
});
