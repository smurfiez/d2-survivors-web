// The replay service's line a job (HOR-7982, tools/replay/format.ts timingLine): on 15 Nov the box took 2-3 minutes a job
// under the beta's load where replay.md measures seconds, and `docker logs d2s-replay` held nothing to say why. Each
// job's line says what it replayed, how long it waited and played, its own CPU against its wall time, its process's
// memory and the box's load, with nothing of the player's account but the run's id.
import { describe, expect, it } from 'vitest';
import { timingLine } from '../tools/replay/format.ts';

const job = { id: 'aPlayerAccountId0000000:softcore:rExampleRun000121:2', run: 'rExampleRun000121', kind: 'replay', tier: 15, acts: [{}, {}], upTo: 2 };
const verdict = { ticks: 9000, seconds: 40, bootSeconds: 0.2, maxRssMB: 2400, cpuSeconds: 8, processJob: 6, heapMB: 1900, parted: null, agreed: [1, 2] };

describe("the replay service's timing line", () => {
  it('says what was replayed, its wait and wall, its CPU against its play, its memory and the load', () => {
    const line = timingLine(job, verdict, { waited: 12.34, wall: 41.25, background: false, running: 4, load: 4.91 });
    expect(line).toEqual({
      replay: 'rExampleRun000121',
      kind: 'replay',
      tier: 15,
      acts: 2,
      upTo: 2,
      minutes: 5,
      waited: 12.3,
      wall: 41.3,
      play: 40,
      boot: 0.2,
      cpu: 8,
      perMinute: 8,
      processJob: 6,
      rssMB: 2400,
      heapMB: 1900,
      background: false,
      running: 4,
      load: 4.91,
      outcome: 'agreed 2',
    });
    // Nothing of the account: the run's id alone.
    expect(JSON.stringify(line)).not.toContain('aPlayerAccountId');
  });

  it("says where it parted or why it erred, and leaves out what a build before it doesn't measure", () => {
    expect(timingLine(job, { ...verdict, parted: { act: 2 }, agreed: [1] }, { waited: 0, wall: 1, background: true, running: 1, load: 0.5 })).toMatchObject({ outcome: 'parted act 2', background: true });
    const old = timingLine(job, { ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 700, error: 'no simulation for build dev.0123', parted: null, agreed: [] }, { waited: 0, wall: 2, background: false, running: 1, load: 1 });
    expect(old).toMatchObject({ cpu: null, processJob: null, heapMB: null, perMinute: null, outcome: 'error: no simulation for build dev.0123' });
  });

  it('never throws on a bare job: the service answers its verdict whatever the line can say (tests/replayOverflow.test.ts)', () => {
    // A job as replayOverflow's tests send it: none of the fields the line reads.
    const bare = { v: 1, id: 'a:softcore:r1:1', build: 'dev', data: 'abc123' } as Parameters<typeof timingLine>[0];
    expect(timingLine(bare, { ...verdict, ticks: 1 }, { waited: 0, wall: 1, background: false, running: 1, load: 0 })).toMatchObject({ replay: null, kind: null, acts: null, upTo: null, outcome: 'agreed 2' });
  });
});
