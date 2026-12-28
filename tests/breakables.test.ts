// What breaks for loot (HOR-688): D2's own breakables. objects.txt marks the barrels and urns IsAttackable0 1; its
// braziers and torches (BR, TO, JT and the other acts' fires) are neither attackable nor selectable, so they're scenery
// here (scenery.ts updateLights), never a monster of rank 'breakable'. The scenery D2 opens for loot is kicked open as
// a 'container' prop (HOR-1117, tests/containers.test.ts).
import { describe, expect, test } from 'vitest';
import { FALLBACKS, monsterType } from '../src/game/bestiary.ts';

describe('breakables (HOR-688)', () => {
  test('barrels, urns and containers are the props, and no brazier is a monster', () => {
    expect(monsterType('barrel').behaviour).toBe('prop');
    expect(monsterType('urn').behaviour).toBe('prop');
    expect(monsterType('container').behaviour).toBe('prop');
    expect(Object.keys(FALLBACKS)).not.toContain('light');
    const props = Object.keys(FALLBACKS).filter((kind) => monsterType(kind as never).behaviour === 'prop');
    expect(props.sort()).toEqual(['barrel', 'container', 'urn']);
  });
});
