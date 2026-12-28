// Cain's quests 3/8 (HOR-1635): Deckard Cain in the Rogue Encampment, once the save says he's free (design §2). His
// spot by hand, clear of the heroes' ring and of where the hero comes in; his name lit under the pointer; his role,
// whose talk hands over the rewards he holds and opens the Quest Log; the pad's interact and a tap reach him as the
// camp's other people (docs/reference/camp.md).
import { existsSync, readFileSync } from 'node:fs';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { floorDistance } from '../src/game/actPortal.ts';
import { arrivalSpot, CAIN, CAMP_ROLES, closeWaysOut, decodeBlocked, heroSpots, inTalkReach, nearestSpot, NPC_ROOM, voiceOf, walkable, type CampGrid } from '../src/game/camp.ts';
import ko from '../src/game/lang/ko.json';
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';
import { VOICES } from '../tools/extract-town.ts';
import { CAIN as CAIN_UNIT } from '../tools/extract-units.ts';

// A label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
// And D2's light under the cursor a filter, which needs a page.
const LIT = { lit: true };
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => LIT,
}));
const { CampView } = await import('../src/game/campView.ts');

const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

/** The body of Game.ts's method `name`. */
function method(name: string) {
  const start = Math.max(game.indexOf(`\n  private ${name}(`), game.indexOf(`\n  private async ${name}(`));
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

describe('who he is', () => {
  test('monstats.txt’s cain2, the Units part’s, named as D2 names him (DeckardCain), with his Korean', () => {
    expect(CAIN.id).toBe(CAIN_UNIT.id);
    expect(CAIN.name).toBe('Deckard Cain');
    expect((ko as Record<string, string>)['Deckard Cain']).toBeTruthy();
  });

  test('his role is the quests’, and his voice the Town part’s: his greeting and "Stay a while and listen"', () => {
    expect(CAMP_ROLES[CAIN.id]).toBe('quests');
    expect(voiceOf(CAIN.id)).toBe('cain');
    expect(VOICES['cain.greeting']).toBe('cain_greeting_1');
    expect(VOICES['cain.listen']).toBe('cain_greeting_inactive_2');
  });
});

describe('in the camp (campView.ts)', () => {
  const frame = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 40, 80) });
  const anim: Anim = { frames: Array.from({ length: 8 }, () => [frame]), directions: 8, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.9, fps: 10 };
  const size = 200;
  const map: CampGrid = { width: size, height: size, blocked: new Uint8Array(Math.ceil((size * 5) ** 2 / 8)) };
  const art = {
    manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [], pieces: [], blocked: '', objects: [], npcs: [{ id: 'akara', name: 'Akara', x: 2656, y: 2032, NU: {} }] },
    map,
    grid: map,
    looks: [],
    npcs: new Map([['akara', anim]]),
    animals: new Map(),
    cain: anim,
  };
  const lay = (cain: boolean) => new CampView(art as never, { layer: new Container() } as unknown as World, undefined, { cain });

  test('not there before the save says he’s free', () => {
    const view = lay(false);
    expect(view.npc(CAIN.id)).toBeNull();
    expect(view.spots().map((s) => s.id)).toEqual(['akara']);
    expect(view.spotAt(CAIN.x, CAIN.y - 40)).toBeNull();
  });

  test('once free he stands at his spot, in the way as the others are, and a click or the pad reaches him', () => {
    const view = lay(true);
    const cain = view.npc(CAIN.id)!;
    expect(cain).toMatchObject({ id: CAIN.id, name: 'Deckard Cain', x: CAIN.x, y: CAIN.y });
    expect(view.obstacles).toContainEqual({ x: CAIN.x, y: CAIN.y, room: NPC_ROOM });
    expect(view.spotAt(CAIN.x, CAIN.y - 40)).toBe(cain);
    expect(view.spots().map((s) => s.id)).toEqual(['akara', CAIN.id]);
    // The pad's interact goes to the nearest, him from beside him.
    expect(nearestSpot({ x: CAIN.x + 48, y: CAIN.y + 24 }, view.spots())?.id).toBe(CAIN.id);
    expect(inTalkReach(48 / 2, 24 / 2)).toBe(true);
  });

  test('lit and named under the pointer, as D2 lights the person under the cursor', () => {
    const view = lay(true);
    const cain = view.npc(CAIN.id)!;
    view.update({ x: CAIN.x + 300, y: CAIN.y }, 0.016, { x: CAIN.x, y: CAIN.y - 40 });
    expect(cain.sprite.filters).toEqual([LIT]);
    expect(cain.label?.visible).toBe(true);
    view.update({ x: CAIN.x + 300, y: CAIN.y }, 0.016, { x: CAIN.x + 400, y: CAIN.y });
    expect(cain.sprite.filters).toBeNull();
    expect(cain.label?.visible).toBe(false);
  });
});

