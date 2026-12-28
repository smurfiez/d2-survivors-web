// The Siege's run (HOR-8155, src/game/siege/siege.ts): its clock and tier, a fast act's jump, the doors at a boss's
// fall, The Infernal Siege's unlock, the save's record and the board's order.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GATE_REASON, siegeArrivalLine, siegeEndLines } from '../src/game/siege/screens.ts';
import { Translator } from '../src/game/lang/translate.ts';
import koLang from '../src/game/lang/ko.json';
import zhLang from '../src/game/lang/zh.json';
import { SimRandom } from '../src/game/simRandom.ts';
import {
  actJumpRow,
  doorLabel,
  doorsFit,
  infernalOpen,
  INFERNAL_UNLOCK,
  jumpBanner,
  jumpLine,
  newSiege,
  noteDepth,
  rankRuns,
  readSiege,
  readSiegeRun,
  rollDoors,
  SIEGE_RULES,
  siegeActCleared,
  siegeEnded,
  siegePlace,
  siegePlayed,
  siegeResumes,
  siegeRows,
  siegeSaved,
  siegeTier,
  type SiegeRecord,
} from '../src/game/siege/siege.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

const CLASSES = ['amazon', 'sorceress'] as unknown as readonly ClassName[];
const sorc = 'sorceress' as ClassName;

describe("a run's clock", () => {
  it('starts at Terror 1, The Infernal Siege at Terror 300, and climbs with the world clock from its start', () => {
    const run = newSiege(false, 500);
    expect(siegeTier(run, 500)).toBe(1);
    // Terror 20 at the fit's 4:00, 3:12 on the run's clock (pace.ts SIEGE_PACE.speed, 1.25).
    expect(siegeTier(run, 500 + 192)).toBe(20);
    const infernal = newSiege(true, 0);
    expect(siegeTier(infernal, 0)).toBe(300);
    expect(infernal.deepest).toBe(300);
  });

  it('notes its deepest tier', () => {
    const run = newSiege(false, 0);
    noteDepth(run, 384);
    expect(run.deepest).toBe(60);
    noteDepth(run, 10);
    expect(run.deepest).toBe(60);
  });

  it('moves on by a fast act: an act cleared in 1:50 at 8:00 jumps 2 minutes, Terror 94 to 163', () => {
    const run = newSiege(false, 0);
    const { jump, tiers } = siegeActCleared(run, 110, 480);
    expect(jump).toBe(120);
    expect(siegeTier(run, 480)).toBe(163);
    expect(tiers).toBe(69);
    expect(run.acts).toBe(1);
    expect(run.deepest).toBe(163);
    expect(jumpLine(tiers)).toBe('+69 tiers');
    expect(jumpLine(1)).toBe('+1 tier');
  });

  it('a slow act moves nothing', () => {
    const run = newSiege(false, 0);
    expect(siegeActCleared(run, 200, 300)).toEqual({ jump: 0, tiers: 0 });
  });

  it("stands from a boss's fall till a red portal's act begins (HOR-8616): the wait at his portals climbs nothing", () => {
    const run = newSiege(false, 0);
    siegeActCleared(run, 200, 480);
    expect(run.held).toBe(480);
    // An hour at his portals: the same tier, the same played time, no deeper.
    expect(siegeTier(run, 480 + 3600)).toBe(siegeTier(run, 480));
    expect(siegePlayed(run, 480 + 3600)).toBe(480);
    expect(noteDepth(run, 480 + 3600)).toBe(94);
    expect(run.deepest).toBe(94);
    // The next act begins: the clock runs again from where it stood, its start moved on by the wait.
    siegeResumes(run, 480 + 3600);
    expect(run.held).toBeUndefined();
    expect(run.began).toBe(3600);
    expect(siegePlayed(run, 480 + 3600 + 30)).toBe(510);
    // Nothing on a clock that runs.
    siegeResumes(run, 9999);
    expect(run.began).toBe(3600);
  });

  it('is saved as it stands, a wait folded into its start, never held (HOR-8616)', () => {
    const run = newSiege(false, 100);
    siegeActCleared(run, 200, 700);
    const saved = siegeSaved({ ...run, actAt: 500 }, 650, 900);
    expect(saved.held).toBeUndefined();
    expect(saved.actAt).toBeUndefined();
    // At its own world time it stands where the fall left it: 600 s played.
    expect(siegePlayed(saved, 650)).toBe(600);
    expect(saved.began).toBe(50);
    expect(readSiegeRun(saved)).toEqual(saved);
  });
});

