// The beta's seed of a save from an offline import file (HOR-8709, tools/beta-seed.ts): the game's own import reads the
// file, and what it would send is said hero by hero before anything is sent (the server's side: online/test/betaPack.test.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { importedSave, planOf, seedBody } from '../tools/beta-seed.ts';
import { readSaveCode, saveCode, type Save } from '../src/game/meta.ts';

const root = join(import.meta.dirname, '..');
const hero = JSON.parse(readFileSync(join(root, 'tools/harness/heroes/sorceress-terror.json'), 'utf8')).checkpoint as Save;

describe("the beta's seed from an import file (tools/beta-seed.ts)", () => {
  test("reads the file with the game's own import, and says each kept hero's level", async () => {
    const save = await importedSave(`${await saveCode(hero)}\n`, readSaveCode);
    const plan = planOf(save);
    expect(plan.version).toBe(save.version);
    expect(plan.gold).toBe(hero.gold);
    const kept = Object.entries(hero.heroes ?? {}).filter(([, h]) => (h as { kept?: unknown }).kept);
    expect(plan.heroes.map((h) => h.cls)).toEqual(kept.map(([cls]) => cls));
    expect(plan.heroes.length).toBe(1);
    for (const h of plan.heroes) expect(h.level).toBe((hero.heroes as Record<string, { kept: { run: { level: number } } }>)[h.cls].kept.run.level);
  });

  test("refuses a file that isn't a save code, and a Softcore save seeded as Hardcore", async () => {
    await expect(importedSave('not a code', readSaveCode)).rejects.toThrow(/can't be used/);
    expect(() => seedBody('Dana', 'hardcore', { version: 22 }, 'r')).toThrow(/Softcore/);
    expect(seedBody('Dana', 'softcore', { version: 22 }, 'the test')).toEqual({ account: 'Dana', mode: 'softcore', save: { version: 22 }, reason: 'the test' });
  });
});
