import { describe, expect, it } from 'vitest';
import { act5 } from '../src/game/acts/act5.ts';

const ids = (monsters: (string | { id: string })[]) => monsters.map((m) => (typeof m === 'string' ? m : m.id));

// HOR-414: Lister's Minions of Destruction are a wave as long as Baal's other four, not the field until Baal falls.
describe("Baal's Throne waves", () => {
  const waves = act5.events.filter((e) => e.type === 'superUnique' && e.wave).map((e) => e.at);
  const phaseAt = (seconds: number) => act5.phases.find((p) => p.until * 60 > seconds)!;

  it('ends the Minions of Destruction within the longest wave of the others', () => {
    const lister = waves[waves.length - 1];
    const longest = Math.max(...waves.slice(1).map((at, i) => at - waves[i]));
    const minions = act5.phases.filter((p) => ids(p.monsters).includes('baalminion1'));
    expect(minions).toHaveLength(1);
    expect(minions[0].until * 60 - lister).toBeLessThanOrEqual(longest);
  });

  it("keeps the Throne's own Stygian Furies until Baal comes and through his fight", () => {
    const last = act5.phases[act5.phases.length - 1];
    expect(last.until).toBe(Infinity);
    expect(ids(last.monsters)).toEqual(['succubuswitch3']);
    expect(ids(phaseAt(340).monsters)).not.toContain('baalminion1');
  });
});
