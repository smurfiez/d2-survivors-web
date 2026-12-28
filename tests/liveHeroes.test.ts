// The live heroes' test (HOR-4942, tools/harness/liveHeroes.ts): a live hero's archetype by her damage's sources, the
// heroes a band takes, and her save as the game reads it: her mercenary the record's and Cain's record given (HOR-5266).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { againstBase, archetypeOf, dpsRun, liveHero, mercOf, splitRank, spread, type BaseRun, type LiveHero } from '../tools/harness/liveHeroes.ts';
import { extraWorth } from '../src/game/meta.ts';
import { cainGifts } from '../src/game/quests.ts';
import type { Save } from '../src/game/meta.ts';
import type { CheckpointFile } from '../tools/harness/checkpoints.ts';
import { readKept } from '../src/game/resume.ts';
import { xpForLevel } from '../src/game/experience.ts';

describe("a live hero's archetype", () => {
  it('goes by her largest source that marks one, past what every build may hold', () => {
    expect(archetypeOf('necromancer', [['corpseExplosion', 9e6], ['poisonNova', 2e6], ['boneSpear', 1e6]])).toBe('poison');
    expect(archetypeOf('paladin', [['fanaticZeal', 5e6], ['holyCharge', 2e6]])).toBe('zealot');
    expect(archetypeOf('paladin', [['crushing blow', 9e6], ['blessedHammer', 1e6]])).toBe('hammerdin');
    expect(archetypeOf('sorceress', [['staticField', 9e6], ['meteor', 3e6], ['lightning', 2e6]])).toBe('meteor');
    expect(archetypeOf('druid', [['shockWave', 6e6], ['fury', 1e6]])).toBe('fury');
  });

  it("is her class's most played with no source", () => {
    expect(archetypeOf('barbarian', [])).toBe('throw');
  });
});

describe("a band's heroes", () => {
  it('spread from slow to fast, not its top', () => {
    expect(spread([1, 2, 3, 4, 5, 6, 7, 8], 4)).toEqual([2, 4, 6, 8]);
    expect(spread([1, 2], 4)).toEqual([1, 2]);
  });
});

describe("a live hero's save", () => {
  const base = JSON.parse(readFileSync('tools/harness/heroes/paladin-terror.json', 'utf8')) as CheckpointFile;
  const hero: LiveHero = {
    id: 'paladin-t10-1',
    cls: 'paladin',
    band: 't10',
    tier: 10,
    kp: 900,
    dp: 1e6,
    sources: [['fanaticZeal', 1]],
    archetype: 'zealot',
    hero: {
      level: 90,
      skills: [{ id: 'zeal', level: 8, mod: undefined }],
      passives: [{ id: 'fanaticism', level: 5 }],
      trees: [3, 3, 3],
      attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      points: { cards: { strength: 40, dexterity: 0, vitality: 20, energy: 0 }, spent: { strength: 3, dexterity: 0, vitality: 0, energy: 0 }, charsi: { strength: 12, dexterity: 0, vitality: 0, energy: 0 } },
      gear: [],
    },
  };
  const file = liveHero(base, hero, { gear: {}, charms: [] }, { xp: xpForLevel(90), belt: base.checkpoint.heroes.paladin.kept.world.belt, stamp: { commit: 'test' } as never });

  it('is a kept hero the game reads, her single points banked and Charsi in whole ranks', () => {
    const kept = readKept(file.checkpoint.heroes.paladin.kept, 'paladin');
    expect(kept).not.toBeNull();
    expect(kept!.build.level).toBe(90);
    expect(kept!.build.attributes.strength).toBe(10 + 40 * 5 + 3);
    expect(kept!.build.skills.map((s) => [s.id, s.level])).toEqual([['zeal', 8]]);
    expect(file.checkpoint.ranks.strength).toBe(2);
  });
});

