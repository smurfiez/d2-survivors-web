// The balance harness's --equip (HOR-282): the worth of what the hero wears, the carried item she puts on, the record
// of her gear, and the report's column for it.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { EquipSlot, Item, ItemType } from '../src/game/items.ts';
import { BUILDS, isCaster } from '../tools/harness/builds.ts';
import { fcrSpeed } from '../src/game/fcr.ts';
import { ATTACK_ONLY, bestCharms, bestUpgrade, gearWorth, MIN_GAIN, ofKind, resistWorth, ROLE, totalsWorth, wearing, wornRecord, type Worn } from '../tools/harness/gear.ts';
import { groupRuns, renderMarkdown, summarizeRun, type ProbeAct, type RunRecord } from '../tools/harness/summary.ts';
import { itemScore, worth } from '../tools/loot-ladder.ts';

let ids = 0;
const item = (base: string, type: ItemType, mods: Record<string, number>, rarity: Item['rarity'] = 'magic'): Item => ({
  id: `t${ids++}`,
  base,
  type,
  rarity,
  name: `${base} ${ids}`,
  level: 1,
  mods: Object.entries(mods).map(([stat, value]) => ({ stat, value })) as Item['mods'],
});
const ring = (life: number) => item('Ring', 'ring', { life });
/** What `fcr` Faster Cast Rate alone is worth (gear.ts totalsWorth): 2.5 a point of the rate it gives. */
const fcrWorth = (fcr: number) => 250 * (1 / fcrSpeed(fcr) - 1);

