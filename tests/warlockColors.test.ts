import { abyssFloor, sigil, warlockEffects } from '../tools/warlock/effects.ts';
import { Rectangle, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { sorceress } from '../src/game/classes/sorceress.ts';
import { warlock } from '../src/game/classes/warlock.ts';
import { colorSpell, privateName, spellArt, spellSheets, type SpellSheet } from '../src/game/classes/warlockColors.ts';
import { GROUND_Z } from '../src/game/config.ts';
import { runTimers, updateMissiles, updateRings } from '../src/game/effects.ts';
import { effectOpacity, effectSlider, setEffectSlider } from '../src/game/effectOpacity.ts';
import type { MissileAnim } from '../src/game/missiles.ts';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

const anim = (): MissileAnim => ({
  frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, fps: 25, anchorX: 0.5, anchorY: 0.5,
  blend: 'add', loop: null, light: null, explosion: null, overlay: null,
});

test('each palette keeps source pixels and coverage intact, even when two casts share a burst', () => {
  const rgba = [0, 0, 0, 255, 0, 192, 0, 80, 9, 8, 7, 0];
  const src = new Uint8Array(rgba);
  const keys = Object.keys(spellSheets) as SpellSheet[];
  for (const key of keys) {
    const out = colorSpell(src, key);
    expect([...src]).toEqual(rgba);
    expect([...out.slice(0, 4)]).toEqual(rgba.slice(0, 4));
    expect([...out.slice(7)]).toEqual(rgba.slice(7));
  }
  expect(colorSpell(src, 'collapse')).not.toEqual(colorSpell(src, 'sacrifice'));
});

test('a shared art cache keeps Sorceress Meteor and Fire Ball unchanged during and after Warlock casts', () => {
  const sorc = castWorld('sorceress', [dummy(100, 0)]);
  const war = castWorld('warlock', [dummy(100, 0)]);
  for (const w of [sorc, war]) w.grid.insert(w.enemies[0]);
  const keys = Object.keys(spellSheets) as SpellSheet[];
  const sheets: Record<string, MissileAnim> = { fireball: anim() };
  for (const key of keys) {
    expect(spellArt(war, key)).toBe(spellSheets[key][0]);
    sheets[spellSheets[key][0]] = anim();
    sheets[privateName(key)] = anim();
  }
  sorc.art.missiles = war.art.missiles = Object.freeze(sheets);
  for (const key of keys) {
    expect(spellArt(sorc, key)).toBe(spellSheets[key][0]);
    expect(spellArt(war, key)).toBe(privateName(key));
  }
  const skills = sorceress.skills;
  const previous = effectSlider();
  try {
    setEffectSlider(0.35);
    expect(skills.fireBall.cast(sorc, 1)).toBe(true);
    expect(skills.meteor.cast(sorc, 1)).toBe(true);
    runTimers(sorc);
    war.source = 'abyss';
    expect(warlock.skills.abyss.cast(war, 1)).toBe(true);
    expect(war.zones[0].anim).toBe(sheets[privateName('tear')]);
    expect(war.zones[0].alpha).toBeCloseTo(effectOpacity());
    expect(sorc.missiles[0].anim).toBe(sheets.meteorcenter);
    expect(warlock.skills.ringOfFire.cast(war, 1)).toBe(true);
    expect(war.rings[0].anim).toBe(sheets[privateName('ring')]);
    expect(war.rings[0].gfx.scale.y).toBe(0.5);
    expect(war.rings[0].gfx.children[0].scale.y).toBe(2);
    war.time = 2.1;
    warlock.update!(war, 1 / 60);
    expect(war.missiles.some((m) => m.anim === sheets[privateName('collapse')])).toBe(true);
    sorc.time = 2.1;
    runTimers(sorc);
    expect(sorc.missiles.some((m) => m.anim === sheets.meteorexplode)).toBe(true);
    expect(skills.fireBall.cast(sorc, 1)).toBe(true);
    expect(sorc.projectiles.length).toBe(6);
    for (const p of sorc.projectiles) {
      expect(p.anim).toBe(sheets.fireball);
      expect(p.sprite.tint).toBe(0xffffff);
    }
    // A Siege boon casts Abyss on a classic body.
    expect(warlock.skills.abyss.cast(sorc, 1)).toBe(true);
    expect(sorc.zones.at(-1)?.anim).toBe(sheets.meteorcenter);
  } finally {
    setEffectSlider(previous);
  }
});

test('Cleave aims each animation independently, including Whirl and Heavy', () => {
  const w = castWorld('warlock', [dummy(0, 60)]);
  w.grid.insert(w.enemies[0]);
  w.art.missiles['warlock-cleave'] = anim();
  w.art.missiles['warlock-heavy'] = anim();
  w.source = 'cleave';
  expect(warlock.skills.cleave.cast(w, 1)).toBe(true);
  expect(w.missiles).toHaveLength(1);
  const blade = w.missiles[0].sprite;
  expect(blade.rotation).toBeCloseTo(Math.PI / 2);
  expect(blade.alpha).toBeCloseTo(effectOpacity());
  w.player.skillMods = { cleave: 'whirl' };
  warlock.skills.cleave.cast(w, 1);
  expect(w.missiles).toHaveLength(3);
  expect(Math.abs(w.missiles[2].sprite.rotation - w.missiles[1].sprite.rotation)).toBeCloseTo(Math.PI);
  w.player.skillMods = { cleave: 'heavy' };
  warlock.skills.cleave.cast(w, 1);
  expect(w.missiles[3].anim).toBe(w.art.missiles['warlock-heavy']);
  expect(w.missiles[3].sprite.scale.x).toBeLessThan(1);
  // Cleave's reach, 145 since HOR-4429 (110 before), scales its sweep.
  expect(blade.scale.x).toBeCloseTo((0.5 * 145) / 110);
  expect(blade.rotation).toBeCloseTo(Math.PI / 2);

  const other = castWorld('sorceress', [dummy(60, 0)]);
  other.grid.insert(other.enemies[0]);
  other.art.missiles = w.art.missiles;
  expect(warlock.skills.cleave.cast(other, 1)).toBe(true);
  expect(other.missiles).toHaveLength(0);
});

test('a full missile list never turns or scales an existing sprite', () => {
  const w = castWorld('warlock', [dummy(0, 40)]);
  w.grid.insert(w.enemies[0]);
  w.art.missiles['warlock-heavy'] = anim();
  w.player.skillMods = { cleave: 'heavy' };
  warlock.skills.cleave.cast(w, 1);
  const last = w.missiles[0];
  last.sprite.rotation = 0;
  last.sprite.scale.set(1);
  // Fill beyond the visual cap without allocating hundreds of sprites.
  w.missiles = Array(1000).fill(last);
  expect(warlock.skills.cleave.cast(w, 1)).toBe(true);
  expect(w.missiles).toHaveLength(1000);
  expect(last.sprite.rotation).toBe(0);
  expect(last.sprite.scale.x).toBe(1);
});

test('sigils project onto a 2:1 floor while the combat radius still follows the chosen modifier', () => {
  for (const [id, key] of [['sigilLethargy', 'lethargy'], ['sigilRancor', 'rancor'], ['sigilDeath', 'death']] as const) {
    const { frameWidth, frameHeight, framesPerDirection, fps, loopStart, loopEnd, pixels } = sigil(key);
    expect([frameWidth, frameHeight, framesPerDirection, fps, loopStart, loopEnd]).toEqual([160, 80, 12, 8, 0, 11]);
    expect(pixels.length).toBe(160 * 80 * 12 * 4);
    const w = castWorld('warlock', [dummy(80, 0)]);
    w.grid.insert(w.enemies[0]);
    w.source = id;
    const frame = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, frameWidth, frameHeight) });
    w.art.missiles[privateName(key)] = { ...anim(), frames: [[frame]] };
    for (const [option, scale] of [['', 1], ['wider', 1.4], [key === 'death' ? 'reaper' : 'brand', 0.6]] as const) {
      w.player.skillMods = option ? { [id]: option } : {};
      expect(warlock.skills[id].cast(w, 1)).toBe(true);
      const zone = w.zones.at(-1)!;
      expect(zone.anim).toBe(w.art.missiles[privateName(key)]);
      expect(zone.radius).toBeCloseTo(96 * scale);
      expect(zone.gfx.width).toBeCloseTo(2 * zone.radius);
      expect(zone.gfx.height).toBeCloseTo(zone.radius);
      expect(zone.gfx.zIndex).toBe(GROUND_Z + 1);
    }
  }
});

