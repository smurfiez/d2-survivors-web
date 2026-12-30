import { craftHealing } from './craftRun.ts';
import { SimMath } from './simMath.ts';
import { enterRun } from './runIds.ts';
import { simRandom } from './simRandom.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { flash } from './effects.ts';
import { Sprite, Texture } from 'pixi.js';
import { itemDropped, play } from './audio.ts';
import { boughtHealing, healingPotion, HIRELING_POTION_LIFE, manaPotion, manaShare, POTION_LIFE, POTION_MANA, stow, type BeltPotion } from './belt.ts';
import { drinkResistPotion, isResistPotion } from './potionStates.ts';
import { LIFE_SCALE } from './life.ts';
import { DEBUG, GROUND_Z, MAX_GEMS, MAX_LEVEL, TOUCH } from './config.ts';
import { DIFFICULTY } from './difficulty.ts';
import { dropFind } from './dropFind.ts';
import { stepOnFull, walkedOnto } from './dropGuard.ts';
import { bossEssences, dropItemLevel, essenceChance, isEssence, makeEssence, priceLevel, rollItem, rollShrineJewel, sellPrice, stackCount, TERROR_ESSENCE, TERROR_ESSENCE_ODDS, type DropOptions, type Item, type ItemRarity } from './items.ts';
import { stackLabels } from './floorLabels.ts';
import { dropLook, itemAlpha, pruneDropArt } from './itemArt.ts';
import { playedObject, playedPickup } from './itemStandIns.ts';
import { animFrame, type Anim } from './sprites.ts';
import type { MissileLight } from './missiles.ts';
import { keylessAct, pandemoniumCode } from './pandemonium.ts';
import { isCodex } from './questItems.ts';
import { tr } from './lang/index.ts';
import type { Enemy, Pickup, PickupKind, World } from './types.ts';
import { dropSpot } from './dropSpots.ts';
import { itemLabel, worldLabel, worldTextScale } from './worldText.ts';
import type { TextColor } from './ui.ts';
import { beltShut, healShare, runPay } from './terrorAffixes.ts';
import { PIT, pitEssences, pitTier } from './pit.ts';

const PICKUP_SPEED = 380;
/**
 * How far past the hero's body (player.ts radius, 12) gear on the floor is walked onto (HOR-6685, from 10): a reach of
 * 44, about two of D2's subtiles (16 px across the screen and 8 down, 16√2 across the floor). A floor item's look is 8
 * (a ring) to 72 px (a trident) across, some 40 for most gear, so her body meeting its edge takes it, where the old 22
 * asked her to stand on its middle and a phone's stick walked past it. Gear only: gold, potions and gems keep their own (player.ts pickupRadius, Telekinesis's pull),
 * and a chest its CHEST_REACH.
 */
export const ITEM_REACH = 32;
/** How far past the hero's body a chest is walked onto, or blinked over (HOR-930). */
export const CHEST_REACH = 10;
/**
 * A chest's value for The Siege's golden boon chest (HOR-8746): D2's sparkly chest as an act boss's (any value above 0
 * draws it), with gold sparks rising off it; walked onto, it deals one boon card (Game.boonChests), never a chest's
 * level-ups, gold or item. An act boss's is 1, a champion's 0.
 */
export const BOON_CHEST = 2;
/**
 * How often an elite's chest in The Siege is the golden boon chest instead (HOR-8746): the last of a champion pack's or
 * a super unique's, never an act boss's. About one a run: a Siege run meets a champion pack every 90 s of an act
 * (acts/index.ts CHAMPION_EVERY) and its super uniques, some 15-25 elite chests in 20 minutes. Here, not in
 * siege/boons.ts: combat.ts reads it, and boons.ts's imports (the classes, meta, items) would make a cycle of combat.ts's.
 */
export const BOON_CHEST_CHANCE = 0.06;
/** Whether `p` is a golden boon chest. */
export const isBoonChest = (p: Pick<Pickup, 'kind' | 'value'>) => p.kind === 'chest' && p.value === BOON_CHEST;
/** A boon chest's gold sparks: one every this many seconds, as the treasure thief's coins glint (thief.ts). */
const SPARK_EVERY = 0.08;

/** How far outside a blocking prop's footprint a drop lands (HOR-733): she's pushed out to it and reaches it from there. */
const DROP_ROOM = 4;
/**
 * How far past a newly laid prop's footprint a chest or gear on the floor is looked at again (resettleFloor, HOR-1070):
 * as far as scenery.ts reachableSpot looks for a pocket round a spot (its REACH_POCKET and the hero's body), and a little.
 */
const RESETTLE_NEAR = 60;
/** D2's floor is isometric: a circle on the ground is twice as wide as it is tall on screen (scenery.ts). */
const FLOOR_Y = 2;
/**
 * A magic item's floor label shows only while the hero is this near (HOR-155), as D2 names what's on the floor only on
 * Alt or under the cursor: the blue trickle doesn't crowd the screen. Rares and uniques always show theirs, and Alt
 * shows them all (World.showItems, HOR-726), but for what the LOOT FILTER hides (HOR-1641), never named.
 */
const MAGIC_LABEL_REACH = 200;

/** Whether the LOOT FILTER keeps `loot`'s gear unnamed: HIDDEN's, and HIDE AND SELL's, which isn't drawn at all (HOR-6683). */
const unnamed = (loot: Pickup['loot']) => loot === 'hide' || loot === 'hidesell';
/**
 * Whether `p` lies on the floor undrawn: gear HIDE AND SELL takes (HOR-6683). A click where it lies still finds it
 * (floorItemAt), but never one on a portal's gate (Game.ts pressHit, pressExit; HOR-8967).
 */
export const undrawn = (p: Pickup | undefined) => p?.loot === 'hidesell';
/** Whether gear on the floor `d` from the hero shows its name, once it has landed (MAGIC_LABEL_REACH). */
const named = (world: World, p: Pickup, d: number) => !unnamed(p.loot) && (p.item?.rarity !== 'magic' || !!world.showItems || d < MAGIC_LABEL_REACH);
/**
 * What keeps two names on the floor apart, in font pixels (scaled with the labels, HOR-214): a few across, as D2's
 * label boxes are padded either side of the name, and one between lines (floorLabels.ts, HOR-236).
 */
// Ten across (HOR-8682): at four, two chests side by side read "Chest Chest", one name.
const LABEL_GAP_ACROSS = 10;
const LABEL_GAP_DOWN = 1;
/**
 * Names are drawn over the world, as D2 prints its ground labels over every unit and the shrines' names are here
 * (shrines.ts): a pile's column climbs over the hero, monsters and trees, and must still read (HOR-236).
 */
const LABEL_Z = 100_000;
// D2 plays drop animations at its 25 fps game speed.
const FLIPPY_FPS = 25;
/**
 * A reward chest's light (HOR-388): the sparkly chest's, objects.txt yf (Lit0 12, Red/Green/Blue 100/100/255), D2's only
 * chest that glows. The large chest (L1) has none in D2; here every reward chest takes the sparkly one's, so it shows in
 * the dark acts. Also for an extraction before HOR-388's, whose items.json carries no light.
 */
export const CHEST_LIGHT: MissileLight = { radius: 12, color: 0x6464ff };

// D2 item colours, for floor labels.
export const RARITY_COLOR: Record<ItemRarity, number> = { normal: 0xffffff, magic: 0x6969ff, rare: 0xffff64, set: 0x00ff00, runeword: 0xc7b377, unique: 0xc7b377, crafted: 0xffa800 };

// The experience at which each gem tier starts (HOR-410: the kill's worth, Pickup.worth): chipped sapphire, flawed
// emerald, ruby, perfect diamond, then D2's other perfect gems in doubling steps (HOR-893): amethyst, topaz, emerald,
// ruby, skull. Normal's Act I kills come in the first two; Nightmare's and Hell's in the second and third; from Normal's
// Act V on, the perfect ones. Only the look changes: a gem holds the experience it did.
export const GEM_TIERS = [1, 3, 10, 50, 100, 200, 400, 800, 1600];
// Gold at which each of D2's four pile sizes starts.
const GOLD_PILES = [0, 5, 12, 50];

/** How a pickup looks on the floor: a placeholder texture, or a D2 drop animation that rests on its last frame. */
type Look = Texture | { anim: Anim; direction: number };

function tier(value: number, starts: number[]) {
  let tier = 0;
  starts.forEach((min, i) => {
    if (value >= min) tier = i;
  });
  return tier;
}

export function spawnPickup(world: World, kind: Exclude<PickupKind, 'item'>, x: number, y: number, value: number): Pickup {
  // Nightmare's and Hell's gold piles are bigger, as D2's grow with the monsters' level.
  if (kind === 'gold') value = Math.round(value * DIFFICULTY[world.difficulty].gold);
  if (kind === 'gold' && count(world, isGold) >= FLOOR_CAPS.gold) value += foldGold(world);
  else if (CONSUMABLE.has(kind) && count(world, isConsumable) >= FLOOR_CAPS.consumables) dropOldest(world, isConsumable);
  const pickup = addPickup(world, kind, x, y, value, floorLook(world, kind, value));
  if (kind === 'chest') {
    // A chest is an object, as in D2: sorted by its feet with the units, where it lay under all of them, so the horde
    // and the effects behind it no longer cover it; and lit (CHEST_LIGHT), a pool of light in a crowd (HOR-388).
    pickup.sprite.zIndex = y;
    pickup.light = chestArt(world, value)?.NU?.light ?? CHEST_LIGHT;
    nameChest(world, pickup);
  }
  return pickup;
}

/**
 * A chest's name floats over it in white (HOR-869), the way D2 names an object under the cursor and this game names its
 * shrines: a brown chest on a dark or crowded floor was easy to run past at a late act's speed, its name over the horde
 * isn't. It stacks with the gear's names (settleLabels) and goes with the chest. One word for each of the few chests,
 * where an edge arrow or a glow would be a mark D2 never draws; the automap marks them already.
 */
function nameChest(world: World, p: Pickup) {
  const label = worldLabel('Chest');
  p.labelY = p.y - p.sprite.height * p.sprite.anchor.y - 2;
  label.position.set(p.x, p.labelY);
  label.zIndex = LABEL_Z;
  (world.labels ?? world.layer).addChild(label);
  p.label = label;
  restackLabels(world);
}

