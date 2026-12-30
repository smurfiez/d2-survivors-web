// What lies on the floor stays there for the whole act (HOR-226): gems, gold, potions and gear of every rarity lie where
// they fell while the hero walks off, fights elsewhere for minutes and comes back, until she takes them or the act's
// end sweeps the floor (HOR-132): its gems, gold and chests come along, its gear stays behind with the act (HOR-1238).
// Past the gem cap, far gems side by side become one, and the new kill keeps its own.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { newBelt } from '../src/game/belt.ts';
import { MAX_GEMS } from '../src/game/config.ts';
import type { Item, ItemRarity } from '../src/game/items.ts';
import type { ItemArt } from '../src/game/itemArt.ts';
import { MonsterBank } from '../src/game/monsterBank.ts';
import { setWorldTextScale } from '../src/game/worldText.ts';
import { stackLabels } from '../src/game/floorLabels.ts';
import { BOON_CHEST, ITEM_REACH, landItems, layItem, MERGE_REACH, openEndChests, PILE_ACROSS, PILE_DOWN, pullActFloor, pullEndPile, pullGems, refillEndPile, spawnGem, spawnPickup, sweepFloor, takeEndLoot, unparkFloor, updatePickups } from '../src/game/pickups.ts';
import { ESSENCE, makeEssence, TERROR_ESSENCE } from '../src/game/items.ts';
import { pandemoniumItem } from '../src/game/pandemonium.ts';
import { offThePile } from '../src/game/actPortal.ts';
import { BASE_SPEED, newPlayer } from '../src/game/player.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Pickup, World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got: a sprite as wide as font16 would print the name, 7
// pixels a letter, and 17 high, stands in for it.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
  // A chest's name (HOR-869), likewise.
  worldLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));
// Counted, to see the floor's names stacked only when they change (HOR-236).
vi.mock('../src/game/floorLabels.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/game/floorLabels.ts')>();
  return { ...actual, stackLabels: vi.fn(actual.stackLabels) };
});

const DT = 1 / 60;

/** A drop animation of `frames` frames a direction: the item tumbles, then rests on its last frame. */
const anim = (frames: number, directions = 1): Anim => ({
  frames: Array.from({ length: directions }, () => Array.from({ length: frames }, () => new Texture({ source: Texture.WHITE.source }))),
  directions,
  framesPerDirection: frames,
  anchorX: 0.5,
  anchorY: 0.8,
});

/** D2's item art as far as the floor uses it: a drop animation for a base, a unique's own, gold's four piles, potions. */
function itemArt(): ItemArt {
  return {
    icons: {},
    uniqueIcons: {},
    flippies: { 'Short Sword': { anim: anim(17), restTop: -12 }, Ring: { anim: anim(14), restTop: -6 } },
    uniqueFlippies: { 'Gull': { anim: anim(17), restTop: -12 } },
    pickups: { gold: { anim: anim(10, 4), restTop: -4 }, potion: { anim: anim(12), restTop: -8 }, rejuvenation: { anim: anim(12), restTop: -8 } },
    pickupIcons: {},
    gems: [],
    objects: {},
  };
}

const gemArt = () => [0, 1, 2, 3].map(() => new Texture({ source: Texture.WHITE.source }));

/** A run's world as the floor sees it: the hero, what lies about, what she carries. */
function makeWorld(items: ItemArt | null = itemArt()) {
  const carried: Item[] = [];
  const pocket = { room: Infinity };
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  const world = {
    difficulty: 'normal',
    time: 0,
    gold: 0,
    act: 0,
    player: newPlayer('sorceress', {} as HeroView),
    enemies: [],
    corpses: [],
    hostiles: [],
    missiles: [],
    pickups: [],
    belt: newBelt(4),
    gemCount: 0,
    events: [],
    carry: (item: Item) => {
      if (carried.length >= pocket.room) return false;
      carried.push(item);
      return true;
    },
    layer: new Container(),
    art: {
      gems: gemArt(),
      pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder(), item: placeholder(), chest: placeholder() },
      items,
      anims: {},
      missiles: {},
    },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
  return { world, carried, pocket };
}

let ids = 0;
const gear = (rarity: ItemRarity, name: string, base = 'Short Sword') =>
  ({ id: `item${ids++}`, base, type: 'sword', rarity, name, level: 3, mods: [] }) as unknown as Item;

/** Runs the floor for `seconds` of game time while the hero walks toward (x, y), at her pace; returns the XP taken. */
function walk(world: World, x: number, y: number, seconds = Infinity, frame?: () => void) {
  const { player } = world;
  let xp = 0;
  for (let t = 0; t < seconds; t += DT) {
    const d = Math.hypot(x - player.x, y - player.y);
    if (d < 1 && seconds === Infinity) break;
    const step = Math.min(d, BASE_SPEED * DT);
    if (d > 0) {
      player.x += ((x - player.x) / d) * step;
      player.y += ((y - player.y) / d) * step;
    }
    world.time += DT;
    xp += updatePickups(world, DT);
    frame?.();
    world.pickups = world.pickups.filter((p) => !p.dead);
  }
  return xp;
}

/** What a pickup is and where, to compare later. */
const look = (p: Pickup) => ({ kind: p.kind, x: p.x, y: p.y, value: p.value, item: p.item, at: [p.sprite.x, p.sprite.y], texture: p.sprite.texture });

/** True while it lies on the floor, drawn: alive, its sprite (and label) still in the world where it lies. */
function lying(world: World, p: Pickup) {
  return (
    !p.dead &&
    !p.sprite.destroyed &&
    p.sprite.parent === world.layer &&
    p.sprite.x === p.x &&
    p.sprite.y === p.y &&
    (!p.label || (!p.label.destroyed && p.label.parent === world.layer))
  );
}

