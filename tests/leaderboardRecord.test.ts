// A leaderboard run's record (HOR-2716, src/leaderboard/record.ts) and its integrity checks (integrity.ts): what a
// good one keeps, what the open internet could send instead, and each flag's case, a hero from before the chest cap
// first.
import { describe, expect, test } from 'vitest';
import { attributesAddUp, historyPoints, levelFits, mercFits, overPoints, recordFlags, unionFlags } from '../src/leaderboard/integrity.ts';
import { blockedName, cleanName, nameProblem } from '../src/leaderboard/name.ts';
import { boardKey, HC_RECORD, parseBoardKey, RECORD_VERSION, validateRecord, type RunRecord } from '../src/leaderboard/record.ts';
import { TIER_TIME_FLOOR, xpForLevel } from '../src/leaderboard/rules.ts';
import { amazonRun, amazonRunV1, charmWindow, desertMerc, tierRun } from './leaderboardFixture.ts';
import { itemName, packItem, readPacked, unpackItem } from '../src/leaderboard/pack.ts';
import { LeaderboardIndex, packBuild, unpackBuild } from '../src/leaderboard/board.ts';
import { mercHires } from '../src/landing/lbShape.ts';
import { mercDoll, mercPickIcon, mercRows } from '../src/landing/lbHero.ts';

const valid = (raw: unknown) => {
  const r = validateRecord(raw);
  if ('error' in r) throw new Error(`refused: ${r.error}`);
  return r;
};
const refused = (raw: unknown) => {
  const r = validateRecord(raw);
  return 'error' in r ? r.error : null;
};
const edit = (f: (r: Record<string, any>) => void) => {
  const r = structuredClone(amazonRun()) as unknown as Record<string, any>;
  f(r);
  return r;
};

describe("the pace's sources (HOR-3152)", () => {
  const pace = { kills: 900, seconds: 300, damage: 1_000_000, damageSeconds: 300 };
  const withSources = (sources: unknown, v: 4 | 5 = 5) => amazonRun({ v, pace: { ...pace, sources } as never });

  test('kept as sent: a key and its whole damage, the biggest first', () => {
    const sources = [
      ['blizzard', 600_000],
      ['gear item_0', 200_000],
      ['merc', 150_000],
    ];
    expect(valid(withSources(sources)).pace).toEqual({ ...pace, sources });
    // None sent, none kept.
    expect(valid(amazonRun({ v: 5, pace })).pace).toEqual(pace);
  });

  test('refused past eight, with a bad key or damage, a key twice, past the total, or before version 5', () => {
    const nine = Array.from({ length: 9 }, (_, i) => [`skill${i}`, 1]);
    expect(refused(withSources(nine))).toBe('pace');
    expect(refused(withSources([['<b>', 1]]))).toBe('pace');
    expect(refused(withSources([['', 1]]))).toBe('pace');
    expect(refused(withSources([['blizzard', 1.5]]))).toBe('pace');
    expect(refused(withSources([['blizzard', -1]]))).toBe('pace');
    expect(refused(withSources([['blizzard', 1, 2]]))).toBe('pace');
    expect(refused(withSources({ blizzard: 1 }))).toBe('pace');
    expect(
      refused(
        withSources([
          ['blizzard', 1],
          ['blizzard', 1],
        ]),
      ),
    ).toBe('pace');
    expect(refused(withSources([['blizzard', 2_000_000]]))).toBe('pace');
    expect(refused(withSources([['blizzard', 1]], 4))).toBe('pace');
  });
});