/**
 * A chest's art (HOR-388): an act boss's (value 1) is D2's sparkly chest, objects.txt yf, gold-bound and lit; a champion's
 * or super unique's the large chest, L1. Gold on gold reads as special but stands out less from a dark or sunlit floor
 * than the brown chest does, so only the act boss's gets it. Either stands in for the other where one isn't extracted.
 */
function chestArt(world: World, value: number) {
  // In a lockstep run by items.json's numbers whatever came of the pictures (HOR-8157, itemStandIns.ts playedObject): which
  // chest it is, its fall, and the opened chest it leaves among the bodies (leaveOpen), never whether this page's loaded.
  if (world.monsters?.lockstep && world.art.items?.sheets) {
    const { objects } = world.art.items.sheets;
    const key = value > 0 && objects.sparklyChest ? 'sparklyChest' : objects.chest ? 'chest' : 'sparklyChest';
    return world.art.anims[key] ?? playedObject(world.art.items, key) ?? undefined;
  }
  const { chest, sparklyChest } = world.art.anims;
  return (value > 0 ? sparklyChest : chest) ?? chest ?? sparklyChest;
}

/**
 * How much of the floor's small change may lie at once (HOR-286), as D2 keeps only so many items on an area's ground:
 * gold piles, potions and scrolls, and magic gear (with the gear the LOOT FILTER hides, HOR-1641, rares too). Past a cap the oldest goes: a gold pile's gold into the pile nearest
 * it, so none is lost, a potion or scroll and a magic item off the floor. Rares and uniques never go, nor what the hero
 * dropped herself (HOR-213), nor a jewel or charm the filter picks up (HOR-6299: with the blues hidden, 40 of them
 * fell after a kept jewel and took it), nor gems (MAX_GEMS has its own merging) or chests. A run kept well under these (the
 * long-run measurements' busiest floor held 19 gold piles, 4 potions and 11 magic items); they bound a floor nobody
 * walks over, all act long.
 */
export const FLOOR_CAPS = { gold: 60, consumables: 30, magic: 40 };

const CONSUMABLE = new Set<PickupKind>(['potion', 'rejuvenation', 'mana', 'scroll']);
const isGold = (p: Pickup) => !p.dead && p.kind === 'gold' && !p.magnet;
const isConsumable = (p: Pickup) => !p.dead && CONSUMABLE.has(p.kind) && !p.magnet;
/** A jewel or a charm the filter picks up (HOR-6299), neither hidden nor sold: rare enough a drop that the floor cap leaves it, as a rare. */
const keptSmall = (item: Item, loot: Pickup['loot']) => (item.type === 'jewel' || item.type === 'charm') && !loot;
/** What the floor cap counts toward `magic`: magic gear or gear the filter hides (HIDE AND SELL's too), but a kept jewel or charm. */
const spare = (item: Item, loot: Pickup['loot']) => (item.rarity === 'magic' || unnamed(loot)) && !keptSmall(item, loot);
/** Spare gear lying on the floor (landed), not dropped by the hero. */
const isSpareMagic = (p: Pickup) => !p.dead && !!p.item && spare(p.item, p.loot) && !p.discarded && !p.flippy;

function count(world: World, which: (p: Pickup) => boolean) {
  let n = 0;
  for (const p of world.pickups) if (which(p)) n++;
  return n;
}

/** The oldest pickup of a kind leaves the floor (the list keeps the order they fell in). */
function dropOldest(world: World, which: (p: Pickup) => boolean) {
  const oldest = world.pickups.find(which);
  if (oldest) remove(world, oldest);
}

/** The oldest gold pile goes into the pile nearest it; returns its gold when there's none, for the new pile. */
function foldGold(world: World) {
  const oldest = world.pickups.find(isGold);
  if (!oldest) return 0;
  let into: Pickup | null = null;
  let best = Infinity;
  for (const p of world.pickups) {
    if (p === oldest || !isGold(p)) continue;
    const d2 = (p.x - oldest.x) ** 2 + (p.y - oldest.y) ** 2;
    if (d2 < best) [into, best] = [p, d2];
  }
  remove(world, oldest);
  if (!into) return oldest.value;
  into.value += oldest.value;
  // The bigger pile looks it, once it lies still.
  const look = floorLook(world, 'gold', into.value);
  if ('anim' in look && into.flippy) into.flippy.direction = look.direction;
  else if ('anim' in look) into.sprite.texture = look.anim.frames[look.direction][look.anim.framesPerDirection - 1];
  else into.sprite.texture = look;
  return 0;
}

function floorLook(world: World, kind: Exclude<PickupKind, 'item'>, value: number): Look {
  const { art } = world;
  if (kind === 'xp') return gemLook(world, value);
  if (kind === 'chest') {
    const chest = chestArt(world, value)?.NU;
    if (!chest) return art.pickups.chest;
    // A lockstep stand-in (its picture failed) draws as the placeholder chest, on the same frames.
    const bare = chest.frames[0]?.[0] === Texture.EMPTY;
    return { anim: bare ? { ...chest, frames: chest.frames.map((row) => row.map(() => art.pickups.chest)), anchorX: 0.5, anchorY: 0.5 } : chest, direction: 0 };
  }
  // In a lockstep run its fall is items.json's where its picture failed (HOR-8157, itemStandIns.ts playedPickup).
  const flippy = world.monsters?.lockstep ? playedPickup(art.items, kind, art.pickups[kind]) : art.items?.pickups[kind];
  if (!flippy) return art.pickups[kind];
  const pile = kind === 'gold' ? Math.min(tier(value, GOLD_PILES), flippy.anim.directions - 1) : 0;
  return { anim: flippy.anim, direction: pile };
}

/** D2's highest monster level, Baal's on Hell (monstats.txt baalcrab Level(H)): no kill drops above it. */
export const MAX_ITEM_LEVEL = 99;

/**
 * Rolls gear where the hero is and drops it, magic or better (white items aren't worth the screen space): at D2's item
 * level of the area the act's phase stands for on the run's difficulty (dropItemLevel), which decides its base, its
 * uniques and its affixes (HOR-220). An elite's drop is `levels` above it, its D2 monster level (experience.ts
 * eliteLevels: a champion's 2, a unique's and its minions' 3; HOR-262), for both its item level and its treasure class
 * (rollItem's treasureLevel follows the item level), at most MAX_ITEM_LEVEL. An act boss passes its own item and
 * treasure class levels, and the Cow King his own (acts/cows.ts), which win.
 */
/**
 * How much likelier a drop is to be unique in the end game (HOR-1135), as a treasure class's Unique column makes it
 * (DropOptions.uniqueBoost, items.ts tcQuality), on top of the drop's own: Hell's, and a Terror tier's in its place.
 * Uniques only: how many items fall stays HOR-993's, and Normal and Nightmare stay as they were. Players found Hell
 * through Terror tier 16 gave them 5 uniques in about two hours (the user's targets, 19 Oct: about 4 a Hell run at no
 * Magic Find and 8-9 at 300, a Terror tier about 1 and 2). Measured (Node harness, 2 runs a class): Hell 1.9 → 4.1
 * uniques a run at ×1.4 with no Magic Find, 5.6 → 7.4 at 300, so ×1.5; a Terror tier 0.33-0.40 → 0.87-1.20 at no
 * Magic Find and 0.87-1.07 → 1.47-1.73 at 300, its items 9-12 a tier as before.
 */
export const ENDGAME_UNIQUE = { hell: 1.5, terror: 1.9 };

/** The end game's unique boost where `world` plays (ENDGAME_UNIQUE): 1 on Normal and Nightmare. */
export const endgameUnique = (world: Pick<World, 'difficulty' | 'terror'>) => (world.terror ? ENDGAME_UNIQUE.terror : world.difficulty === 'hell' ? ENDGAME_UNIQUE.hell : 1);

export function dropItem(world: World, x: number, y: number, options: DropOptions = {}, levels = 0) {
  const { difficulty } = world;
  // An area with its own monster level drops at it (the Moo Moo Farm, HOR-215); elsewhere the act's area's (HOR-220).
  const area = world.itemLevel ?? dropItemLevel(world.act, world.time - world.actStart, difficulty);
  const itemLevel = options.itemLevel ?? Math.min(MAX_ITEM_LEVEL, area + levels);
  // Its price by where it dropped, never the world's clock (HOR-3051). A Terror tier's affixes add their Magic Find
  // (HOR-549), and the treasure thief his (HOR-2552).
  const find = dropFind(world);
  const item = rollItem(priceLevel(difficulty, itemLevel, world.terror?.tier), find.itemFind + runPay(world).magicFind + (options.magicFind ?? 0) + DEBUG.mf, {
    minRarity: 'magic',
    cls: find.cls,
    difficulty,
    ...options,
    itemLevel,
    // A drop that can't be unique (a boost of 0) stays so.
    uniqueBoost: (options.uniqueBoost ?? 1) * endgameUnique(world),
    // The Secret Cow Level's extra chance at The Stone of Jordan (HOR-8322), with its Magic Find (dropFind.ts).
    ...(find.sojBoost !== 1 && { sojBoost: find.sojBoost }),
    // Krampus's Horns, as rare as The Stone of Jordan, in a run past the first Christmas event (HOR-9089).
    ...(world.hornsDrop && { horns: true }),
  });
  layItem(world, item, x, y, false, options.source);
  // A Terror drop may bring Charsi's Burning Essence of Terror beside it, as rarely as a charm drops (HOR-6256), The
  // Siege's too (HOR-8852: the Pit's switch off, PIT); with it on, a tier's boss is their one source (HOR-8179). Not in
  // Tools of the Trade's run, whose drops are its own (HOR-8111).
  if (!PIT.on && world.terror && !world.craft && simRandom() < TERROR_ESSENCE_ODDS) layItem(world, makeEssence(item.level, 1, TERROR_ESSENCE), x, y, false, 'essence');
  return item;
}


/**
 * The Burning Essences of Terror act `act`'s boss drops always at `tier`: bossEssences, and one more in an act whose
 * tiers hold no Pandemonium key holder (pandemonium.ts keylessAct: Acts III and IV; HOR-6864, the owner, 8 Nov: "add +1
 * temper essence to the boss of TZ act 3-4 as compensation for not keys").
 */
