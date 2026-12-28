// HOR-8235: a player asked to see every aura and buff on the hero, as the debuff row shows monsters' curses; Discord's #suggestion asked the same
// (+30). The buff row (heroBuffs.ts) now shows every good effect on the hero the skill strip doesn't: the timed ones
// (shrines, Akara's potions, warcries, Holy Shield, the armors, Blade Shield, gear's procs) and the auras from her
// mercenary and her gear, in a fixed order, at most BUFF_CAP icons and a "+N".
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld } from './castWorld.ts';
import { addAuraSource, liftRadius, wearAuras, type AuraSource } from '../src/game/classes/paladin.ts';
import { BUFF_CAP, buffLines, capBuffs, drainShare, FROM_GEAR, FROM_MERCENARY, heroBuffs, moreLines, SHOW_SECONDS, type BuffView } from '../src/game/heroBuffs.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { drinkResistPotion } from '../src/game/potionStates.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Learned } from '../src/game/skills.ts';
import type { World } from '../src/game/types.ts';

/** Plays `world` for `seconds` with `learned`, syncing passives every frame as the run does (Game.ts). */
function play(world: World, seconds = 0.2, learned: Learned = build({})) {
  castFor(world, learned, seconds, (w) => void syncPassives(w.player, learned.passives));
}

const ids = (views: readonly BuffView[]) => views.map((v) => v.id);

describe("the mercenary's aura reaches the row while the hero stands in its reach", () => {
  test("his level 3 Might beside her: Might's icon, its level, from her mercenary, and no seconds (it's an aura)", () => {
    const world = castWorld('sorceress', []);
    const merc: AuraSource = { centre: { x: 60, y: 0 }, id: 'might', level: 3 };
    addAuraSource(world, merc);
    play(world);
    expect(heroBuffs(world)).toEqual([{ id: 'aura:mercenary:might', picture: { skill: 'Might' }, name: 'Might', lines: ['Level 3'], from: FROM_MERCENARY }]);
  });

  test('out of its reach it goes, as it no longer lifts her', () => {
    const world = castWorld('sorceress', []);
    const merc: AuraSource = { centre: { x: 60, y: 0 }, id: 'prayer', level: 2 };
    addAuraSource(world, merc);
    play(world);
    expect(ids(heroBuffs(world))).toEqual(['aura:mercenary:prayer']);
    merc.centre.x = liftRadius('prayer', 2) + 20;
    play(world);
    expect(heroBuffs(world)).toEqual([]);
  });

  test("a Paladin's own Might stronger than the mercenary's stays on the skill strip alone; a stronger mercenary's shows", () => {
    const world = castWorld('paladin', []);
    const learned = build({}, { might: 4 });
    const merc: AuraSource = { centre: { x: 60, y: 0 }, id: 'might', level: 2 };
    addAuraSource(world, merc);
    play(world, 0.2, learned);
    expect(heroBuffs(world)).toEqual([]);
    merc.level = 6;
    play(world, 0.2, learned);
    expect(heroBuffs(world)).toMatchObject([{ id: 'aura:mercenary:might', lines: ['Level 6'], from: FROM_MERCENARY }]);
  });
});

test("his gear's aura (Insight's Meditation) shows at its item's D2 level, as her gear's does, not this game's", () => {
  const world = castWorld('sorceress', []);
  addAuraSource(world, { centre: { x: 60, y: 0 }, id: 'meditation', level: 4, d2Level: 17 });
  play(world);
  expect(heroBuffs(world)).toMatchObject([{ id: 'aura:mercenary:meditation', lines: ['Level 17'], from: FROM_MERCENARY }]);
});

test("gear's aura on the hero shows at its item's D2 level, from her gear", () => {
  const world = castWorld('barbarian', []);
  wearAuras(world, { holyShock: 3 }, { holyShock: 15 });
  play(world);
  expect(heroBuffs(world)).toEqual([{ id: 'aura:gear:holyShock', picture: { skill: 'Holy Shock' }, name: 'Holy Shock', lines: ['Level 15'], from: FROM_GEAR }]);
});

