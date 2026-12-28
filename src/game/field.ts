// The field's size and makeup (HOR-208): how many monsters the Director keeps up, how many of them may be ones that fight
// from afar, and what becomes of a monster the hero has left far behind. Pure, for the tests; stage.ts spawns by
// it and enemies.ts recycles by it.
import { keepsDistance, type MonsterType } from './bestiary.ts';
import { MAX_ENEMIES } from './config.ts';
import type { Enemy, World } from './types.ts';

/** A monster this many view radii (the centre to a corner of the view) from the hero has been left behind. */
export const LEFT_BEHIND = 2;
/**
 * While a Terror tier's boss waits on the last of its ninth wave (World.gather, HOR-3529), one this many view radii off
 * has been left behind: the last few come back to her rather than wander the map for her to chase.
 */
export const GATHER = 1.25;

/**
 * What becomes of a monster `d` px from the hero, the view's radius being `viewRadius`: past LEFT_BEHIND view radii,
 * props, swarms and ordinary nests and eggs are dropped, and every other monster, walking up or keeping its distance
 * alike, comes back in just out of view at a random point round her, as a new pack comes (enemies.ts updateEnemies,
 * HOR-3433: on her far side, a hero running one way had all she left behind stacked on her path). Nearer, nothing.
 *
 * A monster put to flight (Howl, Grim Ward, Terror, gear's Hit Causes Monster to Flee), blinded or confused walks
 * along a heading too, but it isn't a swarm: it comes back like any other (HOR-713). Dropped as a swarm, it was gone
 * for good, its kill, experience and an elite's drop with it, where D2's fleeing monsters run a short way and return.
 */
export function leftBehind(e: Pick<Enemy, 'rank' | 'swarm' | 'type'>, d: number, viewRadius: number, reach = LEFT_BEHIND): 'drop' | 'return' | null {
  if (d <= viewRadius * reach) return null;
  const nest = (e.type.behaviour === 'nest' || e.type.behaviour === 'egg') && e.rank === 'normal';
  return e.rank === 'breakable' || e.swarm || nest ? 'drop' : 'return';
}

/**
 * Whether the steering effects leave a monster walking up to the hero (HOR-9420, the owner, 14 Dec: "Yes, (a)"): a
 * champion or a unique in a tier's last wave (World.lastWave). Fear (the Necromancer's Terror, the Barbarian's Howl and
 * Grim Ward), blindness (Dim Vision, Cloak of Shadows) and Confuse keep their other effects on it, but don't send it off,
 * hold it where it was or keep its blows back: a Necromancer's own curses kept Terror's last elites away, and he walked
 * over to them. Gear's flee and blindness take normal monsters alone (strikes.ts hitEffects).
 */
export const lastWaveElite = (world: Pick<World, 'lastWave'>, e: Pick<Enemy, 'rank'>) => !!world.lastWave && (e.rank === 'champion' || e.rank === 'boss');

/** Monsters on the field as an act opens before HOR-454, and in a lair; the field's floor climbed by this many a minute. */
export const OPENING = 25;
export const PER_MINUTE = 13;

/**
 * The field's floor by the run's clock (HOR-454, the pace review's decision 2): each act's floor as it opens and at its
 * sixth minute, each act opening thicker than the last. Until HOR-454 every act opened at OPENING and climbed
 * PER_MINUTE a minute of its own clock (25 → 90), so Act V's field was as thin as Act I's. The genre's threat grows
 * through numbers on the field (Vampire Survivors' minimum goes from 15 to 300); growing every monster's life instead
 * was tried before HOR-144, and kill rates fell to a tenth. D2's own monster levels (and HOR-457's hits by level) carry
 * the climb in each monster; this carries some of it in their number. Act I opens at HOR-452's FIRST_FLOOR
 * (openingFloor), and its first two minutes are HOR-452's: its climb to 80 starts after them (ACT_I_OPENED).
 *
 * The ticket's first schedule (Acts II-V 60 → 140, 100 → 200, 140 → 250, 180 → 300) lost all 7 fresh runs of the quick
 * check, and its kills a minute ran to 845 in Act IV and 1431 in Act V, past the review's 200-800. Each lower schedule,
 * measured on 21 fresh runs (docs/balance/2026-10-17-field.md), lost more runs than phase-2's 7 of 21: peaks of 200
 * (Act V) 9 of 13, 150 11 of 21, this one 13 of 21, nearly all from Act IV on, where HOR-457's Bone Spirits and
 * Infernos already kill. This one keeps kills a minute in the band in Acts II-V; the rest of phase 2 tunes to it.
 */