describe('--equip: what the hero wears (HOR-282)', () => {
  test('casters are the builds whose points go to neither Strength nor Dexterity, and the Hammerdin', () => {
    const build = (cls: string, id: string) => BUILDS[cls].find((b) => b.id === id)!;
    expect(isCaster('sorceress', build('sorceress', 'smart'))).toBe(true);
    expect(isCaster('necromancer', build('necromancer', 'summon'))).toBe(true);
    expect(isCaster('paladin', build('paladin', 'hammerdin'))).toBe(true);
    expect(isCaster('paladin', build('paladin', 'zealot'))).toBe(false);
    expect(isCaster('amazon', build('amazon', 'smart'))).toBe(false);
    expect(isCaster('assassin', build('assassin', 'martial'))).toBe(false);
    expect(isCaster('druid', build('druid', 'wind'))).toBe(true);
    // Without a plan (kite.ts --pick first), by class.
    expect(isCaster('sorceress', null)).toBe(true);
    expect(isCaster('barbarian', null)).toBe(false);
  });

  test("a build that names its weapon wears no other: the boards' Throw Barbarian keeps to axes (HOR-4794)", () => {
    const kind = BUILDS.barbarian.find((b) => b.id === 'boards')!.weapon!;
    expect(ofKind(item('Flying Axe', 'weapon', {}), kind)).toBe(true);
    expect(ofKind(item('War Axe', 'weapon', {}), kind)).toBe(true);
    expect(ofKind(item('Hydra Bow', 'weapon', {}), kind)).toBe(false);
    expect(ofKind(item('Phase Blade', 'weapon', {}), kind)).toBe(false);
    // Armor isn't a weapon of any kind: it's worn as before.
    expect(ofKind(item('Conqueror Crown', 'head', {}), kind)).toBe(true);
  });

  test("a Barbarian's masteries weigh the weapon in hand (HOR-1102): an axe is worth Axe Mastery's levels, a pick each", () => {
    const axe = item('Hand Axe', 'weapon', {});
    const sword = item('Short Sword', 'weapon', {});
    const passives = { axeMastery: 5, swordMastery: 2 };
    const value = (w: Item) => gearWorth({ weapon: w }, 'barbarian', false, passives) - gearWorth({ weapon: w }, 'barbarian', false);
    expect(value(axe)).toBe(50);
    expect(value(sword)).toBe(20);
    // Holding nothing he strikes with his starting Hand Axe.
    expect(gearWorth({}, 'barbarian', false, passives) - gearWorth({}, 'barbarian', false)).toBe(50);
    expect(bestUpgrade({ weapon: axe }, [sword], 'barbarian', false, () => false, passives)).toBeNull();
  });

  test("worth is the loot ladder's over the set's totals, with attack-only stats left out for a caster", () => {
    const plain = item('Short Sword', 'weapon', {});
    const sharp = item('Short Sword', 'weapon', { attackDamage: 50, attackRating: 30, life: 10 });
    // A fighter takes all of it: 50 Attack Damage at 2.5, 30% Attack Rating at 0.16, 10 life (20 of hers) at 0.5.
    expect(gearWorth({ weapon: sharp }, 'barbarian', false) - gearWorth({ weapon: plain }, 'barbarian', false)).toBeCloseTo(125 + 4.8 + 10);
    // A caster only the life.
    expect(gearWorth({ weapon: sharp }, 'sorceress', true) - gearWorth({ weapon: plain }, 'sorceress', true)).toBeCloseTo(10);
    expect(worth({ attackDamage: 10, lifeLeech: 3, deadlyStrike: 5, life: 2 }, 'sorceress', ATTACK_ONLY)).toBe(1);
    // +1 to the class's skills is a caster's 100, to one of its trees 30; another class's count nothing.
    expect(gearWorth({ amulet: item('Amulet', 'amulet', { classskills1: 1 }) }, 'sorceress', true)).toBe(ROLE.caster.allSkills);
    expect(gearWorth({ amulet: item('Amulet', 'amulet', { skilltab3: 1 }) }, 'sorceress', true)).toBe(ROLE.caster.tree);
    expect(gearWorth({ amulet: item('Amulet', 'amulet', { classskills0: 1 }) }, 'sorceress', true)).toBe(0);
    // The loot ladder scores a drop by its flat weights; the harness weighs the same amulet by what it does in play.
    const amulet = item('Amulet', 'amulet', { life: 20, fcr: 10, allSkills: 1 });
    expect(itemScore(amulet, 'sorceress')).toBeCloseTo(10 + 12 + 30);
    expect(gearWorth({ amulet }, 'sorceress', true)).toBeCloseTo(20 + fcrWorth(10) + 100);
  });

  test('HOR-962: the stats builds pick gear for, by what they do in play', () => {
    const one = (mods: Record<string, number>, cls: ClassName = 'sorceress', caster = true) => gearWorth({ amulet: item('Amulet', 'amulet', mods) }, cls, caster);
    // Faster Cast Rate through the diminishing curve (HOR-1272): 20% is a rate of 100 + 160 × 20 / 140, 200% the cap's 200,
    // and 400%'s 223 counts at half past it (HOR-4166): 212.
    expect(one({ fcr: 20 })).toBeCloseTo(2.5 * ((160 * 20) / 140));
    expect(one({ fcr: 200 })).toBeCloseTo(250);
    expect(one({ fcr: 400 })).toBeCloseTo(2.5 * ((100 + (160 * 400) / 520 - 200) / 2 + 100));
    // Vitality is the class's life a point: a Sorceress's 6 (the median class's, HOR-2962), a Barbarian's 8, each of hers 0.5.
    expect(one({ vitality: 10 })).toBe(30);
    expect(one({ vitality: 10 }, 'barbarian', false)).toBe(40);
    // A caster leaves Strength out (physical damage alone); a fighter takes it, and leech and Crushing Blow at ROLE's.
    expect(one({ strength: 10 })).toBe(0);
    expect(one({ strength: 10, lifeLeech: 5, crushingBlow: 10 }, 'barbarian', false)).toBe(20 + 5 * ROLE.fighter.lifeLeech + 10 * ROLE.fighter.crushingBlow);
    expect(one({ lifeLeech: 5, crushingBlow: 10 })).toBe(0);
    // +1 to all skills is a caster's 100 and a fighter's 50; +1 to an element's skills 20 and 10.
    expect(one({ allSkills: 1 })).toBe(100);
    expect(one({ allSkills: 1 }, 'barbarian', false)).toBe(50);
    expect(one({ coldSkills: 1 })).toBe(20);
  });

  test('she puts on the carried item that most raises the set, in the slot the game would', () => {
    const carried = [ring(10), ring(40), ring(20)];
    const first = bestUpgrade({}, carried, 'sorceress', true)!;
    expect(first.item).toBe(carried[1]);
    expect(first.slot).toBe('ring1');
    expect(first.gain).toBeCloseTo(40);
    // The second ring goes on the other finger; with both worn, a new one goes over the first, as equipSlotFor says.
    const second = bestUpgrade({ ring1: carried[1] }, [carried[0], carried[2]], 'sorceress', true)!;
    expect(second).toMatchObject({ item: carried[2], slot: 'ring2' });
    expect(bestUpgrade({ ring1: carried[1], ring2: carried[2] }, [carried[0]], 'sorceress', true)).toBeNull();
    expect(bestUpgrade({ ring1: ring(5), ring2: carried[2] }, [carried[0]], 'sorceress', true)).toMatchObject({ slot: 'ring1', gain: 5 });
    // Nothing worth a swap: a point of life is 1, the least she trades for.
    expect(bestUpgrade({ ring1: ring(10), ring2: ring(10) }, [ring(10)], 'sorceress', true)).toBeNull();
    expect(bestUpgrade({ ring1: ring(10), ring2: ring(10) }, [ring(11)], 'sorceress', true)?.gain).toBe(MIN_GAIN);
    // Items already tried are passed by.
    expect(bestUpgrade({}, carried, 'sorceress', true, (i) => i === carried[1])?.item).toBe(carried[2]);
  });

  test("another class's item is never put on, and a two-handed weapon counts the shield it takes off", () => {
    const orb = item('Eagle Orb', 'weapon', { allSkills: 1 });
    expect(bestUpgrade({}, [orb], 'barbarian', false)).toBeNull();
    expect(bestUpgrade({}, [orb], 'sorceress', true)?.item).toBe(orb);
    const shield = item('Buckler', 'shield', { life: 100 });
    const sword = item('Great Sword', 'weapon', { life: 10 });
    const { set, slot } = wearing({ shield }, sword, 'paladin');
    expect(slot).toBe('weapon');
    expect(set.shield).toBeUndefined();
    // For a caster the sword's damage is nothing, and losing the shield's 100 life costs more than its 10 give.
    expect(bestUpgrade({ shield }, [sword], 'paladin', true)).toBeNull();
    // A Barbarian swings it in one hand, and keeps the shield.
    expect(wearing({ shield }, sword, 'barbarian').set.shield).toBe(shield);
  });

  test("a dual wielder tries a weapon in either hand, its Attack Damage the two hands' mean (HOR-374)", () => {
    const sword = item('Long Sword', 'weapon', { attackDamage: 40 });
    const spare = item('Short Sword', 'weapon', { attackDamage: 20, life: 40 });
    // Beside his sword, the spare's life is worth more than the Attack Damage it takes off the left hand's blows.
    const up = bestUpgrade({ weapon: sword }, [spare], 'barbarian', false)!;
    expect(up).toMatchObject({ item: spare, slot: 'shield' });
    expect(wearing({ weapon: sword }, spare, 'barbarian', 'shield').set).toEqual({ weapon: sword, shield: spare });
    const mean = item('Long Sword', 'weapon', { attackDamage: 30, life: 40 });
    expect(gearWorth({ weapon: sword, shield: spare }, 'barbarian', false)).toBeCloseTo(gearWorth({ weapon: mean }, 'barbarian', false));
    // No one else holds one there: for the Paladin it could only replace his sword, which it doesn't beat.
    expect(bestUpgrade({ weapon: sword }, [spare], 'paladin', false)).toBeNull();
  });

  test("the record of what she wears: the set's worth, each item's share of it and its stats that count", () => {
    const worn: Worn = { ring1: ring(40), amulet: item('Amulet', 'amulet', { classskills1: 1, attackDamage: 20, fcr: 10 }, 'rare') };
    const record = wornRecord(worn, 'sorceress', true);
    expect(record.worth).toBeCloseTo(40 + 100 + fcrWorth(10), 1);
    const amulet = record.items.find((i) => i.slot === ('amulet' satisfies EquipSlot))!;
    expect(amulet).toMatchObject({ base: 'Amulet', rarity: 'rare', worth: Math.round((100 + fcrWorth(10)) * 10) / 10 });
    // Most worth first; the caster's Attack Damage isn't among them.
    expect(amulet.stats).toEqual(['classskills1 1', 'fcr 10']);
    expect(wornRecord(worn, 'barbarian', false).items.find((i) => i.slot === 'amulet')!.stats).toEqual(['attackDamage 20', 'fcr 10']);
    expect(wornRecord({}, 'sorceress', true)).toEqual({ worth: 0, items: [] });
  });
});

