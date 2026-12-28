// D2's automap (HOR-336): what the hero has seen is noted by floor tile and drawn as the edge of the explored ground;
// chests, rare and unique gear, champions, uniques and bosses get marks in D2's colours, as do shrines and the red
// portals, and nothing else does; Tab toggles it, and it notes what's seen at a few updates a second, not every frame.
import { GLYPHS } from '../src/game/mapGlyphs.ts';
import { Container, Graphics } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import {
  Automap,
  chunkBounds,
  CHUNK,
  COLORS,
  enemyMark,
  Explored,
  MAP_EVERY,
  MAP_SCALE,
  MARK_STYLE,
  marksIn,
  pickupMark,
  PULSE,
  pulseAlpha,
  tileOf,
  type AutomapMemory,
  type AutomapMode,
  type AutomapScene,
} from '../src/game/automap.ts';
import type { Item, ItemRarity } from '../src/game/items.ts';
import { KEY_CODES, ORGAN_CODES, pandemoniumItem } from '../src/game/pandemonium.ts';
import type { Enemy, EnemyRank, Pickup, World } from '../src/game/types.ts';

const tileCentre = (tx: number, ty: number) => ({ x: (tx - ty) * 80, y: (tx + ty) * 40 });

describe('explored ground', () => {
  test('a point lies on the tile whose diamond holds it', () => {
    expect(tileOf(0, 0)).toEqual({ tx: 0, ty: 0 });
    for (const [tx, ty] of [
      [3, -2],
      [-5, 7],
      [10, 10],
    ]) {
      const { x, y } = tileCentre(tx, ty);
      // Just inside each corner of its diamond.
      for (const [dx, dy] of [
        [0, -39],
        [79, 0],
        [0, 39],
        [-79, 0],
      ])
        expect(tileOf(x + dx, y + dy)).toEqual({ tx, ty });
      // Just past its right corner is the next tile down and right or up and right.
      expect(tileOf(x + 81, y + 1)).toEqual({ tx: tx + 1, ty });
      expect(tileOf(x + 81, y - 1)).toEqual({ tx, ty: ty - 1 });
    }
  });

  test('what the view has held is seen, once, and stays seen', () => {
    const explored = new Explored();
    // A view 800 × 600 round the start: about 75 tiles of 6400 square units each.
    const added = explored.see(-400, -300, 400, 300);
    expect(added).toBe(explored.size);
    expect(added).toBeGreaterThan(70);
    expect(explored.has(0, 0)).toBe(true);
    const { tx, ty } = tileOf(380, 280);
    expect(explored.has(tx, ty)).toBe(true);
    expect(explored.has(20, 20)).toBe(false);
    // Seeing it again adds nothing.
    expect(explored.see(-400, -300, 400, 300)).toBe(0);
    // Walking right sees only the new strip.
    const more = explored.see(-300, -300, 500, 300);
    expect(more).toBeGreaterThan(0);
    expect(more).toBeLessThan(added / 4);
  });

  test("a chunk's lines are its explored tiles' sides facing unseen ground", () => {
    const explored = new Explored();
    // One tile alone: its four sides.
    explored.see(-1, -1, 1, 1);
    expect(explored.size).toBe(1);
    const one = explored.lines(0, 0).ground;
    expect(one.length).toBe(16);
    // Its diamond's corners, each side once.
    const corners = new Set<string>();
    for (let i = 0; i < one.length; i += 2) corners.add(`${one[i]},${one[i + 1]}`);
    expect(corners).toEqual(new Set(['0,-40', '80,0', '0,40', '-80,0']));
    // Its neighbour down and right seen too: the side between them goes, each keeps three.
    explored.see(79, 39, 81, 41);
    expect(explored.has(1, 0)).toBe(true);
    expect(explored.lines(0, 0).ground.length).toBe(6 * 4);
  });

  test('only the chunks a change touches are drawn again', () => {
    const explored = new Explored();
    explored.see(-1, -1, 1, 1);
    const dirty = explored.takeDirty();
    // Tile (0, 0)'s chunk, and its up and left neighbours' (whose sides with it may change).
    expect(dirty).toContainEqual([0, 0]);
    expect(dirty).toContainEqual([0, -1]);
    expect(dirty).toContainEqual([-1, 0]);
    expect(dirty.length).toBe(3);
    expect(explored.takeDirty()).toEqual([]);
    // A tile in the middle of a far chunk dirties that one only.
    const middle = tileCentre(CHUNK * 3 + CHUNK / 2, CHUNK * 2 + CHUNK / 2);
    explored.see(middle.x - 1, middle.y - 1, middle.x + 1, middle.y + 1);
    expect(explored.takeDirty()).toEqual([[3, 2]]);
  });

  test("a chunk's bounds hold all its tiles", () => {
    const b = chunkBounds(2, -1);
    for (const [tx, ty] of [
      [2 * CHUNK, -CHUNK],
      [3 * CHUNK - 1, -1],
      [2 * CHUNK, -1],
      [3 * CHUNK - 1, -CHUNK],
    ]) {
      const { x, y } = tileCentre(tx, ty);
      expect(x - 80).toBeGreaterThanOrEqual(b.x0);
      expect(x + 80).toBeLessThanOrEqual(b.x1);
      expect(y - 40).toBeGreaterThanOrEqual(b.y0);
      expect(y + 40).toBeLessThanOrEqual(b.y1);
    }
  });

  test("scenery is drawn once its tile is seen; a room's walls by their outline", () => {
    const explored = new Explored();
    const wallAt = tileCentre(2, 0);
    explored.addLandmarks([
      { x: 30, y: 10, block: 20, wall: false },
      { x: 30, y: 10, block: 20, wall: false },
      { ...wallAt, block: 0, wall: true },
      // Not blocking, not a wall: not drawn.
      { x: -30, y: 0, block: 0, wall: false },
    ]);
    expect(explored.lines(0, 0).props).toEqual([]);
    explored.see(-400, -300, 500, 300);
    const { props, walls } = explored.lines(0, 0);
    expect(props).toEqual([{ x: 30, y: 10, r: 20 }]);
    // The wall tile's four sides, its neighbours being open ground.
    expect(walls.length).toBe(16);
  });
});

