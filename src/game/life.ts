import { installedClasses } from './classes/warlockInstalled.ts';
import { fitNumber } from './numberText.ts';
import type { ClassName } from './classes/kit.ts';
import { TERROR_CAPS } from './terrorCaps.ts';
import type { Player } from './types.ts';

/**
 * The hero's life, D2's way (HOR-151). A D2 character starts with charstats.txt's Vitality plus hpadd in life, gains
 * LifePerLevel every level and LifePerVitality for every point of Vitality she adds; both are stored in fourths of a
 * life. Here the Vitality she adds is HOR-120's level-up picks and Charsi's starting points (HOR-123), five a pick or
 * rank as a D2 level's stat points. Gear's +Life and Life per Level add their D2 points at LIFE_SCALE (HOR-732), and a
 * unique's +Vitality at LifePerVitality like these (items.ts); the Vitality passive's flat +20 a level comes in as Life
 * (upgrades.ts).
 *
 * Every number is LIFE_SCALE times D2's. The hero used to start every class on 100 life; twice D2's keeps that the
 * average over the seven classes (80 for the Sorceress, 90 the Necromancer, 100 the Amazon and Assassin, 110 the
 * Barbarian, Paladin and Druid), keeps D2's differences between them, and grows each by D2's own ratios: a Druid 3 a
 * level and 4 a point of Vitality, a Barbarian 4 and 8 (the Sorceress's and the Necromancer's are the median class's,
 * below). Whole numbers too, as the life globe prints them.
 *
 * D2 gives five stat points a level as well, which a run doesn't until the build is full; monsters past Act I's
 * levels on Normal stood in for the Vitality they would buy by hitting for less (difficulty.ts monsterHitShare), and
 * since HOR-457 take only a quarter-power of that share (hitShare): now that she levels where D2's character would
 * (HOR-450), her gear's +Life brings her to about a D2 character's life at her level.
 */
export const LIFE_SCALE = 2;

/**
 * charstats.txt (LoD 1.14): starting Vitality, hpadd, and LifePerLevel and LifePerVitality in fourths. All D2's but the
 * Sorceress's and the Necromancer's life a level and a point of Vitality (the user, 24 Oct, HOR-2962 and HOR-2963, the
 * Necromancer's beside his line). The Sorceress's: D2's 4 and 8, the least of the seven,
 * are the median class's 8 and 12 here (the Amazon's, the Assassin's and the Paladin's), as she died twice as often as
 * the median class in the careers, most of it to lightning blows of 1,000-1,900 on her 1,000-1,500 life in Hell. Her
 * start (Vitality 10, hpadd 30) stays D2's.
 */
const CHARSTATS = installedClasses<Record<ClassName, { vit: number; hpadd: number; lifePerLevel: number; lifePerVitality: number }>>({
  warlock: { vit: 25, hpadd: 30, lifePerLevel: 8, lifePerVitality: 12 },
  amazon: { vit: 20, hpadd: 30, lifePerLevel: 8, lifePerVitality: 12 },
  assassin: { vit: 20, hpadd: 30, lifePerLevel: 8, lifePerVitality: 12 },
  barbarian: { vit: 25, hpadd: 30, lifePerLevel: 8, lifePerVitality: 16 },
  druid: { vit: 25, hpadd: 30, lifePerLevel: 6, lifePerVitality: 8 },
  // The Necromancer's life a level and a point of Vitality are the median class's, not D2's 6 and 8 (the owner, 24 Oct,
  // HOR-2963): his life was three quarters of the median class's from Hell on, and the worst uniques' blows felled him
  // in half as many (tools/balance/hero-guard.ts). His start stays D2's.
  necromancer: { vit: 15, hpadd: 30, lifePerLevel: 8, lifePerVitality: 12 },
  paladin: { vit: 25, hpadd: 30, lifePerLevel: 8, lifePerVitality: 12 },
  sorceress: { vit: 10, hpadd: 30, lifePerLevel: 8, lifePerVitality: 12 },
});

/** A level-1 hero's life: her class's starting Vitality plus hpadd. */
export const startingLife = (cls: ClassName) => (CHARSTATS[cls].vit + CHARSTATS[cls].hpadd) * LIFE_SCALE;