export const actBossEssences = (tier: number, act: number) => bossEssences(tier) + (keylessAct(act) ? 1 : 0);

/**
 * Charsi's Burning Essence of Terror off a Terror tier's boss (HOR-6256): bossEssences always, by the tier, and one more
 * at Larzuk's Essence's chance (essenceChance, by `magicFind`), as one stack at (x, y), at his drop's price level (the
 * owner, 5 Nov, HOR-6667: "boss always drops and extra are rare. so 1 per run min. and 2 eventually"). How many dropped.
 */
export function dropTerrorEssences(world: World, x: number, y: number, magicFind: number, level: number, random = simRandom, actBoss = false) {
  // The Siege's act bosses drop them as a tier's do, at the tier its clock has reached (HOR-8852: the Pit's switch off,
  // PIT); with it on, none (HOR-8155: the Pit is their one source).
  if (!world.terror || (world.siege && PIT.on)) return 0;
  // An act's boss in Acts III and IV, whose tiers have no key holder, one more (HOR-6864, actBossEssences); not the Cow
  // King. A Pit boss one more from PIT_STRAY_TIER (pit.ts pitEssences: the strays' place, the endgame economy).
  const always = actBoss ? actBossEssences(world.terror.tier, world.act) + (pitTier(world) ? pitEssences(world.terror.tier) : 0) : bossEssences(world.terror.tier);
  const count = always + (random() < essenceChance(magicFind) ? 1 : 0);
  layItem(world, makeEssence(level, count, TERROR_ESSENCE), x, y, false, 'essence');
  return count;
}

/**
 * Larzuk's Essence off a Terror tier's boss (HOR-4663, the owner, 3 Nov: "only TZ, only drop by TZ boss, MF related"),
 * on its own roll beside his items: ESSENCE_CHANCE, raised by `magicFind` as a unique's chance is (essenceChance). It
 * lies at (x, y) at his drop's price level. True when it dropped.
 */
export function dropEssence(world: World, x: number, y: number, magicFind: number, level: number, random = simRandom) {
  // The Siege's act bosses roll it as a tier's do (HOR-8852: the Pit's switch off, PIT). With it on, none in The Siege
  // (HOR-8155: the Pit's boss and Tools of the Trade pay them), before its roll, so a Siege boss's numbers are the same
  // whatever the chance.
  if (!world.terror || (world.siege && PIT.on) || random() >= essenceChance(magicFind)) return false;
  layItem(world, makeEssence(level), x, y, false, 'essence');
  return true;
}

/**
 * A gem shrine's jewel (HOR-6686), beside its experience gem: magic, or rare 1 in 4 (items.ts rollShrineJewel), at the
 * area's item level as a monster's drop there (dropItemLevel) and that drop's price level, for the playing class's rows.
 * It lies as any dropped jewel, so the LOOT FILTER's JEWELS line says what's done with it. The jewel dropped.
 */
export function dropShrineJewel(world: World, x: number, y: number, random = simRandom): Item | null {
  // In the Pit a shrine is a push's moment, never loot (HOR-8179): its experience gem alone. Nor once Tools of the
  // Trade's run is won (HOR-9209): nothing is taken after The Smith's fall, so nothing drops (HOR-8942).
  if (pitTier(world) || world.craft?.won) return null;
  const itemLevel = world.itemLevel ?? dropItemLevel(world.act, world.time - world.actStart, world.difficulty);
  const jewel = rollShrineJewel(priceLevel(world.difficulty, itemLevel, world.terror?.tier), itemLevel, dropFind(world).cls, random);
  layItem(world, jewel, x, y, false, 'shrine');
  return jewel;
}

/**
 * Lays `item` on the floor at (x, y) with its D2 drop animation, sound and name label. One the hero `dropped` herself
 * (HOR-213) isn't picked up again until she has walked away from it.
 */
export function layItem(world: World, item: Item, x: number, y: number, dropped = false, dropSource?: string) {
  if (!dropped) world.dropLog?.push({ rarity: item.rarity, name: item.name, source: dropSource ?? 'other', level: item.level, ilvl: item.roll?.[2], price: sellPrice(item), count: stackCount(item) });
  // What the LOOT FILTER does with it (HOR-1641), never with what she dropped herself.
  const loot = dropped ? undefined : lootOf(world, item);
  // A drop enters the run here, named by its run id from now on (HOR-1647); one she let go of keeps hers.
  enterRun(world, item);
  if (spare(item, loot) && !dropped && count(world, isSpareMagic) >= FLOOR_CAPS.magic) dropOldest(world, isSpareMagic);
  const look = dropLook(world.art.items, item);
  const flippy = look?.flippy;
  const pickup = addPickup(world, 'item', x, y, 0, flippy ? { anim: flippy.anim, direction: 0 } : world.art.pickups.item);
  // What HIDE AND SELL takes isn't drawn at all, tumbling or lying (HOR-6683): a click where it lies still finds it.
  pickup.sprite.visible = loot !== 'hidesell';
  // Where it landed, clear of the props (addPickup).
  ({ x, y } = pickup);
  // The Horadric Codex (HOR-2581) is the Book of Skill's art in a tint of its own.
  if (!flippy || isCodex(item)) pickup.sprite.tint = isCodex(item) ? CODEX_TINT : RARITY_COLOR[item.rarity];
  // An ethereal item lies see-through, as D2's (HOR-5972).
  pickup.sprite.alpha = itemAlpha(item);
  if (look?.file) dropArt.set(pickup, look.file);
  // Its sheet decodes as it tumbles (HOR-1303), in a frame or so: from then on it shows the frame it has reached.
  if (look?.coming) void look.coming.then((anim) => !pickup.dead && showDropArt(world, pickup, anim));
  // The Codex's name is red on the floor (HOR-2581), and the uber keys' and organs' (HOR-6490, redOnFloor).
  // A unique or a set item the stash's Uniques tab lacks is marked (HOR-3143).
  const missing = !redOnFloor(item) && !!world.lacks?.(item);
  const label = redOnFloor(item) ? worldLabel(tr(item.name), 'red') : itemLabel(item.name, item.rarity, item.base, missing, floorColor(item));
  pickup.labelY = y + (flippy?.restTop ?? -7) - 2;
  label.position.set(x, pickup.labelY);
  label.zIndex = LABEL_Z;
  // Named once it lands, unless the filter hides it.
  label.visible = !pickup.flippy && !unnamed(loot);
  (world.labels ?? world.layer).addChild(label);
  pickup.item = item;
  pickup.label = label;
  pickup.dropped = pickup.discarded = dropped;
  if (missing) pickup.missing = true;
  if (loot) pickup.loot = loot;
  // Never on what she dropped herself, which no filter line acts on (lootOf).
  if (!dropped && world.keeps?.(item)) pickup.keep = true;
  if (label.visible) restackLabels(world);
  // The Codex lands with D2's quest chime in place of the unique's.
  if (isCodex(item)) {
    play('item.flippy');
    play('quest.done', { delay: CODEX_CHIME_DELAY });
  } else itemDropped(item, pickup);
  letGoDropArt(world);
}

/** What the LOOT FILTER does with `item` (World.loot, HOR-1641): unset for a pickup, the default. */
function lootOf(world: World, item: Item) {
  const loot = world.loot?.(item);
  return loot === 'pick' ? undefined : loot;
}

/**
 * The LOOT FILTER changed (HOR-1641, from Options over the run), or the stash's Uniques tab did (HOR-3143): the gear on
 * the floor is looked at again, what it now hides losing its name and what it no longer hides getting it back, never
 * what the hero dropped herself; and a unique's or a set item's name gains or loses its marker (markFloor).
 */
export function refilterFloor(world: World) {
  const { player } = world;
  markFloor(world);
  for (const p of world.pickups) {
    if (p.dead || !p.item || p.discarded) continue;
    const loot = lootOf(world, p.item);
    if (loot) p.loot = loot;
    else delete p.loot;
    if (world.keeps?.(p.item)) p.keep = true;
    else delete p.keep;
    p.sprite.visible = loot !== 'hidesell';
    if (p.label && !p.flippy) p.label.visible = named(world, p, SimMath.hypot(player.x - p.x, player.y - p.y));
  }
  restackLabels(world);
}
/**
 * Whether `item`'s name is red on the floor: the Horadric Codex's (HOR-2581), and the uber keys' and organs' (HOR-6490,
 * the owner, 4 Nov: "make them red"), which are uniques by rarity and read as uniques in a unique's gold. Their art,
 * pickup and box are their own as before; only the Codex's art is tinted.
 */
export const redOnFloor = (item: Item) => isCodex(item) || pandemoniumCode(item) !== null;

/**
 * A magic charm's name on the floor (HOR-3574, the owner's call): in the orange D2 names crafted items and runes in,
 * neither of which this game has, where its magic blue was lost among the magic gear a run leaves lying. Its box keeps
 * D2's blue, and a unique charm its gold. Undefined: the rarity's colour.
 */
export const floorColor = (item: Item): TextColor | undefined => (item.type === 'charm' && item.rarity === 'magic' ? 'orange' : undefined);

/**
 * Each unique's and set item's name on the floor drawn again where the stash's Uniques tab has come to keep one of its
 * name, or given one up (HOR-3143): marked while the tab lacks it, plain once kept. Gear she dropped herself too.
 */
export function markFloor(world: World) {
  for (const p of world.pickups) {
    const old = p.label;
    if (p.dead || !p.item || !old || old.destroyed || redOnFloor(p.item)) continue;
    const missing = !!world.lacks?.(p.item);
    if (missing === !!p.missing) continue;
    const label = itemLabel(p.item.name, p.item.rarity, p.item.base, missing, floorColor(p.item));
    label.position.set(old.x, old.y);
    label.zIndex = old.zIndex;
    label.visible = old.visible;
    old.parent?.addChild(label);
    old.destroy();
    p.label = label;
    if (missing) p.missing = true;
    else delete p.missing;
  }
}

/** The Horadric Codex's tint on the Book of Skill's art (HOR-2581): a deep red. */
const CODEX_TINT = 0xff6a5a;
/** Seconds into its fall the Codex's chime sounds, about as a base's landing sound does. */
const CODEX_CHIME_DELAY = 0.45;