/** The cache the hero leaves behind: gems, gold, potions, a scroll, a chest and gear of every rarity, round (cx, cy). */
function leaveCache(world: World, cx: number, cy: number) {
  const gems = [1, 3, 12, 60];
  gems.forEach((value, i) => spawnGem(world, cx + i * 20, cy - 40, value));
  spawnPickup(world, 'gold', cx, cy, 8);
  spawnPickup(world, 'gold', cx + 30, cy, 120);
  spawnPickup(world, 'potion', cx + 60, cy, 0);
  spawnPickup(world, 'rejuvenation', cx + 90, cy, 0);
  spawnPickup(world, 'scroll', cx + 120, cy, 0);
  spawnPickup(world, 'chest', cx + 150, cy, 0);
  const items = [
    gear('normal', 'Short Sword'),
    gear('magic', "Jagged Short Sword of the Fox"),
    gear('rare', 'Bone Bite', 'Ring'),
    gear('unique', 'Gull'),
    // One with no drop animation of its own: the placeholder lies there instead.
    gear('rare', 'Grim Bar', 'Bardiche'),
  ];
  items.forEach((item, i) => layItem(world, item, cx + i * 30, cy + 40));
  // And one the hero dropped herself (HOR-213).
  const dropped = gear('magic', 'Fine Ring', 'Ring');
  layItem(world, dropped, cx, cy + 80, true);
  return { gemXp: gems.reduce((a, b) => a + b, 0), gold: 128, items: [...items, dropped] };
}

describe('the floor keeps what falls on it for the whole act (HOR-226)', () => {
  test('gems, gold, potions and gear of every rarity lie where they fell while the hero is away for minutes, and are all there when she comes back', () => {
    const { world, carried } = makeWorld();
    const cache = leaveCache(world, 300, 0);
    // Let it all land: drop animations play out where the hero isn't.
    walk(world, 0, 0, 2);
    const left = [...world.pickups];
    expect(left).toHaveLength(16);
    for (const p of left) expect(p.flippy).toBeNull();
    const before = left.map(look);

    // Far off the other way (6,000 units, ten screens), then five minutes' fighting there: kills drop gems around her,
    // and the monster bank lets its art go once a second as it does in the run (MonsterBank.collect walks the layer).
    const bank = new MonsterBank(world.art);
    let fought = 0;
    let taken = walk(world, -6000, 0);
    let second = world.time;
    taken += walk(world, -6000, 600, 300, () => {
      if (world.time - second < 1) return;
      second = world.time;
      bank.collect(world);
      spawnGem(world, world.player.x + 30, world.player.y, 2);
      fought += 2;
    });
    // The last kill's gem comes in.
    taken += walk(world, -6000, 600, 1);
    expect(world.time).toBeGreaterThan(5 * 60);
    expect(taken).toBe(fought);
    expect(left.map(look)).toEqual(before);
    for (const p of left) expect(lying(world, p), `${p.kind} ${p.item?.name ?? p.value}`).toBe(true);

    // Back, over every one of them.
    const goldBefore = world.gold;
    let xp = walk(world, 300, 0);
    for (const p of left) xp += walk(world, p.x, p.y);
    expect(xp).toBe(cache.gemXp);
    expect(world.gold - goldBefore).toBe(cache.gold);
    expect(carried.map((i) => i.name).sort()).toEqual(cache.items.map((i) => i.name).sort());
    expect(new Set(carried.map((i) => i.rarity))).toEqual(new Set(['normal', 'magic', 'rare', 'unique']));
    // At full life her potions go into the belt.
    expect(world.belt!.columns.flat().sort()).toEqual(['potion', 'rejuvenation']);
    expect(world.events).toEqual([{ type: 'chest', actBoss: false }]);
    expect(world.pickups.filter((p) => !p.dead)).toHaveLength(0);
    expect(world.gemCount).toBe(0);
  });

  test("a magic item's name hides while the hero is far and shows again as she comes back (HOR-155); rares and uniques keep theirs", () => {
    const { world } = makeWorld();
    layItem(world, gear('magic', 'Jagged Short Sword of the Fox'), 300, 0);
    layItem(world, gear('rare', 'Bone Bite', 'Ring'), 330, 0);
    walk(world, -2000, 0);
    const [magic, rare] = world.pickups;
    expect(magic.label!.visible).toBe(false);
    expect(rare.label!.visible).toBe(true);
    walk(world, 200, 0);
    expect(magic.label!.visible).toBe(true);
    expect(lying(world, magic) && lying(world, rare)).toBe(true);
  });

  test("Alt shows every item's name however far, as D2's does, and letting go hides the far magic ones again (HOR-726)", () => {
    const { world } = makeWorld();
    layItem(world, gear('magic', 'Jagged Short Sword of the Fox'), 300, 0);
    layItem(world, gear('normal', 'Short Sword'), 340, 0);
    walk(world, -2000, 0);
    const [magic, normal] = world.pickups;
    expect(magic.label!.visible).toBe(false);
    world.showItems = true;
    updatePickups(world, 1 / 60);
    expect(magic.label!.visible).toBe(true);
    expect(normal.label!.visible).toBe(true);
    world.showItems = false;
    updatePickups(world, 1 / 60);
    expect(magic.label!.visible).toBe(false);
    expect(normal.label!.visible).toBe(true);
  });

  test('without D2 item art (placeholders), the floor keeps it all the same', () => {
    const { world } = makeWorld(null);
    leaveCache(world, 300, 0);
    const left = [...world.pickups];
    walk(world, -4000, 0);
    walk(world, -4000, 500, 120);
    for (const p of left) expect(lying(world, p)).toBe(true);
  });
});