/** Life a level adds. */
export const lifePerLevel = (cls: ClassName) => (CHARSTATS[cls].lifePerLevel / 4) * LIFE_SCALE;

/** Life a point of Vitality adds. */
export const lifePerVitality = (cls: ClassName) => (CHARSTATS[cls].lifePerVitality / 4) * LIFE_SCALE;

/**
 * Life as D2 prints it, in whole points (HOR-692): "123 / 456", "9,876 / 12.3k" past four digits (HOR-9160). Charsi's ranks past the maximum are worth a share of a
 * rank, so their Vitality adds a share of a point's life, and gear's +Life per level adds fractions too. D2 keeps life
 * in 256ths and shows the whole part; the maximum here is shown so. Life now rounds up, so a hero still standing never
 * reads 0, and never past the maximum shown.
 */
export function lifeText(life: number, maxLife: number): string {
  const [now, max] = lifeShown(life, maxLife);
  return `${fitNumber(now, 4)} / ${fitNumber(max, 4)}`;
}

/** The two whole numbers lifeText prints: life now, rounded up and at most the maximum shown, and the maximum. */
export function lifeShown(life: number, maxLife: number): [number, number] {
  const max = Math.floor(maxLife);
  return [Math.min(max, Math.max(0, Math.ceil(life))), max];
}

/**
 * Her life a second (Player.regen) and the Replenish Life card's share of her maximum life (Player.regenShare, HOR-8669),
 * with gear's Heal Stamina Plus % on it (HOR-5223, Player.regenPercent).
 */
export const liveRegen = (player: Pick<Player, 'regen' | 'regenPercent' | 'regenShare' | 'maxLife'>) =>
  (player.regen + (player.regenShare ?? 0) * player.maxLife) * (1 + (player.regenPercent ?? 0) / 100);

/**
 * `levels` new levels' life, filled as D2 fills it: the maximum and the life she has both rise. Increase Maximum Life
 * (gear's and the Vitality card's, Player.lifePercent) takes its share of it at once (keepGearLife), so a hero read
 * back from her history, whose steps fold in another order, comes to the same life (HOR-8669).
 */
export function gainLevelLife(player: Player, levels = 1) {
  const life = lifePerLevel(player.cls) * levels;
  player.maxLife += life;
  player.life += life;
  if (player.lifePercent) keepGearLife(player);
}

/** `points` of Vitality's life, filled too, Increase Maximum Life's share of it with it (gainLevelLife). */
export function gainVitality(player: Player, points: number) {
  const life = lifePerVitality(player.cls) * points;
  player.maxLife += life;
  player.life += life;
  if (player.lifePercent) keepGearLife(player);
}

/**
 * Life a skill lends for now, by who lends it (HOR-479): the Barbarian's Battle Orders, the Druid's forms and spirits,
 * worn or cast from gear's charges, and gear's own Increase Maximum Life (keepGearLife, HOR-1019). D2 adds their +%
 * maximum life together, each of the same life (the character's own,
 * without what the others lend), so none takes a share of another's. Each is skills.txt's item_maxhp_percent,
 * itemstatcost.txt op 11, a share of maxhp as it stands before the ops that add to it (D2 1.14d's stat list sums the
 * maxhp stat's base value with every item's maxhp first, then runs maxhp's ops on that sum): her class's, her levels'
 * and her own Vitality's life, and gear's +Life with it (Player.gearMaxhp, HOR-5832). Gear's +Vitality (op 9) and
 * Life per Level (op 2) are ops of their own, so no share is taken of their life. HOR-755 read the tables alone and
 * left gear's +Life out too: Call to Arms' "+56%" Battle Orders added 13% to a 23,000-life hero. Each used to take its
 * share of all the rest's, and a Barbarian with Nature's Peace's Oak Sage grew without end, each frame's Battle
 * Orders and Increased Stamina taking a share of the Oak Sage's and it of theirs.
 */
const lentLife = new WeakMap<Player, Map<string, number>>();

/**
 * What op 11 takes its share of: her own life and gear's +Life (Player.gearMaxhp), without gear's +Vitality's and Life
 * per Level's (the rest of Player.gearLife) or what skills lend her.
 */