describe("her mercenary and Cain's record (HOR-5266)", () => {
  const base = JSON.parse(readFileSync('tools/harness/heroes/sorceress-terror.json', 'utf8')) as CheckpointFile;
  const merc = mercOf({ type: 'desert', name: 'Never Kept', picks: [{ id: 'jab' }, { id: 'holyFreeze' }], gear: [{ slot: 'head', item: {} }], ranks: { life: 7.25, resist: 5, defense: 2 } })!;
  const hero: LiveHero = {
    id: 'sorceress-deep1-x1',
    cls: 'sorceress',
    band: 'x1',
    tier: 130,
    kp: 900,
    dp: 1e6,
    sources: [['meteor', 1]],
    archetype: 'meteor',
    hero: {
      level: 99,
      skills: [{ id: 'meteor', level: 8 }],
      passives: [],
      trees: [1, 3, 2],
      attributes: { strength: 0, dexterity: 0, vitality: 50, energy: 555 },
      points: { cards: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, spent: { strength: 0, dexterity: 0, vitality: 0, energy: 505 }, charsi: { strength: 0, dexterity: 0, vitality: 50, energy: 50 } },
      gear: [],
      merc,
    },
  };
  const helm = { id: 'x', base: 'Demonhead', type: 'head', rarity: 'magic', name: 'Demonhead', level: 80, mods: [] };
  const cain = { N4: 'u', N5: 'u', N6: '2', N3: 'e', T6: 'u' };
  const file = liveHero(base, hero, { gear: {}, charms: [], merc: { head: helm } }, { xp: xpForLevel(99), belt: base.checkpoint.heroes.sorceress.kept.world.belt, stamp: { commit: 'test' } as never, cain, mercMax: 5 });

  it("keeps the record's merc without his name", () => {
    expect(merc).toEqual({ type: 'desert', picks: ['jab', 'holyFreeze'], gear: [{ slot: 'head', item: {} }], ranks: { life: 7.25, resist: 5, defense: 2 } });
    expect(mercOf({ type: 'desert' })).toBeUndefined();
    expect(mercOf(undefined)).toBeUndefined();
  });

  it("hires him on her save, his worn gear and Charsi's wares for him hers", () => {
    const mercs = file.checkpoint.mercs!.sorceress!;
    expect(mercs.active).toBe('desert');
    expect(mercs.hired.desert).toEqual({ name: 0, picks: ['jab', 'holyFreeze'], worn: { head: helm } });
    expect(file.checkpoint.ranks.mercLife).toBe(5);
    expect(extraWorth(file.checkpoint.extraRanks!.mercLife!)).toBeGreaterThanOrEqual(2.25 - 1e-6);
    expect(extraWorth(file.checkpoint.extraRanks!.mercLife! - 1)).toBeLessThan(2.25);
    expect(file.checkpoint.ranks.mercDefense).toBe(2);
  });

  it('a record past the maximum splits into whole ranks and ranks past it, as the save keeps them', () => {
    expect(splitRank(3, 5)).toEqual({ whole: 3, extra: 0 });
    expect(splitRank(5.2, 5)).toEqual({ whole: 5, extra: 1 });
  });

  it("gives Cain's record as the game reads it", () => {
    const gifts = cainGifts(file.checkpoint as unknown as Save, 'sorceress');
    expect(gifts.life).toBe(20);
    expect(gifts.resist).toBe(10);
    expect(gifts.allSkills).toBe(1);
    expect(gifts.trees).toEqual([0, 1, 0]);
    expect(gifts.attributes.energy).toBe(5);
  });

  it('leaves her with none when the record has none', () => {
    const bare = liveHero(base, { ...hero, hero: { ...hero.hero, merc: undefined } }, { gear: {}, charms: [] }, { xp: xpForLevel(99), belt: null, stamp: { commit: 'test' } as never });
    expect(bare.checkpoint.mercs?.sorceress).toBeUndefined();
    expect(bare.checkpoint.cain).toBeUndefined();
  });
});

