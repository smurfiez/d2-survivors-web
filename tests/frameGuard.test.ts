// HOR-1250: update() ran every system of the frame in one go inside the frame's one catch, so a skill that threw every
// frame skipped every system after it (projectiles, pickups, the act's events) and the draw: the field froze under a live
// HUD, and nothing told the player. Each system now fails alone, and after a few seconds of failing frames the player is
// pointed to SAVE AND EXIT and REPORT.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { FAILING_NOTICE_AFTER, FrameGuard } from '../src/game/frameGuard.ts';

const errors = (where: string) => diagnostics.log.entries.filter((e) => e.level === 'error' && e.text.startsWith(`${where}:`));
/** How many times `where`'s errors were noted (the log folds a repeat into its line's count). */
const noted = (where: string) => errors(where).reduce((sum, e) => sum + e.count, 0);

beforeEach(() => {
  diagnostics.log.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

/** One frame of three systems, the first of which throws while `broken`. */
function frame(guard: FrameGuard, broken: boolean, ran: string[]) {
  guard.run('skills', () => {
    if (broken) throw new Error('skill failed');
    ran.push('skills');
  });
  guard.run('projectiles', () => ran.push('projectiles'));
  guard.run('render', () => ran.push('render'));
}

describe('the frame guard (HOR-1250)', () => {
  test('a system that throws costs itself, not the systems after it', () => {
    const guard = new FrameGuard();
    const ran: string[] = [];
    frame(guard, true, ran);
    expect(ran).toEqual(['projectiles', 'render']);
    expect(guard.run('pickups', () => 7)).toBe(7);
    expect(guard.run('broken', () => { throw new Error('x'); })).toBeUndefined();
  });

  test('an error thrown every frame is noted once, and again once frames have passed clean', () => {
    const guard = new FrameGuard();
    for (let i = 0; i < 60; i++) {
      frame(guard, true, []);
      guard.endFrame(1 / 60);
    }
    expect(noted('skills')).toBe(1);
    expect(errors('skills')[0].text).toContain('skill failed');
    frame(guard, false, []);
    guard.endFrame(1 / 60);
    frame(guard, true, []);
    guard.endFrame(1 / 60);
    expect(noted('skills')).toBe(2);
  });

  test('after a few seconds of failing frames the player is told, once', () => {
    const guard = new FrameGuard();
    let told = 0;
    const frames = Math.ceil((FAILING_NOTICE_AFTER + 2) * 60);
    for (let i = 0; i < frames; i++) {
      frame(guard, true, []);
      if (guard.endFrame(1 / 60)) told++;
    }
    expect(told).toBe(1);
    // Not before the few seconds are up.
    const early = new FrameGuard();
    for (let i = 0; i < (FAILING_NOTICE_AFTER - 0.5) * 60; i++) {
      frame(early, true, []);
      expect(early.endFrame(1 / 60)).toBe(false);
    }
  });

  test('a clean frame starts the count over, and a failure that comes back is told again', () => {
    const guard = new FrameGuard();
    const failFor = (seconds: number) => {
      let told = false;
      for (let i = 0; i < seconds * 60; i++) {
        frame(guard, true, []);
        told = guard.endFrame(1 / 60) || told;
      }
      return told;
    };
    expect(failFor(FAILING_NOTICE_AFTER - 1)).toBe(false);
    frame(guard, false, []);
    expect(guard.endFrame(1 / 60)).toBe(false);
    expect(failFor(FAILING_NOTICE_AFTER - 1)).toBe(false);
    expect(failFor(2)).toBe(true);
    frame(guard, false, []);
    guard.endFrame(1 / 60);
    expect(failFor(FAILING_NOTICE_AFTER + 1)).toBe(true);
  });

  test("a throw the frame's own catch takes counts as a failing frame", () => {
    const guard = new FrameGuard();
    let told = false;
    for (let i = 0; i < (FAILING_NOTICE_AFTER + 1) * 60; i++) {
      guard.fail('frame', new Error('tick failed'));
      told = guard.endFrame(1 / 60) || told;
    }
    expect(told).toBe(true);
    expect(noted('frame')).toBe(1);
  });
});

describe("Game.ts's frame (HOR-1250)", () => {
  const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
  const body = (signature: string) => {
    const start = game.indexOf(signature);
    return game.slice(start, game.indexOf('\n  }\n', start));
  };

  test("update() runs each system through the guard, so a failing one doesn't skip the rest", () => {
    // The tick in play (HOR-7086: update() takes the turn, stepWorld steps it).
    const update = body('private stepWorld(dt: number, intent: Intent) {');
    const systems = [
      'this.director.update(world, dt)',
      'updateEnemies(world, dt)',
      'updateHostileMissiles(world, dt)',
      'this.updateTerrain(dt)',
      'this.scenery.update(world, dt)',
      'updateSkills(world, this.build, dt',
      'updateAttack(world, this.build.skills, dt)',
      'updateProjectiles(world, dt)',
      'updateRings(world, dt)',
      'updateZones(world, dt)',
      'updateFlashes(world, dt)',
      'updateMissiles(world, dt)',
      'updateCorpses(world, dt)',
      'runTimers(world)',
      'updatePickups(world, dt)',
      'this.kit.update?.(world, dt)',
      'updateGearSkills(world, dt',
      'this.classArt.collect(world)',
      'this.actCleared(timeUp, at)',
      'this.primesFell(event.x, event.y)',
      'this.introduceAct(event.index, event.farm, event.back)',
    ];
    for (const system of systems) {
      const line = update.split('\n').find((l) => l.includes(system));
      expect(line, system).toBeDefined();
      expect(line, system).toMatch(/guard\.run\(/);
    }
    // The hero's own step too.
    expect(update).toContain("guard.run('hero', () => {");
  });

  test("tick() draws through the guard, and the ticker tells the player once frames keep failing", () => {
    expect(body('private tick(seconds: number) {')).toContain("this.frameGuard.run('render', () => this.render());");
    expect(game).toContain("this.frameGuard.fail('frame', error);");
    expect(game).toMatch(/if \(this\.frameGuard\.endFrame\(ticker\.deltaMS \/ 1000\)\) attempt\('frame: notice', \(\) => this\.hud\.banner\(FAILING_NOTICE/);
  });
});