test('Abyss and Apocalypse project only their ground art, below units', () => {
  const tear = abyssFloor();
  const { inferno, cleave } = warlockEffects();
  for (const sheet of [tear, inferno]) {
    expect(sheet.frameWidth).toBe(2 * sheet.frameHeight);
    expect(sheet.originY).toBe(sheet.frameHeight / 2);
    expect(sheet.originX).toBe(sheet.frameWidth / 2);
  }
  expect(cleave.frameWidth).toBe(cleave.frameHeight);
  const target = dummy(80, 0);
  const w = castWorld('warlock', [target]);
  w.grid.insert(target);
  w.art.missiles[privateName('tear')] = anim();
  w.art.missiles['warlock-inferno'] = anim();
  expect(warlock.skills.abyss.cast(w, 1)).toBe(true);
  expect(w.zones[0].gfx.zIndex).toBe(GROUND_Z + 1);
  expect(warlock.skills.apocalypse.cast(w, 1)).toBe(true);
  expect(w.missiles.at(-1)?.sprite.zIndex).toBe(GROUND_Z + 2);
  expect(target.hits.length).toBeGreaterThan(0);
});

test('Mirrored Blades sweep at waist height and change depth independently of the floor trails', () => {
  const w = castWorld('warlock', [dummy(65, 0)]);
  w.grid.insert(w.enemies[0]);
  const sheet = { ...anim(), fps: 30, framesPerDirection: 9, frames: [Array(9).fill(Texture.WHITE)] };
  w.art.missiles['warlock-blade'] = sheet;
  w.art.missiles['warlock-mirror'] = sheet;
  w.source = 'mirroredBlades';
  expect(warlock.skills.mirroredBlades.cast(w, 1)).toBe(true);
  expect(w.missiles).toHaveLength(6);
  const blades = w.missiles.filter((_, i) => i % 2);
  expect(blades.map((m) => Math.round(-m.time * 30))).toEqual([0, 1, 2]);
  for (let frame = 0; frame < 12; frame++) {
    updateMissiles(w, 1 / 30);
    warlock.update!(w, 1 / 30);
    if (frame !== 3) continue;
    const depths = blades.map((m) => m.sprite.zIndex);
    expect(Math.min(...depths)).toBeLessThan(0);
    expect(Math.max(...depths)).toBeGreaterThan(0);
    for (const { sprite } of blades) {
      expect(Math.hypot(sprite.x, 2 * (sprite.y + 29))).toBeCloseTo(36); // Mirrored Blades' reach, 110 since HOR-4429
      expect(sprite.scale.y).toBe(1);
    }
  }
  expect(blades.every((m) => m.dead && m.sprite.destroyed)).toBe(true);
});

