// HOR-5022: a page that opens muted (the mute is saved) says so as its first run starts, and how to undo it: players
// who pressed M once reported "no sound" from every later session.
import { describe, expect, test } from 'vitest';
import { mutedLine } from '../src/game/audio.ts';

describe("a muted page's first run says so", () => {
  test('with the key that turns it back on, or on a touch screen SOUND OPTIONS', () => {
    expect(mutedLine(false, 'M')).toBe('Sound is off. Press M to turn it on');
    expect(mutedLine(true, 'M')).toBe('Sound is off. Turn it on in SOUND OPTIONS');
    // No key bound to mute: Options, as on a touch screen.
    expect(mutedLine(false, null)).toBe('Sound is off. Turn it on in SOUND OPTIONS');
  });
});
