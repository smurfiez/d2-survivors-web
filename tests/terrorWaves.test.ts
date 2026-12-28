// HOR-3067: a Terror tier's field comes as a set count of monsters in nine waves, then its boss as the tenth
// (terrorWaves.ts). The numbers are held here, and the Director is played on a stub world, as actEnd.test.ts plays it:
// enemies.ts's spawns are stood in for, and a hero is a loop that fells what's standing, or doesn't.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, o: { rank?: Enemy['rank']; name?: string } = {}) => {
    const e = monster(kind === 'barrel' || kind === 'urn' ? 'breakable' : (o.rank ?? 'normal'), x, y, o.name ?? null);
    world.enemies.push(e);
    return e;
  },
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));
vi.mock('../src/game/pickups.ts', () => ({
  MAX_ITEM_LEVEL: 99,
  dropItem: () => {},
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  updatePickups: () => 0,
}));

const { Director, RANGED_GIVE, RANGED_HELD } = await import('../src/game/stage.ts');
const { ACT_LENGTH } = await import('../src/game/acts/index.ts');
const { countField } = await import('../src/game/field.ts');
const waves = await import('../src/game/terrorWaves.ts');
const { DEEP_FROM, DEEP_MONSTERS, FASTEST_WAVES, FIELD_FULL_TIER, FIELD_GROWS, FIELD_MOST, FIELD_PACE_FROM, FIELD_PACE_TOP, fieldGrowth, fieldOf, grownField, paceGrowth, tierGrowth, WAVE_FIELD, WAVE_MOST, elitesStanding, nextWave, standingWeight, trashWeight, waveDue, waveField, startWaves, tierMonsters, waveBatch, waveBatchNow, waveClock, waveLine, WAVE_LEFT, WAVE_NEXT, WAVE_SECONDS, WAVES, WAVE_SPAN } = waves;
const { TIER_DEEP, TIER_FASTEST_WAVES, TIER_TIME_FLOOR, tierMonsterCount } = await import('../src/leaderboard/rules.ts');
const { FIELD_YIELDS } = await import('../src/game/monsterBank.ts');
const { monsterType, useDifficulty, useMonsterData } = await import('../src/game/bestiary.ts');

function monster(rank: Enemy['rank'], x: number, y: number, name: string | null, immune: string[] = []): Enemy {
  return {
    kind: 'fallen1',
    type: { id: 'fallen1', level: 1, immune, name: 'Fallen', art: 'skeleton', melee: [], ranged: [], minions: [], party: [1, 1] },
    rank,
    name,
    mods: [],
    x,
    y,
    radius: 10,
    life: 100,
    maxLife: 100,
    resist: 1,
    xp: 10,
    retiring: false,
    born: 0,
    dead: false,
    sprite: { destroy() {}, alpha: 1, position: { set() {} } },
  } as unknown as Enemy;
}

/**
 * A Hell run's world in Act I (Game.startTerror's for a tier: a hero past Baal), at its act's start; her side has dealt
 * `dealt` (combat.ts canHurt, HOR-3409): physical with nothing lowering it, by default.
 */
function run(tier: number | null, dealt: World['dealt'] = { elements: { physical: [{ lowerResist: 0, pierce: 0 }] }, curse: {}, aura: {} }): World {
  return {
    difficulty: 'hell',
    dealt,
    element: null,
    time: 0,
    act: 0,
    actStart: 0,
    pastBaal: 2,
    ...(tier !== null && { terror: { tier, level: 85 + tier, affixes: [] } }),
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 90, life: 2000, maxLife: 2000, cls: 'barbarian' },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {}, missiles: {} },
    monsters: { request() {}, collect() {}, anims: () => ({}), has: () => true, settled: true },
  } as unknown as World;
}

/** A hero who fells every monster standing each frame but the act's boss: the fastest a tier can go. */
function fellAll(w: World) {
  for (const e of w.enemies) {
    if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss') continue;
    e.dead = true;
    w.kills++;
  }
}

/** Plays the Director at `dt` until `until` (world time) or `stop` says so; `hero` acts each frame. */
function play(w: World, until: number, hero: (w: World) => void, stop: () => boolean = () => false, dt = 0.1) {
  const director = new Director(w);
  director.ready(w);
  while (w.time < until && !stop()) {
    w.time += dt;
    director.update(w, dt);
    hero(w);
  }
  return director;
}

