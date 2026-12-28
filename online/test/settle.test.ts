// How the server settles after the box boots (HOR-9386, online/selfhost/settle.mjs): on 13 Dec the AX42 came back from
// a power loss with its page cache empty while md2 resynced, and shard 0's D1, read cold one page at a time, timed the
// other shards out for ~13 minutes. Shard 0's D1 and gate files are read whole before any shard listens, within a time
// and a size; the hourly sweep waits while md resyncs or checks and goes once it's quiet.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain module of serve.mjs's, no types.
import { hourlyHold, mdBusy, warmFiles, warmList, warmState } from '../selfhost/settle.mjs';

const RESYNC = `Personalities : [raid1] [linear] [multipath] [raid0] [raid6] [raid5] [raid4] [raid10]
md2 : active raid1 nvme0n1p3[0] nvme1n1p3[1]
      465370432 blocks super 1.2 [2/2] [UU]
      [==>..................]  resync = 13.4% (62451200/465370432) finish=63.2min speed=106210K/sec
      bitmap: 4/4 pages [16KB], 65536KB chunk

md1 : active raid1 nvme0n1p2[0] nvme1n1p2[1]
      1046528 blocks super 1.2 [2/2] [UU]

md0 : active raid1 nvme0n1p1[0] nvme1n1p1[1]
      33520640 blocks super 1.2 [2/2] [UU]
      	resync=DELAYED

unused devices: <none>
`;
const QUIET = RESYNC.replace(/^.*resync = .*\n/m, '').replace(/^.*resync=DELAYED\n/m, '');

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});
/** A state folder as serve.mjs's: shard 0's v3/d1 and v3/do, and another shard's folder beside them. */
function state() {
  const root = mkdtempSync(join(tmpdir(), 'settle-'));
  dirs.push(root);
  const put = (path: string, bytes: number) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), Buffer.alloc(bytes, 1));
  };
  put('v3/d1/miniflare-D1DatabaseObject/db.sqlite', 3 * 1024 * 1024);
  put('v3/d1/miniflare-D1DatabaseObject/db.sqlite-wal', 1024 * 1024);
  put('v3/do/d2s-online-Gate/gate.sqlite', 2 * 1024 * 1024);
  put('v3/r2/runs/blob', 5 * 1024 * 1024);
  put('shard-1/v3/do/d2s-online-AccountObject/account.sqlite', 4 * 1024 * 1024);
  return root;
}

describe("shard 0's files warmed before the shards listen (warmState)", () => {
  it("lists D1's files first, largest first, then the gate's; never the buckets or another shard's", () => {
    const root = state();
    const names = warmList(root).map((f: { path: string }) => f.path.slice(root.length + 1));
    expect(names).toEqual([
      'v3/d1/miniflare-D1DatabaseObject/db.sqlite',
      'v3/d1/miniflare-D1DatabaseObject/db.sqlite-wal',
      'v3/do/d2s-online-Gate/gate.sqlite',
    ]);
  });

  it('reads every byte of each, and logs one line', () => {
    const lines: string[] = [];
    const result = warmState(state(), {}, (line: string) => lines.push(line));
    expect(result).toMatchObject({ warmed: 3, of: 3, mb: 6, cut: false });
    expect(JSON.parse(lines[0])).toMatchObject({ warm: 'shard 0', warmed: 3, of: 3, mb: 6, cut: false });
  });

  it('stops at its byte limit, and at its time: the server starts with what is warm', () => {
    const files = warmList(state());
    expect(warmFiles(files, { mostBytes: 4 * 1024 * 1024 })).toMatchObject({ warmed: 1, mb: 4, cut: true });
    let t = 0;
    const clock = () => (t += 1_000);
    expect(warmFiles(files, { budgetMs: 2_500, clock })).toMatchObject({ warmed: 1, cut: true });
  });

  it('a state with nothing yet (a fresh box, the Mac) warms nothing and goes on', () => {
    const root = mkdtempSync(join(tmpdir(), 'settle-'));
    dirs.push(root);
    expect(warmState(root, {}, () => {})).toMatchObject({ warmed: 0, of: 0, mb: 0, cut: false });
    expect(warmState(join(root, 'missing'), {}, () => {})).toMatchObject({ of: 0 });
  });
});