/** A probe act of a 6-minute act, as tests/balance.test.ts's. */
function act(n: number): ProbeAct {
  const start = (n - 1) * 400;
  return {
    act: n,
    start,
    end: start + 360,
    levelIn: n * 10,
    levelOut: n * 10 + 8,
    killsIn: 0,
    killsOut: 600,
    dealt: { fireBolt: { damage: 1000, kills: 100 } },
    taken: { Fallen: { damage: 100, hits: 10 } },
    damageTaken: 100,
    maxLifeSum: 100 * 360,
    seconds: 360,
    deaths: 0,
    boss: null,
  };
}

function record(id: string, equip: boolean, worths: number[] = []): RunRecord {
  return {
    id,
    cls: 'sorceress',
    build: 'smart',
    mode: 'kite',
    difficulty: 'normal',
    run: 1,
    minutes: 60,
    realSeconds: 60,
    error: null,
    end: { reason: 'act limit', act: 2, time: 760, level: 28, kills: 1200 },
    probe: { acts: [act(1), act(2)], deaths: [], levels: [] },
    ...(equip && { equip, gear: worths.map((worth, i) => ({ act: i + 1, t: i * 400, level: 1 + i * 10, worth, items: [] })), equips: [], dropped: { items: 3, again: 1 } }),
  };
}

