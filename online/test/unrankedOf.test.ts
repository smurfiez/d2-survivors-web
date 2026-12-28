// The rule an unranked run's `why` names (HOR-9459), answered on every batch once a run stops ranking, so a page whose
// answer to the batch that did it was lost still says why.
import { describe, expect, test } from 'vitest';
import { unrankedOf } from '../src/runs.ts';

describe('unrankedOf', () => {
  test('reads each of the five rules from the why the batch writes', () => {
    expect(unrankedOf('paused past the cap')).toBe('paused');
    expect(unrankedOf('game time 435 s behind 605 s real')).toBe('slow');
    expect(unrankedOf("game time 435 s behind 605 s real (12 s of stops the log doesn't show)")).toBe('slow');
    expect(unrankedOf("a win with no last boss's fall")).toBe('boss');
    expect(unrankedOf('an item outside its rolls: a mod its base cannot roll')).toBe('item');
    expect(unrankedOf('a hero no play makes: a skill past its most')).toBe('hero');
  });

  test('names nothing for a run unranked any other way', () => {
    expect(unrankedOf(null)).toBeNull();
    expect(unrankedOf('the server lost the batches it held after batch 3')).toBeNull();
  });
});
