// HOR-2838: a monster missile's own MinDamage/MaxDamage are shifted by missiles.txt's HitShift (value × 2^HitShift /
// 256). The game read 64 or less as whole points and more as 256ths, which holds for HitShift 8 and a blank one; the
// Sand Maggot line's goospit (HitShift 1) spat 6-12 a spit for D2's hundredths of a point, and the FingerMage's spider
// (HitShift 7) twice D2's. Only the shifts that lower what was read are taken (the no-nerfs rule in docs/working.md).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { DAMAGE_PER_D2, missilePoints, monsterType, useMonsterData } from '../src/game/bestiary.ts';

afterEach(() => useMonsterData(null));

describe("a monster missile's own damage at its HitShift (HOR-2838)", () => {
  test("missiles.txt 1.14d: goospit's 1-3 at HitShift 1 is 128ths, the spider's 3-9 at 7 halves; the rest as before", () => {
    expect(missilePoints('goospit1', 2)).toBeCloseTo(4 / 256, 12);
    expect(missilePoints('goospitex', 4)).toBeCloseTo(8 / 256, 12);
    expect(missilePoints('fingermagespider', 6)).toBe(3);
    // HitShift 8 (a Quill Rat's spike, Mephisto's skull): whole points; a blank one (Andariel's spray): 256ths.
    expect(missilePoints('spike1', 1.5)).toBe(1.5);
    expect(missilePoints('mephisto', 14)).toBe(14);
    expect(missilePoints('andarielspray', 2176)).toBe(8.5);
  });

  const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
  const extracted = existsSync(`${D2}monster-catalog.json`) && existsSync(`${D2}monster-missiles.json`);
  const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

  test.skipIf(!extracted)("a Sand Maggot's spit deals D2's hundredths of a point, no longer 6 a spit", () => {
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    const spit = monsterType('sandmaggot1').ranged.find((a) => a.missile === 'goospit1');
    expect(spit?.ownDamage).toBeCloseTo(((2 * 2) / 256) * DAMAGE_PER_D2, 6);
  });
});
