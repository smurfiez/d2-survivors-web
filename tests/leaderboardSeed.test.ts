// The game's leaderboard record (HOR-2716, src/game/leaderboard.ts) for a real hero, made from the seed's heroes
// (tools/leaderboard/seed.ts). The seed's runner went with the old leaderboard service (retired 19 Dec 2026). Without
// the extracted item tables (public/d2, CI) the record's test skips.
import { describe, expect, test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { gameFlags, historyCounts, makeRecord, mercGameFlags, statsFrom } from '../src/game/leaderboard.ts';
import { makeUnique } from '../src/game/items.ts';
import { boxLines } from '../src/game/itemBoxLines.ts';
import { historyPoints } from '../src/leaderboard/integrity.ts';
import { validateRecord } from '../src/leaderboard/record.ts';
import { heroSheet, loadHirelingTable, loadItemTables, seedMerc, type SeedHero } from '../tools/leaderboard/seed.ts';
import { extracted, gearOf, historyOf } from './classArena.ts';

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));

/** A level-80 Sorceress's Hell clear: 79 levels, her points on Energy and Vitality at D2's cap, Charsi's ten of each. */
function sorceress(): SeedHero {
  const history = [...historyOf(79, {}), ...Array.from({ length: 50 }, () => 'attribute:energy'), ...Array.from({ length: 30 }, () => 'attribute:vitality'), 'point:vitality'];
  return {
    file: 'test',
    cls: 'sorceress',
    difficulty: 'hell',
    act: 6,
    level: 80,
    xp: 1000,
    build: {
      level: 80,
      skills: [
        { id: 'fireBolt', level: 8, cooldown: 0 },
        { id: 'frostNova', level: 4, cooldown: 0 },
      ],
      passives: { warmth: 5, fireMastery: 3 },
      attributes: { strength: 50, dexterity: 50, vitality: 201, energy: 300 },
      trees: [1, 0, 2],
      slots: 10,
      history,
      unspent: 4,
    },
    equipped: gearOf({ head: ['Harlequin Crest', 'Shako'], amulet: ["Mara's Kaleidoscope", 'Amulet'], weapon: ['The Oculus', 'Swirling Crystal'] }),
    ranks: { strength: 10, dexterity: 10, vitality: 10, energy: 10, magicFind: 4 },
  };
}

describe.skipIf(!extracted)("the game's record of a hero", () => {
  test("her build, gear and the character screen's rows, valid and unflagged at D2's cap", () => {
    loadItemTables(D2);
    const hero = sorceress();
    expect(historyCounts(hero.build.history)).toEqual({ cards: { strength: 0, dexterity: 0, vitality: 30, energy: 50 }, spent: { strength: 0, dexterity: 0, vitality: 1, energy: 0 } });
    const { stats, numbers } = statsFrom(heroSheet(hero, 'hell'));
    const record = makeRecord({
      runId: 'r_test_0000000000001',
      player: 'p_test_00000000000001',
      name: 'Seed-Akara',
      build: 'dev · test',
      platform: 'web',
      lang: 'en',
      endedAt: '2026-10-24T00:00:00.000Z',
      board: { kind: 'difficulty', difficulty: 'hell' },
      time: 2345.67,
      continued: true,
      cls: hero.cls,
      level: hero.level,
      xp: hero.xp,
      glow: false,
      hero: hero.build,
      equipped: hero.equipped,
      ranks: hero.ranks,
      tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      stats,
      numbers,
      imported: false,
    });
    const valid = validateRecord(JSON.parse(JSON.stringify(record)));
    expect('error' in valid ? valid.error : null).toBeNull();
    // 79 levels' 395 and Hell's three Tomes' 15 are D2's 410; her 401 + 4 unspent fit.
    expect(historyPoints(record.hero.points)).toBe(405);
    expect(record.hero.points.charsi).toEqual({ strength: 50, dexterity: 50, vitality: 50, energy: 50 });
    expect(record.flags).toEqual([]);
    expect(record.time).toBe(2345.7);
    expect(record.hero.skills.map((s) => [s.name, s.tree])).toEqual([
      ['Fire Bolt', 1],
      ['Frost Nova', 3],
    ]);
    expect(record.hero.gear.map((g) => [g.slot, g.item.n, g.item.b])).toEqual([
      ['weapon', 'The Oculus', 'Swirling Crystal'],
      ['head', 'Harlequin Crest', 'Shako'],
      ['amulet', "Mara's Kaleidoscope", 'Amulet'],
    ]);
    // Its box drawn from the packed item, as the game and the website draw it (itemBoxLines.ts).
    expect(boxLines(record.hero.gear[1].item, 'sorceress', 80)!.lines.some((l) => l.color === 'blue' && /All Skills/.test(l.text))).toBe(true);
    expect(record.hero.stats.find((s) => s.label === 'Gold')).toBeUndefined();
    expect(record.hero.stats.find((s) => s.label === 'Fire Resistance')).toBeTruthy();
    expect(numbers.life).toBeGreaterThan(100);
  });

  test("what only the game tells: another class's own base, a skill not of her class", () => {
    const hero = sorceress();
    expect(gameFlags({ cls: 'sorceress', hero: hero.build, equipped: hero.equipped })).toEqual([]);
    // The Oculus is an orb: a Paladin can't wear it.
    expect(gameFlags({ cls: 'paladin', hero: { ...hero.build, skills: [], passives: {} }, equipped: hero.equipped })).toEqual(['gear']);
    expect(gameFlags({ cls: 'sorceress', hero: { ...hero.build, skills: [{ id: 'zeal', level: 1, cooldown: 0 }] }, equipped: {} })).toEqual(['skills']);
    expect(gameFlags({ cls: 'sorceress', hero: { ...hero.build, skills: [{ id: 'fireBolt', level: 99, cooldown: 0 }] }, equipped: {} })).toEqual(['skills']);
  });
});

