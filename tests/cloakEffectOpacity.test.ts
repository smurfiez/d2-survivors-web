// HOR-9379 (a Korean player on Terror 355, Cloak of Shadows 8, Shroud): asked to hide the black circles. Each
// darkness Cloak of Shadows lays on the ground is the hero's own effect, so VIDEO OPTIONS' SKILL EFFECTS fades it as it
// fades her other skills (HOR-842, effectOpacity.ts): its flash, Shroud's zone riding on her, and an item's Cloak.
import { beforeEach, describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy } from './castWorld.ts';
import { spawnZone, updateZones } from '../src/game/effects.ts';
import { MIN_EFFECT_OPACITY, reloadEffectSetting, setEffectSlider } from '../src/game/effectOpacity.ts';
import { gearSource } from '../src/game/gearHooks.ts';
import { SKILLS } from '../src/game/skills.ts';
import type { World } from '../src/game/types.ts';

beforeEach(() => reloadEffectSetting());

/** An Assassin in a crowd, enough for Cloak to cast. */
const crowd = (mod?: string) => {
  const ring = Array.from({ length: 8 }, (_, i) => dummy(Math.cos((i * Math.PI) / 4) * 60, Math.sin((i * Math.PI) / 4) * 60));
  const w = castWorld('assassin', ring);
  if (mod) w.player.skillMods = { ...w.player.skillMods, cloakOfShadows: mod };
  return w;
};

/** The darkness a cast leaves on the ground: its flashes' and zones' drawn opacity, a frame on. */
const darkness = (w: World) => [...w.flashes.filter((f) => !f.dead).map((f) => f.alpha ?? 1), ...w.zones.filter((z) => !z.dead).map((z) => z.alpha ?? 1)];

const cast = (mod?: string) => {
  const w = crowd(mod);
  expect(castOnce(w, build({ cloakOfShadows: 8 }), 'cloakOfShadows', 0.05)).toBe(true);
  return darkness(w);
};

describe("Cloak of Shadows' darkness follows SKILL EFFECTS", () => {
  test.each([['plain', undefined], ['Night', 'night'], ['Shroud', 'shroud'], ['Mark', 'mark']] as const)('%s: in full at the default, faint at the minimum', (_name, mod) => {
    const full = cast(mod);
    expect(full.length).toBeGreaterThan(0);
    for (const a of full) expect(a).toBe(1);
    setEffectSlider(0);
    const faint = cast(mod);
    expect(faint.length).toBe(full.length);
    for (const a of faint) expect(a).toBeCloseTo(MIN_EFFECT_OPACITY);
  });

  test("Shroud's zone keeps the setting while it rides on her, flickering under it", () => {
    setEffectSlider(0);
    const w = crowd('shroud');
    castOnce(w, build({ cloakOfShadows: 8 }), 'cloakOfShadows', 2);
    const zone = w.zones.find((z) => !z.dead);
    expect(zone).toBeDefined();
    expect(zone!.gfx.alpha).toBeLessThanOrEqual(MIN_EFFECT_OPACITY + 1e-9);
    expect(zone!.gfx.alpha).toBeGreaterThan(0);
  });

  test('Shroud cast again before the last runs out draws one darkness, not two stacked (HOR-7351 one copy riding on her)', () => {
    setEffectSlider(0);
    const w = crowd('shroud');
    // Gear's +skills make it outlast its recharge: two at once.
    w.player.allSkills = 10;
    let most = 0;
    let shown = 0;
    castFor(w, build({ cloakOfShadows: 8 }), 20, (w) => {
      const live = w.zones.filter((z) => !z.dead);
      if (live.length > most) [most, shown] = [live.length, live.filter((z) => z.gfx.visible).length];
    });
    expect(most).toBe(2);
    expect(shown).toBe(1);
    // Hidden, not gone: the one under the newest still blinds what walks in.
    expect(w.zones.every((z) => !!z.touch)).toBe(true);
  });

  test("the newest Shroud shows, and the one under it shows again when it's the only one left", () => {
    const w = crowd('shroud');
    w.source = 'cloakOfShadows';
    const older = spawnZone(w, 0, 0, 100, 0, 3, undefined, { follow: w.player, color: 0x100818 });
    const newer = spawnZone(w, 0, 0, 100, 0, 1, undefined, { follow: w.player, color: 0x100818 });
    // Another colour riding on her is another look: both draw.
    const other = spawnZone(w, 0, 0, 100, 0, 3, undefined, { follow: w.player, color: 0xff0000 });
    expect([older.gfx.visible, newer.gfx.visible, other.gfx.visible]).toEqual([false, true, true]);
    updateZones(w, 1.1);
    expect(older.gfx.visible).toBe(true);
  });

  test("an item's Cloak (a charge) fades as hers does", () => {
    const at = (slider: number) => {
      setEffectSlider(slider);
      const w = crowd();
      for (const e of w.enemies) w.grid.insert(e);
      // As gearSkills.ts casts an item's charge: its source, its D2 level (Nadir's 13).
      w.source = gearSource('cloakOfShadows');
      w.castD2 = 13;
      expect(SKILLS.cloakOfShadows.cast(w, 13, 13)).toBe(true);
      return darkness(w);
    };
    expect(at(1)).toEqual([1]);
    const faint = at(0);
    expect(faint).toHaveLength(1);
    expect(faint[0]).toBeCloseTo(MIN_EFFECT_OPACITY);
  });
});