describe('--gear-resists: resistances by the life they are worth (HOR-2215)', () => {
  const lightning = (points: number) => ({ lightningResist: points });
  // A point of a quarter of her damage at resistance r is worth life × ¼ × 100 / (100 − r)² of life, a life 0.5.
  const perPoint = (difficulty: 'normal' | 'nightmare' | 'hell', from: number) => resistWorth(lightning(from + 1), { difficulty, life: 1000 }) - resistWorth(lightning(from), { difficulty, life: 1000 });

  test("on Normal and Nightmare a point is worth more than the loot ladder's 0.5; on Hell's -100, at low totals, about as much", () => {
    expect(perPoint('normal', 0)).toBeCloseTo(1.24, 1);
    expect(perPoint('normal', 50)).toBeGreaterThan(4);
    expect(perPoint('nightmare', 0)).toBeCloseTo(0.62, 1);
    expect(perPoint('hell', 0)).toBeCloseTo(0.31, 1);
    expect(perPoint('hell', 150)).toBeGreaterThan(4);
  });

  test('nothing past the 75 cap, and nothing for none', () => {
    expect(perPoint('normal', 80)).toBe(0);
    expect(resistWorth({}, { difficulty: 'hell', life: 1000 })).toBe(0);
  });

  test("without it, the worth is the loot ladder's, to the point", () => {
    const totals = { lightningResist: 30, fireResist: 20, life: 40 };
    expect(totalsWorth(totals, 'sorceress', true)).toBe(totalsWorth(totals, 'sorceress', true, undefined));
    expect(totalsWorth(totals, 'sorceress', true, { difficulty: 'normal', life: 1000 })).not.toBe(totalsWorth(totals, 'sorceress', true));
  });
});

