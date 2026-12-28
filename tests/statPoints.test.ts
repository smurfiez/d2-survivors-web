// D2's unspent stat points (HOR-389): a level-up whose cards are all attribute points doesn't pause but banks five
// points, spent one at a time from the character screen's "+" (or all with Shift), or with AUTO STATS on three to the
// stat the build's damage takes for one to Vitality (HOR-1175; the class's usual split while it deals none). Five points spent are exactly one attribute card; a hand with a tree card still pauses; a saved run
// keeps the points and is read strictly.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, ROSTER } from '../src/game/classes/index.ts';
import { diffStats, playerStats } from '../src/game/checkpoint.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { applyBuild, readSavedRun, replayHero } from '../src/game/resume.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { World } from '../src/game/types.ts';
import { autoStats, setAutoStats } from '../src/game/autoStats.ts';
import {
  applyChoice,
  ATTRIBUTE_POINTS,
  ATTRIBUTES,
  AUTO_SPLIT,
  autoAssign,
  bankPoints,
  banksPoints,
  damageAttribute,
  newBuild,
  spendPoints,
  type Attribute,
  type Choice,
} from '../src/game/upgrades.ts';

void SKILLS;

const hero = (cls: (typeof ROSTER)[number]['id']) => {
  const player = newPlayer(cls, {} as HeroView);
  return { player, world: { player } as unknown as World, build: newBuild(kitFor(cls)!) };
};
const numbers = (p: ReturnType<typeof hero>['player']) => ({ stats: playerStats(p), strikes: { ...strikeStats(p) } });
const card = (attribute: Attribute, points = ATTRIBUTE_POINTS): Choice => ({ type: 'attribute', attribute, points });

