import type { ClassName } from './classes/kit.ts';
import { BASE_SPEED } from './config.ts';
import { useHeroMaker } from './classes/scaleHook.ts';
import type { HeroView } from './heroView.ts';
import { startingLife } from './life.ts';
import { ELEMENTS, type Element, type Player } from './types.ts';
import { CLASS_ATTRIBUTES } from './upgrades.ts';

export { BASE_SPEED };

/**
 * A level-1 hero of `cls` as a run starts her, before Charsi's upgrades and gear (Game.makePlayer puts those on). The
 * balance harness's checkpoints (checkpoint.ts) start from it too, as their tests do.
 */
export function newPlayer(cls: ClassName, sprite: HeroView): Player {
  const perElement = (value: number) => Object.fromEntries(ELEMENTS.map((e) => [e, value])) as Record<Element, number>;
  return {
    cls,
    level: 1,
    x: 0,
    y: 0,
    radius: 12,
    // D2's starting life for the class (life.ts, HOR-151); Charsi's Vitality and gear's Life go on in Game.makePlayer.
    life: startingLife(cls),
    maxLife: startingLife(cls),
    speed: BASE_SPEED,
    regen: 0,
    pickupRadius: 70,
    castSpeed: 1,
    might: 1,
    weaponDamage: 1,
    damageTaken: 1,
    mastery: perElement(1),
    allSkills: 0,
    elementSkills: perElement(0),
    treeSkills: [0, 0, 0],
    magicFind: 0,
    goldGain: 1,
    revives: 0,
    hurtFlash: 0,
    facingX: 1,
    facingY: 0,
    steerX: 1,
    steerY: 0,
    stillFor: Infinity,
    goal: null,
    animTime: 0,
    stride: 0,
    action: null,
    // D2's starting Dexterity for the class; Charsi's and gear's go on in Game.makePlayer, a run's picks later (HOR-171).
    dexterity: CLASS_ATTRIBUTES[cls].dexterity,
    sprite,
  };
}

// The bases evolutions grow by are measured on a plain hero (HOR-387, classes/scaleHook.ts).
useHeroMaker((cls) => newPlayer(cls, {} as HeroView));