describe('the record', () => {
  test('a good one comes through as it was sent', () => {
    // An older build's (version 3) comes back as this version's (HOR-3060).
    const r = amazonRun();
    expect(valid(JSON.parse(JSON.stringify(r)))).toEqual({ ...r, v: RECORD_VERSION });
    const t = tierRun(37, 412.3, { act: 'cows', replay: true });
    expect(valid(t)).toEqual({ ...t, v: RECORD_VERSION });
  });

  test('anything else is refused whole, with a fixed code', () => {
    expect(refused(null)).toBe('not_an_object');
    expect(refused([])).toBe('not_an_object');
    expect(refused(edit((r) => (r.extra = 1)))).toBe('unknown_field');
    expect(refused(edit((r) => (r.v = HC_RECORD + 1)))).toBe('version');
    // Version 7 is a Hardcore run's alone (HOR-3540): without its mode and life record it's refused; and no other
    // version may say it's Hardcore's.
    expect(refused(edit((r) => (r.v = HC_RECORD)))).toBe('mode');
    expect(refused(edit((r) => ((r as { mode?: string }).mode = 'hc')))).toBe('mode');
    expect(refused(edit((r) => (r.runId = 'short')))).toBe('run_id');
    expect(refused(edit((r) => (r.player = '<script>alert(1)</script>')))).toBe('player');
    expect(refused(edit((r) => (r.build = 'x'.repeat(41))))).toBe('build');
    expect(refused(edit((r) => (r.platform = 'console')))).toBe('platform');
    expect(refused(edit((r) => (r.endedAt = 'yesterday')))).toBe('ended_at');
    expect(refused(edit((r) => (r.board = { kind: 'tier', tier: 0 })))).toBe('board');
    expect(refused(edit((r) => (r.board = { kind: 'difficulty', difficulty: 'inferno' })))).toBe('board');
    expect(refused(edit((r) => (r.time = -1)))).toBe('time');
    expect(refused(edit((r) => (r.time = Number.NaN)))).toBe('time');
    // A tier's act only on a tier's board.
    expect(refused(edit((r) => (r.act = 2)))).toBe('act');
    expect(refused(edit((r) => (r.hero.class = 'monk')))).toBe('class');
    expect(refused(edit((r) => (r.hero.level = 100)))).toBe('level');
    expect(refused(edit((r) => (r.hero.skills = Array.from({ length: 11 }, () => r.hero.skills[0]))))).toBe('skills');
    expect(refused(edit((r) => (r.hero.skills[0].id = 'drop table')))).toBe('skills');
    expect(refused(edit((r) => (r.hero.attributes.luck = 5)))).toBe('attributes');
    expect(refused(edit((r) => (r.hero.gear[0].slot = 'tail')))).toBe('gear');
    expect(refused(edit((r) => (r.hero.gear[0].lines = [])))).toBe('gear');
    expect(refused(edit((r) => (r.hero.gear[0].item.r = 'x')))).toBe('gear');
    expect(refused(edit((r) => (r.hero.gear[0].item.m = [['allSkills', 'lots']])))).toBe('gear');
    expect(refused(edit((r) => (r.hero.gear[0].item = { big: 'x'.repeat(7000) })))).toBe('gear');
    expect(refused(edit((r) => (r.hero.gear[0].item = { deep: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } } })))).toBe('gear');
    // A version 1 record's lines are held as they were.
    const old = (f: (r: Record<string, any>) => void) => {
      const r = amazonRunV1() as Record<string, any>;
      f(r);
      return refused(r);
    };
    expect(old(() => {})).toBeNull();
    expect(old((r) => (r.hero.gear[0].lines[0].color = 'gold'))).toBe('gear');
    expect(old((r) => (r.hero.gear[0].lines[0].text = 'x'.repeat(161)))).toBe('gear');
    expect(old((r) => (r.hero.gear[0].item = { id: 'x' }))).toBe('gear');
    expect(refused(edit((r) => (r.flags = ['cheater'])))).toBe('flags');
    expect(refused(edit((r) => (r.hero.numbers.life = Infinity)))).toBe('numbers');
  });

  test('text is cleaned of what could hide or reorder it', () => {
    const r = valid(edit((r) => (r.hero.gear[0].item.n = 'Peasant‮ Crown​')));
    expect(r.hero.gear[0].item.n).toBe('Peasant Crown');
  });

  test("a name the rule refuses is dropped, not the run", () => {
    expect(valid(edit((r) => (r.name = 'x'))).name).toBeNull();
    expect(valid(edit((r) => (r.name = '<b>hi</b>'))).name).toBeNull();
    expect(valid(edit((r) => (r.name = 'Hitler'))).name).toBeNull();
    expect(valid(edit((r) => (r.name = '  Akara '))).name).toBe('Akara');
  });

  test('board keys', () => {
    expect(boardKey({ kind: 'difficulty', difficulty: 'nightmare' })).toBe('nightmare');
    expect(boardKey({ kind: 'tier', tier: 12 })).toBe('tier-12');
    expect(parseBoardKey('tier-12')).toEqual({ kind: 'tier', tier: 12 });
    expect(parseBoardKey('hell')).toEqual({ kind: 'difficulty', difficulty: 'hell' });
    for (const bad of ['tier-0', 'tier-01', 'tier-10000', 'tier-x', 'Hell', '']) expect(parseBoardKey(bad)).toBeNull();
  });
});