describe("a tier's monsters and its waves (HOR-3067)", () => {
  test('X climbs with the tier, 500 more each time tier + 10 doubles, in nine equal waves', () => {
    expect([1, 10, 30, 70, 100, 150, 1000, 9999].map(tierMonsters)).toEqual([2565, 2997, 3501, 3996, 4230, 4734, 10008, 53442]);
    for (let tier = 1; tier < 300; tier++) {
      expect(tierMonsters(tier) % WAVES).toBe(0);
      expect(tierMonsters(tier + 1)).toBeGreaterThanOrEqual(tierMonsters(tier));
    }
  });

  // HOR-8136: the strongest heroes waited out the waves' hold at every depth; past tier 100 the count climbs DEEP_MONSTERS
  // a tier more, 1.5 times the slow climb's by tier 700, and up to 100 it is the slow climb's alone.
  test('past tier 100 the count climbs by DEEP_MONSTERS a tier too: 5,157 at 200, 5,904 at 300, 7,191 at 500, 8,361 at 700', () => {
    const slow = (tier: number) => Math.round((2500 + (500 * Math.log(1 + Math.max(1, tier) / 10)) / Math.LN2) / WAVES) * WAVES;
    for (let tier = 1; tier <= DEEP_FROM; tier++) expect(tierMonsters(tier)).toBe(slow(tier));
    expect([100, 200, 300, 500, 700].map(tierMonsters)).toEqual([4230, 5157, 5904, 7191, 8361]);
    expect(tierMonsters(700) / slow(700)).toBeCloseTo(1.5, 2);
    expect(DEEP_MONSTERS * (700 - DEEP_FROM)).toBeCloseTo(slow(700) / 2, 6);
    // waveField takes no tier: what grows the field with the tier is tierGrowth, by the wave's size (HOR-8337).
    expect(waveField.length).toBe(1);
  });

  test("the field a wave's batches wait on opens at 80 and climbs to 150 by the ninth", () => {
    expect(Array.from({ length: WAVES }, (_, i) => waveField(i))).toEqual([80, 89, 98, 106, 115, 124, 133, 141, 150]);
  });

  // HOR-8337: a hero killing fast meets a deeper field, up to twice it; one who can't keep up meets today's.
  test("the pace grows the field past twice a normal player's kills a minute, up to twice it, and never thins it", () => {
    expect([FIELD_PACE_FROM, FIELD_PACE_TOP, FIELD_GROWS]).toEqual([900, 2700, 2]);
    for (const pace of [0, 100, 450, 900]) expect(paceGrowth(pace)).toBe(1);
    expect(paceGrowth(1800)).toBeCloseTo(1.5, 9);
    for (const pace of [2700, 4000, 1e6]) expect(paceGrowth(pace)).toBe(2);
    // Never falls as the pace rises.
    for (let pace = 0; pace < 4000; pace += 50) expect(paceGrowth(pace + 50)).toBeGreaterThanOrEqual(paceGrowth(pace));
  });

  // HOR-8337, the owner's of 21 and 27 Nov: past tier 100 the field grows with the wave, whole at FIELD_FULL_TIER (where the
  // deep heroes wall on the tier curve); up to it, as it was.
  test('past tier 100 the field grows with its wave to FIELD_MOST at FIELD_FULL_TIER, the pace on top, at most FIELD_MOST times waveField', () => {
    const size = (tier: number) => startWaves(tier, 0, 0).size;
    for (const tier of [1, 10, 30, 60, 100]) expect(tierGrowth(size(tier))).toBe(1);
    expect([150, 200, 300, 400, 500, 700, 1500].map((t) => +tierGrowth(size(t)).toFixed(2))).toEqual([1.17, 1.32, 1.58, 1.81, 2.02, 2.43, 3]);
    expect(tierGrowth(size(FIELD_FULL_TIER))).toBe(FIELD_MOST);
    // Never falls as the tier climbs.
    for (let tier = 1; tier < 3000; tier += 7) expect(tierGrowth(size(tier + 7))).toBeGreaterThanOrEqual(tierGrowth(size(tier)));
    expect(FIELD_MOST).toBe(3);
    // Up to tier 100 and under FIELD_PACE_FROM, the field is waveField's: the ladder's builds and every new Terror hero.
    for (const tier of [1, 30, 100]) expect(Array.from({ length: WAVES }, (_, i) => grownField(i, size(tier), FIELD_PACE_FROM))).toEqual(Array.from({ length: WAVES }, (_, i) => waveField(i)));
    // Tier 100's fastest: the pace alone, twice.
    expect(Array.from({ length: WAVES }, (_, i) => grownField(i, size(100), 2700))).toEqual([160, 178, 196, 212, 230, 248, 266, 282, 300]);
    // Tier 1,000 at a normal pace: the tier alone, whole, 240 to 450; tier 300's 126 to 237.
    expect([grownField(0, size(1000), 450), grownField(8, size(1000), 450)]).toEqual([240, 450]);
    expect([grownField(0, size(300), 450), grownField(8, size(300), 450)]).toEqual([126, 237]);
    // Tier 300's fastest: 1.58 × 2 holds at FIELD_MOST, as does tier 2,500's slowest; tier 200's (1.32 × 2) just under.
    expect(fieldGrowth(size(300), 2700)).toBe(FIELD_MOST);
    expect(fieldGrowth(size(200), 2700)).toBeCloseTo(2.64, 2);
    expect(fieldGrowth(size(835), 2700)).toBe(FIELD_MOST);
    expect(fieldGrowth(size(2500), 0)).toBe(FIELD_MOST);
    expect(grownField(8, size(9999), 1e6)).toBe(FIELD_MOST * WAVE_FIELD);
    // A wave's own field (Tools of the Trade's) never grows; without a pace (The Siege's) it's waveField's at every tier.
    expect(fieldOf({ wave: 3, size: size(835), field: 120 }, 5000)).toBe(120);
    expect(fieldOf({ wave: 3, size: size(835) })).toBe(waveField(3));
    expect(fieldOf({ wave: 3, size: size(100) }, 5000)).toBe(2 * waveField(3));
    expect(fieldOf({ wave: 3, size: size(835) }, 0)).toBe(Math.round(waveField(3) * tierGrowth(size(835))));
  });

  test('a wave comes a twelfth a second, never more than is left of it or the field has room for', () => {
    const w = startWaves(1, 0, 0);
    expect(w.size).toBe(285);
    expect(waveBatch(w.size)).toBe(24);
    expect(waveBatchNow(w, 1000)).toBe(24);
    expect(waveBatchNow(w, 5)).toBe(5);
    w.sent = 280;
    expect(waveBatchNow(w, 1000)).toBe(5);
    w.sent = 285;
    expect(waveBatchNow(w, 1000)).toBe(0);
  });

  test("the next wave waits till this one is all in, only WAVE_NEXT of a wave stands and 11 s have gone; the ninth's end is the boss's coming", () => {
    const w = startWaves(1, 0, 0);
    // Waves overlap (HOR-3408): 40% of a wave may stand as the next of the first eight begins.
    expect(WAVE_NEXT).toBe(0.4);
    const left = Math.floor(w.size * WAVE_NEXT);
    expect(nextWave(w, 0, 0, 20)).toBe(false);
    w.sent = w.size;
    expect(nextWave(w, left + 1, 200, 20)).toBe(false);
    // Its packs brought it in early: it's held till WAVE_SECONDS - 1 have gone.
    expect(nextWave(w, left, 200, WAVE_SECONDS - 1.5)).toBe(false);
    expect(nextWave(w, left, 200, WAVE_SECONDS - 1)).toBe(true);
    expect(w).toMatchObject({ wave: 1, sent: 0, killsAt: 200, startedAt: WAVE_SECONDS - 1, done: false });
    // The 60 s backstop stays: what stands past WAVE_NEXT holds the next no longer than WAVE_MOST.
    w.sent = w.size;
    expect(nextWave(w, w.size, 300, WAVE_SECONDS - 1 + WAVE_MOST - 0.5)).toBe(false);
    expect(nextWave(w, w.size, 300, WAVE_SECONDS - 1 + WAVE_MOST)).toBe(true);
    for (let i = 2; i < WAVES; i++) {
      w.sent = w.size;
      nextWave(w, 0, 0, 1000 * i);
    }
    expect(w.done).toBe(true);
  });

  test('one of the first eight moves on WAVE_MOST after it began whatever stands, what had not come of it coming with the next', () => {
    const w = startWaves(1, 0, 0);
    w.sent = 40;
    expect(nextWave(w, 200, 10, WAVE_MOST - 0.5)).toBe(false);
    expect(nextWave(w, 200, 10, WAVE_MOST)).toBe(true);
    expect(w).toMatchObject({ wave: 1, sent: 0, carry: w.size - 40, startedAt: WAVE_MOST });
    expect(waveDue(w)).toBe(2 * w.size - 40);
    for (let i = 2; i < WAVES; i++) nextWave(w, 200, 10, WAVE_MOST * i);
    expect(w.wave).toBe(WAVES - 1);
    // Nothing more was sent: every wave's ninth waits on the last.
    expect(waveDue(w)).toBe(WAVES * w.size - 40);
  });

  test('what stands weighs by rank, as D2 shares out its experience: a champion 3, a unique or super unique 5, the rest 1 (HOR-3409)', () => {
    const at = (rank: Enemy['rank'], dead = false) => ({ rank, dead });
    expect(standingWeight([at('normal'), at('champion'), at('boss'), at('actBoss')])).toBe(1 + 3 + 5 + 1);
    // A unique's minions count one; the dead and the breakables nothing.
    expect(standingWeight([at('boss'), at('normal'), at('normal'), at('normal'), at('champion', true), at('breakable')])).toBe(8);
    // What the ninth's line weighs: all but the champions and uniques.
    expect(trashWeight([at('boss'), at('champion'), at('normal'), at('normal'), at('actBoss'), at('normal', true)])).toBe(3);
  });

  test("the treasure thief, a champion, counts nothing toward a wave: not its weight, not the ninth's line, not its elites", () => {
    const thief = { rank: 'champion' as const, dead: false, thief: true as const };
    const normal = { rank: 'normal' as const, dead: false };
    expect(standingWeight([thief, normal])).toBe(1);
    expect(trashWeight([thief, normal])).toBe(1);
    expect(elitesStanding([thief, normal], () => true)).toBe(0);
    // Running from the hero in the ninth, he doesn't hold the boss.
    const w = startWaves(1, 0, 0);
    for (let i = 1; i < WAVES; i++) nextWave(w, 0, 0, WAVE_MOST * i);
    w.sent = waveDue(w);
    const field = [thief];
    expect(nextWave(w, standingWeight(field), 0, WAVE_MOST * WAVES, elitesStanding(field, () => true), trashWeight(field))).toBe(true);
  });

  test("champions her build can't hurt, 16 or 40 of them weighing past the line, don't hold the boss: he comes once the rest is down (HOR-3409)", () => {
    for (const champions of [16, 40]) {
      const w = startWaves(1, 0, 0);
      for (let i = 1; i < WAVES; i++) nextWave(w, 3 * champions, 0, WAVE_MOST * i, 0);
      expect(w.wave).toBe(WAVES - 1);
      w.sent = waveDue(w);
      const t = WAVE_MOST * WAVES;
      const standing = 3 * champions + 10;
      expect(standing).toBeGreaterThan(w.size * WAVE_LEFT);
      // Immune to all she deals, none counts among the elites the boss waits for (elitesStanding's `hurts`).
      expect(nextWave(w, standing, 0, t, 0, 10)).toBe(true);
      expect(w.done).toBe(true);
    }
  });

  test('the rest over WAVE_LEFT holds the boss whatever the elites do (HOR-3409)', () => {
    const w = startWaves(1, 0, 0);
    for (let i = 1; i < WAVES; i++) nextWave(w, 0, 0, WAVE_MOST * i);
    w.sent = waveDue(w);
    const t = WAVE_MOST * WAVES;
    const over = Math.floor(w.size * WAVE_LEFT) + 1;
    expect(nextWave(w, over + 6, 0, t, 2, over)).toBe(false);
    expect(nextWave(w, over + 6, 0, t + 1e6, 2, over)).toBe(false);
    expect(nextWave(w, over, 0, t + 2e6, 0, over)).toBe(false);
    // Down to the line, the two champions up: still held, however long.
    expect(nextWave(w, 6, 0, t + 3e6, 2, 0)).toBe(false);
    expect(nextWave(w, 6, 0, t + 4e6, 2, 0)).toBe(false);
    expect(nextWave(w, 0, 0, t + 4e6, 0, 0)).toBe(true);
  });

  test('the boss waits for every champion and unique she can hurt, however long, and comes the moment they fall (HOR-3409)', () => {
    const w = startWaves(1, 0, 0);
    for (let i = 1; i < WAVES; i++) nextWave(w, 0, 0, WAVE_MOST * i);
    w.sent = waveDue(w);
    const t = WAVE_MOST * WAVES;
    // One champion pack (3 of them) and a unique, 14 weighed: under the line, yet the boss waits, with no limit of its own.
    expect(nextWave(w, 14, 0, t, 4)).toBe(false);
    expect(nextWave(w, 14, 0, t + 1e6, 4)).toBe(false);
    // Killed: he comes at once.
    expect(nextWave(w, 0, 0, t + 1e6 + 0.1, 0)).toBe(true);
    expect(w.done).toBe(true);
    // An elite left standing doesn't hold an earlier wave beyond its weight.
    const u = startWaves(1, 0, 0);
    u.sent = waveDue(u);
    expect(nextWave(u, 5, 0, WAVE_SECONDS, 1)).toBe(true);
    // The count: champions and uniques standing that she can hurt, not their minions, the dead, an act boss or one she can't.
    const at = (rank: string, dead = false, immune = false) => ({ rank: rank as Enemy['rank'], dead, immune });
    const field = [at('champion'), at('boss'), at('minion'), at('normal'), at('champion', true), at('actBoss'), at('champion', false, true)];
    expect(elitesStanding(field, (e) => !e.immune)).toBe(2);
    expect(waveLine({ wave: 9, of: 9, left: 14, done: false, elites: 2 })).toBe('Wave 9 of 9 · 14 left · 2 elites');
    expect(waveLine({ wave: 9, of: 9, left: 5, done: false, elites: 1 })).toBe('Wave 9 of 9 · 5 left · 1 elite');
    expect(waveLine({ wave: 3, of: 9, left: 200, done: false, elites: 2 })).toBe('Wave 3 of 9 · 200 left');
  });

  test('the ninth never moves on by time: the boss comes only once the tier is all in and all but WAVE_LEFT of a wave down (the user, 25 Oct)', () => {
    const w = startWaves(1, 0, 0);
    for (let i = 1; i < WAVES; i++) nextWave(w, 0, 0, WAVE_MOST * i);
    expect(w.wave).toBe(WAVES - 1);
    expect(nextWave(w, 500, 0, 1e6)).toBe(false);
    w.sent = waveDue(w) - 1;
    expect(nextWave(w, 0, 0, 1e6)).toBe(false);
    w.sent = waveDue(w);
    expect(nextWave(w, Math.floor(w.size * WAVE_LEFT) + 1, 0, 1e6)).toBe(false);
    expect(nextWave(w, Math.floor(w.size * WAVE_LEFT), 0, 1e6)).toBe(true);
    expect(w.done).toBe(true);
    expect(waveBatchNow(w, 1000)).toBe(0);
  });

  test("the act's clock runs a ninth of the act through each wave as it falls, stops short of the boss and never goes back", () => {
    const w = startWaves(1, 0, 0);
    expect(waveClock(w, 0)).toBe(0);
    expect(waveClock(w, w.size)).toBe(WAVE_SPAN);
    let last = 0;
    for (let wave = 0; wave < WAVES; wave++) {
      for (let k = 0; k <= w.size; k += 7) {
        const clock = waveClock(w, w.killsAt + k);
        expect(clock).toBeGreaterThanOrEqual(last);
        expect(clock).toBeLessThan(ACT_LENGTH);
        last = clock;
      }
      w.sent = w.size;
      nextWave(w, 0, w.killsAt + w.size, w.startedAt + WAVE_SECONDS);
    }
    expect(waveClock(w, 1e9)).toBe(ACT_LENGTH);
  });

  test("the HUD's row names the wave and what's left of it, and none once the boss is due", () => {
    expect(waveLine({ wave: 3, of: 9, left: 212, done: false })).toBe('Wave 3 of 9 · 212 left');
    expect(waveLine({ wave: 9, of: 9, left: 0, done: true })).toBe('');
    expect(waveLine(null)).toBe('');
  });

  test("the leaderboard's tier floor stays under the fastest the waves allow", () => {
    expect(TIER_TIME_FLOOR).toBeLessThan(FASTEST_WAVES);
  });

  // HOR-8136: the leaderboard's own copy of the count (pure, no game imports), which its kills a minute and a clear's
  // gold follow: the same at every tier, the deeper climb too.
  test("the leaderboard's count is the waves' at every tier, and its fastest waves theirs", () => {
    expect(TIER_FASTEST_WAVES).toBe(FASTEST_WAVES);
    expect(TIER_DEEP).toEqual({ from: DEEP_FROM, each: DEEP_MONSTERS });
    for (let tier = 1; tier <= 2000; tier++) expect(tierMonsterCount(tier)).toBe(tierMonsters(tier));
    for (const tier of [3000, 5000, 9999]) expect(tierMonsterCount(tier)).toBe(tierMonsters(tier));
  });
});

