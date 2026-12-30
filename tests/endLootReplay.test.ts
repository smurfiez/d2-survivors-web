// HOR-6887: the act's end pulls its keys, organs and essences to the hero inside the simulation, so a replayed run gets
// the same; HOR-8004: its gear laid far off lands in a pile near her, unpicked, and with AUTO OPEN CHESTS on the chest
// laid far off opens by itself as the portal opens, alike in both: Act I from near Andariel into Act II with them laid
// far off as she falls (tools/harness/headless/replay.ts --end-loot), the hero holding the keys and essences in the
// recording and the replay, the save read back holding them, and the run's checksums the same at every boundary. Booted
// in a process of its own from the extraction in public/d2 (skipped without one, as tests/replay.test.ts is).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const extracted = ['public/d2/monster-catalog.json', 'public/d2/timings.json', 'public/d2/scenery.json'].every((file) => existsSync(file));

describe.skipIf(!extracted)("an act whose end pulls keys and essences, replayed headlessly", () => {
  it('gives the hero the same keys and essences, keeps them in the save, and replays to the same checksums', () => {
    let out = '';
    let code = 0;
    try {
      out = execFileSync(process.execPath, ['tools/harness/headless/replay.ts', '--end-loot'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 170_000 });
    } catch (e) {
      code = 1;
      out = `${(e as { stdout?: string }).stdout ?? ''}\n${(e as { stderr?: string }).stderr ?? ''}`;
    }
    expect(out).toContain("the act's end pulled them, the save holds them, and the run replayed to the same checksums");
    expect(code).toBe(0);
  }, 180_000);
});
