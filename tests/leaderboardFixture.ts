// A leaderboard run record for the tests (HOR-2716): a level-93 Amazon's Hell Baal, as the harness's career checkpoint
// 7cc5e0bc had her (her attributes, Charsi's ten ranks of each, her points at D2's cap for level 93 in Hell, 475).
import type { CharmRecord, MercRecord, RunRecord } from '../src/leaderboard/record.ts';

/** Her mercenary: a level-93 Desert Mercenary with Jab and Might, in Andariel's Visage, Charsi's five ranks of each. */
export function desertMerc(overrides: Partial<MercRecord> = {}): MercRecord {
  return {
    type: 'desert',
    typeName: 'Desert Mercenary',
    name: 'Abdul',
    level: 93,
    dead: false,
    picks: [
      { id: 'jab', name: 'Jab', level: 11, opensAt: 1 },
      { id: 'might', name: 'Might', level: 5, opensAt: 1 },
    ],
    gear: [
      { slot: 'head', item: { i: 'm7j9dy5mvjy7w6k1', b: 'Demonhead', t: 'head', r: 'u', n: "Andariel's Visage", l: 83, s: [['item_allskills', 2]], d: 310 } },
    ],
    stats: { strength: 180, dexterity: 120, damage: [2100, 2600], defense: 1450, life: 2310, lifeMax: 2310, resist: { fire: 45, cold: 75, lightning: 60, poison: -10 } },
    ranks: { life: 5, resist: 5, defense: 5 },
    wares: { life: 30, resist: 25, defense: 50 },
    ...overrides,
  };
}

export function amazonRun(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    v: 3,
    runId: 'r_amazon_000000000001',
    player: 'p_player_secret_00001',
    name: 'Kashya',
    build: '20261024.1 · abcdef0',
    platform: 'web',
    lang: 'en',
    endedAt: '2026-10-24T01:02:03.000Z',
    board: { kind: 'difficulty', difficulty: 'hell' },
    time: 1950.5,
    continued: true,
    hero: {
      class: 'amazon',
      level: 93,
      xp: 953_779.7,
      glow: false,
      slots: 10,
      skills: [
        { id: 'magicArrow', name: 'Magic Arrow', level: 8, tree: 1 },
        { id: 'guidedArrow', name: 'Guided Arrow', level: 8, tree: 1 },
        { id: 'valkyrie', name: 'Valkyrie', level: 8, tree: 3 },
      ],
      passives: [
        { id: 'dodge', name: 'Dodge', level: 5 },
        { id: 'pierce', name: 'Pierce', level: 5 },
      ],
      trees: [3, 3, 3],
      attributes: { strength: 50, dexterity: 408, vitality: 167, energy: 50 },
      points: {
        cards: { strength: 0, dexterity: 71, vitality: 23, energy: 0 },
        spent: { strength: 0, dexterity: 3, vitality: 2, energy: 0 },
        unspent: 0,
        charsi: { strength: 50, dexterity: 50, vitality: 50, energy: 50 },
        tomes: 0,
      },
      stats: [
        { label: 'Strength', value: '75' },
        { label: 'Life', value: '1,204' },
      ],
      numbers: { life: 1204, strength: 75, dexterity: 448, vitality: 187, energy: 85, fireResist: 75, coldResist: 60, lightningResist: 75, poisonResist: 40, magicFind: 100 },
      gear: [
        { slot: 'head', item: { i: '9r7j9dy5mvjy7w6k', b: 'War Hat', t: 'head', r: 'u', n: 'Peasant Crown', l: 36, s: [['item_allskills', 1]], d: 54 } },
      ],
    },
    flags: [],
    notes: [],
    ...overrides,
  };
}

/**
 * A Charms window (HOR-1367) as a version 3 record holds it: a Grand Charm with Bow and Crossbow Skills at the left, a
 * Small Charm of 20 life beside it, Gheed's Fortune at the right edge.
 */
export function charmWindow(): CharmRecord[] {
  return [
    { at: [0, 0], item: { i: 'c0grand1mvjy7w6k', b: 'Grand Charm', t: 'charm', r: 'm', n: "Bowyer's Grand Charm", l: 91, m: [['skilltab0', 1]] } },
    { at: [1, 0], item: { i: 'c0small1mvjy7w6l', b: 'Small Charm', t: 'charm', r: 'm', n: 'Small Charm of Vita', l: 91, m: [['life', 20]] } },
    { at: [4, 0], item: { i: 'c0gheed1mvjy7w6m', b: 'Grand Charm', t: 'charm', r: 'u', n: "Gheed's Fortune", l: 80, s: [['item_magicbonus', 40], ['item_goldbonus', 160], ['item_reducedprices', 15]] } },
  ];
}

/**
 * The same run as a version 1 record had it (before storage was revised, 24 Oct): its item the save's own, beside its
 * box's English lines.
 */
export function amazonRunV1(): Record<string, unknown> {
  const run = JSON.parse(JSON.stringify(amazonRun())) as Record<string, any>;
  run.v = 1;
  run.hero.gear = [
    {
      slot: 'head',
      item: { id: '9r7j9dy5mvjy7w6k', base: 'War Hat', type: 'head', rarity: 'unique', name: 'Peasant Crown', level: 36, mods: [{ stat: 'allSkills', value: 1 }], stats: [{ stat: 'item_allskills', value: 1 }], defense: 54 },
      name: 'Peasant Crown',
      base: 'War Hat',
      rarity: 'unique',
      lines: [
        { text: 'Defense: 108', color: 'white' },
        { text: '+1 to All Skills', color: 'blue' },
      ],
    },
  ];
  return run;
}

/** A Terror tier's clear for `cls` at `tier` in `time` seconds, from the Amazon's record. */
/** A Terror run from a waves build (HOR-3067): record version 5, as the service takes a tier run only from (HOR-3098). */
export function tierRun(tier: number, time: number, extra: Partial<RunRecord> = {}): RunRecord {
  return amazonRun({ v: 5, board: { kind: 'tier', tier }, time, act: 2, replay: false, affixes: ['Extra Strong'], runId: `r_tier_${String(tier).padStart(4, '0')}_${String(Math.round(time)).padStart(6, '0')}`, ...extra });
}