describe('the doors at a boss\'s fall', () => {
  it('are three different acts in order, rolled from the generator, the same for the same seed', () => {
    for (let seed = 1; seed < 400; seed++) {
      const a = new SimRandom(seed);
      const b = new SimRandom(seed);
      const doors = rollDoors(() => a.next());
      expect(rollDoors(() => b.next())).toEqual(doors);
      expect(doorsFit(doors)).toBe(true);
      const acts = doors.filter((d) => !d.cow).map((d) => d.act);
      expect([...acts].sort((x, y) => x - y)).toEqual(acts);
    }
  });

  it('hold the treasure thief about a quarter of the time, in one act at most, never on the farm', () => {
    const random = new SimRandom(7);
    let thieves = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const doors = rollDoors(() => random.next());
      const held = doors.filter((d) => d.thief !== undefined);
      expect(held.length).toBeLessThanOrEqual(1);
      if (held[0]) {
        expect(held[0].cow).toBeUndefined();
        expect(held[0].thief).toBeGreaterThanOrEqual(SIEGE_RULES.thiefWindow[0]);
        expect(held[0].thief).toBeLessThanOrEqual(SIEGE_RULES.thiefWindow[1]);
        thieves++;
      }
    }
    expect(thieves / n).toBeGreaterThan(0.2);
    expect(thieves / n).toBeLessThan(0.3);
  });

  it('turn one into the Moo Moo Farm with Wirt\'s Leg, and now and then without', () => {
    const random = new SimRandom(11);
    let rolledFarms = 0;
    for (let i = 0; i < 2000; i++) {
      const legged = rollDoors(() => random.next(), true);
      expect(legged.some((d) => d.cow)).toBe(true);
      if (rollDoors(() => random.next()).some((d) => d.cow)) rolledFarms++;
    }
    // One in twelve a door, three doors: about a quarter of the rolls.
    expect(rolledFarms / 2000).toBeGreaterThan(0.15);
    expect(rolledFarms / 2000).toBeLessThan(0.35);
  });

  // HOR-8702: the leg turned the last door into the farm, and the doors stand in the acts' order, so whenever Act V was
  // among the three it was the one taken: a hero carrying the leg never had Act V to pick (Terror's offers did the same
  // before HOR-8155). The farm takes a random one of the three, so every act keeps its share, two in five.
  it('with Wirt\'s Leg take a random door for the farm, so every act is offered as often (HOR-8702)', () => {
    const random = new SimRandom(8702);
    const n = 6000;
    const shown = [0, 0, 0, 0, 0];
    const farmAt = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const doors = rollDoors(() => random.next(), true);
      expect(doorsFit(doors)).toBe(true);
      for (const d of doors) if (!d.cow) shown[d.act]++;
      const leg = doors.findIndex((d) => d.leg);
      if (leg >= 0) farmAt[leg]++;
    }
    for (const count of shown) {
      expect(count / n).toBeGreaterThan(0.36);
      expect(count / n).toBeLessThan(0.44);
    }
    const legged = farmAt.reduce((a, b) => a + b, 0);
    for (const count of farmAt) expect(count / legged).toBeGreaterThan(0.29);
  });

  it('roll the same doors for the same seed with Wirt\'s Leg, as the replay draws them', () => {
    for (let seed = 1; seed < 400; seed++) {
      const a = new SimRandom(seed);
      const b = new SimRandom(seed);
      expect(rollDoors(() => b.next(), true)).toEqual(rollDoors(() => a.next(), true));
    }
  });

  it('say what each act holds over it', () => {
    expect(doorLabel({ act: 4 })).toBe('Act V · Nihlathak · Key of Destruction');
    expect(doorLabel({ act: 0 })).toBe('Act I · The Countess · Key of Terror');
    expect(doorLabel({ act: 1, thief: 60 })).toBe('Act II · The Summoner · Key of Hate · The treasure thief');
    expect(doorLabel({ act: 2 })).toBe('Act III');
    expect(doorLabel({ act: 0, cow: true })).toBe('Act I · The Secret Cow Level');
  });

  it('refuse a set the roll could never make', () => {
    expect(doorsFit([{ act: 1 }, { act: 1 }, { act: 2 }])).toBe(false);
    expect(doorsFit([{ act: 1 }, { act: 2 }])).toBe(false);
    expect(doorsFit([{ act: 1 }, { act: 2 }, { act: 7 }])).toBe(false);
    expect(doorsFit([{ act: 0, cow: true }, { act: 0 }, { act: 2 }])).toBe(true);
    expect(doorsFit([{ act: 1, thief: 40 }, { act: 2, thief: 50 }, { act: 3 }])).toBe(false);
  });
});