describe('names', () => {
  test('2-15 characters: letters (English/Korean), numbers, and hyphens/underscores inside (not at ends)', () => {
    for (const ok of ['Ab', '12', 'Kashya', 'Ak4ra', 'Smurf123', 'Blood-Raven', 'Iron_Wolf', 'A-k-a', 'Blood_Raven-2', '아마존', 'Lady바알99']) {
      expect(cleanName(ok)).toBe(ok);
    }
    for (const bad of ['A', 'ABCDEFGHIJKLMNOP', '-Akara', 'Akara-', '_Akara', 'Akara_', 'Ak ara', 'Ak@ra', '', 42]) {
      expect(cleanName(bad)).toBeNull();
    }
    expect(nameProblem('A')).toBe('length');
    expect(nameProblem('Ak ara')).toBe('letters');
    expect(nameProblem('-Akara')).toBe('letters');
    expect(nameProblem('Ak4ra')).toBeNull();
  });

  test('slurs are refused, ordinary words that hold a short one are not', () => {
    for (const bad of ['Nigger', 'NIIIGGER', 'xFaggotx', 'Nazi', 'Pedo-Bear', '병신']) expect(blockedName(bad)).toBe(true);
    for (const ok of ['Grapes', 'Torpedo', 'Spicy', 'Scunthorpe', 'Kashya']) expect(blockedName(ok)).toBe(false);
  });
});

describe('the integrity checks', () => {
  test('a hero at D2\'s cap passes every check', () => {
    const r = amazonRun();
    expect(historyPoints(r.hero.points)).toBe(475);
    expect(recordFlags(r)).toEqual([]);
  });

  test('points: a hero from before the chest cap, with more than D2 gives at her level', () => {
    // 20261019's chests banked five a pick with no bound: 720 at level 91 (docs/audits/2026-10-20-chests.md).
    const r = amazonRun();
    r.hero.points.cards.vitality += 4;
    r.hero.attributes.vitality += 20;
    // Twenty over is allowed (POINTS_GRACE, the owner, 28 Oct, HOR-4068): 525 at level 99.
    expect(overPoints(r)).toBe(false);
    r.hero.points.cards.vitality += 1;
    r.hero.attributes.vitality += 5;
    expect(overPoints(r)).toBe(true);
    expect(attributesAddUp(r.hero)).toBe(true);
    expect(recordFlags(r)).toEqual(['points']);
    // Every board allows all three Tomes (HOR-2926): a tier's, and a Hell hero's Normal replay, at the cap pass.
    expect(overPoints(amazonRun({ board: { kind: 'tier', tier: 3 } }))).toBe(false);
    expect(overPoints(amazonRun({ board: { kind: 'difficulty', difficulty: 'normal' } }))).toBe(false);
  });

  test("attributes: an altered save whose attributes don't add up", () => {
    const r = amazonRun();
    r.hero.attributes.strength = 300;
    expect(recordFlags(r)).toEqual(['attributes']);
    // Charsi's part ranks are parts of points.
    const part = amazonRun();
    part.hero.points.charsi.energy = 52.5;
    part.hero.attributes.energy = 52.5;
    expect(attributesAddUp(part.hero)).toBe(true);
  });

  test('level: experience past what the level needs, or no level D2 has', () => {
    expect(levelFits({ level: 93, xp: xpForLevel(93) + 10 })).toBe(false);
    expect(levelFits({ level: 99, xp: xpForLevel(99) })).toBe(true);
    expect(levelFits({ level: 0, xp: 0 })).toBe(false);
  });

  test("time: faster than the bosses come, a tier's once its waves are in (HOR-3067)", () => {
    expect(recordFlags(amazonRun({ time: 1799 }))).toEqual(['time']);
    expect(recordFlags(amazonRun({ time: 1800 }))).toEqual([]);
    expect(recordFlags(tierRun(5, TIER_TIME_FLOOR - 1))).toEqual(['time']);
    expect(recordFlags(tierRun(5, TIER_TIME_FLOOR + 1))).toEqual([]);
  });

  test('skills and gear: more than the slots hold, one twice', () => {
    const r = amazonRun();
    r.hero.slots = 2;
    expect(recordFlags(r)).toEqual(['skills']);
    const g = amazonRun();
    g.hero.gear.push(structuredClone(g.hero.gear[0]));
    expect(recordFlags(g)).toEqual(['gear']);
  });

  test("the game's flags and the record's together, in one order", () => {
    expect(unionFlags(['gear', 'points'], ['time', 'points'])).toEqual(['points', 'time', 'gear']);
  });
});

