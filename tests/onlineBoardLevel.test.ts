// A Terror win's board record shown no further than the save holds her (HOR-7484, boardRecord.ts readBoardRecord): its
// level, experience and skills the game's word, capped at her saved run's and her bank's; never at fault for it, so an
// honest hero a level past her bank is shown, not hidden. Needs public/d2/itemstats.json (the real tables).
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import '../src/game/skills.ts';
import type { ItemStatData } from '../src/game/itemStats.ts';
import type { Save } from '../src/game/meta.ts';
import { readBoardRecord } from '../src/game/online/boardRecord.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { testRecord } from '../online/test/record.ts';

const TABLES = 'public/d2/itemstats.json';
const CLS = 'sorceress';

beforeAll(() => {
  if (existsSync(TABLES)) serverRules.useTables(JSON.parse(readFileSync(TABLES, 'utf8')) as ItemStatData);
});

/** A save whose Sorceress's bank stands at `level`, with Fire Bolt at `fire`. */
function saved(level: number, fire: number): Save {
  const save = serverRules.freshSave(false, 0) as unknown as Save;
  save.heroes = { [CLS]: { kept: { run: { level, xp: 1000 }, build: { level, skills: [{ id: 'fireBolt', level: fire }] } } } } as never;
  return save;
}

describe.skipIf(!existsSync(TABLES))('a board record against the save', () => {
  it('shows a forged level, experience and skills no further than the save holds them', () => {
    const record = testRecord(CLS, 3, 'rforgedaaaaaaaaaa', 1) as Record<string, any>;
    record.hero.level = 99;
    record.hero.xp = 3_520_485_254;
    record.hero.skills = [{ id: 'fireBolt', name: 'Fire Bolt', level: 20, tree: 1 }, { id: 'meteor', name: 'Meteor', level: 20, tree: 1 }];
    const read = readBoardRecord(saved(1, 1), record, { cls: CLS, tier: 3, seconds: 100 })!;
    expect(read.record.hero).toMatchObject({ level: 1, xp: 1000, skills: [{ id: 'fireBolt', level: 1 }] });
  });

  it("keeps a beta build's record: its name \"preview batch/next ·…\" never loses the clear its place (HOR-7806)", () => {
    for (const build of ['preview batch/next ·1867e3481', '20261112.1 ·1867e3481', 'dev ·1867e3481']) {
      const record = testRecord(CLS, 3, 'rbetaaaaaaaaaaaaa', 1) as Record<string, any>;
      record.build = build;
      const read = readBoardRecord(saved(1, 1), record, { cls: CLS, tier: 3, seconds: 100 });
      expect(read, build).not.toBeNull();
      expect(read!.fault ?? '', build).not.toMatch(/build/);
    }
  });

  it('leaves an honest record as it is, and faults it for nothing of this', () => {
    const record = testRecord(CLS, 3, 'rhonestaaaaaaaaaa', 1) as Record<string, any>;
    const read = readBoardRecord(saved(1, 1), record, { cls: CLS, tier: 3, seconds: 100 })!;
    expect(read.record.hero.level).toBe(1);
    expect(read.fault ?? '').not.toMatch(/level|xp|skills/);
  });
});
