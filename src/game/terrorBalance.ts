// Every Terror tier as hard as the next (HOR-872): the five acts and the Cow tier alike, at a tier's monster level.
//
// A tier sets every area to one monster level (terror.ts tierScale), but D2's monsters differ in more than their level:
// monstats gives each its own life and damage at a level, so at one level Act I's Fallen and Quill Rats stand at a
// fraction of Act V's Death Lords, and the Hell Bovines hit like Act V's. The user played it (18 Oct): tier 1's Act I
// was easy and the Cow tier hard. So each act's monsters are scaled as a whole to the same mean life and damage at the
// tier: within an act a Fallen stays weaker than the Fallen Shaman who leads it, as in D2, but an act's average monster
// is every other act's. The act bosses likewise, among themselves.
//
// The Pandemonium levels (HOR-6176) and Uber Tristram's minions (HOR-6185) are evened to the same mean, which they
// don't move (HOR-6202): taking their act's factor, Matron's Den's Act V succubi and witches stood on Act I's, made for
// its Fallen, and most heroes didn't clear its waves in a tier's 10 minutes.
import { ACTS, ACT_LENGTH, COW_TIER, UBER_TIERS } from './acts/index.ts';
import { PRIME_MINIONS, UBER_LEVELS, type UberLevel } from './acts/pandemonium.ts';
import type { StageDef } from './acts/types.ts';
import { monsterType, type MonsterType } from './bestiary.ts';
import { monLvl } from './monlvl.ts';

/** What a tier's monsters of a stage are scaled by: their life and their damage. */
export interface TierBalance {
  life: number;
  damage: number;
}

/**
 * A monster's life and damage at one monster level, up to a factor every monster shares: its Hell life and swing over
 * monlvl.txt's Hell columns at its own level (tierScale takes them from there to the tier's).
 */
function strength(type: MonsterType) {
  const swing = type.melee[0]?.damage ?? type.ranged[0]?.damage ?? 0;
  return {
    life: type.life / monLvl('hell', 'hp', type.hardLevel),
    damage: (swing * type.damageGain) / monLvl('hell', 'damage', type.hardLevel),
  };
}

const known = (id: string): MonsterType | null => {
  try {
    const type = monsterType(id);
    return type.hardLevel > 0 && type.behaviour !== 'prop' ? type : null;
  } catch {
    return null;
  }
};

/**
 * A stage's average monster, as its phases send them: each phase's mix by its weights, each phase for its minutes of
 * the act (the last one runs on to ACT_LENGTH). Null when none of its monsters is known (no data loaded).
 */
export function rosterStrength(stage: StageDef): TierBalance | null {
  let life = 0;
  let damage = 0;
  let total = 0;
  let from = 0;
  for (const phase of stage.phases) {
    const until = Math.min(phase.until, ACT_LENGTH / 60);
    const minutes = Math.max(0, until - from);
    from = until;
    const picks = phase.monsters.map((m) => (typeof m === 'string' ? { id: m, weight: 1 } : m));
    const weights = picks.reduce((sum, p) => sum + p.weight, 0);
    for (const pick of picks) {
      const type = known(pick.id);
      if (!type || !weights) continue;
      const share = (minutes * pick.weight) / weights;
      const s = strength(type);
      life += s.life * share;
      damage += s.damage * share;
      total += share;
    }
  }
  return total > 0 ? { life: life / total, damage: damage / total } : null;
}

/** An act boss's strength (strength), or null for an act without one. */
function bossStrength(stage: StageDef): TierBalance | null {
  const type = stage.boss ? known(stage.boss.monster) : null;
  return type ? strength(type) : null;
}

/**
 * Each of `stages`' factors to the mean of them all (or of `of`'s): 1 for a stage at the mean, more for a weaker one.
 */
function towardMean(measured: (TierBalance | null)[], of: (TierBalance | null)[] = measured): (TierBalance | null)[] {
  const known = of.filter((m): m is TierBalance => !!m);
  if (!known.length) return measured.map(() => null);
  const mean = (key: keyof TierBalance) => known.reduce((sum, m) => sum + m[key], 0) / known.length;
  const life = mean('life');
  const damage = mean('damage');
  return measured.map((m) => (m ? { life: life / m.life, damage: m.damage > 0 ? damage / m.damage : 1 } : null));
}

/**
 * Uber Tristram's crowd (HOR-6185): no roster of its own (D2's level has none), its Prime Evils' minions alike, as
 * uberTristram.ts raises them.
 */
export const FINALE_ROSTER: StageDef = {
  numeral: '',
  name: 'Uber Tristram',
  zone: 'Tristram',
  phases: [{ until: Infinity, monsters: [...PRIME_MINIONS.mephisto, ...PRIME_MINIONS.baal, PRIME_MINIONS.pitLord] }],
  events: [],
};

let cache: { monsters: (TierBalance | null)[]; levels: (TierBalance | null)[]; bosses: (TierBalance | null)[] } | null = null;