test('Blade Warp joins the old and new positions while the burst stays aligned to the floor', () => {
  const w = castWorld('warlock', [dummy(160, 80)]);
  w.grid.insert(w.enemies[0]);
  for (const name of ['vanish', 'passage', 'warp']) w.art.missiles['warlock-' + name] = anim();
  expect(warlock.skills.bladeWarp.cast(w, 1)).toBe(true);
  const [departure, path, arrival] = w.missiles;
  expect([departure.x, departure.y]).toEqual([0, 0]);
  expect([arrival.x, arrival.y]).toEqual([w.player.x, w.player.y]);
  expect(arrival.sprite.rotation).toBe(0);
  expect(arrival.sprite.zIndex).toBe(GROUND_Z + 2);
  expect(path.sprite.scale.x * 160).toBeCloseTo(Math.hypot(w.player.x, w.player.y));
  expect(path.sprite.rotation).toBeCloseTo(Math.atan2(w.player.y, w.player.x));
});

test('Ring of Fire slows at the rim and fades without extending the hit window', () => {
  const target = dummy(140, 0);
  const w = castWorld('warlock', [target]);
  w.art.missiles = { [privateName('ring')]: anim() };
  w.grid.insert(target);
  // At its top, level 8: 164 since HOR-4429 (162 at level 1 before), so its front still crosses the target 140 away.
  expect(warlock.skills.ringOfFire.cast(w, 8)).toBe(true);
  const ring = w.rings[0];
  const flame = ring.gfx.children[0];
  const alpha = ring.gfx.alpha;
  updateRings(w, 0.2);
  expect(flame.x).toBeCloseTo(96);
  expect(ring.hits.size).toBe(0);
  updateRings(w, 0.13);
  expect(ring.hits.has(target)).toBe(true);
  expect(flame.x).toBeLessThan(ring.radius);
  const late = dummy(100, 0);
  w.enemies.push(late);
  w.grid.insert(late);
  const before = flame.x;
  updateRings(w, 0.13);
  expect(flame.x).toBeGreaterThan(before);
  expect(flame.x).toBeLessThanOrEqual(ring.maxRadius);
  expect(ring.gfx.alpha).toBeCloseTo(alpha * 0.5, 1);
  expect(ring.hits.has(late)).toBe(false);
  updateRings(w, 0.15);
  expect(ring.gfx.destroyed).toBe(true);
  expect(ring.dead).toBe(true);
});