export const FLOORS: readonly (readonly [opens: number, peak: number])[] = [
  [8, 80], // HOR-452's FIRST_FLOOR
  [45, 90],
  [60, 110],
  [70, 115],
  [80, 125],
];
/**
 * The row of FLOORS a Terror tier's crowd follows in every act and the Cow tier (HOR-872): Act V's. A tier is the same
 * fight in any act; by their own rows Act I's opened at 8 monsters and Act V's at 80.
 */
export const TIER_FLOOR = FLOORS.length - 1;
/** The minute of an act's own clock its floor reaches its peak: its last before the act boss (ACT_LENGTH, 6 minutes). */
export const PEAK_MINUTE = 5;
/** Act I's floor follows HOR-452's opening (OPENING, PER_MINUTE a minute) until this minute, then climbs to its peak. */
export const ACT_I_OPENED = 2;
/** A continued difficulty's acts open no thinner than Act III's floor: D2's jump in monster levels does the rest. */
export const CONTINUED_FROM = 2;

/**
 * Whether the field comes on as a continued difficulty's (HOR-875): every Nightmare and Hell run, fresh or continued, and
 * a run past Baal. Their acts open no thinner than Act III's floor (CONTINUED_FROM) and skip Act I's gentle first minute
 * (HOR-452), which is Normal's fresh Act I's alone: a fresh Nightmare or Hell hero brings her kit, and a floor of 8 with
 * no batches for a minute, on Act I's thin row, played very slowly.
 */
export const opensThick = (difficulty: string, continued: boolean) => continued || difficulty !== 'normal';

/** Where the field is, for its floor: the act, whether it's the Cow Level, and whether it opens thick (opensThick). */
export type FieldStage = { act: number; farm?: boolean; continued?: boolean };

/**
 * The floor the Director tops the field up to, `minute` minutes into the density clock (difficulty.ts densityClock):
 * the act's row of FLOORS, climbing evenly from its opening to its peak by PEAK_MINUTE. In an act boss's lair, only
 * OPENING. The Moo Moo Farm keeps the rule from before (OPENING, PER_MINUTE more a minute): it is entered from any act.
 * Never more than MAX_ENEMIES less 60, room for the batches and the acts' rings.
 */
export function fieldMinimum(minute: number, stage: FieldStage, lair = false) {
  if (lair) return OPENING;
  const m = Math.max(0, minute);
  if (stage.farm) return Math.min(OPENING + m * PER_MINUTE, MAX_ENEMIES - 60);
  const act = Math.min(Math.max(stage.act, stage.continued ? CONTINUED_FROM : 0), FLOORS.length - 1);
  const [opens, peak] = FLOORS[act];
  const t = Math.min(m, PEAK_MINUTE);
  const floor =
    act > 0
      ? opens + ((peak - opens) * t) / PEAK_MINUTE
      : t <= ACT_I_OPENED
        ? OPENING + t * PER_MINUTE
        : OPENING + ACT_I_OPENED * PER_MINUTE + ((peak - OPENING - ACT_I_OPENED * PER_MINUTE) * (t - ACT_I_OPENED)) / (PEAK_MINUTE - ACT_I_OPENED);
  return Math.min(Math.round(floor), MAX_ENEMIES - 60);
}

/**
 * Act I's first minute (HOR-452, the pace review's decision 3), fed `seconds` into Act I's density clock on every
 * difficulty (Infinity, any other act or the Cow Level, leaves the field as it is):
 * - **the floor** holds at FIRST_FLOOR for the first GENTLE seconds, and no batch comes on top of it (openingBatch);
 * - **nothing that fights from afar** comes for RANGED_FROM seconds, then at most FIRST_RANGED at once;
 * - from GENTLE seconds both climb evenly to their own (fieldMinimum, rangedCap and the batches) by twice that.
 *
 * The Blood Moor's mix stays as it is (levels.txt's Zombies, Fallen and Quill Rats, and the Fallen Shamans' packs act1.ts
 * brings in from the Cold Plains); only when they come changes. With 30 that fight from afar allowed from the first
 * second and a 25-monster floor topped up by a monster a second, a level-1 hero who stood still died in 18-19 s
 * (median, every class), 8 of 14 of them to Quill Rats' spikes (HOR-447's baseline). The genre opens on a handful of
 * walkers (Vampire Survivors' first bats die to one hit), so a new player learns to move before anything shoots at her.
 * Measured (docs/balance/2026-10-17-first-minute.md, her median death): two of them from the first second still killed
 * her in 40 s, a Quill Rat out of her skills' reach shooting her down; a floor climbing to 25 by 1:00 in 49 s; the
 * second's batch on top of 8, which a level-1 hero kills slower than it comes, let the field grow round her. A pick
 * that would shoot waits (rangedFull), and the Director picks again: a Fallen, a Zombie.
 */