/**
 * The factors, measured once the monsters' data is in: the five acts', then the Cow tier's; the Pandemonium levels' and
 * Uber Tristram's to their mean; the act bosses'.
 */
function factors() {
  if (cache) return cache;
  const measured = [...ACTS, COW_TIER].map(rosterStrength);
  const monsters = towardMean(measured);
  const levels = towardMean([...UBER_LEVELS.map((level) => rosterStrength(UBER_TIERS[level])), rosterStrength(FINALE_ROSTER)], measured);
  const bosses = towardMean(ACTS.map(bossStrength));
  // Measured with no monster data (a test, the menu): not kept, so a tier run measures them for real.
  if (monsters.some(Boolean)) cache = { monsters, levels, bosses };
  return { monsters, levels, bosses };
}

const NONE: TierBalance = { life: 1, damage: 1 };

/**
 * What each act's monsters take on top of their roster evened (rosterStrength), as played: an act's crowd differs in
 * more than its average monster (how its packs come, who shoots, who swarms), so evened on paper Acts I and II stood
 * far above the others once the combat batch was in. Measured on pack 427d4406 19 Oct (terror-1, 14 runs, the Hell's
 * Baal heroes remade on it): power over threat I 0.08, II 0.09, III 0.63, IV 0.89, V 0.66 against tier 1's 0.9-1.4,
 * kills a minute 79, 124, 307, 322 and 1473. Each act moved half the way (in log) towards 1.1, the share that is its
 * life by its kills against ~400 a minute (Act V's capped, as its kills are the field's supply), the rest its damage.
 * A second pass (f603692e: kills 288, 254, 316, 312 and 671, all in band; power over threat 0.28, 0.24, 0.87, 1.03 and
 * 0.17, half the runs dead) moved each act's damage half the way again; the third (72ab91b7, 21 runs: 24% dead, in
 * band; 0.58, 0.45, 0.60, 0.54 and 0.94; Act V's kills 194) evened them on 0.6, Act V's life back to its roster's.
 * The Cow tier (terror-cow, fcb11818: 1 of 21 dead against the acts' 5, most cleared at the Cow King's arrival) hits
 * harder by what the deaths ask.
 *
 * Re-measured for the acts at the tiers players climb (HOR-8320, the owner, 19 Nov: "act 1 in TZ N should be as hard as
 * act 5 in same TZ tier"): on the depth test's heroes (depth.ts --acts, act-parity.ts) at T50 and T150, tier 1's values
 * left Act I's monsters falling 1.5-1.7 times as fast as Act V's and killing her a quarter to three quarters as often,
 * Act II's a tenth to a quarter, Act III's 2-5 times and Act IV's 2.5-12 times as often. Act V's is the mark: three
 * passes moved each act's damage by its deaths and lives lost against Act V's, and Acts I-IV's life to Act V's
 * pace through the horde (damage dealt over the life of what fell: within 0.93-1.14 now, where Act I's kills read
 * 3 times Act V's for what its Shamans raise). Act IV's Venom Lords still kill more at T50 and less at T150 than Act V's
 * crowd, one factor holding both (docs/balance/2026-11-19-act-parity.md).
 */
export const TIER_PLAYED: readonly TierBalance[] = [
  { life: 1.3, damage: 0.7 },
  { life: 1.2, damage: 0.67 },
  { life: 1, damage: 0.57 },
  { life: 1.1, damage: 0.34 },
  { life: 1, damage: 0.31 },
  { life: 1, damage: 1.6 },
];

/**
 * What the Pandemonium levels' and Uber Tristram's crowds take on top of their rosters evened, as played (HOR-6202): as
 * TIER_PLAYED's for the acts, measured with the depth test (tools/harness/depth.ts --uber, 23 builds, Terror 10, 30
 * and 60, 3 seeds) against a plain tier's same runs: a level's kills a minute on its waves, and the lives she loses a
 * minute in runs that never met the uber; Uber Tristram's minions by the lives lost a minute, less the Prime Evils'
 * share of her deaths. At ×1 (3 Nov): kills ×0.86, ×1.13 and ×0.61 a plain tier's, lives lost ×1.8, ×1.28 and ×4.54,
 * the minions' ×5.04. Each damage moved the whole way (in log) a pass, the lives she loses following it less than one
 * for one (a death is one life however hard the blow), Uber Tristram's half the way; each life half the way by the
 * kills, the Sands' held (its sand maggots' young swell its kills, not its waves' pace). Pass 2: lives ×1.23, ×1.27,
 * ×2.37 and ×3.36; pass 3: ×1.23, ×1.19, ×1.7 and ×1.94; pass 4: ×1.19, ×1.09, ×1.59 and ×1.44; Uber Tristram's pass
 * 5 ×1.19. Kills ×0.98 and ×1.13 for Matron's Den and the Sands.
 *
 * The Furnace of Pain's crowd answered it no more (deaths 2.99 and 3.23 a run at Terror 10 at 0.09 and 0.05): with
 * the crowd's own blows at a plain tier's, what was left was its uniques' Fire Enchanted death blasts (of the monster's
 * life, never the balance: HOR-1643), 4-5 times a plain tier's in all three levels, whose monsters are Act IV and V
 * kin of large life. A level's blast now takes its balance (enemies.ts burstLife); pass 6, these values: ×0.98, ×0.95
 * and ×1.25. The Furnace's ×1.25 was the Sorceress's alone (×1.03 without her three builds, which died 3-44 times a
 * run at Terror 10 and the other twenty none): its Pit Lords, D2's, were immune to every element (145). They resist as
 * Act IV's now, and a level brings no kind her side can't hurt (enemies.ts UBER_RESISTS_AS, stage.ts skipsKind; the
 * owner's "Ok to sorc fix on Furnace"); its factors stand (docs/balance/2026-11-03-ubers.md).
 */
