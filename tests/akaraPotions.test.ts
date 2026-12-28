// HOR-3298: Akara trades potions in the camp, 1,000 gold each, for the hero's next run's belt. Her Healing Potion heals
// by the run's difficulty's grade, her Antidote and Thawing Potions cure and give D2's 30-second resistance states, a
// run's belt takes what's bought: a fresh run's, and since HOR-5649 a continued one's too (akaraContinue.test.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { beltFits, boughtLine, buyPotion, potionRefusal, POTION_PRICE, readBeltBought, takeBought } from '../src/game/akaraWares.ts';
import { beltLines, boughtHealing, HEALING_POTIONS, newBelt, POTION_LIFE } from '../src/game/belt.ts';
import { heroResistance, resistCap } from '../src/game/combat.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { loadSave, writeSave, type Save } from '../src/game/meta.ts';
import { drink } from '../src/game/pickups.ts';
import { updatePlayerAfflictions } from '../src/game/playerAfflictions.ts';
import { RESIST_POTIONS, updatePotionStates } from '../src/game/potionStates.ts';
import { readSavedRun } from '../src/game/resume.ts';
import type { Difficulty } from '../src/game/items.ts';

const bank = (gold: number, beltBought?: Save['beltBought']): Pick<Save, 'gold' | 'beltBought'> => ({ gold, ...(beltBought && { beltBought }) });

describe("buying Akara's potions", () => {
  test('each costs 1,000 gold off the bank and goes on the hero\'s list in order', () => {
    const save = bank(2500);
    expect(buyPotion(save, 'sorceress', 'healing', 3)).toBe(true);
    expect(buyPotion(save, 'sorceress', 'antidote', 3)).toBe(true);
    expect(save).toEqual({ gold: 500, beltBought: { sorceress: ['healing', 'antidote'] } });
    // Short of gold: refused, nothing taken.
    expect(potionRefusal(save, 'sorceress', 'thawing', 3)).toBe('gold');
    expect(buyPotion(save, 'sorceress', 'thawing', 3)).toBe(false);
    expect(save.gold).toBe(500);
    expect(POTION_PRICE).toBe(1000);
  });

  test("no more than the worn belt holds, each kind a column of its own", () => {
    // No belt worn: D2's single row, four columns, so four potions.
    const save = bank(1e6);
    for (const kind of ['healing', 'healing', 'antidote', 'thawing'] as const) expect(buyPotion(save, 'amazon', kind, 1)).toBe(true);
    expect(potionRefusal(save, 'amazon', 'healing', 1)).toBe('room');
    // A Sash's two rows: two healing columns of two leave room for one antidote column and one thawing column.
    expect(beltFits(['healing', 'healing', 'healing', 'healing', 'antidote', 'antidote'], 'thawing', 2)).toBe(true);
    expect(beltFits(['healing', 'healing', 'healing', 'healing', 'antidote', 'thawing'], 'antidote', 2)).toBe(true);
    // A fifth kind's column there isn't: a third antidote after a column of two and a thawing column.
    expect(beltFits(['healing', 'healing', 'healing', 'healing', 'antidote', 'antidote', 'thawing'], 'antidote', 2)).toBe(false);
    // Room is refused before gold.
    expect(potionRefusal(bank(0, { amazon: ['healing', 'antidote', 'thawing', 'thawing'] }), 'amazon', 'healing', 1)).toBe('room');
  });

  test("her page says how much of the next run's belt is bought, out of its room", () => {
    expect(boughtLine([], 8)).toBeNull();
    expect(boughtLine(['antidote', 'healing', 'healing'], 8)).toBe('In your belt next run: 3 of 8');
  });
});

describe("Akara's Healing Potion heals by the run's difficulty", () => {
  test('a Healing Potion on Normal, a Greater on Nightmare, a Super on Hell (a Terror tier plays on Hell)', () => {
    expect(boughtHealing('normal')).toEqual({ name: 'Healing Potion', life: 100 });
    expect(boughtHealing('nightmare')).toEqual({ name: 'Greater Healing Potion', life: 180 });
    expect(boughtHealing('hell')).toEqual({ name: 'Super Healing Potion', life: 320 });
  });

  test("drunk, it heals its grade's points by the class's share, wherever in the run", () => {
    for (const [difficulty, life] of [['normal', 100], ['nightmare', 180], ['hell', 320]] as [Difficulty, number][]) {
      const world = castWorld('barbarian');
      // Normal's Act I finds Minor Healing Potions: hers heals her own grade all the same.
      Object.assign(world, { difficulty, act: 0 });
      Object.assign(world.player, { maxLife: 10000, life: 1 });
      drink(world, 'healing');
      expect(world.player.life - 1, difficulty).toBeCloseTo(life * POTION_LIFE.barbarian * LIFE_SCALE, 6);
    }
  });

  test("the belt's hover names it by its grade, and the found ones by where they're found", () => {
    const found = HEALING_POTIONS[0];
    expect(beltLines(['healing'], found, 0, false, boughtHealing('nightmare')).slice(0, 2).map((l) => l.text)).toEqual(['Greater Healing Potion', 'Heals 180 Life']);
    expect(beltLines(['potion'], found, 0, false, boughtHealing('nightmare'))[0].text).toBe('Minor Healing Potion');
    expect(beltLines(['antidote', 'antidote'], found, 1, false).slice(0, 5).map((l) => l.text)).toEqual(['Antidote Potion (2)', ...RESIST_POTIONS.antidote.lines]);
  });
});

