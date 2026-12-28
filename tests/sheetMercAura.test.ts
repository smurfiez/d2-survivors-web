// HOR-8288: beta players read a Barbarian's damage on the character screen at about 40 million a second, against billions
// dealt. Part of it was the camp's sheet itself: his Desert Mercenary's Might lifts him within a second of every run (a
// level 35 Might, ×2.4 on a beta Barbarian's blows), and the camp, where no hireling stands, read him without it. D2's
// character screen counts a hireling's aura while he stands by, in town too. The camp's sheet (Game.ts sheetNumbers,
// and its item preview) now reads her with her hireling's auras that lift her, as he stands beside her in a run.
import { beforeAll, describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castWorld } from './castWorld.ts';
import { addAuraSource, removeAuraSource, type AuraSource } from '../src/game/classes/paladin.ts';
import type { GearPreview, HeroNumbers } from '../src/game/heroStats.ts';
import { gearTotals, type EquipSlot, type Item, type Mod } from '../src/game/items.ts';
import type { Equipped } from '../src/game/meta.ts';
import { mercLevelWith, mercPlayer, mercStats } from '../src/game/merc.ts';
import { desertAura } from '../src/game/mercs/desert.ts';
import type { Learned } from '../src/game/skills.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Player, World } from '../src/game/types.ts';

type Bare = {
  world: World;
  save: Record<string, unknown>;
  refreshGear(): Item[];
  sheetNumbers(p: Player, learned: Learned, live: boolean): HeroNumbers;
  previewGear(p: Player, learned: Learned, inRun: boolean, item: Item, at?: EquipSlot): GearPreview | null;
};
let GameProto: object;
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  GameProto = (await import('../src/game/Game.ts')).Game.prototype;
});

const item = (id: string, base: string, type: Item['type'], mods: Mod[], rarity: Item['rarity'] = 'unique'): Item => ({ id, base, type, rarity, name: id, level: 80, mods });
const axe = () => item('Axe', 'Berserker Axe', 'weapon', [{ stat: 'damage', value: 200 }], 'rare');
const learned: Learned = build({ frenzy: 1, whirlingAxes: 1, doubleThrow: 6 });

/** A level 99 Barbarian on a bare Game, with `merc` hired for him (none with null), in a world with no hireling standing. */
function campGame(merc: { picks: string[]; worn?: Partial<Record<'weapon' | 'head' | 'body' | 'shield', Item>>; dead?: true } | null) {
  const world = castWorld('barbarian', []);
  world.player.level = 99;
  const equipped: Equipped = { weapon: axe() };
  const game = Object.create(GameProto) as Bare;
  Object.assign(game, {
    world,
    kit: { id: 'barbarian' },
    camp: null,
    difficulty: 'hell',
    build: { ...learned, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 } },
    save: { ranks: {}, extraRanks: {}, ...(merc && { mercs: { barbarian: { active: 'desert', hired: { desert: { name: 0, ...merc } } } } }) },
    purse: { carried: () => 0 },
    gearOn: {},
    gearOnTotals: gearTotals({}),
    gearOnSockets: '',
    charmsOn: [],
    equippedOf: () => equipped,
    charmsFor: () => [],
    borrowGearArt: () => {},
  });
  game.refreshGear();
  syncPassives(world.player, learned.passives);
  return { game, p: world.player };
}

const hits = (n: HeroNumbers) => n.skills.map((s) => [s.id, s.min, s.max, s.perSecond?.toFixed(6)]);
const damage = (n: HeroNumbers) => Number(n.stats.find((s) => s.label === 'Damage')!.num);

/**
 * The same hero in a run with `merc` beside her: his aura on the field as his upkeep puts it (mercs/desert.ts), at his
 * level with his gear's +skills, centred on him where he stands by her; the run's hireling in World.merc.
 */