/** The drop animation's sheet each item on the floor shows (itemArt.ts dropLook), held while it lies there. */
const dropArt = new WeakMap<Pickup, string>();

/** An item's decoded drop animation, in place of the stand-in it tumbled on; the placeholder if it couldn't decode. */
function showDropArt(world: World, p: Pickup, anim: Anim | null) {
  if (anim && p.flippy) p.flippy.anim = anim;
  else if (anim) p.sprite.texture = anim.frames[0][anim.framesPerDirection - 1];
  else {
    if (p.flippy) p.flippy.anim = { ...p.flippy.anim, frames: p.flippy.anim.frames.map((row) => row.map(() => world.art.pickups.item)) };
    p.sprite.texture = world.art.pickups.item;
    p.sprite.anchor.set(0.5);
    if (p.item) p.sprite.tint = RARITY_COLOR[p.item.rarity];
  }
}

/** How often, in the run's seconds, the drop animations nothing on the floor shows any more are let go. */
const LET_GO_EVERY = 2;
const lastLetGo = new WeakMap<World, number>();

/** Lets go of the decoded drop animations no item on the floor shows (itemArt.ts pruneDropArt), but a few kept. */
function letGoDropArt(world: World) {
  if (!world.art.items) return;
  lastLetGo.set(world, world.time);
  const inUse = new Set<string>();
  // What waits for her back from a side area (HOR-4733) still shows its art there.
  for (const p of [...world.pickups, ...(parkedFloor.get(world) ?? [])]) {
    const file = !p.dead && dropArt.get(p);
    if (file) inUse.add(file);
  }
  pruneDropArt(inUse);
}

/** The floor's labels as last stacked: whether they need it again, and at what text scale they were. */
const stacked = new WeakMap<World, { dirty: boolean; scale: number }>();

/**
 * The boxes fixed on the floor the gear's names stack clear of (HOR-8682, World.labelBlocks): the end's portals' names
 * and gates as they open (HOR-8967), none as they go.
 */
export function blockLabels(world: World, blocks: NonNullable<World['labelBlocks']>) {
  world.labelBlocks = blocks;
  restackLabels(world);
}

/** The names on the floor changed (one landed, was taken or came into or out of view): stack them again. */
function restackLabels(world: World) {
  const state = stacked.get(world);
  if (state) state.dirty = true;
  else stacked.set(world, { dirty: true, scale: worldTextScale() });
}

/**
 * Stacks the names showing on the floor so none covers another, as D2 does (floorLabels.ts), only when they changed
 * since the last time or the labels were scaled (a portrait phone draws them larger, HOR-214): not every frame.
 */
function settleLabels(world: World) {
  const state = stacked.get(world);
  const scale = worldTextScale();
  if (!state || (!state.dirty && state.scale === scale)) return;
  state.dirty = false;
  state.scale = scale;
  const shown = world.pickups.filter((p) => !p.dead && p.label?.visible);
  const boxes = shown.map(({ label, labelY }) => ({ x: label!.x, bottom: labelY, width: label!.width, height: label!.height }));
  const bottoms = stackLabels(boxes, { across: LABEL_GAP_ACROSS * scale, down: LABEL_GAP_DOWN * scale }, world.labelBlocks ?? []);
  shown.forEach((p, i) => (p.label!.y = bottoms[i]));
}

function addPickup(world: World, kind: PickupKind, x: number, y: number, value: number, look: Look): Pickup {
  // Never inside a statue or a tree she's pushed out of (HOR-733); and what she must walk onto, gear and a chest, never
  // in a pocket of rocks she can't get into either (HOR-858, HOR-897).
  const walkedTo = kind === 'item' || kind === 'chest';
  ({ x, y } = world.clearOfProps?.(x, y, DROP_ROOM, walkedTo ? world.player : undefined) ?? { x, y });
  // In lockstep, when it lands is fixed now, by the animation it starts on (HOR-7090): the server's replay has no art.
  const flippy = 'anim' in look ? { anim: look.anim, direction: look.direction, time: 0, ...(world.monsters?.lockstep && { frames: look.anim.framesPerDirection }) } : null;
  const sprite = new Sprite('anim' in look ? look.anim.frames[look.direction][0] : look);
  if (flippy) sprite.anchor.set(flippy.anim.anchorX, flippy.anim.anchorY);
  else sprite.anchor.set(0.5);
  sprite.position.set(x, y);
  sprite.zIndex = GROUND_Z + 10;
  world.layer.addChild(sprite);
  const pickup: Pickup = { kind, x, y, value, magnet: false, dead: false, sprite, flippy, item: null, label: null, labelY: y, dropped: false, discarded: false };
  world.pickups.push(pickup);
  return pickup;
}

/**
 * How near another gem a gem past the cap is folded into it: a D2 floor tile across (160 units). XP moves no farther
 * than this from where it was dropped (HOR-226).
 */
export const MERGE_REACH = 160;

/**
 * Drops an XP gem, unless the hero is at MAX_LEVEL. Past MAX_GEMS on the floor, two gems lying side by side become one so the floor keeps its count, as
 * far from the hero as there are such pairs: the farthest gem with another within MERGE_REACH takes that one's XP
 * (HOR-226). XP stays where it was dropped, as D2 leaves loot where it fell, rather than leaping to the new kill; a gem
 * lying on its own is left alone. Only when every gem lies alone does the farthest go into the gem nearest it, wherever
 * that is, and into the new one when there's no other.
 */
export function spawnGem(world: World, x: number, y: number, value: number, worth = value) {
  // None for a hero at level 99 (HOR-2432): D2 gives her no more experience, and they were clutter to sweep up. Nor once
  // Tools of the Trade's run is won (HOR-9209, a gem shrine touched after The Smith's fall): nothing is taken then.
  if (value <= 0 || world.player.level >= MAX_LEVEL || world.craft?.won) return;
  if (world.gemCount >= MAX_GEMS) {
    const left = foldGem(world);
    if (left) {
      value += left.value;
      worth += worthOf(left);
    }
  }
  const gem = spawnPickup(world, 'xp', x, y, value);
  // It looks the kill's worth (HOR-410), not what the hero's level leaves her of it.
  if (worth !== value) {
    gem.worth = worth;
    gem.sprite.texture = gemLook(world, worth);
  }
  world.gemCount++;
}

/** What an XP gem's look goes by (Pickup.worth). */
export const worthOf = (gem: Pickup) => gem.worth ?? gem.value;

// The gems that may take a neighbour this frame, farthest first; built once per frame so a big Nova kill stays cheap.
// A gem with no neighbour in reach leaves it for the frame: folds only take gems away, so it stays alone.
let mergeQueue: { world: World; time: number; gems: Pickup[]; next: number } | null = null;

/** Folds one gem on the floor into another; returns the gem that found no other to go to, for the new one to take. */
function foldGem(world: World) {
  if (!mergeQueue || mergeQueue.world !== world || mergeQueue.time !== world.time) {
    const { x, y } = world.player;
    const d2 = (p: Pickup) => (p.x - x) ** 2 + (p.y - y) ** 2;
    const gems = world.pickups.filter(lyingGem);
    gems.sort((a, b) => d2(b) - d2(a));
    mergeQueue = { world, time: world.time, gems, next: 0 };
  }
  // Walked by an index, not shifted: a frame of many kills past the cap doesn't move the whole queue for each (HOR-286).
  const queue = mergeQueue.gems;
  while (mergeQueue.next < queue.length) {
    const far = queue[mergeQueue.next];
    const near = lyingGem(far) && nearestGem(world, far, MERGE_REACH);
    if (!near) {
      mergeQueue.next++;
      continue;
    }
    // The farther takes the nearer, so XP never creeps toward the hero along a trail of gems.
    take(world, far, near);
    return null;
  }
  // Every gem lies on its own: the farthest goes into the one nearest it.
  let farthest: Pickup | null = null;
  let most = -1;
  for (const p of world.pickups) {
    if (!lyingGem(p)) continue;
    const d2 = (p.x - world.player.x) ** 2 + (p.y - world.player.y) ** 2;
    if (d2 > most) {
      farthest = p;
      most = d2;
    }
  }
  if (!farthest) return null;
  const into = nearestGem(world, farthest, Infinity);
  if (into) {
    take(world, into, farthest);
    return null;
  }
  remove(world, farthest);
  world.gemCount--;
  return farthest;
}

/** The gem lying on the floor nearest `to` within `reach`, other than `to` itself, or null if there's none. */
function nearestGem(world: World, to: Pickup, reach: number) {
  let best: Pickup | null = null;
  let bestD2 = reach * reach;
  for (const p of world.pickups) {
    if (p === to || !lyingGem(p)) continue;
    const d2 = (p.x - to.x) ** 2 + (p.y - to.y) ** 2;
    if (d2 <= bestD2) {
      best = p;
      bestD2 = d2;
    }
  }
  return best;
}

/** `gem` takes `other`'s XP, and looks its new tier; `other` leaves the floor. */
function take(world: World, gem: Pickup, other: Pickup) {
  const worth = worthOf(gem) + worthOf(other);
  gem.value += other.value;
  if (worth !== gem.value) gem.worth = worth;
  else delete gem.worth;
  gem.sprite.texture = gemLook(world, worth);
  remove(world, other);
  world.gemCount--;
}

/** A gem still lying where it fell: not taken, and not on its way to the hero. */
const lyingGem = (p: Pickup) => !p.dead && p.kind === 'xp' && !p.magnet;

/**
 * A gem's tier art by the experience it's worth (Pickup.worth), capped at the last tier there is art for: an extraction
 * from before HOR-893, and the placeholder art, have the first four only.
 */
function gemLook(world: World, worth: number) {
  const gems = world.art.gems;
  return gems[Math.min(gemTier(worth), gems.length - 1)];
}

/** A gem's tier (GEM_TIERS) by the experience it's worth: 0 chipped to 8 the perfect skull. */
export const gemTier = (worth: number) => tier(worth, GEM_TIERS);