describe('The Infernal Siege opens', () => {
  it("once the class's hero has cleared Terror 300 in the Pit, as Tools of the Trade at 100 (HOR-8728)", () => {
    expect(INFERNAL_UNLOCK).toBe(300);
    const at = (best: number) => ({ terror: { [sorc]: { open: best + 1, best, cleared: best, offers: [] } } }) as never;
    expect(infernalOpen({} as never, sorc)).toBe(false);
    expect(infernalOpen(at(299), sorc)).toBe(false);
    expect(infernalOpen(at(300), sorc)).toBe(true);
    expect(infernalOpen(at(400), 'amazon' as ClassName)).toBe(false);
    // The old record's flag (25 minutes of The Siege, till HOR-8728) opens nothing now.
    expect(infernalOpen({ siege: { [sorc]: { infernal: true } } } as never, sorc)).toBe(false);
  });
});

describe('the board', () => {
  it('ranks the deepest tier first, then the most kills, then the time', () => {
    const runs = [
      { tier: 87, kills: 900, time: 3130 },
      { tier: 120, kills: 100, time: 900 },
      { tier: 87, kills: 1200, time: 3200 },
      { tier: 87, kills: 1200, time: 3000 },
    ];
    expect([...runs].sort(rankRuns)).toEqual([runs[1], runs[3], runs[2], runs[0]]);
  });

  it('says a place as "Terror 87 · 52:10"', () => {
    expect(siegePlace({ tier: 87, time: 52 * 60 + 10 })).toBe('Terror 87 · 52:10');
    expect(siegeRows(87, 41.2)).toEqual(['Terror 87', 'Terror 88 in 0:42']);
  });

  it('keeps a class\'s best run, a death and a blue portal alike', () => {
    const save: { siege?: Partial<Record<ClassName, SiegeRecord>> } = {};
    expect(siegeEnded(save, sorc, { tier: 50, time: 600, kills: 400 })).toBe(true);
    expect(siegeEnded(save, sorc, { tier: 40, time: 800, kills: 900 })).toBe(false);
    expect(siegeEnded(save, sorc, { tier: 50, time: 610, kills: 500, infernal: true })).toBe(true);
    expect(save.siege?.[sorc]?.best).toEqual({ tier: 50, time: 610, kills: 500, infernal: true });
  });
});

