import { craftLoot } from './craftRun.ts';
import { sumState } from './checksum.ts';
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { cursedResist } from './playerAfflictions.ts';
import { TERROR_CAPS, terrorCaps } from './terrorCaps.ts';
import { PROBE, probeDealt, probeKill, probeResisted, probeTaken, takenFrom } from './balanceProbe.ts';
import { meterDealt } from './damageMeter.ts';
import { play } from './audio.ts';
import { rumble } from './gamepad.ts';
import { DEBUG, MAX_RADIUS } from './config.ts';
import { CASTER_RATE_CLASSES, d2Average, GEAR_CASTERS } from './classes/d2Damage.ts';
import { chillLength, DIFFICULTY, type Difficulty } from './difficulty.ts';
import { spawnCorpse, spawnMissile } from './effects.ts';
import { bleed, burn, deathEffect, hitClassOf, hitOverlay, shatter, shatters } from './cosmetics.ts';
import { crushing } from './damageMeter.ts';
import { addRemains, monsterSound, staggerEnemy } from './enemies.ts';
import { ELITE_LEVELS, eliteLevels, killExperience, monsterLevel } from './experience.ts';
import { rollProcs } from './gearHooks.ts';
import { gainMana, manaFuel } from './overdrive.ts';
import { blockFactor } from './itemStats.ts';
import { actBossItemLevel, actBossTreasureLevel, bossPicks, heldBonus, MAX_DAMAGE_REDUCTION, newId, type DropOptions } from './items.ts';
import { pitPile } from '../leaderboard/find.ts';
import { keyChance, keyCount, keyDrops, pandemoniumItem } from './pandemonium.ts';
import { DAMAGE_PER_D2, monsterType } from './bestiary.ts';
import { timedAnim } from './timings.ts';
import { LIFE_SCALE } from './life.ts';
import { convicted } from './monsterAuras.ts';
import { noteHit, struckBy, striker } from './deathCause.ts';
import { fireMissile } from './monsterMissiles.ts';
import { BOON_CHEST, BOON_CHEST_CHANCE, dropContainerLoot, dropEssence, dropItem, dropTerrorEssences, dropLoot, dropPotion, layItem, MAX_ITEM_LEVEL, spawnGem, spawnPickup } from './pickups.ts';
import { PIT_KEY_SHARE, pitTier } from './pit.ts';
import { rollCodex } from './codexDrop.ts';
import { dropSpot } from './dropSpots.ts';
import { noteNaN } from './finite.ts';
import { dropFind } from './dropFind.ts';
import { codexItem } from './questItems.ts';
import { TERROR_FROM, tierBossLevel, tierItemLevel } from './terror.ts';
import { payThief, thiefTakes } from './thief.ts';
import { INFERNAL_KEYS, INFERNAL_SHARE, runPay, SIEGE_ELITE_SHARE } from './terrorAffixes.ts';
import { actingMod, areaRadius, modOf } from './skillMods.ts';
import { dealsWeaponBlows, noteWeaponRead } from './weaponBlows.ts';
import type { Blow, Dealt, Element, Enemy, Lowering, Player, World } from './types.ts';

const HIT_FLASH = 0.08;
const D2_FPS = 25;
/**
 * Lightning Enchanted lets out this many charged bolts when hit, at most this often, as D2's (HOR-1342): D2MOO
 * MonsterUnique.cpp CastLightUniqueMissile fires 8 lightunique, 2 at each of 4 spots around it, and none again within
 * 10 frames of its last burst (dwDurielFlag). They were 5 every 0.6 s. Only a hit sets them off, never a ground's tick
 * (groundTick, HOR-4167).
 */
export const ENCHANTED_BOLTS = 8;
export const ENCHANTED_BOLT_REST = 10 / D2_FPS;
/** Fire Enchanted's death blast reaches this far; Cold Enchanted's frost nova throws this many shards. */
const FIRE_BLAST_RADIUS = 70;
const FROST_NOVA_SHARDS = 16;
const lastBolts = new WeakMap<Enemy, number>();
/** The mods that burst (enchantedBursts): Fire's blast, Lightning's bolts, Cold's nova. */
export const BURST_MODS: readonly string[] = ['fire', 'lightning', 'cold'];
/** missiles.txt lightunique, Lightning Enchanted's charged bolt: lightning 1, 2 more a level, HitShift 8. */
const LIGHT_UNIQUE = d2Average(1, [2, 2, 2, 2, 2], 1, [2, 2, 2, 2, 2], 8);
/** missiles.txt coldunique, Cold Enchanted's nova: cold 6-8, then 4, 5, 6, 8 and 10 more a level, HitShift 8. */
const COLD_UNIQUE = d2Average(6, [4, 5, 6, 8, 10], 8, [4, 5, 6, 8, 10], 8);
/**
 * Fire Enchanted's blast, of its corpseBlast share of its life (difficulty.ts): D2 rolls 60-100% of it (this is the
 * mean) and deals it in 64ths, so a quarter of it, as physical damage and again as fire.
 */
const BLAST_SHARE = 0.8 / 4;
/**
 * A burst's D2 point against her life (HOR-1241's decision, option 2): LIFE_SCALE over the horde's DAMAGE_PER_D2, so a
 * burst takes D2's share of her life. At a D2 point's full 3 a super unique lifted to her level + 5 (enemies.ts
 * meetHerLevel) one-shot continued Nightmare heroes of 700-1,000 life with a single nova shard of 620-1,118 cold.
 */
const BURST_SCALE = LIFE_SCALE / DAMAGE_PER_D2;

/**
 * A D2 trickle of magic and rare gear between the act bosses (HOR-155), never white: a super unique drops an item half
 * the time, a champion a third of the time, and the horde now and then gives up one. Act bosses drop two rares or
 * better. Barrels and urns hold an item now and then, as D2's do. A run sees about fifty super uniques and forty
 * champions, far more than a D2 game, so each drops less than D2's would: a build that fells most of them finds fifteen
 * to twenty magic items and half a dozen rares a run besides the act bosses'.
 */
const ITEM_CHANCE = { normal: 0.03, breakable: 0.01, champion: 1 / 3, boss: 0.5 };
/**
 * The horde drops at most one item this often. A Survivors run kills ten to fifty times what a D2 game does, so a pure
 * per-kill roll would bury a strong build's floor (and inventory) in blue: past a modest kill rate the horde's items
 * come about one every three minutes, however fast it dies, and a slow build still finds them kill by kill.
 */
const NORMAL_ITEM_GAP = 180;

/**
 * The share of D2's chance an elite's item keeps (HOR-961, HOR-993). The field brings its champion and unique packs in
 * proportion to its monsters (HOR-455, elitePacks.ts), and at a normal player's pace that's more a minute than a D2
 * area gives a player: measured on 19 Oct (the harness's god-mode heroes), Normal 1.7 packs a minute against D2's 0.34
 * (levels.txt's MonU over the three minutes a D2 area takes), Nightmare 2.8 against 1.5, Hell 3.0 against 2.6. So each
 * carries a share of its drop, and a run finds 20261018.8's loot, which no player called a flood. Past a normal pace
 * the packs come by D2's farming curve (elitePacks.ts pacePay), so a faster hero finds more but not by its kills alone.
 * What an item is, D2's itemratio.txt decides (items.ts rollQuality, HOR-973).
 */
export const ELITE_ITEM_SHARE: Record<Difficulty, number> = { normal: 0.4, nightmare: 0.7, hell: 0.75 };
/**
 * A Terror tier's share of Hell's (HOR-972): its field sends denser packs than Hell's (4.2 a minute at a normal pace),
 * and at Hell's 16 items an 8-minute tier "still feels a lot" (the user, 19 Oct): 10-12 a tier at this, two of them its
 * act boss's. It covers its champions', its uniques' (named or not) and the horde's (a gap 1 / this as long); a tier
 * pays in quality instead, as D2R's Terror Zones do: its Magic Find and item level, and its NoDrop in gold.
 */
export const TERROR_ELITE_SHARE = 0.4;
/** A Terror tier's share of Hell's item chances: TERROR_ELITE_SHARE, +2% a tier (terrorAffixes.ts tierPay, HOR-5245); 1 elsewhere. */
// The Siege's at SIEGE_ELITE_SHARE, The Infernal Siege's times INFERNAL_SHARE (HOR-8155, terrorAffixes.ts).
const terrorShare = (world: World) => (world.terror ? (world.siege ? SIEGE_ELITE_SHARE * (world.siege.infernal ? INFERNAL_SHARE : 1) : TERROR_ELITE_SHARE) * runPay(world).items : 1);
/** The share of D2's chance an elite's item keeps where `world` plays (ELITE_ITEM_SHARE, terrorShare). */
const eliteShare = (world: World) => ELITE_ITEM_SHARE[world.difficulty] * terrorShare(world);

/** When the horde last dropped an item, per run. */
const lastNormalItem = new WeakMap<World, number>();

/**
 * D2's chance of a magic item grows with the monster's level (itemratio.txt: 1 in Magic - mlvl / MagicDivisor, 34 and
 * 3, over the item's own level): Baal's minions give up more blue than the Blood Moor's Fallen. Floored as D2's
 * MagicMin keeps it from running away; the level is the Normal monster's (monsterLevel), so it reads alike on every
 * difficulty.
 */
const magicLevelBoost = (level: number) => 34 / Math.max(14, 34 - level / 3);

/**
 * How much likelier a unique is from each kind of kill: D2's treasure classes' Unique column U, as the 1024 / (1024 - U)
 * it multiplies the chance by (items.ts tcQuality takes it back to U for D2's quality roll, HOR-973). Champions' items
 * (Act 1 Citem A, 800); the act bosses' first drop is their quest drop (Andarielq, 995) and the second their ordinary
 * one (Andariel, 983). Super uniques run 800 to 900 in D2; ours drop at most one item where D2's drop four or five, so
 * they keep a little more (8, a column of 896).
 */
const UNIQUE_BOOST = { champion: 1024 / (1024 - 800), boss: 8, actBossQuest: 1024 / (1024 - 995), actBoss: 1024 / (1024 - 983) };
/**
 * How much likelier a rare is, by the treasure classes' Rare column the same way: champions' Citem (800), and super
 * uniques at the low end of theirs (800 to 900), as a strong build fells twenty or thirty of them a run. The horde's 3
 * (a column of 683) is this game's, from its flat chances before HOR-973: with D2's quality roll its items are about
 * one rare in 23 on Hell, and an elite's about one in 13 (tools/loot-ladder.ts).
 */
const RARE_BOOST = { normal: 3, champion: 1024 / (1024 - 800), boss: 1024 / (1024 - 800) };

/**
 * What each kind of kill drops its item with (dropItem's options), which tools/loot-ladder.ts measures too. An act
 * boss's two also take its own item and treasure class levels (kill); an elite's go D2's levels above its area's
 * (experience.ts eliteLevels, HOR-262).
 */
export const DROPS = {
  // Never white (ITEM_CHANCE): D2's quality roll (items.ts rollQuality, HOR-973) would make most of the horde's normal.
  horde: { source: 'horde', minRarity: 'magic', rareBoost: RARE_BOOST.normal },
  // An elite's item is magic or better, as D2's: its treasure class's item (Citem, Uitem) has Magic 1024 (HOR-993).
  champion: { source: 'champion', minRarity: 'magic', uniqueBoost: UNIQUE_BOOST.champion, rareBoost: RARE_BOOST.champion },
  superUnique: { source: 'superUnique', minRarity: 'magic', uniqueBoost: UNIQUE_BOOST.boss, rareBoost: RARE_BOOST.boss },
  actBossQuest: { source: 'actBossQuest', minRarity: 'rare', uniqueBoost: UNIQUE_BOOST.actBossQuest },
  actBoss: { source: 'actBoss', minRarity: 'rare', uniqueBoost: UNIQUE_BOOST.actBoss },
} satisfies Record<string, DropOptions>;

/** Champion packs (stage.ts): a pack drops one chest, from the last of it to fall (HOR-118). */
const packs = new WeakMap<Enemy, Enemy[]>();
/** The area's champion and unique packs (stage.ts elitePack, HOR-455), their random uniques too (HOR-358): no chest. */
const chestless = new WeakSet<Enemy[]>();