describe('past the gem cap (HOR-226)', () => {
  /**
   * Fills the floor to MAX_GEMS (`already` lying there): `far` gems of `value` in a cluster at (3000, 0), the rest round
   * the hero, out of her reach.
   */
  function fullFloor(world: World, far: number, value: number, already = 0) {
    for (let i = 0; i < far; i++) spawnGem(world, 3000 + (i % 5) * 12, Math.floor(i / 5) * 12, value);
    for (let i = far + already; i < MAX_GEMS; i++) {
      const angle = (i / MAX_GEMS) * Math.PI * 2;
      spawnGem(world, Math.cos(angle) * 400, Math.sin(angle) * 400, 1);
    }
    expect(world.gemCount).toBe(MAX_GEMS);
  }

  const floorXp = (world: World) => world.pickups.reduce((sum, p) => sum + (!p.dead && p.kind === 'xp' ? p.value : 0), 0);
  const near = (p: Pickup, x: number, y: number, r: number) => Math.hypot(p.x - x, p.y - y) <= r;

  test("the farthest gems side by side become one: their XP stays where it was dropped, and the new kill's gem holds only its own", () => {
    const { world } = makeWorld();
    fullFloor(world, 10, 5);
    const total = floorXp(world);
    for (let i = 0; i < 6; i++) spawnGem(world, 50 + i * 10, 0, 2);
    expect(world.gemCount).toBe(MAX_GEMS);
    expect(world.pickups.filter((p) => !p.dead && p.kind === 'xp')).toHaveLength(MAX_GEMS);
    // Not an XP point lost or made.
    expect(floorXp(world)).toBe(total + 12);
    // The new kills' gems hold their own 2 each.
    const kills = world.pickups.filter((p) => !p.dead && p.kind === 'xp' && p.y === 0 && p.x >= 50 && p.x < 120);
    expect(kills.map((p) => p.value)).toEqual([2, 2, 2, 2, 2, 2]);
    // The far cluster still holds all 50 of its XP, in four gems now, out where it was dropped.
    const cluster = world.pickups.filter((p) => !p.dead && p.kind === 'xp' && near(p, 3024, 12, 60));
    expect(cluster).toHaveLength(4);
    expect(cluster.reduce((sum, p) => sum + p.value, 0)).toBe(50);
    // A gem that took another's XP looks its new tier: 10 or more is a normal gem, 50 a perfect one.
    for (const p of cluster) expect(p.sprite.texture).toBe(world.art.gems[p.value >= 50 ? 3 : p.value >= 10 ? 2 : p.value >= 3 ? 1 : 0]);
    expect(cluster.some((p) => p.value >= 10)).toBe(true);
    // The gems folded away are gone from the floor, sprites and all.
    for (const p of world.pickups.filter((p) => p.dead)) expect(p.sprite.destroyed).toBe(true);
  });

  test('a gem lying on its own far off is left alone: the next farthest pair folds instead', () => {
    const { world } = makeWorld();
    spawnGem(world, 6000, 0, 7);
    fullFloor(world, 10, 5, 1);
    for (let i = 0; i < 6; i++) spawnGem(world, 50 + i * 10, 0, 2);
    const lone = world.pickups[0];
    expect([lone.dead, lone.x, lone.value]).toEqual([false, 6000, 7]);
    const cluster = world.pickups.filter((p) => !p.dead && p.kind === 'xp' && near(p, 3024, 12, 60));
    expect(cluster).toHaveLength(4);
    expect(cluster.reduce((sum, p) => sum + p.value, 0)).toBe(50);
  });

  test('XP never creeps toward the hero along a trail of gems: the farther gem takes the nearer, never more than MERGE_REACH away', () => {
    const { world } = makeWorld();
    // A trail she left walking back, a gem every 50 units from 3,000 out to 500, the rest of the floor round her.
    const trail = Array.from({ length: 51 }, (_, i) => 3000 - i * 50);
    for (const x of trail) spawnGem(world, x, 0, 1);
    for (let i = trail.length; i < MAX_GEMS; i++) {
      const angle = (i / MAX_GEMS) * Math.PI * 2;
      spawnGem(world, Math.cos(angle) * 300, Math.sin(angle) * 300, 1);
    }
    const lyingBy = (x: number) => world.pickups.reduce((sum, p) => sum + (!p.dead && p.kind === 'xp' && p.y === 0 && p.x >= 500 && p.x <= x ? p.value : 0), 0);
    const before = trail.map(lyingBy);
    for (let i = 0; i < 30; i++) spawnGem(world, 40, 40, 1);
    expect(world.gemCount).toBe(MAX_GEMS);
    // The trail's 51 XP are all still on it, in 21 gems now.
    expect(lyingBy(3000)).toBe(51);
    expect(world.pickups.filter((p) => !p.dead && p.kind === 'xp' && p.y === 0 && p.x >= 500)).toHaveLength(21);
    // Out to any point along it, no more XP lies there than did: none came nearer the hero.
    trail.forEach((x, i) => expect(lyingBy(x)).toBeLessThanOrEqual(before[i]));
    // And none went farther than MERGE_REACH out: what lay beyond each point is still within reach of it.
    trail.forEach((x, i) => expect(lyingBy(x + MERGE_REACH)).toBeGreaterThanOrEqual(before[i]));
  });

  test('when every gem lies on its own, the farthest goes into the gem nearest it rather than to the new kill', () => {
    const { world } = makeWorld();
    // Gems a screen apart all over, none within reach of another.
    for (let i = 0; i < MAX_GEMS; i++) spawnGem(world, (i % 25) * 400 - 5000, Math.floor(i / 25) * 400 + 400, 1 + (i % 3));
    const total = floorXp(world);
    const far = world.pickups.reduce((a, b) => (Math.hypot(b.x, b.y) > Math.hypot(a.x, a.y) ? b : a));
    const neighbours = world.pickups.filter((p) => Math.hypot(p.x - far.x, p.y - far.y) === 400);
    const was = neighbours.map((p) => p.value);
    spawnGem(world, 30, 0, 4);
    expect(far.dead).toBe(true);
    const kill = world.pickups.at(-1)!;
    expect([kill.x, kill.value]).toEqual([30, 4]);
    // One of its neighbours, 400 along, holds its XP now.
    expect(neighbours.map((p, i) => p.value - was[i]).sort()).toEqual([0, far.value]);
    expect(floorXp(world)).toBe(total + 4);
  });

  test('a gem on its way to the hero neither folds nor takes a fold; with no other gem lying, the new kill takes it', () => {
    const { world } = makeWorld();
    spawnGem(world, 5000, 0, 7);
    // The rest of the floor is being pulled in (a Scroll of Telekinesis): only the far gem lies where it fell.
    for (let i = 1; i < MAX_GEMS; i++) spawnGem(world, 200, i, 1);
    for (const p of world.pickups.slice(1)) p.magnet = true;
    spawnGem(world, 80, 0, 3);
    const lone = world.pickups[0];
    expect(lone.dead).toBe(true);
    const kill = world.pickups.at(-1)!;
    expect([kill.x, kill.value]).toEqual([80, 10]);
    expect(world.pickups.slice(1, -1).every((p) => p.value === 1)).toBe(true);
  });

  test('past the cap no XP is lost: what the hero walked over and what a Telekinesis pull brings in add up to every gem dropped', () => {
    const { world } = makeWorld();
    let dropped = 0;
    let most = 0;
    // Kills ahead of the hero as she walks on, every other frame, in rows she walks through or passes by: far more
    // than the cap allows on the floor.
    let kill = 0;
    const taken = walk(world, 8000, 0, 50, () => {
      kill += 1;
      if (kill % 2) return;
      const value = 1 + (kill % 4);
      spawnGem(world, world.player.x + 120, ((kill / 2) % 7) * 30 - 90, value);
      dropped += value;
      most = Math.max(most, world.gemCount);
    });
    expect(most).toBe(MAX_GEMS);
    // A Scroll of Telekinesis's pull: every gem left behind comes in.
    for (const p of world.pickups) if (p.kind === 'xp') p.magnet = true;
    const xp = walk(world, world.player.x, world.player.y, 10);
    expect(taken + xp).toBe(dropped);
    expect(world.gemCount).toBe(0);
  });
});