test("Akara's Thawing Potion shows its belt picture and its resistances while its 30 seconds last", () => {
  const world = castWorld('druid', []);
  drinkResistPotion(world, 'thawing');
  expect(heroBuffs(world)).toEqual([{ id: 'thawing', picture: { potion: 'thawing' }, name: 'Thawing Potion', lines: ['Cold Resist +50%', '+10% to Maximum Cold Resist'], left: 30 }]);
});

test('the shrine on her wears its D2 state overlay, with its name and seconds', () => {
  const world = castWorld('amazon', []);
  expect(heroBuffs(world, { id: 'armor', name: 'Armor Shrine', left: 31 })).toEqual([{ id: 'shrine', picture: { shrine: 'armor' }, name: 'Armor Shrine', lines: [], left: 31 }]);
  // The untimed shrines leave nothing on her.
  expect(heroBuffs(world, { id: 'refill', name: 'Refilling Shrine', left: 1 })).toEqual([]);
});

test("a Barbarian's Shout, then Battle Orders, show while they last, with their seconds", () => {
  for (const id of ['shout', 'battleOrders'] as const) {
    // A warcry is cast with a monster near (castWorld's dummy).
    const world = castWorld('barbarian');
    play(world, 1, build({ [id]: 1 }));
    const views = heroBuffs(world);
    expect(ids(views)).toEqual([id]);
    expect(views[0]).toMatchObject({ picture: { skill: id === 'shout' ? 'Shout' : 'Battle Orders' }, name: id === 'shout' ? 'Shout' : 'Battle Orders' });
    expect(views[0].left).toBeGreaterThan(0);
  }
});

test("a Sorceress's Frozen Armor shows as hers, with its seconds", () => {
  const world = castWorld('sorceress', []);
  play(world, 0.5, build({ frozenArmor: 1 }));
  expect(heroBuffs(world)).toMatchObject([{ id: 'armor', picture: { skill: 'Frozen Armor' }, name: 'Frozen Armor' }]);
});

test("gear's Enchant (HOR-9010's) joins the row from her gear, with its level and seconds", () => {
  const world = castWorld('barbarian', []);
  world.player.gearSkills = { 'charge:enchant:23': 20 };
  world.time += 0.5;
  updateGearSkills(world, 0.5);
  expect(heroBuffs(world)).toMatchObject([{ id: 'enchant', picture: { skill: 'Enchant' }, name: 'Enchant', lines: ['Level 23'], from: FROM_GEAR }]);
});

describe('the order is fixed, so icons keep their places as they tick and are cast again', () => {
  test("timed first (shrine, potion, gear proc), then the mercenary's aura, then gear's", () => {
    const world = castWorld('barbarian', []);
    addAuraSource(world, { centre: { x: 40, y: 0 }, id: 'might', level: 2 });
    world.player.gearSkills = { 'charge:enchant:10': 20 };
    world.time += 0.5;
    updateGearSkills(world, 0.5);
    // After the gear's update, which wears the gear's own auras (none here) in place of the test's.
    wearAuras(world, { sanctuary: 2 }, { sanctuary: 12 });
    drinkResistPotion(world, 'antidote');
    expect(ids(heroBuffs(world, { id: 'skill', name: 'Skill Shrine', left: 20 }))).toEqual(['shrine', 'antidote', 'enchant', 'aura:mercenary:might', 'aura:gear:sanctuary']);
  });

  test('two of a kind keep their places whichever has longer left', () => {
    const world = castWorld('druid', []);
    drinkResistPotion(world, 'thawing');
    world.player.potionStates!.thawing = 5;
    drinkResistPotion(world, 'antidote');
    expect(ids(heroBuffs(world))).toEqual(['antidote', 'thawing']);
  });
});

