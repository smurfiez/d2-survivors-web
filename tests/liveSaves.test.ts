// Saves live's build wrote, opened by this one (HOR-7924). tests/fixtures/live-20261105.3-saves.json holds what
// build/20261105.3's own code wrote (SAVE_VERSION 16), stored in a browser and as a save code, for each of
// saveScenarios.ts's ways a hero's save stands and for a save holding a bit of everything a player keeps (stash tabs,
// her bag, worn gear, the Charms window, gold, Charsi's ranks, the Buy Back page, a Terror ladder and a saved tier run,
// the smiths' wares). It was made by a test run on that build's checkout, never by this one's code
// (tests/fixtures/live-saves-dump.ts.txt says how, to make the next live build's). Every other
// migration test builds its save here and sets its version back; this is the path a live player's save takes into the
// next release: 16 → 18 (six shared tabs) → 19 (the Forge's cap), offline and on the online server.
//
// Read here, a save is live's to the field, but for what the migrations say they change: its version, its seal (taken
// off as it's read, written again as it's saved), and what a read has always mended in the two saves built as older
// builds' (pastBaal 3 read as 2, HOR-3128; a bank's run counters stripped, HOR-3680). Any other difference is a loss.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { loadSave, readSaveCode, SAVE_VERSION, writeSave, type Save } from '../src/game/meta.ts';
import { serverRules } from '../src/game/online/serverRules.ts';

const FIXTURE = JSON.parse(readFileSync('tests/fixtures/live-20261105.3-saves.json', 'utf8')) as { build: string; saves: Record<string, { stored: string; code: string }> };
const KEY = 'd2-survivors/save/v1';
const HERE = '20261114.1 ·2760f322d';
const CLS = 'sorceress';

/** Every path where `a` and `b` differ, as JSON compares them. */
function differences(a: unknown, b: unknown, path = ''): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => differences((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`));
  }
  return [path];
}

/** What a read here changes in each of live's saves, and nothing else (the header says why). */
const MENDED: Record<string, string[]> = {
  "a Hell hero's replay gone on past Baal a third time (pastBaal 3, 20261025.1's, HOR-3172)": ['.heroes.sorceress.kept.run.pastBaal', '.heroes.sorceress.run.run.pastBaal'],
  "a bank 20261026.4 copied from a further-along run, the run's light, thief and charges in it (HOR-3680)": ['.heroes.sorceress.kept.run.light', '.heroes.sorceress.kept.run.thief', '.heroes.sorceress.kept.run.charges'],
};
const changed = (name: string) => ['.version', '.seal', ...(MENDED[name] ?? [])].sort();
/** What an import builds a save without (meta.ts readImported: only what it trusts): the smiths' wares and this browser's own first-start mark. */
const NOT_IMPORTED = ['.freshStartOffered', '.gambleByClass', '.stockByClass'];

const json = (save: unknown) => JSON.parse(JSON.stringify(save)) as Record<string, unknown>;

/** Live's stored save, as this build's page opens it. */
function opened(stored: string): Save {
  localStorage.clear();
  localStorage.setItem(KEY, stored);
  return loadSave(CLS);
}

beforeEach(() => localStorage.clear());

describe(`a save live's build (${FIXTURE.build}) wrote, opened by this build (HOR-7924)`, () => {
  test('the fixture is what live writes: version 16, every scenario, and a save of everything', () => {
    expect(Object.keys(FIXTURE.saves)).toHaveLength(10);
    for (const { stored } of Object.values(FIXTURE.saves)) expect(JSON.parse(stored).version).toBe(16);
    expect(SAVE_VERSION).toBeGreaterThan(16);
  });

  for (const [name, { stored, code }] of Object.entries(FIXTURE.saves)) {
    test(name, async () => {
      const live = JSON.parse(stored) as Record<string, unknown>;
      // Stored in this browser by live, opened here: live's to the field but for the migrations' own changes.
      const here = opened(stored);
      expect(here.version).toBe(SAVE_VERSION);
      expect(differences(live, json(here)).sort()).toEqual(changed(name));
      // Saved again here and opened again: nothing moves.
      expect(writeSave(here)).toBe(true);
      expect(json(loadSave(CLS))).toEqual(json(here));
      // Its code from live, imported here: the same, but for what an import never takes.
      const read = await readSaveCode(code, HERE);
      if (!('save' in read)) throw new Error(read.error);
      expect(read.save.leaderboard?.edited).toBeFalsy();
      expect(differences(json(here), json(read.save)).filter((p) => !NOT_IMPORTED.some((field) => p === field || p.startsWith(`${field}.`)))).toEqual([]);
      // The online server's upgrade of the same save (rules.ts upgrade, offline's own migration): this build's read.
      const asides = new Map<string, string>();
      expect(json(serverRules.upgrade(live, asides))).toEqual(json(here));
      expect([...asides.keys()]).toEqual([]);
    });
  }
});
