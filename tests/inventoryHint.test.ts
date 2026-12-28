// HOR-413: the first gear a new player could wear points them to the inventory, once a save. And a rested skill
// (HOR-373) leaves the other skills' timing as it was, as players asked.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { inventoryFound, inventoryHintDue } from '../src/game/inventoryHint.ts';
import { wirtsLeg, type Item } from '../src/game/items.ts';
import { loadSave, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { updateSkills } from '../src/game/skills.ts';
import { runTimers } from '../src/game/effects.ts';
import type { SkillState } from '../src/game/types.ts';

void SKILLS;

const gear = (base = 'Short Sword', type: Item['type'] = 'weapon'): Item => ({ id: `${base}-${Math.random()}`, base, type, rarity: 'normal', name: base, level: 1, mods: [] });

describe('the inventory hint', () => {
  test('shows for the first gear picked up, then never again in that save', () => {
    const save = loadSave('sorceress');
    expect(inventoryHintDue(save, gear(), 'sorceress')).toBe(true);
    expect(inventoryHintDue(save, gear('Cap', 'head'), 'sorceress')).toBe(false);
    writeSave(save);
    // A reload, another hero: the same save.
    expect(inventoryHintDue(loadSave('barbarian'), gear(), 'barbarian')).toBe(false);
  });

  test("waits for gear the hero can wear: not Wirt's Leg, nor another class's orb", () => {
    const save = loadSave('sorceress');
    expect(inventoryHintDue(save, wirtsLeg(), 'sorceress')).toBe(false);
    expect(save.inventoryHinted).toBeUndefined();
    expect(inventoryHintDue(save, gear(), 'sorceress')).toBe(true);
  });

  test('never shows once the inventory has been opened', () => {
    const save = loadSave('sorceress');
    inventoryFound(save);
    writeSave(save);
    expect(inventoryHintDue(loadSave('sorceress'), gear(), 'sorceress')).toBe(false);
  });

  test('never shows to a player who has worn gear already, an older save', () => {
    const save = loadSave('sorceress');
    save.equippedByClass.amazon = { weapon: gear('Short Bow') };
    expect(inventoryHintDue(save, gear(), 'sorceress')).toBe(false);
    expect(save.inventoryHinted).toBe(true);
  });

  test('a save code carries it to the other browser', async () => {
    const save = loadSave('sorceress');
    inventoryFound(save);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.inventoryHinted).toBe(true);
  });
});

describe('a rested skill and the others (HOR-373)', () => {
  const DT = 1 / 60;
  /** The moments Ice Bolt casts over `seconds`, beside Fire Bolt as given, at a dummy that never falls. */
  const iceBoltCasts = (fireBolt: SkillState | null, seconds = 6) => {
    const world = castWorld('sorceress', [dummy(120, 0)]);
    const ice: SkillState = { id: 'iceBolt', level: 3, cooldown: 0 };
    const skills: SkillState[] = [...(fireBolt ? [fireBolt] : []), ice];
    const casts: number[] = [];
    for (let f = 0; f < seconds / DT; f++) {
      world.grid.clear();
      for (const e of world.enemies) {
        e.life = e.maxLife;
        if (!e.dead) world.grid.insert(e);
      }
      const before = ice.cooldown - DT;
      updateSkills(world, { skills, passives: {} }, DT);
      if (ice.cooldown > before) casts.push(f);
      world.time += DT;
      runTimers(world);
    }
    return casts;
  };

  test("leaves the other skills' cooldowns alone: Ice Bolt casts on the same frames with Fire Bolt rested, held or not there", () => {
    const absent = iceBoltCasts(null);
    expect(absent.length).toBeGreaterThan(2);
    expect(iceBoltCasts({ id: 'fireBolt', level: 3, cooldown: 0, rested: true })).toEqual(absent);
    expect(iceBoltCasts({ id: 'fireBolt', level: 3, cooldown: 0 })).toEqual(absent);
  });
});