export const FIRST_FLOOR = 8;
export const FIRST_RANGED = 2;
export const RANGED_FROM = 30;
export const GENTLE = 60;

/** `from` until GENTLE seconds, then rising evenly to `to` by twice GENTLE. */
const rise = (seconds: number, from: number, to: number) =>
  seconds < GENTLE ? from : seconds >= 2 * GENTLE ? to : Math.round(from + ((to - from) * (seconds - GENTLE)) / GENTLE);

/** The floor `seconds` into Act I: FIRST_FLOOR for its first minute, then climbing to `minimum` by 2:00. */
export function openingFloor(seconds: number, minimum: number) {
  return Math.min(minimum, rise(seconds, FIRST_FLOOR, minimum));
}

/** The cap on monsters fighting from afar `seconds` into Act I: none, then FIRST_RANGED, then climbing to `cap` by 2:00. */
export function openingRangedCap(seconds: number, cap: number) {
  return seconds < RANGED_FROM ? 0 : Math.min(cap, rise(seconds, FIRST_RANGED, cap));
}

/** The monsters sent each second on top of the floor `seconds` into Act I: none in its first minute. */
export function openingBatch(seconds: number, batch: number) {
  return seconds < GENTLE ? 0 : batch;
}

/**
 * Whether the field is in a lull, topped up only to the opening OPENING and sent no batches (stage.ts): once the act boss
 * has come (HOR-170's lair), and while a Chaos Sanctuary seal boss stands, not dead and not backing off (HOR-210). D2's
 * act bosses and seal bosses alike wait where the hero has cleared her way to them; here the Infector of Souls brought
 * his nine Venom Lords, and Lord De Seis his five Oblivion Knights, onto a field at its 90-monster floor, and most of the
 * kiting runs that died in Act IV died to them. On every difficulty: D2's lairs and seal rooms are the same on all three
 * (Normal only until HOR-178).
 */
export function lull(bossCome: boolean, seals: readonly Pick<Enemy, 'dead' | 'retiring'>[]) {
  return bossCome || seals.some((s) => !s.dead && !s.retiring);
}

/**
 * The most monsters that fight from afar (fromAfar: archers, shamans, priests, Oblivion Knights, Storm Casters, imps,
 * witches, Venom Lords) the field may hold at once before the Director stops sending more of them: a third of the floor,
 * and never fewer than RANGED_FLOOR. Champions, uniques, their minions and the acts' rings count, but come regardless.
 *
 * In D2 you meet an area's kinds in the mix levels.txt places them in, and kill what you meet. A survivors field is
 * topped up as the hero kills: what walks up dies at her feet and is replaced, while what holds back at range outlives
 * it, so the field's casters climb far past their share of the spawns. In the Chaos Sanctuary, where levels.txt puts
 * Storm Casters, Oblivion Knights and Venom Lords, the field held a median 59 casters in its sixth minute, 46 of them in
 * view (HOR-208's census), against 13-19 in the other acts. levels.txt's densities are alike from act to act (MonDen 800
 * from the Outer Steppes to the Chaos Sanctuary, 520-880 in Acts I and II), so the Sanctuary's field should hold about
 * as many casters as the other acts' do at their busiest: a third of a 90-monster floor, the 30 Acts I and V reach.
 */
export const RANGED_SHARE = 1 / 3;
export const RANGED_FLOOR = 30;
export const rangedCap = (minimum: number) => Math.max(RANGED_FLOOR, Math.round(minimum * RANGED_SHARE));

/**
 * What the cap counts: the kinds that keep their distance, the Megademons (Balrogs, Pit Lords, Venom Lords), which
 * walk up but breathe their Inferno from a few yards off, and the High Council, which walks up shooting its lightning
 * (HOR-3966). Held to the cap without them, the Sanctuary's casters gave way to its Venom Lords, twice as many of them
 * in its first minute.
 */
export const fromAfar = (type: Pick<MonsterType, 'behaviour' | 'melee'>) => keepsDistance(type) || type.behaviour === 'breather' || type.behaviour === 'council';

/** The field as the Director counts it: monsters standing (not props, not the dead), and those of them that fight from afar and aren't backing off. */
export function countField(enemies: readonly Pick<Enemy, 'dead' | 'rank' | 'retiring' | 'type'>[]) {
  let alive = 0;
  let ranged = 0;
  for (const e of enemies) {
    if (e.dead || e.rank === 'breakable') continue;
    alive++;
    if (!e.retiring && fromAfar(e.type)) ranged++;
  }
  return { alive, ranged };
}

/** Whether a pack of `type` waits for now: a kind that fights from afar, while the field holds its cap of those. */
export function rangedFull(type: Pick<MonsterType, 'behaviour' | 'melee'>, ranged: number, cap: number) {
  return ranged >= cap && fromAfar(type);
}