export const LEVELS_PLAYED: Readonly<Record<UberLevel | 'finale', TierBalance>> = {
  matron: { life: 0.85, damage: 0.37 },
  sands: { life: 1, damage: 0.51 },
  furnace: { life: 0.64, damage: 0.05 },
  finale: { life: 1, damage: 0.15 },
};

/**
 * What a tier's ordinary monsters, champions and uniques are scaled by in act `act` (0-4), or the Cow tier's (`farm`),
 * or a Pandemonium level's (`uber`) or Uber Tristram's (`finale`, HOR-6202).
 */
export function tierBalance(act: number, farm: boolean, uber?: UberLevel, finale = false): TierBalance {
  if (uber || finale) {
    const evened = factors().levels[finale ? UBER_LEVELS.length : UBER_LEVELS.indexOf(uber!)] ?? NONE;
    const played = LEVELS_PLAYED[finale ? 'finale' : uber!];
    return { life: evened.life * played.life, damage: evened.damage * played.damage };
  }
  const at = farm ? ACTS.length : act;
  const evened = factors().monsters[at] ?? NONE;
  const played = TIER_PLAYED[at] ?? NONE;
  return { life: evened.life * played.life, damage: evened.damage * played.damage };
}

/**
 * Each act boss's life on a tier, by the length of his fight rather than his life (HOR-872): evened by life, Andariel
 * and Duriel took 2-3 minutes on tier 1 while Mephisto and Baal fell in under 20 s, for they move and hit as their own
 * fights do. Measured on pack 18 Oct (terror-1 and terror-4, 14 runs each): fights of 106/189, 169/170, 21/19, 77/29
 * and -/13 s against the bosses' life evened (2.23, 1.86, 1.59, 1.39, 0.38), each moved half the way (in log) towards
 * a 60 s fight at tier 1, as 2-3 runs a boss are noisy. Re-measured with the combat batch in (pack 427d4406, 19 Oct):
 * 200/119, 14/100, 36/33 and 101/22 s for Acts I-IV (Baal fell in none), moved again half the way, the two tiers'
 * fights taken together; and on 72ab91b7 (21 runs a tier: 120/37, 167/126, 118/117, 33/62 and 94/83 s), once more; and on fcb11818 (51/104, 13/86, 108/66, 60/31 and 182/153 s), again; and on 282b9254 (115/61, 159/163, 95/56, 61/68 and 61/164 s).
 *
 * Since HOR-1119 a tier's act boss takes D2's /players as its other monsters do (enemies.ts takesPlayers) in place of
 * his own toughening by the acts' clocks (enemies.ts actBossScale: ×2.8 for Andariel to ×10 for Baal as he comes), so
 * his life climbs with the tier's players as theirs does. Carried over (the old factor times that toughening over
 * /players 8's ×4.5, the same life at tier 1: 0.41, 0.77, 2.8, 4.39 and 0.71), they gave on ccd6a7f0's heroes (21 Oct,
 * terror-1 and terror-4, 14 runs each) 30/56, 161/170, 114/134, 110/79 and 100/97 s: Duriel and Mephisto lasted into
 * their doom (stage.ts doomBoss, from 130 s), walls rather than fights. Each was set to a 48 s fight at tier 1 by his
 * damage-seconds (the doom's doubling counted), then half the way again on tiers 1, 4 and 7 together: 36/38/128,
 * 59/78/93, 61/65/83, 42/47/118 and 41/43/94 s at tiers 1, 4 and 7, about 110 s by tier 10 as his elites toughen.
 */
const BOSS_FIGHT_LIFE = [0.56, 0.135, 0.94, 2.95, 0.36];

/** What a tier's act boss of act `act` is scaled by: his life by his fight's length (BOSS_FIGHT_LIFE), his damage to the five bosses' mean. */
export function tierBossBalance(act: number): TierBalance {
  const evened = factors().bosses[act] ?? NONE;
  return { life: BOSS_FIGHT_LIFE[act] ?? evened.life, damage: evened.damage };
}

/** Forgets the measured factors (tests, a reloaded data set). */
export function resetTierBalance() {
  cache = null;
}
