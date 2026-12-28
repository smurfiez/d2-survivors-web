// HOR-2027: D2's yellow "!" over a quest giver in the camp (overlay.txt npcalert, NPCSpeechBalloon.dcc) while she has
// something new to say, till the talk that clears it. Akara's three words of the Search for Cain, Deckard Cain's rewards,
// how the camp draws it and plays its pulse, and the Town part that extracts it (docs/reference/camp.md).
import { existsSync, readFileSync } from 'node:fs';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { handOver, takeMalus } from '../src/game/cainRewards.ts';
import { CAIN } from '../src/game/camp.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { INVENTORY, put, roomFor } from '../src/game/itemGrid.ts';
import { wirtsLeg, type Item } from '../src/game/items.ts';
import type { Save } from '../src/game/meta.ts';
import { questItem, searchItem } from '../src/game/questItems.ts';
import type { QuestId, QuestMark } from '../src/game/quests.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';
import { QUEST_ALERT } from '../tools/extract-town.ts';

// A label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => ({ lit: true }),
}));
const { ALERT_HEIGHT, alertFrame, CampView } = await import('../src/game/campView.ts');
const { akaraRing, giveRings, markAsked, questGivers, translate } = await import('../src/game/cainSearch.ts');

const CLS: ClassName = 'sorceress';

const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 9,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

function carry(save: Save, item: Item, cls: ClassName = CLS) {
  const bag = (save.inventoryByClass[cls] ??= []);
  put(bag, item, roomFor(bag, item, INVENTORY)!);
  return item;
}

/** `cls`'s quests marked, Cain freed. */
function marked(save: Save, marks: Partial<Record<QuestId, QuestMark>>, cls: ClassName = CLS) {
  save.cain ??= { freed: cls };
  Object.assign(((save.cain.quests ??= {})[cls] ??= {}), marks);
}

/** A bag filled so nothing more fits: Wirt's Legs and Potions of Life. */
function fill(save: Save, cls: ClassName = CLS) {
  const bag = (save.inventoryByClass[cls] ??= []);
  for (const make of [wirtsLeg, () => questItem('N4')]) {
    for (let i = 0; i < 40; i++) {
      const item = make();
      const cell = roomFor(bag, item, INVENTORY);
      if (!cell) break;
      put(bag, item, cell);
    }
  }
  expect(roomFor(bag, akaraRing('N1', cls), INVENTORY)).toBeNull();
}

describe('who wears it (cainSearch.ts questGivers)', () => {
  test('Akara, while her ask is still to be heard on the camp’s difficulty; it goes once she’s asked', () => {
    const save = emptySave();
    expect(questGivers(save, CLS)).toEqual(['akara']);
    markAsked(save, CLS);
    expect(questGivers(save, CLS)).toEqual([]);
    // Another class hasn't heard it.
    expect(questGivers(save, 'barbarian')).toEqual(['akara']);
    // A harder difficulty opened, with the quest still open there: she asks again, as D2's quest per difficulty.
    save.unlocked[CLS] = 'nightmare';
    expect(questGivers(save, CLS)).toEqual(['akara']);
    markAsked(save, CLS);
    expect(questGivers(save, CLS)).toEqual([]);
  });

  test('not once the Search for Cain is closed for the class on the camp’s difficulty', () => {
    const save = emptySave();
    marked(save, { N1: 'g' });
    expect(questGivers(save, CLS)).toEqual([]);
  });

  test('Akara, while the hero carries the Scroll of Inifuss; it goes as she translates it into the Key', () => {
    const save = emptySave();
    markAsked(save, CLS);
    carry(save, searchItem('inifuss'));
    expect(questGivers(save, CLS)).toEqual(['akara']);
    expect(translate(save, CLS)).not.toBeNull();
    expect(questGivers(save, CLS)).toEqual([]);
    // The Key carried is no word of hers.
    expect(save.inventoryByClass[CLS]?.length).toBe(1);
  });

  test('Akara, while Cain is freed and her thanks and ring are owed; it goes with the ring', () => {
    const save = emptySave();
    marked(save, { N1: 'o' });
    expect(questGivers(save, CLS)).toEqual(['akara']);
    expect(giveRings(save, CLS).given).toHaveLength(1);
    expect(questGivers(save, CLS)).toEqual([]);
  });

  test('a ring with no room waits with her, and so does the "!"', () => {
    const save = emptySave();
    marked(save, { N1: 'o' });
    fill(save);
    expect(giveRings(save, CLS).waiting).toEqual(['N1']);
    expect(questGivers(save, CLS)).toEqual(['akara']);
  });

  test('Deckard Cain, while he holds a reward; it goes as he hands it over', () => {
    const save = emptySave();
    marked(save, { N1: 'g', N2: 'o' });
    expect(questGivers(save, CLS)).toEqual([CAIN.id]);
    expect(handOver(save, CLS).given).toHaveLength(1);
    // His goes; the Horadric Malus he handed over puts Charsi's up (HOR-2411).
    expect(questGivers(save, CLS)).toEqual(['charsi']);
    // Given, used or read is nothing new.
    marked(save, { N4: 'u', N6: '2' });
    expect(questGivers(save, CLS)).toEqual(['charsi']);
  });

  // HOR-2411: players carried the Malus to Charsi and "nothing happened": D2's Charsi has her "!" once it's found.
  test('Charsi, while the hero carries a Horadric Malus she would take for an Imbue; it goes as she takes it', () => {
    const save = emptySave();
    marked(save, { N1: 'g', N2: 'o' });
    handOver(save, CLS);
    expect(questGivers(save, CLS)).toEqual(['charsi']);
    // Another class's Malus is hers alone.
    expect(questGivers(save, 'barbarian')).toEqual(['akara']);
    expect(takeMalus(save, CLS)).toBe(true);
    expect(questGivers(save, CLS)).toEqual([]);
  });

  test('a reward with no room waits with him, and so does the "!"', () => {
    const save = emptySave();
    marked(save, { N1: 'g', N2: 'o' });
    fill(save);
    expect(handOver(save, CLS).waiting).toEqual(['N2']);
    expect(questGivers(save, CLS)).toEqual([CAIN.id]);
  });

  test('both at once, each the hero’s own: another class’s owed rewards are hers alone', () => {
    const save = emptySave();
    marked(save, { N1: 'o', N3: 'o' });
    expect(questGivers(save, CLS)).toEqual(['akara', CAIN.id]);
    markAsked(save, 'barbarian');
    expect(questGivers(save, 'barbarian')).toEqual([]);
  });
});