/**
 * What a broken barrel or urn leaves behind. A Sorceress's finds mana potions too (HOR-5265), as many to a healing one as
 * D2's potion class drops where she is (belt.ts manaShare): on top of the healing potions, out of the gold's share, so
 * she finds as many healing potions as before. No other class finds one: hers is the one pool a potion's mana fills.
 */
export function dropLoot(world: World, x: number, y: number) {
  const roll = simRandom();
  if (roll < JUNK) dropJunk(world, x, y, roll);
  else if (world.player.cls === 'sorceress' && roll < JUNK + HEALING_JUNK * manaShare(world.difficulty, world.act)) spawnPickup(world, 'mana', x, y, 0);
  else dropGold(world, x, y);
}

/**
 * A slain monster's potion (HOR-5297, the owner's call of 31 Oct: "Yes but not like crazy"): D2's monsters drop one,
 * through their treasure classes' Junk and potion picks, on about 5.3% of kills at /players 1 (TreasureClassEx "Act 5 (H)
 * H2H C" and the rest: 1.5% of them mana), up to 14% at /players 8, which a Terror tier plays near; at the wall test's
 * 150-780 kills a minute that floods the floor with 8-110 a minute. Here a quarter of D2's /players 1 share
 * (MONSTER_POTION), under a tenth of D2's in a tier: at the median class's 520 kills a minute about 7 a minute, of a
 * Sorceress's about 2 Super Mana Potions (some 1,000 of her shield's mana, near its own refill of 1,200) and 5 healing
 * ones. The fastest class's 10 a minute neither fill the floor's 30 (FLOOR_CAPS) nor her 16-deep belt within a fight.
 * D2's grades by where she is (belt.ts healingPotion, manaPotion), mana as many to a healing one as D2's potion class
 * drops (manaShare). An act boss drops its own; a Sorceress's alone find mana potions.
 */
export const MONSTER_POTION = 0.053 / 4;

export function dropPotion(world: World, e: Enemy) {
  if (e.rank === 'actBoss' || e.rank === 'breakable') return;
  const share = manaShare(world.difficulty, world.act);
  const healing = MONSTER_POTION / (1 + share);
  const roll = simRandom();
  // A mercenary's kill is hers: world.player is him while he acts (merc.ts actAs), his owner the hero.
  const cls = (world.player.owner ?? world.player).cls;
  const kind = roll < healing ? 'potion' : cls === 'sorceress' && roll < MONSTER_POTION ? 'mana' : null;
  if (!kind) return;
  const at = dropSpot(world, e.x, e.y);
  spawnPickup(world, kind, at.x, at.y, 0);
}

/**
 * An elite's chest in the Pit opened with no skill ready to evolve (HOR-8179, the owner, 17 Nov: "chest give potions
 * yes"; 18 Nov: a ready skill evolves first, upgrades.ts openPitChest): a champion pack's last or a super unique's, two
 * potions round `x`, `y` (where she opened it), a Sorceress's second a mana potion (dropPotion's rule), in place of its
 * level-ups, gold and item. An act boss's chest is his and stays.
 */
export function pitChest(world: World, x: number, y: number) {
  const cls = (world.player.owner ?? world.player).cls;
  for (const kind of ['potion', cls === 'sorceress' ? 'mana' : 'potion'] as const) {
    const at = dropSpot(world, x, y);
    spawnPickup(world, kind, at.x, at.y, 0);
  }
}

/** A barrel's share of potions and scrolls; the rest is gold. */
const JUNK = 0.42;
/** The share of it that's a healing potion (dropJunk's past its scrolls and rejuvenations). */
const HEALING_JUNK = JUNK - 0.1;

/** A barrel's junk by `roll` under JUNK: now and then a scroll or a rejuvenation, most often a healing potion. */
function dropJunk(world: World, x: number, y: number, roll: number) {
  if (roll < 0.06) spawnPickup(world, 'scroll', x, y, 0);
  else if (roll < 0.1) spawnPickup(world, 'rejuvenation', x, y, 0);
  else spawnPickup(world, 'potion', x, y, 0);
}

/** A barrel's or a container's gold: none in the Pit (HOR-8179), its potions and scrolls alone, its roll kept. */
function dropGold(world: World, x: number, y: number) {
  const value = 5 + Math.floor(simRandom() * 11);
  if (!pitTier(world)) spawnPickup(world, 'gold', x, y, value);
}

/**
 * D2's chests' treasure class (TreasureClassEx.txt "Act 1 Chest A" to "Act 5 (H) Chest C", every one alike here):
 * NoDrop 100, gold 15, Junk 15. Its Equip and Good are the breakables' item roll (combat.ts ITEM_CHANCE), as a barrel's.
 */
export const CONTAINER_TC = { noDrop: 100, gold: 15, junk: 15 };

/**
 * What one of D2's other containers leaves (HOR-1117: a casket, corpse, stash, log, jar...), by D2's chests' treasure
 * class with one pick (CONTAINER_TC): mostly nothing, else gold or a barrel's junk (a healing potion, now and then a
 * rejuvenation or a scroll).
 */
export function dropContainerLoot(world: World, x: number, y: number) {
  const { noDrop, gold, junk } = CONTAINER_TC;
  const roll = simRandom() * (noDrop + gold + junk);
  if (roll < gold) dropGold(world, x, y);
  else if (roll < gold + junk) dropJunk(world, x, y, simRandom() * JUNK);
}

/**
 * Where the hero stood at the last update, so a chest she blinked over is reached (HOR-930): Dragon Flight lands her by
 * a monster up to FLIGHT_RANGE ahead in one frame, Teleport a clear spot as far, and a chest on the way was passed over
 * as if she had never come near it.
 */
const lastSpot = new WeakMap<World, { x: number; y: number }>();
/** The longest move in one update that counts as passing over what lies on the way: past a blink's, short of a travel's. */
const MAX_SWEEP = 400;

/** How far (x, y) lies from the segment from `a` to `b`. */
function fromSegment(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }) {
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const length2 = sx * sx + sy * sy;
  const t = length2 ? Math.max(0, Math.min(1, ((x - a.x) * sx + (y - a.y) * sy) / length2)) : 0;
  return SimMath.hypot(x - (a.x + sx * t), y - (a.y + sy * t));
}

/** Pulls pickups in once the player is in range and applies them on touch. Returns the XP collected. */
export function updatePickups(world: World, dt: number) {
  const { player } = world;
  const was = lastSpot.get(world);
  const from = was && SimMath.hypot(player.x - was.x, player.y - was.y) <= MAX_SWEEP ? was : player;
  lastSpot.set(world, { x: player.x, y: player.y });
  // What was taken (or cleared from the floor) lets its drop animation go in a couple of seconds (HOR-1303).
  if (world.art.items && !(world.time - (lastLetGo.get(world) ?? -Infinity) < LET_GO_EVERY)) letGoDropArt(world);
  let xp = 0;
  for (const p of world.pickups) {
    if (p.dead) continue;
    // Nothing can be picked up while it's still in the air.
    if (p.flippy && !land(world, p, p.flippy, dt)) continue;
    // Nor while the act's end brings it to her pile (HOR-8004, pullEndPile): it lands on the floor, never in her bag.
    if (p.flight) {
      fly(world, p, p.flight, dt);
      continue;
    }
    // Nor once Tools of the Trade's run is won (HOR-8759): it ended as The Smith fell, its log with it (Game.ts craftWon),
    // so what she took under his portals no replay saw. Two magic drops still in the air as he fell, walked onto after,
    // came with the run's end and its replay refused an honest craft (a player, the beta, 28 Nov).
    if (world.craft?.won) continue;
    const dx = player.x - p.x;
    const dy = player.y - p.y;
    const d = SimMath.hypot(dx, dy) || 1;
    // Gear stays put until you walk over it, and stays on the floor if your inventory is full; what the hero dropped
    // stays until she has left it and comes back (HOR-213).
    if (p.item) {
      const reach = player.radius + ITEM_REACH;
      const clicked = world.reaching === p;
      // A click on it picks it up even where she dropped it, as D2's click does (HOR-998).
      if (clicked && d < reach) p.dropped = false;
      // What the LOOT FILTER hides lies where it fell (HOR-1641), walked over or clicked (HOR-9428: a stray click took
      // it into the bag): HIDE AND SELL's is the line for its gold. No press reaches for it
      // (Game.ts steer), but one on it before the filter hid it, over the run, lets go of it once she's there.
      if (p.loot === 'hide') {
        if (clicked && d < reach) world.reaching = null;
        continue;
      }
      // What it hides and sells (HOR-6683) is never taken into a cell: with no Charsi to sell to, it lies as HIDDEN's.
      if (p.loot === 'hidesell' && !world.sell) {
        if (clicked && d < reach) world.reaching = null;
        continue;
      }
      // What it sells goes to Charsi instead of a cell (AUTO SELL's sale, HOR-1265), clicked too, as AUTO SELL's did:
      // players who walk by clicking click the names on their path, and each went into the bag (HOR-2873). HIDE AND
      // SELL's the same, walked onto or clicked where it lies (HOR-6683).
      const sells = (p.loot === 'sell' || p.loot === 'hidesell') && !!world.sell;
      if (walkedOnto(p, d, reach) && (sells || world.carry(p.item))) {
        if (sells) world.sell!(p.item);
        if (clicked) world.reaching = null;
        remove(world, p);
        continue;
      }
      // No room for it: said once a step onto it, and at a click (dropGuard.ts).
      if (!p.dropped && stepOnFull(p, d, reach, clicked, world.tellFull ?? (() => true)) && clicked) world.reaching = null;
      // A key, organ or essence the act's end pulls (HOR-6887, pullActFloor) flies to her as its gold does, and is taken
      // as she reaches it, above; one with no room stops at her feet and lies there.
      if (p.magnet) {
        if (d < reach) p.magnet = false;
        else {
          const step = pullStep(d, dt);
          moveOnFloor(world, p, p.x + (dx / d) * step, p.y + (dy / d) * step);
        }
      }
      if (p.label && p.item.rarity === 'magic' && p.label.visible !== named(world, p, d)) {
        p.label.visible = named(world, p, d);
        restackLabels(world);
      }
      continue;
    }
    // A chest is an object on the ground, as in D2: it stays where it fell and opens when you walk onto it, or over it
    // in a blink (HOR-930).
    if (p.kind === 'chest') {
      if (p.value === BOON_CHEST) sparkBoonChest(world, p, dt);
      if (fromSegment(p.x, p.y, from, player) >= player.radius + CHEST_REACH) continue;
      if (world.reaching === p) world.reaching = null;
      collect(world, p);
      continue;
    }
    if (!p.magnet && d < player.pickupRadius) p.magnet = true;
    if (!p.magnet) continue;

    if (d < player.radius + 4) {
      xp += collect(world, p);
      continue;
    }
    const step = pullStep(d, dt);
    p.x += (dx / d) * step;
    p.y += (dy / d) * step;
    p.sprite.position.set(p.x, p.y);
  }
  settleLabels(world);
  return xp;
}