describe("the act's end sweeps the floor (HOR-132, HOR-1238)", () => {
  test('gems, gold and chests come along; gear, potions, scrolls and what she dropped stay behind with the act, however much room she has', () => {
    const { world, carried, pocket } = makeWorld();
    let told = 0;
    world.tellFull = () => (told++, true);
    const cache = leaveCache(world, 3000, 0);
    spawnPickup(world, 'chest', 3200, 0, 1);
    // Room for everything: still none of the floor's gear goes into her bag.
    pocket.room = Infinity;
    const gold = world.gold;
    const { xp, chests } = sweepFloor(world);
    expect(xp).toBe(cache.gemXp);
    expect(world.gold - gold).toBe(cache.gold);
    expect(chests.sort()).toEqual([false, true]);
    expect(carried).toEqual([]);
    expect(told).toBe(0);
    expect(world.gemCount).toBe(0);
    for (const p of world.pickups) {
      expect(p.dead).toBe(true);
      expect(p.sprite.destroyed).toBe(true);
      if (p.label) expect(p.label.destroyed).toBe(true);
    }
  });

  test("as the portal opens the act's gems and gold fly to her from across the field, in a second or two; gear stays where it fell (HOR-911, HOR-835)", () => {
    const { world, carried } = makeWorld();
    const cache = leaveCache(world, 3000, 0);
    spawnGem(world, -1500, 900, 40);
    spawnGem(world, 200, -2500, 25);
    spawnPickup(world, 'gold', -2000, -1200, 50);
    pullActFloor(world);
    // She stands still: the gems and the gold come to her.
    const xp = walk(world, world.player.x, world.player.y, 2);
    expect(xp).toBe(cache.gemXp + 65);
    expect(world.gemCount).toBe(0);
    expect(world.pickups.some((p) => p.kind === 'xp')).toBe(false);
    expect(world.gold).toBe((cache.gold + 50) * world.player.goldGain);
    expect(world.pickups.some((p) => p.kind === 'gold')).toBe(false);
    expect(carried).toEqual([]);
    expect(world.pickups.filter((p) => p.item)).toHaveLength(cache.items.length);
  });

  test("a Scroll of Telekinesis's pull is the gems' alone: the gold stays where it fell", () => {
    const { world } = makeWorld();
    leaveCache(world, 3000, 0);
    pullGems(world);
    walk(world, world.player.x, world.player.y, 2);
    expect(world.pickups.some((p) => p.kind === 'xp')).toBe(false);
    expect(world.gold).toBe(0);
    expect(world.pickups.some((p) => p.kind === 'gold')).toBe(true);
  });

  test('gear the hero dropped and walked away from stays behind: the next act does not fill her bag with it (HOR-914)', () => {
    const { world, carried } = makeWorld();
    const { player } = world;
    const junk = [gear('magic', 'Fine Ring', 'Ring'), gear('normal', 'Short Sword'), gear('rare', 'Bone Bite', 'Ring')];
    junk.forEach((item) => layItem(world, item, player.x, player.y, true));
    // She walks off, far past the drop guard's reach, which clears its mark (dropGuard.ts walkedOnto).
    walk(world, 600, 0);
    expect(carried).toEqual([]);
    expect(world.pickups.filter((p) => p.item && !p.dead && !p.dropped)).toHaveLength(junk.length);
    sweepFloor(world);
    expect(carried).toEqual([]);
  });

  test('what she walks over before the portal is hers; what she leaves lying is gone with the act (HOR-1238)', () => {
    const { world, carried } = makeWorld();
    const wanted = gear('unique', 'Gull');
    const passed = gear('rare', 'Bone Bite', 'Ring');
    layItem(world, wanted, 200, 0);
    layItem(world, passed, -400, 0);
    walk(world, 200, 0);
    expect(carried).toEqual([wanted]);
    sweepFloor(world);
    expect(carried).toEqual([wanted]);
    expect(world.pickups.every((p) => p.dead)).toBe(true);
  });

  test('walked back onto, what she dropped and left is hers again, as any gear on the floor', () => {
    const { world, carried } = makeWorld();
    const { player } = world;
    const ring = gear('magic', 'Fine Ring', 'Ring');
    layItem(world, ring, player.x, player.y, true);
    walk(world, 600, 0);
    walk(world, 0, 0);
    expect(carried).toEqual([ring]);
  });
});