describe('the Director plays a tier as waves (HOR-3067)', () => {
  test('a hero who fells everything at once meets the nine waves in about two minutes, never under FASTEST_WAVES, then the boss, and about X kills', () => {
    const w = run(1);
    const director = play(w, 600, fellAll, () => !!w.actBoss);
    expect(w.actBoss).not.toBeNull();
    // Nine waves of twelve batches a second, each held 11 s at least.
    expect(w.time).toBeGreaterThanOrEqual(FASTEST_WAVES);
    expect(w.time).toBeLessThan(FASTEST_WAVES + 30);
    // About the tier's count: a pack's party may run past its batch, and the act's own events come on top.
    expect(w.kills).toBeGreaterThanOrEqual(tierMonsters(1));
    expect(w.kills).toBeLessThan(tierMonsters(1) * 1.4);
    // The act's clock stood at the boss's coming as he came, and the HUD's row has gone.
    expect(w.time - w.actStart).toBeGreaterThanOrEqual(ACT_LENGTH);
    expect(waveLine(director.waveState)).toBe('');
  });

  test('a hero who fells nothing holds a wave WAVE_MOST at most and the field about WAVE_FIELD, and never meets the boss', () => {
    const w = run(1);
    const director = play(w, WAVE_MOST - 1, () => {});
    expect(director.waveState).toMatchObject({ wave: 1, done: false });
    // The hero's pace is nothing: the field is today's (HOR-8337). waveState counts from 1, the waves from 0.
    expect(director.fieldCap(w)).toBe(waveField(0));
    // A batch's last pack may bring its party past it, and the act's events come on top.
    expect(countField(w.enemies).alive).toBeLessThanOrEqual(WAVE_FIELD + 60);
    // The act's clock waits on the waves: nothing fell, so it stands at the act's start.
    expect(w.time - w.actStart).toBeLessThan(1);
    // Its elite packs come by her kills, not with the wave's burst: with none, none came.
    expect(w.enemies.filter((e) => e.rank === 'champion' || e.rank === 'boss')).toEqual([]);
    // The waves move on by time to the ninth, the areas with them; the boss waits for kills.
    const later = run(1);
    const waited = play(later, 1200, () => {});
    expect(waited.waveState).toMatchObject({ wave: WAVES, done: false });
    expect(later.actBoss).toBeNull();
  });

  // HOR-8337: the cap grows with the tier, and with the kills a minute the hero keeps up, the elite packs' pace (a minute's
  // smoothing); it starts each act at its tier's, thins back to it once the hero falls behind, and The Siege's never grows.
  test("a fast killer's field at tier 500 grows to FIELD_MOST times waveField's, and thins back to the tier's once the hero stops killing", () => {
    const w = run(500);
    const director = new Director(w);
    director.ready(w);
    const tier = tierGrowth(startWaves(500, 0, 0).size);
    const caps: number[] = [];
    // A hero who fells all that stands each frame, through the first wave and into the sixth.
    while (director.waveState!.wave < 6 && w.time < 200) {
      w.time += 0.1;
      director.update(w, 0.1);
      caps.push(director.fieldCap(w) ?? 0);
      fellAll(w);
    }
    // The first frames are the tier's field: each act starts at a normal pace. Tier 500's is 2.02 times waveField's.
    expect(caps[0]).toBe(Math.round(waveField(0) * tier));
    // T500's waves come 67 a second (4,000 a minute), past FIELD_PACE_TOP: a minute in, the cap is FIELD_MOST times waveField's.
    expect(director.fieldCap(w)).toBe(FIELD_MOST * waveField(5));
    // The hero stops: within two minutes the pace is under FIELD_PACE_FROM and the field the tier's.
    const stopped = w.time;
    while (w.time < stopped + 120) {
      w.time += 0.1;
      director.update(w, 0.1);
    }
    expect(director.fieldCap(w)).toBe(Math.round(waveField(director.waveState!.wave - 1) * tier));
    // The same hero in The Siege meets waveField's alone.
    const siege = Object.assign(run(700), { siege: { infernal: false, began: 0, jumps: 0, acts: 0, deepest: 700 } });
    const held = new Director(siege);
    held.ready(siege);
    let grown = 0;
    while (siege.time < 40) {
      siege.time += 0.1;
      held.update(siege, 0.1);
      const cap = held.fieldCap(siege);
      if (cap !== null) grown = Math.max(grown, cap - waveField(held.waveState!.wave - 1));
      fellAll(siege);
    }
    expect(siege.kills).toBeGreaterThan(1000);
    expect(grown).toBe(0);
  });

  test('waves overlap: a hero who leaves 60 standing, past WAVE_LEFT and under WAVE_NEXT, meets wave after wave and never an empty field (HOR-3408)', () => {
    const w = run(1);
    const size = startWaves(1, 0, 0).size;
    const keep = 60;
    expect(keep).toBeGreaterThan(size * WAVE_LEFT);
    expect(keep).toBeLessThan(size * WAVE_NEXT);
    const director = new Director(w);
    director.ready(w);
    let second: number | null = null;
    let thinnest = Infinity;
    while (w.time < 120) {
      w.time += 0.1;
      director.update(w, 0.1);
      const standing = w.enemies.filter((e) => !e.dead && e.rank !== 'breakable');
      for (const e of standing.slice(keep)) {
        e.dead = true;
        w.kills++;
      }
      if (second === null && director.waveState!.wave > 1) second = w.time;
      if (w.time > 15) thinnest = Math.min(thinnest, standing.length);
    }
    // Each wave all in and 11 s gone, the next came, where at 15% it waited WAVE_MOST on the 60 she left.
    expect(second).not.toBeNull();
    expect(second!).toBeLessThan(WAVE_MOST / 2);
    expect(director.waveState!.wave).toBeGreaterThanOrEqual(4);
    // And the field held what she left: it never drained between waves.
    expect(thinnest).toBeGreaterThanOrEqual(keep);
  });

  test("more than WAVE_NEXT of a wave standing doesn't bring the next before WAVE_MOST", () => {
    // In play the first waves' field (80 to 106 at tier 1) keeps a wave from all coming in while that many stand; the
    // gate is played on its own here.
    const w = startWaves(1, 0, 0);
    w.sent = w.size;
    const over = Math.floor(w.size * WAVE_NEXT) + 1;
    expect(nextWave(w, over, 0, WAVE_MOST - 0.5)).toBe(false);
    expect(nextWave(w, over, 0, WAVE_MOST)).toBe(true);
  });

  test('elites left standing in the ninth, under the line by head count, hold the boss back till they fall, however long (HOR-3409)', () => {
    // Every monster falls as it comes but the elites she leaves in the ninth: four champion packs of three and two
    // uniques, 14 head (under the 42 of a tier 1 wave's 15%) weighing 46 (over it). By head count the boss came.
    const w = run(1);
    const director = new Director(w);
    director.ready(w);
    const size = startWaves(1, 0, 0).size;
    const elites: Enemy[] = [];
    let ninth = Infinity;
    while (w.time < Math.min(900, ninth + 300) && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      if (director.waveState!.wave === WAVES && !elites.length) {
        ninth = w.time;
        for (let i = 0; i < 12; i++) elites.push(monster('champion', 300, 0, null));
        for (let i = 0; i < 2; i++) elites.push(monster('boss', 300, 0, `Unique ${i}`));
        w.enemies.push(...elites);
      }
      for (const e of w.enemies) {
        if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || elites.includes(e)) continue;
        e.dead = true;
        w.kills++;
      }
    }
    expect(elites.length).toBeLessThanOrEqual(size * WAVE_LEFT);
    expect(standingWeight(elites)).toBe(46);
    expect(standingWeight(elites)).toBeGreaterThan(size * WAVE_LEFT);
    expect(w.actBoss).toBeNull();
    expect(director.waveState).toMatchObject({ wave: WAVES, done: false });
    // The HUD's row counts them as the waves weigh them.
    expect(waveLine(director.waveState)).toBe('Wave 9 of 9 · 14 elites left');
    // One champion pack down, they weigh 37: the boss still waits for the rest (the user, 26 Oct)...
    for (const e of elites.slice(0, 3)) e.dead = true;
    const before = w.time;
    while (w.time < before + 10 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
    }
    expect(w.actBoss).toBeNull();
    expect(waveLine(director.waveState)).toBe('Wave 9 of 9 · 11 elites left');
    // ...and comes once they're all down, inside the grace.
    for (const e of elites) e.dead = true;
    const after = w.time;
    while (w.time < after + 2 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
    }
    expect(w.actBoss).not.toBeNull();
  });

  test("16 or 40 champions immune to her one element, left standing since the first waves, don't hold the boss: he comes as the rest is down (the release review, HOR-3409)", () => {
    for (const count of [16, 40]) {
      // A fire Sorceress's tier: every wave from the first leaves its fire immune champions standing, and she fells the rest.
      const w = run(1, { elements: { fire: [{ lowerResist: 0, pierce: 0 }] }, curse: {}, aura: {} });
      const director = new Director(w);
      director.ready(w);
      const immune: Enemy[] = [];
      let ninth = Infinity;
      while (w.time < 3600 && !w.actBoss) {
        w.time += 0.1;
        director.update(w, 0.1);
        const wave = director.waveState!.wave;
        if (immune.length < Math.ceil((count * wave) / WAVES)) {
          const e = monster('champion', 300, 0, null, ['fire']);
          immune.push(e);
          w.enemies.push(e);
        }
        if (wave === WAVES && ninth === Infinity) ninth = w.time;
        for (const e of w.enemies) {
          if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || immune.includes(e)) continue;
          e.dead = true;
          w.kills++;
        }
      }
      expect(immune.filter((e) => !e.dead)).toHaveLength(count);
      expect(standingWeight(immune)).toBeGreaterThan(startWaves(1, 0, 0).size * WAVE_LEFT);
      expect(w.actBoss).not.toBeNull();
      // The ninth comes in over a dozen seconds or so, she fells it as it comes, and the boss follows.
      expect(w.time).toBeLessThanOrEqual(ninth + 2 * WAVE_SECONDS);
    }
  });

  test('the same champions hold the boss once a Conviction breaks their immunity: her fire can hurt them (HOR-3409)', () => {
    // Conviction's -100% fire lands at a fifth on an immune: 100 to 80.
    const w = run(1, { elements: { fire: [{ lowerResist: 0, pierce: 0 }] }, curse: {}, aura: { fire: 100 } });
    const director = new Director(w);
    director.ready(w);
    const immune: Enemy[] = [];
    let ninth = Infinity;
    while (w.time < Math.min(3600, ninth + 300) && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      if (director.waveState!.wave === WAVES && ninth === Infinity) {
        ninth = w.time;
        for (let i = 0; i < 6; i++) immune.push(monster('champion', 300, 0, null, ['fire']));
        w.enemies.push(...immune);
      }
      for (const e of w.enemies) {
        if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || immune.includes(e)) continue;
        e.dead = true;
        w.kills++;
      }
    }
    expect(w.actBoss).toBeNull();
    expect(waveLine(director.waveState)).toBe('Wave 9 of 9 · 6 elites left');
    for (const e of immune) e.dead = true;
    const after = w.time;
    while (w.time < after + 2 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
    }
    expect(w.actBoss).not.toBeNull();
  });

  test("\"left\" counts the waves' own and only goes down; elite packs that aren't the wave's hold no wave back (HOR-3529)", () => {
    // A tier played felling the wave's own as they come, with or without an elite pack of three champions every 20 s
    // that isn't the wave's (one that came by her kills) left standing.
    const play = (packs: boolean) => {
      const w = run(1);
      const director = new Director(w);
      director.ready(w);
      let last = Infinity;
      let lastWave = 0;
      let rose = 0;
      while (w.time < 3600 && !w.actBoss) {
        w.time += 0.1;
        director.update(w, 0.1);
        const state = director.waveState!;
        if (packs && Math.round(w.time * 10) % 200 === 0 && state.wave < WAVES) w.enemies.push(...[0, 1, 2].map(() => monster('champion', 300, 0, null)));
        if (!state.done && state.wave === lastWave && state.left > last) rose++;
        last = state.left;
        lastWave = state.wave;
        for (const e of w.enemies) {
          if (e.dead || e.rank === 'actBoss' || (!e.ofWave && state.wave < WAVES)) continue;
          e.dead = true;
          w.kills++;
        }
      }
      expect(w.actBoss).not.toBeNull();
      return { time: w.time, rose };
    };
    const plain = play(false);
    const packed = play(true);
    // Within a wave the count never went up: it rises only as the next wave begins, with its own monsters to come.
    expect(packed.rose).toBe(0);
    // The packs left standing held no wave back: the tier went by at the waves' own pace.
    expect(Math.abs(packed.time - plain.time)).toBeLessThan(WAVE_SECONDS);
  });

  test('"left" never goes up within a wave for a hero who fells them slower than they come: a batch counts as it stands (HOR-4057)', () => {
    // She fells one every 0.08 s, as the HUD reads the row after each frame at 25 frames a second. Each batch's monsters
    // were taken off what's to come that frame and counted standing only the next: "left" went down by the batch, then
    // back up (130 to 150 on the live tier of 27 Oct).
    const w = run(20);
    const director = new Director(w);
    director.ready(w);
    let last = Infinity;
    let lastWave = 0;
    let rose = 0;
    let next = 0;
    while (w.time < 900 && !w.actBoss) {
      w.time += 1 / 25;
      director.update(w, 1 / 25);
      const state = director.waveState!;
      if (!state.done && state.wave === lastWave && state.left > last) rose++;
      last = state.left;
      lastWave = state.wave;
      if (w.time < next) continue;
      next = w.time + 0.08;
      const e = w.enemies.find((e) => !e.dead && e.rank !== 'actBoss' && e.rank !== 'breakable');
      if (!e) continue;
      e.dead = true;
      w.kills++;
    }
    expect(lastWave).toBeGreaterThan(1);
    expect(rose).toBe(0);
  });

  test('once the ninth has all come in, the last few come back near her (World.gather) and no more elite packs come (HOR-3529)', () => {
    const w = run(1);
    const director = new Director(w);
    director.ready(w);
    while (w.time < 3600 && !(director.waveState!.wave === WAVES && w.gather)) {
      w.time += 0.1;
      director.update(w, 0.1);
      if (director.waveState!.wave < WAVES) expect(w.gather ?? false).toBe(false);
      for (const e of w.enemies) {
        if (e.dead || e.rank === 'actBoss') continue;
        // She leaves the ninth's last few standing.
        if (director.waveState!.wave === WAVES && e.ofWave && w.enemies.filter((o) => !o.dead && o.ofWave).length <= 60) continue;
        e.dead = true;
        w.kills++;
      }
    }
    expect(w.gather).toBe(true);
    const monsters = () => w.enemies.filter((e) => !e.dead && e.rank !== 'breakable').length;
    const standing = monsters();
    for (let i = 0; i < 300; i++) {
      w.time += 0.1;
      director.update(w, 0.1);
    }
    // No elite pack came while the boss waited on them (the barrels and urns kept off-screen aren't monsters).
    expect(monsters()).toBe(standing);
    // Once they're down the boss comes, and the field is a lair's again.
    for (const e of w.enemies) e.dead = true;
    for (let i = 0; i < 30 && !w.actBoss; i++) {
      w.time += 0.1;
      director.update(w, 0.1);
    }
    expect(w.actBoss).not.toBeNull();
    expect(w.gather).toBe(false);
  });

  test('a ninth wave the field refuses ends: what it owes is counted out WAVE_MOST in, and the boss comes once its field is down (HOR-3673)', () => {
    // Minions of Destruction that never loaded: the ninth's picks never came, nothing fell, the act's clock
    // stood, and the ninth waited for them for good.
    const w = run(1);
    const director = new Director(w);
    director.ready(w);
    while (w.time < 600 && director.waveState!.wave < WAVES) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellAll(w);
    }
    const ninth = w.time;
    // Refused as a look not in is: no way of fighting brings it in.
    const refuse = () =>
      vi.spyOn(Director.prototype as unknown as { spawnPack: () => number }, 'spawnPack').mockImplementation(function (this: { artHeld: boolean }) {
        this.artHeld = true;
        return 0;
      });
    try {
      refuse();
      while (w.time < ninth + 300 && !w.actBoss) {
        w.time += 0.1;
        director.update(w, 0.1);
        fellAll(w);
        if (w.time < ninth + WAVE_MOST - 1) expect(w.gather ?? false).toBe(false);
      }
      expect(w.actBoss).not.toBeNull();
      expect(w.time - ninth).toBeGreaterThanOrEqual(WAVE_MOST);
      expect(w.time - ninth).toBeLessThan(WAVE_MOST + 10);
      vi.restoreAllMocks();

      // A hero who fells nothing still never meets the boss: her field is full, so nothing is refused it had room for,
      // and nothing is counted out.
      const idle = run(1);
      const waited = new Director(idle);
      waited.ready(idle);
      while (idle.time < 600 && waited.waveState!.wave < WAVES) {
        idle.time += 0.1;
        waited.update(idle, 0.1);
      }
      refuse();
      for (let i = 0; i < 3000; i++) {
        idle.time += 0.1;
        waited.update(idle, 0.1);
      }
      expect(idle.gather ?? false).toBe(false);
      expect(idle.actBoss).toBeNull();
    } finally {
      vi.restoreAllMocks();
    }
  });

  test("the ranged cap's refusals are never counted out: in the ninth the cap gives way, so what it held comes to be fought (HOR-3673)", () => {
    // The Throne's Stygian Furies, the Chaos Sanctuary's Storm Casters: every pick fights from afar and the cap is full.
    // Counted out, a hero who left them standing skipped the rest of the ninth.
    const w = run(1);
    const director = new Director(w);
    director.ready(w);
    while (w.time < 600 && director.waveState!.wave < WAVES) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellAll(w);
    }
    const ninth = w.time;
    const held = director as unknown as { rangedLift: number };
    vi.spyOn(Director.prototype as unknown as { spawnPack: () => number }, 'spawnPack').mockImplementation(function (this: { rangedHeld: boolean }) {
      this.rangedHeld = true;
      return 0;
    });
    try {
      while (w.time < ninth + 300) {
        w.time += 0.1;
        director.update(w, 0.1);
        fellAll(w);
      }
      expect(w.actBoss).toBeNull();
      // A second with no batch owed starts the run again, so it grows most seconds, not every one.
      expect(held.rangedLift).toBeGreaterThanOrEqual(RANGED_GIVE * (300 - RANGED_HELD) * 0.75);
    } finally {
      vi.restoreAllMocks();
    }
  });

  test('a champion out of her sight in the ninth is brought into it after UNSEEN_FOR, and the boss comes as it falls (HOR-3673)', () => {
    // Put to flight as it came back, or keeping its distance past the screen's edge, nearer than World.gather reaches:
    // "the last monster always runs", the field's last 15 none of them on screen.
    const w = run(1);
    const director = new Director(w);
    director.ready(w);
    const inView = (e: Enemy) => Math.abs(e.x - w.player.x) < w.view.halfW && Math.abs(e.y - w.player.y) < w.view.halfH;
    const stray = monster('champion', 650, 0, 'Champion Fallen');
    stray.heading = { x: 1, y: 0 };
    let parked = Infinity;
    while (w.time < 900 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      if (parked === Infinity && director.waveState?.wave === WAVES) {
        parked = w.time;
        w.enemies.push(stray);
      }
      for (const e of w.enemies) {
        if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || (e === stray && !inView(e))) continue;
        e.dead = true;
        w.kills++;
      }
      if (!stray.dead && w.time < parked + 9.9) expect(inView(stray)).toBe(false);
    }
    expect(stray.dead).toBe(true);
    expect(stray.heading).toBeNull();
    expect(w.actBoss).not.toBeNull();
    expect(w.time - parked).toBeGreaterThanOrEqual(10);
  });

  test("Tristram stops a tier's waves where they stood, and back in the tier they go on from there (HOR-3067)", () => {
    const w = run(1);
    const director = new Director(w);
    director.ready(w);
    while (w.time < 600 && director.waveState!.wave < 3) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellAll(w);
    }
    expect(director.waveState!.wave).toBe(3);
    director.enterFarm(w, { level: w.terror!.level, normal: 9, share: 1 }, true);
    expect(director.waveState).toBeNull();
    const there = w.time;
    while (w.time < there + 300) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellAll(w);
    }
    expect(w.actBoss).toBeNull();
    director.leaveFarm(w);
    expect(director.waveState).toMatchObject({ wave: 3, done: false });
  });

  test("monsters backing off don't hold the ninth wave: the boss comes though they still stand (HOR-3319)", () => {
    // A monster whose look the bank let go backs off (monsterBank.ts collect) and is gone once out of sight;
    // one held in view (against a wall) counted as standing, and more than WAVE_LEFT of them held the ninth for good.
    const w = run(1);
    const director = new Director(w);
    director.ready(w);
    const backing = Math.ceil(startWaves(1, 0, 0).size * WAVE_LEFT) + 20;
    let held = 0;
    while (w.time < 900 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      for (const e of w.enemies) {
        if (e.dead || e.retiring || e.rank === 'breakable' || e.rank === 'actBoss') continue;
        if (director.waveState!.wave === WAVES && held < backing) {
          e.retiring = true;
          held++;
          continue;
        }
        e.dead = true;
        w.kills++;
      }
    }
    expect(held).toBe(backing);
    expect(w.enemies.filter((e) => !e.dead && e.retiring)).toHaveLength(backing);
    expect(w.actBoss).not.toBeNull();
    expect(waveLine(director.waveState)).toBe('');
  });

  test("a Hell run that isn't a tier keeps the act's minutes: its clock is the world's and its boss comes at 6:00", () => {
    const w = run(null);
    const director = play(w, ACT_LENGTH + 30, fellAll, () => !!w.actBoss);
    expect(director.waveState).toBeNull();
    expect(w.actStart).toBe(0);
    expect(w.time).toBeGreaterThanOrEqual(ACT_LENGTH);
  });
});

