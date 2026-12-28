// HOR-5682: a player had only the Druid and the Assassin round the camp's bonfire. The camp stands a hero only once her
// idle art loads (Game.ts standHeroes) and said nothing of the five it left out, so the report couldn't tell why. The
// diagnostics now name them, and the desktop line names what the art was extracted from, without its path.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { heroesLeftOutNote } from '../src/game/campHeroes.ts';
import { formatDesktop } from '../src/game/diagnostics.ts';
import { describeInstall } from '../tools/install.ts';

const scratch = mkdtempSync(join(tmpdir(), 'hor5682-install-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('the camp names the heroes it leaves from the bonfire (HOR-5682)', () => {
  test('none left out, no line', () => {
    expect(heroesLeftOutNote([])).toBeNull();
  });

  test('each left out by name', () => {
    expect(heroesLeftOutNote(['Amazon', 'Paladin'])).toBe("camp: Amazon, Paladin not by the bonfire, their idle art didn't load from gear.json");
  });
});

describe('the desktop line names the install the art came from (HOR-5682)', () => {
  test('a classic install, with the sizes of the MPQs the heroes come from and no path', () => {
    const dir = join(scratch, 'Diablo II');
    mkdirSync(dir, { recursive: true });
    for (const name of ['D2DATA.MPQ', 'd2char.mpq', 'd2exp.mpq']) writeFileSync(join(dir, name), '');
    const sizes: Record<string, number> = { 'D2DATA.MPQ': 269_000_000, 'd2char.mpq': 1_000_000, 'd2exp.mpq': 250_000_000 };
    const line = describeInstall(dir, (path) => sizes[path.slice(dir.length + 1)]);
    expect(line).toBe('classic (d2data.mpq 269 MB, d2char.mpq 1 MB, d2exp.mpq 250 MB)');
    expect(line).not.toContain(scratch);
  });

  test('a missing MPQ, and an install no longer there', () => {
    const dir = join(scratch, 'short');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'd2data.mpq'), '');
    expect(describeInstall(dir, () => 0)).toBe('classic (d2data.mpq 0 MB, d2char.mpq missing, d2exp.mpq missing)');
    expect(describeInstall(join(scratch, 'gone'))).toBe('none there now');
  });

  test('COPY DIAGNOSTICS says it after who extracted it', () => {
    const line = formatDesktop({ memory: {}, gpu: {}, gone: [], data: { app: '20261101.1', audio: 'wav', install: 'D2R' } });
    expect(line).toContain('data extracted by 20261101.1 from D2R, audio wav');
  });
});
