// HOR-8189: a beta Assassin with a tempered Griffon's Eye previewed Dream on the character screen and read her damage
// well up, then put Dream on and read it much lower. The screen holds the run, so gear put on there has its stats on her
// at once (Game.ts refreshGear) but its auras only from the next frame played: Dream worn read with no Holy Shock, its
// preview (heroStats.ts withGear) with it. The screen now reads her as the next frame wears her (Game.ts sheetNumbers),
// through the preview's own swap, so a preview of an item is what wearing it shows, in every slot.
import { beforeAll, describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld } from './castWorld.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import type { GearPreview, HeroNumbers } from '../src/game/heroStats.ts';
import { activeGear, gearTotals, type EquipSlot, type Item, type Mod, type StatTotals } from '../src/game/items.ts';
import type { Equipped } from '../src/game/meta.ts';
import type { Learned } from '../src/game/skills.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Player, World } from '../src/game/types.ts';

type Bare = {
  world: World;
  build: Learned & { attributes: Record<string, number> };
  gearOn: Equipped;
  gearOnTotals: StatTotals | null;
  charmsOn: Item[];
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

/** Griffon's Eye's lines (D2's -% to Enemy Lightning Resistance, +% to Lightning Skill Damage), tempered at the Forge. */
function griffonsEye(): Item {
  const eye = item("Griffon's Eye", 'Diadem', 'head', [
    { stat: 'lightningPierce', value: 20 },
    { stat: 'lightningMastery', value: 15 },
    { stat: 'fcr', value: 25 },
  ]);
  const lines = itemTemperLines(eye);
  const on = (stat: string) => lines.find((l) => eye.mods[l.at[0]].stat === stat)!.key;
  return { ...eye, forge: { t: { [on('lightningPierce')]: 3, [on('lightningMastery')]: 4 } } };
}
/** Dream on a helm: D2's level 15 Holy Shock Aura When Equipped, and its Faster Cast Rate. */
const dream = () => item('Dream', 'Bone Visage', 'head', [{ stat: 'aura:holyShock', value: 15 }, { stat: 'fcr', value: 20 }], 'runeword');
/** Her claw, and a shield whose aura goes when a two-handed weapon takes its hand. */
const claw = () => item('Claw', 'Runic Talons', 'weapon', [{ stat: 'lightningMinDamage', value: 10 }, { stat: 'lightningMaxDamage', value: 200 }], 'rare');
const shield = () => item('Shield', 'Monarch', 'shield', [{ stat: 'aura:holyFreeze', value: 10 }, { stat: 'lightningResist', value: 30 }], 'rare');
/** The Charms window's Large Charm of Shock: counted once, in the preview as worn. */
const charm = () => item('Large Charm of Shock', 'Large Charm', 'charm', [{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 30 }], 'magic');

const learned: Learned = build({ clawsOfThunder: 5, cobraStrike: 8, fistsOfFire: 8, tigerStrike: 3, lightningSentry: 3, chargedBoltSentry: 3 });

/** Plays `world` a moment as the run does: gear's skills (its auras worn), then her passives. */
function play(world: World, seconds = 0.2) {
  castFor(world, build({}), seconds, (w) => {
    updateGearSkills(w, 1 / 60);
    syncPassives(w.player, learned.passives);
  });
}

/**
 * A run's Assassin wearing `equipped` with her charm, as Game makes her (the run's hero, the gear refreshGear put on), on
 * a bare Game: what's tested is Game's own swap, sheet and preview.
 */
function runGame(equipped: Equipped) {
  const world = castWorld('assassin', []);
  world.player.level = 99;
  const charms = [charm()];
  const game = Object.create(GameProto) as Bare;
  Object.assign(game, {
    world,
    kit: { id: 'assassin' },
    camp: null,
    difficulty: 'hell',
    build: { ...learned, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 } },
    save: {},
    purse: { carried: () => 0 },
    gearOn: {},
    gearOnTotals: gearTotals({}),
    gearOnSockets: '',
    charmsOn: [],
    equippedOf: () => equipped,
    charmsFor: () => charms,
    borrowGearArt: () => {},
  });
  game.refreshGear();
  play(world);
  return { game, p: world.player, equipped };
}

/**
 * The screen's numbers to compare: each skill's hit and second, and every stat's shown value. Hits to 6 decimals, as the
 * second is: Attack Damage is a running product (applyGear, items.ts refreshBlow), so two orders of putting gear and its
 * auras on part in the last bit (HOR-9040: 3596.8109571501755 against ...736).
 */
