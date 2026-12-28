// The level-up's banish hint says how long a banish lasts (HOR-1180). A continued run going on past Baal opens its
// banished cards again (HOR-738), so "for this run" was wrong past Normal, and "for this difficulty" missed that a new
// run starts with none (HOR-3920): a banish holds until the run ends or goes on past Baal.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import ko from '../src/game/lang/ko.json';
import { goOnPastBaal } from '../src/game/resume.ts';
import type { World } from '../src/game/types.ts';
import { newBuild } from '../src/game/upgrades.ts';

const HINT = 'Pick a card to banish it until this run ends or goes on past Baal';

test('a banish lasts until the run goes on into the next difficulty', () => {
  const build = newBuild(kitFor('amazon')!);
  build.banished.add('skill:jab');
  const world = { difficulty: 'normal', pastBaal: 0 } as unknown as World;
  expect(goOnPastBaal(world, build)?.next).toBe('nightmare');
  expect(build.banished.size).toBe(0);
});

test('the hint says so, in both languages', () => {
  const hud = new TextDecoder().decode(readFileSync('src/game/hud.ts'));
  expect(hud).toContain(`'${HINT}'`);
  expect(hud).not.toContain('banish it for this run');
  expect((ko as Record<string, string>)[HINT]).toContain('바알');
});