/**
 * Whether an elite's chest in The Siege is the golden boon chest (HOR-8746, pickups.ts BOON_CHEST_CHANCE), from the
 * run's seeded numbers. Drawn in The Siege alone, so no other run's numbers move.
 */
const boonChestRolled = (world: World) => !!world.siege?.boons && simRandom() < BOON_CHEST_CHANCE;

/**
 * Marks monsters as one champion pack, dropping a chest as its last falls unless `chest` is false. A unique alone with
 * `chest` false drops none (an extra pack's random unique, stage.ts).
 */
export function championPack(members: Enemy[], chest = true) {
  for (const e of members) packs.set(e, members);
  if (!chest) chestless.add(members);
}

/**
 * What a skill's damage reads of the world: the hero and the casting skill's synergies. A skill's cast passes the run's
 * World; the character screen (skillDamage.ts, HOR-222) passes the hero alone, so both get the same numbers.
 */
export type Caster = Pick<World, 'player' | 'synergy'> & Partial<Pick<World, 'synergyParts' | 'partGrowth' | 'weaponSynergy' | 'skillBonus' | 'weaponSynergyParts'>>;

/**
 * What the casting skill's synergies of one part multiply that part by (HOR-1041, Synergy.part): 1 plus their share,
 * on top of `synergy` (Vengeance's fire part with Resist Fire's). A skill captures it as it casts, as it does `synergy`.
 */
export const partSynergy = (w: Caster, element: Element) => 1 + (w.synergyParts?.[element] ?? 0);
/** What gear's +skills multiply a part of `element` by past `synergy` (World.partGrowth, HOR-5256). */
export const gearPart = (w: Caster, element: Element) => w.partGrowth?.[element] ?? 1;

/**
 * Damage multiplier for a skill of `element`, from Strength, the elemental masteries, gear's +% Damage and the casting
 * skill's synergies. A physical hit's bonuses add into one pool, as D2's (HOR-748: SUnitDmg.cpp sums the Strength bonus,
 * off-weapon and skill Enhanced Damage, then multiplies the weapon's damage once): Strength's and the masteries' share
 * (mastery.physical) and gear's +% Damage. Another element's mastery multiplies gear's +% Damage, as before.
 */
export function power(world: Caster, element: Element, spell = false) {
  const { player } = world;
  const bonus = element === 'physical' ? player.mastery.physical + player.might - 1 : player.might * elementPool(player, element, spell);
  return bonus * (world.synergy ?? 1);
}

/**
 * What an element's damage is multiplied by, past gear's +% Damage (HOR-7534). For the classes whose gear multiplies no
 * weapon of theirs (d2Damage.ts GEAR_CASTERS: the Sorceress, the Necromancer, the Druid, the Assassin), D2's own
 * skill-damage pool times the rest. D2's pool is gear's "+% to <Element> Skill Damage" and the Sorceress's masteries'
 * +% damage, added (passive_<element>_mastery: Player.elementOwn), where Energy, which D2's spells take nothing from,
 * had shared their sum: a deep Sorceress's 600 Energy put +600% in it, and a Jewel of the Phoenix's +45% added 4% to her
 * fire. The rest (Energy's share, the other passives') stays one sum as before, so a hero with none of D2's pool deals
 * as she did, and gear's lines multiply her damage as an attacker's weapon multiplies his. The other classes keep the
 * one sum: their gear multiplies their weapons. A `spell` of the Paladin's (d2Damage.ts CASTER_RATE_CLASSES: Blessed
 * Hammer, Holy Bolt, Fist of the Heavens and their evolutions) takes the casters' pool too (HOR-9175, the owner, 6 Dec:
 * the Hammerdin's way): his weapon multiplied his blows ×400 at depth while gear's "+% to Magic Skill Damage" (a Jewel
 * of Grace's 40-50%, the Phoenix's twin) added to his Energy's share and nothing more, so the hammers fell to 1/265 of
 * his Zeal. His weapon skills keep the one sum.
 */
export function elementPool(player: Pick<Player, 'cls' | 'mastery' | 'elementOwn'>, element: Element, spell = false) {
  const own = player.elementOwn?.[element] ?? 0;
  if (!own || !(spell ? CASTER_RATE_CLASSES : GEAR_CASTERS).includes(player.cls)) return player.mastery[element];
  return Math.max(0, player.mastery[element] - own) * (1 + own);
}

/**
 * Damage multiplier for a spell of `element` (HOR-1179): `power`, and on a physical spell (the Druid's Twister and
 * Tornado) Energy's share as well, as every other spell element takes it. Energy powers the spells here, D2's being mana,
 * and D2's spells take no Strength: a Wind Druid on Energy got none of his points in the Tornado that was his to clear.
 */
export function spellPower(world: Caster, element: Element) {
  if (element !== 'physical') return power(world, element);
  return power(world, element) + (world.player.energyDamage ?? 0) * (world.synergy ?? 1);
}

/**
 * A physical weapon blow's pool (HOR-748): Strength and the masteries, gear's +% Damage and Dexterity, added, and a
 * skill's Enhanced Damage on blows (Player.blowDamage: Heart of Wolverine's). Strength's
 * and Dexterity's shares go by the weapon that strikes, as D2's weapons.txt StrBonus and DexBonus have them (HOR-1068):
 * a bow takes none of Strength's and all of Dexterity's, an axe the other way round, claws three quarters of each.
 */
export function physicalPool(player: Player) {
  const bonus = heldBonus(player);
  const strength = player.strDamage ?? 0;
  return player.mastery.physical - strength + strength * bonus.str + player.might - 1 + (player.dexDamage ?? 0) * bonus.dex + (player.blowDamage ?? 0);
}

/**
 * Damage multiplier for a weapon skill (an arrow, a javelin, a swing, a throw): `power` and the equipped weapon's
 * Attack Damage, as D2's attacks build on the weapon's damage. Spells, auras and summons use plain `power`.
 */
export function attackPower(world: Caster, element: Element) {
  // Its skill's hits are weapon blows (HOR-693), as its damage reads the weapon's: what measures a skill sees it here
  // (weaponBlows.ts, HOR-8116).
  noteWeaponRead();
  // Dexterity's +% joins a physical blow's pool (physicalPool); on a weapon skill's fire, cold, lightning, magic or
  // poison it stays a multiplier, as its Attack Damage is.
  const { player } = world;
  // A hireling's ethereal weapon on his physical blow at D2's share (Player.etherealBlow, HOR-8605).
  const bonus =
    element === 'physical'
      ? physicalPool(player) * (world.synergy ?? 1) * (player.etherealBlow ?? 1)
      : power(world, element) * (1 + (player.dexDamage ?? 0) * heldBonus(player).dex);
  return bonus * player.weaponDamage;
}

/**
 * What a run's hits read of the skill dealing them, noted as it's cast (HOR-8116): each skill's split by element
 * (splitHit: Fire Arrow's and Cold Arrow's bow shot, at the level cast). The world's own: a page kept it for its whole
 * life, so a run there began with the notes of every run before it, which its replay, one run in a fresh process,
 * never had. Whether a skill deals weapon blows is no note but a fact of the skill (weaponBlows.ts).
 */
interface HitNotes {
  splits: Map<string, Partial<Record<Element, number>>>;
}
const notesOf = new WeakMap<object, HitNotes>();
/**
 * A screen's own notes while it works out its numbers (shownHits): what its skills' damage notes as it's read (Fire
 * Arrow's bow shot, at the level the screen shows) is its alone, and goes with it. A screen drawn on the live page
 * between ticks, which its replay never draws, set the split Fire Arrows still in the air landed with (HOR-8116).
 */
let shownNotes: HitNotes | null = null;
const newNotes = (): HitNotes => ({ splits: new Map() });

/** `world`'s notes to write: a screen's own while it works (shownNotes), else the world's (a caster's that's no world: its own, gone with it). */
function notesTo(world: object): HitNotes {
  if (shownNotes) return shownNotes;
  let notes = notesOf.get(world);
  if (!notes) notesOf.set(world, (notes = newNotes()));
  return notes;
}
/** `world`'s notes to read: a screen's own while it works, else the world's, none before its first. */
const notesIn = (world: object): HitNotes | undefined => shownNotes ?? notesOf.get(world);

/**
 * D2's recipe's split of a weapon skill's hit by element (HOR-6337, weaponRecipe.ts weaponHit): each hand's elements
 * as shares of the whole hit, by the skill dealing it (World.source), set as it casts. It stands in for the gear's
 * shares (Player.weaponElements) for that skill: the physical part is D2's sum on the weapon, the elements today's on
 * the skill's blow before it, so the split depends on the skill.
 */
type Shares = Partial<Record<Element, number>>;
// Until a skill's first hit notes it, its split is the gear's (Player.weaponElements): what aiming reads first.
const recipeShares = new WeakMap<Player, Map<string, { right?: Shares; left?: Shares }>>();
/** Sets `player`'s `source`'s split by element under D2's recipe (recipeShares): each hero his own, beside him. */
export function noteRecipeShares(player: Player, source: string, right: Shares | undefined, left?: Shares) {
  let own = recipeShares.get(player);
  if (!own) recipeShares.set(player, (own = new Map()));
  own.set(source, { right, left });
}
/** A left hand's blow under way (strikes.ts asLeftHand): the recipe's split is that hand's. */
let leftBlow = false;
export function setLeftBlow(on: boolean) {
  leftBlow = on;
}
/** The elements of the weapon blow being dealt now, as shares of it: the recipe's for its skill, else the gear's. */
export function blowElements(world: Pick<World, 'player'> & Partial<Pick<World, 'source'>>) {
  const own = world.source ? recipeShares.get(world.player)?.get(world.source) : undefined;
  return own ? (leftBlow ? own.left : own.right) : world.player.weaponElements;
}
/** What a crit doubles at least (Player.weaponPhysical): none under the recipe, whose physical part is all its own. */
export function blowPhysical(world: Pick<World, 'player'> & Partial<Pick<World, 'source'>>) {
  return world.source && recipeShares.get(world.player)?.has(world.source) ? undefined : world.player.weaponPhysical;
}

/** Whether what's dealing damage now (World.source) is a weapon skill's, whose damage reads attackPower (weaponBlows.ts). */
export function weaponSkill(world: Pick<World, 'source'>) {
  return !!world.source && dealsWeaponBlows(world.source);
}

/** `world`'s noted split by element of `source`'s hits (splitHit), if any. */
const splitOf = (world: object, source: string | null | undefined) => (source ? notesIn(world)?.splits.get(source) : undefined);

/**
 * Skills whose hit is partly of another element than their own (HOR-555), by the skill (World.source): each other
 * element's share of the hit, the rest the skill's own. Fire Arrow's and Cold Arrow's carry the bow's physical shot,
 * as D2's (skills.txt SrcDam 128: the bow's damage, with the skill's fire or cold added), a share that shrinks as the
 * skill's element grows past it (amazon.ts shotShare: Fire Arrow's 0.32 at level 1, 0.04 at 8). So a fire-immune Hell
 * Fallen still takes the shot, as D2's does, where it was all fire and the arrows passed it by.
 */
/** Notes the shares of other elements in `source`'s hits in `world` (HitNotes), as it's cast (and as its hover reads it). */
export function splitHit(world: object, source: string, parts: Partial<Record<Element, number>>) {
  notesTo(world).splits.set(source, parts);
}

/**
 * Runs `run` with `parts` noted as `source`'s split in `world` (splitHit), then puts back what was noted: for one hit of
 * a skill whose other hits are its element alone (HOR-1524: the Amazon's thrusts carry her weapon's physical blow; their
 * bolts, chains and arcs are lightning alone).
 */
export function splitWhile<T>(world: object, source: string, parts: Partial<Record<Element, number>>, run: () => T): T {
  const { splits } = notesTo(world);
  const was = splits.get(source);
  splits.set(source, parts);
  try {
    return run();
  } finally {
    if (was) splits.set(source, was);
    else splits.delete(source);
  }
}

/**
 * The share of the damage `e` takes from what's dealing it now (world.element and world.source), by its resistances. A
 * weapon blow, physical, carries the gear's added elemental damage (Player.weaponElements), and D2 resists each of its
 * damage types on its own (SUnitDmg.cpp SUNITDMG_ApplyResistancesAndAbsorb): a physical immune still takes a
 * Lightsabre's magic and lightning, and a lightning-resistant monster less of its lightning.
 */
