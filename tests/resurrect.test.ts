// HOR-5138: a Resurrect clears the monsters' missiles in flight as well as pushing the monsters back. Without it a
// volley of Gloam bolts, each more than her half life, struck her again the moment she stood: the depth test's Fire
// Druid spent 99 Resurrects in 6 seconds of Act III's T30.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { clearHostileMissiles } from '../src/game/monsterMissiles.ts';
import type { World } from '../src/game/types.ts';

const game = readFileSync('src/game/Game.ts', 'utf8');

/** The body of Game.ts's method `name`, up to the next method's doc comment. */
function method(name: string) {
  const start = game.indexOf(`  private ${name}(`);
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  /**', start));
}

describe('a Resurrect', () => {
  test('clears the missiles in flight once the monsters are pushed back, before she stands again', () => {
    const revive = method('onLifeGone');
    const push = revive.indexOf('REVIVE_CLEARANCE');
    const clear = revive.indexOf('clearHostileMissiles(this.world);');
    const banner = revive.indexOf("this.hud.bannerTones(lines, { key: 'resurrect', ms: 5000, hold: true });");
    const resurrected = revive.indexOf("{ text: 'Resurrected', rarity: 'unique' }");
    expect(push).toBeGreaterThan(0);
    expect(clear).toBeGreaterThan(push);
    expect(resurrected).toBeGreaterThan(clear);
    expect(banner).toBeGreaterThan(resurrected);
    // Not on her last death: the run ends as it was.
    expect(clear).toBeGreaterThan(revive.indexOf('return this.die();'));
  });

  test('the banner names what killed her, its cause read before her death procs', () => {
    const revive = method('onLifeGone');
    const cause = revive.indexOf('const cause = deathCause(this.world);');
    expect(cause).toBeGreaterThan(0);
    expect(revive.indexOf('castDeathProcs(')).toBeGreaterThan(cause);
    const line = revive.indexOf('resurrectCauseLine(cause)');
    expect(line).toBeGreaterThan(revive.indexOf('clearHostileMissiles(this.world);'));
    expect(line).toBeLessThan(revive.indexOf("this.hud.bannerTones(lines, { key: 'resurrect', ms: 5000, hold: true });"));
  });

  test('clearing ends every live missile without its explosion', () => {
    let destroyed = 0;
    const missile = (dead: boolean) => ({ dead, anim: { explosion: 'boom' }, sprite: { destroy: () => destroyed++ } });
    const world = { hostiles: [missile(false), missile(false), missile(true)] } as unknown as World;
    clearHostileMissiles(world);
    expect(world.hostiles.every((m) => m.dead)).toBe(true);
    // The two in flight, not the one already gone; and none burst into an explosion (spawnMissile would need art).
    expect(destroyed).toBe(2);
  });
});