/**
 * A golden boon chest's sparks (HOR-8746; the owner: "the golden chest from d2 with sparks"): a gold glint now and then
 * over its lid, fading, as the treasure thief's coins glint along his trail. Looks only (cosmeticRandom).
 */
function sparkBoonChest(world: World, p: Pickup, dt: number) {
  p.spark = (p.spark ?? 0) - dt;
  if (p.spark > 0) return;
  p.spark = SPARK_EVERY;
  const x = p.x + (cosmeticRandom() - 0.5) * 26;
  const y = p.y - 8 - cosmeticRandom() * 22;
  const size = 3 + cosmeticRandom() * 3;
  flash(world, 0.5, x, y, (g) => g.star(0, 0, 4, size, size * 0.3).fill({ color: 0xfff0a0, alpha: 1 }), p.y + 1);
}

/** How far a pulled pickup `d` from the hero comes this tick: far-away gems pulled in by a Scroll of Telekinesis speed up so they arrive in about a second. */
const pullStep = (d: number, dt: number) => Math.min(d, Math.max(PICKUP_SPEED, d * 2.5) * dt);

/** Slack round a name or an item's look that a click still lands on, in world units (HOR-998). */
const CLICK_SLACK = 3;
/**
 * A fingertip's (HOR-2363): a finger covers some 16 px where a mouse points at one, and the mouse's 3 units, about 2 px
 * on a phone, left gear on the floor picked up only by a tap on its name. A tap that lands on no name and no look takes
 * the nearest gear or chest within TAP_REACH of it. Only a tap presses on touch (input.ts: a finger that moves steers),
 * so the stick never reaches for gear.
 */
const TAP_SLACK = 8;
const TAP_REACH = 20;

/**
 * The gear or chest on the floor a click or tap at (x, y) in the world lands on, or null (HOR-998): a name showing (the
 * floor's names never cover each other, floorLabels.ts, and are drawn over everything), else its own look, the nearest
 * when two lie together. In D2 a click on an item's name or on the item walks to it and picks it up, and one on a chest
 * walks to it and opens it (HOR-1070: a click on the chest's name, which floats over it, walked her to the name and
 * left her beside the chest, out of reach).
 */
export function floorItemAt(world: World, x: number, y: number, touch = TOUCH): Pickup | null {
  // Nothing once Tools of the Trade is won (HOR-8857): nothing can be taken then (updatePickups, HOR-8759), so loot is no
  // press's. It won the press over the portal it lay by (HOR-8738), and the hero walked to a drop she couldn't take
  // while the blue portal never went through: four reports of a hero stuck under The Smith's portals.
  if (world.craft?.won) return null;
  const slack = touch ? TAP_SLACK : CLICK_SLACK;
  // A chest's name shows from the moment it falls (nameChest); gear's once it lands.
  // Never what the LOOT FILTER hides (HOR-9428): no click takes it, so a press on its look is a walk there.
  const live = world.pickups.filter((p) => !p.dead && (p.item ? !p.flippy && p.loot !== 'hide' : p.kind === 'chest'));
  const named = live.find(({ label }) => {
    if (!label?.visible) return false;
    const halfW = label.width / 2 + slack;
    return Math.abs(x - label.x) <= halfW && y <= label.y + slack && y >= label.y - label.height - slack;
  });
  if (named) return named;
  let best: Pickup | null = null;
  let bestD = Infinity;
  for (const p of live) {
    const { sprite } = p;
    const left = p.x - sprite.width * sprite.anchor.x - slack;
    const bottom = p.y + sprite.height * (1 - sprite.anchor.y) + slack;
    // Gear's look's top is where its name rests (layItem: the drop's `restTop`, moved with it), never its sprite's: a
    // landed item's sprite is its drop's last frame, as tall as the whole tumble (a Wyrm's Amulet 35 × 165), its look
    // the piece at its foot. Its box reached 163 over where it lay, and one under a portal took the clicks on its gate
    // (HOR-8967: only a click above the portal went through). A chest's is its sprite's.
    const spriteTop = p.y - sprite.height * sprite.anchor.y;
    const top = (p.item && Number.isFinite(p.labelY) ? Math.max(spriteTop, p.labelY + 2) : spriteTop) - slack;
    if (x < left || x > left + sprite.width + 2 * slack || y < top || y > bottom) continue;
    const d = SimMath.hypot(x - p.x, y - p.y);
    if (d < bestD) [best, bestD] = [p, d];
  }
  if (best || !touch) return best;
  // Never what the LOOT FILTER hides (HOR-1641) or hides and sells (HOR-6683): only a tap on where it lies takes that.
  for (const p of live) {
    if (unnamed(p.loot)) continue;
    const d = SimMath.hypot(x - p.x, (y - p.y) * FLOOR_Y);
    if (d <= TAP_REACH && d < bestD) [best, bestD] = [p, d];
  }
  return best;
}

/**
 * Scenery laid after a chest or gear fell can stand on it (HOR-1070): a cell coming into the laid window as she walks
 * up, or the next area's pieces as its border closes in. It was placed clear of what was laid then (addPickup); what
 * lies near the newly laid `blocks` is moved again to where she can walk onto it, or it stayed shut under a boulder
 * until the next area took the boulder away.
 */
export function resettleFloor(world: World, blocks: readonly { x: number; y: number; block: number }[]) {
  if (blocks.length === 0 || !world.clearOfProps) return;
  for (const p of world.pickups) {
    if (p.dead || (p.kind !== 'chest' && !p.item)) continue;
    if (!blocks.some((b) => SimMath.hypot(p.x - b.x, (p.y - b.y) * FLOOR_Y) < b.block + RESETTLE_NEAR)) continue;
    const spot = world.clearOfProps(p.x, p.y, DROP_ROOM, world.player);
    if (spot.x !== p.x || spot.y !== p.y) moveOnFloor(world, p, spot.x, spot.y);
  }
}

/** Moves what lies on the floor to (x, y), its name with it. */
function moveOnFloor(world: World, p: Pickup, x: number, y: number) {
  p.labelY += y - p.y;
  p.x = x;
  p.y = y;
  p.sprite.position.set(x, y);
  // A chest sorts with the units by its feet (spawnPickup).
  if (p.kind === 'chest') p.sprite.zIndex = y;
  if (p.label) {
    p.label.position.set(x, p.labelY);
    restackLabels(world);
  }
}

/**
 * Gear the hero dropped with the character screen open, which holds the run (HOR-213), falls as it would in play: only
 * the drop animations go on; with `droppedOnly`, only what she dropped herself (HOR-7086: what a held screen lands never
 * moves what plays).
 */
export function landItems(world: World, dt: number, droppedOnly = false) {
  for (const p of world.pickups) if (!p.dead && p.item && p.flippy && (!droppedOnly || p.discarded)) land(world, p, p.flippy, dt);
  settleLabels(world);
}

/**
 * Between acts, the fallen act's gems, gold and chests come along rather than being left behind (HOR-132): the gems'
 * experience, the gold, and the chests, which open once the next act is in. The rest stays behind with the act, as D2
 * leaves it on the ground: its gear (HOR-1238: the portal waits for her, so she picks up what she wants before she walks
 * in, and the act's leavings don't fill her bag), potions, scrolls and what she dropped herself (HOR-213). Until then,
 * what lies on the floor stays where it fell however far the hero goes (HOR-226). Into Tristram or the Secret Cow Level
 * (`sideTrip`, HOR-4733) she comes back to the same act, so the rest is set aside rather than lost (parked) and lies
 * where it fell again as she comes back (unparkFloor), as D2 keeps a level and what's on it for the game. Returns the
 * gems' XP and the chests to open (true for an act boss's); the caller compacts the list.
 */
export function sweepFloor(world: World, sideTrip = false) {
  const { player } = world;
  // The act's end pile is done with the act (its pieces left behind or swept up).
  endPiles.delete(world);
  let xp = 0;
  const chests: boolean[] = [];
  let boonChests = 0;
  const parked: Pickup[] = [];
  for (const p of world.pickups) {
    if (p.dead) continue;
    if (p.kind === 'xp') {
      xp += p.value;
      world.gemCount--;
    } else if (p.kind === 'gold') world.gold += p.value * (player.goldGain + runPay(world).gold);
    else if (isBoonChest(p)) boonChests++;
    else if (p.kind === 'chest') chests.push(p.value > 0);
    else if (sideTrip) {
      parked.push(p);
      continue;
    }
    remove(world, p);
  }
  if (parked.length > 0) park(world, parked);
  letGoDropArt(world);
  return { xp, chests, boonChests };
}

/** What lay on an act's floor while the hero is in Tristram or the Cow Level (HOR-4733), by world: off the stage. */
const parkedFloor = new WeakMap<World, Pickup[]>();

/** `parked` off the floor, its looks and names off the stage (the side area is laid where they lie), kept whole. */
function park(world: World, parked: Pickup[]) {
  const set = new Set(parked);
  for (let i = world.pickups.length - 1; i >= 0; i--) if (set.has(world.pickups[i])) world.pickups.splice(i, 1);
  for (const p of parked) {
    p.sprite.removeFromParent();
    p.label?.removeFromParent();
    if (world.reaching === p) world.reaching = null;
  }
  parkedFloor.set(world, [...(parkedFloor.get(world) ?? []), ...parked]);
  restackLabels(world);
}