/** Every flag the checks know, for the type check. */
export const ALL: RunRecord['flags'] = ['points', 'attributes', 'level', 'time', 'gear', 'skills'];

describe('her Charms window (HOR-1367, version 3)', () => {
  const withCharms = (charms: unknown, v = 3) => validateRecord({ ...JSON.parse(JSON.stringify(amazonRun())), v, hero: { ...JSON.parse(JSON.stringify(amazonRun().hero)), charms } });
  const error = (r: ReturnType<typeof validateRecord>) => ('error' in r ? r.error : null);

  test('a run carries her charms on their cells; one from before charms, or a hero with none, stays valid', () => {
    const read = withCharms(charmWindow());
    expect(error(read)).toBeNull();
    expect((read as RunRecord).hero.charms).toEqual(charmWindow());
    const none = validateRecord(JSON.parse(JSON.stringify(amazonRun())));
    expect('error' in none ? none.error : 'charms' in none.hero).toBe(false);
  });

  test('a record from before version 3 with charms, or a malformed window, is refused whole', () => {
    expect(error(withCharms(charmWindow(), 2))).toBe('charms');
    expect(error(withCharms('charms'))).toBe('charms');
    expect(error(withCharms(Array.from({ length: 33 }, () => charmWindow()[1])))).toBe('charms');
    const one = charmWindow()[1];
    expect(error(withCharms([{ ...one, at: [8, 0] }]))).toBe('charms');
    expect(error(withCharms([{ ...one, at: [0, 4] }]))).toBe('charms');
    expect(error(withCharms([{ ...one, at: [0.5, 0] }]))).toBe('charms');
    expect(error(withCharms([{ ...one, at: [0] }]))).toBe('charms');
    expect(error(withCharms([{ ...one, extra: 1 }]))).toBe('charms');
    expect(error(withCharms([{ ...one, item: { ...one.item, r: 'x' } }]))).toBe('charms');
    expect(error(withCharms([{ at: [0, 0] }]))).toBe('charms');
  });
});

