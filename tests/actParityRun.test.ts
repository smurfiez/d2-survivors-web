// A Terror tier's acts on paper (HOR-8320, tools/balance/act-paper.ts): played only when ACT_PARITY is set, so a plain
// `npx vitest run` passes it by. ACT_PARITY=1 (or a comma list of tiers) prints each act's average monster.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { actPaperReport } from '../tools/balance/act-paper.ts';
import { useDifficulty, useMonsterData } from '../src/game/bestiary.ts';

const tiers = process.env.ACT_PARITY && process.env.ACT_PARITY !== '1' ? process.env.ACT_PARITY.split(',').map(Number) : [50, 150, 400, 800];

test.skipIf(!process.env.ACT_PARITY || !extracted)("each act's monsters at a tier (HOR-8320)", () => {
  const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
  const read = (file: string) => JSON.parse(readFileSync(`${D2}${file}`, 'utf8'));
  useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
  useDifficulty('hell', true);
  try {
    console.log(actPaperReport(tiers));
  } finally {
    useMonsterData(null);
    useDifficulty('normal');
  }
});
