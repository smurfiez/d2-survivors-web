// Telekinesis's 5 levels (HOR-6654): a hero saved with it at 3 (its max before) loads as she was, counts on the
// leaderboard at 3, 4 or 5 and never past, and her pickup radius is rebuilt from her build (it isn't saved), the most
// it reaches unchanged.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { heroProblem } from '../src/game/saveCheck.ts';
import { syncPassives, telekinesisReach } from '../src/game/upgrades.ts';
import { refusals, type LegitContext } from '../src/leaderboard/legit.ts';
import type { RunRecord } from '../src/leaderboard/record.ts';
import { amazonRun } from './leaderboardFixture.ts';

const BASE = newPlayer('amazon', {} as HeroView).pickupRadius;

describe('Telekinesis at 5 levels (HOR-6654)', () => {
  test('a saved hero at 3, 4 or 5 is one play gives, never marked edited; past 5 is', () => {
    const run = (telekinesis: number) =>
      ({ build: { level: 90, skills: [{ id: 'magicArrow', level: 8, cooldown: 0 }], passives: { dodge: 5, telekinesis }, trees: [3, 3, 0], history: [], unspent: 0, slots: 10 } }) as unknown as SavedRun;
    for (const level of [1, 3, 4, 5]) expect(heroProblem('amazon', run(level))).toBeNull();
    expect(heroProblem('amazon', run(6))).toBe('amazon: telekinesis at level 6');
  });

  test("the service takes a run with it at 3, 4 or 5, and refuses one past 5 as any passive's", () => {
    const ctx = { release: null, now: Date.now() } as unknown as LegitContext;
    const withTelekinesis = (level: number) => {
      const record = JSON.parse(JSON.stringify(amazonRun())) as RunRecord;
      record.hero.passives = record.hero.passives.filter((p) => p.id !== 'telekinesis');
      record.hero.passives.push({ id: 'telekinesis', name: 'Telekinesis', level });
      return refusals(record, ctx);
    };
    const base = withTelekinesis(1).filter((r) => r !== 'skills');
    for (const level of [3, 4, 5]) expect(withTelekinesis(level)).toEqual(base);
    expect(withTelekinesis(6)).toContain('skills');
  });

  test("a hero loaded at 3 reaches its 3rd level's radius, and her 5th what 3 levels reached before, whatever gear's +skills add", () => {
    const player = newPlayer('sorceress', {} as HeroView);
    syncPassives(player, { telekinesis: 3 });
    expect(player.pickupRadius).toBeCloseTo(BASE * telekinesisReach(3), 6);
    syncPassives(player, { telekinesis: 5 });
    expect(player.pickupRadius).toBeCloseTo(BASE * Math.pow(1.4, 3), 6);
    // +Lightning Skills lift a Sorceress's Telekinesis past 5 (passiveBonus); the reach stays its 5th's.
    player.elementSkills.lightning += 3;
    syncPassives(player, { telekinesis: 5 });
    expect(player.pickupRadius).toBeCloseTo(BASE * Math.pow(1.4, 3), 6);
    // Unlearned, it's the base again: nothing left over from a level's apply.
    player.elementSkills.lightning -= 3;
    syncPassives(player, {});
    expect(player.pickupRadius).toBeCloseTo(BASE, 6);
  });
});
