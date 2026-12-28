// HOR-4429: the Warlock in every system a classic hero has, in his playtest. Each test names the system it covers; the
// classic install's side is tests/warlockGate.test.ts.
import { expect, test, vi } from 'vitest';
import { CLASS_TREES, SAVE_CLASSES } from '../src/game/classes/trees.ts';
import { gearD2Levels, GEAR_CASTERS } from '../src/game/classes/d2Damage.ts';
import { elementPool } from '../src/game/combat.ts';
import { craftBases, craftLines } from '../src/game/craft.ts';
import { SOFT_CAP } from '../src/game/fcr.ts';
import { D2_POINT_CLASSES } from '../src/game/skills.ts';
import { readGearSets } from '../src/game/gearSets.ts';
import { baseUp } from '../src/leaderboard/baseChains.ts';
import { upgradeCost } from '../src/leaderboard/forge.ts';
import { rollBase, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';

// As warlockInstalled.ts installedClasses does in the playtest: his row last.
vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

const KEY = 'd2-survivors/save/v1';
let ids = 0,
  seed = 1;
const cap = (): Item => ({ id: `w${++ids}`, base: 'Cap', type: 'head', rarity: 'magic', name: 'Cap', level: 30, mods: [] }) as Item;
const act = (save: Save, body: ActionBody): ActionResult => commit(save, { ...body, seed: seed++ });

test('saves: every per-class reader walks his part of a save, last, after the classic seven in their order', () => {
  expect(SAVE_CLASSES).toEqual(['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', 'warlock']);
  // installedClasses puts him last, so the seven classes' item rolls and orders stay as classic's.
  expect(Object.keys(CLASS_TREES).at(-1)).toBe('warlock');
});

test('gear sets: his are read back from a stored save, and wearing one loses nothing he wore', () => {
  localStorage.removeItem(KEY);
  const save = loadSave('warlock');
  const [hat, old] = [cap(), cap()];
  save.equippedByClass.warlock = { head: hat };
  expect(act(save, { kind: 'saveGearSet', cls: 'warlock', index: 0 }).ok).toBe(true);
  expect(readGearSets(JSON.parse(JSON.stringify(save.gearSets)))?.warlock?.[0]?.worn.head).toBe(hat.id);
  // He puts the cap in the shared tab and wears an old one; the set brings the cap back and puts the old one away.
  save.equippedByClass.warlock = { head: old };
  save.stashTabs.shared2 = [Object.assign(hat, { at: { x: 0, y: 0 } })];
  const r = act(save, { kind: 'wearGearSet', cls: 'warlock', index: 0 });
  expect(r.ok).toBe(true);
  expect(save.equippedByClass.warlock).toEqual({ head: hat });
  expect(save.stashTabs.warlock?.map((i) => i.id)).toEqual([old.id]);
});

test("Tools of the Trade: his first pick deals grimoires, his class's own, and only his", () => {
  const books = craftBases('warlock').filter((b) => /Tome|Codex|Book|Text|Compendium|Grimoire|Volume/.test(b));
  // The exceptional of each of D2R's five chains (armor.txt UberCode).
  expect(books.sort()).toEqual(['Burnt Text', 'Dark Codex', 'Dark Tome', 'Possessed Compendium', 'Possessed Grimoire']);
  for (const base of books) expect(craftLines(base, 'warlock').length, base).toBeGreaterThan(0);
  expect(craftBases('paladin').some((b) => books.includes(b))).toBe(false);
});

test("Charsi's Upgrade: a grimoire climbs its D2R chain to its elite", () => {
  expect(baseUp('Old Book', 1)).toBe('Burnt Text');
  expect(baseUp('Old Book', 2)).toBe('Forgotten Volume');
  expect(baseUp('Possessed Grimoire', 1)).toBe('Blasphemous Grimoire');
  expect(upgradeCost('Tome', undefined, 'magic')).not.toBeNull();
  expect(upgradeCost('Blasphemous Compendium', undefined, 'rare')).toBeNull();
});

test("automagic: a grimoire rolls D2R's group 306, magic or fire damage", () => {
  const autos = Array.from({ length: 40 }, () => rollBase('Grimoire', 'magic', 30, 30, 'warlock').mods.filter((m) => m.auto));
  expect(autos.every((mods) => mods.length > 0)).toBe(true);
  const stats = new Set(autos.flat().map((m) => m.stat));
  expect([...stats].some((s) => /magic/i.test(s))).toBe(true);
  expect([...stats].some((s) => /fire/i.test(s))).toBe(true);
  // dmg-mag's two ends are each fixed (properties.txt 15, 16): of Shadows 3-5 ... of Nightmares 21-30, never one number.
  const ends = new Set(['3-5', '6-10', '11-20', '21-30']);
  for (const mods of autos) {
    const lo = mods.find((m) => /magic/i.test(m.stat) && /min/i.test(m.stat));
    const hi = mods.find((m) => /magic/i.test(m.stat) && /max/i.test(m.stat));
    if (lo || hi) expect(ends.has(`${lo?.value}-${hi?.value}`), `${lo?.value}-${hi?.value}`).toBe(true);
  }
});

test("needs: his demon passives wait on a demon, read from the cards a level-up deals", async () => {
  const { kitFor } = await import('../src/game/classes/index.ts');
  const { newBuild, rollChoices } = await import('../src/game/upgrades.ts');
  const kit = kitFor('warlock')!;
  const offered = (skills: string[]) => {
    const b = { ...newBuild(kit), level: 30, skills: skills.map((id) => ({ id, level: 1, cooldown: 0 })) } as never;
    return rollChoices(b, 1000).map((c) => ('id' in c ? c.id : ''));
  };
  expect(offered(['miasmaBolt'])).not.toContain('demonicMastery');
  expect(offered(['miasmaBolt'])).not.toContain('bloodOath');
  expect(offered(['summonGoatman'])).toContain('demonicMastery');
  expect(offered(['summonGoatman'])).toContain('bloodOath');
});

test("casters: his gear's skill damage multiplies as a caster's, his +skills count as theirs, his cast rate's cap is soft", () => {
  expect(GEAR_CASTERS).toContain('warlock');
  expect(D2_POINT_CLASSES.filter((c) => c === 'warlock')).toHaveLength(1);
  expect(gearD2Levels('warlock')).toBe(gearD2Levels('sorceress'));
  expect(SOFT_CAP.has('warlock')).toBe(true);
  // +50% Fire Skill Damage on 2.0 of Energy's share multiplies it, where an attacker's would add.
  const hero = { mastery: { fire: 2.5 }, elementOwn: { fire: 0.5 } } as never;
  expect(elementPool({ ...(hero as object), cls: 'warlock' } as never, 'fire')).toBeCloseTo(3);
  expect(elementPool({ ...(hero as object), cls: 'barbarian' } as never, 'fire')).toBe(2.5);
});
