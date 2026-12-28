// D2's monster bar (HOR-89) and the monster it names lit on the field (HOR-804): the elite under the mouse, else the
// act boss, else the elite being fought; that one alone drawn brighter, as D2 lights the monster under the cursor.
import { DOMAdapter, Sprite } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { isImmune, resistance } from '../src/game/combat.ts';
import { lightBarTarget, monsterBarView, pickMonsterBar } from '../src/game/monsterBar.ts';
// castWorld.ts first: it loads skills.ts before the class modules, as the game does.
import { castWorld, dummy } from './castWorld.ts';
import { convictionResist } from '../src/game/classes/paladin.ts';
import type { Enemy, EnemyRank } from '../src/game/types.ts';

function elite(x: number, y: number, rank: EnemyRank, name: string | null = null): Enemy {
  return Object.assign(dummy(x, y), { rank, name, sprite: new Sprite(), type: { ...dummy(0, 0).type, name: 'Fallen' } });
}

/** The bar's view of `e` in a world of its own: the clock at 0 and a Sorceress with no Lower Resist. */
const view = (e: Enemy, world = castWorld('sorceress', [e])) => monsterBarView(world, e);

describe('the monster bar (HOR-89, HOR-804)', () => {
  test('the elite under the mouse, else the nearest elite in view; never a common monster', () => {
    const champion = elite(100, 0, 'champion');
    const unique = elite(-250, 0, 'boss', 'Bishibosh');
    const common = elite(40, 0, 'normal');
    const world = castWorld('sorceress', [common, champion, unique]);
    expect(pickMonsterBar(world, { x: -250, y: -14 }, null)).toBe(unique);
    expect(pickMonsterBar(world, null, null)).toBe(champion);
    expect(pickMonsterBar(world, { x: 40, y: -14 }, null)).toBe(champion);
    // It keeps the one it showed while that stays in view.
    expect(pickMonsterBar(world, null, unique)).toBe(unique);
  });

  test('a champion is named by its monster in blue, a unique by its name in gold', () => {
    expect(view(elite(0, 0, 'champion', 'Fallen Champion'))).toMatchObject({ name: 'Fallen', rank: 'champion' });
    expect(view(elite(0, 0, 'boss', 'Bishibosh'))).toMatchObject({ name: 'Bishibosh', rank: 'unique' });
  });

  test("under the bar, D2 1.14's lines: the kind and mods in the rank's colour, then the immunities in their elements'", () => {
    const shaman = Object.assign(elite(0, 0, 'boss', 'Bishibosh'), { mods: ['resist', 'fire'], resists: { fire: 100, magic: 50 } });
    shaman.type = { ...shaman.type, demon: true, undead: false };
    expect(view(shaman)).toMatchObject({
      traits: 'Demon Magic Resistant Fire Enchanted',
      traitsColor: 'gold',
      immunities: [{ text: 'Immune to Fire', color: 'red' }],
    });
    // Game.exe asks demon before undead; D2 has no other kind. Its immunities in its own order, a comma after each but
    // the last, whatever order the type lists them in.
    const skeleton = Object.assign(elite(0, 0, 'champion'), { mods: ['champion'] });
    skeleton.type = { ...skeleton.type, undead: true, immune: ['cold', 'physical', 'fire'] };
    expect(view(skeleton)).toMatchObject({
      traits: 'Undead Champion',
      traitsColor: 'blue',
      immunities: [
        { text: 'Immune to Physical,', color: 'gold' },
        { text: 'Immune to Fire,', color: 'red' },
        { text: 'Immune to Cold', color: 'blue' },
      ],
    });
    const plain = Object.assign(elite(0, 0, 'boss', 'Rakanishu'), { mods: [] });
    plain.type = { ...plain.type, demon: false, undead: false, immune: [] };
    expect(view(plain)).toMatchObject({ traits: '', immunities: [] });
  });

  // HOR-2098: D2 draws the line from the monster's resistance stats as they stand, so Conviction, a curse or Lower
  // Resist that takes one under 100 takes its "Immune to" off the bar; the bar asks combat.ts isImmune, as its damage does.
  test('an immunity Conviction or Lower Resist breaks drops off the bar; one they leave at 100 or more stays', () => {
    // Conviction 5's -125% lands at a fifth on an immune (-25): a 110% fire immune sits at 85, a 150% one at 125.
    expect(convictionResist(5)).toBe(125);
    const convicted = (fire: number) => {
      const e = Object.assign(elite(0, 0, 'boss', 'Bishibosh'), { mods: ['resist'], resists: { fire, cold: 100 } });
      e.lowered = { aura: { by: { fire: 125, cold: 125, lightning: 125 }, until: 1 } };
      return e;
    };
    const broken = convicted(110);
    const world = castWorld('paladin', [broken]);
    expect(isImmune(world, broken, 'fire')).toBe(false);
    expect(view(broken, world).immunities).toEqual([]);
    const held = convicted(150);
    expect(isImmune(world, held, 'fire')).toBe(true);
    expect(view(held, world).immunities).toEqual([{ text: 'Immune to Fire', color: 'red' }]);
    // Out of the aura (its hold run out), the immunities are back.
    world.time = 2;
    expect(view(broken, world).immunities).toEqual([{ text: 'Immune to Fire,', color: 'red' }, { text: 'Immune to Cold', color: 'blue' }]);
    // A type's own immunity, under the hero's Lower Resist: -70% (a fifth, -14) breaks a 100% one; Amplify Damage's
    // -100% physical (a fifth, -20) a 100% physical one, as the damage takes it.
    const imp = Object.assign(elite(0, 0, 'champion'), { mods: ['champion'] });
    imp.type = { ...imp.type, immune: ['fire', 'physical'] };
    const witch = castWorld('sorceress', [imp]);
    expect(view(imp, witch).immunities.map((line) => line.text)).toEqual(['Immune to Physical,', 'Immune to Fire']);
    witch.player.lowerResist = 70;
    imp.lowered = { curse: { by: { physical: 100 }, until: 1 } };
    expect(view(imp, witch).immunities).toEqual([]);
  });

  // HOR-9518: a line of its resistances as they stand, each in its element's colour and in the immunities' order, read
  // from combat.ts resistance(), the number its damage takes: a curse, an aura, her Lower Resist, her -% to Enemy
  // Resistance and a Sunder Charm all in it, an immunity at its value of 100 or more.
  test("its resistances as they stand, the damage's numbers, in its elements' colours", () => {
    const champion = Object.assign(elite(0, 0, 'champion'), { mods: ['champion'], resists: { physical: 20, magic: 10, fire: 110, lightning: 75, cold: 0, poison: 40 } });
    const witch = castWorld('sorceress', [champion]);
    const line = () => view(champion, witch).resists;
    expect(line()).toEqual([
      { text: '20', color: 'gold' },
      { text: '10', color: 'orange' },
      { text: '110', color: 'red' },
      { text: '75', color: 'yellow' },
      { text: '0', color: 'blue' },
      { text: '40', color: 'green' },
    ]);
    // Cursed with Amplify Damage, in Conviction, under her Lower Resist 50 and -15% to Enemy Lightning Resistance: each
    // as resistance() takes it, the fire immunity lowered by a fifth of each (110 - 25 - 10 = 75).
    champion.lowered = { curse: { by: { physical: 100 }, until: 1 }, aura: { by: { fire: 125, cold: 125, lightning: 125 }, until: 1 } };
    witch.player.lowerResist = 50;
    witch.player.pierce = { lightning: 15 };
    const elements = ['physical', 'magic', 'fire', 'lightning', 'cold', 'poison'] as const;
    expect(line().map((r) => Number(r.text))).toEqual(elements.map((element) => resistance(witch, champion, element)));
    expect(line().map((r) => r.text)).toEqual(['-80', '10', '75', '-100', '-100', '-10']);
    // An immune stays at its number past 100, as D2's stat: Lower Resist's fifth leaves a 150% fire immune at 140.
    const immune = Object.assign(elite(0, 0, 'boss', 'Bishibosh'), { mods: ['fire'], resists: { fire: 150 } });
    witch.enemies = [immune];
    expect(view(immune, witch).resists[2]).toEqual({ text: '140', color: 'red' });
    // A Sunder Charm takes the immunity to 95 first, her Lower Resist then at a fifth (HOR-9508): 85.
    witch.player.sunder = { fire: 1 };
    expect(view(immune, witch).resists[2].text).toBe(String(resistance(witch, immune, 'fire')));
    expect(view(immune, witch).resists[2].text).toBe('85');
  });

  test('the one it names is lit, and put out as the bar moves on', () => {
    // No WebGL here: the filter's program asks a canvas for its precision, as the Node harness's does (no context).
    DOMAdapter.set({ ...DOMAdapter.get(), createCanvas: () => ({ getContext: () => null }) as unknown as HTMLCanvasElement });
    const a = elite(0, 0, 'champion');
    const b = elite(10, 0, 'boss');
    lightBarTarget(null, a);
    expect(a.sprite.filters).toHaveLength(1);
    lightBarTarget(a, a);
    expect(a.sprite.filters).toHaveLength(1);
    lightBarTarget(a, b);
    expect(a.sprite.filters ?? []).toHaveLength(0);
    expect(b.sprite.filters).toHaveLength(1);
    b.sprite.destroy();
    expect(() => lightBarTarget(b, null)).not.toThrow();
  });
});
