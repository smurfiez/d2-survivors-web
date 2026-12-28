// A Terror tier clear's record as the game sends it with its win (HOR-7091, src/game/leaderboard.ts makeRecord's
// shape): a level 1 hero with nothing worn, no skill and no point spent, which the legit rules pass. For
// the boards' tests and the staging smoke (smoke.ts), which play a run with no game to make one.

/** Each class's attributes as D2 starts her (charstats.txt). */
const BASE: Record<string, [number, number, number, number]> = {
  amazon: [20, 25, 20, 15],
  assassin: [20, 20, 20, 25],
  barbarian: [30, 20, 25, 10],
  druid: [15, 20, 25, 20],
  necromancer: [15, 25, 15, 25],
  paladin: [25, 20, 25, 15],
  sorceress: [10, 25, 10, 35],
};

export function testRecord(cls: string, tier: number, runId: string, level = 1) {
  const [strength, dexterity, vitality, energy] = BASE[cls];
  const none = { strength: 0, dexterity: 0, vitality: 0, energy: 0 };
  return {
    v: 6,
    runId: runId.padEnd(16, '0'),
    player: 'onlinexxxxxxxxxxxxxx',
    name: null,
    build: 'dev',
    platform: 'web',
    lang: 'en',
    endedAt: '2026-11-08T12:00:00.000Z',
    board: { kind: 'tier', tier },
    time: 100,
    continued: true,
    act: 5,
    hero: {
      class: cls,
      level,
      xp: 0,
      glow: false,
      slots: 6,
      skills: [],
      passives: [],
      trees: [0, 0, 0],
      attributes: none,
      points: { cards: none, spent: none, unspent: 0, charsi: none, tomes: 0 },
      stats: [{ label: 'Level', value: String(level) }],
      numbers: { life: 40, strength, dexterity, vitality, energy, fireResist: 0, coldResist: 0, lightningResist: 0, poisonResist: 0, magicFind: 0 },
      gear: [],
    },
    flags: [],
    notes: [],
  };
}
