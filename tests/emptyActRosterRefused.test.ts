// HOR-5115: a desktop install drew Act I's goatmen, zombies, Corrupt Rogues and quill rats as circles ("No monster
// goatman3 in the catalog; using a stand-in"). Its extracted monster-catalog.json had every act's roster empty and only
// what the act bosses, uniques and super uniques reach through their minions, and the setup took it as whole. A
// Monsters part whose levels.txt gives an act no monster now stops the extraction with a GameDataError naming
// levels.txt and the act, which the setup words as game data to update or repair (desktop/setup/failure.ts), rather
// than writing a catalog the game plays with stand-ins.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { adviceFor, GAME_DATA_PROBLEM } from '../desktop/setup/failure.ts';
import { extractMonsters } from '../tools/extract-monsters.ts';
import { GAME_DATA, GameDataError } from '../tools/game-tables.ts';
import { createContext } from '../tools/lib.ts';

const out = mkdtempSync(join(tmpdir(), 'd2s-roster-'));
afterAll(() => rmSync(out, { recursive: true, force: true }));

const excel = (name: string) => `data\\global\\excel\\${name}.txt`;
const PALETTE = 'data\\global\\palette\\act1\\pal.dat';
const table = (...lines: string[][]) => lines.map((line) => line.join('\t')).join('\r\n') + '\r\n';

/** An install's tables: a Fallen, and Andariel, whose minion is a Fallen; levels.txt lists `levels` ([name, act, mon1]). */
function tables(levels: string[][]): Record<string, string> {
  return {
    [excel('monstats')]: table(
      ['Id', 'BaseId', 'NameStr', 'Code', 'MonStatsEx', 'killable', 'Level', 'boss', 'minion1'],
      ['fallen1', 'fallen1', 'Fallen', 'FA', 'fallen1', '1', '1', '0', ''],
      ['andariel', 'andariel', 'Andariel', 'AN', 'andariel', '1', '12', '1', 'fallen1'],
    ),
    [excel('monstats2')]: table(['Id', 'BaseW'], ['fallen1', 'hth'], ['andariel', 'hth']),
    [excel('monpreset')]: table(['Act', 'Place'], ['1', 'andariel']),
    [excel('levels')]: table(['Name', 'Act', 'LevelName', 'mon1', 'nmon1', 'umon1'], ...levels),
  };
}

function extract(files: Record<string, string>) {
  const read = (path: string) => (path === PALETTE ? new Uint8Array(768) : files[path] ? new TextEncoder().encode(files[path]) : null);
  const archives = { read, has: (path: string) => read(path) !== null, close() {} };
  return extractMonsters(createContext(archives, out));
}

test('a levels.txt that gives an act no monster stops the Monsters part with a GameDataError naming levels.txt and the act, before any catalog is written', () => {
  // Acts I and II have their rosters; Acts III, IV and V list none (the player's install: only the bosses' closure came out).
  const files = tables([
    ['Blood Moor', '0', 'Blood Moor', 'fallen1', 'fallen1', 'fallen1'],
    ['Rocky Waste', '1', 'Rocky Waste', 'fallen1', 'fallen1', 'fallen1'],
    ['Spider Forest', '2', 'Spider Forest', '', '', ''],
  ]);
  let error: unknown;
  try {
    extract(files);
  } catch (thrown) {
    error = thrown;
  }
  expect(error).toBeInstanceOf(GameDataError);
  const refused = error as GameDataError;
  expect(refused.code).toBe(GAME_DATA);
  expect(refused.path).toBe(excel('levels'));
  expect(refused.message).toContain('levels.txt gives Act III no monsters');
  expect(adviceFor({ message: refused.message, code: refused.code, path: refused.path })).toEqual({ problem: GAME_DATA_PROBLEM, tips: [] });
  expect(existsSync(join(out, 'monster-catalog.json'))).toBe(false);
});

test('levels.txt giving every act its monsters writes the catalog, each act with its roster', () => {
  const acts = ['Blood Moor', 'Rocky Waste', 'Spider Forest', 'Outer Steppes', 'Bloody Foothills'];
  extract(tables(acts.map((area, act) => [area, String(act), area, 'fallen1', 'fallen1', 'fallen1'])));
  const catalog = JSON.parse(readFileSync(join(out, 'monster-catalog.json'), 'utf8')) as { acts: { monsters: { id: string }[] }[] };
  expect(catalog.acts.map((act) => act.monsters.map((entry) => entry.id))).toEqual([['fallen1'], ['fallen1'], ['fallen1'], ['fallen1'], ['fallen1']]);
});
