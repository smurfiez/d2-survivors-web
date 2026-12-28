// Terror's released caps (HOR-5902). The owner, 2 Nov: "release some caps like defense, reduced damage, increase life per
// vitality and other class specific defensiveness", with no defense growing with the tier: "the same hero should do same
// damage and defense and be the same hero in TZ1-TZinfinte". So in a Terror tier run each of D2's defensive caps lets
// through half of what D2's does, and a point of Vitality gives twice its life: fixed numbers, the same at tier 1 and
// tier 9,999. Normal to Hell keep D2's. Each lets a hero use more of what she already holds (resistance past 75%, Fade's
// Damage Reduced past 50%, Dodge at its curve's top); none gives her a defense she hasn't earned.
//
// Left as D2's: Defense's hit roll (monsters' Attack Rating stops at level 99, defense.ts, so it already holds at every
// tier) and block's 75%, which no deep hero comes near.
import type { World } from './types.ts';

export const TERROR_CAPS = {
  /** Damage Reduced's most, D2's 50% (items.ts MAX_DAMAGE_REDUCTION). */
  damageReduced: 75,
  /** Max resistance before +% to Maximum Resist, D2's 75% (combat.ts). */
  maxResist: 87.5,
  /** The hard cap on resistance, whatever her +% to Maximum Resist, D2's 95% (combat.ts HARD_MAX_RESIST). */
  hardMaxResist: 97.5,
  /** Life a point of Vitality gives, times her class's (life.ts lifePerVitality). */
  vitality: 2,
  /** The top of Dodge's and Evade's curve, D2's 65% (amazon.ts). */
  dodge: 82.5,
  /** The top of Avoid's curve, D2's 75% (amazon.ts). */
  avoid: 87.5,
  /** Energy Shield's most share of a hit, D2's 95% (sorceress.ts energyShieldShare). */
  energyShield: 97.5,
} as const;

/** Whether `world` plays Terror's caps: a Terror tier run, the Cow tier's too. */
export const terrorCaps = (world: Pick<World, 'terror'> | null | undefined) => !!world?.terror;
