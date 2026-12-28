// A clear's leaderboard record as the game makes it (leaderboard.ts makeRecord), and the service's reasons to refuse it
// (src/leaderboard/record.ts validateRecord, src/leaderboard/legit.ts breaches), for the tests that send a re-drafted
// hero through the server's own checks (HOR-3213).
import type { ClassName } from '../src/game/classes/index.ts';
import { makeRecord, type RecordInput } from '../src/game/leaderboard.ts';
import type { Save } from '../src/game/meta.ts';
import { cainGifts } from '../src/game/quests.ts';
import type { Build } from '../src/game/upgrades.ts';
import { breaches, type LegitContext } from '../src/leaderboard/legit.ts';
import { validateRecord } from '../src/leaderboard/record.ts';

type Hero = Pick<Build, 'level' | 'skills' | 'passives' | 'attributes' | 'trees' | 'slots' | 'history' | 'unspent'>;

/** `cls`'s clear of Hell's Baal as `hero` stands, on `save` (its ranks, its Tomes, its edited mark). */
export function clearRecord(save: Save, cls: ClassName, hero: Hero, extra: Partial<RecordInput> = {}) {
  const input: RecordInput = {
    runId: 'r_redraft_token_00001',
    player: 'p_redraft_token_00001',
    name: null,
    build: '20261025.1 · abcdef0',
    platform: 'web',
    lang: 'en',
    endedAt: '2026-10-25T00:00:00.000Z',
    board: { kind: 'difficulty', difficulty: 'hell' },
    time: 1900,
    continued: true,
    cls,
    level: hero.level,
    xp: 0,
    glow: false,
    hero: { ...hero, slots: hero.slots ?? 6 } as RecordInput['hero'],
    equipped: {},
    ranks: save.ranks,
    extraRanks: save.extraRanks,
    tomes: cainGifts(save, cls).attributes,
    stats: [],
    numbers: { life: 500, strength: 40, dexterity: 40, vitality: 40, energy: 40, fireResist: 0, coldResist: 0, lightningResist: 0, poisonResist: 0, magicFind: 0 },
    // Every build since the leaderboard's first sends its pace (legit.ts paceFits).
    pace: { kills: 2000, seconds: 1900, damage: 1e7, damageSeconds: 1900 },
    imported: false,
    edited: !!save.leaderboard?.edited,
    ...extra,
  };
  return makeRecord(input);
}

/** The service's rules as the VPS holds every run: a dev's build and no tables. */
const SERVICE: LegitContext = { releases: null, tables: null, now: Date.parse('2026-10-25T00:00:00Z'), acceptDev: false };

/** What the service refuses `cls`'s clear as `hero` stands for: its record read as sent (validateRecord), then its rules. */
export function refusedFor(save: Save, cls: ClassName, hero: Hero): string[] {
  const read = validateRecord(JSON.parse(JSON.stringify(clearRecord(save, cls, hero))));
  if ('error' in read) return [`unread: ${read.error}`];
  return [...new Set(breaches(read, SERVICE).map((b) => b.reason))];
}
