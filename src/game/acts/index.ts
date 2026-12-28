import { act1 } from './act1.ts';
import { act2 } from './act2.ts';
import { act3 } from './act3.ts';
import { act4 } from './act4.ts';
import { act5 } from './act5.ts';
import { COW_LEVEL, FARM_NAME } from './cows.ts';
import { FINALE_ACT, FINALE_NAME, UBER_LEVELS, UBERS, type UberLevel } from './pandemonium.ts';
import { TRISTRAM, TRISTRAM_NAME } from './tristram.ts';
import { CRAFT_STAGE } from './craft.ts';
import type { ActDef, StageDef } from './types.ts';

export type { ActDef, Phase, StageDef, StageEvent } from './types.ts';
export { COW_LEVEL };

/** Seconds of waves in each act before its boss arrives. */
export const ACT_LENGTH = 6 * 60;

/**
 * Seconds between each act's champion packs with a chest, on every difficulty. The area's other packs, D2's MonU
 * placements, come with its field (stage.ts elitePack, HOR-455).
 */
export const CHAMPION_EVERY = 90;

/** One continuous run, Act I to Baal. */
export const ACTS: ActDef[] = [act1, act2, act3, act4, act5];

// A champion pack every 90 s of each act (and of the Secret Cow Level), unless something else happens at that moment.
for (const act of [...ACTS, COW_LEVEL]) {
  for (let at = CHAMPION_EVERY; at < (act.length ?? ACT_LENGTH); at += CHAMPION_EVERY) {
    if (!act.events.some((e) => e.at === at)) act.events.push({ at, type: 'champion' });
  }
  act.events.sort((a, b) => a.at - b.at);
}

/**
 * The Cow tier (HOR-551, HOR-531's spec §2.5): the Moo Moo Farm as a Terror tier's run, a tier's length. The herd for
 * an act's six minutes of its clock, which follows the tier's waves (HOR-3067, terrorWaves.ts), with a champion pack
 * every 90 s of it, then the Cow King and his 6 as the tenth wave, whose death clears the tier. No time runs it out:
 * an act's boss doesn't either.
 */
export const COW_TIER: StageDef = {
  ...COW_LEVEL,
  length: Infinity,
  events: [
    ...Array.from({ length: Math.ceil(ACT_LENGTH / CHAMPION_EVERY) - 1 }, (_, i) => ({ at: (i + 1) * CHAMPION_EVERY, type: 'champion' as const })),
    ...COW_LEVEL.events.filter((e) => e.type === 'superUnique').map((e) => ({ ...e, at: ACT_LENGTH })),
  ],
};

/**
 * The Pandemonium Event's three levels (HOR-6176, acts/pandemonium.ts) as Terror tiers, as the Cow tier is: the level's
 * own monsters for an act's six minutes of its clock, which follows the tier's waves, with a champion pack every 90 s of
 * it, then the uber as the tenth wave, his act's boss in his place: his death clears the tier.
 */
export const UBER_TIERS = Object.fromEntries(
  UBER_LEVELS.map((level): [UberLevel, ActDef] => {
    const uber = UBERS[level];
    return [
      level,
      {
        numeral: ACTS[uber.act].numeral,
        name: uber.name,
        zone: uber.name,
        phases: [{ until: Infinity, zone: uber.name, monsters: uber.monsters }],
        events: Array.from({ length: Math.ceil(ACT_LENGTH / CHAMPION_EVERY) - 1 }, (_, i) => ({ at: (i + 1) * CHAMPION_EVERY, type: 'champion' as const })),
        boss: { monster: uber.boss.monster, name: uber.boss.name, life: uber.life, uber: { organ: uber.organ, standIn: uber.boss.standIn } },
      },
    ];
  }),
) as Record<UberLevel, ActDef>;

/**
 * Uber Tristram (HOR-6185, acts/pandemonium.ts, uberTristram.ts) as a Terror tier: D2's Tristram with no monsters of its
 * own and no waves, the three Prime Evils and their minions all of it (stage.ts primes), its tier cleared as the last of
 * them falls. No act boss, no length.
 */
export const FINALE_TIER: StageDef = {
  numeral: ACTS[FINALE_ACT].numeral,
  name: FINALE_NAME,
  zone: TRISTRAM_NAME,
  phases: [{ until: Infinity, zone: TRISTRAM_NAME, monsters: [] }],
  events: [],
};

/**
 * What the run is playing: its act, or the Secret Cow Level on the way out of it (HOR-215), or the Cow tier's farm
 * (HOR-551), or Tristram on the way out of Act I (HOR-1634), or a Pandemonium level (HOR-6176), or Uber Tristram
 * (HOR-6185).
 */
export function stageOf(world: { act: number; farm?: boolean; tristram?: true; terror?: { uber?: UberLevel; finale?: true }; craft?: unknown }): StageDef {
  // Tools of the Trade's run (HOR-8111): the River of Flame's floor, wave after wave.
  if (world.craft) return CRAFT_STAGE;
  if (world.farm) return world.tristram ? TRISTRAM : world.terror ? COW_TIER : COW_LEVEL;
  if (world.terror?.finale) return FINALE_TIER;
  return world.terror?.uber ? UBER_TIERS[world.terror.uber] : ACTS[world.act];
}

/** The side area's name, for the HUD and the diagnostics: Tristram's, or the Secret Cow Level's. */
export const sideName = (world: { tristram?: true }) => (world.tristram ? TRISTRAM_NAME : FARM_NAME);

/** The phase playing `actTime` seconds into the act. */
export function phaseAt(act: StageDef, actTime: number) {
  const minute = actTime / 60;
  return act.phases.find((p) => minute < p.until) ?? act.phases[act.phases.length - 1];
}

/** The D2 area the act is in at `actTime`, for the HUD. */
export function zoneAt(act: StageDef, actTime: number) {
  return phaseAt(act, actTime).zone ?? act.zone;
}
