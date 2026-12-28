// What a weapon's blow sounds like in D2, by its hit class (HOR-768): hitclass.txt's codes, which weapons.txt gives
// every weapon ("hit class": a wand or orb 1hss, a sword, axe, mace or katar 1hsl, a two-handed sword 2hss, a great axe
// or polearm 2hsl, a dagger or javelin 1ht, a spear 2ht, a club, scepter or short staff club, a staff staf).
//
// D2 keeps the sounds themselves in code, not in a table, so these are 1.14's own, read from its Game.exe: the swing
// a hit class plays as the blow starts, and how many frames into it (the table at 0x726bc8: a pair a hit class), and
// the impact it lands with (the switch at 0x4c70e6). A bow, a crossbow and a claw swing with no sound of their own (an
// arrow's flight sounds as its missile, a claw's as its skill); a club swings as a one-handed sword does.
//
// Shared by tools/extract-audio.ts, which extracts each as `swing.<hit class>` and `impact.<hit class>`, and the game
// (blowSounds.ts), which plays them.

export const HIT_CLASSES = ['hth', '1hss', '1hsl', '2hss', '2hsl', '1ht', '2ht', 'club', 'staf', 'bow', 'xbow', 'claw'] as const;
export type HitClass = (typeof HIT_CLASSES)[number];

export interface BlowSounds {
  /** The sounds.txt group its swing plays, if any. */
  swing?: string;
  /** D2 frames (25 a second) into the blow the swing starts. */
  delay: number;
  /** The sounds.txt group it lands with. */
  impact: string;
}

export const BLOW_SOUNDS: Record<HitClass, BlowSounds> = {
  hth: { swing: 'weapon_punch_1', delay: 6, impact: 'impact_punch_1' },
  '1hss': { swing: 'weapon_1hs_small_1', delay: 6, impact: 'impact_blade_swing_1' },
  '1hsl': { swing: 'weapon_1hs_large_1', delay: 6, impact: 'impact_blade_swing_1' },
  '2hss': { swing: 'weapon_2hs_small_1', delay: 8, impact: 'impact_blade_swing_1' },
  '2hsl': { swing: 'weapon_2hs_large_1', delay: 8, impact: 'impact_blade_swing_1' },
  '1ht': { swing: 'weapon_1ht_1', delay: 6, impact: 'impact_blade_thrust_1' },
  '2ht': { swing: 'weapon_2ht_1', delay: 8, impact: 'impact_blade_thrust_1' },
  club: { swing: 'weapon_1hs_large_1', delay: 6, impact: 'impact_blunt_1' },
  staf: { swing: 'weapon_staff_1', delay: 6, impact: 'impact_blunt_1' },
  bow: { delay: 0, impact: 'impact_arrow_1' },
  xbow: { delay: 0, impact: 'impact_arrow_1' },
  claw: { delay: 0, impact: 'impact_claw_1' },
};

export const swingKey = (hitClass: HitClass) => `swing.${hitClass}`;
export const impactKey = (hitClass: HitClass) => `impact.${hitClass}`;

export function isHitClass(code: string): code is HitClass {
  return (HIT_CLASSES as readonly string[]).includes(code);
}