describe("the act's end pulls its keys, organs and essences to the hero with its gold (HOR-6887)", () => {
  /** A Burning Essence of Terror, Larzuk's Essence, a key and an organ far across the field, and gear beside them. */
  function leaveConsumables(world: World) {
    const terror = makeEssence(40, 2, TERROR_ESSENCE);
    const larzuk = makeEssence(40, 1, ESSENCE);
    const key = pandemoniumItem('pk1', 'key1');
    const organ = pandemoniumItem('mbr', 'organ1');
    const sword = gear('rare', 'Bone Bite', 'Ring');
    layItem(world, terror, -2200, 900);
    layItem(world, larzuk, 1800, -1500);
    layItem(world, key, 2500, 2000);
    layItem(world, organ, -900, -2400);
    layItem(world, sword, 1200, 1200);
    spawnPickup(world, 'gold', -2000, -1200, 50);
    return { consumables: [terror, larzuk, key, organ], sword };
  }

  test('as the portal opens, every key, organ and essence flies to her and is picked up; other gear stays where it fell', () => {
    const { world, carried } = makeWorld();
    const { consumables, sword } = leaveConsumables(world);
    // Let them land first, as the field's last drops have by the time the portal opens.
    walk(world, 0, 0, 2);
    pullActFloor(world);
    walk(world, world.player.x, world.player.y, 2);
    expect(carried.sort((a, b) => a.id.localeCompare(b.id))).toEqual([...consumables].sort((a, b) => a.id.localeCompare(b.id)));
    expect(world.gold).toBe(50 * world.player.goldGain);
    const left = world.pickups.filter((p) => !p.dead);
    expect(left.map((p) => p.item)).toEqual([sword]);
    expect(left[0].x).toBe(1200);
  });

  test('an essence with no room stops at her feet and lies there, never following her about the field', () => {
    const { world, carried, pocket } = makeWorld();
    pocket.room = 0;
    const essence = makeEssence(40, 1, TERROR_ESSENCE);
    layItem(world, essence, 1500, 0);
    walk(world, 0, 0, 2);
    // The portal's wait pulls the floor every tick (Game.ts waitForPortal).
    for (let t = 0; t < 2; t += DT) {
      pullActFloor(world);
      walk(world, world.player.x, world.player.y, DT);
    }
    const p = world.pickups.find((q) => q.item === essence)!;
    expect(carried).toEqual([]);
    expect(p.dead).toBe(false);
    expect(p.magnet).toBe(false);
    expect(Math.hypot(p.x - world.player.x, p.y - world.player.y)).toBeLessThan(100);
    const at = { x: p.x, y: p.y };
    // She walks off: it stays where it stopped.
    for (let t = 0; t < 2; t += DT) {
      pullActFloor(world);
      walk(world, 600, 0, DT);
    }
    expect({ x: p.x, y: p.y }).toEqual(at);
  });

  test('an essence the hero dropped herself is never pulled', () => {
    const { world, carried } = makeWorld();
    const essence = makeEssence(40, 1, TERROR_ESSENCE);
    layItem(world, essence, 1500, 0, true);
    walk(world, 0, 0, 2);
    pullActFloor(world);
    walk(world, world.player.x, world.player.y, 2);
    expect(carried).toEqual([]);
    expect(world.pickups.find((q) => q.item === essence)?.x).toBe(1500);
  });

  test("leaving the act, what hasn't reached her yet is picked up wherever it lies, still in the air too; gear stays behind", () => {
    const { world, carried } = makeWorld();
    const { consumables, sword } = leaveConsumables(world);
    takeEndLoot(world);
    sweepFloor(world);
    expect(carried).toHaveLength(consumables.length);
    expect(carried).not.toContain(sword);
    expect(world.pickups.every((p) => p.dead)).toBe(true);
  });

  test('with no room, an essence is left on the floor as a walk onto it would leave it', () => {
    const { world, carried, pocket } = makeWorld();
    pocket.room = 1;
    const first = makeEssence(40, 1, TERROR_ESSENCE);
    const second = makeEssence(40, 1, ESSENCE);
    layItem(world, first, 300, 0);
    layItem(world, second, -300, 0);
    takeEndLoot(world);
    expect(carried).toEqual([first]);
    expect(world.pickups.find((p) => p.item === second)?.dead).toBe(false);
  });
});

