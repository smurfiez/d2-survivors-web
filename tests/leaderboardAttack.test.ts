// HOR-4306: the character screen's Attack Damage against what makes it (src/leaderboard/attack.ts, legit.ts `attack`).
// Its numbers are the game's; the most it works out from a record's gear is at or over the game's own (items.ts
// gearTotals at her level) for every unique, set and runeword and for random kits; the edited runs are refused and
// the live boards' heroes at the measured extremes stand (tests/leaderboardAttackHeroes.json: their gear and
// row as their runs had them, nothing of the player's).
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { baseList, gearTotals, levelledTotals, makeRuneword, makeSetItem, makeUnique, readItem, rollBase, rollItem, runewordList, setItemList, uniqueList, weaponDamage, type EquipSlot, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { ATTACK_DAMAGE_MOST, attackDamageOf, ENHANCED_ATTACK_DAMAGE, gearAttackDamageMost, shownAttackDamage, WEAPON_AVERAGE_MOST } from '../src/leaderboard/attack.ts';
import { attackProblem, breaches } from '../src/leaderboard/legit.ts';
import { packItem, unpackItem, type PackedItem } from '../src/leaderboard/pack.ts';
import type { GearRecord, MercRecord, RunRecord } from '../src/leaderboard/record.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { desertMerc, tierRun } from './leaderboardFixture.ts';
import { rolledJewel, socketKit, TOP_JEWELS } from './socketedKits.ts';
import { itemTemperLines } from '../src/game/forge.ts';

const packed = (item: Item) => packItem(JSON.parse(JSON.stringify(item)))!;
afterAll(() => useItemStats(null));

interface Hero {
  class: RunRecord['hero']['class'];
  level: number;
  build: string;
  shown: string;
  gear: GearRecord[];
  charms: NonNullable<RunRecord['hero']['charms']>;
  merc: Pick<MercRecord, 'type' | 'picks' | 'gear'> | null;
  /** The game's own Attack Damage for the gear (gearTotals), measured as the fixture was taken. */
  gearExact: number;
}
const HEROES = JSON.parse(readFileSync('tests/leaderboardAttackHeroes.json', 'utf8')) as Record<string, Hero>;

/** A tier run carrying `hero` as its run had it, with its character screen's Attack Damage `shown`. */
function runOf(hero: Hero, shown = hero.shown, extra: Partial<RunRecord> = {}): RunRecord {
  const run = tierRun(100, 300, { build: hero.build, ...(hero.merc ? { merc: desertMerc({ ...hero.merc }) } : { merc: undefined }), ...extra });
  run.hero = { ...run.hero, class: hero.class, level: hero.level, gear: hero.gear, charms: hero.charms, stats: [{ label: 'Attack Damage', value: shown }] };
  return run;
}

const REAL_TABLES = 'public/d2/itemstats.json';
const real = existsSync(REAL_TABLES) ? (JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData & ItemTables) : null;

describe("the numbers are the game's", () => {
  test("WEAPON_AVERAGE_MOST is the largest blow of any weapon base, an ethereal one's too", () => {
    let most = 0;
    for (const base of baseList()) {
      if (base.type !== 'weapon') continue;
      for (const ethereal of [false, true]) {
        const { one, two } = weaponDamage({ base: base.name, rarity: ethereal ? 'runeword' : 'magic', name: '', ethereal } as Item);
        for (const range of [one, two]) if (range) most = Math.max(most, (range[0] + range[1]) / 2);
      }
    }
    expect(WEAPON_AVERAGE_MOST).toBe(most);
  });

  test("a weapon's own Attack Damage is attackDamageOf its blow; Enhanced Damage is ENHANCED_ATTACK_DAMAGE a percent", () => {
    for (const base of baseList()) {
      if (base.type !== 'weapon') continue;
      const item = rollBase(base.name, 'normal', 0, 99);
      const own = item.mods.find((m) => m.implicit && m.stat === 'attackDamage');
      if (!own) continue;
      const { one, two } = weaponDamage(item);
      const [min, max] = two ?? one!;
      expect([base.name, own.value]).toEqual([base.name, Math.round(attackDamageOf((min + max) / 2))]);
    }
    const amulet: Item = { id: 'a', base: 'Amulet', type: 'amulet', rarity: 'magic', name: 'Amulet', level: 1, mods: [{ stat: 'enhancedDamage', value: 100 }] };
    expect(gearTotals({ amulet }).attackDamage).toBeCloseTo(100 * ENHANCED_ATTACK_DAMAGE);
  });

  test("the row read as the character screen writes it: either hand's, the larger", () => {
    const row = (value: string) => shownAttackDamage([{ label: 'Damage', value: '73.5k' }, { label: 'Attack Damage', value }]);
    expect([row('+259%'), row('+12% / +40%'), row('+99999999999800%'), row('-5%'), row('')]).toEqual([259, 40, 99999999999800, -5, null]);
    expect(shownAttackDamage([])).toBeNull();
  });
});

/** The game's Attack Damage for `worn` and `charms` at `level` (applyGear's), the right hand's and the left's. */
function gameAttack(worn: Partial<Record<EquipSlot, Item>>, charms: Item[], level: number) {
  const t = gearTotals(worn, charms);
  return Math.max(levelledTotals(t, level).attackDamage, t.offhandAttackDamage ?? 0);
}

/** `items` in the slots they go in: a second weapon in the left hand, a second ring on the other hand. */
function wear(items: Item[]): Partial<Record<EquipSlot, Item>> {
  const worn: Partial<Record<EquipSlot, Item>> = {};
  for (const item of items) {
    const slot: EquipSlot = item.type === 'ring' ? (worn.ring1 ? 'ring2' : 'ring1') : item.type === 'weapon' && worn.weapon ? 'shield' : (item.type as EquipSlot);
    worn[slot] = item;
  }
  return worn;
}

const atOrOver = (items: Item[], charms: Item[], level: number, tables: ItemTables | null) => {
  const most = gearAttackDamageMost([...items, ...charms].map(packed), level, tables)!;
  return most >= gameAttack(wear(items), charms, level) - 1e-9;
};

describe.skipIf(!real)("the most is at or over the game's own, with the real tables", () => {
  test('every unique, alone, at levels 1 and 99', () => {
    useItemStats(real);
    for (const u of uniqueList())
      for (let i = 0; i < 4; i++) {
        const item = makeUnique(u, 99, 99);
        for (const level of [1, 99]) expect([u.name, level, atOrOver([item], [], level, real)]).toEqual([u.name, level, true]);
      }
  });

  test('every set worn whole, and every runeword on its base, ethereal or not', () => {
    useItemStats(real);
    const sets = new Map<string, Item[]>();
    for (const s of setItemList()) sets.set(s.set, [...(sets.get(s.set) ?? []), makeSetItem(s, 99, 99)]);
    for (const [set, pieces] of sets) expect([set, atOrOver(pieces, [], 99, real)]).toEqual([set, true]);
    for (const r of runewordList()) {
      const def = RUNEWORDS.find((d) => d.name === r.name)!;
      for (const ethereal of [false, true]) {
        const item = makeRuneword(def, r.base, ethereal, 99, 99);
        expect([r.name, ethereal, atOrOver([item], [], 99, real)]).toEqual([r.name, ethereal, true]);
      }
    }
  });

  test('random kits of drops, a weapon in each hand among them, with charms', () => {
    useItemStats(real);
    for (let kit = 0; kit < 150; kit++) {
      const items = Array.from({ length: 40 }, () => rollItem(30, 400, { cls: 'barbarian', difficulty: 'hell', minRarity: kit % 2 ? 'rare' : 'magic' }));
      const worn: Item[] = [];
      for (const item of items) if (item.type !== 'charm' && worn.filter((o) => o.type === item.type).length < (item.type === 'weapon' || item.type === 'ring' ? 2 : 1)) worn.push(item);
      const charms = items.filter((item) => item.type === 'charm').slice(0, 10);
      expect(atOrOver(worn, charms, 99, real)).toBe(true);
    }
  });

  test('every unique and runeword tempered 25 times at random (HOR-6256): its tempers count, and the most still holds', () => {
    useItemStats(real);
    let raised = 0;
    const tempered = (item: Item, seed: number): Item => {
      const lines = itemTemperLines(item);
      const t: Record<string, number> = {};
      for (let i = 0; i < 25 && lines.length; i++) {
        const key = lines[(seed * 7 + i * 13) % lines.length].key;
        t[key] = (t[key] ?? 0) + 1;
      }
      return { ...item, forge: { t } };
    };
    const all = [
      ...uniqueList().map((u) => makeUnique(u, 99, 99)),
      ...runewordList().map((r) => makeRuneword(RUNEWORDS.find((d) => d.name === r.name)!, r.base, false, 99, 99)),
    ];
    all.forEach((item, k) => {
      const hot = tempered(item, k);
      expect([item.name, atOrOver([hot], [], 99, real)]).toEqual([item.name, true]);
      if (gameAttack(wear([hot]), [], 99) > gameAttack(wear([item]), [], 99) + 1e-9) raised++;
    });
    expect(raised).toBeGreaterThan(50);
  });

  test('kits with sockets (HOR-4663): every socket filled with the strongest jewels for a blow, or with drops', () => {
    useItemStats(real);
    let counted = 0;
    for (let kit = 0; kit < 60; kit++) {
      const items = Array.from({ length: 40 }, () => rollItem(30, 400, { cls: 'barbarian', difficulty: 'hell', minRarity: kit % 2 ? 'rare' : 'magic' }));
      const worn: Item[] = [];
      for (const item of items) if (item.type !== 'charm' && item.type !== 'jewel' && worn.filter((o) => o.type === item.type).length < (item.type === 'weapon' || item.type === 'ring' ? 2 : 1)) worn.push(item);
      const socketed = socketKit(worn, kit % 2 ? TOP_JEWELS.attack : (n) => rolledJewel(n + kit));
      expect(atOrOver(socketed, [], 99, real)).toBe(true);
      // The jewels count: without them the most falls short of what the game counts.
      if (gearAttackDamageMost(socketed.map(packed).map(({ j: _, ...p }) => p), 99, real)! < gameAttack(wear(socketed), [], 99) - 1e-9) counted++;
    }
    expect(counted).toBeGreaterThan(10);
    // Rune Master's own five, Ruby Jewels of Carnage in them all.
    const rune = makeUnique({ name: 'Rune Master', base: 'Ettin Axe' }, 99, 99);
    expect(atOrOver(socketKit([rune], TOP_JEWELS.attack), [], 99, real)).toBe(true);
  });

  test("the live boards' heroes, their sets' bonuses on", () => {
    useItemStats(real);
    for (const [name, hero] of Object.entries(HEROES)) {
      const items = hero.gear.map((g) => readItem(unpackItem(g.item))!);
      const charms = hero.charms.map((c) => readItem(unpackItem(c.item))!);
      const most = gearAttackDamageMost([...hero.gear.map((g) => g.item), ...hero.charms.map((c) => c.item)], hero.level, real)!;
      expect([name, most >= gameAttack(wear(items), charms, hero.level), most >= hero.gearExact]).toEqual([name, true, true]);
    }
  });
});

describe('a row edited in memory is refused; the live extremes stand', () => {
  test("The edited rows, ×10^12 and ×10^8 of the weapon's, past ATTACK_DAMAGE_MOST, with or without the item tables", () => {
    const edited = HEROES.edited;
    for (const shown of ['+99999999999800%', '+9999999800%']) {
      const run = runOf(edited, shown);
      expect(attackProblem(run, null)).toMatch(/past \+100,000%$/);
      expect(breaches(run, { releases: null, tables: null, now: Date.parse('2026-10-29T00:00:00Z'), acceptDev: false })).toContainEqual({ reason: 'attack', detail: attackProblem(run, null) });
    }
    expect(attackProblem(runOf(edited, `+${ATTACK_DAMAGE_MOST + 1}%`), null)).toMatch(/past \+100,000%$/);
  });

  test("The edited hero's gear with the row the game draws for it stands; three times it doesn't", () => {
    const edited = HEROES.edited;
    expect(attackProblem(runOf(edited, '+189%'), null)).toBeNull();
    expect(attackProblem(runOf(edited, '+767%'), null)).toMatch(/^\+767% past the gear's \+\d+%$/);
  });

  test("a Paladin's holy auras: the boards' highest row (+3,628%) and highest over its gear (×10.4) stand; on an Amazon they don't", () => {
    for (const hero of [HEROES.top, HEROES.paladin]) {
      expect(attackProblem(runOf(hero), null)).toBeNull();
      expect(attackProblem(runOf({ ...hero, class: 'amazon' }), null)).toMatch(/past the gear's/);
    }
    expect(shownAttackDamage(runOf(HEROES.top).hero.stats)).toBe(3628);
  });

  test("a Druid's Fire Claws (HOR-4942, 20261101.1): the Paladin's rows stand on a Druid too, as his claws' fire is on his blow", () => {
    for (const hero of [HEROES.top, HEROES.paladin]) expect(attackProblem(runOf({ ...hero, class: 'druid' }), null)).toBeNull();
  });

  test("an item's aura (Doom's Holy Freeze, ×1.84) and an Iron Wolf's Enchant stand; without them they don't", () => {
    const doom = HEROES.doom;
    expect(attackProblem(runOf(doom), null)).toBeNull();
    const noAura = (g: GearRecord): GearRecord => ({ ...g, item: { ...g.item, ...(g.item.s && { s: g.item.s.filter(([stat]) => stat !== 'item_aura') }) } as PackedItem });
    expect(attackProblem(runOf({ ...doom, gear: doom.gear.map(noAura), merc: doom.merc && { ...doom.merc, gear: doom.merc.gear.map(noAura) } }), null)).toMatch(/past the gear's/);
    const wolf = HEROES.ironWolf;
    expect(attackProblem(runOf(wolf), null)).toBeNull();
    expect(attackProblem(runOf({ ...wolf, merc: { ...wolf.merc!, type: 'desert', gear: [] } }), null)).toMatch(/past the gear's/);
  });

  test("her gear's Enchant (HOR-4025: Lava Gout's proc) stands as an Iron Wolf's does; on her mercenary's gear it doesn't", () => {
    const doom = HEROES.doom;
    const noAura = (g: GearRecord): GearRecord => ({ ...g, item: { ...g.item, ...(g.item.s && { s: g.item.s.filter(([stat]) => stat !== 'item_aura') }) } as PackedItem });
    const enchant = (g: GearRecord, i: number): GearRecord => (i === 0 ? { ...g, item: { ...g.item, s: [...(g.item.s ?? []), ['item_skillonhit', 2, 52, 10]] } as PackedItem } : g);
    const bare = { ...doom, gear: doom.gear.map(noAura), merc: doom.merc && { ...doom.merc, gear: doom.merc.gear.map(noAura) } };
    expect(attackProblem(runOf({ ...bare, gear: bare.gear.map(enchant) }), null)).toBeNull();
    expect(attackProblem(runOf({ ...bare, merc: bare.merc && { ...bare.merc, gear: bare.merc.gear.map(enchant) } }), null)).toMatch(/past the gear's/);
  });

  test("a build before HOR-3566 counted gear's poison as flat damage: its row stands, a newer build's doesn't", () => {
    const old = HEROES.poison;
    expect(old.build).toMatch(/^20261026\.4/);
    expect(attackProblem(runOf(old), null)).toBeNull();
    expect(attackProblem(runOf({ ...old, build: '20261028.2 ·59a5e8a3' }), null)).toMatch(/past the gear's/);
  });

  test("set items: their bonuses from the sets' table; with none the gear's part is unchecked, the ceiling still holds", () => {
    for (const hero of [HEROES.bulKathos, HEROES.immortalKing]) {
      expect(attackProblem(runOf(hero), null)).toBeNull();
      expect(attackProblem(runOf(hero, '+5000%'), null)).toBeNull();
      expect(attackProblem(runOf(hero, '+200000%'), null)).toMatch(/past \+100,000%$/);
      if (real) {
        expect(attackProblem(runOf(hero), real)).toBeNull();
        expect(attackProblem(runOf(hero, '+5000%'), real)).toMatch(/past the gear's/);
      }
    }
  });

  test('a record with no Attack Damage row is none of its business', () => {
    const run = runOf(HEROES.edited);
    run.hero.stats = [];
    expect(attackProblem(run, null)).toBeNull();
  });
});
