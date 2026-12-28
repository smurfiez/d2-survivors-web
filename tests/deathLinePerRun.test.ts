// The diagnostics' death line (HOR-1285): COPY DIAGNOSTICS and REPORT read `death` from Game.lastDeath, set as the hero
// dies. It was never cleared, so a report from a later run in the same page carried the earlier run's death as this
// one's. Every run begins in reset() (a new run, CONTINUE, a resumed or Terror run, PLAY AGAIN), which clears it.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = (path: string) => new TextDecoder().decode(readFileSync(path));

/** The body of Game.ts's method `name`. */
function method(name: string) {
  const game = source('src/game/Game.ts');
  const start = game.indexOf(`\n  private ${name}(`);
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

describe("the diagnostics' death line", () => {
  test('is read from lastDeath', () => {
    expect(source('src/game/Game.ts')).toContain("diagnostics.fact('death', () => (this.lastDeath ? describeDeath(this.lastDeath) : null));");
  });

  test('is cleared as a run begins, so it never reads as a later run\'s', () => {
    expect(method('reset')).toContain('this.lastDeath = null;');
  });
});