/** Back from Tristram or the Cow Level (HOR-4733): what lay on the act's floor lies where it fell again. */
export function unparkFloor(world: World) {
  const parked = parkedFloor.get(world);
  if (!parked) return;
  parkedFloor.delete(world);
  for (const p of parked) {
    world.layer.addChild(p.sprite);
    if (p.label) (world.labels ?? world.layer).addChild(p.label);
    world.pickups.push(p);
  }
  restackLabels(world);
}

/** Plays a drop animation; true once the item lies on the floor. */
function land(world: World, p: Pickup, flippy: NonNullable<Pickup['flippy']>, dt: number) {
  flippy.time += dt;
  p.sprite.texture = animFrame(flippy.anim, flippy.direction, flippy.time, FLIPPY_FPS, false);
  if (flippy.time * FLIPPY_FPS < (flippy.frames ?? flippy.anim.framesPerDirection)) return false;
  p.flippy = null;
  if (p.label && !unnamed(p.loot)) {
    p.label.visible = true;
    restackLabels(world);
  }
  return true;
}

function remove(world: World, p: Pickup) {
  p.dead = true;
  p.sprite.destroy();
  if (p.label?.visible) restackLabels(world);
  p.label?.destroy();
}

function collect(world: World, p: Pickup) {
  remove(world, p);
  const { player } = world;
  if (p.kind === 'potion' || p.kind === 'rejuvenation' || p.kind === 'mana') {
    // At full life it goes into the belt for later (HOR-142), with D2's sound of a potion put away; else it's drunk. A
    // mana potion at a full shield (HOR-5265).
    if (beltTakes(world, p.kind) && stow(world.belt!, p.kind)) play('drop.potion');
    else drink(world, p.kind);
    return 0;
  }
  play(`pickup.${p.kind}`);
  switch (p.kind) {
    case 'xp':
      world.gemCount--;
      return p.value;
    case 'gold':
      // A Terror tier's affixes add their gold (HOR-549).
      world.gold += p.value * (player.goldGain + runPay(world).gold);
      break;
    case 'scroll':
      pullGems(world);
      break;
    case 'chest':
      world.events.push(p.value === BOON_CHEST ? { type: 'boonChest' } : { type: 'chest', actBoss: p.value > 0 });
      leaveOpen(world, p);
      break;
    case 'item':
      break;
  }
  return 0;
}

/**
 * Every experience gem on the floor comes to the hero from wherever it lies, the farthest in about a second
 * (updatePickups): a Scroll of Telekinesis's pull. The act's end pulls its gold too (pullActFloor).
 */
export function pullGems(world: World) {
  for (const p of world.pickups) if (p.kind === 'xp' && !p.dead) p.magnet = true;
}

/**
 * The act's end, once its portal opens (HOR-911, HOR-835): its gems and its gold come to the hero from wherever they
 * lie, so a hero with little pickup radius isn't left running the field for them; its keys, organs and essences too
 * (endLoot, HOR-6887). Other gear stays where it fell, as D2's does, and the way through the portal leaves it there
 * (sweepFloor, HOR-1238).
 */
export function pullActFloor(world: World) {
  for (const p of world.pickups) {
    if (p.dead) continue;
    if (p.kind === 'xp' || p.kind === 'gold') p.magnet = true;
    // Once (HOR-6887): one with no room stops where it reached her, rather than following her about the field.
    else if (endLoot(p) && !p.pulled) p.magnet = p.pulled = true;
  }
}

/** Px between two spots of the act's end pile across the screen (HOR-8004): a walk onto gear's reach (12 + ITEM_REACH). */
export const PILE_ACROSS = 44;
/** And between its rows down the screen, every other row half a step along: most gear's look is 40 across, under 28 high. */
export const PILE_DOWN = 28;
/** How far past her walk-onto reach the pile's nearest spot lies (HOR-8004), so she takes none as it lands where she stands. */
const PILE_CLEAR = 8;
/** Gear and chests already this near her stay where they lie (HOR-8004): the pile is for what she'd walk the map for. */
export const PILE_NEAR = 96;
/**
 * The pile's rows above and below her, and spots either side of her: the nearest 357 (rows ±10, columns ±8, HOR-8004)
 * fill first, and past them further pieces still come to spots further out, up to 81 rows × 65 columns (5,265 spots),
 * 1,120 px up and down and 1,408 px across round where she stood.
 */
const PILE_ROWS = 40;
const PILE_COLS = 32;
/** The pile's spots round the hero, nearest first (by the squared distance, whole numbers, so in the same order everywhere). */
const PILE_OFFSETS: readonly { x: number; y: number; d2: number }[] = (() => {
  const spots: { x: number; y: number; d2: number }[] = [];
  for (let row = -PILE_ROWS; row <= PILE_ROWS; row++) {
    for (let col = -PILE_COLS; col <= PILE_COLS; col++) {
      const x = col * PILE_ACROSS + (row & 1 ? PILE_ACROSS / 2 : 0);
      const y = row * PILE_DOWN;
      spots.push({ x, y, d2: x * x + y * y });
    }
  }
  return spots.sort((a, b) => a.d2 - b.d2);
})();

/**
 * The act's end's pile in a world while its portal waits: where the hero stood as it opened (its spots are laid round
 * there, however she moves after), which piece it sent to which spot (so one that leaves the floor frees its spot), the
 * offsets a piece has freed, nearest first, and the next offset it has not yet tried. Never saved or hashed: both sides
 * make it again from what plays.
 */
interface EndPileState {
  hx: number;
  hy: number;
  spots: Map<Pickup, number>;
  freed: number[];
  next: number;
}
const endPiles = new WeakMap<World, EndPileState>();

/**
 * AUTO OPEN CHESTS (openChests.ts, the owner, 31 Dec): every unopened chest on the floor, an act boss's and an elite's,
 * opens at once as walking onto it would (`collect`), queued as a chest the hero opened (Game.ts pendingChests), so its
 * level-ups, evolution or gold come without walking to it and it takes no pile spot. The Siege's golden boon chest stays
 * (BOON_CHEST), as do nothing's in Tools of the Trade's won run (HOR-8942). Nearest the hero first, nothing random drawn;
 * returns how many opened.
 */
export function openEndChests(world: World): number {
  if (world.craft?.won) return 0;
  const { player } = world;
  const chests = world.pickups
    .map((p, i) => ({ p, i, d2: (p.x - player.x) ** 2 + (p.y - player.y) ** 2 }))
    .filter(({ p }) => !p.dead && !p.flight && p.kind === 'chest' && !isBoonChest(p))
    .sort((a, b) => a.d2 - b.d2 || a.i - b.i);
  for (const { p } of chests) {
    if (world.reaching === p) world.reaching = null;
    collect(world, p);
  }
  return chests.length;
}

const NO_KEEP_OFF = () => false;

/**
 * The act's end, once its portal opens (HOR-8004, the owner, 15 Nov: "pull all chest and item closer to the player"):
 * every piece of gear on the floor and every unopened chest flies to a spot round the hero, as its gold flies to her
 * (pullStep), and lands there, still on the floor: she picks each up herself, as in D2 (the owner, 29 Oct). The spots
 * are rows round her a walk-onto reach apart, nearest first, past her own reach, on open ground she can walk to
 * (World.clearOfProps), clear of the floor's other things and of `keepOff` (the portal's gate, HOR-3782, and who stands
 * by it); past the first 357 spots, further pieces come to spots further out (PILE_ROWS, PILE_COLS). Not what she
 * dropped herself (`discarded`), what the LOOT FILTER hides, the keys, organs and essences pullActFloor brings to her
 * hands, nor what lies within PILE_NEAR of her already. As its pieces leave the floor — picked up, or sold by the
 * filter's SELL rule — their spots are free for the next pieces out there (refillEndPile). Nothing is picked up, opened
 * or sold, and nothing random is drawn, so a replay pulls the same. Returns how many it moved; none for Tools of the
 * Trade's won run.
 */
export function pullEndPile(world: World, keepOff: (x: number, y: number) => boolean = NO_KEEP_OFF) {
  // Tools of the Trade's won run takes no gear (HOR-8942: takeEndGear took what fits as he fell, updatePickups takes no
  // more): what's left stays where it lies, not piled round her out of reach.
  if (world.craft?.won) return 0;
  const { player } = world;
  endPiles.set(world, { hx: player.x, hy: player.y, spots: new Map(), freed: [], next: 0 });
  return refillEndPile(world, keepOff);
}

/**
 * The act's end's pile filled, and filled again as its pieces leave the floor: a piece picked up or sold frees its spot
 * (or a blocker's spot, past what the first pass skipped), and the next of the act's gear or chests still lying out of
 * the pile flies into the nearest free spot, or a further one when none's free. The spot checks are pullEndPile's;
 * called each tick the portal waits (Game.ts). Nothing for a world with no pile, or Tools of the Trade's won run; returns
 * how many it moved.
 */