describe('its pulse (campView.ts alertFrame)', () => {
  // overlay.txt npcalert: 16 frames at AnimRate 9 (25 × 9 / 16 a second), then LoopWaitTime 7000 on its first frame.
  const fps = (25 * 9) / 16;
  test('plays its 16 frames once, then rests on the first for the wait, and again', () => {
    expect(alertFrame(0, 16, fps, 7)).toBe(0);
    expect(alertFrame(5 / fps + 0.001, 16, fps, 7)).toBe(5);
    expect(alertFrame(15 / fps + 0.001, 16, fps, 7)).toBe(15);
    expect(alertFrame(16 / fps + 3, 16, fps, 7)).toBe(0);
    expect(alertFrame(16 / fps + 7 + 3 / fps + 0.001, 16, fps, 7)).toBe(3);
  });

  test('with no wait, it loops', () => {
    expect(alertFrame(17 / fps + 0.001, 16, fps, 0)).toBe(1);
  });
});

describe('in the camp (campView.ts)', () => {
  const frame = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 40, 80) });
  const anim: Anim = { frames: Array.from({ length: 8 }, () => [frame]), directions: 8, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.9, fps: 10 };
  const bangFrames: Texture[] = Array.from({ length: 16 }, () => new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 41, 38) }));
  const alert = { anim: { frames: [bangFrames], directions: 1, framesPerDirection: 16, anchorX: 11 / 41, anchorY: 106 / 38 }, fps: (25 * 9) / 16, wait: 7, blend: 'add' as const, x: -5, y: -7 };
  const size = 200;
  const map = { width: size, height: size, blocked: new Uint8Array(Math.ceil((size * 5) ** 2 / 8)) };
  const art = (withAlert: boolean) => ({
    manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [], pieces: [], blocked: '', objects: [], npcs: [{ id: 'akara', name: 'Akara', x: 2656, y: 2032, NU: {} }] },
    map,
    grid: map,
    looks: [],
    npcs: new Map([['akara', anim]]),
    animals: new Map(),
    cain: anim,
    alert: withAlert ? alert : null,
  });
  const lay = (withAlert = true) => {
    const layer = new Container();
    return { layer, view: new CampView(art(withAlert) as never, { layer } as unknown as World, undefined, { cain: true }) };
  };
  const bangs = (layer: Container) => layer.children.filter((c) => c instanceof Sprite && bangFrames.includes(c.texture));

  test('over her head where D2 puts the overlay: her feet, overlay.txt’s offset, its own frame’s; blended, over the roofs behind her', () => {
    const { layer, view } = lay();
    view.alerts(['akara']);
    expect(view.alerted).toEqual(['akara']);
    const [bang] = bangs(layer) as Sprite[];
    // Her figure here 72 tall (80 × 0.9): 8 short of the 80 its frames are drawn for.
    expect(bang.position).toMatchObject({ x: 2656 - 5, y: 2032 - 7 + 8 });
    expect(bang.anchor).toMatchObject({ x: 11 / 41, y: 106 / 38 });
    expect(bang.blendMode).toBe('add');
    // Her own depth, lifted as a roof is (campView.ts ROOF_LIFT, 160): her tent's roof never covers it.
    expect(bang.zIndex).toBe(2032 + 160 + 0.5);
  });

  test('as close over a short head as a tall one: down by what her figure stands short of pixHeight (HOR-2097)', () => {
    // End-to-end found Akara's "!" a head over her and Cain's right: their idles stand 67 and 79 over their feet
    // (town.json akara-NU originY, npcs.json cain2-NU), and the "!" sat at the same height over both.
    expect(ALERT_HEIGHT).toBe(80); // monstats2.txt pixHeight, akara's and cain2's alike
    const figure = (top: number): Anim => ({ ...anim, frames: Array.from({ length: 8 }, () => [new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 30, top + 6) })]), anchorY: top / (top + 6) });
    const layer = new Container();
    const view = new CampView({ ...art(true), npcs: new Map([['akara', figure(67)]]), cain: figure(79) } as never, { layer } as unknown as World, undefined, { cain: true });
    view.alerts(['akara', CAIN.id]);
    const [akara, cain] = ['akara', CAIN.id].map((id) => (bangs(layer) as Sprite[]).find((s) => Math.abs(s.x - (view.npc(id)!.x - 5)) < 1)!);
    // The frame's foot over each one's feet, and over each one's head.
    const foot = (bang: Sprite, id: string) => view.npc(id)!.y - (bang.y + (1 - bang.anchor.y) * 38);
    expect(foot(akara, 'akara')).toBeCloseTo(68 + 7 - 13);
    expect(foot(cain, CAIN.id)).toBeCloseTo(68 + 7 - 1);
    expect(foot(akara, 'akara') - 67).toBeCloseTo(foot(cain, CAIN.id) - 79);
  });

  test('Cain’s over his, and each goes when it’s no longer given', () => {
    const { layer, view } = lay();
    view.alerts(['akara', CAIN.id]);
    expect(bangs(layer)).toHaveLength(2);
    expect((bangs(layer) as Sprite[]).map((s) => s.x)).toContain(CAIN.x - 5);
    view.alerts([CAIN.id]);
    expect(view.alerted).toEqual([CAIN.id]);
    expect(bangs(layer)).toHaveLength(1);
    view.alerts([]);
    expect(bangs(layer)).toHaveLength(0);
  });

  test('pulses as the camp plays, and the same call each frame keeps the one it has', () => {
    const { layer, view } = lay();
    view.alerts(['akara']);
    const [bang] = bangs(layer) as Sprite[];
    view.update({ x: 0, y: 0 }, 5 / alert.fps + 0.001, null);
    expect(bang.texture).toBe(bangFrames[5]);
    view.alerts(['akara']);
    expect(bangs(layer)).toEqual([bang]);
  });

  test('nobody who isn’t standing here, and nothing without the art (a Town part from before it)', () => {
    const { layer, view } = lay(false);
    view.alerts(['akara']);
    expect(view.alerted).toEqual([]);
    const other = lay();
    other.view.alerts(['kashya']);
    expect(other.view.alerted).toEqual([]);
    expect(bangs(layer)).toHaveLength(0);
  });

  test('it goes with the camp', () => {
    const { layer, view } = lay();
    view.alerts(['akara']);
    const [bang] = bangs(layer) as Sprite[];
    view.remove();
    expect(bang.destroyed).toBe(true);
  });
});