describe('the Antidote and Thawing Potions', () => {
  test("their lines say D2's numbers", () => {
    for (const def of Object.values(RESIST_POTIONS)) {
      const name = def.element === 'poison' ? 'Poison' : 'Cold';
      expect(def.lines).toEqual([expect.any(String), `${name} Resist +${def.resist}%`, `+${def.maxResist}% to Maximum ${name} Resist`, `For ${def.seconds} seconds`]);
    }
    expect([RESIST_POTIONS.antidote.seconds, RESIST_POTIONS.antidote.resist, RESIST_POTIONS.antidote.maxResist]).toEqual([30, 50, 10]);
  });

  test('an antidote cures poison and gives +50% poison resistance and +10% to its maximum for 30 seconds', () => {
    const world = castWorld('sorceress');
    world.afflictions.poison = { dps: 40, left: 6 };
    world.player.resist = { poison: 70 };
    expect(heroResistance(world.player, 'poison')).toBe(70);
    drink(world, 'antidote');
    expect(world.afflictions.poison).toEqual({ dps: 0, left: 0 });
    expect(world.player.resist.poison).toBe(120);
    expect(resistCap(world.player, 'poison')).toBe(85);
    expect(heroResistance(world.player, 'poison')).toBe(85);
    expect(world.player.potionStates).toEqual({ antidote: 30 });
  });

  test('drunk again while it lasts, its 30 seconds start again and nothing adds; it ends with them, taking its resistances off', () => {
    const world = castWorld('sorceress');
    drink(world, 'antidote');
    updatePlayerAfflictions(world, 20);
    expect(world.player.potionStates?.antidote).toBeCloseTo(10, 6);
    drink(world, 'antidote');
    expect(world.player.potionStates?.antidote).toBe(30);
    expect([world.player.resist?.poison, world.player.maxResist?.poison]).toEqual([50, 10]);
    updatePotionStates(world.player, 29);
    expect(world.player.resist?.poison).toBe(50);
    updatePotionStates(world.player, 1);
    expect(world.player.potionStates).toEqual({});
    expect([world.player.resist?.poison, world.player.maxResist?.poison]).toEqual([0, 0]);
  });

  test("a thawing potion cures freezing and chill, and the cold's state is its own beside the antidote's", () => {
    const world = castWorld('paladin');
    Object.assign(world.afflictions, { frozen: 2, chill: 4 });
    drink(world, 'antidote');
    updatePotionStates(world.player, 10);
    drink(world, 'thawing');
    expect([world.afflictions.frozen, world.afflictions.chill]).toEqual([0, 0]);
    expect([world.player.resist?.cold, world.player.maxResist?.cold]).toEqual([50, 10]);
    updatePotionStates(world.player, 20);
    // The antidote's ran out; the thawing potion's has 10 seconds left.
    expect(world.player.potionStates).toEqual({ thawing: 10 });
    expect([world.player.resist?.poison, world.player.resist?.cold]).toEqual([0, 50]);
  });

  test('neither heals', () => {
    const world = castWorld('sorceress');
    Object.assign(world.player, { maxLife: 1000, life: 10 });
    drink(world, 'thawing');
    expect(world.player.life).toBe(10);
  });
});