describe('the save', () => {
  it('reads back what it wrote, and drops or refuses what makes no sense', () => {
    const save = { siege: { sorceress: { infernal: true, best: { tier: 9, time: 1.5, kills: 3 } } } };
    expect(readSiege(JSON.parse(JSON.stringify(save.siege)), CLASSES, true)).toEqual({ siege: save.siege, ok: true });
    expect(readSiege({ sorceress: { best: { tier: 0, time: 1, kills: 1 } } }, CLASSES, true).ok).toBe(false);
    expect(readSiege({ sorceress: { infernal: true, extra: 1 } }, CLASSES, true).ok).toBe(false);
    expect(readSiege({ sorceress: { infernal: true, extra: 1 } }, CLASSES, false)).toEqual({ siege: { sorceress: { infernal: true } }, ok: true });
    expect(readSiege({ necromancer: { infernal: true } }, CLASSES, true).ok).toBe(false);
    expect(readSiege(undefined, CLASSES, true)).toEqual({ ok: true });
  });

  it("reads a saved run's Siege back", () => {
    const run = newSiege(true, 12.5);
    expect(readSiegeRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
    expect(readSiegeRun({ ...run, deepest: 0 })).toBeNull();
    expect(readSiegeRun({ ...run, infernal: 'yes' })).toBeNull();
  });

  it("keeps its boons for CONTINUE (HOR-8155: boonsRun.ts's saveBoons), and refuses them malformed", async () => {
    const { boonKills, newBoons, pickBoon, rollBoons } = await import('../src/game/siege/boons.ts');
    const boons = newBoons('sorceress');
    boonKills(boons, 500);
    const [card] = rollBoons(boons, undefined, 3, () => 0.3);
    pickBoon(boons, card);
    const run = { ...newSiege(false, 3), boons };
    const back = readSiegeRun(JSON.parse(JSON.stringify(run)));
    expect(back).toEqual(run);
    expect(back!.boons).not.toBe(boons);
    expect(back!.boons!.owed).toBe(boons.owed);
    expect(readSiegeRun({ ...run, boons: { ...boons, cls: 'cow' } })).toBeNull();
    expect(readSiegeRun({ ...run, boons: { ...boons, owed: -1 } })).toBeNull();
    expect(readSiegeRun({ ...run, boons: { ...boons, picks: [{ key: 'fcr', rarity: 'purple', value: 1 }] } })).toBeNull();
  });

  it('refuses boons its picks could never have made (HOR-8622: boons.ts boonsFit)', async () => {
    const { boonKills, newBoons, pickBoon, rollBoons } = await import('../src/game/siege/boons.ts');
    // A long honest run's: every hand picked, read back whole.
    const boons = newBoons('sorceress');
    let draw = 0;
    for (let i = 0; i < 30; i++) {
      boonKills(boons, 400);
      while (boons.owed > 0) {
        const cards = rollBoons(boons, { fcr: boons.held.fcr ?? 0 }, 3, () => ((draw = (draw * 9301 + 49297) % 233280) / 233280));
        if (!cards.length) break;
        pickBoon(boons, cards[0]);
      }
    }
    expect(boons.picks.length).toBeGreaterThan(10);
    const run = { ...newSiege(false, 3), boons };
    expect(readSiegeRun(JSON.parse(JSON.stringify(run)))).toEqual(run);
    const one = { ...boons, level: 1, kills: 0, owed: 0, held: { 'damage:fire': 10 }, picks: [{ key: 'damage:fire', rarity: 'normal' as const, value: 10 }] };
    expect(readSiegeRun({ ...run, boons: one })).not.toBeNull();
    // Held past its picks, a pick past its colour, more picks than run levels, kills past the next level, a boon of the hero's own class's.
    expect(readSiegeRun({ ...run, boons: { ...one, held: { 'damage:fire': 1000 } } })).toBeNull();
    expect(readSiegeRun({ ...run, boons: { ...one, held: { 'damage:fire': 40 }, picks: [{ key: 'damage:fire', rarity: 'normal', value: 40 }] } })).toBeNull();
    expect(readSiegeRun({ ...run, boons: { ...one, level: 0 } })).toBeNull();
    expect(readSiegeRun({ ...run, boons: { ...one, kills: 10_000 } })).toBeNull();
    expect(readSiegeRun({ ...run, boons: { ...one, held: { 'skill:fireBall': 1 }, picks: [{ key: 'skill:fireBall', rarity: 'normal', value: 1 }] } })).toBeNull();
    expect(readSiegeRun({ ...run, boons: { ...one, banished: ['skill:nothing'] } })).toBeNull();
  });
});

describe("The Infernal Siege's bonus", () => {
  // The endgame economy (decided 17 Nov): the bonus is the loot model's elites' share (combat.ts terrorShare), 1.25 times
  // The Siege's 0.5, and its key holders' chance (pandemonium.ts keyChance); the tier's pay itself is the tier's.
  it("is the share and the keys, over the tier's pay alone", async () => {
    const { runPay, SIEGE_ELITE_SHARE, INFERNAL_SHARE } = await import('../src/game/terrorAffixes.ts');
    const { tierRun } = await import('../src/game/terror.ts');
    const terror = tierRun(120);
    expect(runPay({ terror })).toEqual(runPay({ terror }));
    expect(SIEGE_ELITE_SHARE).toBe(0.5);
    expect(SIEGE_ELITE_SHARE * INFERNAL_SHARE).toBe(0.625);
    expect(SIEGE_RULES.infernal.share).toBe(INFERNAL_SHARE);
    expect(SIEGE_RULES.infernal.keys).toBeGreaterThan(1);
  });
});

describe("the Siege's end screen (siege/screens.ts siegeEndLines)", () => {
  const end = { name: 'The Siege', tier: 6, time: 154, kills: 3396, level: 91, earned: 0, best: false, taken: null };
  const texts = (name = 'The Siege') => siegeEndLines({ ...end, name }).map((line) => line.text);
  it('never says The Infernal Siege opened: the Pit opens it now (HOR-8728)', () => {
    expect(texts()).not.toContain('The Infernal Siege is open');
    expect(readFileSync('src/game/Game.ts', 'utf8')).not.toMatch(/infernalOpened/);
  });
});

describe("the run's end screen and the banners keep clear and read (HOR-8682)", () => {
  it("the end screen's foot is clear of D2's control panel over a run in landscape", () => {
    const screens = readFileSync('src/game/frontend/screens.ts', 'utf8');
    expect(screens).toMatch(/const foot = overRunBottom\(v\);/);
    expect(screens).toMatch(/links\.draw\(g, Math\.min\(below \+ 12, foot - 24\)\);/);
    expect(screens).not.toMatch(/v\.bottom - under - y/);
  });
  it("the big gold banners are edged all round, the rest as before", () => {
    expect(readFileSync('src/game/d2hud.ts', 'utf8')).toMatch(/const options = \{ maxWidth, shadow: true, outline: gold \};/);
  });
});

describe("the run's wave row (d2hud.ts waveRows, HOR-8682)", () => {
  it("too long for the column, it breaks at its last ' · ', never wrapping a lone word", async () => {
    const { waveRows } = await import('../src/game/d2hud.ts');
    const narrow = (text: string) => text.length <= 24;
    expect(waveRows('Wave 9 of 9 · 208 left · 4 elites', narrow)).toBe('Wave 9 of 9 · 208 left\n4 elites');
    expect(waveRows('Wave 3 of 9 · 212 left', narrow)).toBe('Wave 3 of 9 · 212 left');
    expect(waveRows('', narrow)).toBe('');
  });
});

describe("what a fast act needs and earned, and the place said in the camp (HOR-8735, a player on the beta)", () => {
  it('the fast act still in reach, under the tier as the act plays', () => {
    expect(actJumpRow(0)).toBe('Clear in 1:55: +2 min');
    expect(actJumpRow(74)).toBe('Clear in 0:41: +2 min');
    expect(actJumpRow(114.9)).toBe('Clear in 0:01: +2 min');
    expect(actJumpRow(115)).toBe('Clear in 0:10: +1 min');
    expect(actJumpRow(125)).toBeNull();
  });

  it("the flash says the act's time and the time it beat", () => {
    expect(jumpBanner(108.4, 120, 56)).toBe('Act cleared in 1:48, under 1:55: +2 min, +56 tiers');
    expect(jumpBanner(120, 60, 1)).toBe('Act cleared in 2:00, under 2:05: +1 min, +1 tier');
  });

  it('the camp says the place the blue portal ended the run at', () => {
    expect(siegeArrivalLine({ tier: 87, time: 3130 }, false)).toBe('Terror 87 reached · 52:10 survived');
    expect(siegeArrivalLine({ tier: 87, time: 3130 }, true)).toBe('Terror 87 reached · 52:10 survived · your best');
  });

  it('in Korean and Chinese', () => {
    const korean = new Translator([koLang as Record<string, string>]);
    const chinese = new Translator([zhLang as Record<string, string>]);
    expect(korean.translate(actJumpRow(74)!)).toBe('0:41 안에 클리어: +2분');
    expect(korean.translate(jumpBanner(108.4, 120, 56))).toBe('1:48 만에 막 클리어, 1:55 이내: +2분, +56단계');
    expect(chinese.translate(siegeArrivalLine({ tier: 87, time: 3130 }, true))).toBe('抵达恐惧第 87 层 · 存活 52:10 · 个人最佳');
  });
});

describe('the gate\'s reason on its screen (HOR-8740: it fell with none)', () => {
  it("its screen says why, and no other end's does", () => {
    const end = { name: 'The Siege', tier: 120, time: 900, kills: 9000, level: 95, earned: 0, best: false, taken: null };
    expect(siegeEndLines({ ...end, gate: true }).map((l) => l.text)).toContain(GATE_REASON);
    expect(siegeEndLines(end).map((l) => l.text)).not.toContain(GATE_REASON);
  });

  it('says plainly what happened (HOR-9026: "the field stood full for a minute" read as a bug or a bad translation)', () => {
    expect(GATE_REASON).toBe('Monsters filled the field for a minute, so the gate fell, with your hero alive');
  });
});