export function hitShare(world: Pick<World, 'time' | 'player' | 'element' | 'source'>, e: Enemy) {
  const { element, source } = world;
  const split = element ? splitOf(world, source) : undefined;
  // A skill modifier's conversion (HOR-2581, skillMods.ts): that share of what's left to its own element is of another,
  // resisted as that element but lowered by her cut of the skill's own (its mastery's, its gear's): the option trades
  // an immunity for nothing else.
  const convert = element ? modOf(world.player, source)?.effects.convert : undefined;
  const added = !split && element === 'physical' && weaponSkill(world) ? blowElements(world) : undefined;
  // A weapon blow's added elements split it at their D2 shares, or with its physical part the blow they came on top of
  // (floorScale), whichever `e` takes more of (HOR-5391).
  const floor = added ? floorScale(blowPhysical(world), added) : 1;
  if (convert) {
    const share = convertedShare(world, e, split, added, convert, element!);
    return floor < 1 ? Math.max(share, convertedShare(world, e, split, added, convert, element!, floor)) : share;
  }
  if (split) return partsShare(world, e, split, element!);
  if (added) {
    const share = partsShare(world, e, added, 'physical');
    return floor < 1 ? Math.max(share, partsShare(world, e, added, 'physical', floor)) : share;
  }
  return damageShare(world, e, element);
}

/**
 * What a weapon blow's added elements' shares (Player.weaponElements) are scaled by so that its physical part is the
 * blow they came on top of (Player.weaponPhysical), or 1 where it already is (HOR-5391). Their shares are D2's, of the
 * whole hit, but they raise the hit only through Attack Damage's square root (items.ts flatAttackDamage), so at their
 * shares a flat-element charm took more off the physical part than it added: on a monster resisting the elements more
 * than the physical, a Strafe or a Guided Arrow lost damage to it. D2 adds them on top, never lowering the physical
 * part. hitShare takes whichever split the monster takes more of, so a physical immune takes no less of the elements.
 */
function floorScale(physical: number | undefined, added: Partial<Record<Element, number>>) {
  if (physical === undefined) return 1;
  let elemental = 0;
  for (const other in added) elemental += added[other as Element]!;
  return elemental > 1 - physical ? (1 - physical) / elemental : 1;
}

/**
 * What a critical strike's extra damage is dealt at against `e`, as a share of the whole hit's (hitShare): a crit
 * doubles a hit's physical part alone (HOR-4161), so on a physical weapon blow carrying gear's elements its extra is
 * physical damage, resisted as physical, or as the whole hit where `e` takes more that way (a physical immune, as
 * before). Taken at the hit's shares, its extra lost more to the elements' resistances the more gear's elements were
 * in the hit, so a flat-element charm lowered a high-crit hero's damage (HOR-5391). 1 for any other hit.
 */
export function critShare(world: Pick<World, 'time' | 'player' | 'element' | 'source'>, e: Enemy) {
  const { element, source } = world;
  if (element !== 'physical' || !source || !weaponSkill(world) || splitOf(world, source) || !blowElements(world)) return 1;
  const whole = hitShare(world, e);
  return whole > 0 ? Math.max(1, damageShare(world, e, 'physical') / whole) : 1;
}

/**
 * The physical part of the hit being dealt now, before resistances: all of a physical hit, and of a skill's hit of
 * another element its physical share (splitHit: Fire Arrow's and Cold Arrow's bow shot), else none.
 */
export function physicalPart(world: Pick<World, 'element' | 'source'>) {
  const { element, source } = world;
  if (element === 'physical') return 1;
  return splitOf(world, source)?.physical || 0;
}

/**
 * The share of a hit that `e` takes as physical damage, after its physical resistance: a weapon blow's less the gear's
 * added elements it carries (Player.weaponElements, as hitShare counts them), and of a hit of another element its
 * physical part (physicalPart: Fire Arrow's bow shot). What D2 leeches off (SUnitDmg.cpp SUNITDMG_ExecuteEvents:
 * dwPhysDamage alone, after resistances), HOR-1013: a Lightsabre's lightning and magic steal no life, nor Fire Arrow's
 * fire (HOR-4074). A weapon blow's physical part is never less than the blow without the elements (blowPhysical), as
 * the hit deals it (floorScale): at the elements' shares alone each flat-element charm lowered what a blow stole, as
 * their share grew faster than the blow (HOR-6279). D2 adds them on top of dwPhysDamage, never lowering it.
 */
export function physicalShare(world: Pick<World, 'time' | 'player' | 'source' | 'element'>, e: Enemy) {
  if (world.element !== 'physical') return physicalPart(world) * damageShare(world, e, 'physical');
  const added = weaponSkill(world) ? blowElements(world) : undefined;
  let rest = 1;
  for (const other in added) rest -= added[other as Element]!;
  if (added) rest = Math.max(rest, blowPhysical(world) ?? 0);
  return Math.max(0, rest) * damageShare(world, e, 'physical');
}

/**
 * A hit's share with a modifier's conversion (HOR-2581): `split`'s parts each by its own element, and of what they leave
 * to `own`, `convert.share` as `convert.to` with her cut of `own`, the rest as `own`. A weapon blow's `added` elements
 * (Player.weaponElements) go in each by its own element or with the blow, whichever `e` resists less (HOR-3481): they
 * went in with the blow, so a monster immune to its physical and the option's element took none of a Lightsabre's
 * lightning, and resisted by their own element alone they cut the option by up to a third on Act III's boss, against
 * the no-nerfs rule (docs/working.md). `scale`: the added elements' shares times it (floorScale, HOR-5391).
 */
function convertedShare(
  world: ResistWorld,
  e: Enemy,
  split: Partial<Record<Element, number>> | undefined,
  added: Partial<Record<Element, number>> | undefined,
  convert: { to: Element; share: number },
  own: Element,
  scale = 1,
) {
  const blow = convert.share * damageShare(world, e, convert.to, own) + (1 - convert.share) * damageShare(world, e, own);
  let share = 0;
  let rest = 1;
  for (const other in split) {
    const part = split[other as Element]!;
    share += part * damageShare(world, e, other as Element);
    rest -= part;
  }
  for (const other in added) {
    const part = added[other as Element]! * scale;
    share += part * Math.max(damageShare(world, e, other as Element), blow);
    rest -= part;
  }
  return share + Math.max(0, rest) * blow;
}

/**
 * A hit's share in parts (a split hit's, or a weapon blow's added elements, each times `scale`): each part's by its
 * element's resistance, the rest by `own`'s.
 */
function partsShare(world: ResistWorld, e: Enemy, parts: Partial<Record<Element, number>>, own: Element, scale = 1) {
  let share = 0;
  let rest = 1;
  // for...in: aiming asks this of every monster in range, a cast at a time.
  for (const other in parts) {
    const part = parts[other as Element]! * scale;
    share += part * damageShare(world, e, other as Element);
    rest -= part;
  }
  return share + Math.max(0, rest) * damageShare(world, e, own);
}

/** Whether what's dealing damage now does none to `e` (hitShare): what a skill aims past (HOR-359). */
export function shrugsOff(world: Pick<World, 'time' | 'player' | 'element' | 'source'>, e: Enemy) {
  return hitShare(world, e) <= 0;
}

/**
 * What a blow of the left hand's weapon does next to one of the right's (HOR-374): a dual wielder's second weapon
 * strikes with its own damage, as D2's does, so a left-hand blow is its attackPower times this, struck through
 * strikes.ts asLeftHand for the hand's other stats (HOR-4644). 1 with one weapon (or none), whose blows all come from
 * the right hand.
 */
export function leftHand(world: Caster) {
  const p = world.player;
  if (p.offhand === undefined) return 1;
  return leftShares.get(p) ?? p.offhand;
}

/**
 * Under D2's recipe (weaponRecipe.ts weaponHit), the left hand's last hit over the right's: each hand's weapon on the
 * one sum, and its own elements. Kept beside the hero, not on him, so reading a hit never changes him (heroStats.ts
 * withGear's preview).
 */
const leftShares = new WeakMap<Player, number>();
/** Notes the left hand's hit over the right's for leftHand (weaponRecipe.ts weaponHit). */
export function noteLeftShare(player: Player, share: number) {
  leftShares.set(player, share);
}

/**
 * `read` as a screen's numbers (skillDamage.ts shownDamage: the character screen, a card, a run's record), its blows'
 * notes (the recipe's split by element, the left hand's share) as they were before it once it's read (HOR-7457): the
 * screen reads its own notes as it works, but the next blows in play read only play's. A screen worked out on the live
 * page between ticks, a record for the server, left the split a thrown axe still in the air then read, where its
 * replay, which never drew that screen, hadn't: a dual-wielding Barbarian's tier parted from its replay.
 */
export function shownHits<T>(player: Player, read: () => T): T {
  const recipe = recipeShares.get(player);
  const kept = recipe ? new Map(recipe) : undefined;
  const hadLeft = leftShares.has(player);
  const left = leftShares.get(player);
  // And what its skills note of their hits, its own as it works (shownNotes, HOR-8116): the run's world's untouched.
  const notes = shownNotes;
  shownNotes = newNotes();
  try {
    return read();
  } finally {
    shownNotes = notes;
    if (kept) recipeShares.set(player, kept);
    else recipeShares.delete(player);
    if (hadLeft) leftShares.set(player, left!);
    else leftShares.delete(player);
  }
}

/** Whether the hero holds a weapon in each hand (HOR-374): the Barbarian's and the Assassin's dual wielding. */
export function dualWielding(world: Caster) {
  return world.player.offhand !== undefined;
}

/**
 * A live monster worth aiming at. Props (barrels, urns, braziers) never are: as in D2, skills pass over them and the
 * hero kicks them open instead (kick.ts). They aren't in world.grid either (enemies.ts), so area hits miss them.
 */
export function isTarget(e: Enemy) {
  return !e.dead && e.rank !== 'breakable';
}

/** What a monster's resistances are read against: the world's clock, and the hero (her Lower Resist). */
export type ResistWorld = Pick<World, 'time' | 'player'>;

/** The elements Lower Resist lowers (skills.txt: fireresist, lightresist, coldresist, poisonresist). */
const LOWER_RESIST: readonly Element[] = ['fire', 'cold', 'lightning', 'poison'];
/** D2 floors a monster's resistance here (SUnitDmg.cpp SUNITDMG_ApplyResistancesAndAbsorb). */
const MIN_MONSTER_RESIST = -100;
/** A resistance at this or more is an immunity, and lowering it lands at a fifth of its value. */
const IMMUNE = 100;
/** A sundered immunity's resistance: D2R 2.5's Sunder Charms set it to 95% (HOR-9458). */
export const SUNDERED = 95;

/**
 * Whether `player`'s side breaks immunities to `element` (HOR-9458): she carries a Sunder Charm of it, or, for a
 * mercenary's hit, the hero he fights for does (Player.owner), as D2R 2.5's reach hirelings and summons.
 */
export const sundered = (player: Pick<Player, 'sunder' | 'owner'>, element: Element) => ((player.owner ?? player).sunder?.[element] ?? 0) > 0;

/**
 * Its own resistance to `element` on the difficulty (MonsterType.resists, or its own where its mods raise them:
 * Enemy.resists, HOR-455), before anything lowers it.
 */
function baseResistance(e: Enemy, element: Element) {
  const own = e.resists ?? e.type.resists;
  return own ? (own[element] ?? 0) : e.type.immune.includes(element) ? IMMUNE : 0;
}

