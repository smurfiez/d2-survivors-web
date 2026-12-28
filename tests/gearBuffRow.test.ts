// HOR-9010: players swap to Demon Limb for its Enchant and to Metamorphosis for its Mark of the Bear, and spend 20-30 s a
// run proccing Last Wish's Fade, and nothing showed whether any of them was on. The HUD's buff row, by the life globe over
// the debuff row, shows each buff gear cast on the hero while it lasts, with the icon of the D2 skill that casts it (D2 1.14
// draws no state icons: the debuff row's rule, debuffs.ts), its level or stats and the seconds left. Metamorphosis's
// marks, which no D2 1.14 skill casts, wear their form's icon: Werebear's and Werewolf's (skills.txt Wearbear, Wearwolf).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { castWorld } from './castWorld.ts';
import { GEAR_BUFFS, gearBuffs, updateGearSkills } from '../src/game/gearSkills.ts';
import { GEAR_PASSIVES, MARK_SECONDS, rollProcs } from '../src/game/gearHooks.ts';
import { ICONS } from '../src/game/ui.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { PassiveId, World } from '../src/game/types.ts';

/** Runs the gear's skills for `seconds`, syncing her passives each frame as the run does (Game.ts). */
function run(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += 0.5) {
    world.time += 0.5;
    updateGearSkills(world, 0.5);
    syncPassives(world.player, {});
  }
}

const ids = (world: World) => gearBuffs(world).map((b) => b.id);

describe("each buff gear casts shows in the buff row with its D2 skill's icon, and goes when it ends", () => {
  test("Demon Limb's Enchant (Level 23 Enchant charges) on a Barbarian: Enchant's icon, its level, its seconds", () => {
    const world = castWorld('barbarian', []);
    world.player.gearSkills = { 'charge:enchant:23': 20 };
    expect(gearBuffs(world)).toEqual([]);
    run(world, 0.5);
    const [enchant, ...rest] = gearBuffs(world);
    expect(rest).toEqual([]);
    expect(enchant).toMatchObject({ id: 'enchant', icon: 'Enchant', name: 'Enchant', lines: ['Level 23'] });
    expect(enchant.left).toBeCloseTo(GEAR_PASSIVES.enchant(23), 0);
  });

  test("Last Wish's Fade (6% Chance to cast level 11 Fade when struck): Fade's icon, gone once its seconds run out", () => {
    const world = castWorld('barbarian', []);
    world.player.gearSkills = { 'proc:struck:fade:11': 100 };
    rollProcs(world, 'struck');
    run(world, 0.5);
    expect(gearBuffs(world)).toMatchObject([{ id: 'fade', icon: 'Fade', name: 'Fade', lines: ['Level 11'] }]);
    world.player.gearSkills = {};
    run(world, GEAR_PASSIVES.fade(11));
    expect(ids(world)).toEqual([]);
  });

  test("Metamorphosis's Mark of the Bear on a Druid holding the bear: Werebear's icon and the mark's two stats", () => {
    const world = castWorld('druid', []);
    world.held = [{ id: 'wearbear', level: 5, cooldown: 0 }];
    world.player.gearSkills = { 'proc:hit:markOfTheBear:1': 100 };
    rollProcs(world, 'hit');
    run(world, 0.5);
    const [bear, ...rest] = gearBuffs(world);
    expect(rest).toEqual([]);
    expect(bear).toMatchObject({ id: 'markOfTheBear', icon: 'Wearbear', name: 'Mark of the Bear' });
    expect(bear.lines).toEqual(['+25% Increased Attack Speed', 'Damage Reduced by 20%']);
    expect(bear.left).toBeCloseTo(MARK_SECONDS, 0);
    world.player.gearSkills = {};
    run(world, MARK_SECONDS);
    expect(ids(world)).toEqual([]);
  });

  test("Mark of the Wolf wears Werewolf's icon; several at once, the longest first", () => {
    const world = castWorld('druid', []);
    world.held = [{ id: 'wearwolf', level: 5, cooldown: 0 }];
    world.player.gearSkills = { 'proc:hit:markOfTheWolf:1': 100, 'proc:struck:fade:11': 100 };
    rollProcs(world, 'struck');
    run(world, 0.5);
    rollProcs(world, 'hit');
    run(world, 0.5);
    expect(gearBuffs(world)).toMatchObject([
      { id: 'fade', icon: 'Fade' },
      { id: 'markOfTheWolf', icon: 'Wearwolf', name: 'Mark of the Wolf', lines: ['+30% Bonus to Attack Rating', 'Increase Maximum Life 40%'] },
    ]);
  });

  test("a curse gear casts on monsters (Lower Resist) is no buff of hers: it stays out of the row", () => {
    const world = castWorld('paladin', []);
    world.player.gearSkills = { 'proc:hit:lowerResist:1': 100 };
    rollProcs(world, 'hit');
    run(world, 0.5);
    expect(world.player.lowerResist).toBeGreaterThan(0);
    expect(ids(world)).toEqual([]);
  });
});

test("a passive's icon is the one the skill strip shows for it (ui.ts ICONS)", () => {
  for (const [id, { icon }] of Object.entries(GEAR_BUFFS)) if (Object.hasOwn(ICONS, id)) expect(icon, id).toBe(ICONS[id as PassiveId]);
  expect(GEAR_BUFFS.markOfTheBear.icon).toBe(ICONS.wearbear);
  expect(GEAR_BUFFS.markOfTheWolf.icon).toBe(ICONS.wearwolf);
});

test('the run hands the row to the HUD out of the camp, and the D2 HUD draws it under the debuff row (HOR-9438)', () => {
  // Through the whole buff row's list since HOR-8235 (heroBuffs.ts, which takes gearBuffs' as they are).
  expect(readFileSync('src/game/Game.ts', 'utf8')).toMatch(/buffs: this\.camp \? \[\] : heroBuffs\(this\.world,/);
  expect(readFileSync('src/game/heroBuffs.ts', 'utf8')).toMatch(/for \(const b of gearBuffs\(world\)\)/);
  const hud = readFileSync('src/game/d2hud.ts', 'utf8');
  expect(hud).toMatch(/this\.buffs\(s\.buffs \?\? \[\]\)/);
  const css = readFileSync('src/style.css', 'utf8');
  expect(css).toMatch(/#ctrlpnl\.covered #buffs \{\s*display: none;/);
  // The buffs stay put and the debuffs, short-lived, stand over them (HOR-9438): never the other way round.
  expect(css).toMatch(/#buffs:not\(:empty\) ~ #debuffs \{/);
  expect(css).not.toMatch(/#debuffs:not\(:empty\) ~ #buffs/);
  expect(hud.indexOf('this.buffRow,\n')).toBeLessThan(hud.indexOf('this.debuffRow,\n'));
});