describe('Game.ts', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  test('the camp asks who wears it every frame, for the hero played, before it plays the frame', () => {
    const at = game.indexOf('view.alerts(questGivers(this.save, this.kit.id));');
    expect(at).toBeGreaterThan(0);
    expect(game.indexOf('view.update(player, dt, pointed);', at)).toBeGreaterThan(at);
  });
});

describe('the Town part (tools/extract-town.ts)', () => {
  test('D2’s own overlay, overlay.txt’s npcalert, placed by Akara’s OverlayHeight', () => {
    expect(QUEST_ALERT).toEqual({ overlay: 'npcalert', height: 'akara' });
  });

  const TOWN = 'public/d2/town.json';
  const town = existsSync(TOWN) ? JSON.parse(readFileSync(TOWN, 'utf8')) : null;
  test.skipIf(!town?.questAlert)('town.json’s questAlert: NPCSpeechBalloon.dcc’s 16 frames, its rate, wait, blend and offset', () => {
    expect(town.questAlert).toMatchObject({ file: 'town/npcalert.png', directions: 1, framesPerDirection: 16, fps: 14.0625, wait: 7, blend: 'add', x: -5, y: -7 });
    // Over her head: the DCC's frames sit above the feet it's anchored at.
    expect(town.questAlert.originY).toBeGreaterThan(town.questAlert.frameHeight);
  });
});
