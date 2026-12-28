// HOR-4429. The Warlock online: his build passes the server's build check (saveCheck.ts heroProblem, run by the
// rules' heroFault on every batch) and his clear makes a board record the record rules take. Both still refused him
// as "Warlock playtests are offline only" after online learned D2R's rules, so every online Warlock run was marked
// a hero no play makes, unranked and replayed whole, and his Terror wins never reached a board.
import { expect, test, vi } from 'vitest';
import { makeRecord } from '../src/game/leaderboard.ts';
import { validateRecord } from '../src/leaderboard/record.ts';
import { heroProblem } from '../src/game/saveCheck.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { warlock } from '../src/game/classes/warlock.ts';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

const run = (build: Record<string, unknown>) =>
  ({ build: { level: 90, skills: [{ id: 'miasmaBolt', level: 8, cooldown: 0 }, { id: 'abyss', level: 1, cooldown: 0 }], passives: { enhancedEntropy: 5, demonicMastery: 10 }, trees: [0, 0, 3], history: [], unspent: 0, slots: 10, ...build } }) as unknown as SavedRun;

test("a Warlock's build passes the build check, and one past his skills' levels doesn't", () => {
  expect(heroProblem('warlock', run({}))).toBeNull();
  // Every skill of his kit at its top, each alone.
  for (const [id, skill] of Object.entries(warlock.skills)) expect([id, heroProblem('warlock', run({ skills: [{ id, level: skill.maxLevel, cooldown: 0 }] }))]).toEqual([id, null]);
  expect(heroProblem('warlock', run({ skills: [{ id: 'miasmaBolt', level: 9, cooldown: 0 }] }))).toBe('warlock: miasmaBolt at level 9');
  expect(heroProblem('warlock', run({ skills: [{ id: 'whirlwind', level: 1, cooldown: 0 }] }))).toBe("warlock: whirlwind, not her class's");
});

test("a Warlock's clear makes a record the record rules take", () => {
  const record = makeRecord({
    runId: 'r_warlock_board_0000001',
    player: 'p_warlock_board_000001',
    name: null,
    build: '20261217.1 · abcdef0',
    platform: 'desktop',
    lang: 'en',
    endedAt: '2026-12-17T00:00:00.000Z',
    board: { kind: 'difficulty', difficulty: 'hell' },
    time: 2400,
    continued: true,
    cls: 'warlock',
    level: 80,
    xp: 0,
    glow: false,
    hero: { skills: [{ id: 'miasmaBolt', level: 8, cooldown: 0 }, { id: 'summonGoatman', level: 8, cooldown: 0 }], passives: { enhancedEntropy: 5 }, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], slots: 10, history: [], unspent: 0 },
    mods: { summonGoatman: 'lure' },
    equipped: {},
    ranks: {} as never,
    tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
    stats: [],
    numbers: { life: 1, strength: 0, dexterity: 0, vitality: 0, energy: 0, fireResist: 0, coldResist: 0, lightningResist: 0, poisonResist: 0, magicFind: 0 },
    imported: false,
  } as never);
  expect(record.hero.class).toBe('warlock');
  const read = validateRecord(JSON.parse(JSON.stringify(record)));
  expect('error' in read ? read : null).toBeNull();
});
