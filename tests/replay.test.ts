// The replay (HOR-7086, tools/harness/headless/replay.ts --check): every class's recorded act replays in Node to the same
// checksums, and a tampered run is refused, a cheat in the game (damage, speed, an extra drop, a potion in her belt), a
// move changed in the log or a checksum changed. It boots the game in a process of its own, as the balance harness does, from the
// extraction in public/d2 (skipped without one, as the other tests that read it are).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const extracted = ['public/d2/monster-catalog.json', 'public/d2/timings.json', 'public/d2/scenery.json'].every((file) => existsSync(file));

describe.skipIf(!extracted)('a recorded act replayed headlessly', () => {
  it('replays every class to the same checksums, and refuses every tampered run', () => {
    let out = '';
    try {
      out = execFileSync(process.execPath, ['tools/harness/headless/replay.ts', '--check', '--seconds', '45'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 280_000 });
    } catch (e) {
      out = `${(e as { stdout?: string }).stdout ?? ''}\n${(e as { stderr?: string }).stderr ?? ''}`;
    }
    expect(out).toContain('every class replayed to the same checksums; every tampered run refused');
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress']) expect(out).toMatch(new RegExp(`^${cls}: .*the same checksums at every boundary`, 'm'));
  }, 300_000);
});
