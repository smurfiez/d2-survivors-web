// HOR-9177's release blocker (the legit gate, 7 Dec): a Krampus's Horns made on live before its Blizzard and Holy Freeze
// (20261205.3's row: +4 and the Blizzard on kill), as an online player holds it, worn on the hero and on the Frost Grump.
// Online saves are read as they come, so the old row reached the game's own check raw and read "not what its roll
// makes": the hero stopped counting. Now the old row reads legit everywhere a worn item is judged (items.ts rollMatches,
// OWN_PAST), and a device's save brings it up to the row as it loads (the server's does at SAVE_VERSION 24:
// online/test/saves.test.ts).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { KRAMPUS_HORNS, makeKrampusHorns, readItem, rollMatches, type Item } from '../src/game/items.ts';
import { useItemStats, withUniqueRow, type ItemStatData } from '../src/game/itemStats.ts';
import { gameFlags, gearRecord, mercGameFlags, type MercInput } from '../src/game/leaderboard.ts';
import { loadSave, writeSave, type Save } from '../src/game/meta.ts';
import { onlineItemFault } from '../src/game/online/itemCheck.ts';
import { OWN_PAST } from '../src/game/ownUniques.ts';
import { apply } from '../src/game/saveActions.ts';
import { itemFault, standing, wornFaults } from '../src/game/saveCheck.ts';
import { breaches } from '../src/leaderboard/legit.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { amazonRun, desertMerc } from './leaderboardFixture.ts';

const tables = (() => {
  try {
    return JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData;
  } catch {
    return null;
  }
})();
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const statOf = (item: Item, id: string) => item.stats!.find((s) => s.stat === id);
const CLS = 'sorceress';

/**
 * A Horns as live made it: makeKrampusHorns on the row it had (OWN_PAST, 20261205.2 and .3's first, 20261205.1's
 * second). The roll's code is the same on live (build/20261205.3) and here, so this is live's own item, its defense
 * the one its seed rolled on that row's seven draws, not this row's eight.
 */
const liveHorns = (row = 0) => withUniqueRow(KRAMPUS_HORNS, OWN_PAST[KRAMPUS_HORNS][row], () => makeKrampusHorns())!;

/** The ways an online player holds one: as the tree gave it, tempered on its proc and skills, socketed by Larzuk. */
const MAKES = ['plain', 'tempered', 'socketed', "the tree's", "20261205.1's"] as const;
function make(kind: (typeof MAKES)[number]): Item {
  const plain = liveHorns();
  const tempered = liveHorns();
  tempered.forge = { t: { s0: 2, s6: 2 } };
  const socketed = liveHorns();
  // Larzuk's socket (the legit check holds a unique of its level to one).
  socketed.sockets = 1;
  // The tree's own (HOR-9089), its save action on live's row.
  const save = loadSave(CLS);
  save.christmas = { presents: 12 };
  const given = withUniqueRow(KRAMPUS_HORNS, OWN_PAST[KRAMPUS_HORNS][0], () => apply(save, { kind: 'christmasTree', cls: CLS, seed: 9177 }))!;
  if (!given.ok) throw new Error(given.error);
  const tree = given.save.inventoryByClass[CLS]!.find((it) => it.name === KRAMPUS_HORNS)!;
  return { plain, tempered, socketed, "the tree's": tree, "20261205.1's": liveHorns(1) }[kind];
}

/** A save as an online page holds it, the server's object as it comes: `horns` on her, and on her Frost Grump. */
function wearing(horns: Item): Save {
  const save = loadSave(CLS);
  save.equippedByClass[CLS] = { ...save.equippedByClass[CLS], head: copy(horns) };
  save.mercs = { [CLS]: { active: 'frostGrump', hired: { frostGrump: { name: 0, picks: [], worn: { head: { ...copy(horns), id: `${horns.id}-merc` } } } } } } as unknown as Save['mercs'];
  return save;
}