describe("the next fresh run's belt", () => {
  test('takes what was bought as if picked up, and the list keeps only what had no room', () => {
    const save = bank(0, { sorceress: ['healing', 'healing', 'antidote'], amazon: ['thawing'] });
    const belt = newBelt(3);
    expect(takeBought(save, 'sorceress', belt)).toBe(3);
    expect(belt.columns).toEqual([['healing', 'healing'], ['antidote'], [], []]);
    expect(save.beltBought).toEqual({ amazon: ['thawing'] });
    // A kept hero's belt with potions in it already (a Sash), three columns full: what fits goes in.
    const full = { rows: 2, columns: [['potion', 'potion'], ['potion'], ['rejuvenation', 'rejuvenation'], []] } as ReturnType<typeof newBelt>;
    const kept = bank(0, { amazon: ['thawing', 'antidote', 'thawing'] });
    expect(takeBought(kept, 'amazon', full)).toBe(2);
    expect(full.columns[3]).toEqual(['thawing', 'thawing']);
    expect(kept.beltBought).toEqual({ amazon: ['antidote'] });
    expect(takeBought(bank(0), 'amazon', newBelt(1))).toBe(0);
  });

  test("a fresh run takes them, and so does CONTINUE's run, its saved run holding them (Game.ts)", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    // Every fresh start: the waypoint's new run, PLAY AGAIN and a kept hero's start that falls back to a fresh one.
    expect(game.match(/this\.reset\(\);\n\s*this\.takeBoughtPotions\(\);/g)?.length).toBe(4);
    // A kept hero's or a tier's start takes them before its act is saved, and a resumed run (mode 'resume') too, into
    // its saved run as well (HOR-5649).
    expect(game).toContain("prepare: () => this.takeBoughtPotions(mode === 'resume')");
    expect(game.match(/this\.takeBoughtPotions\(/g)?.length).toBe(5);
    const take = game.slice(game.indexOf('private takeBoughtPotions('), game.indexOf('private endingActions('));
    expect(take).toContain('takeBoughtContinued(this.save, this.kit.id, belt, savedRun(this.save, this.kit.id, this.whose))');
  });
});

describe('the save', () => {
  test('an old save without the field loads with nothing bought, and one with it keeps what makes sense', () => {
    localStorage.clear();
    const old = loadSave('sorceress');
    expect(old.beltBought).toBeUndefined();
    old.beltBought = { sorceress: ['healing', 'thawing'] };
    writeSave(old);
    expect(loadSave('sorceress').beltBought).toEqual({ sorceress: ['healing', 'thawing'] });
    localStorage.clear();
    expect(readBeltBought({ sorceress: ['healing', 'potion', 'antidote', 7], cowKing: ['healing'], amazon: 'healing', druid: [] }, ['sorceress', 'amazon', 'druid'])).toEqual({ sorceress: ['healing', 'antidote'] });
    expect(readBeltBought([], ['sorceress'])).toBeUndefined();
    expect(readBeltBought({ sorceress: Array(40).fill('healing') }, ['sorceress'])?.sorceress).toHaveLength(16);
  });

  test("a saved run's belt reads back with Akara's potions in it", () => {
    const written = {
      version: 1,
      cls: 'sorceress',
      difficulty: 'normal',
      act: 2,
      time: 1.25,
      run: { xp: 13, level: 11, pendingLevelUps: 0, pendingChests: [], buildFullAt: null },
      build: {
        level: 11,
        skills: [
          { id: 'fireBolt', level: 3, cooldown: 0 },
          { id: 'iceBolt', level: 2, cooldown: 0 },
          { id: 'frostNova', level: 2, cooldown: 0 },
        ],
        passives: { warmth: 3, replenish: 1 },
        banished: [],
        attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
        trees: [0, 0, 0],
        rerolls: 2,
        skips: 2,
        banishes: 2,
        history: [...Array(10).fill('level'), 'passive:warmth', 'passive:warmth', 'passive:replenish', 'passive:warmth'],
      },
      hero: { revives: 0 },
      world: { kills: 0, belt: { rows: 2, columns: [['healing', 'healing'], ['antidote'], ['thawing'], ['potion']] } },
    };
    expect(readSavedRun(written, 'sorceress')?.world.belt?.columns).toEqual([['healing', 'healing'], ['antidote'], ['thawing'], ['potion']]);
    // A column of two kinds never reads.
    const mixed = { ...written, world: { kills: 0, belt: { rows: 2, columns: [['healing', 'potion'], [], [], []] } } };
    expect(readSavedRun(mixed, 'sorceress')).toBeNull();
  });
});

// The review of 27 Oct: a tier start under No Potions in the Belt took her whole list into a belt it can't drink from.
test('a Terror tier with No Potions in the Belt leaves the bought potions on her list', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  const take = game.slice(game.indexOf('private takeBoughtPotions('), game.indexOf('private endingActions('));
  expect(take).toContain('if (this.world.terror && beltShut(this.world.terror.affixes)) return;');
  expect(take.indexOf('beltShut')).toBeLessThan(take.indexOf('takeBought(this.save'));
  expect(take.indexOf('beltShut')).toBeLessThan(take.indexOf('takeBoughtContinued('));
});
