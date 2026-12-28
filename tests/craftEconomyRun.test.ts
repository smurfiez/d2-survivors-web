// Tools of the Trade's economy in runs (tools/balance/craft-economy.ts, HOR-8111): run through Vitest, which loads the
// game's modules as the tests do. It plays only when CRAFT_ECONOMY names depth --craft folders, so a plain
// `npx vitest run` passes it by; it needs the extraction's item tables (the base's lines).
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'vitest';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { resetCraftLines } from '../src/game/craft.ts';
import { economyReport } from '../tools/balance/craft-economy.ts';

const dirs = process.env.CRAFT_ECONOMY?.split(',').filter(Boolean);
const TABLES = 'public/d2/itemstats.json';

test.skipIf(!dirs || !existsSync(TABLES))("Tools of the Trade's economy in runs (HOR-8111)", { timeout: 3_600_000 }, () => {
  useItemStats(JSON.parse(readFileSync(TABLES, 'utf8')) as ItemStatData);
  resetCraftLines();
  const costs = process.env.CRAFT_COSTS === 'flat' ? 'flat' : 'decided';
  const drops = process.env.CRAFT_DROPS === 'measured' ? 'measured' : 'decided';
  const magicFinds = (process.env.CRAFT_MF ?? '0,400').split(',').map(Number);
  const player = process.env.CRAFT_PLAYER === 'saver' ? 'saver' : 'greedy';
  console.log(economyReport(dirs!, { costs, drops, magicFinds, players: Number(process.env.CRAFT_PLAYERS ?? 400), player }));
});