/**
 * A monster's resistance to `element`, in percent, by D2's rule (HOR-449). Its own (monstats' Res columns) less what
 * lowers it: its curse (Amplify Damage's -100% physical, Decrepify's -50%), an aura it stands in (Conviction's fire,
 * cold and lightning), Lower Resist a mercenary's gear cursed it with (HOR-4025: what's past the dealer's own Lower
 * Resist, as D2's one Lower Resist on it) and the hero's Lower Resist (fire, cold, lightning and poison). Each lands in full on a monster
 * whose own resistance is under 100, and at a fifth (an integer division, as D2's) on one at 100 or more: D2MOO
 * SkillNec.cpp sub_6FD0B450 divides a curse's negative resistance by 5 on a monster whose base stat is 100+, and
 * sub_6FD0B3D0 an aura's (SkillPal.cpp SKILLS_AuraCallback_BasicAura, Conviction's). So a 110% fire immune under Lower
 * Resist's -62 sits at 98, and Amplify Damage takes a 110% physical immune to 90 but Decrepify only to 100. Then her
 * -% to Enemy Resistance, which breaks an immunity by the same fifth (heroLowered, HOR-2408). Nothing else breaks one:
 * Battle Cry's and Inner Sight's lowered guard (Enemy.damageTaken) don't touch resistances.
 *
 * A Sunder Charm (HOR-9458, sundered) takes an immunity to 95% first, and what lowers it after is in the player's order
 * (HOR-9508): on physical, the monster is no longer immune, so Amplify Damage and Decrepify land in full (110 → 95 → -5,
 * or 45); on an element, Conviction and Lower Resist still land at a fifth (D2R 2.5: "1/5 effective even after a
 * Sundering Charm's applied effects"). Her -% to Enemy Resistance then lands in full on either. Each is at least what
 * the immunity alone takes, so the charm never leaves it more resistant than without (HOR-9498).
 */
export function resistance(world: ResistWorld, e: Enemy, element: Element, cutAs: Element = element) {
  const base = baseResistance(e, element);
  const sunder = base >= IMMUNE && sundered(world.player, element);
  // A fifth on an immune; a sundered physical immune takes its curses in full.
  const fifth = base >= IMMUNE && !(sunder && element === 'physical');
  const cut = (by = 0) => (fifth ? Math.trunc(by / 5) : by);
  // `cutAs`: a skill modifier's converted part (skillMods.ts convert) takes her lowering of the skill's own element.
  let resist = sunder ? SUNDERED : base;
  const { curse, aura, resist: hexed } = e.lowered ?? {};
  if (curse && curse.until > world.time) resist -= cut(curse.by[element]);
  if (aura && aura.until > world.time) resist -= cut(aura.by[element]);
  if (hexed && hexed.until > world.time) resist -= cut(Math.max(0, (hexed.by[element] ?? 0) - ownLowering(world.player, cutAs).lowerResist));
  return heroLowered(world.player, cutAs, base, resist, sunder);
}

/**
 * What the hero's own lowering leaves of `resist`, a resistance to `element` of a monster whose own is `base`: her Lower
 * Resist (cut to a fifth on an immune, as a curse's), then her -% to Enemy Resistance (Player.pierce: gear's, the
 * masteries' and Charsi's, physical too, HOR-732, HOR-1269) on what's left, in full under 100 and a fifth of it on
 * what's still an immunity. D2's pierce never lowers an immunity (SUnitDmg.cpp nPierceStatId: nResValue < 100); here
 * every -% to an element can break its immunity, by the fifth curses and auras take (the user, HOR-2408). Floored at
 * D2's -100.
 */
function heroLowered(player: Player, element: Element, base: number, resist: number, sunder = false) {
  return loweredBy(ownLowering(player, element), base, resist, sunder);
}

/** What `player`'s own lowering takes off `element`: her Lower Resist where it reaches the element, and her -% to it. */
const ownLowering = (player: Player, element: Element) => ({
  lowerResist: LOWER_RESIST.includes(element) ? (player.lowerResist ?? 0) : 0,
  pierce: player.pierce?.[element] ?? 0,
});

/**
 * heroLowered's rule, from the Lower Resist and the -% to Enemy Resistance alone. `sunder`, a sundered immunity's
 * (HOR-9508): her Lower Resist still at a fifth, her pierce in full on what's left.
 */
function loweredBy({ lowerResist, pierce }: { lowerResist: number; pierce: number }, base: number, resist: number, sunder = false) {
  if (lowerResist) resist -= base >= IMMUNE ? Math.trunc(lowerResist / 5) : lowerResist;
  if (pierce) resist -= resist >= IMMUNE && !sunder ? Math.trunc(pierce / 5) : pierce;
  return Math.max(MIN_MONSTER_RESIST, resist);
}

/** The run's record of what her side dealt (HOR-3409), begun as it's first needed. */
const dealtOf = (world: Pick<World, 'dealt'>): Dealt => (world.dealt ??= { elements: {}, curse: {}, aura: {} });

/**
 * Notes one element of a hit her side dealt (HOR-3409): `element` as it's resisted, lowered by her cut of `cutAs` (a
 * skill modifier's converted part takes her lowering of the skill's own, as resistance() does). What deals it acts as
 * world.player: the hero, or her mercenary as he casts (merc.ts actAs), each with his own lowering.
 */
function noteElement(world: Pick<World, 'dealt' | 'player'>, element: Element, cutAs: Element) {
  // Every hit comes here: nothing is made unless it's a new way.
  const { player } = world;
  const lowerResist = LOWER_RESIST.includes(cutAs) ? (player.lowerResist ?? 0) : 0;
  const pierce = player.pierce?.[cutAs] ?? 0;
  const ways = (dealtOf(world).elements[element] ??= []);
  for (const w of ways) if (w.lowerResist === lowerResist && w.pierce === pierce) return;
  ways.push({ lowerResist, pierce });
}

/**
 * Notes the elements of the hit being dealt now (world.element and world.source), as hitShare resists them: a split
 * hit's parts, a converted part, a weapon blow's added elements, and the rest as its own. Damage of no element (a
 * monster fighting another, Open Wounds' bleed) isn't noted: no element of hers is in it.
 */
function noteDealt(world: Pick<World, 'dealt' | 'player' | 'element' | 'source'>) {
  const { element, source } = world;
  if (!element) return;
  const split = splitOf(world, source);
  const parts = split ?? (element === 'physical' && weaponSkill(world) ? blowElements(world) : undefined);
  const convert = modOf(world.player, source)?.effects.convert;
  let rest = 1;
  for (const other in parts) {
    noteElement(world, other as Element, other as Element);
    rest -= parts[other as Element]!;
  }
  if (convert) {
    noteElement(world, convert.to, element);
    if (rest > 0 && convert.share < 1) noteElement(world, element, element);
    return;
  }
  if (rest > 0) noteElement(world, element, element);
}

/**
 * Notes a curse's or an aura's lowering of monsters' resistances (HOR-3409, Enemy.lowered): the most of each element
 * this run, what it can take off any monster it reaches.
 */
export function noteLowering(world: Pick<World, 'dealt'>, kind: 'curse' | 'aura', by: Lowering['by']) {
  const most = dealtOf(world)[kind];
  for (const element in by) most[element as Element] = Math.max(most[element as Element] ?? 0, by[element as Element]!);
}

/**
 * Whether her side can hurt `e` (HOR-3409): some element it has dealt this run is under 100 on `e` once the run's
 * strongest curse and aura of it and its dealer's own Lower Resist and -% to Enemy Resistance are taken off, by
 * resistance()'s rule: in full under 100, a fifth of each on an immune. So a fire Sorceress can't hurt a fire immune
 * champion, unless a Conviction (hers, her gear's or her mercenary's) or her -% to Enemy Fire Resistance breaks it; a
 * caster with no physical damage can't hurt a physical immune, unless her summons or her mercenary deal it; and a
 * melee hero's physical immune falls to her gear's added elements, and a Sunder Charm's immunity to anything of its
 * element (HOR-9458). Nothing dealt yet hurts nothing.
 */
export function canHurt(world: Pick<World, 'dealt'> & Partial<Pick<World, 'player'>>, e: Enemy) {
  const dealt = world.dealt;
  if (!dealt) return false;
  for (const element in dealt.elements) {
    const base = baseResistance(e, element as Element);
    // A sundered immunity is 95% (HOR-9458), under 100 whatever else.
    if (base >= IMMUNE && world.player && sundered(world.player, element as Element)) return true;
    const cut = (by = 0) => (base >= IMMUNE ? Math.trunc(by / 5) : by);
    const resist = base - cut(dealt.curse[element as Element]) - cut(dealt.aura[element as Element]);
    for (const way of dealt.elements[element as Element]!) if (loweredBy(way, base, resist) < IMMUNE) return true;
  }
  return false;
}

/**
 * The share of a hit of `element` a monster of `base`% resistance, with nothing else lowering it, takes from the hero:
 * what her Lower Resist and her gear's -% to Enemy Resistance make of it, as resistance() does. The character screen's
 * (HOR-904): 1.2 for Griffon's Eye's -20% on a monster that doesn't resist lightning, 0.7 on one at 50%.
 */
export function heroShare(player: Player, element: Element | null, base = 0) {
  return element ? 1 - Math.min(IMMUNE, heroLowered(player, element, base, base)) / 100 : 1;
}

/**
 * Runs `run` with what it deals dealt as `element` (null: none), then puts the world's back. Damage dealt outside a
 * cast (a class's upkeep, a summon's blow, a returned hit) takes its skill's element through this, as D2 resists each
 * by its skills.txt EType or missiles.txt element (HOR-1029); timers, missiles, rings and zones it starts keep it.
 */
export function dealAs<T>(world: Pick<World, 'element'>, element: Element | null, run: () => T): T {
  const was = world.element;
  world.element = element;
  try {
    return run();
  } finally {
    world.element = was;
  }
}

/**
 * The share of `element`'s damage a monster takes: D2's (100 - resistance)%, none at 100 or more (SUnitDmg.cpp
 * SUNITDMG_ApplyResistancesAndAbsorb), twice it at -100. Damage of no element (a monster fighting another) is taken
 * whole.
 */
export function damageShare(world: ResistWorld, e: Enemy, element: Element | null, cutAs?: Element) {
  return element ? 1 - Math.min(IMMUNE, resistance(world, e, element, cutAs ?? element)) / 100 : 1;
}

/** Whether `e` shrugs off damage of `element`: its resistance to it, lowered as D2 lowers it, is 100 or more (HOR-449). */
export function isImmune(world: ResistWorld, e: Enemy, element: Element | null) {
  return !!element && resistance(world, e, element) >= IMMUNE;
}

/**
 * The share of a chill's or a freeze's length the hero's cold holds a monster for (HOR-1059): D2MOO SUnitDmg.cpp
 * sgDamageStatTable's Clen and Flen rows resist by its cold resistance, with her cold pierce taken off it below 100,
 * and SUNITDMG_ApplyResistancesAndAbsorb takes (100 − that)% of the length, before ApplyColdState's and
 * ApplyFreezeState's divisors (difficulty.ts chillLength, freezeLength). 50% halves it; Conviction, Lower Resist and
 * gear's -% to Enemy Cold Resistance lengthen it as they lower the stat. None on an immune.
 */
export const coldLengthOn = (world: ResistWorld, e: Enemy) => damageShare(world, e, 'cold');

/** Seconds a skill modifier's cold (skillMods.ts convert) chills for, before the difficulty's and the monster's cut. */
const CONVERT_CHILL = 1;

/** The life Static Field leaves `e` at the least: `floor` of its life, and never under 1 (HOR-5308). */
export const staticFieldLowest = (e: Pick<Enemy, 'maxLife'>, floor: number) => Math.max(e.maxLife * floor, 1);

/**
 * The monsters that burst into ice as they died (cosmetics.ts shatters, HOR-4953): drawn only, by the cosmetic generator
 * and whether the ice's art is in, so kept beside them, never on them. On the monster, a system still holding the dead
 * one (a Bone Prison's cage) carried it into the checksum, and a live game parted from its replay (HOR-7457).
 */
const shatteredBodies = new WeakSet<Enemy>();
/** Whether `e` burst into ice as it died (shatteredBodies). */
export const isShattered = (e: Enemy) => shatteredBodies.has(e);

/**
 * An unkillable dummy's life after a hit took it to `life`, 0 or below (HOR-8670, trainingGround.ts): full again, less
 * what the hit took past its last life, as the next of an endless line of the same dummy. The meter counts the hit
 * whole (damageMeter.ts meterDealt).
 */
export function undyingLife(life: number, maxLife: number): number {
  if (!(maxLife > 0)) return 1;
  const past = -life % maxLife;
  return past > 0 ? maxLife - past : maxLife;
}

/**
 * Deals `amount` of the acting skill's element (world.element) to `e`, after its resistance and every share that raises
 * or cuts a hit; `chill` is a cold hit's seconds. `floor`, Static Field's alone, is a share of its life the hit never
 * takes it below (difficulty.ts staticFieldMin), and never under 1 life, which is Normal's (HOR-5308).
 */