describe('her mercenary (HOR-2716)', () => {
  test('a run carries him as he stood; one from before him, or with none, stays valid', () => {
    const merc = desertMerc();
    const valid = validateRecord(JSON.parse(JSON.stringify(amazonRun({ merc }))));
    expect('error' in valid ? valid.error : null).toBeNull();
    expect((valid as RunRecord).merc).toEqual(merc);
    const old = validateRecord(JSON.parse(JSON.stringify(amazonRun())));
    expect('error' in old ? old.error : 'merc' in old).toBe(false);
    const none = validateRecord({ ...JSON.parse(JSON.stringify(amazonRun())), merc: null });
    expect('error' in none ? none.error : 'merc' in none).toBe(false);
  });

  // HOR-8921: a pick's level is his type's for his level plus his gear's +to All Skills (mercView.ts mercPick, HOR-2706),
  // and since his amulet and two rings (HOR-8679) a Desert Mercenary in Seraph's Hymn and two Stones of Jordan stood
  // at Jab 110 and Might 105 on live. Refused at 99, every Terror win of his hero kept no record and placed nowhere.
  test("his picks past 99 with his gear's +to All Skills stay valid", () => {
    const merc = { ...desertMerc(), picks: [{ id: 'jab', name: 'Jab', level: 110, opensAt: 1 }, { id: 'might', name: 'Might', level: 105, opensAt: 1 }] };
    const valid = validateRecord(JSON.parse(JSON.stringify(amazonRun({ merc }))));
    expect('error' in valid ? valid.error : null).toBeNull();
    expect((valid as RunRecord).merc?.picks.map((p) => p.level)).toEqual([110, 105]);
  });

  test('a malformed one is refused whole, as a malformed hero is', () => {
    const refused = (merc: unknown) => {
      const r = validateRecord({ ...JSON.parse(JSON.stringify(amazonRun())), merc });
      return 'error' in r ? r.error : null;
    };
    expect(refused({ ...desertMerc(), type: 'necromancer' })).toBe('merc');
    expect(refused({ ...desertMerc(), level: 0 })).toBe('merc');
    expect(refused({ ...desertMerc(), level: 150 })).toBe('merc');
    expect(refused({ ...desertMerc(), extra: 1 })).toBe('merc');
    expect(refused({ ...desertMerc(), picks: [...desertMerc().picks, { id: 'thorns', name: 'Thorns', level: 1, opensAt: 1 }] })).toBe('merc');
    expect(refused({ ...desertMerc(), stats: { ...desertMerc().stats, damage: [1] } })).toBe('merc');
    expect(refused({ ...desertMerc(), stats: { ...desertMerc().stats, resist: { fire: 'a lot' } } })).toBe('merc');
    expect(refused({ ...desertMerc(), ranks: { life: -1, resist: 0, defense: 0 } })).toBe('merc');
    expect(refused({ ...desertMerc(), gear: [{ ...desertMerc().gear[0], slot: 'cape' }] })).toBe('merc');
    expect(refused('Abdul')).toBe('merc');
  });

  test('integrity: a level past hers or under his hire level, picks not of his type, gear in a slot he has not', () => {
    const flags = (merc: ReturnType<typeof desertMerc>, level = 93) => recordFlags(amazonRun({ merc, hero: { ...amazonRun().hero, level } }));
    expect(flags(desertMerc())).toEqual([]);
    expect(mercFits(amazonRun())).toBe(true);
    // His level is hers, to D2's 98.
    expect(flags(desertMerc({ level: 94 }))).toEqual(['merc']);
    expect(flags(desertMerc({ level: 98 }), 99)).not.toContain('merc');
    expect(flags(desertMerc({ level: 99 }), 99)).toContain('merc');
    // The Desert Mercenary joins at 9.
    expect(flags(desertMerc({ level: 8 }))).toEqual(['merc']);
    // Two of his pool, one aura at most.
    expect(flags(desertMerc({ picks: [{ id: 'fireBall', name: 'Fire Ball', level: 5, opensAt: 12 }] }))).toEqual(['merc']);
    expect(flags(desertMerc({ picks: [{ id: 'might', name: 'Might', level: 5, opensAt: 1 }, { id: 'prayer', name: 'Prayer', level: 5, opensAt: 1 }] }))).toEqual(['merc']);
    expect(flags(desertMerc({ picks: [{ id: 'jab', name: 'Jab', level: 5, opensAt: 1 }, { id: 'jab', name: 'Jab', level: 5, opensAt: 1 }] }))).toEqual(['merc']);
    // His slots: D2's four and an amulet and two rings since HOR-8679, no gloves, no shield for a spearman, one item a slot.
    const helm = desertMerc().gear[0];
    expect(flags(desertMerc({ gear: [{ ...helm, slot: 'gloves' }] }))).toEqual(['merc']);
    expect(flags(desertMerc({ gear: [helm, { ...helm, slot: 'ring1' }, { ...helm, slot: 'ring2' }, { ...helm, slot: 'amulet' }] }))).toEqual([]);
    expect(flags(desertMerc({ gear: [{ ...helm, slot: 'shield' }] }))).toEqual(['merc']);
    expect(flags(desertMerc({ type: 'ironWolf', picks: [], gear: [{ ...helm, slot: 'shield' }] }))).toEqual([]);
    expect(flags(desertMerc({ gear: [helm, helm] }))).toEqual(['merc']);
  });

  test("the merc's flag joins the hero's in FLAGS' order", () => {
    expect(unionFlags(['merc'], ['points'])).toEqual(['points', 'merc']);
  });
});

