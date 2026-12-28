// HOR-6149: a player's Amazon in Faith, Dream and Chains of Honor saw her Decoy standing as a bare Amazon with a plain
// bow. The Decoy took one plain class sheet (amazon.ts, the composite 'BOW-NU'), never what she wore. D2's Dopplezon is
// a copy of her: it's drawn now from the look she's drawn in (HeroView.worn, her equipped gear's layers), in her idle,
// asked each frame so a weapon swap while it stands never leaves it on the layers gear.ts freed (keepOnly).
import { AlphaFilter, Texture } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('../src/game/classes/gear.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/classes/gear.ts')>()), loadHeroLook: vi.fn(), keepOnly: vi.fn() }));
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import type { HeroAnim, HeroLook } from '../src/game/classes/gear.ts';
import { HeroView } from '../src/game/heroView.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';

/** Her idle in two worn layers, an Archon Plate's torso and a Grand Matron Bow, each frame its own texture. */
function wornIdle(): { look: HeroLook; textures: Set<Texture> } {
  const textures = new Set<Texture>();
  const frames = () => Array.from({ length: 8 }, () => {
    const texture = new Texture();
    textures.add(texture);
    return { texture, x: -10, y: -40 };
  });
  const idle: HeroAnim = {
    directions: 8,
    framesPerDirection: 1,
    layers: [{ component: 'TR', frames: frames(), shadow: true }, { component: 'RH', frames: frames(), shadow: true }],
    order: Array.from({ length: 8 }, () => Uint8Array.of(0, 1)),
  };
  return { look: { anims: { NU: idle }, weaponClass: 'BOW', variants: { TR: 'HVY', RH: 'GMB' }, sheets: new Set(), bytes: 0 }, textures };
}

afterEach(() => vi.unstubAllGlobals());

/** What a double shows: its visible layers' textures. */
const drawn = (double: HeroView) => double.children.flatMap((c) => ('texture' in c && c.visible ? [c.texture as Texture] : []));

test('the Decoy stands in the gear she wears, the layers she is drawn in, faded as one picture', () => {
  // A browser's canvas, as far as Pixi's filters ask one (Node has none: there the double fades layer by layer).
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const view = new HeroView();
  const { look, textures } = wornIdle();
  view.worn = look;
  const world = castWorld('amazon', [dummy(200, 0)], newPlayer('amazon', view));
  castFor(world, build({}), 2, (w) => void syncPassives(w.player, { dopplezon: 5 }));

  const decoys = world.layer.children.filter((c): c is HeroView => c instanceof HeroView && c !== view);
  expect(decoys).toHaveLength(1);
  expect(drawn(decoys[0])).toHaveLength(2);
  for (const texture of drawn(decoys[0])) expect(textures.has(texture)).toBe(true);
  // Its layers stay solid, each over the next; the double fades whole, so her bow doesn't show through her torso.
  expect(decoys[0].alpha).toBe(1);
  expect(decoys[0].filters?.[0]).toBeInstanceOf(AlphaFilter);
});

test("a re-dress while the Decoy stands dresses it on the next frame, never the layers keepOnly freed", async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  const gear = await import('../src/game/classes/gear.ts');
  const view = new HeroView();
  const before = wornIdle();
  // As Game.ts animateHero left it on the last frame drawn.
  view.worn = before.look;
  const world = castWorld('amazon', [dummy(200, 0)], newPlayer('amazon', view));
  const learned = build({});
  const decoyOf = (w: World) => w.layer.children.find((c): c is HeroView => c instanceof HeroView && c !== view);
  castFor(world, learned, 2.5, (w) => {
    syncPassives(w.player, { dopplezon: 5 });
    return !!decoyOf(w);
  });
  const decoy = decoyOf(world)!;
  expect(decoy).toBeDefined();

  // Her weapon swap between two frames: Game.ts dressHero takes her new look, and keepOnly frees the old one's layers.
  const after = wornIdle();
  const freed = new Set<Texture>();
  vi.mocked(gear.loadHeroLook).mockResolvedValue(after.look);
  vi.mocked(gear.keepOnly).mockImplementation(() => before.textures.forEach((t) => freed.add(t)));
  const game = Object.create(Game.prototype) as Record<string, unknown>;
  Object.assign(game, { kit: kitFor('amazon'), world, lookVersion: 0, equippedOf: () => ({}) });
  await (game.dressHero as () => Promise<void>).call(game);
  expect(freed.size).toBeGreaterThan(0);

  // The next frame's update, the Decoy's tick, comes before render() draws her (animateHero).
  castFor(world, learned, 0.001, (w) => void syncPassives(w.player, { dopplezon: 5 }));
  expect(drawn(decoy)).toHaveLength(2);
  for (const texture of drawn(decoy)) expect(after.textures.has(texture)).toBe(true);
});

// HOR-8066: the screen flickered on a weapon swap with Decoys out. The swap's new look is set between frames, and render() can
// come before the next update (and with the game paused, no update comes at all): the Decoys still drew the freed
// layers, the frame's draw failed (Pixi: "Cannot read properties of null (reading 'addressModeU')") and the screen
// flickered. They're dressed in the new look the moment it's set, before keepOnly frees the old.
test('a re-dress dresses the Decoy at once, with no frame between, as the game paused would have it', async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  const gear = await import('../src/game/classes/gear.ts');
  const view = new HeroView();
  const before = wornIdle();
  view.worn = before.look;
  const world = castWorld('amazon', [dummy(200, 0)], newPlayer('amazon', view));
  const decoyOf = (w: World) => w.layer.children.find((c): c is HeroView => c instanceof HeroView && c !== view);
  castFor(world, build({}), 2.5, (w) => {
    syncPassives(w.player, { dopplezon: 5 });
    return !!decoyOf(w);
  });
  const decoy = decoyOf(world)!;
  expect(drawn(decoy).every((t) => before.textures.has(t))).toBe(true);

  const after = wornIdle();
  // What the Decoy draws as keepOnly frees the old layers: none of them may be among it.
  let drawnAsFreed: Texture[] = [];
  vi.mocked(gear.loadHeroLook).mockResolvedValue(after.look);
  vi.mocked(gear.keepOnly).mockImplementation(() => void (drawnAsFreed = drawn(decoy)));
  const game = Object.create(Game.prototype) as Record<string, unknown>;
  Object.assign(game, { kit: kitFor('amazon'), world, lookVersion: 0, equippedOf: () => ({}) });
  await (game.dressHero as () => Promise<void>).call(game);

  expect(drawnAsFreed).toHaveLength(2);
  for (const texture of drawnAsFreed) expect(after.textures.has(texture)).toBe(true);
  for (const texture of drawn(decoy)) expect(after.textures.has(texture)).toBe(true);
});

test("the Decoy's fade goes with it", () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const view = new HeroView();
  view.worn = wornIdle().look;
  const world = castWorld('amazon', [dummy(200, 0)], newPlayer('amazon', view));
  let fade: AlphaFilter | null = null;
  castFor(world, build({}), 12, (w) => {
    syncPassives(w.player, { dopplezon: 5 });
    const decoy = w.layer.children.find((c): c is HeroView => c instanceof HeroView && c !== view);
    fade ??= (decoy?.filters?.[0] as AlphaFilter | undefined) ?? null;
    // Till its time is up and its double is gone.
    return !!fade && !decoy;
  });
  expect(fade).not.toBeNull();
  expect((fade as unknown as { _destroyed: boolean })._destroyed).toBe(true);
});
