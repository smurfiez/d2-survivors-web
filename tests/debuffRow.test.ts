// HOR-1722: the HUD's debuff row. Each debuff a monster leaves on the hero shows with D2's icon and the seconds it has
// left, and goes the moment it ends; the longest first. The HUD gets it from Game.ts, and d2hud.ts draws it by the life
// globe.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { debuffSeconds, heroDebuffs, type DebuffId } from '../src/game/debuffs.ts';
import { burnMana, MANA_BURN_SHOWN, newPlayerAfflictions, updatePlayerAfflictions } from '../src/game/playerAfflictions.ts';
import type { Afflictions, World } from '../src/game/types.ts';

// No overlay art is loaded here (monsterBank.ts classMissile), so ticking a curse draws nothing.
const world = (a: Partial<Afflictions> = {}) =>
  ({ afflictions: { ...newPlayerAfflictions(), ...a }, player: { x: 0, y: 0, level: 30 }, missiles: [] }) as unknown as World;
const ids = (w: World) => heroDebuffs(w.afflictions).map((d) => d.id);

/** Each debuff: what puts it on, its icon, and a line of what it does. */
const CASES: [DebuffId, Partial<Afflictions>, string, RegExp][] = [
  ['poison', { poison: { dps: 41.6, left: 3 } }, 'Poison Nova', /^42 poison damage a second$/],
  ['chill', { chill: 3 }, 'Frost Nova', /^Slowed by the cold$/],
  ['frozen', { frozen: 3 }, 'Glacial Spike', /^You cannot move$/],
  ['amplify', { amplify: 3 }, 'Amplify Damage', /^Damage Reduced -100%$/],
  ['decrepify', { decrepify: 3 }, 'Decrepify', /^Damage Reduced -50%, and slowed$/],
  ['conviction', { conviction: 85, convictionLeft: 3 }, 'Conviction', /^-85% to fire, cold and lightning resistance$/],
  ['holyFreeze', { holyFreeze: 60, holyFreezeLeft: 3 }, 'Holy Freeze', /^60% slower$/],
  ['webbed', { webbed: 3 }, 'Clay Golem', /^Caught in a web$/],
  ['manaBurn', { manaBurnShown: 3 }, 'Warmth', /^Your skills recharge later$/],
];

describe('each debuff shows with its time and goes when it ends', () => {
  for (const [id, on, icon, effect] of CASES) {
    test(id, () => {
      const w = world(on);
      const [shown, ...rest] = heroDebuffs(w.afflictions);
      expect(rest).toEqual([]);
      expect(shown).toMatchObject({ id, icon, left: 3 });
      expect(shown.effect).toMatch(effect);
      updatePlayerAfflictions(w, 1.5);
      // Auras wear off in monsterAuras.ts, not here: their time is wound down as it would be.
      if (id === 'conviction') w.afflictions.convictionLeft = 1.5;
      if (id === 'holyFreeze') w.afflictions.holyFreezeLeft = 1.5;
      expect(debuffSeconds(heroDebuffs(w.afflictions)[0].left)).toBe('2');
      updatePlayerAfflictions(w, 2);
      if (id === 'conviction') w.afflictions.convictionLeft = 0;
      if (id === 'holyFreeze') w.afflictions.holyFreezeLeft = 0;
      expect(ids(w)).toEqual([]);
    });
  }
});

test('none on her, an empty row; several, the longest first', () => {
  expect(ids(world())).toEqual([]);
  expect(ids(world({ chill: 1, amplify: 6, poison: { dps: 5, left: 4 } }))).toEqual(['amplify', 'poison', 'chill']);
  // An aura's cut alone, with no time left, is no debuff.
  expect(ids(world({ conviction: 85, convictionLeft: 0 }))).toEqual([]);
});

test("Mana Burn shows for a moment after its blow, as D2's drain has no state of its own", () => {
  const w = world();
  burnMana(w, 10);
  expect(w.afflictions.manaBurnShown).toBe(MANA_BURN_SHOWN);
  expect(ids(w)).toEqual(['manaBurn']);
});

test('the seconds read whole, rounded up, never 0 while it lasts', () => {
  expect(debuffSeconds(2.01)).toBe('3');
  expect(debuffSeconds(0.2)).toBe('1');
});

test('the run hands it to the HUD out of the camp, and the D2 HUD draws it by the life globe', () => {
  expect(readFileSync('src/game/Game.ts', 'utf8')).toMatch(/debuffs: this\.camp \? \[\] : heroDebuffs\(this\.world\.afflictions, this\.world\.player\.damageTaken \* resisted\(/);
  const hud = readFileSync('src/game/d2hud.ts', 'utf8');
  expect(hud).toMatch(/this\.debuffs\(s\.debuffs \?\? \[\]\)/);
  expect(hud).toMatch(/node\.append\(skillIcon\(this\.ui, view\.icon\), seconds\)/);
  const css = readFileSync('src/style.css', 'utf8');
  expect(css).toMatch(/#ctrlpnl\.covered #debuffs \{\s*display: none;/);
});

// HOR-2991: six reports read a Holy Freeze's slow under Raven Frost as Cannot Be Frozen failing. The slow is D2's, so
// it stays; its hover says it's a slow, not a freeze, and why the stat doesn't stop it.
test("under Cannot Be Frozen a Holy Freeze's slow says it isn't a freeze, Duriel's chill too", () => {
  const aura = { ...newPlayerAfflictions(), holyFreeze: 40, holyFreezeLeft: 1 };
  expect(heroDebuffs(aura)[0]).not.toHaveProperty('note');
  expect(heroDebuffs(aura, 1, true)[0]).toMatchObject({ id: 'holyFreeze', effect: '40% slower, not frozen', note: "Cannot Be Frozen doesn't stop an aura" });
  // Every other chill and freeze skips her: a chill she carries is Duriel's Holy Freeze (enemies.ts holyFreeze).
  const duriel = { ...newPlayerAfflictions(), chill: 0.35 };
  expect(heroDebuffs(duriel)[0]).toMatchObject({ icon: 'Frost Nova', name: 'Chilled' });
  expect(heroDebuffs(duriel, 1, true)[0]).toMatchObject({ icon: 'Holy Freeze', name: 'Holy Freeze', effect: 'Slowed, not frozen', note: "Cannot Be Frozen doesn't stop an aura" });
  expect(readFileSync('src/game/Game.ts', 'utf8')).toMatch(/heroDebuffs\([^\n]*, !!this\.world\.player\.cannotBeFrozen\)/);
  expect(readFileSync('src/game/d2hud.ts', 'utf8')).toMatch(/entry\.view\.note \? \[\{ text: entry\.view\.note/);
});

test("the poison's line says what she takes a second, after her Damage Reduced and Poison Resist", () => {
  const a = { ...newPlayerAfflictions(), poison: { dps: 40, left: 5 } };
  expect(heroDebuffs(a)[0].effect).toBe('40 poison damage a second');
  expect(heroDebuffs(a, 0.25)[0].effect).toBe('10 poison damage a second');
});