function pickup(kind: Pickup['kind'], rarity?: ItemRarity, dead = false): Pickup {
  const item = rarity ? ({ rarity } as Item) : null;
  return { kind, x: 10, y: 20, value: 0, magnet: false, dead, sprite: null!, flippy: null, item, label: null, labelY: 0, dropped: false, discarded: false };
}

function enemy(rank: EnemyRank, o: Partial<Enemy> = {}): Enemy {
  return { rank, x: 5, y: 5, dead: false, ...o } as Enemy;
}

describe('marks', () => {
  test("the uber keys and organs on the floor get the Codex's red diamond (HOR-6538), as their names are the Codex's red", () => {
    for (const code of [...KEY_CODES, ...ORGAN_CODES]) {
      const p = { ...pickup('item'), item: pandemoniumItem(code, `id-${code}`) };
      expect(pickupMark(p), code).toBe('codexItem');
      // Taken (walked onto): gone from the map; hidden by the LOOT FILTER, as any item.
      expect(pickupMark({ ...p, dead: true }), code).toBeNull();
      expect(pickupMark({ ...p, loot: 'hide' }), code).toBeNull();
    }
    expect(MARK_STYLE.codexItem).toEqual({ color: COLORS.red, glyph: 'key' });
  });

  test('chests, rare and unique gear are marked; plain and magic gear, gold, potions and gems are not', () => {
    expect(pickupMark(pickup('chest'))).toBe('chest');
    expect(pickupMark(pickup('item', 'unique'))).toBe('uniqueItem');
    expect(pickupMark(pickup('item', 'rare'))).toBe('rareItem');
    expect(pickupMark(pickup('item', 'magic'))).toBeNull();
    expect(pickupMark(pickup('item', 'normal'))).toBeNull();
    for (const kind of ['gold', 'potion', 'rejuvenation', 'scroll', 'xp'] as const) expect(pickupMark(pickup(kind))).toBeNull();
    // Taken: gone from the map.
    expect(pickupMark(pickup('item', 'unique', true))).toBeNull();
    expect(pickupMark(pickup('chest', undefined, true))).toBeNull();
  });

  test("an essence, Charsi's or Larzuk's, gets the map's one flame, in red (HOR-6656)", () => {
    expect(pickupMark({ ...pickup('item', 'normal'), item: { rarity: 'normal', type: 'essence' } as Item })).toBe('essenceItem');
    expect(MARK_STYLE.essenceItem).toEqual({ color: COLORS.red, glyph: 'flame' });
    expect(Object.entries(MARK_STYLE).filter(([, style]) => style.glyph === 'flame').map(([kind]) => kind)).toEqual(['essenceItem']);
    expect(pickupMark({ ...pickup('item', 'normal', true), item: { rarity: 'normal', type: 'essence' } as Item })).toBeNull();
  });

  test('what the LOOT FILTER hides gets no mark; what it sells, still on the floor, keeps its own (HOR-3335)', () => {
    for (const rarity of ['unique', 'set', 'rare'] as const) {
      expect(pickupMark({ ...pickup('item', rarity), loot: 'hide' })).toBeNull();
      expect(pickupMark({ ...pickup('item', rarity), loot: 'sell' })).toBe(pickupMark(pickup('item', rarity)));
    }
    expect(pickupMark({ ...pickup('item', 'set'), loot: 'sell' })).toBe('setItem');
  });

  test('champions, uniques and the act boss are marked; ordinary monsters, props and summons are not', () => {
    expect(enemyMark(enemy('champion'))).toBe('champion');
    expect(enemyMark(enemy('boss'))).toBe('unique');
    expect(enemyMark(enemy('actBoss'))).toBe('boss');
    expect(enemyMark(enemy('normal'))).toBeNull();
    expect(enemyMark(enemy('breakable'))).toBeNull();
    expect(enemyMark(enemy('boss', { summoned: true }))).toBeNull();
    expect(enemyMark(enemy('champion', { dead: true }))).toBeNull();
  });

  test('the treasure thief has a mark of his own, a gold loot bag (HOR-2552)', () => {
    expect(enemyMark(enemy('champion', { thief: true }))).toBe('thief');
    expect(enemyMark(enemy('champion', { thief: true, dead: true }))).toBeNull();
    expect(MARK_STYLE.thief).toEqual({ color: COLORS.unique, glyph: 'lootBag' });
  });

  test("Baal's clone gets the real Baal's mark; his tentacles and other summons get none (HOR-1116)", () => {
    // As enemies.ts casts Vile Effigy: a 'boss' rank summon that vanishes in baalclonedeath.
    const clone = enemy('boss', { summoned: true, vanish: 'baalclonedeath' });
    expect(enemyMark(clone)).toBe(enemyMark(enemy('actBoss')));
    expect(enemyMark(clone)).toBe('boss');
    expect(enemyMark({ ...clone, dead: true })).toBeNull();
    // A Festering Appendage: a 'boss' rank summon that leaves no vanishing.
    expect(enemyMark(enemy('boss', { summoned: true }))).toBeNull();
    expect(enemyMark(enemy('normal', { summoned: true }))).toBeNull();
  });

  test("Uber Tristram's Prime Evils get the act boss's mark, the same as Uber Baal's clones (HOR-8410)", () => {
    // As uberTristram.ts spawns them: super uniques of 'boss' rank, flagged `prime`.
    const prime = enemy('boss', { prime: true });
    const clone = enemy('boss', { summoned: true, vanish: 'baalclonedeath' });
    expect(enemyMark(prime)).toBe('boss');
    expect(enemyMark(prime)).toBe(enemyMark(clone));
    expect(enemyMark({ ...prime, dead: true })).toBeNull();
    // Other super uniques keep a unique's mark.
    expect(enemyMark(enemy('boss'))).toBe('unique');
  });

  // HOR-3189 (Discord, 7 votes): a charm dropped mid-kite, most of them magic, had no mark and was lost off screen.
  test('a charm on the floor is marked: an orange carved tablet (HOR-3574, HOR-7273), a unique charm keeping the unique glint', () => {
    const charm = (rarity: ItemRarity, dead = false): Pickup => ({ ...pickup('item', undefined, dead), item: { rarity, type: 'charm' } as Item });
    expect(pickupMark(charm('magic'))).toBe('charmItem');
    expect(pickupMark(charm('normal'))).toBe('charmItem');
    expect(pickupMark(charm('unique'))).toBe('uniqueItem');
    expect(pickupMark(charm('magic', true))).toBeNull();
    expect(MARK_STYLE.charmItem).toEqual({ color: COLORS.orange, glyph: 'charm' });
  });

  // HOR-6174 (Discord, 5 votes): a magic jewel had no mark and was as easy to miss as charms were.
  test('a jewel on the floor is marked, magic or rare: a blue cut gem', () => {
    const jewel = (rarity: ItemRarity, dead = false): Pickup => ({ ...pickup('item', undefined, dead), item: { rarity, type: 'jewel' } as Item });
    expect(pickupMark(jewel('magic'))).toBe('jewelItem');
    expect(pickupMark(jewel('rare'))).toBe('jewelItem');
    expect(pickupMark(jewel('magic', true))).toBeNull();
    expect(pickupMark({ ...jewel('magic'), loot: 'hide' })).toBeNull();
    expect(MARK_STYLE.jewelItem).toEqual({ color: COLORS.magic, glyph: 'jewel' });
  });

  test("each in D2's colour", () => {
    expect(MARK_STYLE.uniqueItem.color).toBe(COLORS.unique);
    expect(COLORS.unique).toBe(0xc7b377);
    expect(MARK_STYLE.rareItem.color).toBe(COLORS.rare);
    expect(COLORS.rare).toBe(0xffff64);
    expect(MARK_STYLE.champion.color).toBe(COLORS.magic);
    expect(MARK_STYLE.unique.color).toBe(COLORS.unique);
    expect(MARK_STYLE.boss.color).toBe(COLORS.red);
    expect(MARK_STYLE.portal.color).toBe(COLORS.red);
  });

  // HOR-7273 (the owner, 9 Nov: "shapes should mean something"): the picture says what a mark is, its colour which kind.
  test('one picture for each kind of thing: skulls for monsters, glints for gear, its own for each special item and place', () => {
    const glyphOf = (kinds: (keyof typeof MARK_STYLE)[]) => new Set(kinds.map((kind) => MARK_STYLE[kind].glyph));
    expect([...glyphOf(['champion', 'unique'])]).toEqual(['skull']);
    expect(MARK_STYLE.boss.glyph).toBe('bossSkull');
    expect([...glyphOf(['uniqueItem', 'newUniqueItem', 'setItem'])]).toEqual(['glint']);
    expect([...glyphOf(['rareItem', 'keptItem'])]).toEqual(['smallGlint']);
    // Each special item and place has a picture no other kind has.
    // Chests share theirs, the Siege's golden one in gold (HOR-8746).
    expect([...glyphOf(['chest', 'boonChest'])]).toEqual(['chest']);
    for (const kind of ['thief', 'charmItem', 'jewelItem', 'essenceItem', 'codexItem', 'shrine', 'portal', 'quest'] as const) {
      const others = Object.entries(MARK_STYLE).filter(([other, style]) => other !== kind && style.glyph === MARK_STYLE[kind].glyph);
      expect(others.map(([other]) => other), kind).toEqual([]);
    }
    // Within a picture, the colour tells the kinds apart.
    const seen = new Set(Object.values(MARK_STYLE).map((style) => `${style.glyph} ${style.color}`));
    expect(seen.size).toBe(Object.keys(MARK_STYLE).length);
    // Every glyph a mark names is drawn, and the map uses every glyph.
    expect(new Set(Object.values(MARK_STYLE).map((style) => style.glyph))).toEqual(new Set(Object.keys(GLYPHS)));
  });

  test('only unique and uncollected gear and the boss breathe (HOR-2530, HOR-6408, HOR-7273)', () => {
    const pulsing = Object.entries(MARK_STYLE).filter(([, style]) => style.pulse).map(([kind]) => kind);
    expect(pulsing.sort()).toEqual(['boss', 'newUniqueItem', 'uniqueItem']);
  });

  test("HOR-6408: a unique or set item the Uniques tab lacks is a purple glint, apart from a twin's gold one", () => {
    const lacking = (rarity: ItemRarity) => ({ ...pickup('item', rarity), missing: true });
    expect(pickupMark(lacking('unique'))).toBe('newUniqueItem');
    expect(pickupMark(lacking('set'))).toBe('newUniqueItem');
    // A runeword on a kind of base the tab lacks (HOR-6356), as its floor name is marked.
    expect(pickupMark(lacking('runeword'))).toBe('newUniqueItem');
    expect(pickupMark(pickup('item', 'runeword'))).toBe('uniqueItem');
    expect(pickupMark(pickup('item', 'unique'))).toBe('uniqueItem');
    expect(pickupMark(pickup('item', 'set'))).toBe('setItem');
    expect(MARK_STYLE.newUniqueItem).toEqual({ color: COLORS.purple, glyph: 'glint', pulse: true });
    // Hidden by the filter or taken, gone as any.
    expect(pickupMark({ ...lacking('unique'), loot: 'hide' })).toBeNull();
    expect(pickupMark({ ...lacking('unique'), dead: true })).toBeNull();
  });

  test('HOR-6408: gear a LOOT FILTER line at KEEP names gets a small blue glint where it had none; other marks stand', () => {
    expect(pickupMark({ ...pickup('item', 'magic'), keep: true })).toBe('keptItem');
    expect(pickupMark({ ...pickup('item', 'magic') })).toBeNull();
    expect(pickupMark({ ...pickup('item', 'rare'), keep: true })).toBe('rareItem');
    expect(MARK_STYLE.keptItem).toEqual({ color: COLORS.magic, glyph: 'smallGlint' });
  });

  test("the Worldstone shard never has a mark on the map (the owner, 8 Nov): no kind of mark is the shard's", () => {
    expect(Object.keys(MARK_STYLE).some((kind) => /shard/i.test(kind))).toBe(false);
  });

  test('a pulse breathes slowly between PULSE.low and full', () => {
    expect(pulseAlpha(0)).toBeCloseTo(1);
    expect(pulseAlpha((PULSE.period / 2) * 1000)).toBeCloseTo(PULSE.low);
    expect(pulseAlpha(PULSE.period * 1000)).toBeCloseTo(1);
    for (let t = 0; t < 5000; t += 37) {
      expect(pulseAlpha(t)).toBeGreaterThanOrEqual(PULSE.low - 1e-9);
      expect(pulseAlpha(t)).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(PULSE.period).toBeGreaterThanOrEqual(1);
  });

  test('only what lies on the map on the screen', () => {
    const world = {
      pickups: [pickup('chest'), { ...pickup('item', 'rare'), x: 5000 }],
      enemies: [enemy('actBoss'), enemy('normal')],
    } as unknown as World;
    const scene: AutomapScene = { world, shrines: [{ x: 0, y: 0 }, { x: -9000, y: 0 }], portals: [{ x: 50, y: 50 }] };
    const marks = marksIn(scene, -1000, -1000, 1000, 1000);
    expect(marks.map((m) => m.kind).sort()).toEqual(['boss', 'chest', 'portal', 'shrine']);
  });
});

function testWorld(): World {
  return {
    act: 0,
    player: { x: 0, y: 0 },
    view: { halfW: 400, halfH: 300 },
    pickups: [pickup('chest')],
    enemies: [enemy('champion')],
  } as unknown as World;
}

describe('the overlay', () => {
  test('Tab cycles the overlay, the corner map and off, as LoD\'s does; closed, it still notes what the hero sees', () => {
    const map = new Automap(null);
    const world = testWorld();
    const scene: AutomapScene = { world, shrines: [], portals: [] };
    map.render(scene, 1280, 800, 1.6, true, 0);
    expect(map.view.visible).toBe(false);
    expect(map.seen).toBeGreaterThan(0);
    expect(map.toggle()).toBe('overlay');
    expect(map.open).toBe(true);
    map.render(scene, 1280, 800, 1.6, true, 1);
    expect(map.view.visible).toBe(true);
    // Hidden off a run (the menus, town, between acts), shown again back in it.
    map.render(scene, 1280, 800, 1.6, false, 2);
    expect(map.view.visible).toBe(false);
    map.render(scene, 1280, 800, 1.6, true, 3);
    expect(map.view.visible).toBe(true);
    expect(map.toggle()).toBe('corner');
    map.render(scene, 1280, 800, 1.6, true, 4);
    expect(map.view.visible).toBe(true);
    expect(map.toggle()).toBe('off');
    expect(map.open).toBe(false);
    map.render(scene, 1280, 800, 1.6, true, 5);
    expect(map.view.visible).toBe(false);
  });

  // HOR-7971: "Automap boundary incorrect/reset with unknown reason ... items are out of the discovered map area." Into
  // Tristram or the Cow Level and back, the act's map started over, while its floor loot lay where it fell again
  // (HOR-4733). The act's map is kept through the trip now, as D2 keeps a level's; a new run's still starts blank.
  test("the act's map is hers again back from Tristram or the Cow Level", () => {
    const map = new Automap(null);
    const world = testWorld() as World & { tristram?: boolean; farm?: boolean };
    const scene: AutomapScene = { world, shrines: [], portals: [] };
    let now = 0;
    const walk = (x: number) => {
      world.player.x = x;
      map.render(scene, 1280, 800, 1.6, true, (now += 1000));
    };
    for (let x = 0; x <= 4000; x += 400) walk(x);
    const act = map.seen;
    expect(act).toBeGreaterThan(0);
    for (const side of ['tristram', 'farm'] as const) {
      world.farm = true;
      if (side === 'tristram') world.tristram = true;
      walk(0);
      // Tristram's own map, from nothing.
      expect(map.seen).toBeLessThan(act);
      delete world.farm;
      delete world.tristram;
      walk(4000);
      expect(map.seen).toBe(act);
    }
    // A new run (a new world) starts its map blank.
    const next = { ...world } as World;
    map.render({ world: next, shrines: [], portals: [] }, 1280, 800, 1.6, true, (now += 1000));
    expect(map.seen).toBeLessThan(act);
  });

  // HOR-2407: "auto map always on": it opened off at every page load. The mode is kept now, as D2R keeps its minimap's.
  test('its mode is kept from run to run and page to page: a new map opens as the last was left', () => {
    let kept: AutomapMode | null = null;
    const memory: AutomapMemory = { read: () => kept, write: (mode) => (kept = mode) };
    expect(new Automap(null, undefined, memory).mode).toBe('off');
    const map = new Automap(null, undefined, memory);
    map.toggle();
    map.toggle();
    expect(kept).toBe('corner');
    // The next page's.
    const next = new Automap(null, undefined, memory);
    expect(next.mode).toBe('corner');
    next.render({ world: testWorld(), shrines: [], portals: [] }, 1280, 800, 1.6, true, 0);
    expect(next.view.visible).toBe(true);
    expect(next.toggle()).toBe('off');
    expect(new Automap(null, undefined, memory).open).toBe(false);
  });

  test('the hero sits in the middle of the screen, the map under her', () => {
    const map = new Automap(null);
    const world = testWorld();
    world.player.x = 800;
    world.player.y = -400;
    map.toggle();
    map.render({ world, shrines: [], portals: [] }, 1000, 600, 2, true, 0);
    const [ground, hero] = map.view.children as [Container, Graphics];
    expect(hero.position).toMatchObject({ x: 500, y: 300 });
    // The hero's world point lands on the screen's middle.
    expect(ground.scale.x).toBe(2);
    expect(ground.position.x + 800 * MAP_SCALE * ground.scale.x).toBeCloseTo(500, 0);
    expect(ground.position.y - 400 * MAP_SCALE * ground.scale.y).toBeCloseTo(300, 0);
  });

  test('it updates a few times a second, not every frame', () => {
    const map = new Automap(null);
    const world = testWorld();
    const scene: AutomapScene = { world, shrines: [], portals: [] };
    map.render(scene, 1280, 800, 1.6, true, 0);
    const first = map.seen;
    world.player.x += 2000;
    // A frame later: nothing new noted yet.
    map.render(scene, 1280, 800, 1.6, true, 16);
    expect(map.seen).toBe(first);
    map.render(scene, 1280, 800, 1.6, true, MAP_EVERY * 1000 + 1);
    expect(map.seen).toBeGreaterThan(first);
  });

  test('unique gear draws over the other marks, breathing every frame; a rare stays with the others (HOR-2530)', () => {
    const map = new Automap(null);
    const world = testWorld();
    world.pickups = [pickup('item', 'rare'), pickup('item', 'unique')];
    const scene: AutomapScene = { world, shrines: [], portals: [] };
    map.toggle();
    map.render(scene, 1280, 800, 1.6, true, 0);
    const [, , marks, glints] = (map.view.children[0] as Container).children as Graphics[];
    expect(marks.context.instructions.length).toBeGreaterThan(0);
    expect(glints.context.instructions.length).toBeGreaterThan(0);
    expect(glints.alpha).toBeCloseTo(1);
    // A frame between updates still breathes.
    map.render(scene, 1280, 800, 1.6, true, (PULSE.period / 2) * 1000);
    expect(glints.alpha).toBeCloseTo(PULSE.low);
    // Picked up: gone at the next update.
    world.pickups[1].dead = true;
    map.render(scene, 1280, 800, 1.6, true, PULSE.period * 1000);
    expect(glints.context.instructions.length).toBe(0);
    expect(marks.context.instructions.length).toBeGreaterThan(0);
  });

  test('a new act starts a new map', () => {
    const map = new Automap(null);
    const world = testWorld();
    const scene: AutomapScene = { world, shrines: [], portals: [] };
    map.render(scene, 1280, 800, 1.6, true, 0);
    world.player.x = 3000;
    map.render(scene, 1280, 800, 1.6, true, 1000);
    const both = map.seen;
    world.act = 1;
    map.render(scene, 1280, 800, 1.6, true, 2000);
    expect(map.seen).toBeLessThan(both);
    expect(map.seen).toBeGreaterThan(0);
  });
});