describe('banked stat points (HOR-389)', () => {
  test('only a hand of attribute cards banks: a tree, a skill, a passive, a respec or a potion pauses as before', () => {
    expect(banksPoints([card('strength'), card('vitality'), card('energy')])).toBe(true);
    expect(banksPoints([card('strength')])).toBe(true);
    expect(banksPoints([card('strength'), { type: 'tree', tree: 1, name: 'Fire Skills', level: 1, icon: 'fireBolt' }, card('energy')])).toBe(false);
    expect(banksPoints([card('strength'), { type: 'skill', id: 'fireBolt', level: 2 }])).toBe(false);
    expect(banksPoints([card('strength'), { type: 'passive', id: 'vitality', level: 1 }])).toBe(false);
    expect(banksPoints([{ type: 'respec', id: 'hydra', replaces: 'fireBolt', level: 1, banked: 0 }])).toBe(false);
    expect(banksPoints([{ type: 'potion' }, { type: 'gold' }])).toBe(false);
    expect(banksPoints([])).toBe(false);
  });

  test("a level banks D2's five, and the history says so", () => {
    const { build } = hero('sorceress');
    bankPoints(build);
    bankPoints(build);
    expect(build.unspent).toBe(2 * ATTRIBUTE_POINTS);
    expect(build.history).toEqual(['bank', 'bank']);
  });

  test.each(ROSTER.map((c) => c.id))('%s: five points spent one by one are exactly one attribute card', (cls) => {
    for (const attribute of ATTRIBUTES) {
      const was = hero(cls);
      applyChoice(was.build, was.world, card(attribute));
      const now = hero(cls);
      bankPoints(now.build);
      for (let i = 0; i < ATTRIBUTE_POINTS; i++) expect(spendPoints(now.build, now.player, attribute)).toBe(1);
      expect(diffStats(numbers(was.player), numbers(now.player)), attribute).toEqual([]);
      expect(now.build.attributes).toEqual(was.build.attributes);
      expect(now.build.unspent).toBeUndefined();
    }
  });

  test("Shift's all: what's banked and no more; nothing banked spends nothing", () => {
    const { build, player } = hero('barbarian');
    expect(spendPoints(build, player, 'strength', 99)).toBe(0);
    bankPoints(build);
    bankPoints(build);
    expect(spendPoints(build, player, 'strength', 99)).toBe(10);
    expect(build.attributes.strength).toBe(10);
    expect(build.unspent).toBeUndefined();
    expect(build.history?.filter((s) => s === 'point:strength')).toHaveLength(10);
  });

  test.each(ROSTER.map((c) => c.id))("%s: auto-assign goes by the class's split, three to one", (cls) => {
    const { build, player } = hero(cls);
    for (let i = 0; i < 8; i++) bankPoints(build);
    expect(autoAssign(build, player)).toBe(40);
    const [first, second] = AUTO_SPLIT[cls];
    expect(build.attributes[first]).toBe(30);
    expect(build.attributes[second]).toBe(10);
    expect(build.unspent).toBeUndefined();
  });

  // HOR-1175: AUTO STATS goes by the build it holds, Energy for spells and the weapon's stat for weapon skills. HOR-7534:
  // the Assassin's traps take her weapon and her physical pool, so a trapper's is Strength.
  test.each([
    ['paladin', 'blessedHammer', 'energy'],
    ['paladin', 'zeal', 'strength'],
    ['assassin', 'tigerStrike', 'strength'],
    ['assassin', 'lightningSentry', 'strength'],
    ['amazon', 'jab', 'dexterity'],
    ['amazon', 'fireArrow', 'dexterity'],
    ['sorceress', 'fireBolt', 'energy'],
    ['barbarian', 'doubleSwing', 'strength'],
    ['necromancer', 'teeth', 'energy'],
  ] as const)("%s holding %s: AUTO STATS's stat is %s", (cls, skill, stat) => {
    const { build, player } = hero(cls);
    build.skills.push({ id: skill, level: 5, cooldown: 0 });
    expect(damageAttribute(player, { skills: build.skills, passives: build.passives })).toBe(stat);
    for (let i = 0; i < 8; i++) bankPoints(build);
    expect(autoAssign(build, player)).toBe(40);
    expect(build.attributes).toMatchObject({ [stat]: 30, vitality: 10 });
  });

  // HOR-2383: a summon's blow takes the hero's physical pool (combat.ts power), Strength's share in it; a skeletal
  // mage's bolt is of its element, which Energy raises. HOR-2963: the Necromancer's summons are his spells, a skeleton's
  // blow taking Energy as well as Strength (combat.ts spellPower), so a tie, Energy's. HOR-5257: the Druid's beasts take
  // spellPower too, so theirs is the same tie, Energy's.
  test.each([
    ['druid', 'summonSpiritWolf', 'energy'],
    ['druid', 'summonFenris', 'energy'],
    ['necromancer', 'raiseSkeleton', 'energy'],
    ['necromancer', 'clayGolem', 'energy'],
    ['necromancer', 'raiseSkeletalMage', 'energy'],
    ['druid', 'tornado', 'energy'],
  ] as const)("%s holding %s: AUTO STATS's stat is %s, where its damage grows", (cls, skill, stat) => {
    const { build, player } = hero(cls);
    build.skills.push({ id: skill, level: 5, cooldown: 0 });
    expect(damageAttribute(player, { skills: build.skills, passives: build.passives })).toBe(stat);
  });

  test("a summoner's points go to Energy, the Druid's as the Necromancer's: their summons take it as Strength (HOR-2963, HOR-5257)", () => {
    const druid = hero('druid');
    druid.build.skills.push(
      { id: 'summonGrizzly', level: 1, cooldown: 0 },
      { id: 'summonFenris', level: 8, cooldown: 0 },
      { id: 'summonSpiritWolf', level: 8, cooldown: 0 },
      { id: 'raven', level: 8, cooldown: 0 },
      { id: 'arcticBlast', level: 3, cooldown: 0 },
    );
    // His beasts take Strength and Energy alike, and his Arctic Blast Energy alone: Energy's.
    expect(damageAttribute(druid.player, { skills: druid.build.skills, passives: druid.build.passives })).toBe('energy');
    for (let i = 0; i < 8; i++) bankPoints(druid.build);
    autoAssign(druid.build, druid.player);
    expect(druid.build.attributes).toMatchObject({ strength: 0, vitality: 10, energy: 30 });
    // The measure leaves the hero as it found him.
    const necro = hero('necromancer');
    const before = numbers(necro.player);
    necro.build.skills.push({ id: 'raiseSkeleton', level: 8, cooldown: 0 }, { id: 'teeth', level: 2, cooldown: 0 });
    expect(damageAttribute(necro.player, { skills: necro.build.skills, passives: necro.build.passives })).toBe('energy');
    expect(numbers(necro.player)).toEqual(before);
  });

  test("a Hammerdin's points go to Energy, whatever the Paladin's usual split (HOR-1175)", () => {
    const { build, player } = hero('paladin');
    expect(AUTO_SPLIT.paladin[0]).toBe('strength');
    build.skills.push({ id: 'blessedHammer', level: 8, cooldown: 0 }, { id: 'zeal', level: 1, cooldown: 0 });
    expect(damageAttribute(player, { skills: build.skills, passives: build.passives })).toBe('energy');
  });

  test('auto-assign counts the points already spent by hand, and takes a plan of its own (the harness)', () => {
    const { build, player } = hero('sorceress');
    bankPoints(build);
    spendPoints(build, player, 'vitality', 5);
    for (let i = 0; i < 3; i++) bankPoints(build);
    autoAssign(build, player);
    // 20 points in all, five on Vitality already: the rest on Energy.
    expect(build.attributes).toMatchObject({ energy: 15, vitality: 5 });
    const summoner = hero('druid');
    for (let i = 0; i < 4; i++) bankPoints(summoner.build);
    autoAssign(summoner.build, summoner.player, ['vitality', 'energy', 'strength']);
    expect(summoner.build.attributes).toMatchObject({ vitality: 15, energy: 5, strength: 0 });
  });

  test('AUTO STATS is off by default and kept once set', () => {
    localStorage.removeItem('d2s:auto-stats');
    setAutoStats(false);
    expect(autoStats()).toBe(false);
    setAutoStats(true);
    expect(autoStats()).toBe(true);
    expect(localStorage.getItem('d2s:auto-stats')).toBe('1');
    setAutoStats(false);
    expect(localStorage.getItem('d2s:auto-stats')).toBeNull();
  });
});