describe.skipIf(!extracted)("the game's record of her mercenary (HOR-2716)", () => {
  test('his type, name, level, picks, gear and panel as he stood, valid and unflagged; none below his hire level', () => {
    loadItemTables(D2);
    if (!loadHirelingTable(D2)) return;
    const hero = sorceress();
    const merc = { cls: 'sorceress' as const, type: 'ironWolf' as const, name: 3, picks: ['fireBall', 'enchant'], ranks: { mercLife: 5, mercResist: 5, mercDefense: 5 } as SeedHero['ranks'] };
    const input = seedMerc(hero, merc, 'hell', null)!;
    expect(input.view.level).toBe(80);
    expect(input.wares).toEqual({ life: 30, resist: 25, defense: 50 });
    expect(input.ranks).toEqual({ life: 5, resist: 5, defense: 5 });
    const { stats, numbers } = statsFrom(heroSheet(hero, 'hell'));
    const base = { runId: 'r_test_0000000000002', player: 'p_test_00000000000001', name: null, build: 'dev · test', platform: 'web' as const, lang: 'en' as const, endedAt: '2026-10-24T00:00:00.000Z' };
    const record = makeRecord({
      ...base,
      board: { kind: 'difficulty', difficulty: 'hell' },
      time: 2345,
      continued: true,
      cls: hero.cls,
      level: hero.level,
      xp: hero.xp,
      glow: false,
      hero: hero.build,
      equipped: hero.equipped,
      ranks: hero.ranks,
      tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      stats,
      numbers,
      merc: input,
      imported: false,
    });
    const valid = validateRecord(JSON.parse(JSON.stringify(record)));
    expect('error' in valid ? valid.error : null).toBeNull();
    expect(record.flags).toEqual([]);
    const m = record.merc!;
    expect([m.type, m.typeName, m.level, m.dead]).toEqual(['ironWolf', 'Iron Wolf', 80, false]);
    expect(m.name.length).toBeGreaterThan(1);
    expect(m.picks.map((p) => [p.id, p.name])).toEqual([
      ['fireBall', 'Fire Ball'],
      ['enchant', 'Enchant'],
    ]);
    // The endgame kit from 70 in Hell: Djinn Slayer, Tiamat's Rebuke, Andariel's Visage, Shaftstop, with their boxes.
    expect(m.gear.map((g) => [g.slot, g.item.n])).toEqual([
      ['weapon', 'Djinn Slayer'],
      ['head', "Andariel's Visage"],
      ['body', 'Shaftstop'],
      ['shield', "Tiamat's Rebuke"],
    ]);
    expect(boxLines(m.gear[1].item, undefined, 80, { level: 80, strength: m.stats.strength, dexterity: m.stats.dexterity })!.lines.some((l) => l.color === 'blue' && /All Skills/.test(l.text))).toBe(true);
    expect(m.stats.lifeMax).toBeGreaterThan(100);
    expect(m.stats.resist.fire).toBeLessThanOrEqual(75);
    // Below his hire level he isn't in the run: none.
    expect(seedMerc({ level: 10 }, merc, 'normal', null)).toBeNull();
  });

  test("what only the game tells of him: an item his type can't wear in its slot", () => {
    loadItemTables(D2);
    if (!loadHirelingTable(D2)) return;
    const merc = { cls: 'sorceress' as const, type: 'rogue' as const, name: 0, picks: ['fireArrow', 'innerSight'], ranks: {} as SeedHero['ranks'] };
    const input = seedMerc({ level: 90 }, merc, 'hell', 5)!;
    expect(mercGameFlags(input)).toEqual([]);
    // A Rogue draws a bow: a sword in her hand is no hire's.
    const sword = makeUnique({ name: 'Lightsabre', base: 'Phase Blade' }, 99, 99);
    expect(mercGameFlags({ ...input, view: { ...input.view, worn: { ...input.view.worn, weapon: sword } } })).toEqual(['merc']);
  });
});