describe('a label against the base label (HOR-6469, --report --base)', () => {
  const run = (id: string, seed: number, kpm: number, more: Partial<BaseRun> = {}): BaseRun => ({ id, seed, kpm, kills: 1000, deaths: 0, outcome: 'over', ...more });
  const made = [
    { id: 'paladin-deep1-x1', cls: 'paladin', band: 'x1' },
    { id: 'paladin-deep2-x1', cls: 'paladin', band: 'x1' },
    { id: 'paladin-deep1-x1.15', cls: 'paladin', band: 'x1.15' },
    { id: 'amazon-deep1-x1', cls: 'amazon', band: 'x1' },
  ];

  it("reads each hero against herself on the seeds both played, the class the geometric mean of its heroes'", () => {
    const base = [run('paladin-deep1-x1', 1, 100), run('paladin-deep1-x1', 2, 200), run('paladin-deep2-x1', 1, 100), run('paladin-deep1-x1.15', 1, 100), run('paladin-deep1-x1.15', 2, 50)];
    // The step's seed 1 played on the label alone and seed 3 on it alone: only seed 2 counts for her.
    const label = [run('paladin-deep1-x1', 1, 200), run('paladin-deep1-x1', 2, 200), run('paladin-deep2-x1', 1, 150), run('paladin-deep1-x1.15', 2, 100), run('paladin-deep1-x1.15', 3, 999)];
    const [, paladin] = againstBase(made, base, label);
    expect(paladin.heroes).toBe(3);
    // 200/150, 150/100 and 100/50: their geometric mean.
    expect(paladin.ratio).toBeCloseTo(Math.cbrt((4 / 3) * 1.5 * 2));
    expect(paladin.bands.map((b) => b.band)).toEqual(['x1', 'x1.15']);
    expect(paladin.bands[0].ratio).toBeCloseTo(Math.sqrt((4 / 3) * 1.5));
    expect(paladin.bands[1].ratio).toBeCloseTo(2);
    expect(paladin.range![0]).toBeLessThan(paladin.ratio!);
    expect(paladin.range![1]).toBeGreaterThan(paladin.ratio!);
  });

  it('gives no range under 3 heroes, and each side its deaths a 1,000 kills and its clears', () => {
    const [amazon] = againstBase(made, [run('amazon-deep1-x1', 1, 100, { deaths: 2, outcome: 'cleared' })], [run('amazon-deep1-x1', 1, 90, { deaths: 1, outcome: 'died' })]);
    expect(amazon.ratio).toBeCloseTo(0.9);
    expect(amazon.range).toBeNull();
    expect(amazon.deaths).toEqual({ base: 2, label: 1 });
    expect(amazon.cleared).toEqual({ base: [1, 1], label: [0, 1] });
  });
});

// HOR-9239: --dps read kills a second ×2-3 high. A minute's `kills` is the run's kills so far (driver.ts, curves.ts), and
// it summed them over the counted minutes; its `dealt` is that minute's own, and stays summed.
describe("--dps: a run's damage and kills a second", () => {
  // Five minutes, the run's kills so far at each: 600, 1,500, 2,700, 3,600, 4,000. Counted: minutes 2-4 (the first
  // warms up, the last is the boss's), 3,000 kills over 180 s, where summing the running count read 7,800.
  const record = {
    perMinute: [
      { dealt: 1e6, kills: 600, enemies: 40 },
      { dealt: 3e6, kills: 1500, enemies: 90 },
      { dealt: 6e6, kills: 2700, enemies: 100 },
      { dealt: 9e6, kills: 3600, enemies: 110 },
      { dealt: 2e6, kills: 4000, enemies: 30 },
    ],
  };

  it("counts the kills the counted minutes made, not the run's running count", () => {
    const run = dpsRun(record)!;
    expect(run.kills).toBeCloseTo(3000 / 180, 9);
    expect(run.horde).toBeCloseTo(18e6 / 180, 9);
    expect(run.alive).toBeCloseTo(100, 9);
  });

  it('a run of three minutes or fewer counts them all, its kills from nothing', () => {
    const run = dpsRun({ perMinute: record.perMinute.slice(0, 3) })!;
    expect(run.kills).toBeCloseTo(2700 / 180, 9);
    expect(run.horde).toBeCloseTo(10e6 / 180, 9);
  });

  it('a run with no minute counted reads nothing', () => {
    expect(dpsRun({ perMinute: [] })).toBeNull();
  });
});