describe("her mercenary in the statistics and on the website's run (HOR-2716)", () => {
  const stored = (r: RunRecord, i: number) => ({ ...r, runId: `r_merc_${String(i).padStart(14, '0')}`, receivedAt: r.endedAt });

  test('each class its most hired, a run with none counted in the share; the type most hired over all', () => {
    const index = new LeaderboardIndex();
    const runs = [
      amazonRun({ merc: desertMerc() }),
      amazonRun({ merc: desertMerc() }),
      amazonRun({ merc: desertMerc({ type: 'rogue', typeName: 'Rogue Scout', picks: [], gear: [] }) }),
      amazonRun(),
    ];
    runs.forEach((r, i) => index.add(index.summarize(stored(r, i))));
    const stats = index.stats();
    expect(stats.mercs?.amazon).toEqual({
      types: [
        { id: 'desert', name: 'Desert Mercenary', runs: 2, share: 0.5 },
        { id: 'rogue', name: 'Rogue Scout', runs: 1, share: 0.25 },
      ],
      none: 1,
    });
    const hires = mercHires(stats);
    expect(hires.rows).toEqual([{ cls: 'amazon', type: 'desert', name: 'Desert Mercenary', share: 0.5, runs: 2 }]);
    expect(hires.most?.type).toBe('desert');
    // A service from before him answers no mercs: no chart.
    expect(mercHires({ ...stats, mercs: undefined }).rows).toEqual([]);
  });

  test("his panel: three slots for a spearman, four with a left hand, then an amulet and two rings (HOR-8679); his rows as the game's; Jab's icon the Amazon's", () => {
    expect(mercDoll(desertMerc()).map((s) => [s.slot, s.gear?.item.n ?? null])).toEqual([
      ['weapon', null],
      ['head', "Andariel's Visage"],
      ['body', null],
      ['amulet', null],
      ['ring1', null],
      ['ring2', null],
    ]);
    expect(mercDoll(desertMerc({ type: 'ironWolf' })).map((s) => s.slot)).toEqual(['weapon', 'head', 'body', 'shield', 'amulet', 'ring1', 'ring2']);
    const rows = mercRows(desertMerc());
    expect(rows.map((r) => [r.label, r.value, r.color])).toEqual([
      ['Strength', '180', 'white'],
      ['Dexterity', '120', 'white'],
      ['Damage', '2100-2600', 'white'],
      ['Defense', '1450', 'white'],
      ['Fire Resist', '45%', 'white'],
      ['Cold Resist', '75%', 'white'],
      ['Lightning Resist', '60%', 'white'],
      ['Poison Resist', '-10%', 'red'],
    ]);
    expect(mercRows(desertMerc({ stats: { ...desertMerc().stats, damage: [52_000, 56_400] } }))[2].value).toBe('52k-56k');
    expect(mercPickIcon(desertMerc(), 'jab')).toBeTruthy();
    expect(mercPickIcon(desertMerc(), 'might')).toBeTruthy();
    expect(mercPickIcon(desertMerc({ type: 'ironWolf' }), 'enchant')).toBeTruthy();
  });
});

