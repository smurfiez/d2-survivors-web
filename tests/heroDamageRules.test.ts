// The hero's damage rules the 2026-10-19 audits found off D2 1.14 (HOR-1009, HOR-1042, HOR-1039, HOR-1043, HOR-1103,
// HOR-1024): each test holds D2's rule, with its source, on what the hero's blow, bleed, leech or proc does.
import { describe, expect, test, vi } from 'vitest';
import { drawFrom } from './random.ts';

// Kills here drop nothing: the test world has no loot art.
vi.mock('../src/game/pickups.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/pickups.ts')>()),
  dropItem: () => {},
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
}));

const { build, castFor, castOnce, castWorld, dummy } = await import('./castWorld.ts');
const { syncPassives } = await import('../src/game/upgrades.ts');
type PassiveId = import('../src/game/types.ts').PassiveId;
const { newPlayer } = await import('../src/game/player.ts');
type Element = import('../src/game/types.ts').Element;
type HeroView = import('../src/game/heroView.ts').HeroView;

/** A still monster at (x, 0) with D2's `resists`, immune at 100 or more. */
function resisting(resists: Partial<Record<Element, number>>, x: number) {
  const e = dummy(x, 0);
  const immune = (Object.entries(resists) as [Element, number][]).flatMap(([element, r]) => (r >= 100 ? [element] : []));
  e.type = { ...e.type, resists, immune };
  return e;
}
const total = (hits: number[]) => hits.reduce((sum, h) => sum + h, 0);
const { strike, strikeStats } = await import('../src/game/strikes.ts');
const { runTimers } = await import('../src/game/effects.ts');
const { describeItem, gearTotals, isEthereal, makeUnique } = await import('../src/game/items.ts');
const { useItemStats } = await import('../src/game/itemStats.ts');
const { ITEM_STATS } = await import('./fixtures.ts');

describe("Open Wounds' bleed (HOR-1009: SKILLITEM_EventFunc15_OpenWounds, a -hpregen state)", () => {
  test('the tick that empties its life kills it, as any blow does', () => {
    const e = dummy(40, 0);
    e.life = e.maxLife = 100;
    const w = castWorld('barbarian', [e]);
    w.player.level = 60;
    w.element = 'physical';
    w.source = 'test';
    strikeStats(w.player).openWounds = 1;
    strike(w, e, 0);
    w.time += 0.5;
    runTimers(w);
    expect(e.dead).toBe(true);
  });
});

describe("A dash's blows are the skill's that dashed (HOR-1039: skills.txt SrcDam 128, the weapon's elements with them)", () => {
  /** What Herald of Zakarum, held without Charge, deals a monster of `resists` with lightning on the weapon. */
  function herald(resists: Partial<Record<Element, number>>) {
    const player = newPlayer('paladin', {} as HeroView);
    // Gear's lightning: its share of the blow, as items.ts gives it (what tells a physical immune can be hurt), and its
    // D2 flat average on the blow, which the hit deals (HOR-8656: gear's elements flat, weaponRecipe.ts gearElements).
    player.weaponElements = { lightning: 0.5 };
    player.blow = { ...player.blow!, elements: { lightning: 20 } };
    const e = resisting(resists, 90);
    drawFrom(() => 0.5);
    castOnce(castWorld('paladin', [e], player), build({ holyCharge: 1 }), 'holyCharge', 2);
    vi.restoreAllMocks();
    return total(e.hits);
  }

  test("Herald of Zakarum's charge, without Charge, keeps its weapon's lightning: a physical immune takes it (its burst is magic)", () => {
    const plain = herald({});
    expect(plain).toBeGreaterThan(0);
    const immune = herald({ physical: 100, magic: 100 });
    expect(immune).toBeGreaterThan(0);
  });
});