// The real camp's map, where the checkout has the Town part (not a cloud session's).
const TOWN = 'public/d2/town.json';
// A skipped describe's body still runs, so it reads the map only when there is one.
describe.skipIf(!existsSync(TOWN))('his spot in the Rogue Encampment', () => {
  if (!existsSync(TOWN)) return;
  const town = JSON.parse(new TextDecoder().decode(readFileSync(TOWN)));
  const grid = closeWaysOut({ width: town.width, height: town.height, blocked: decodeBlocked(town.blocked) }, town.file);
  const people = (town.npcs as { x: number; y: number }[]).map((n) => ({ x: n.x, y: n.y, room: NPC_ROOM }));
  const fire = town.objects.find((o: { kind: string }) => o.kind === 'bonfire');
  const waypoint = town.objects.find((o: { kind: string }) => o.kind === 'waypoint');
  const away = (a: { x: number; y: number }) => floorDistance(CAIN.x - a.x, CAIN.y - a.y);

  test('on the floor, with room round him to walk up', () => {
    expect(walkable(grid, CAIN.x, CAIN.y, people)).toBe(true);
    const near = [0, 1, 2, 3].map((i) => ({ x: CAIN.x + [48, -48, 0, 0][i], y: CAIN.y + [0, 0, 24, -24][i] }));
    expect(near.some((at) => walkable(grid, at.x, at.y, people))).toBe(true);
  });

  test('clear of the heroes’ ring round the bonfire, of where the hero comes in and of the camp’s people', () => {
    // The ring as it stands with him in the way too.
    const ring = heroSpots(grid, fire, 7, [...people, { x: CAIN.x, y: CAIN.y, room: NPC_ROOM }]);
    expect(Math.min(...ring.map(away))).toBeGreaterThanOrEqual(4);
    expect(away(arrivalSpot(grid, waypoint))).toBeGreaterThanOrEqual(6);
    expect(Math.min(...people.map(away))).toBeGreaterThanOrEqual(4);
    // Nearer the bonfire than the waypoint: where D2's camp keeps him, in its middle.
    expect(away(fire)).toBeLessThan(away(waypoint));
  });
});

// HOR-8030: a click on him walked her to the point clicked. On his chest, 40 above his feet on the screen, that point is
// 3.5 subtiles off them across the floor, past TALK_REACH: walking up from behind him she stopped there, and only a way
// that passed his feet near enough talked (a player's four tries). A click on any of the camp's people walks to the feet,
// as the pad's interact does and the Dark Wanderer's did (HOR-3538).
describe('a click on him', () => {
  test('on his chest is out of talk reach of his feet, so the walk goes to his feet', () => {
    expect(inTalkReach(0, -40)).toBe(false);
    expect(floorDistance(0, -40)).toBeGreaterThan(3);
    const input = game.slice(game.indexOf('this.clickCamp(at.x, at.y);'), game.indexOf('this.world.reaching = item;'));
    expect(input).toContain('const spot = talkTo ? this.camp?.view.spots().find((s) => s.id === talkTo) : undefined;');
    expect(input).toContain('this.campGoal = spot ? { x: spot.x, y: spot.y } : null;');
    expect(game).toMatch(/: this\.campGoal\s*\?\s*\{ \.\.\.this\.campGoal \}/);
  });

  // HOR-8451: the walk to his feet outlived the camp. A click on Charsi before a run, then in the run a press skipped
  // under a held key and the button held: the page walked toward her spot, the replay (never in the camp) to the cursor,
  // and the run was refused (live, 22 Nov).
  test('the walk to his feet ends when she steers off by key, and when the camp goes', () => {
    const steer = method('steer');
    const keys = steer.slice(steer.indexOf('if (keys.x || keys.y) {'), steer.indexOf('return keys;'));
    expect(keys).toContain('this.campGoal = null;');
    expect(method('leaveCamp')).toContain('this.campGoal = null;');
  });
});

describe('his talk (Game.ts)', () => {
  test('he stands where the save says he’s free', () => {
    expect(method('layCamp')).toContain('new CampView(art, this.world, undefined, { cain: cainFreed(this.save), ');
  });

  test('his branch: his own talk, ahead of the greeting the others give', () => {
    const talk = method('talkInCamp');
    expect(talk.indexOf("if (role === 'quests') return this.talkToCain();")).toBeGreaterThan(0);
    expect(talk.indexOf("if (role === 'quests') return this.talkToCain();")).toBeLessThan(talk.indexOf('play(`${voiceOf(id)}.greeting`);'));
  });

  test('"Stay a while and listen" first, his greeting after; every reward owed that fits handed over, then the log', () => {
    const talk = method('talkToCain');
    expect(talk).toContain("play(camp.cainSpoke ? 'cain.greeting' : 'cain.listen');");
    expect(talk.indexOf('this.cainHands(this.kit.id);')).toBeGreaterThan(0);
    expect(talk.indexOf('this.cainHands(this.kit.id);')).toBeLessThan(talk.indexOf('this.openQuestLog();'));
    // His lines load with the camp's voices.
    expect(method('layCamp')).toContain("voices.add('cain.listen').add('quest.done');");
  });

  // HOR-8032: online, a reward waits for the server's seed (cainHandOver's 'pending'). The talk passed no handler, so the
  // sync put the reward in her bag unsaid and the open log still said to return to Cain: talking to him did nothing.
  test('online, a reward that waits for its seed is handed over once it comes, and the open log shows it', () => {
    const hands = method('cainHands');
    expect(hands).toContain('this.cainHandOver(cls, again)');
    expect(hands).toMatch(/const again = \(\) => \{\s*this\.cainHands\(cls\);\s*if \(this\.hud\.questLogOpen && this\.kit\.id === cls\) this\.openQuestLog\(\);/);
    expect(hands).toContain('if (item.quest) this.questsHanded.add(item.quest);');
  });
});