function besideHim(merc: { picks: string[]; worn?: Partial<Record<'weapon' | 'head' | 'body' | 'shield', Item>> }) {
  const { game, p } = campGame(null);
  const level = mercLevelWith('desert', p.level);
  const him = mercPlayer('desert', level, merc.picks, merc.worn ?? {});
  him.x = p.x + 20;
  him.y = p.y;
  const aura = desertAura({ picks: merc.picks, stats: mercStats('desert', level), player: him })!;
  const source: AuraSource = { centre: him, id: aura.id, level: aura.level };
  game.world.merc = { player: him, standing: true } as World['merc'];
  addAuraSource(game.world, source);
  syncPassives(p, learned.passives);
  const numbers = game.sheetNumbers(p, learned, true);
  removeAuraSource(game.world, source);
  return { numbers, level: aura.level };
}

describe("the camp's sheet reads her with her hireling's auras, as he stands by her in a run (HOR-8288)", () => {
  test("a Desert Mercenary's Might: the camp's numbers are the run's beside him", () => {
    const alone = campGame(null);
    const hired = campGame({ picks: ['jab', 'might'] });
    const run = besideHim({ picks: ['jab', 'might'] });
    expect(run.level).toBeGreaterThan(0);
    const camp = hired.game.sheetNumbers(hired.p, learned, true);
    expect(damage(camp)).toBeGreaterThan(damage(alone.game.sheetNumbers(alone.p, learned, true)) * 1.2);
    expect(hits(camp)).toEqual(hits(run.numbers));
  });

  test("his +skills raise it as they raise his aura in a run", () => {
    const worn = { head: item('Circlet', 'Circlet', 'head', [{ stat: 'allSkills', value: 3 }], 'rare') };
    const hired = campGame({ picks: ['jab', 'might'], worn });
    const run = besideHim({ picks: ['jab', 'might'], worn });
    expect(hits(hired.game.sheetNumbers(hired.p, learned, true))).toEqual(hits(run.numbers));
  });

  test('an aura his gear bears lifts her too, as his gear bears it in a run', () => {
    const worn = { weapon: item('Mighty Pike', 'War Pike', 'weapon', [{ stat: 'aura:might', value: 15 }]) };
    const alone = campGame(null);
    const hired = campGame({ picks: ['jab', 'prayer'], worn });
    expect(damage(hired.game.sheetNumbers(hired.p, learned, true))).toBeGreaterThan(damage(alone.game.sheetNumbers(alone.p, learned, true)) * 1.2);
  });

  test('a fallen hireling waits out the run: nothing of his', () => {
    const alone = campGame(null);
    const fallen = campGame({ picks: ['jab', 'might'], dead: true });
    expect(hits(fallen.game.sheetNumbers(fallen.p, learned, true))).toEqual(hits(alone.game.sheetNumbers(alone.p, learned, true)));
  });

  test("an aura that doesn't lift her (Holy Freeze) changes nothing", () => {
    const alone = campGame(null);
    const hired = campGame({ picks: ['jab', 'holyFreeze'] });
    expect(hits(hired.game.sheetNumbers(hired.p, learned, true))).toEqual(hits(alone.game.sheetNumbers(alone.p, learned, true)));
  });

  test("in a run his own aura stands on the field: the sheet reads what's there, none added", () => {
    const { game, p } = campGame({ picks: ['jab', 'might'] });
    game.world.merc = { player: mercPlayer('desert', 99), standing: false } as World['merc'];
    const alone = campGame(null);
    expect(hits(game.sheetNumbers(p, learned, true))).toEqual(hits(alone.game.sheetNumbers(alone.p, learned, true)));
  });

  test("an item previewed in the camp reads with him too: the preview's numbers are the worn item's", () => {
    const { game, p } = campGame({ picks: ['jab', 'might'] });
    const before = game.sheetNumbers(p, learned, true);
    const preview = game.previewGear(p, learned, true, axe(), 'weapon');
    // The same axe again: nothing changes, his Might in both reads.
    if (!preview || !('numbers' in preview)) throw new Error('no preview');
    expect(hits(preview.numbers)).toEqual(hits(before));
  });

  test("the read leaves the hero as it was", () => {
    const { game, p } = campGame({ picks: ['jab', 'might'] });
    const state = () => JSON.parse(JSON.stringify({ ...p, sprite: null }));
    const was = state();
    game.sheetNumbers(p, learned, true);
    expect(state()).toEqual(was);
    expect(p.auraLifts ?? {}).toEqual({});
  });
});