describe("the act's end brings its gear and chests to a pile round the hero, unpicked (HOR-8004)", () => {
  /** The red portal's gate as portal.ts sees it: a 36 × 70 picture standing on its foot at (x, y). */
  const gateAt = (x: number, y: number) => ({ x, y, under: (px: number, py: number, touch = false) => {
    const slack = touch ? 12 : 0;
    return px >= x - 18 - slack && px <= x + 18 + slack && py >= y - 70 - slack && py <= y + slack;
  } });
  /** A wall she can't stand in, right of her: World.clearOfProps moves a spot in it out to its edge. */
  const WALL = { left: 60, right: 200, top: -60, bottom: 60 };
  const inWall = (x: number, y: number) => x > WALL.left && x < WALL.right && y > WALL.top && y < WALL.bottom;

  /** The hero at (0, 0) after a long act: 32 pieces of gear and 2 chests across the map, and what must stay put. */
  function endOfAct() {
    const made = makeWorld();
    const { world } = made;
    world.clearOfProps = (x, y) => (inWall(x, y) ? { x: WALL.right + 1, y } : { x, y });
    const far = Array.from({ length: 32 }, (_, i) => {
      const angle = (i / 32) * Math.PI * 2;
      const item = gear(i % 3 ? 'magic' : 'rare', `Far ${i}`, i % 2 ? 'Ring' : 'Short Sword');
      layItem(world, item, Math.round(Math.cos(angle) * (900 + 60 * i)), Math.round(Math.sin(angle) * (700 + 40 * i)));
      return item;
    });
    const chests = [spawnPickup(world, 'chest', 2400, -1600, 0), spawnPickup(world, 'chest', -1800, 2100, 1)];
    // What stays: gear already at her feet, gear she dropped herself, a potion, a key of Pandemonium (pullActFloor's).
    const near = gear('rare', 'Near', 'Ring');
    layItem(world, near, -60, 40);
    const thrown = gear('normal', 'Thrown');
    layItem(world, thrown, -1500, 400, true);
    const potion = spawnPickup(world, 'potion', 1300, 1300, 0);
    return { ...made, far, chests, near, thrown, potion };
  }

  test("after the pull every piece lies round her, still on the floor: none taken, none on the gate, in a wall or on another", () => {
    const { world, carried, far, chests, near, thrown, potion } = endOfAct();
    const { player } = world;
    // The field's last drops have landed by the time the portal opens (PORTAL_DELAY).
    walk(world, 0, 0, 2);
    const gate = gateAt(0, -110);
    const smith = { x: -90, y: -100 };
    const keepOff = offThePile(gate, [smith]);
    const at = (p: Pickup) => ({ x: p.x, y: p.y });
    const stays = [near, thrown].map((item) => world.pickups.find((p) => p.item === item)!);
    const before = [...stays, potion].map(at);
    expect(pullEndPile(world, keepOff)).toBe(far.length + chests.length);
    // She stands still while it all flies in, at its gold's pace: across the map in under two seconds.
    walk(world, 0, 0, 2.5);
    expect(carried).toEqual([]);
    expect(world.events.filter((e) => e.type === 'chest')).toEqual([]);
    const moved = [...far.map((item) => world.pickups.find((p) => p.item === item)!), ...chests];
    for (const p of moved) {
      expect(p.dead).toBe(false);
      expect(p.flight).toBeUndefined();
      const d = Math.hypot(p.x - player.x, p.y - player.y);
      // Near her, a few strides at most, and past the reach a walk onto gear takes it.
      expect(d).toBeLessThan(260);
      expect(d).toBeGreaterThanOrEqual(player.radius + ITEM_REACH);
      expect(keepOff(p.x, p.y)).toBe(false);
      expect(gate.under(p.x, p.y, true)).toBe(false);
      expect(inWall(p.x, p.y)).toBe(false);
      // Its name back over it, where it lies.
      if (p.label?.visible) expect(p.label.x).toBe(p.x);
    }
    // Never one on another: each spot is a walk-onto reach along its row from the next, rows apart down the screen.
    const lying = world.pickups.filter((p) => !p.dead && p.kind !== 'xp' && p.kind !== 'gold');
    lying.forEach((a, i) =>
      lying.slice(i + 1).forEach((b) => {
        expect(Math.abs(a.x - b.x) < PILE_ACROSS / 2 && Math.abs(a.y - b.y) < PILE_DOWN).toBe(false);
      }),
    );
    // What stays stays: the gear at her feet, what she dropped herself, the potion.
    expect([...stays, potion].map(at)).toEqual(before);
    // And she picks a piece up herself by walking onto it, as ever.
    const sword = moved[0];
    walk(world, sword.x, sword.y);
    expect(carried).toContain(sword.item);
  });

  test("a piece on its way is never taken, even flying through her; a chest isn't opened", () => {
    const { world, carried } = makeWorld();
    walk(world, 0, 0, 0.1);
    // Laid far left, whose spots near her lie right of her too: some fly through where she stands.
    const items = Array.from({ length: 12 }, (_, i) => {
      const item = gear('rare', `Left ${i}`, 'Ring');
      layItem(world, item, -1500 - i * 30, (i % 3) * 10);
      return item;
    });
    const chest = spawnPickup(world, 'chest', -2000, 0, 0);
    walk(world, 0, 0, 2);
    pullEndPile(world);
    for (let t = 0; t < 2.5; t += DT) {
      walk(world, 0, 0, DT);
      expect(carried).toEqual([]);
    }
    expect(world.pickups.filter((p) => items.includes(p.item!) && !p.dead && p.x > 0).length).toBeGreaterThan(0);
    expect(chest.dead).toBe(false);
    expect(Math.hypot(chest.x, chest.y)).toBeLessThan(260);
  });

  test('what the LOOT FILTER hides stays where it fell, as HIDE says', () => {
    const { world } = makeWorld();
    const hidden = gear('normal', 'Hidden');
    layItem(world, hidden, 1500, 0);
    walk(world, 0, 0, 2);
    const p = world.pickups.find((q) => q.item === hidden)!;
    p.loot = 'hide';
    expect(pullEndPile(world)).toBe(0);
    expect(p.flight).toBeUndefined();
  });

  test('through the portal after the pull, the gear still stays behind and the chests still come along (HOR-1238)', () => {
    const { world, carried, chests } = endOfAct();
    walk(world, 0, 0, 2);
    pullEndPile(world);
    walk(world, 0, 0, 2.5);
    const { chests: along } = sweepFloor(world);
    expect(along).toEqual(chests.map((c) => c.value > 0));
    expect(carried).toEqual([]);
  });
});

