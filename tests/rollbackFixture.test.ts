// The save the endgame writes (HOR-8155, HOR-8179, HOR-8111), kept as tests/fixtures/rollback/endgame-save.json for the
// rollback's test (tests/rollbackSaves.test.ts): a Terror Sorceress past tier 100 with her Siege record (The Infernal
// Siege open, a best), her craft under way (Save.crafts) and a saved run of The Siege with boons picked (resume.ts
// RunCounters.siege). Made here by the endgame's own code, so the fixture is what it writes; the rollback test reads it
// with only the functions every build since HOR-7765 has, so it runs on the build before too.
//
// D2S_WRITE_FIXTURE=1 npx vitest run tests/rollbackFixture.test.ts writes it again after the endgame's shapes change.
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { upgradeSave } from '../src/game/meta.ts';
import { readKept, readSavedRun } from '../src/game/resume.ts';
import { siegeStart, readSiege } from '../src/game/siege/siege.ts';
import { boonKills, newBoons, pickBoon, rollBoons, saveBoons } from '../src/game/siege/boons.ts';
import { craftRecord } from '../src/game/craftSave.ts';
const CLASSES = ['sorceress'] as const;

const FIXTURE = 'tests/fixtures/rollback/endgame-save.json';
const CLS = 'sorceress';

/** The endgame's save, as its code writes each field. */
function endgameSave(): Record<string, any> {
  const hero = JSON.parse(readFileSync('tools/harness/heroes/sorceress-terror.json', 'utf8')).checkpoint;
  const { save } = upgradeSave(structuredClone(hero), { lastClass: CLS, hc: false });
  const s = JSON.parse(JSON.stringify(save)) as Record<string, any>;
  // Terror 101 cleared: Tools of the Trade open (craftSave.ts craftUnlocked).
  s.terror[CLS] = { ...s.terror[CLS], open: 102, best: 101, cleared: 101 };
  // The Siege's record: The Infernal Siege opened, a best (siege.ts siegeEnded).
  s.siege = { [CLS]: { infernal: true, best: { tier: 64, time: 1934.5, kills: 2210 } } };
  // A craft under way: its base and two lines picked, a reroll (craftSave.ts CraftRecord, saveActions.ts craftStep).
  s.crafts = { [CLS]: { seed: 123456789, magicFind: 140, steps: [{ kind: 'pick', card: 1 }, { kind: 'reroll' }, { kind: 'pick', card: 0 }, { kind: 'pick', card: 2 }], at: 1763460000000 } };
  // A saved run of The Siege (siege.ts siegeStart, Game.ts's checkpoint): two acts behind her, boons picked.
  const kept = readKept(s.heroes[CLS].kept, CLS)!;
  const run = siegeStart(kept, false, 1);
  const boons = newBoons(CLS);
  boonKills(boons, 900);
  for (let i = 0; i < 2; i++) pickBoon(boons, rollBoons(boons, undefined, 3, () => 0.37 + i / 10)[0]);
  Object.assign(run.run.siege!, { acts: 2, jumps: 120, deepest: 23, boons: saveBoons(boons) });
  run.act = 3;
  run.time = run.run.siege!.began + 1210;
  s.heroes[CLS].run = JSON.parse(JSON.stringify(run));
  return s;
}

describe("the endgame's save for the rollback test (HOR-8155, HOR-8111)", () => {
  it('is what the endgame writes, and the endgame reads it back whole', () => {
    const made = endgameSave();
    if (process.env.D2S_WRITE_FIXTURE) writeFileSync(FIXTURE, `${JSON.stringify(made, null, 1)}\n`);
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    // Her climbs' marks are drawn as the save is brought up (a new id and stamp each time): the rest is the same.
    const unstamped = ({ climbs: _c, ...rest }: Record<string, any>) => rest;
    expect(unstamped(fixture)).toEqual(unstamped(made));
    // The endgame's own readers keep every field.
    const run = readSavedRun(fixture.heroes[CLS].run, CLS);
    expect(run?.run.siege?.boons?.picks).toHaveLength(2);
    expect(run?.run.siege?.acts).toBe(2);
    expect(readSiege(fixture.siege, CLASSES, true)).toEqual({ siege: fixture.siege, ok: true });
    expect(craftRecord(fixture, CLS)?.steps).toHaveLength(4);
    const { save } = upgradeSave(structuredClone(fixture), { lastClass: CLS, hc: false });
    expect(JSON.parse(JSON.stringify(save))).toMatchObject({ siege: fixture.siege, crafts: fixture.crafts, heroes: { [CLS]: { run: fixture.heroes[CLS].run } } });
  });
});
