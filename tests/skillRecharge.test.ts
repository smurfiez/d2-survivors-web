// HOR-3423: a skill's hover gave no recharge for a curse, a summon or a buff (only the HUD button's shutter), and a
// damage skill's wrote it as "One hit every X seconds", which reads as an attack rate. Every skill's hover now says its
// recharge in one grey line, as it casts (its card level, Faster Cast Rate, its option), and a damage skill says its
// hits a cast.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { build, measure } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { castShare } from '../src/game/fcr.ts';
import { rechargeLine, shownRecharge } from '../src/game/skillDamage.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

describe("every skill's hover says its recharge (HOR-3423)", () => {
  test("a curse's, as it casts: its card level's, shortened by Faster Cast Rate", () => {
    const player = newPlayer('necromancer', {} as HeroView);
    expect(shownRecharge(player, { id: 'weaken', level: 8 })).toBeCloseTo(SKILLS.weaken.cooldown(8) * castShare(player), 6);
    player.castSpeed = 0.5;
    expect(shownRecharge(player, { id: 'weaken', level: 8 })).toBeCloseTo(SKILLS.weaken.cooldown(8) * castShare(player), 6);
  });

  test("a damage skill's is the one its damage lines read", () => {
    const { shown } = measure('sorceress', build({ fireBolt: 3 }), 'fireBolt');
    expect(shownRecharge(newPlayer('sorceress', {} as HeroView), { id: 'fireBolt', level: 3 })).toBeCloseTo(shown!.recharge!, 6);
  });

  test('its line, in English and Korean', () => {
    expect(rechargeLine(1.234)).toBe('Recharge: 1.23 seconds');
    expect(new Translator([ko as Record<string, string>]).translate(rechargeLine(4))).toBe('재사용 대기시간: 4초');
  });

  test("the hover has it for every skill, and a damage skill's hits are a cast's", () => {
    const hud = new TextDecoder().decode(readFileSync('src/game/d2hud.ts'));
    const slot = hud.slice(hud.indexOf('  private slotLines('), hud.indexOf('  private synergyLines('));
    expect(slot).toContain('rechargeLines(this.last?.skillRecharge?.(slot.id) ?? null)');
    // What lands on its mark where the maths count fewer (HOR-6121), else its hits.
    expect(hud).toContain('const hits = d.landed ?? d.hits;');
    expect(hud).toContain("hits === 1 ? 'One hit a cast' : `${hits} hits a cast`");
    expect(new TextDecoder().decode(readFileSync('src/game/Game.ts'))).toContain('skillRecharge: (id) => shownRecharge(player,');
  });
});
