// The skill strip reads the gear skills' state and never makes it (HOR-8019). The page draws its HUD every frame, and
// the strip's gear casts (gearSkills.ts gearCasts) made the world's gear state as it read it: on a page, before the act's
// first tick, where its replay, which draws nothing, had none till the simulation's first step made it. The world's
// checksum hashes that state (sumState 'gear'), so a page's batch taken at an act's tick 0 parted from its replay in
// `systems` (found by HOR-8019's Chrome harness: every run recorded in a real browser parted at tick 0 in `systems`).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { gearCasts } from '../src/game/gearSkills.ts';
import { sumStates } from '../src/game/checksum.ts';
import type { World } from '../src/game/types.ts';

const gearState = (w: World) => sumStates(w).find(([name]) => name === 'gear')?.[1];

describe("the skill strip's gear casts (HOR-8019)", () => {
  test("read before the act's first tick, they leave the world's state as the replay has it", () => {
    const w = castWorld('amazon', []);
    expect(gearState(w)).toBeUndefined();
    expect(gearCasts(w)).toEqual([]);
    expect(gearState(w)).toBeUndefined();
  });
});