describe.skipIf(!tables)("a Krampus's Horns made on live, worn online on the next build", () => {
  const seeds = globalThis as { d2sItemSeeds?: boolean };
  beforeAll(() => useItemStats(tables));
  beforeEach(() => {
    seeds.d2sItemSeeds = true;
  });
  afterAll(() => useItemStats(null));

  test("it is live's: the old row, its seed's defense on that row; the game's own check takes it raw, an edited one it doesn't", () => {
    const old = liveHorns();
    expect(statOf(old, 'item_skillonkill')).toMatchObject({ param: 59 });
    expect(statOf(old, 'item_aura')).toBeUndefined();
    expect(rollMatches(old)).toBe(true);
    expect(itemFault(old)).toBeNull();
    // Its seed on this row: the new lines, and a defense of its own (eight draws before it, not seven).
    const now = readItem(copy(old))!;
    expect(statOf(now, 'item_aura')).toBeDefined();
    // Edited past every row it had: its defense, or a line.
    expect(rollMatches({ ...copy(old), defense: (old.defense ?? 0) + 1 })).toBe(false);
    expect(rollMatches({ ...copy(old), stats: old.stats!.map((s) => (s.stat === 'item_maxhp_percent' ? { ...s, value: 25 } : s)) })).toBe(false);
    // Another unique isn't measured against the Horns' old rows.
    expect(rollMatches({ ...copy(old), name: 'Vampire Gaze' })).not.toBe(true);
  });

  test.each(MAKES)("%s, on her and on her Frost Grump: legit, she counts, the record's flags clean, the leaderboard takes it", (kind) => {
    const horns = make(kind);
    const save = wearing(horns);
    expect(itemFault(horns)?.why ?? null).toBeNull();
    expect(onlineItemFault(copy(horns))).toBeNull();
    expect(wornFaults(save)).toEqual([]);
    expect(standing(save, CLS, null)).toEqual({ counts: true });
    const equipped = save.equippedByClass[CLS]!;
    const merc = save.mercs![CLS]!.hired.frostGrump!;
    const flags = [
      ...gameFlags({ cls: CLS, hero: { skills: [], passives: {} } as never, equipped, putAway: {}, charms: [] }),
      ...mercGameFlags({ view: { type: 'frostGrump', worn: merc.worn }, ranks: {}, wares: {} } as unknown as MercInput),
    ];
    expect(flags).toEqual([]);
    // Next's leaderboard rules on a record wearing it, hers and his: neither `gear` nor `merc`.
    const record = amazonRun();
    record.hero.gear = [gearRecord('head', equipped.head!)];
    record.merc = desertMerc({ gear: [gearRecord('head', merc.worn!.head!)] });
    record.flags = flags;
    const reasons = breaches(record, { releases: null, tables: tables as unknown as ItemTables, now: Date.now(), acceptDev: true }).map((b) => b.reason);
    expect(reasons).not.toContain('gear');
    expect(reasons).not.toContain('merc');
  });

  test("offline, a device's save brings it up to the row as it loads, tempers on the lines they raised, and legit", () => {
    const tempered = liveHorns();
    const lines = itemTemperLines(tempered);
    const proc = lines.find((l) => tempered.stats![l.at[0]].stat === 'item_skillonkill')!.key;
    tempered.forge = { t: { s0: 2, [proc]: 2 } };
    writeSave(wearing(tempered));
    const back = loadSave(CLS);
    for (const worn of [back.equippedByClass[CLS]!.head!, back.mercs![CLS]!.hired.frostGrump!.worn!.head!]) {
      expect(statOf(worn, 'item_nonclassskill')).toMatchObject({ value: 3, param: 59 });
      expect(statOf(worn, 'item_aura')).toBeDefined();
      expect(worn.forge).toEqual(tempered.forge);
      expect(itemTemperLines(worn).find((l) => l.key === proc) && worn.stats![itemTemperLines(worn).find((l) => l.key === proc)!.at[0]].stat).toBe('item_nonclassskill');
      expect(itemFault(worn)).toBeNull();
    }
    expect(standing(back, CLS, null)).toEqual({ counts: true });
  });
});