describe('a compact record (storage revised 24 Oct)', () => {
  test("an item packs and unpacks to the save's own: a unique's stats, every other item's mods, flags and poison's length", () => {
    const unique = { id: 'a1b2c3d4e5f6g7h8', base: 'Shako', type: 'head', rarity: 'unique', name: 'Harlequin Crest', level: 99, mods: [{ stat: 'allSkills', value: 2 }], stats: [{ stat: 'item_allskills', value: 2 }, { stat: 'item_skillonhit', value: 33, param: 87, level: 1 }], defense: 141 };
    const rare = { id: 'z9y8x7w6v5u4t3s2', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Gale Grip', level: 70, mods: [{ stat: 'attackDamage', value: 15, implicit: true }, { stat: 'poisonMinDamage', value: 40, length: 75 }, { stat: 'poisonMaxDamage', value: 40 }, { stat: 'fcr', value: 10, auto: true }] };
    const u = packItem(unique)!;
    expect(u).toEqual({ i: 'a1b2c3d4e5f6g7h8', b: 'Shako', t: 'head', r: 'u', n: 'Harlequin Crest', l: 99, s: [['item_allskills', 2], ['item_skillonhit', 33, 87, 1]], d: 141 });
    // A unique's mods follow from its stats (items.ts upgradeItem): it comes back with none, to be worked out again.
    expect(unpackItem(u)).toEqual({ ...unique, mods: [] });
    const r = packItem(rare)!;
    expect(r.m).toEqual([['attackDamage', 15, 1], ['poisonMinDamage', 40, 0, 75], ['poisonMaxDamage', 40], ['fcr', 10, 2]]);
    expect(unpackItem(r)).toEqual(rare);
    expect(readPacked(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(itemName(u)).toEqual({ name: 'Harlequin Crest', base: 'Shako', rarity: 'unique' });
    expect(packItem({ ...rare, rarity: 'crafted' })).toBeNull();
    expect(readPacked({ ...r, extra: 1 })).toBeNull();
  });

  test("a summary's build packs into one shared string, and its line names it by the dictionary's numbers", () => {
    const b = { skills: [0, 8, 1, 20, 55_000, 3], passives: [2, 3], uniques: [], mods: [] };
    expect(unpackBuild(packBuild(b))).toEqual(b);
    const modded = { ...b, mods: [0, 4, 2, 5] };
    expect(unpackBuild(packBuild(modded))).toEqual(modded);
    const index = new LeaderboardIndex();
    const run = { ...amazonRun(), receivedAt: amazonRun().endedAt };
    const s = index.summarize(run);
    expect(index.dict).toEqual(['magicArrow', 'guidedArrow', 'valkyrie', 'dodge', 'pierce', 'Peasant Crown']);
    const line = index.summaryLine(s);
    expect(line).toMatchObject({ id: run.runId, c: 'amazon', l: 93, t: 19505, b: 'hell', s: [0, 8, 1, 8, 2, 8], ps: [3, 4], u: [5] });
    expect(JSON.stringify(line).length).toBeLessThan(200);
    const back = index.readSummaryLine(JSON.parse(JSON.stringify(line)))!;
    expect(back).toEqual(s);
    // The same build, one string.
    expect(index.summarize({ ...run, runId: 'r_amazon_000000000002' }).build).toBe(s.build);
    expect(index.skillsOf(s)).toEqual([
      { id: 'magicArrow', name: 'Magic Arrow', level: 8 },
      { id: 'guidedArrow', name: 'Guided Arrow', level: 8 },
      { id: 'valkyrie', name: 'Valkyrie', level: 8 },
    ]);
    // A number past the dictionary is no summary.
    expect(index.readSummaryLine({ ...line, ps: [99] })).toBeNull();
  });

  test('a version 1 record still reads: its items packed, their lines dropped, the record at RECORD_VERSION', () => {
    const v1 = amazonRunV1();
    const r = valid(v1);
    expect(r.v).toBe(RECORD_VERSION);
    expect(r.hero.gear).toEqual([{ slot: 'head', item: { i: '9r7j9dy5mvjy7w6k', b: 'War Hat', t: 'head', r: 'u', n: 'Peasant Crown', l: 36, s: [['item_allskills', 1]], d: 54 } }]);
    // And it is smaller for it.
    expect(JSON.stringify(r).length).toBeLessThan(JSON.stringify(v1).length);
  });
});

describe('skill modifiers on a run (HOR-3048)', () => {
  const modded = () => edit((r) => {
    r.hero.skills[0].mod = 'ricochet';
    // Its shape only: Dodge has no options, which legit.ts refuses.
    r.hero.passives[0].mod = 'blink';
  });

  test("a version 3 record keeps each skill's and passive's option id; one without any stays valid", () => {
    const r = valid(modded());
    expect(r.hero.skills.map((s) => s.mod)).toEqual(['ricochet', undefined, undefined]);
    expect(r.hero.passives.map((p) => p.mod)).toEqual(['blink', undefined]);
    expect('mod' in r.hero.skills[1]).toBe(false);
    const plain = valid(amazonRun());
    expect(plain.hero.skills.every((s) => !('mod' in s))).toBe(true);
  });

  test('a modifier that is no id, or on a version 1 or 2 record, is refused; a version 2 record without one reads as it did', () => {
    for (const bad of ['', 'two words', 12, null, 'x'.repeat(41)]) {
      expect(refused(edit((r) => (r.hero.skills[0].mod = bad)))).toBe('skills');
      expect(refused(edit((r) => (r.hero.passives[0].mod = bad)))).toBe('passives');
    }
    expect(refused({ ...modded(), v: 2 })).toBe('skills');
    expect(valid({ ...amazonRun(), v: 2 }).hero.skills).toEqual(amazonRun().hero.skills);
  });

  test("a summary keeps a run's modifiers, its line names them by the dictionary's numbers, and one from before has none", () => {
    const index = new LeaderboardIndex();
    const run = { ...(modded() as unknown as RunRecord), receivedAt: amazonRun().endedAt };
    const s = index.summarize(run);
    expect([...index.modsOf(s)]).toEqual([['magicArrow', 'ricochet'], ['dodge', 'blink']]);
    const line = index.summaryLine(s);
    expect(line.md).toHaveLength(4);
    expect(index.readSummaryLine(JSON.parse(JSON.stringify(line)))).toEqual(s);
    const { md: _, ...before } = line;
    expect(index.modsOf(index.readSummaryLine(JSON.parse(JSON.stringify(before)))!).size).toBe(0);
    expect(index.readSummaryLine({ ...line, md: [0] })).toBeNull();
  });
});

describe("Charsi's find ranks (HOR-4797)", () => {
  const withRanks = (findRanks: unknown) => validateRecord({ ...JSON.parse(JSON.stringify(amazonRun())), hero: { ...JSON.parse(JSON.stringify(amazonRun().hero)), findRanks } });

  test('a run names them, to the maximum and past it; one from before names none and stays valid', () => {
    const read = withRanks({ magicFind: [10, 40], goldFind: [7, 0] });
    expect('error' in read ? read.error : read.hero.findRanks).toEqual({ magicFind: [10, 40], goldFind: [7, 0] });
    expect('findRanks' in valid(amazonRun()).hero).toBe(false);
  });

  test('ranks out of their range, a ware not his, or a malformed pair are left out, never the run refused', () => {
    for (const bad of [{ magicFind: [11, 0], goldFind: [0, 0] }, { magicFind: [10, 1000], goldFind: [0, 0] }, { magicFind: [10, 1.5], goldFind: [0, 0] }, { magicFind: [10, 0] }, { magicFind: [10, 0], goldFind: [0, 0], life: [1, 0] }, { magicFind: [10], goldFind: [0, 0] }, [10, 40]])
      expect([bad, ((r) => ('error' in r ? r.error : 'findRanks' in r.hero))(withRanks(bad))]).toEqual([bad, false]);
  });
});