export function refillEndPile(world: World, keepOff: (x: number, y: number) => boolean = NO_KEEP_OFF): number {
  const state = endPiles.get(world);
  if (!state || world.craft?.won) return 0;
  // A piece that has left the floor frees its spot, nearest first among the spots freed.
  for (const [p, i] of state.spots) {
    if (!p.dead) continue;
    state.spots.delete(p);
    state.freed.push(i);
  }
  if (state.freed.length > 1) state.freed.sort((a, b) => a - b);
  const { player } = world;
  const comes = (p: Pickup) => !p.dead && !p.flight && (p.kind === 'chest' || (!!p.item && !p.discarded && !unnamed(p.loot) && !endLoot(p)));
  const away = (p: Pickup) => (p.x - player.x) ** 2 + (p.y - player.y) ** 2;
  const movers = world.pickups
    .map((p, i) => ({ p, i, d2: away(p) }))
    .filter(({ p, d2 }) => !state.spots.has(p) && comes(p) && (d2 > PILE_NEAR * PILE_NEAR || keepOff(p.x, p.y)))
    .sort((a, b) => a.d2 - b.d2 || a.i - b.i)
    .map(({ p }) => p);
  if (movers.length === 0) return 0;
  // What a spot must keep clear of: everything else lying on the floor (gems fold away, gold and keys fly to her), and
  // each spot taken.
  const moving = new Set(movers);
  const taken = world.pickups.filter((p) => !p.dead && !moving.has(p) && p.kind !== 'xp' && !p.magnet).map((p) => p.flight ?? { x: p.x, y: p.y });
  // Apart as two of the pile's own spots are: half a step along, or a row down.
  const free = (x: number, y: number) => taken.every((t) => Math.abs(t.x - x) >= PILE_ACROSS / 2 || Math.abs(t.y - y) >= PILE_DOWN);
  const clear = (player.radius + ITEM_REACH + PILE_CLEAR) ** 2;
  let moved = 0;
  for (const p of movers) {
    let spot: { x: number; y: number } | null = null;
    // A spot a piece freed comes first, nearest first; then further spots the pile has not yet tried (one passed over
    // stays passed over, so one walk through them).
    while (!spot && state.freed.length > 0) {
      const i = state.freed.shift()!;
      const at = PILE_OFFSETS[i];
      const x = state.hx + at.x;
      const y = state.hy + at.y;
      if (at.d2 < clear || keepOff(x, y) || !free(x, y)) continue;
      const open = world.clearOfProps?.(x, y, DROP_ROOM, player);
      if (open && (open.x !== x || open.y !== y)) continue;
      spot = { x, y };
      state.spots.set(p, i);
    }
    while (!spot && state.next < PILE_OFFSETS.length) {
      const i = state.next++;
      const at = PILE_OFFSETS[i];
      if (at.d2 < clear) continue;
      const x = state.hx + at.x;
      const y = state.hy + at.y;
      if (keepOff(x, y) || !free(x, y)) continue;
      const open = world.clearOfProps?.(x, y, DROP_ROOM, player);
      if (open && (open.x !== x || open.y !== y)) continue;
      spot = { x, y };
      state.spots.set(p, i);
    }
    if (!spot) break;
    taken.push(spot);
    p.flight = { x: spot.x, y: spot.y, named: !!p.label?.visible };
    if (p.label?.visible) {
      p.label.visible = false;
      restackLabels(world);
    }
    if (world.reaching === p) world.reaching = null;
    moved++;
  }
  return moved;
}

/** One tick of a piece's flight to the act's end pile (pullEndPile), at its gold's pace; landed, its name shows again. */
function fly(world: World, p: Pickup, flight: NonNullable<Pickup['flight']>, dt: number) {
  const dx = flight.x - p.x;
  const dy = flight.y - p.y;
  const d = SimMath.hypot(dx, dy);
  const step = pullStep(d, dt);
  if (step >= d) {
    p.flight = undefined;
    moveOnFloor(world, p, flight.x, flight.y);
    if (p.label && flight.named) {
      p.label.visible = true;
      restackLabels(world);
    }
    return;
  }
  const sx = (dx / d) * step;
  const sy = (dy / d) * step;
  p.x += sx;
  p.y += sy;
  p.labelY += sy;
  p.sprite.position.set(p.x, p.y);
  if (p.kind === 'chest') p.sprite.zIndex = p.y;
}

/**
 * What the act's end brings to the hero besides its gems and gold (HOR-6887, the owner, 13 Nov: "after end run, pull
 * all gold, keys and essences"): Pandemonium's keys and organs, and every essence, the consumables a player walked past
 * and lost with the act. Not what the hero dropped herself, and no other gear.
 */
export const endLoot = (p: Pickup) => !!p.item && !p.discarded && (isEssence(p.item) || pandemoniumCode(p.item) !== null);

/**
 * The run leaving an act it cleared (HOR-6887): the keys, organs and essences still on its floor, wherever they lie or
 * still in the air, are picked up as a walk onto them would (World.carry), as the floor's gold is taken (sweepFloor,
 * ending.ts gatherFloor). One with no room stays where it lies.
 */
export function takeEndLoot(world: World) {
  for (const p of world.pickups) {
    if (p.dead || !endLoot(p) || !world.carry(p.item!)) continue;
    if (world.reaching === p) world.reaching = null;
    remove(world, p);
  }
}

/**
 * Tools of the Trade's end (HOR-8942, a player on Discord, 1 Dec: a Barbarian's Find Item fills the River of Flame with gear
 * "that can not be collected once the smith is killed"): the run ends as The Smith falls and nothing is picked up after
 * it (updatePickups, HOR-8759), so the gear still on its floor, wherever it lies or still in the air, is taken as that
 * fall's own tick goes, as takeEndLoot takes the essences: the log is open still, so a replay takes the same. Each as a
 * walk onto it would have it (the LOOT FILTER's: what it sells is sold, what it hides stays, never what the hero dropped
 * herself), into the hero's bag; what doesn't fit stays where it lies and goes with the floor. A full bag costs the
 * crafted item no room: it goes to the stash (saveActions.ts craftClaim).
 */
export function takeEndGear(world: World) {
  for (const p of world.pickups) {
    if (p.dead || !p.item || p.discarded || endLoot(p)) continue;
    // What the filter hides lies where it fell, and hides and sells only where there is a Charsi to sell to (updatePickups).
    if (p.loot === 'hide' || (p.loot === 'hidesell' && !world.sell)) continue;
    const sells = (p.loot === 'sell' || p.loot === 'hidesell') && !!world.sell;
    if (sells) world.sell!(p.item);
    else if (!world.carry(p.item)) continue;
    if (world.reaching === p) world.reaching = null;
    remove(world, p);
  }
}

/**
 * Whether a potion of `kind` walked onto now goes into the belt: at full life, or a mana potion at full mana (HOR-5265:
 * her shield's pool, or none yet, which is full), with a belt, unless a Terror tier's No Potions in the Belt (HOR-548)
 * has it drunk as it's walked onto.
 */
export function beltTakes(world: World, kind: BeltPotion = 'potion') {
  if (world.terror && beltShut(world.terror.affixes)) return false;
  if (!world.belt) return false;
  if (kind === 'mana') return [world.mana, world.shield].every((pool) => !pool || pool.mana >= pool.max);
  return world.player.life >= world.player.maxLife;
}

/**
 * Drinks a potion, picked up or from the belt, with D2's drinking sound: a healing one heals the act's potion's D2 points
 * (HOR-894) by D2's share for her class, at LIFE_SCALE (POTION_LIFE, HOR-2869: it healed D2's points against a life
 * pool at twice D2's, a half to a quarter of D2's share), more with Charsi's Potion Healing (HOR-1269); her mercenary
 * drinks a hireling's share, D2's double, of his own life's scale (HOR-1680); a Terror tier's Healing -40% heals less
 * (HOR-548). A rejuvenation gives both all their life, and her all her mana as D2's does (HOR-4346: Energy Shield's). Akara's Healing Potion (HOR-3298) heals as a found one, by the
 * run's difficulty's grade (boughtHealing) rather than the act's; her Antidote and Thawing Potions heal nothing and put
 * their state on the hero alone (potionStates.ts).
 */
export function drink(world: World, kind: BeltPotion) {
  const { player } = world;
  play(`pickup.${kind === 'rejuvenation' ? 'rejuvenation' : 'potion'}`);
  if (isResistPotion(kind)) return drinkResistPotion(world, kind);
  if (kind === 'mana') return drinkMana(world);
  // Tools of the Trade's -% Healing too (HOR-8111).
  const share = healShare(world.terror?.affixes ?? []) * craftHealing(world);
  const grade = kind === 'healing' ? boughtHealing(world.difficulty) : healingPotion(world.difficulty, world.act);
  const points = grade.life * (1 + (player.potionHealing ?? 0) / 100) * share;
  const heal = kind === 'rejuvenation' ? player.maxLife * share : points * POTION_LIFE[player.cls] * LIFE_SCALE;
  player.life = Math.min(player.maxLife, player.life + heal);
  if (kind === 'rejuvenation') refillMana(world, share);
  // Her mercenary drinks too, as D2's Shift-drink feeds him: a hireling's D2 share at his body's scale of hireling.txt's
  // life, never less than the share of his life she drank before HOR-2869 (her potion's points over her life).
  const merc = world.merc?.standing ? world.merc.player : null;
  if (!merc) return;
  const his = kind === 'rejuvenation' ? merc.maxLife * share : Math.max(points * HIRELING_POTION_LIFE * (merc.lifeScale ?? LIFE_SCALE), (points / player.maxLife) * merc.maxLife);
  merc.life = Math.min(merc.maxLife, merc.life + his);
}

/** The mana potion found where she is (belt.ts manaPotion, HOR-5265), its D2 mana by her class's share (POTION_MANA). */
export function manaPotionFor(world: Pick<World, 'difficulty' | 'act' | 'player'>) {
  const grade = manaPotion(world.difficulty, world.act);
  return { name: grade.name, mana: grade.mana * POTION_MANA[world.player.cls] };
}

/**
 * A mana potion (HOR-5265): its D2 mana by her class's share into the pools her mana fills (refillMana's): her Energy
 * Shield's, and ?mana's. A shield that hasn't taken a hit yet is full already. Not a heal: the Healing -40% affix and
 * Charsi's Potion Healing leave it be.
 */
function drinkMana(world: World) {
  const { mana } = manaPotionFor(world);
  for (const pool of [world.mana, world.shield]) if (pool) pool.mana = Math.min(pool.max, pool.mana + mana);
}

/**
 * Her mana refilled by `share` of its maximum, as D2's Refilling shrine and Full Rejuvenation Potion fill the blue
 * globe (HOR-3743, HOR-4346: they gave life alone): the pools that draw on it here, Energy Shield's (World.shield) and
 * ?mana's (World.mana). A shield that hasn't taken a hit yet has no pool, and is full when it first does.
 */
export function refillMana(world: Pick<World, 'mana' | 'shield'>, share = 1) {
  for (const pool of [world.mana, world.shield]) if (pool) pool.mana = Math.min(pool.max, pool.mana + pool.max * share);
}

/** An opened chest stays on the floor a moment before fading, like a corpse, still sorted with the units. */
function leaveOpen(world: World, p: Pickup) {
  const chest = chestArt(world, p.value);
  const anim = chest?.OP ?? chest?.ON;
  if (!anim) return;
  const sprite = new Sprite(anim.frames[0][0]);
  sprite.anchor.set(anim.anchorX, anim.anchorY);
  sprite.position.set(p.x, p.y);
  sprite.zIndex = p.y;
  world.layer.addChild(sprite);
  world.corpses.push({ anim, direction: 0, time: 0, dead: false, sprite });
}