describe("Fire Claws' fire on a wereform's blow (HOR-1103: D2's Fire Claws adds fire to the claw's physical damage)", () => {
  /**
   * What 4 s of the werewolf's claws deal a monster of `resists`, with `passives`: beside it a plain one, which he
   * shifts for (he aims past what his blow can't hurt) and whose side his sweep takes it on.
   */
  function clawed(resists: Partial<Record<Element, number>>, passives: Partial<Record<PassiveId, number>>) {
    const player = newPlayer('druid', {} as HeroView);
    syncPassives(player, passives);
    const e = resisting(resists, 40);
    drawFrom(() => 0.5);
    castFor(castWorld('druid', [dummy(40, 6), e], player), build({ wearwolf: 8 }, passives), 4);
    vi.restoreAllMocks();
    return total(e.hits);
  }

  test('beside Feral Rage it adds fire, which a physical immune takes and a fire immune shrugs off', () => {
    const feral = { feralRage: 5 };
    const both = { feralRage: 5, fireClaws: 5 };
    const plain = clawed({}, both);
    expect(plain).toBeGreaterThan(clawed({}, feral));
    // The physical immune takes the fire alone, at its share of the blow; the fire immune the physical alone, the blow
    // without the fire's Attack Damage (HOR-5391: with no gear its fire was the whole blow's share, and the claws did
    // nothing to a fire immune).
    const fire = clawed({ physical: 110 }, both);
    const physical = clawed({ fire: 110 }, both);
    expect(fire).toBeGreaterThan(0);
    expect(physical).toBeGreaterThan(0.9 * clawed({ fire: 110 }, feral));
    // Under D2's recipe (HOR-6337) the claw's hit is its physical part and its fire beside it: each immune takes its part
    // whole, the two together the plain monster's.
    expect(fire + physical).toBeGreaterThanOrEqual(plain * (1 - 1e-9));
    // Without it the physical immune takes nothing of the claws.
    expect(clawed({ physical: 110 }, feral)).toBe(0);
  });
});

describe("D2's ethereal uniques (HOR-1024: uniqueitems.txt's ethereal, Items.cpp IFLAG_ETHEREAL: 3 × base / 2)", () => {
  const enhanced = (value: number) => ({ stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min: value, max: value });
  const tables = {
    ...ITEM_STATS,
    uniques: {
      ...ITEM_STATS.uniques,
      'Ethereal Edge': { level: 74, props: [enhanced(155)] },
      Ghostflame: { level: 70, props: [enhanced(226)] },
      // Not ethereal in D2: on Ethereal Edge's base here, with its roll.
      'The Gnasher': { level: 7, props: [enhanced(155)] },
    },
  };
  const line = (name: string, base: string, label: string) => {
    useItemStats(tables);
    try {
      return describeItem(makeUnique({ name, base }, 30, 99), 'barbarian', 30).lines.find((l) => l.text.startsWith(label))?.text;
    } finally {
      useItemStats(null);
    }
  };

  test("the box shows ethereal's damage, Enhanced Damage on it: Ethereal Edge's Silver-edged Axe 62-110 → 93-165, at +155% 237 to 420", () => {
    expect(line('Ethereal Edge', 'Silver-edged Axe', 'Two-Hand Damage:')).toBe('Two-Hand Damage: 237 to 420');
    // Legend Spike 31-47 → 46-70, at +226% 149 to 228.
    expect(line('Ghostflame', 'Legend Spike', 'One-Hand Damage:')).toBe('One-Hand Damage: 149 to 228');
  });

  test('the box of an ethereal unique ends with "Ethereal (Cannot be Repaired)", as D2\'s; a plain one has no such line (HOR-5118)', () => {
    useItemStats(tables);
    try {
      const lines = (name: string) => describeItem(makeUnique({ name, base: 'Silver-edged Axe' }, 30, 99), 'barbarian', 30).lines.map((l) => l.text);
      expect(lines('Ethereal Edge').at(-1)).toBe('Ethereal (Cannot be Repaired)');
      expect(lines('The Gnasher')).not.toContain('Ethereal (Cannot be Repaired)');
    } finally {
      useItemStats(null);
    }
  });

  test('only the four D2 makes ethereal', () => {
    expect(['Ghostflame', 'Shadow Killer', 'Ethereal Edge', 'Wraith Flight'].every((name) => isEthereal({ rarity: 'unique', name }))).toBe(true);
    expect(isEthereal({ rarity: 'unique', name: 'The Gnasher' })).toBe(false);
    expect(isEthereal({ rarity: 'rare', name: 'Ethereal Edge' })).toBe(false);
  });

  test("the hero strikes with it: the weapon's average and its Attack Damage are ethereal's", () => {
    const edge = gearTotals({ weapon: makeUnique({ name: 'Ethereal Edge', base: 'Silver-edged Axe' }, 30, 99) });
    const plain = gearTotals({ weapon: makeUnique({ name: 'The Gnasher', base: 'Silver-edged Axe' }, 30, 99) });
    expect(edge.weaponAverage).toBe((93 + 165) / 2);
    expect(plain.weaponAverage).toBe((62 + 110) / 2);
    expect(edge.attackDamage).toBeGreaterThan(plain.attackDamage);
  });
});
