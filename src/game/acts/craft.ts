import { act4 } from './act4.ts';
import type { StageDef } from './types.ts';

/**
 * Tools of the Trade's stage (HOR-8111, craftRun.ts): on the River of Flame's floor, Act IV's own roster at each wave's
 * level as a Terror tier's (its phases, a wave each: craftRun.ts craftClock), balanced as a tier's act (terrorBalance.ts),
 * no events, no act boss and no end (its waves and final fight are craftRun.ts's). Here, apart from craftRun.ts, so the
 * acts' index reads it without the run's code (whose modules read ACTS as they load).
 */
export const CRAFT_NAME = 'Tools of the Trade';
export const CRAFT_ZONE = 'River of Flame';

export const CRAFT_STAGE: StageDef = {
  numeral: 'IV',
  name: CRAFT_NAME,
  zone: CRAFT_ZONE,
  length: Infinity,
  // Act IV's, a phase a wave: the River of Flame's Lava 1 alone held five times a tier's life (its Urdars and Pit
  // Lords), where a tier's act is balanced over its whole roster.
  phases: act4.phases,
  events: [],
};