export const baseLife = (player: Player) => player.maxLife - lentTotal(player) - (player.gearLife ?? 0) + (player.gearMaxhp ?? 0);

/** All the life lent to the hero now. */
export function lentTotal(player: Player): number {
  let total = 0;
  for (const life of lentLife.get(player)?.values() ?? []) total += life;
  return total;
}

/**
 * Gear's Increase Maximum Life (HOR-1019): uniques' item_maxhp_percent, the same stat as Battle Orders' and as op 11 a
 * share of the same life, lent at the gear's sum (Player.lifePercent, items.ts applyGear) of her own life as it is now.
 * Doombringer's 20% on a level-1 Paladin's 110 is 22 more.
 */
export function keepGearLife(player: Player) {
  lendLife(player, 'gear', (player.lifePercent ?? 0) / 100);
}

/**
 * What's lent to the hero now, for a preview to put back as it was (heroStats.ts withGear, whose gear swap lends gear's
 * share and undoes it): a call puts the lent life back, the maximum it's part of being the preview's to restore.
 */
export function keepLent(player: Player): () => void {
  const lent = lentLife.get(player);
  const copy = lent && new Map(lent);
  return () => {
    if (copy) lentLife.set(player, copy);
    else lentLife.delete(player);
  };
}

/**
 * Lends `share` of the hero's own life (lentTotal's left out) as `from`'s, in place of what `from` lent before: the
 * maximum rises or falls by the difference. Life it adds comes filled, unless `fill` is false (a share that rises and
 * falls with where she stands or how hurt she is, which filled would heal her each time it rose, HOR-2581); life it
 * takes away leaves what fits. Returns what `from` lends now.
 */
export function lendLife(player: Player, from: string, share: number, fill = true): number {
  return lendPoints(player, from, share ? Math.round(baseLife(player) * share) : 0, fill);
}

/** Lends `life` points as `from`'s, in place of what `from` lent before, as lendLife does a share. Returns `life`. */
function lendPoints(player: Player, from: string, life: number, fill = true): number {
  let lent = lentLife.get(player);
  if (!lent) lentLife.set(player, (lent = new Map()));
  const was = lent.get(from) ?? 0;
  if (life === was) return life;
  player.maxLife += life - was;
  player.life = Math.min(player.maxLife, player.life + (fill ? Math.max(0, life - was) : 0));
  if (life) lent.set(from, life);
  else lent.delete(from);
  return life;
}

/**
 * The % maximum mana a skill lends for now, by who lends it (HOR-6031): Battle Orders', the Barbarian's own or gear's
 * (Call to Arms). skills.txt gives it item_maxmana_percent at the calc its item_maxhp_percent has, so its share of mana is
 * its share of life (lendLife). It is the stat gear's Increase Maximum Mana is, itemstatcost.txt op 11, so the
 * two add up into one share of her own mana (mana.ts maxMana's percent).
 */
const lentMana = new WeakMap<Player, Map<string, number>>();

/** Lends `share` of the hero's own mana as `from`'s, in place of what `from` lent before. */
export function lendMana(player: Player, from: string, share: number) {
  let lent = lentMana.get(player);
  if (!lent) lentMana.set(player, (lent = new Map()));
  if (share) lent.set(from, share);
  else lent.delete(from);
}

/** All the % maximum mana lent to the hero now, in percent. */
export function lentManaPercent(player: Player): number {
  let total = 0;
  for (const share of lentMana.get(player)?.values() ?? []) total += share;
  return total * 100;
}

/**
 * Terror's Vitality (HOR-5902, terrorCaps.ts): in a tier run (`terror`) each of her `points` of Vitality past her class's
 * gives TERROR_CAPS.vitality times its life. The rest is lent, as a skill's life is, so it goes when she leaves Terror and
 * no % maximum life bonus (Battle Orders) takes a share of it. Filled as it comes; out of Terror, none.
 */
export function keepTerrorVitality(player: Player, points: number, terror: boolean) {
  const life = terror ? Math.round(Math.max(0, points) * lifePerVitality(player.cls) * (TERROR_CAPS.vitality - 1)) : 0;
  lendPoints(player, 'terrorVitality', life);
}