describe('the cap', () => {
  const view = (i: number): BuffView => ({ id: `b${i}`, picture: { skill: 'Might' }, name: `B${i}`, lines: [] });
  test(`${BUFF_CAP} show as they are; one more and the last place is a "+N" holding the rest`, () => {
    const eight = Array.from({ length: BUFF_CAP }, (_, i) => view(i));
    expect(capBuffs(eight)).toEqual({ shown: eight, more: [] });
    const eleven = Array.from({ length: BUFF_CAP + 3 }, (_, i) => view(i));
    const { shown, more } = capBuffs(eleven);
    expect(shown).toHaveLength(BUFF_CAP - 1);
    expect(more.map((v) => v.id)).toEqual(['b7', 'b8', 'b9', 'b10']);
  });
});

describe('the "+N" list never runs taller than its box has rows for', () => {
  // A hidden effect as the row has them: a level, whose it is, and seconds for every other one.
  const effect = (i: number): BuffView => ({ id: `b${i}`, picture: { skill: 'Might' }, name: `B${i}`, lines: [`Level ${i}`], from: FROM_GEAR, ...(i % 2 ? { left: 20 } : {}) });
  const many = (n: number) => Array.from({ length: n }, (_, i) => effect(i));

  test('where it fits, each effect brief: its name, level, whose it is and its seconds', () => {
    expect(moreLines(many(3), 40)).toEqual(many(3).flatMap((v) => buffLines(v, true)));
  });

  test('a little too tall: each loses its level first, keeping whose it is and its seconds', () => {
    const views = many(6);
    const full = views.flatMap((v) => buffLines(v, true)).length;
    const lines = moreLines(views, full - 1);
    expect(lines.map((l) => l.text)).not.toContain('Level 1');
    expect(lines.filter((l) => l.text === FROM_GEAR)).toHaveLength(6);
    expect(lines.filter((l) => l.color === 'white').map((l) => l.text)).toEqual(['B0', 'B1', 'B2', 'B3', 'B4', 'B5']);
  });

  test('far too tall: the first that fit, whole, then "And N more" counting the rest', () => {
    const lines = moreLines(many(20), 12);
    // Each entry whole, two or three lines: within an entry's length of the budget.
    expect(lines.length).toBeLessThanOrEqual(12);
    expect(lines.length).toBeGreaterThan(12 - 3);
    const names = lines.filter((l) => l.color === 'white').map((l) => l.text);
    expect(lines.at(-1)).toEqual({ text: `And ${20 - names.length} more`, color: 'grey' });
    expect(names).toEqual(many(names.length).map((v) => v.name));
  });

  test('at every budget from 1 to 80 rows and 1 to 30 effects it stays inside, and says every effect', () => {
    for (let n = 1; n <= 30; n++) {
      for (let rows = 1; rows <= 80; rows++) {
        const lines = moreLines(many(n), rows);
        const names = lines.filter((l) => l.color === 'white').length;
        const tail = /^And (\d+) more$/.exec(lines.at(-1)!.text);
        expect(lines.length).toBeLessThanOrEqual(rows);
        expect(names + (tail ? Number(tail[1]) : 0)).toBe(n);
      }
    }
  });

  test('the HUD cuts it to the rows its box has room for on the window', () => {
    expect(readFileSync('src/game/d2hud.ts', 'utf8')).toMatch(/this\.hover\(node, \(\) => moreLines\(this\.buffMore, this\.hoverRows\(node\)\)\)/);
  });
});

describe('time left at a glance', () => {
  test(`a bar that drains of the most it has had, then the seconds in its last ${SHOW_SECONDS}`, () => {
    expect(drainShare(300, 300)).toBe(1);
    expect(drainShare(150, 300)).toBeCloseTo(0.5, 10);
    expect(drainShare(SHOW_SECONDS + 0.5, 300)).toBeGreaterThan(0);
    expect(drainShare(SHOW_SECONDS, 300)).toBeNull();
    expect(drainShare(3, 300)).toBeNull();
  });
  test('an aura has neither', () => expect(drainShare(undefined, 0)).toBeNull());
});

test('the run hands the row to the HUD out of the camp, the shrine with it', () => {
  expect(readFileSync('src/game/Game.ts', 'utf8')).toMatch(/buffs: this\.camp \? \[\] : heroBuffs\(this\.world, this\.scenery\.shrines\.active\(this\.world\)\)/);
});