export function damageEnemy(world: World, e: Enemy, amount: number, chill = 0, floor?: number) {
  // Props only break to the hero's kick (breakProp), never to a skill, a summon or a monster.
  if (e.dead || e.rank === 'breakable') return;
  // Her side's elements, dealt whether or not this monster takes them: what a Terror tier's boss waits on (HOR-3409).
  noteDealt(world);
  // Damage of an element it's immune to does nothing, not even a chill (world.element: the skill dealing it); below
  // that its resistance takes its share off (HOR-449).
  const share = hitShare(world, e);
  // The probe's immunity row (HOR-2215): the hit at no resistance, and what its resistance left of it.
  if (PROBE) probeResisted(world, e, amount * e.resist * (e.damageTaken ?? 1) * (e.doom ?? 1) * DEBUG.power, share);
  if (share <= 0) return;
  e.hitFlash = HIT_FLASH;
  // The Ancients' Shout cuts every skill; a lowered guard (Battle Cry, Inner Sight) raises what it takes, and so does a
  // long act-boss fight. Terror's class shares are gone (HOR-4942): every class deals what its own skills make.
  amount *= share * e.resist * (e.damageTaken ?? 1) * (e.doom ?? 1) * DEBUG.power;
  // A skill modifier's cost or gain on every hit of its skill, and a Split's or Ricochet's share (HOR-2581). Its cold,
  // where it turns part of a hit to cold, chills as a cold skill's does.
  const mod = actingMod(world);
  amount *= (mod?.damage ?? 1) * (world.share ?? 1);
  // A summon's blow under her gear's Heart of Wolverine (HOR-6161): Enhanced Damage, on its physical hits alone.
  if (world.summonPhysical && (world.element ?? 'physical') === 'physical') amount *= 1 + world.summonPhysical;
  if (mod?.convert?.to === 'cold') chill = Math.max(chill, CONVERT_CHILL);
  // The treasure thief (HOR-2552): no hit takes more than THIEF_HIT_CAP of his life, and a big one makes him stumble.
  if (e.thief) amount = thiefTakes(world, e, amount);
  // The floor holds after all of it: clipped before, a Terror tier's class share (×3.2 for the Necromancer) took a
  // Static Field past Hell's 50% in one cast (the release review of 26 Oct), and Battle Cry or a doom could too.
  if (floor !== undefined) amount = Math.min(amount, Math.max(0, e.life - staticFieldLowest(e, floor)));
  // A NaN hit is dropped (HOR-5930): landed, it left the monster at NaN life, which never dies, and Life Tap's heal off
  // it put the hero's life at NaN. Named for the frame's guard, so the skill that dealt it shows in the diagnostics.
  if (Number.isNaN(amount)) return noteNaN(world, `NaN hit on a monster (${world.source ?? 'no source'}, ${world.element ?? 'physical'})`);
  meterDealt(world, e, amount);
  if (PROBE) probeDealt(world, e, amount);
  e.life -= amount;
  // An unkillable dummy (HOR-8670) never falls: its life fills again, what the hit took past it carried over.
  if (e.undying && e.life <= 0) e.life = undyingLife(e.life, e.maxLife);
  // Its cold resistance shortens the chill (coldLengthOn, HOR-1059), and Nightmare and Hell chill a monster for half and
  // a quarter as long (HOR-448, difficulty.ts coldDivisor). Never one immune to cold, which a hit only part cold (Cold
  // Arrow's, HOR-555) can still hurt.
  if (chill > 0 && !isImmune(world, e, 'cold')) e.chilledFor = Math.max(e.chilledFor, chillLength(world.difficulty, chill) * coldLengthOn(world, e));
  // D2 keeps the class of a monster's last hit, and draws its overlay as the monster flinches, is knocked back or dies
  // (HOR-4951, cosmetics.ts).
  e.lastHit = hitClassOf(world.element, world.source, crushing());
  // And it bleeds as it loses life, if its kind does, but not of poison (HOR-4952).
  if (world.element !== 'poison') bleed(world, e, world.player.x, world.player.y);
  if (e.life <= 0) {
    // Chilled, it may burst into ice instead, which shows no hit (HOR-4953).
    if (shatters(world, e) && shatter(world, e)) shatteredBodies.add(e);
    if (!shatteredBodies.has(e)) hitOverlay(world, e, e.lastHit);
    return kill(world, e);
  }
  // A fire burning under it sets it alight, as D2's burning state (HOR-4951).
  if (onGround && world.element === 'fire') burn(world, e);
  monsterSound(e, 'hit', { delay: (e.type.soundTiming?.hitDelay ?? 0) / D2_FPS });
  if (!e.thief && staggerEnemy(e, amount)) hitOverlay(world, e, e.lastHit);
  if (e.mods.includes('lightning') && enchantedBursts(e) && !onGround) chargedBolts(world, e);
}

/**
 * Whether its Enchanted mods burst (Lightning's bolts when struck, Fire's blast and Cold's nova as it dies): a unique's,
 * never its minions' (HOR-412). D2's CastLightUniqueMissile, FireEnchantedModeChange and ColdEnchantedModeChange (D2MOO
 * MonsterUnique.cpp) return for a monster that isn't one; a minion's Enchanted only adds its element to its hits.
 */
export function enchantedBursts(e: Pick<Enemy, 'rank'>) {
  return e.rank !== 'normal';
}

/**
 * What one of its Enchanted bursts deals (HOR-1241, HOR-1164): D2's own, never a multiple of its might, which for a
 * monster with no damage of its own carries its life's jump (Coldworm the Burrower's 187 on a continued Hell: a charged
 * bolt of 790 through her resistance). D2MOO MonsterUnique.cpp casts Lightning's charged bolts
 * (CastLightUniqueMissile) and Cold's nova (CastColdUniqueMissile) at half the monster's level, missiles.txt's damage
 * there; Fire's blast (CastCorpseExplode) is a share of its life at its level (corpseBlast), no missile's. None takes
 * its +% damage (Extra Strong, an aura's Might), which D2 adds to its weapon's physical damage alone.
 */
export function enchantedBurst(difficulty: Difficulty, e: Pick<Enemy, 'enchanted'>, mod: 'lightning' | 'cold' | 'fire') {
  const at = e.enchanted;
  if (!at) return 0;
  const level = Math.max(Math.floor(at.level / 2), 1);
  const d2 = mod === 'lightning' ? LIGHT_UNIQUE(level) : mod === 'cold' ? COLD_UNIQUE(level) : DIFFICULTY[difficulty].corpseBlast * BLAST_SHARE * at.life;
  return d2 * at.point * BURST_SCALE;
}

/** Whether what lands now is a ground's tick (groundTick). */
let onGround = false;

/**
 * Runs `run` as a ground's tick: a fire, a cloud or a field burning what stands in it (effects.ts updateZones). It sets
 * off no Lightning Enchanted bolts (HOR-4167). D2 lets them out when a unique is hit (D2MOO SUnitDmg.cpp calls the UMod
 * hook on a GetHit or a SoftHit): a blow, or a missile whose missiles.txt GetHit or SoftHit is set, a bolt's, a nova's,
 * a Blizzard's shard. Blaze, Fire Wall, Meteor's fire and the poison clouds have neither, and burn without one.
 */
export function groundTick<T>(run: () => T): T {
  const was = onGround;
  onGround = true;
  try {
    return run();
  } finally {
    onGround = was;
  }
}

/**
 * Lightning Enchanted: a burst of charged bolts whenever it's hit (throttled: skills hit many times a second), all
 * lightning (HOR-1004): her lightning resistance takes its share, Damage Reduced and Defense vs. Missile none.
 */
function chargedBolts(world: World, e: Enemy) {
  if (world.time - (lastBolts.get(e) ?? -Infinity) < ENCHANTED_BOLT_REST) return;
  lastBolts.set(e, world.time);
  const bolt = enchantedBurst(world.difficulty, e, 'lightning');
  for (let i = 0; i < ENCHANTED_BOLTS; i++) {
    fireMissile(world, 'lightunique', e.x, e.y, simRandom() * Math.PI * 2, 0, { type: 'ltng', damage: bolt, duration: 0 }, { by: e });
  }
}

/**
 * Hits every monster whose body overlaps the circle, widened or narrowed by the acting skill's modifier (HOR-2581):
 * `scaled` false for a circle already set by one (a fire's tick, effects.ts updateZones).
 */
export function damageArea(world: World, x: number, y: number, radius: number, amount: number, chill = 0, scaled = true) {
  if (scaled) radius *= areaRadius(actingMod(world));
  world.grid.query(x, y, radius + MAX_RADIUS, (e) => {
    if (e.dead) return;
    const r = radius + e.radius;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 <= r * r) damageEnemy(world, e, amount, chill);
  });
}

export function enemiesWithin(world: World, x: number, y: number, radius: number) {
  const found: Enemy[] = [];
  world.grid.query(x, y, radius + MAX_RADIUS, (e) => {
    if (!isTarget(e)) return;
    const r = radius + e.radius;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 <= r * r) found.push(e);
  });
  return found;
}

/** A shove's steps along its line, in world units: under a wall tile's or a small prop's width. */
const SHOVE_STEP = 8;

/**
 * Shoves a monster `distance` straight away from `from` (gear's Knockback, a skill's push), only as far as it can stand
 * (HOR-2160): D2 moves a knocked-back unit along a path its collision stops, so a wall of Tristram's map (World.walls)
 * or a blocking prop (World.clearOfProps) ends the shove where it meets it, not on the far side. One standing where it
 * can't (a nest in a prop) is shoved as before, so it isn't held there.
 */
export function shove(world: World, e: Enemy, from: { x: number; y: number }, distance: number) {
  // A training ground's dummy (HOR-3185) holds its spot, so one visit's measure compares to the next.
  if (e.dead || distance <= 0 || e.dummy) return;
  const dx = e.x - from.x;
  const dy = e.y - from.y;
  const d = SimMath.hypot(dx, dy) || 1;
  const steps = Math.ceil(distance / SHOVE_STEP);
  const sx = ((dx / d) * distance) / steps;
  const sy = ((dy / d) * distance) / steps;
  const checks = standsAt(world, e, e.x, e.y);
  for (let i = 0; i < steps; i++) {
    if (checks && !standsAt(world, e, e.x + sx, e.y + sy)) return;
    e.x += sx;
    e.y += sy;
  }
}

/**
 * Draws a monster `distance` toward (x, y), no further than the spot itself, stopping where it can't stand as a shove
 * does (HOR-2581: Blizzard's Vortex, a Lure). An act boss holds its ground.
 */
export function pull(world: World, e: Enemy, to: { x: number; y: number }, distance: number) {
  if (e.dead || e.rank === 'actBoss') return;
  const away = SimMath.hypot(to.x - e.x, to.y - e.y);
  if (away < 1) return;
  // A shove away from the point opposite `to`, across the monster: toward `to`.
  shove(world, e, { x: 2 * e.x - to.x, y: 2 * e.y - to.y }, Math.min(distance, away));
}

/** Whether `e` can stand at (x, y): off Tristram's walls, and clear of the scenery's blocking props (as scenery.ts collide keeps it). */
function standsAt(world: World, e: Enemy, x: number, y: number) {
  if (world.walls?.blocked(x, y)) return false;
  if (!world.clearOfProps) return true;
  const spot = world.clearOfProps(x, y, e.radius * 0.7);
  return spot.x === x && spot.y === y;
}

/**
 * The monsters nearest `from` within `range`, nearest first. While a skill casts or its missiles fly (world.element),
 * none immune to its element (HOR-359): a D2 player aims her Fire Bolt past a fire-immune Fallen at what it can hurt,
 * where aiming at the nearest one sent every bolt of a Hell Sorceress into Act I's Fallen and she killed two monsters
 * in nine minutes. What flies there still bursts on an immune one in its way (effects.ts hitEnemies), as D2's does.
 */