describe('a saved run keeps them, read strictly (HOR-389)', () => {
  /** A sorceress saved as Act II began at level 6: three levels banked, eight points spent, seven left. */
  const written = () => ({
    version: 1,
    cls: 'sorceress',
    difficulty: 'normal',
    act: 2,
    time: 400,
    run: { xp: 0, level: 6, pendingLevelUps: 0, pendingChests: [], buildFullAt: null },
    build: {
      level: 6,
      skills: [{ id: 'fireBolt', level: 2, cooldown: 0 }],
      passives: { warmth: 1 },
      banished: [],
      attributes: { strength: 0, dexterity: 0, vitality: 3, energy: 10 },
      trees: [0, 0, 0],
      rerolls: 2,
      skips: 2,
      banishes: 2,
      history: ['level', 'passive:warmth', 'level', 'attribute:energy', 'level', 'bank', 'level', 'bank', ...Array(3).fill('point:vitality'), ...Array(5).fill('point:energy'), 'level', 'bank'],
      unspent: 7,
    },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  });

  test('read as written', () => {
    expect(readSavedRun(written(), 'sorceress')?.build).toMatchObject({ unspent: 7, attributes: { vitality: 3, energy: 10 } });
  });

  test('refused: points the history could not have left, or spent before they were banked', () => {
    const tweak = (change: (b: ReturnType<typeof written>['build']) => void) => {
      const run = written();
      change(run.build);
      return readSavedRun(run, 'sorceress');
    };
    for (const unspent of [6, 8, 0, -1, 2.5, '7', null]) expect(tweak((b) => ((b as Record<string, unknown>).unspent = unspent)), String(unspent)).toBeNull();
    expect(tweak((b) => delete (b as Record<string, unknown>).unspent)).toBeNull();
    // A point the attributes don't count, a point before any bank, more banks than levels, an unknown step.
    expect(tweak((b) => (b.attributes.energy = 11))).toBeNull();
    expect(tweak((b) => b.history.unshift('point:energy'))).toBeNull();
    expect(tweak((b) => b.history.push('bank', 'bank', 'bank', 'bank'))).toBeNull();
    expect(tweak((b) => b.history.push('point:luck'))).toBeNull();
    // With none left, none is written.
    const spent = written();
    spent.build.history.push(...Array(7).fill('point:energy'));
    spent.build.attributes.energy += 7;
    delete (spent.build as Record<string, unknown>).unspent;
    expect(readSavedRun(spent, 'sorceress')?.build).not.toHaveProperty('unspent');
  });

  test('replayed onto the hero as the run spent them, and back on the build', () => {
    const saved = readSavedRun(written(), 'sorceress')!;
    const now = hero('sorceress');
    applyBuild(now.build, saved.build);
    replayHero(now.player, saved.build.history, gearTotals({}));
    const was = hero('sorceress');
    // The same hero by hand: Warmth, an Energy card, and eight points.
    for (const step of saved.build.history) {
      if (step === 'level') {
        was.player.level++;
        gainLevelLife(was.player);
        gearLevelUp(was.player, gearTotals({}), was.player.level - 1);
        continue;
      }
      const [type, id] = step.split(':');
      if (type === 'passive') applyChoice(was.build, was.world, { type: 'passive', id: 'warmth', level: 1 });
      else if (type === 'attribute') applyChoice(was.build, was.world, card(id as Attribute));
      else if (type === 'bank') bankPoints(was.build);
      else spendPoints(was.build, was.player, id as Attribute);
    }
    expect(now.build.unspent).toBe(7);
    expect(now.build.attributes).toEqual(was.build.attributes);
    expect(diffStats(numbers(was.player), numbers(now.player))).toEqual([]);
  });
});