describe('--equip in the report (HOR-282)', () => {
  test("an --equip run's acts carry the worth she wore as each began, and its runs are a group of their own", () => {
    const runs = [record('a', true, [0, 120]), record('b', true, [10, 80]), record('c', false)].map(summarizeRun);
    expect(runs[0].acts.map((a) => a.gear)).toEqual([0, 120]);
    expect(runs[2].acts[0].gear).toBeUndefined();
    const groups = groupRuns(runs);
    expect(groups).toHaveLength(2);
    const equipped = groups.find((g) => g.equip)!;
    expect(equipped.gearWorth).toEqual([5, 100, null, null, null]);
    expect(groups.find((g) => !g.equip)!.gearWorth).toEqual([null, null, null, null, null]);
    const md = renderMarkdown({ title: 't', date: 'd', commit: 'c', command: 'x', wallMinutes: null }, runs, groups, []);
    expect(md).toContain('Gear I–V');
    expect(md).toContain('| sorceress | smart +equip | 2 |');
    expect(md).toContain('| 5 / 100 / – / – / – |');
  });

  test('a report without --equip runs is as before: no gear column', () => {
    const runs = [record('c', false)].map(summarizeRun);
    const md = renderMarkdown({ title: 't', date: 'd', commit: 'c', command: 'x', wallMinutes: null }, runs, groupRuns(runs), []);
    expect(md).not.toContain('Gear');
    expect(md).not.toContain('+equip');
  });
});

describe("--equip's charm pass (HOR-1367)", () => {
  const charm = (base: 'Small Charm' | 'Large Charm' | 'Grand Charm', life: number, extra: Partial<Item> = {}): Item => ({ ...item(base, 'charm', { life }), ...extra });

  test('fills the 32 cells with the most worth a cell, as the game lays them out, Grand Charms first', () => {
    const smalls = Array.from({ length: 24 }, (_, i) => charm('Small Charm', 24 - i));
    const grands = Array.from({ length: 6 }, () => charm('Grand Charm', 33));
    const kept = bestCharms({}, [], [...smalls, ...grands], 'barbarian', false);
    // The best fourteen Smalls (24 to 11 life a cell, the 11 ahead of the Grand Charms' equal 11), then all six Grand
    // Charms' 33 in the eighteen cells left of the 8×4 window (HOR-9458): 245 + 198 = 443 life, more than every Small
    // and two Grand Charms' 366.
    const cells = (c: Item) => ({ 'Small Charm': 1, 'Large Charm': 2, 'Grand Charm': 3 })[c.base]!;
    expect(kept.reduce((sum, c) => sum + cells(c), 0)).toBeLessThanOrEqual(32);
    expect(kept.reduce((sum, c) => sum + c.mods[0].value, 0)).toBe(443);
    expect(kept.filter((c) => c.base === 'Grand Charm')).toHaveLength(6);
    // Laid out Grand Charms first, as the game's first free cell takes them.
    expect(kept[0].base).toBe('Grand Charm');
    // Grand Charms worth more a cell: eight of them, and a Small in the row under them.
    const big = bestCharms({}, [], [...Array.from({ length: 9 }, () => charm('Grand Charm', 90)), charm('Small Charm', 5)], 'barbarian', false);
    expect(big.map((c) => c.base)).toEqual([...Array(8).fill('Grand Charm'), 'Small Charm']);
  });

  test("keeps what's in the window when nothing carried is better, and one Gheed's Fortune", () => {
    const inWindow = [charm('Grand Charm', 40)];
    expect(bestCharms({}, inWindow, [charm('Grand Charm', 0)], 'paladin', false)).toEqual(inWindow);
    const gheed = () => ({ ...item('Grand Charm', 'charm', { magicFind: 30 }, 'unique'), name: "Gheed's Fortune" });
    const kept = bestCharms({}, [], [gheed(), gheed(), charm('Small Charm', 1)], 'paladin', false);
    expect(kept.filter((c) => c.name === "Gheed's Fortune")).toHaveLength(kept.some((c) => c.name === "Gheed's Fortune") ? 1 : 0);
  });
});
