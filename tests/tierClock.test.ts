// HOR-3409: a Terror tier's time limit (tierClock.ts, the owner's of 26 Oct: "i want to avoid zero dps builds"). Its
// boss must fall within TIER_TIME_LIMIT of the tier's start, on the clear's own clock, or the tier is lost as a death:
// Game.ts plays it through die, so the climb, the claims and the leaderboard take it as one.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { deathScreenLines } from '../src/game/deathScreen.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { lastMinute, TIER_TIME_LIMIT, TierClock, TIME_UP_LINE, TIME_UP_TITLE, TIME_WARNING, TIME_WARNING_TEXT } from '../src/game/tierClock.ts';

const game = readFileSync('src/game/Game.ts', 'utf8');
const korean = new Translator([ko as Record<string, string>]);

/** The body of Game.ts's method `name`, up to the next method's doc comment. */
function method(name: string) {
  const start = game.indexOf(`  private ${name}(`);
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  /**', start));
}

describe("a Terror tier's time limit (HOR-3409)", () => {
  test('10 minutes, about twice a median live clear', () => {
    expect(TIER_TIME_LIMIT).toBe(600);
    expect(TIME_UP_LINE).toContain(`${TIER_TIME_LIMIT / 60} minutes`);
  });

  test('the clock warns once as its last minute begins, at 9:00, and is over at 10:00', () => {
    const clock = new TierClock();
    expect(TIME_WARNING).toBe(60);
    expect(clock.step(0)).toBeNull();
    expect(clock.step(539.9)).toBeNull();
    expect(lastMinute(539.9)).toBe(false);
    expect(clock.step(540)).toBe('warn');
    expect(lastMinute(540)).toBe(true);
    // Once.
    expect(clock.step(540.1)).toBeNull();
    expect(clock.step(599.9)).toBeNull();
    expect(clock.step(600)).toBe('over');
    expect(clock.step(600.1)).toBe('over');
    // A run put back past 9:00 (CONTINUE) is warned as it plays again.
    expect(new TierClock().step(560)).toBe('warn');
  });

  test("the run's clock decides it: the clear's own (difficultyTime), which stands still outside play, and the boss's fall stops it", () => {
    const update = method('stepWorld');
    // Tools of the Trade's run has none (HOR-8111): its waves pause on their picks. Nor The Siege (HOR-8155), which has no limit.
    expect(update).toMatch(/world\.terror && !world\.craft && !world\.siege && !this\.won \? this\.tierClock\.step\(this\.difficultyTime\(\)\)/);
    // update() runs only while the run plays: never under the menu, a level-up's cards or the loading screen.
    expect(game).toMatch(/const stepping = playable && !skillsOpen;/);
    expect(game).toMatch(/for \(let i = 0; i < ticks && this\.state === 'playing'; i\+\+\) \{/);
    expect(game).toContain('this.update(TICK);');
    // The world's clock, which the clear's time and the leaderboard's are, only goes on in update().
    expect(update).toContain('world.time += dt;');
    expect(method('difficultyTime')).toContain('runClock(this.world.time, this.won?.at ?? null)');
    // A new clock for each run.
    expect(method('reset')).toContain('this.tierClock = new TierClock();');
  });

  test('at the limit the run ends through the death path: the tier lost, as a death (sent nowhere since HOR-7493)', () => {
    const update = method('stepWorld');
    expect(update).toContain("if (limit === 'over') return this.die(true);");
    expect(update).toContain("if (limit === 'warn') this.hud.banner(TIME_WARNING_TEXT");
    // Before the life check, after the boss's fall is taken (lastBoss → bossFell sets won).
    expect(update.indexOf("if (limit === 'over')")).toBeLessThan(update.indexOf('if (player.life <= 0) this.onLifeGone();'));
    const die = method('die');
    expect(die).toContain('if (tier && !this.terrorDebug) tierLost(');
    expect(die).not.toContain('climbDeath');
    expect(die).toContain('title: timeUp ? TIME_UP_TITLE');
    expect(die).toContain('cause: timeUp ? [TIME_UP_LINE]');
  });

  test("the end screen says time ran out, and the HUD's clock shows the limit, in English and Korean", () => {
    expect(TIME_UP_TITLE).toBe('Time ran out');
    const lines = deathScreenLines({ where: 'Act IV', difficulty: 'Terror tier 12', time: 600, level: 90, kills: 2400, earned: 0, bestBefore: null, cause: [TIME_UP_LINE] });
    expect(lines[0].text).toBe(TIME_UP_LINE);
    expect(lines.some((l) => l.text.startsWith('Act IV · Terror tier 12 · 10:00'))).toBe(true);
    for (const text of [TIME_UP_TITLE, TIME_UP_LINE, TIME_WARNING_TEXT]) expect(korean.translate(text)).toMatch(/[가-힣]/);
    // Not in the training ground (HOR-3185), whose clock is its meter's.
    // Nor in The Siege (HOR-8155), which has no limit.
    expect(game).toContain('...(this.world.terror && !this.world.training && !this.world.craft && !siege && { limit: TIER_TIME_LIMIT, late: !this.won && lastMinute(this.difficultyTime()) })');
  });

  test("a run's HUD clock is its own, from its start on her clock, not her whole career's (HOR-4011)", () => {
    // A saved hero's Nightmare run opened at her whole time (121 minutes); a tier's shows the tier's own as before.
    expect(game).toContain(': runClock(time, this.won?.at ?? null) - (this.world.killsFrom ?? 0),');
    expect(game).toContain('? this.difficultyTime()\n          : runClock(time');
  });
});