const shown = (n: HeroNumbers) => ({
  skills: n.skills.map((s) => [s.id, s.min.toFixed(6), s.max?.toFixed(6), s.perSecond?.toFixed(6)]),
  stats: n.stats.map((s) => [s.label, s.value]),
});
const damage = (n: HeroNumbers) => Number(n.stats.find((s) => s.label === 'Damage')!.num);

/** Her numbers with `next` previewed in `slot`, then put on there (the screen held: no frame played), then after a frame. */
function previewThenWear(equipped: Equipped, next: Item, slot: EquipSlot) {
  const { game, p } = runGame(equipped);
  const before = game.sheetNumbers(p, learned, true);
  const preview = game.previewGear(p, learned, true, next, slot);
  if (!preview || !('numbers' in preview)) throw new Error('no preview');
  equipped[slot] = next;
  if (slot === 'weapon' && next.base === 'Thresher') delete equipped.shield;
  game.refreshGear();
  const worn = game.sheetNumbers(p, learned, true);
  play(game.world);
  const played = game.sheetNumbers(p, learned, true);
  return { before, preview: preview.numbers, worn, played, game, p };
}

describe("a preview on the character screen is what wearing the item shows (HOR-8189)", () => {
  test("the tempered Griffon's Eye's Assassin previews Dream: the same numbers as Dream put on, the screen held and played", () => {
    const { before, preview, worn, played } = previewThenWear({ head: griffonsEye(), weapon: claw() }, dream(), 'head');
    // Dream's Holy Shock counts: the preview isn't Griffon's lines kept, nor the aura left out.
    expect(damage(preview)).not.toBeCloseTo(damage(before), 0);
    expect(shown(worn)).toEqual(shown(preview));
    expect(shown(played)).toEqual(shown(preview));
  });

  test("and back: Dream worn, Griffon's Eye previewed and put on, its Holy Shock gone from both", () => {
    const { preview, worn, played, p } = previewThenWear({ head: dream(), weapon: claw() }, griffonsEye(), 'head');
    expect(shown(worn)).toEqual(shown(preview));
    expect(shown(played)).toEqual(shown(preview));
    expect(p.attackAdds?.lightning ?? 0).toBe(0);
  });

  test('a ring', () => {
    const ring = item('Ring', 'Ring', 'ring', [{ stat: 'lightningPierce', value: 10 }, { stat: 'lightningMaxDamage', value: 40 }], 'rare');
    const { before, preview, worn, played } = previewThenWear({ head: dream(), weapon: claw(), ring1: item('Old Ring', 'Ring', 'ring', [{ stat: 'fcr', value: 10 }], 'rare') }, ring, 'ring1');
    expect(damage(preview)).toBeGreaterThan(damage(before));
    expect(shown(worn)).toEqual(shown(preview));
    expect(shown(played)).toEqual(shown(preview));
  });

  test("a weapon for her claw, with an aura of its own", () => {
    const might = item('Mighty Claw', 'Runic Talons', 'weapon', [{ stat: 'aura:might', value: 12 }], 'unique');
    const { preview, worn, played } = previewThenWear({ head: griffonsEye(), weapon: claw(), shield: shield() }, might, 'weapon');
    expect(shown(worn)).toEqual(shown(preview));
    expect(shown(played)).toEqual(shown(preview));
  });

  test("a two-handed weapon, which takes her shield and its aura off", () => {
    const thresher = item('Thresher', 'Thresher', 'weapon', [{ stat: 'damage', value: 50 }], 'rare');
    const { preview, worn, played } = previewThenWear({ head: dream(), weapon: claw(), shield: shield() }, thresher, 'weapon');
    expect(shown(worn)).toEqual(shown(preview));
    expect(shown(played)).toEqual(shown(preview));
  });

  test("the screen's own read leaves the run's hero as it was", () => {
    const { game, p } = runGame({ head: griffonsEye(), weapon: claw() });
    const state = () => JSON.parse(JSON.stringify({ ...p, sprite: null }));
    const was = state();
    game.sheetNumbers(p, learned, true);
    expect(state()).toEqual(was);
    // Her charm is in what she has on, once.
    expect(game.gearOnTotals).toEqual(gearTotals(activeGear({ head: griffonsEye(), weapon: claw() }, 99, 'assassin'), [charm()]));
  });
});