describe("AUTO OPEN CHESTS and the end pile's freed spots (the owner, 31 Dec)", () => {
  test('openEndChests opens every unopened chest but the golden boon chest, nearest first, queued as a chest walked onto', () => {
    const { world } = makeWorld();
    const far = spawnPickup(world, 'chest', 500, 0, 0);
    const boss = spawnPickup(world, 'chest', -200, 0, 1);
    const boon = spawnPickup(world, 'chest', 100, 0, BOON_CHEST);
    expect(openEndChests(world)).toBe(2);
    expect([boss.dead, far.dead, boon.dead]).toEqual([true, true, false]);
    expect(world.events).toEqual([
      { type: 'chest', actBoss: true },
      { type: 'chest', actBoss: false },
    ]);
    expect(world.pickups.filter((p) => !p.dead)).toEqual([boon]);
  });

  test('a won Tools of the Trade opens none of its chests', () => {
    const { world } = makeWorld();
    const chest = spawnPickup(world, 'chest', 300, 0, 0);
    (world as unknown as { craft: unknown }).craft = { won: true };
    expect(openEndChests(world)).toBe(0);
    expect(chest.dead).toBe(false);
    expect(world.events).toEqual([]);
  });

  test('past 357 spots, further gear still comes to spots further out, nearest first, none on another', () => {
    const { world, carried } = makeWorld();
    const items = Array.from({ length: 400 }, (_, i) => {
      const item = gear('rare', `Far ${i}`, 'Ring');
      layItem(world, item, 900 + (i % 20) * 30, -700 + Math.floor(i / 20) * 30);
      return item;
    });
    walk(world, 0, 0, 2);
    expect(pullEndPile(world)).toBe(400);
    walk(world, 0, 0, 6);
    expect(carried).toEqual([]);
    const placed = items.map((item) => world.pickups.find((p) => p.item === item)!);
    for (const p of placed) {
      expect(p.dead).toBe(false);
      expect(p.flight).toBeUndefined();
    }
    // Some lie past the first 357 spots' rows and columns, where the pile now reaches further out instead of leaving them.
    expect(placed.some((p) => Math.abs(p.y) > 280 || Math.abs(p.x) > 374)).toBe(true);
    placed.forEach((a, i) =>
      placed.slice(i + 1).forEach((b) => {
        expect(Math.abs(a.x - b.x) < PILE_ACROSS / 2 && Math.abs(a.y - b.y) < PILE_DOWN).toBe(false);
      }),
    );
  });

  test('a spot a piece leaves — sold by the filter or picked up — is taken by the next piece out there', () => {
    const { world, carried } = makeWorld();
    const sold: Item[] = [];
    (world as unknown as { sell: (item: Item) => void }).sell = (item: Item) => void sold.push(item);
    const first = gear('rare', 'First', 'Ring');
    layItem(world, first, 900, 0);
    walk(world, 0, 0, 2);
    expect(pullEndPile(world)).toBe(1);
    walk(world, 0, 0, 2);
    const one = world.pickups.find((p) => p.item === first)!;
    const spot = { x: one.x, y: one.y };
    // Walked onto, the filter's SELL rule sells it and its spot frees.
    one.loot = 'sell';
    walk(world, spot.x, spot.y);
    expect(sold).toEqual([first]);
    expect(one.dead).toBe(true);
    // A piece laid after the pull flies into the spot it freed.
    const second = gear('rare', 'Second', 'Ring');
    layItem(world, second, -900, 0);
    walk(world, 0, 0, 2);
    expect(refillEndPile(world)).toBe(1);
    walk(world, 0, 0, 2);
    const two = world.pickups.find((p) => p.item === second)!;
    expect([two.x, two.y, two.flight]).toEqual([spot.x, spot.y, undefined]);
    // Picked up, it frees the spot again for the next.
    walk(world, spot.x, spot.y);
    expect(carried).toEqual([second]);
    const third = gear('rare', 'Third', 'Ring');
    layItem(world, third, 800, 500);
    walk(world, 0, 0, 2);
    expect(refillEndPile(world)).toBe(1);
    walk(world, 0, 0, 2);
    const three = world.pickups.find((p) => p.item === third)!;
    expect([three.x, three.y, three.flight]).toEqual([spot.x, spot.y, undefined]);
  });
});

describe("into Tristram or the Cow Level and back, the act's floor waits for her (HOR-4733)", () => {
  test('its gear, potions and scrolls lie where they fell again, whole; its gems, gold and chests come along as ever', () => {
    const { world, carried } = makeWorld();
    const cache = leaveCache(world, 3000, 0);
    const before = world.pickups.filter((p) => !p.dead && p.kind !== 'xp' && p.kind !== 'gold' && p.kind !== 'chest');
    const spots = before.map((p) => ({ p, x: p.x, y: p.y }));
    const gold = world.gold;
    const { xp, chests } = sweepFloor(world, true);
    expect(xp).toBe(cache.gemXp);
    expect(world.gold - gold).toBe(cache.gold);
    expect(chests).toEqual([false]);
    // Off the floor and off the stage while she's away (Tristram is laid where they lie), never destroyed.
    for (const p of before) {
      expect(world.pickups).not.toContain(p);
      expect(p.dead).toBe(false);
      expect(p.sprite.destroyed).toBe(false);
      expect(p.sprite.parent).toBeNull();
    }
    // What falls in Tristram stays there: the way back sweeps it as an act's end does.
    const tristram = gear('rare', 'Grim Bar', 'Bardiche');
    layItem(world, tristram, 0, 0);
    sweepFloor(world);
    unparkFloor(world);
    for (const { p, x, y } of spots) {
      expect(world.pickups).toContain(p);
      expect({ x: p.x, y: p.y }).toEqual({ x, y });
      expect(p.sprite.parent).toBe(world.layer);
    }
    expect(world.pickups.filter((p) => !p.dead && p.item).map((p) => p.item)).toEqual(cache.items);
    // And she picks them up as before.
    walk(world, 3000, 40);
    walk(world, 3000, 40, 2);
    expect(carried.length).toBeGreaterThan(0);
  });

  test("through an act's portal the gear stays behind with the act, as before (HOR-1238)", () => {
    const { world } = makeWorld();
    leaveCache(world, 3000, 0);
    sweepFloor(world);
    unparkFloor(world);
    expect(world.pickups.every((p) => p.dead)).toBe(true);
  });
});

