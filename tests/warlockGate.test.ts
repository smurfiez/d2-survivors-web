import { CLASS_ATTRIBUTES, AUTO_SPLIT } from '../src/game/upgrades.ts';
import { ENERGY_DAMAGE } from '../src/game/config.ts';
import { FCR_BREAKPOINTS } from '../src/game/siege/boons.ts';
import { OWN_CASTER_KINDS } from '../src/game/akaraWares.ts';
import { ICONS } from '../src/game/ui.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import { expect, test } from 'vitest';
import { ROSTER, kitFor, ALL_SKILLS } from '../src/game/classes/index.ts';
import { CLASS_TREES, SKILLTAB_ORDER } from '../src/game/classes/trees.ts';
import { CLASSES } from '../src/leaderboard/rules.ts';
import { onlineApi } from '../src/game/online/config.ts';
import { baseList, runewordList, setItemList, uniqueList } from '../src/game/items.ts';

test('normal installs have no Warlock picks or class; the server takes him (D2R players play him online, HOR-4429)', () => {
  expect(kitFor('warlock')).toBeNull();
  expect(ROSTER.map((r) => r.id)).not.toContain('warlock');
  expect(ALL_SKILLS).not.toHaveProperty('miasmaBolt');
  expect(Object.keys(CLASS_TREES)).toHaveLength(7);
  expect(SKILLTAB_ORDER).not.toContain('warlock');
  expect(CLASSES).toContain('warlock');
  expect(onlineApi({ MODE: 'warlock', DEV: true }, true)).toBeNull();
});

test('normal installs have none of his class items (HOR-4429)', () => {
  expect(baseList().map((b) => b.name)).not.toContain('Old Book');
  expect(uniqueList().map((u) => u.name)).not.toContain('Measured Wrath');
  expect(setItemList().map((s) => s.name)).not.toContain("Horazon's Secrets");
  expect(runewordList().map((r) => r.name)).not.toContain('Vigilance');
});

test('classic shared maps have no Warlock keys', () => {
  for (const map of [CLASS_ATTRIBUTES, AUTO_SPLIT, ENERGY_DAMAGE, FCR_BREAKPOINTS, OWN_CASTER_KINDS])
    expect(map).not.toHaveProperty('warlock');
  for (const map of [ICONS, SKILL_MODS]) expect(map).not.toHaveProperty('summonGoatman');
});

test('the save readers walk the classic seven alone, in their order', async () => {
  const { SAVE_CLASSES } = await import('../src/game/classes/trees.ts');
  expect(SAVE_CLASSES).toEqual(['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress']);
});

test('the caster lists are the classic ones', async () => {
  const { GEAR_CASTERS } = await import('../src/game/classes/d2Damage.ts');
  const { SOFT_CAP } = await import('../src/game/fcr.ts');
  const { D2_POINT_CLASSES } = await import('../src/game/skills.ts');
  expect(GEAR_CASTERS).toEqual(['sorceress', 'necromancer', 'druid', 'assassin']);
  expect([...SOFT_CAP]).toEqual(['sorceress', 'necromancer', 'druid', 'assassin']);
  expect(D2_POINT_CLASSES).toEqual(['sorceress', 'necromancer', 'druid', 'assassin', 'paladin']);
});

test("installedClasses' own rule: his row last when installed, gone otherwise, the classic order kept", async () => {
  const { withWarlock } = await import('../src/game/classes/warlockInstalled.ts');
  const all = { warlock: 8, amazon: 1, sorceress: 2, necromancer: 3 };
  expect(Object.keys(withWarlock(all, true))).toEqual(['amazon', 'sorceress', 'necromancer', 'warlock']);
  expect(Object.keys(withWarlock(all, false))).toEqual(['amazon', 'sorceress', 'necromancer']);
});
