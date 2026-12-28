// The replay kits a live release owes (tools/replay/liveKits.ts, HOR-9290): given the kits live's server lists
// (GET /v1/admin/kits) and the build tags origin has, the builds whose kit deploy/live-release.sh gate 7 puts. On 9 Dec
// live served kits up to 20261203.1 alone, and the five builds after had none: about 19,000 replay jobs no player's app
// could take, till the owner put them by hand.
import { describe, expect, test } from 'vitest';

// liveKits.ts by a name the type-check doesn't follow (its Node calls are typed past vite-node.d.ts's).
const { buildsOwingKits, compareBuilds, KITS_SINCE, kitWorktree } = (await import('../tools/replay/liveKits.ts' as string)) as {
  buildsOwingKits(served: Iterable<string>, tags: Iterable<string>, since?: string): string[];
  compareBuilds(a: string, b: string): number;
  KITS_SINCE: string;
  kitWorktree(worktrees: string, build: string): string;
};

// The build tags origin had on 9 Dec, after 20261209.1 went out (`git ls-remote --tags origin 'refs/tags/build/*'`,
// with one older one, annotated tags peeled too).
const ORIGIN = [
  'aaaa\trefs/tags/build/20261105.3',
  'aaab\trefs/tags/build/20261105.3^{}',
  'bbbb\trefs/tags/build/20261120.1',
  'bbbc\trefs/tags/build/20261120.1^{}',
  'cccc\trefs/tags/build/20261122.1',
  'dddd\trefs/tags/build/20261124.1',
  'eeee\trefs/tags/build/20261125.1',
  '7777\trefs/tags/build/20261130.1',
  '8888\trefs/tags/build/20261130.2',
  '9999\trefs/tags/build/20261130.3',
  'ffff\trefs/tags/build/20261203.1',
  '1111\trefs/tags/build/20261204.1',
  '2222\trefs/tags/build/20261205.1',
  '3333\trefs/tags/build/20261205.2',
  '4444\trefs/tags/build/20261205.3',
  '5555\trefs/tags/build/20261207.1',
  '6666\trefs/tags/build/20261209.1',
];
const BEFORE_9_DEC = ['20261120.1', '20261122.1', '20261124.1', '20261125.1', '20261130.1', '20261130.2', '20261130.3', '20261203.1'];

describe('the replay kits a live release owes', () => {
  test("9 Dec: the five builds live served no kit of, and the release's own, in release order", () => {
    expect(buildsOwingKits(BEFORE_9_DEC, ORIGIN)).toEqual(['20261204.1', '20261205.1', '20261205.2', '20261205.3', '20261207.1', '20261209.1']);
  });

  test('none once live serves every build since 20261120.1, whatever older builds lack', () => {
    const all = [...BEFORE_9_DEC, '20261204.1', '20261205.1', '20261205.2', '20261205.3', '20261207.1', '20261209.1'];
    expect(KITS_SINCE).toBe('20261120.1');
    expect(buildsOwingKits(all, ORIGIN)).toEqual([]);
    // 20261105.3, from before players' replays (and before the kit), is owed nothing.
    expect(buildsOwingKits([], ['refs/tags/build/20261105.3', 'refs/tags/build/20261119.9'])).toEqual([]);
  });

  test('a server that lists no kits owes every build since 20261120.1, each once (peeled tags are the same build)', () => {
    expect(buildsOwingKits([], ORIGIN)).toEqual(['20261120.1', '20261122.1', '20261124.1', '20261125.1', '20261130.1', '20261130.2', '20261130.3', '20261203.1', '20261204.1', '20261205.1', '20261205.2', '20261205.3', '20261207.1', '20261209.1']);
  });

  test('tags as bare names or refs; only build/<date>.<n> counts (no dev, no other tags, no branches)', () => {
    const tags = ['build/20261210.1', 'refs/tags/build/20261210.2', 'refs/tags/build/dev', 'refs/tags/v20261210.3', 'refs/heads/build/20261210.4', 'refs/tags/xbuild/20261210.5', ''];
    expect(buildsOwingKits([], tags)).toEqual(['20261210.1', '20261210.2']);
  });

  test("a day's tenth build comes after its second, and a later date after both", () => {
    expect(buildsOwingKits(['20261205.1'], ['build/20261206.1', 'build/20261205.10', 'build/20261205.2'])).toEqual(['20261205.2', '20261205.10', '20261206.1']);
    expect(compareBuilds('20261205.10', '20261205.2')).toBeGreaterThan(0);
    expect(compareBuilds('20261130.9', '20261201.1')).toBeLessThan(0);
  });

  test("each kit is made from its build's own worktree: b-<id, . as ->-kits", () => {
    expect(kitWorktree('/path/to/worktrees', '20261204.1')).toBe('/path/to/worktrees/b-20261204-1-kits');
  });
});