describe("gear's names on the floor don't print over each other (HOR-236)", () => {
  /** The pairs of names showing whose boxes cover each other. */
  function overlapping(world: World) {
    const shown = world.pickups.filter((p) => !p.dead && p.label?.visible).map((p) => p.label!.getBounds());
    const pairs: string[] = [];
    shown.forEach((a, i) =>
      shown.slice(i + 1).forEach((b, j) => {
        if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) pairs.push(`${i}/${i + 1 + j}`);
      }),
    );
    return pairs;
  }
  const names = ['Wraith Strap', 'The Face of Horror', 'Bone Needle', 'Dragon Coil', 'Gull', 'Storm Lash', 'Blinkbat Form', 'Eagle Road'];

  test("a boss's pile and the issue's row of four 40 units apart: every name reads, and only moves up", () => {
    const { world } = makeWorld();
    names.forEach((name, i) => layItem(world, gear(i % 2 ? 'rare' : 'unique', name), 300 + ((i * 37) % 7) * 3, 200 + ((i * 53) % 5) * 3));
    ['Wraith Strap', 'The Face of Horror', 'Bone Needle', 'Dragon Coil'].forEach((name, i) => layItem(world, gear('rare', `${name} `), 300 + i * 40, 0));
    // In the air, nothing is named yet; once they land, every name shows.
    walk(world, 0, 0, 2);
    const items = world.pickups.filter((p) => p.item);
    expect(items.every((p) => p.label!.visible)).toBe(true);
    expect(overlapping(world)).toEqual([]);
    for (const p of items) {
      expect(p.label!.x).toBe(p.x);
      expect(p.label!.y).toBeLessThanOrEqual(p.labelY);
    }
    // Each heap keeps to itself: the row's names stay within a few lines of it, the pile's over the pile.
    for (const p of items) expect(p.labelY - p.label!.y).toBeLessThan(names.length * 18 + 1);
  });

  test('stacked when gear lands, is taken or a magic name comes into view, not every frame', () => {
    const { world } = makeWorld();
    const stack = vi.mocked(stackLabels);
    names.slice(0, 4).forEach((name) => layItem(world, gear('rare', name), 300, 0));
    stack.mockClear();
    // They land together (one stacking), then lie still for two seconds.
    walk(world, 0, 0, 3);
    expect(stack).toHaveBeenCalledTimes(1);
    // A magic item's name shows only near the hero (HOR-155): it is stacked in as she comes, and out as she leaves.
    layItem(world, gear('magic', 'Jagged Short Sword of the Fox'), 300, 4);
    walk(world, -1000, 0);
    stack.mockClear();
    walk(world, 150, 0);
    expect(stack).toHaveBeenCalled();
    expect(overlapping(world)).toEqual([]);
    const calls = stack.mock.calls.length;
    walk(world, 150, 0, 2);
    expect(stack).toHaveBeenCalledTimes(calls);
    // A small view draws the names larger (HOR-214): they're stacked again at the new size.
    setWorldTextScale(0.65);
    try {
      walk(world, 150, 0, DT);
      expect(stack).toHaveBeenCalledTimes(calls + 1);
    } finally {
      setWorldTextScale(1);
    }
  });

  test('taking one from a pile: the names over it close up in the same order, and gear lying elsewhere keeps its place', () => {
    const { world } = makeWorld();
    names.forEach((name, i) => layItem(world, gear('rare', name), 300 + (i % 3) * 5, 0));
    layItem(world, gear('unique', 'Gull'), 900, 0);
    walk(world, 0, 0, 2);
    const pile = world.pickups.filter((p) => p.item && p.x < 900);
    const far = world.pickups.find((p) => p.x === 900)!;
    const farAt = far.label!.y;
    const order = () => [...pile].filter((p) => !p.dead).sort((a, b) => a.label!.y - b.label!.y).map((p) => p.item!.name);
    const before = order();
    // The hero walks onto the one whose name sits lowest but one, and takes it.
    const taken = pile.find((p) => p.item!.name === before.at(-2))!;
    taken.x = 0;
    taken.y = 0;
    walk(world, 0, 0, DT);
    expect(taken.dead).toBe(true);
    expect(order()).toEqual(before.filter((name) => name !== taken.item!.name));
    expect(overlapping(world)).toEqual([]);
    expect(far.label!.y).toBe(farAt);
  });

  test('gear the hero drops with the character screen open is stacked in as it lands (HOR-213)', () => {
    const { world } = makeWorld();
    layItem(world, gear('rare', 'Bone Bite', 'Ring'), 100, 0);
    walk(world, 0, 0, 2);
    // Where she stands, by the ring she left lying.
    world.player.x = 100;
    layItem(world, gear('rare', 'Dragon Coil', 'Ring'), 100, 0, true);
    for (let t = 0; t < 2; t += DT) landItems(world, DT);
    expect(world.pickups.map((p) => p.label!.visible)).toEqual([true, true]);
    expect(overlapping(world)).toEqual([]);
  });
});
