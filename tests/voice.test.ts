import { describe, expect, test } from 'vitest';
import { actMoment, Voice, VOICE_COOLDOWNS, VOICE_GAP, VOICE_LINES, voiceKey } from '../src/game/voice.ts';

describe('voice lines', () => {
  test('keys name the class and the moment', () => {
    expect(voiceKey('sorceress', 'inventoryFull')).toBe('voice.sorceress.inventoryFull');
    expect(voiceKey('druid', 'act5Boss')).toBe('voice.druid.act5Boss');
  });

  test("each moment names its class's sounds.txt entries, the Assassin's own spelling included", () => {
    expect(VOICE_LINES.inventoryFull('paladin')).toContain('paladin_cantcarry_1');
    expect(VOICE_LINES.inventoryFull('assassin')).toContain('assassin_cant_carry');
    expect(VOICE_LINES.impossible('barbarian')).toEqual(['barbarian_impossible_1']);
    expect(VOICE_LINES.act4Boss('necromancer')).toEqual(['necromancer_act4_kill_diablo']);
  });

  test('only the acts D2 has a line for speak', () => {
    expect([0, 1, 2, 3, 4].map((act) => actMoment(act, 'Boss'))).toEqual(['act1Boss', null, null, 'act4Boss', 'act5Boss']);
    expect([0, 1, 2, 3, 4].map((act) => actMoment(act, 'Enter'))).toEqual(['act1Enter', null, null, null, 'act5Enter']);
  });
});

describe('Voice', () => {
  test('a line never starts over another', () => {
    const voice = new Voice();
    expect(voice.free('act1Enter', 10)).toBe(true);
    voice.spoke('act1Enter', 10, 3);
    expect(voice.free('impossible', 11)).toBe(false);
    expect(voice.free('impossible', 13)).toBe(false);
    expect(voice.free('impossible', 13 + VOICE_GAP)).toBe(true);
  });

  test('a moment waits out its cooldown; another moment does not', () => {
    const voice = new Voice();
    const cooldown = VOICE_COOLDOWNS.inventoryFull!;
    voice.spoke('inventoryFull', 0, 1);
    expect(voice.free('inventoryFull', 2)).toBe(false);
    expect(voice.free('impossible', 2)).toBe(true);
    expect(voice.free('inventoryFull', cooldown - 0.01)).toBe(false);
    expect(voice.free('inventoryFull', cooldown)).toBe(true);
  });

  test('a moment without a cooldown only waits for the line before it', () => {
    const voice = new Voice();
    voice.spoke('act5Enter', 0, 2);
    expect(voice.free('act5Boss', 2 + VOICE_GAP)).toBe(true);
  });
});
