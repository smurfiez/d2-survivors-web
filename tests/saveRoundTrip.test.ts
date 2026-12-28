// HOR-3680: every way a hero's save stands (tests/saveScenarios.ts) walked through every way it travels. It's written
// and read back as this browser's own; that is carried by a save code from this build and from a newer one (HOR-3572),
// each read and written and read again. Each comes back as the first read had her, her bank, run and retired copies at
// their levels, never a hero left behind at level 1. Only a save 20261025.1 or 20261026.4 wrote differs from its first
// read, as that read mends it: pastBaal 3 read as 2 (HOR-3128), a bank's run counters stripped (HOR-3680).
import { writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { loadSave, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { CLS, SCENARIOS, type Scenario } from './saveScenarios.ts';

const HERE = '20261026.4 ·d65ccd41';
const NEWER = '20261027.1 ·0a1b2c3d';
const KEY = 'd2-survivors/save/v1';

/** What a save holds of its heroes, as JSON compares it. */
const heroes = (save: Save) => JSON.parse(JSON.stringify({ heroes: save.heroes, retired: save.retired, terror: save.terror, unlocked: save.unlocked, baalSlain: save.baalSlain }));

/** `save` written to this browser and read back, as a reload does. */
function reload(save: Save): Save {
  localStorage.clear();
  expect(writeSave(save)).toBe(true);
  return loadSave(CLS);
}

/** `save` carried by a code `from` that build, read here. */
async function carried(save: Save, from: string) {
  const read = await readSaveCode(await saveCode(save, from), HERE);
  if (!('save' in read)) throw new Error(read.error);
  return read;
}

/** Her bank, run and furthest retired copy stand at the scenario's levels. */
function standing(save: Save, { levels }: Scenario) {
  const hero = save.heroes?.[CLS];
  expect(hero?.kept?.run.level).toBe(levels.kept);
  expect(hero?.run?.run.level).toBe(levels.run);
  const retired = save.retired?.[CLS]?.map((copy) => copy.kept?.run.level ?? copy.run?.run.level ?? 0);
  expect(retired?.length ? Math.max(...retired) : undefined).toBe(levels.retired);
}

/** What tools/hor-3680 compat checks read on another build: each scenario's stored save and its code. */
const dumped: Record<string, { stored: string; code: string }> = {};

beforeEach(() => localStorage.clear());

describe('every save path comes back whole, stored and carried (HOR-3680)', () => {
  for (const scenario of SCENARIOS) {
    test(scenario.name, async () => {
      const first = reload(scenario.save());
      standing(first, scenario);
      dumped[scenario.name] = { stored: localStorage.getItem(KEY)!, code: await saveCode(first, HERE) };
      // Read again as it was written: the same.
      expect(heroes(reload(first))).toEqual(heroes(first));
      // Carried by a code from this build, and from a newer one, read and written here and read again.
      for (const from of [HERE, NEWER]) {
        const read = await carried(first, from);
        expect('newer' in read, from).toBe(from === NEWER);
        expect(heroes(read.save), from).toEqual(heroes(first));
        expect(heroes(reload(read.save)), from).toEqual(heroes(first));
        standing(read.save, scenario);
      }
    });
  }

  test('only what an older build wrote differs from its first read: every other save reads back as it was held', () => {
    for (const scenario of SCENARIOS) {
      if (/20261025\.1|20261026\.4/.test(scenario.name)) continue;
      localStorage.clear();
      const held = scenario.save();
      expect(heroes(reload(held)), scenario.name).toEqual(heroes(held));
    }
  });

  test.runIf(process.env.D2S_SAVE_DUMP)('dumped for a check on another build', () => {
    writeFileSync(process.env.D2S_SAVE_DUMP!, JSON.stringify(dumped));
    expect(Object.keys(dumped)).toHaveLength(SCENARIOS.length);
  });
});