export function nearestEnemies(
  world: World,
  count: number,
  range: number,
  from: { x: number; y: number } = world.player,
  skip?: Set<Enemy>,
) {
  const d2 = (e: Enemy) => (e.x - from.x) ** 2 + (e.y - from.y) ** 2;
  if (count === 1) {
    // The nearest alone, as the sort would put it first (the first of equals in world.enemies: the sort is stable),
    // without a list and a sort: a Guided Arrow seeks it every frame it has no mark (HOR-527).
    let best: Enemy | null = null;
    let bestD2 = 0;
    for (const e of world.enemies) {
      if (!isTarget(e) || skip?.has(e)) continue;
      const d = d2(e);
      if (d < range * range && !shrugsOff(world, e) && (!best || d < bestD2)) {
        best = e;
        bestD2 = d;
      }
    }
    return best ? [best] : [];
  }
  return world.enemies
    .filter((e) => isTarget(e) && !skip?.has(e) && d2(e) < range * range && !shrugsOff(world, e))
    .sort((a, b) => d2(a) - d2(b))
    .slice(0, count);
}

export function randomEnemies(world: World, count: number, range: number) {
  const pool = nearestEnemies(world, Infinity, range);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(simRandom() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/**
 * A hit on the hero, after her chance to avoid it (Player.avoidHit); true if it landed. Physical hits do double under a
 * Cursed monster's Amplify Damage; elemental and poison damage don't. An elemental hit names its `element`, for the
 * hero's resistances (resisted).
 */
export function hurtPlayer(world: World, amount: number, physical = true, element: Element | null = null) {
  if (amount <= 0 || world.player.avoidHit?.(world, amount)) return false;
  takeHit(world, amount, physical, element);
  return true;
}

/**
 * A hit that has already had its avoid roll (a melee blow rolls once for all its parts, enemies.ts strike()). Gear's
 * Magic Damage Reduced takes its points off a fire, lightning, cold or magic hit before her resistance does, as D2's
 * (HOR-732: D2MOO SUnitDmg.cpp sgDamageStatTable, DAMAGE_REDUCTION_MAGICAL), and Absorb turns part of what's left of a
 * fire, cold, lightning or magic hit into life; then gear's procs "when struck" roll (gearSkills.ts).
 */
export function takeHit(world: World, amount: number, physical = true, element: Element | null = null) {
  if (amount <= 0 || (DEBUG.god && !PROBE)) return;
  const { player } = world;
  // A summon's body struck (HOR-5200, summonBodies.ts): its own life, by its own rules, none of hers or his.
  if (player.summoned) return player.summoned(world, amount, physical, element, blowNow?.kind ?? null);
  // Terror's caps are the hero's (HOR-5902), not her mercenary's.
  const terror = terrorCaps(world) && !player.hireling;
  const raw = amount * player.damageTaken * (physical ? physicalTaken(player, cursedResist(world), terror) * (player.physicalExposed ?? 1) : 1);
  // D2's points against the hero's life, LIFE_SCALE times D2's.
  const reduced = element && MAGIC_REDUCED.includes(element) && player.magicReduced ? Math.max(0, raw - player.magicReduced * LIFE_SCALE) : raw;
  const dealt = reduced * resisted(player, element, resistPenaltyOf(world, element), terror);
  // A NaN hit is dropped (HOR-5930): landed, her life went NaN, which never falls to 0. Named for the frame's guard.
  if (Number.isNaN(dealt)) return noteNaN(world, `NaN hit on ${player.hireling ? 'the mercenary' : 'the hero'} (${blowNow?.kind ?? 'no blow'}, ${element ?? 'physical'})`);
  const absorbed = absorb(player, element, dealt);
  // A mercenary struck (HOR-1680, merc.ts): his life alone, his own cry, none of what a hit on her sets off.
  if (player.hireling) {
    if (DEBUG.god) return;
    // Bone Armor's bone from his gear's proc (HOR-4479, gearSkills.ts mercBody) takes its share first, as hers does.
    const shielded = player.absorbHit?.(world, dealt - absorbed, element) ?? 0;
    player.life = Math.min(player.maxLife, player.life - dealt + absorbed + shielded);
    player.hurtFlash = 0.15;
    play(`${player.hireling}.hit`, { at: player });
    // His gear's procs when struck (gearSkills.ts, HOR-3552). No monster is named for a hit on him (striker() is the
    // last that struck her, enemies.ts strike), so his roll names none: they go to the nearest (gearSkills.ts mercPassive).
    rollProcs(world, 'struck');
    return;
  }
  // Energy Shield (HOR-2255): her mana takes its share of what's left before her life does.
  const shielded = player.absorbHit?.(world, dealt - absorbed, element) ?? 0;
  const taken = dealt - absorbed - shielded;
  // The balance probe counts what god mode spares her too.
  if (PROBE) probeTaken(world, taken, element, undefined, amount, true, raw);
  if (DEBUG.god) return;
  // What dealt it, for the death screen (HOR-963).
  noteHit(world, taken, element ?? 'physical');
  player.life -= taken;
  if (absorbed > 0) player.life = Math.min(player.maxLife, player.life + absorbed);
  hitRecovery(player, taken);
  player.hurtFlash = 0.15;
  play(`${player.cls}.hit`);
  rumble('hit');
  // Her gear's procs when struck, on the monster that struck her, as D2 casts them (HOR-6139: Brand's Amplify Damage).
  rollProcs(world, 'struck', striker() ?? undefined);
  // What she has that answers a hit landing (HOR-2581, Player.onStruck): a Reactive armor, Spikes. Each is told the
  // blow it's part of, if any (asBlow), so it can answer a blow once and leave an aura's tick alone.
  if (player.onStruck && taken > 0) {
    const by = striker();
    const blow = blowNow && { ...blowNow };
    for (const hook of Object.values(player.onStruck)) hook(world, taken, element, by, blow);
    if (blowNow) blowNow.first = false;
  }
}

/** The monster's blow landing now (asBlow), or null. */
let blowNow: Blow | null = null;

/** Lands `parts` as one blow of `kind` on her (HOR-2581): the struck hooks see each part as the same blow (types.ts Blow). */
export function asBlow(kind: Blow['kind'], parts: () => void) {
  blowNow = { kind, first: true };
  try {
    parts();
  } finally {
    blowNow = null;
  }
}

/**
 * What's left of a physical hit through her Damage Reduced (Player.damageReduced), as D2's: physical alone, capped at
 * MAX_DAMAGE_REDUCTION (D2MOO SUnitDmg.cpp sgDamageStatTable, its Dam row's nMaxResValue 50, HOR-747). A monster's
 * curse takes its `lowered` points off the sum first (playerAfflictions.ts cursedResist, HOR-1012), as D2's lower the
 * same stat before SUNITDMG_ApplyResistancesAndAbsorb clamps it: a sum under 0 stops at −100, twice the blow. In a
 * Terror tier (`terror`) the cap is Terror's 75% (terrorCaps.ts, HOR-5902).
 */
export function physicalTaken(player: Pick<Player, 'damageReduced'>, lowered = 0, terror = false) {
  const points = (player.damageReduced ?? 0) - lowered;
  return 1 - (points > 0 ? Math.min(points, reducedCap(terror)) : Math.max(points, MIN_RESIST)) / 100;
}

/** Damage Reduced's most: D2's 50%, Terror's 75% in a tier run (HOR-5902). */
export const reducedCap = (terror = false) => (terror ? TERROR_CAPS.damageReduced : MAX_DAMAGE_REDUCTION);

/** Her Damage Reduced before its cap, whole percent (HOR-9016): what the character screen shows past reducedCap, as a resistance's total. */
export const reducedTotal = (player: Pick<Player, 'damageReduced'>) => Math.round(player.damageReduced ?? 0);

/** The hits Magic Damage Reduced takes its points off (DAMAGE_REDUCTION_MAGICAL): not poison's, nor a physical one. */
const MAGIC_REDUCED: readonly Element[] = ['fire', 'lightning', 'cold', 'magic'];

// D2's resistances: 75% at most, raised by +% to Maximum Resist, never past 95%; -100% at the least. A Terror tier's are
// 87.5% and 97.5% (terrorCaps.ts, HOR-5902).
const MAX_RESIST = 75;
export const HARD_MAX_RESIST = 95;
const MIN_RESIST = -100;

/** The resistances a difficulty's ResistPenalty lowers (difficultylevels.txt): not magic's. */
const PENALIZED: readonly Element[] = ['fire', 'cold', 'lightning', 'poison'];

/**
 * What's left of a hit of `element` after the hero's resistance. D2 adds up a resistance's sources (gear, a Paladin's
 * resist auras) and caps the total at 75% plus their +% to Maximum Resist, never past 95%: Resist Fire on top of
 * gear's 40% fire resistance leaves no more than a quarter of a fire hit, not a share of a share of it. `penalty` is the
 * difficulty's ResistPenalty (difficulty.ts: -40 on Nightmare, -100 on Hell), added to the four elements' sources
 * before the cap, as D2 does (HOR-178). `terror`: a Terror tier's caps (resistCap).
 */
export function resisted(player: Player, element: Element | null, penalty = 0, terror = false) {
  return element ? 1 - heroResistance(player, element, penalty, terror) / 100 : 1;
}

/**
 * The hero's resistance to `element` in percent, as resisted() takes it off a hit and the character screen shows it
 * (HOR-1026): her sources plus `penalty` (resistPenaltyOf), within -100 and her maximum (resistCap).
 */
export function heroResistance(player: Pick<Player, 'resist' | 'maxResist'>, element: Element, penalty = 0, terror = false) {
  return Math.max(MIN_RESIST, Math.min(resistTotal(player, element, penalty), resistCap(player, element, terror)));
}

/** Her sources of resistance to `element` plus `penalty`, before her maximum caps them: what the screen's hover says is over the cap (HOR-2602). */
export const resistTotal = (player: Pick<Player, 'resist'>, element: Element, penalty = 0) =>
  (player.resist?.[element] ?? 0) + (PENALIZED.includes(element) ? penalty : 0);

/**
 * Her maximum resistance to `element`: 75%, raised by +% to Maximum Resist, never past 95%; in a Terror tier
 * (`terror`) 87.5% and 97.5% (HOR-5902).
 */
export const resistCap = (player: Pick<Player, 'maxResist'>, element: Element, terror = false) =>
  Math.min((terror ? TERROR_CAPS.maxResist : MAX_RESIST) + (player.maxResist?.[element] ?? 0), terror ? TERROR_CAPS.hardMaxResist : HARD_MAX_RESIST);

/**
 * What lowers her resistance to `element` in `world`: the difficulty's ResistPenalty (difficulty.ts; a Terror tier
 * plays on Hell's), and a monster's Conviction she stands in, on fire, cold and lightning (monsterAuras.ts, HOR-455).
 */
export function resistPenaltyOf(world: Pick<World, 'difficulty'> & Partial<Pick<World, 'afflictions'>>, element: Element | null) {
  return DIFFICULTY[world.difficulty].resistPenalty - convicted(world, element);
}

/** D2 caps Absorb's percent at 40. */
export const MAX_ABSORB = 40;

/**
 * D2's Absorb of an element's hit, after resistance: its percent of the hit, then its flat points (and per character
 * level) of what's left, each turned into life. Returns how much of `dealt` it took.
 */
function absorb(player: Player, element: Element | null, dealt: number) {
  const a = element && player.absorb?.[element];
  if (!a || dealt <= 0) return 0;
  const share = (dealt * Math.min(MAX_ABSORB, Math.max(0, a.percent))) / 100;
  const points = (a.flat + Math.floor((a.perLevel * player.level) / 8)) * LIFE_SCALE;
  return share + Math.min(dealt - share, Math.max(0, points));
}

/** D2 knocks a hero into her get-hit on a hit of at least this share of her maximum life. */
const HIT_RECOVERY_SHARE = 1 / 12;

/**
 * D2's hit recovery, as a flinch: a hit that takes `taken` (at least a twelfth of her maximum life) plays her get-hit
 * (GH) for D2's hit recovery (getHitDuration): at 0% Faster Hit Recovery 2·frames − 1 of its 25 frames a second (the GH
 * plays at half speed: a Sorceress's 8 frames are 15, 0.6 s; a Barbarian's 5 are 9). Unlike D2's it never holds her:
 * she runs on and her skills fire on their cooldowns under it, as a cast plays over the run (Game.ts animateCast), and
 * the next cast, a kick or a block takes over from it. It cuts a plain cast animation short, as D2's does, but no
 * skill's own (a Whirlwind, a Leap) nor a kick or a block, and doesn't start again under itself, so blows raining in
 * don't keep her frozen. True if it started.
 */
export function hitRecovery(player: Player, taken: number) {
  const frames = player.getHitFrames;
  if (!frames || (player.action && !player.action.cast) || taken < player.maxLife * HIT_RECOVERY_SHARE) return false;
  player.action = { mode: 'GH', time: 0, duration: getHitDuration(frames, player.fhr ?? 0) };
  return true;
}

/**
 * D2 1.14's get-hit in seconds, `frames` a direction at `fhr`% Faster Hit Recovery (HOR-1367): it plays at half speed
 * plus its effective FHR, 120 × FHR / (120 + FHR) as D2 diminishes it, so 100 / (50 + that) times its frames, less the
 * last, at 25 frames a second. A Sorceress's 8 frames are 15 at 0%, 13 at 12% (a Grand Charm of Balance), 9 at 40%.
 */
export function getHitDuration(frames: number, fhr: number) {
  const effective = fhr > 0 ? Math.floor((120 * fhr) / (120 + fhr)) : 0;
  return (Math.ceil((frames * 100) / (50 + effective)) - 1) / D2_FPS;
}

/** D2 blocks at most three blows in four. */
const MAX_BLOCK = 75;
/** When the hero may block again, per run. */
const blockReady = new WeakMap<World, number>();
sumState('block', (world) => blockReady.get(world));
/**
 * D2 plays the block (BL) at half speed: its COF's frames take 2·frames − 1 of D2's 25 a second (a Paladin's 3 are 5
 * frames, a Necromancer's 6 are 11). A hero whose BL hasn't loaded blocks as a Sorceress's 5.
 */
export const BL_FRAMES = 5;
/** The block's rate in percent before Faster Block Rate: half, or whole under Holy Shield (nBlockRateBonus). */
const BLOCK_RATE = 50;
const HOLY_BLOCK_RATE = 100;

/**
 * D2's chance to block with a shield: its Chance to Block × (Dexterity − 15) / (character level × 2), whole percent
 * and at most 75%, a third of it while she runs; a hero without a shield, or with no more than 15 Dexterity, never
 * blocks. Holy Shield's Chance to Block adds to the shield's before Dexterity and level weigh it, so the two together
 * are held to D2's 75% too. A Paladin with no shield worn blesses the Buckler every Paladin starts with, the one he's
 * drawn with: armor.txt gives a Buckler no Chance to Block of its own, so his class's BlockFactor carries it.
 */
export function blockChance(player: Player) {
  const skill = player.skillBlock ?? 0;
  const block = (player.block || (skill > 0 ? blockFactor(player.cls) : 0)) + skill;
  const dexterity = player.dexterity ?? 0;
  if (block <= 0 || dexterity <= 15) return 0;
  const chance = Math.min(MAX_BLOCK, Math.floor((block * (dexterity - 15)) / (player.level * 2)));
  return (player.stillFor > 0 ? chance : Math.floor(chance / 3)) / 100;
}

/** The most Weapon Block turns aside, whatever its level and gear's +skills. */
export const MAX_WEAPON_BLOCK = 0.65;

/**
 * The Assassin's Weapon Block chance as her roll uses it (assassin.ts block) and the character screen shows it
 * (HOR-6793): her passive's, held to MAX_WEAPON_BLOCK.
 */
export const weaponBlockChance = (player: Player) => Math.min(MAX_WEAPON_BLOCK, player.weaponBlock ?? 0);

/**
 * D2's block in seconds, `frames` a direction of the hero's BL (BL_FRAMES when it hasn't loaded) at `fbr`% Faster Block
 * Rate, `holy` under Holy Shield: blockHit's time, and the character screen's block frames and breakpoints (HOR-5891).
 */
export function blockDuration(frames: number, fbr: number, holy: boolean) {
  const faster = Math.max(0, fbr);
  const rate = Math.floor((256 * (holy ? HOLY_BLOCK_RATE : BLOCK_RATE) + 256 * Math.floor((120 * faster) / (120 + faster))) / 100);
  return (Math.ceil((256 * frames) / rate) - 1) / D2_FPS;
}

/**
 * Whether the hero's shield turns aside the melee blow or missile reaching her, playing D2's block (BL). While it
 * plays she can't block again. Faster Block Rate shortens it as D2's does (HOR-732): the block plays at
 * (50 + 120·FBR/(120+FBR))% of its rate, (100 + …)% under Holy Shield, and lasts ⌈256·frames / rate⌉ − 1 frames (D2MOO
 * Units.cpp UNITS_UpdateBlockAnimRateAndVelocity): a Sorceress's 9 frames at 0%, 7 at 15%, 5 at 48%, 3 at 200%.
 */
export function blockHit(world: World) {
  const { player } = world;
  // D2's hirelings never block, the Iron Wolf's shield giving him its Defense and resistances alone (HOR-1684).
  if (player.hireling) return false;
  const chance = blockChance(player);
  if (chance <= 0 || world.time < (blockReady.get(world) ?? 0) || simRandom() >= chance) return false;
  const time = blockDuration(player.blockFrames ?? BL_FRAMES, player.fasterBlock ?? 0, (player.skillBlock ?? 0) > 0);
  blockReady.set(world, world.time + time);
  // Over the run, the idle or a flinch; a skill's own animation (a Whirlwind, a Charge) plays on.
  if (!player.action || player.action.mode === 'GH') player.action = { mode: 'BL', time: 0, duration: time };
  player.onBlock?.(world);
  return true;
}

/**
 * Fire Enchanted: it bursts into flame as it dies, if she's close, as physical damage and the same again as fire (D2's
 * CastCorpseExplode), each taken as its own: Damage Reduced the one, her fire resistance the other.
 */
function fireBlast(world: World, e: Enemy) {
  spawnMissile(world, 'explodingarrowexp', e.x, e.y, { side: 'foe' });
  play('missile.explodingarrowexp.travel', { at: e });
  const { player } = world;
  struckBy(e, 'Fire Enchanted');
  if (PROBE) takenFrom('fire enchanted death');
  if (SimMath.hypot(player.x - e.x, player.y - e.y) >= FIRE_BLAST_RADIUS + player.radius) return;
  const blast = enchantedBurst(world.difficulty, e, 'fire');
  if (blast <= 0 || player.avoidHit?.(world, blast)) return;
  takeHit(world, blast, true);
  takeHit(world, blast, false, 'fire');
}

/**
 * The deepest a Cold Enchanted elite stands in D2 1.14d: Hell's deepest area (levels.txt MonLvl3Ex 85, terror.ts
 * TERROR_FROM) and a unique's 3 (experience.ts ELITE_LEVELS). Read as it's asked: the modules load in a cycle.
 */
const deepestEnchanted = () => TERROR_FROM + ELITE_LEVELS.unique;

/**
 * How long Cold Enchanted's nova chills, in seconds, before her cold resistance (playerAfflictions.ts coldLength):
 * missiles.txt coldunique's ELen 75 frames and ELevLen1-3's 25 more a level, at half the monster's level as
 * CastColdUniqueMissile casts it (HOR-1343). D2MOO SUnitDmg.cpp chills a player for that, no divisor. A Normal Act I
 * unique of level 8 chills for 6 s, a level 84 Hell one for 44 s. It was a flat 3 s. Its length goes no further than
 * D2's deepest one's, 46 s (deepestEnchanted), though its burst's damage does (HOR-8231): a Terror tier's level, 85 and
 * the tier, took it past anything D2 has, 112 s at tier 133, and as long with Half Freeze Duration on Hell's penalty.
 */
export function enchantedChill(e: Pick<Enemy, 'enchanted'>) {
  const level = Math.max(Math.floor(Math.min(e.enchanted?.level ?? 1, deepestEnchanted()) / 2), 1);
  return (75 + 25 * (level - 1)) / D2_FPS;
}

/** Cold Enchanted: a frost nova as it dies, all cold (HOR-1004), chilling whatever it reaches. */
function frostNova(world: World, e: Enemy) {
  const shard = enchantedBurst(world.difficulty, e, 'cold');
  const chill = enchantedChill(e);
  for (let i = 0; i < FROST_NOVA_SHARDS; i++) {
    fireMissile(world, 'coldunique', e.x, e.y, (i / FROST_NOVA_SHARDS) * Math.PI * 2, 0, { type: 'cold', damage: shard, duration: chill }, { by: e });
  }
}

/** The hero's kick lands on a prop (kick.ts): it breaks or opens, with its D2 sound and animation, and drops its loot. */
export function breakProp(world: World, e: Enemy) {
  if (e.dead || e.rank !== 'breakable') return;
  e.life = 0;
  kill(world, e);
}

/**
 * The act boss has fallen and the field falls with him (HOR-489, stage.ts): `e` dies where it stands, as any kill does
 * (its cry, its body, its experience gem, the kill counted), but drops nothing else: no item, gold or chest, so the
 * floor holds only the boss's loot. Fire and Cold Enchanted don't burst: the breather hurts no one.
 */
export function fallAtActEnd(world: World, e: Enemy) {
  if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss') return;
  e.life = 0;
  kill(world, e, false);
}

function kill(world: World, e: Enemy, loot = true) {
  e.dead = true;
  // A demon hole's pit lords drop nothing (HOR-6185, D2's UNITFLAG_NOTC).
  if (e.noDrop) loot = false;
  monsterSound(e, 'death', { delay: (e.type.soundTiming?.deathDelay ?? 0) / D2_FPS });
  if (e.vanish) spawnMissile(world, e.vanish, e.x, e.y, { side: 'foe' });
  // Gear's kill events fire on the hero's own kills only, as D2's: an item's kill event goes to the unit that landed the
  // killing blow (D2MOO SUnitDmg.cpp: UNITEVENT_KILL on the attacker), so a summon's, a Valkyrie's, a Hydra's or a
  // trap's kill (World.ally) is no kill of hers (HOR-1196).
  const own = !world.ally;
  // Gear's Slain Monsters Rest in Peace: its body falls and fades as any does, but it's no corpse: no shaman raises it,
  // and no corpse skill (Corpse Explosion, Find Item, Redemption...) finds it.
  if (own && world.player.restInPeace && e.rank !== 'breakable') e.restInPeace = true;
  const corpse = e.vanish ? null : spawnCorpse(world, e, endBody(world, e));
  // Shattered (HOR-4953), it leaves no body to see, but its corpse lies there all the same: D2 leaves none, and taking
  // it would cost the Necromancer, Corpse Explosion and the corpse eaters theirs.
  if (corpse && shatteredBodies.has(e)) corpse.sprite.visible = false;
  // Some die under an effect of their own (HOR-4954).
  if (!e.vanish) deathEffect(world, e);
  if (!e.restInPeace) addRemains(world, e, corpse);
  e.sprite.destroy();
  if (loot && e.mods.includes('fire') && enchantedBursts(e)) fireBlast(world, e);
  if (loot && e.mods.includes('cold') && enchantedBursts(e)) frostNova(world, e);
  // Each drop lies at the first free spot round the body, as D2's (HOR-4955, dropSpots.ts), not on a heap.
  const spot = () => dropSpot(world, e.x, e.y);
  if (e.rank === 'breakable') {
    // Nothing drops once Tools of the Trade's run is won (HOR-8942), below.
    if (world.craft?.won) return;
    const at = spot();
    if (e.opens !== undefined) dropContainerLoot(world, at.x, at.y);
    else dropLoot(world, at.x, at.y);
    // In the Pit a barrel holds its potions alone (HOR-8179, pickups.ts dropGold): no item, its roll kept.
    if (simRandom() < ITEM_CHANCE.breakable && !pitTier(world)) {
      const item = spot();
      dropItem(world, item.x, item.y, { source: 'breakable', minRarity: 'magic' });
    }
    return;
  }
  if (PROBE) probeKill(world, e);
  world.kills++;
  // Cain's quests (HOR-1633): a named monster's fall, an act boss's or the Cow King's; never the end wave's.
  world.quests?.slainMonster(world, e, loot);
  // Krampus (HOR-9088): felled by any hand, his present goes to the Stolen Presents; not in the act's last wave.
  if (e.krampus && loot) world.krampusFell?.(e);
  // Gear's Life after each Kill, and after each Demon Kill on a demon (HOR-754: both, as D2's two item events).
  const { player } = world;
  const heal = own ? (player.lifeAfterKill ?? 0) + (e.type.demon ? (player.lifeAfterDemonKill ?? 0) : 0) : 0;
  if (heal && player.life > 0) player.life = Math.min(player.maxLife, player.life + heal);
  // And Mana After Each Kill, into ?mana's pool (HOR-570) or Energy Shield's (HOR-4932).
  if (own && player.life > 0) gainMana(world, manaFuel(world)?.afterKill ?? 0, 'kills');
  // And gear's skill when you kill an enemy (HOR-1019: Executioner's Justice's Decrepify), cast after the frame's hits.
  // A mercenary's kill rolls his gear's (world.player is him while he acts, HOR-3552); a minion's rolls none.
  if ((own || player.hireling) && player.life > 0) rollProcs(world, 'kill');
  if (e.summoned) return;
  // Nothing drops once Tools of the Trade's run is won (HOR-8942, the lead's call of 2 Dec): its log ended as The Smith
  // fell and nothing is picked up after (pickups.ts updatePickups, HOR-8759), so the monsters still dying under his
  // portals (a burn, a missile on its way, her mercenary) laid loot she could see and never take. The kill counts.
  if (world.craft?.won) return;
  // Now and then a potion, as D2's monsters drop them, at a quarter of D2's share (HOR-5297).
  dropPotion(world, e);
  // Tools of the Trade's run (HOR-8111, craftRun.ts craftLoot): no experience, gold or Codex; very rarely an item, and
  // a smith's essences as he falls (its waves' ends pay the rest, craftWaveLoot).
  if (world.craft) {
    if (loot) craftLoot(world, e, spot, tierItemLevel(world.terror?.level ?? MAX_ITEM_LEVEL), (at) => void dropItem(world, at.x, at.y, e.rank === 'normal' ? DROPS.horde : DROPS.champion, eliteLevels(e)));
    return;
  }
  // Less, as in D2, when the hero is far above its level (HOR-126); its gem looks its whole worth (HOR-410). A Terror
  // tier pays more of both by its number, and more gold piles by its affixes: D2's NoDrop at /players 3, 5 or 7 (HOR-549,
  // HOR-5245, terrorAffixes.ts). Its items come at terrorShare of Hell's chances, growing with the tier (HOR-972).
  const pay = runPay(world);
  spawnGem(world, e.x, e.y, killExperience(world, e) * pay.experience, e.xp * pay.experience);
  if (!loot) return;
  // A Terror tier as the Pit (HOR-8179, pit.ts pitTier): its monsters drop nothing but potions (above) and the
  // Pandemonium keys; its act boss pays it all as he falls.
  const pit = pitTier(world);
  // The Horadric Codex (HOR-2581, codexDrop.ts): a skill modifier point, rare, by Magic Find and the runs without one;
  // in the Pit the act boss's alone.
  if ((!pit || e.rank === 'actBoss') && rollCodex(world, e, dropFind(world).magicFind + pay.magicFind + DEBUG.mf)) {
    const at = spot();
    layItem(world, codexItem(), at.x, at.y, false, 'codex');
  }
  // Caught, the treasure thief pays on the spot (HOR-2552): his gold and item rolls, and no chest.
  if (e.thief) return payThief(world, e, DROPS.champion, eliteLevels(e));
  const pack = packs.get(e);
  const chest = !(pack && chestless.has(pack));
  const lastOfPack = e.rank === 'champion' && chest && !pack?.some((o) => o !== e && !o.dead);
  // A chest's value marks an act boss's: only those roll 3 or 5 level-ups (HOR-117).
  // In the Pit an elite's chest still comes: opened, it evolves a ready skill, else gives potions (HOR-8179; the owner, 18
  // Nov), never level-ups, gold or an item (Game.ts openNextChest, upgrades.ts openPitChest). The act boss's is his.
  if (lastOfPack || (e.rank === 'boss' && chest) || e.rank === 'actBoss') {
    const at = spot();
    spawnPickup(world, 'chest', at.x, at.y, e.rank === 'actBoss' ? 1 : boonChestRolled(world) ? BOON_CHEST : 0);
  }
  if (e.rank === 'actBoss') {
    const gold = spot();
    // In the Pit a quarter of the clear's gold piles in one pile (HOR-8179, find.ts pitPile; the owner, 17 Nov: "Yes, a
    // quarter"), at her Gold Find and the tier's as she picks it up. Over Hell's gold, which spawnPickup puts on every
    // pile: the clear's was measured as picked up.
    const pile = pit ? pitPile(world.terror!.tier, pay.drops) / DIFFICULTY[world.difficulty].gold : 200;
    spawnPickup(world, 'gold', gold.x, gold.y, pile);
    // At its own monster level, as D2's: Baal's drop can be a unique Normal's monsters never reach. Its bases are its
    // treasure class's on the difficulty (HOR-220): Andariel (N) drops from Act 2 (N) Equip A.
    // Risen to meet the hero (HOR-456), it drops at the level it stood at, as D2R's terrorized monsters do; a Terror
    // tier's (HOR-558) at his level there, up to 99.
    const own = Math.min(MAX_ITEM_LEVEL, actBossItemLevel(world.act, world.difficulty) + eliteLevels(e));
    const itemLevel = world.terror ? Math.max(own, tierItemLevel(tierBossLevel(world.terror.tier) + eliteLevels(e))) : own;
    const at = { itemLevel, treasureLevel: actBossTreasureLevel(world.act, world.difficulty) };
    // A Pandemonium level's uber (HOR-6176) drops his organ in his items' place, every time, as D2's treasure class has
    // it alone (treasureclassex.txt Uber Andariel, Uber Duriel, Uber Izual: Picks 1, NoDrop 0).
    if (e.organ) {
      const organ = spot();
      layItem(world, pandemoniumItem(e.organ, newId()), organ.x, organ.y, false, 'organ');
    } else {
      const quest = spot();
      dropItem(world, quest.x, quest.y, { ...DROPS.actBossQuest, ...at });
      const second = spot();
      const item = dropItem(world, second.x, second.y, { ...DROPS.actBoss, ...at });
      // In the Pit, one more of his ordinary drop every PICK_TIERS tiers (HOR-8179, items.ts bossPicks): his quest drop
      // and these are the tier's items.
      for (let n = pit ? bossPicks(world.terror!.tier) - 2 : 0; n > 0; n--) {
        const more = spot();
        dropItem(world, more.x, more.y, { ...DROPS.actBoss, ...at });
      }
      // A Terror tier's boss's Larzuk's Essence (HOR-4663), on its own roll, by Magic Find as the Codex's.
      const essence = spot();
      dropEssence(world, essence.x, essence.y, dropFind(world).magicFind + pay.magicFind + DEBUG.mf, item.level);
      // And Charsi's Burning Essence of Terror (HOR-6256): one always, a second at Larzuk's Essence's chance; in Acts III
      // and IV, whose tiers drop no key, one more (HOR-6864).
      const terror = spot();
      dropTerrorEssences(world, terror.x, terror.y, dropFind(world).magicFind + pay.magicFind + DEBUG.mf, item.level, simRandom, true);
    }
    world.events.push({ type: 'actCleared' });
  } else if (e.rank === 'boss') {
    // No gold pile in the Pit (HOR-8179): his roll kept.
    const gold = spot();
    if (!pit) spawnPickup(world, 'gold', gold.x, gold.y, 50);
    // One with its own treasure class (the Cow King, acts/cows.ts) drops by it instead, at the level it names. Any other
    // at its D2 monster level, the area's + 3 (HOR-262).
    const own = e.treasure;
    // The Diablo Clone (HOR-406) drops Annihilus, every time (treasureclassex.txt ROP (H)), and nothing else: Game.ts
    // lays it, as his Stone of Jordan's ledger is the save's.
    if (e.clone) world.events.push({ type: 'cloneSlain', x: e.x, y: e.y });
    // Uber Tristram's three (HOR-6185) have no treasure class: with the last, Game.ts lays the Torch and the Standard.
    else if (e.prime) world.events.push({ type: 'primeSlain', x: e.x, y: e.y });
    // A random unique's keeps the elites' share of it (HOR-961); a named one's all of it, but in a Terror tier; none in
    // the Pit (HOR-8179).
    else if (simRandom() < (own?.chance ?? ITEM_CHANCE.boss) * (e.randomUnique ? eliteShare(world) : own ? 1 : terrorShare(world)) && !pit) {
      const at = spot();
      dropItem(world, at.x, at.y, own?.drop ?? (e.randomUnique ? { ...DROPS.superUnique, source: 'randomUnique' } : DROPS.superUnique), eliteLevels(e));
    }
    // The Cow tier's King is its boss, in an act boss's place (stage.ts): Charsi's Burning Essence of Terror as an act
    // boss's (HOR-6256, HOR-7013), one always, a second at Larzuk's Essence's chance, at his treasure's item level.
    if (world.terror && e === world.cowKing) {
      const terror = spot();
      dropTerrorEssences(world, terror.x, terror.y, dropFind(world).magicFind + pay.magicFind + DEBUG.mf, own?.drop?.itemLevel ?? MAX_ITEM_LEVEL);
    }
    // A Pandemonium key (HOR-6157, pandemonium.ts): the Countess's, the Summoner's or Nihlathak's, in a Terror tier alone,
    // on its own roll beside his items (?keys in a dev build: every time), one key, two or rarely three (HOR-6949).
    // The Pit's holders at half (pit.ts PIT_KEY_SHARE: The Siege is the keys' farm), The Infernal Siege's at its bonus.
    const keyBonus = pit ? PIT_KEY_SHARE : world.siege?.infernal ? INFERNAL_KEYS : 1;
    // The bonus after the chance's cap (HOR-8246): The Infernal Siege's past it a second drop at the part over 1.
    const drops = e.key && world.terror ? keyDrops(import.meta.env.DEV && DEBUG.keys ? 1 : keyChance(e.key, world.terror.tier, keyBonus), simRandom()) : 0;
    for (let d = 0; d < drops; d++) {
      for (let n = keyCount(simRandom()); n > 0; n--) {
        const at = spot();
        layItem(world, pandemoniumItem(e.key!, newId()), at.x, at.y, false, 'key');
      }
    }
  } else if (simRandom() < 0.02 * pay.drops && !pit) {
    const at = spot();
    spawnPickup(world, 'gold', at.x, at.y, 1 + Math.floor(simRandom() * 3));
  }
  // None of the field's items in the Pit (HOR-8179).
  if (pit) return;
  // A champion's at the area's level + 2, as D2's.
  if (e.rank === 'champion' && simRandom() < ITEM_CHANCE.champion * eliteShare(world)) {
    const at = spot();
    dropItem(world, at.x, at.y, DROPS.champion, eliteLevels(e));
  }
  if (e.rank === 'normal') hordeItem(world, e);
}

/**
 * The death of the kind whose body `e` leaves, as D2's monstats SplEndDeath has a Fetish Shaman die as its Fetish
 * (HOR-4954), once that kind's look is in; else null, and it falls as itself.
 */
function endBody(world: World, e: Enemy) {
  const kind = e.type.endDeath;
  if (!kind || e.rank === 'breakable') return null;
  // In a lockstep run timed by the other kind's timings whatever the bank holds (timings.ts timedAnim, HOR-7987): its
  // fall's length decides when the body lies and counts as a corpse, and read from the bank alone it went by whether that
  // kind's art had loaded on this machine.
  const look = monsterType(kind).look;
  return timedAnim(look, 'DT', world.monsters.anims?.(look)?.DT, e, () => ({ frames: [[e.sprite.texture]], directions: 1, framesPerDirection: 1, anchorX: e.sprite.anchor.x, anchorY: e.sprite.anchor.y })) ?? null;
}

/**
 * Now and then one of the horde drops a magic item (or a rare), likelier the higher its level, at most one every
 * NORMAL_ITEM_GAP seconds.
 */
function hordeItem(world: World, e: Enemy) {
  // A Terror tier's as Hell's (HOR-972): its NoDrop pays gold, not items.
  if (world.time - (lastNormalItem.get(world) ?? -Infinity) < NORMAL_ITEM_GAP / terrorShare(world)) return;
  if (simRandom() >= ITEM_CHANCE.normal * magicLevelBoost(monsterLevel(world, e))) return;
  lastNormalItem.set(world, world.time);
  // A unique's minion drops at the area's level + 3, as D2's (HOR-262); the rest of the horde at the area's.
  const at = dropSpot(world, e.x, e.y);
  dropItem(world, at.x, at.y, DROPS.horde, eliteLevels(e));
}