describe('md busy (mdBusy, /proc/mdstat)', () => {
  it('names each array resyncing, recovering, checking or reshaping; a delayed resync is not running', () => {
    expect(mdBusy(RESYNC)).toEqual([{ array: 'md2', action: 'resync', percent: 13.4 }]);
    expect(mdBusy(RESYNC.replace('resync =', 'check =').replace('md2 :', 'md3 :'))).toEqual([{ array: 'md3', action: 'check', percent: 13.4 }]);
    expect(mdBusy(RESYNC.replace('resync =', 'recovery ='))).toEqual([{ array: 'md2', action: 'recovery', percent: 13.4 }]);
  });

  it('nothing when quiet, or where there is no md at all', () => {
    expect(mdBusy(QUIET)).toEqual([]);
    expect(mdBusy('')).toEqual([]);
    expect(mdBusy(undefined)).toEqual([]);
  });
});

describe('the hourly sweep held while md is busy (hourlyHold)', () => {
  it('runs on its minute while md is quiet, and not off it', () => {
    const hold = hourlyHold(() => mdBusy(QUIET), () => {});
    expect(hold.tick(true)).toBe(true);
    expect(hold.tick(false)).toBe(false);
  });

  it('due during a resync, it waits, logs once, and runs at the first quiet minute; two hours held make one sweep', () => {
    let mdstat = RESYNC;
    const lines: string[] = [];
    const hold = hourlyHold(() => mdBusy(mdstat), (line: string) => lines.push(line));
    expect(hold.tick(true)).toBe(false);
    expect(hold.tick(false)).toBe(false);
    expect(hold.tick(true)).toBe(false);
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ cron: 'hourly', held: 'md busy', md: [{ array: 'md2', action: 'resync', percent: 13.4 }] }]);
    mdstat = QUIET;
    expect(hold.tick(false)).toBe(true);
    expect(JSON.parse(lines[1])).toEqual({ cron: 'hourly', released: true });
    expect(hold.tick(false)).toBe(false);
  });

  it('the due sweep within an hour of a held one let go is skipped: two never run side by side', () => {
    let mdstat = RESYNC;
    const lines: string[] = [];
    const hold = hourlyHold(() => mdBusy(mdstat), (line: string) => lines.push(line));
    const t = Date.UTC(2026, 11, 13, 8, 17);
    expect(hold.tick(true, t)).toBe(false);
    mdstat = QUIET;
    expect(hold.tick(false, t + 58 * 60_000)).toBe(true);
    expect(hold.tick(true, t + 60 * 60_000)).toBe(false);
    expect(JSON.parse(lines.at(-1)!)).toEqual({ cron: 'hourly', skipped: 'ran after its hold', minutes: 2 });
    expect(hold.tick(true, t + 120 * 60_000)).toBe(true);
  });

  it('a check or repair (the monthly mdcheck) never holds it', () => {
    const lines: string[] = [];
    const hold = hourlyHold(() => mdBusy(RESYNC.replace('resync =', 'check =')), (line: string) => lines.push(line));
    expect(hold.tick(true)).toBe(true);
    const repair = hourlyHold(() => mdBusy(RESYNC.replace('resync =', 'repair =')), (line: string) => lines.push(line));
    expect(repair.tick(true)).toBe(true);
    expect(lines).toEqual([]);
  });

  it('held 90 minutes, it runs anyway, logged once, and the next due one within the hour is skipped', () => {
    const lines: string[] = [];
    const hold = hourlyHold(() => mdBusy(RESYNC), (line: string) => lines.push(line));
    const t = Date.UTC(2026, 11, 13, 8, 17);
    expect(hold.tick(true, t)).toBe(false);
    expect(hold.tick(false, t + 89 * 60_000)).toBe(false);
    expect(hold.tick(false, t + 90 * 60_000)).toBe(true);
    expect(lines.map((l) => JSON.parse(l))).toEqual([
      { cron: 'hourly', held: 'md busy', md: [{ array: 'md2', action: 'resync', percent: 13.4 }] },
      { cron: 'hourly', released: true, anyway: 'held 90 min', md: [{ array: 'md2', action: 'resync', percent: 13.4 }] },
    ]);
    expect(hold.tick(false, t + 91 * 60_000)).toBe(false);
    expect(hold.tick(true, t + 120 * 60_000)).toBe(false);
  });

  it('reads md only on its minute or while holding', () => {
    let reads = 0;
    const hold = hourlyHold(() => (reads++, []), () => {});
    for (let i = 0; i < 59; i++) hold.tick(false);
    expect(reads).toBe(0);
    hold.tick(true);
    expect(reads).toBe(1);
  });
});
