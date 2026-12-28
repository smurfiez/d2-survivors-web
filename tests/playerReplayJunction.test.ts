// HOR-8447's independent review (22 Nov): on Windows the app's replay folder linked the player's extraction in as a
// junction (`d2`), and emptying that folder for a new kit (every app update) went through the junction under Electron
// 44's Node and deleted the extraction. Closed by making no folder at all: the replay reads the kit's own small files in
// place and the player's extraction where it lies (tools/harness/headless/env.ts publicFile, D2S_D2_DIR), so the app
// copies, links and removes nothing of the player's. This holds both: the files a page reads, and that the app's replay
// code has no way left to remove or link anything.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { publicDir, publicFile } from '../tools/harness/headless/env.ts';

const ROOT = join(import.meta.dirname, '..');
const before = { d2: process.env.D2S_D2_DIR, pub: process.env.D2S_PUBLIC_DIR };
afterEach(() => {
  for (const [k, v] of [['D2S_D2_DIR', before.d2], ['D2S_PUBLIC_DIR', before.pub]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("the app's replay and the player's files (HOR-8447 review)", () => {
  test("a page's d2/ reads the player's extraction where it lies; every other file the kit's own; unset, as before", () => {
    const dir = mkdtempSync(join(tmpdir(), 'd2s-files-'));
    try {
      const d2 = join(dir, 'Diablo II ünï', 'd2');
      const kit = join(dir, 'replay kit', 'public');
      mkdirSync(d2, { recursive: true });
      mkdirSync(kit, { recursive: true });
      writeFileSync(join(d2, 'units.json'), '{"kept": true}');
      writeFileSync(join(kit, 'site.json'), '{}');
      process.env.D2S_PUBLIC_DIR = kit;
      process.env.D2S_D2_DIR = d2;
      expect(readFileSync(publicFile(ROOT, '/d2/units.json'), 'utf8')).toBe('{"kept": true}');
      expect(publicFile(ROOT, '/site.json')).toBe(join(kit, 'site.json'));
      // The box and the harness set no D2S_D2_DIR: a page's d2/ is under its public folder, as ever.
      delete process.env.D2S_D2_DIR;
      expect(publicFile(ROOT, '/d2/units.json')).toBe(join(publicDir(ROOT), '/d2/units.json'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the app's replay code removes, links and copies nothing", () => {
    for (const file of ['desktop/replays.ts', 'tools/replay/kitWorker.ts']) {
      const code = readFileSync(join(ROOT, file), 'utf8').replace(/^\s*\/\/.*$/gm, '');
      expect(code, file).not.toMatch(/\b(rmSync|rm|unlinkSync|unlink|rmdirSync|symlinkSync|symlink|copyFileSync|cpSync|renameSync)\s*\(/);
    }
  });

  test("other builds' kits (replayKits.ts) link and copy nothing, and remove only in removeKit, file by file, never through a link", () => {
    const code = readFileSync(join(ROOT, 'desktop/replayKits.ts'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(rmSync|rm|symlinkSync|symlink|copyFileSync|cpSync)\s*\(/);
    expect(code).not.toMatch(/recursive:\s*true\s*,?\s*force/);
    // Every unlink and rmdir is inside removeKit, which checks each entry with lstat first (playerReplayKits.test.ts).
    const removeKit = code.slice(code.indexOf('export function removeKit'), code.indexOf('export function kitCache'));
    const outside = code.replace(removeKit, '');
    expect(outside).not.toMatch(/\b(unlinkSync|rmdirSync)\s*\(/);
    expect(removeKit).toMatch(/isSymbolicLink\(\)/);
  });
});