// HOR-3319: the game holds its whole field
// and asks for a tier's boss as ever: from 10 s before his time, which a tier's clock reaches in its ninth wave.
const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = ['monster-catalog.json', 'monsters.json', 'monster-missiles.json'].every((f) => existsSync(`${D2}${f}`));
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

describe.skipIf(!extracted)("the desktop asks for a tier's boss as before (HOR-3319)", () => {
  test("Diablo's art is required from 10 s before his time, in the ninth wave", () => {
    expect(FIELD_YIELDS).toBe(false);
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    useDifficulty('hell', true);
    const w = run(1);
    let asked: { clock: number; wave: number; done: boolean } | null = null;
    const director = new Director(w);
    w.monsters = {
      request(required: { looks: Map<string, unknown> }) {
        if (!asked && required.looks.has('diablo')) asked = { clock: w.time - w.actStart, ...director.waveState! };
      },
      collect() {},
      anims: () => ({}),
      has: () => false,
      settled: true,
    } as unknown as World['monsters'];
    director.nextAct(w, 3);
    while (w.time < 900 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellAll(w);
    }
    expect(w.actBoss?.name).toBe('Diablo');
    expect(asked).toMatchObject({ wave: WAVES, done: false });
    expect(asked!.clock).toBeGreaterThanOrEqual(ACT_LENGTH - 10);
    useMonsterData(null);
  });

  test("Baal comes though the Throne's ninth-wave monsters never load (HOR-3673, HOR-4147)", () => {
    // 20261028.1: the Minions of Destruction's art failed to load, the Throne's ninth wave sent nothing,
    // its clock stood in their area, and Baal never came, 15 monsters on the field.
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    useDifficulty('hell', true);
    const w = run(1);
    const director = new Director(w);
    director.nextAct(w, 4);
    const failed = new Set(['baalminion1', 'succubuswitch3'].map((kind) => monsterType(kind).look));
    let ninth = Infinity;
    w.monsters = {
      request() {},
      collect() {},
      anims: (look: string) => (w.time >= ninth && failed.has(look) ? undefined : {}),
      // Since HOR-3890 a look whose load failed comes as a stand-in, so the field refuses only one the bank doesn't ask
      // for (one waiting for room): the ninth's picks are refused, as on 20261028.1, and refusedOut counts them out.
      wants: () => false,
      failed: () => false,
      has: () => true,
      settled: true,
    } as unknown as World['monsters'];
    while (w.time < 900 && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      fellAll(w);
      if (ninth === Infinity && director.waveState?.wave === WAVES) ninth = w.time;
    }
    expect(ninth).toBeLessThan(Infinity);
    expect(w.actBoss?.name).toBe('Baal');
    expect(w.time - ninth).toBeGreaterThanOrEqual(WAVE_MOST);
    useMonsterData(null);
  });
});
