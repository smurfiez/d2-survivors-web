// The check after every simulation put (HOR-7718, tools/replay/putCheck.ts judgeServed, which bundle.ts runs): a put
// passes only where R2 holds exactly the simulation put and the server hands the replay box exactly that. On 11 Nov the
// box played 10 Nov's "dev" through every beta update after it, and refused every honest Terror run of the night: a put
// nothing read back.
import { describe, expect, it } from 'vitest';
import { judgeServed } from '../tools/replay/putCheck.ts';

const md5 = '0123456789abcdef0123456789abcdef';
const served = 'dev.0123456789ab';

describe("a simulation put's check", () => {
  it('passes where R2 holds what was put and the box is handed it, saying where it stands', () => {
    const at = (holds: boolean | null, answers: boolean | null = true) => judgeServed('staging', 'dev', md5, { build: 'dev', etag: md5, served, places: [{ place: 'url', answers, holds }, { place: 'containers', answers: null, holds: null }] });
    expect(at(true)).toEqual({ ok: true, lines: [`ok: staging's server replays dev on this simulation, handed over as "${served}"`, 'the replay box holds it', 'Containers: each container is handed it as it starts'] });
    expect(at(false).lines[1]).toMatch(/handed it at its next job/);
    // A box down isn't a box playing anything else: its jobs go to Containers, which are handed this one.
    expect(at(null, false)).toMatchObject({ ok: true, lines: [expect.any(String), "the replay box doesn't answer: its jobs go to Containers meanwhile", expect.any(String)] });
    // R2's etag may come quoted.
    expect(judgeServed('staging', 'dev', md5, { etag: `"${md5.toUpperCase()}"`, served, places: [] })).toMatchObject({ ok: true, lines: [expect.any(String), 'replays are off on staging (REPLAY_PLACE): nothing plays it yet'] });
  });

  it("passes with the owner's PC off (HOR-8299): it's handed the simulation at its first job once it's on", () => {
    const pc = (answers: boolean, holds: boolean | null) => judgeServed('staging', 'dev', md5, { build: 'dev', etag: md5, served, places: [{ place: 'url', answers: true, holds: true }, { place: 'pc', answers, holds }] });
    expect(pc(false, null)).toMatchObject({ ok: true, lines: [expect.any(String), 'the replay box holds it', expect.stringMatching(/the owner's PC doesn't answer \(off or asleep\)/)] });
    expect(pc(true, true).lines[2]).toBe("the owner's PC holds it");
    expect(pc(true, false).lines[2]).toBe("the owner's PC is handed it at its next job");
  });

  it("fails where the box would play anything else: a server before HOR-7718, another simulation in R2, another name served", () => {
    const failed = (answer: Parameters<typeof judgeServed>[3], id = 'dev') => {
      const judged = judgeServed('staging', id, md5, answer);
      expect(judged.ok).toBe(false);
      expect(judged.lines).toHaveLength(1);
      return judged.lines[0];
    };
    // Tonight's server: no such call (404), so it hands the box the first "dev" it ever got.
    expect(failed(null)).toMatch(/^FAILED: staging's server can't say how it replays dev .*node tools\/replay\/bundle\.ts check staging$/);
    expect(failed({ etag: 'ffffffffffffffffffffffffffffffff', served: 'dev.ffffffffffff', places: [] })).toMatch(/^FAILED: R2 holds another simulation for dev/);
    // The plain "dev" served, as before HOR-7718: the box keeps whichever "dev" it holds.
    expect(failed({ etag: md5, served: 'dev', places: [] })).toMatch(/^FAILED: staging's server hands the replay box "dev" for dev, not this simulation \("dev\.0123456789ab"\)/);
    // A release's own id is served as it is.
    expect(judgeServed('live', '20261112.1', md5, { etag: md5, served: '20261112.1', places: [] }).ok).toBe(true);
    expect(failed({ etag: md5, served: 'dev.0123456789ab', places: [] }, '20261112.1')).toMatch(/--id 20261112\.1$/);
  });

  it("checks staging's simulation kept under its commit (HOR-7841): the server's answer for that commit, never the latest's", () => {
    const commit = '2eba1a135';
    expect(judgeServed('staging', 'dev', md5, { build: 'dev', commit, etag: md5, served, places: [] }, commit)).toMatchObject({ ok: true, lines: [`ok: staging's server replays dev of commit ${commit} on this simulation, handed over as "${served}"`, expect.any(String)] });
    // A server before HOR-7841 answers the latest, naming no commit: it keeps none, so the put fails.
    const old = judgeServed('staging', 'dev', md5, { build: 'dev', etag: md5, served, places: [] }, commit);
    expect(old.ok).toBe(false);
    expect(old.lines[0]).toMatch(/^FAILED: staging's server can't say how it replays a run of commit 2eba1a135/);
    // The commit not kept in R2: no etag, the put fails.
    expect(judgeServed('staging', 'dev', md5, { build: 'dev', commit, etag: null, served: 'dev', places: [] }, commit).lines[0]).toMatch(/^FAILED: R2 holds another simulation for dev of commit 2eba1a135/);
  });
});
