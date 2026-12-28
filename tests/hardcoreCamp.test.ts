// Hardcore's camp (HOR-3538, docs/design/2026-10-26-hardcore.md "The camp"): the Dark Wanderer at the east gate in both
// camps, his menu and its warning, his walk off; the graves of the fallen, their lines and their spots; D2's Hardcore
// titles; the hint that names him once; the save that remembers it; and Hardcore's night, its music and its red lines
// in Game.ts and the main menu (docs/reference/camp.md).
import { existsSync, readFileSync } from 'node:fs';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { floorDistance } from '../src/game/actPortal.ts';
import {
  arrivalSpot,
  blockedAt,
  BOARD,
  BOARD_ROOM,
  CAIN,
  CAMP_ROLES,
  closeWaysOut,
  DARK_WANDERER,
  decodeBlocked,
  GRAVE_COUNT,
  GRAVE_ROOM,
  GRAVES,
  graveSpot,
  HERO_RING,
  heroSpots,
  inGraveyardClutter,
  inTalkReach,
  mirroredWalk,
  NPC_ROOM,
  openGraveyard,
  subtileAt,
  subtileCentre,
  WAYPOINT_REACH,
  walkable,
  withObstacles,
  type CampGrid,
} from '../src/game/camp.ts';
import { campHintDue, WANDERER_HINT, wandererHintDue, wandererNamed } from '../src/game/campHint.ts';
import { graveDate, graveLines, graves } from '../src/game/campGraves.ts';
import { HARDCORE_WARNING, hardcoreBeenTo, MODE_NAMES, WANDERER_FADE, WANDERER_WALK, wandererLine } from '../src/game/darkWanderer.ts';
import type { FallenHero } from '../src/game/fallen.ts';
import { NIGHT } from '../src/game/lighting.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { loadSave, readSaveCode, saveCode, slayBaal, type Save } from '../src/game/meta.ts';
import { SAFARI_HARDCORE_LINE } from '../src/game/modeSwitch.ts';
import { saveKeys } from '../src/game/saveMode.ts';
import { heroTitle, titleFor } from '../src/game/titles.ts';
import { MapWalls } from '../src/game/tristramMap.ts';
import type { World } from '../src/game/types.ts';
import { GRAVES as GRAVE_TILES, GRAVEYARD_CLUTTER } from '../tools/extract-town.ts';
import { DARK_WANDERER as WANDERER_UNIT } from '../tools/extract-units.ts';

vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
const LIT = { lit: true };
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => LIT,
}));
const { CampView, GLANCE_FOR, STROLL_HALT, STROLL_REACH, STROLL_WAIT } = await import('../src/game/campView.ts');

const read = (path: string) => new TextDecoder().decode(readFileSync(path));
const game = read('src/game/Game.ts');
const t = new Translator([ko as Record<string, string>]);
/** Game.ts's method `name`, its body. */
const method = (name: string) => {
  const at = game.indexOf(`  private ${name}(`) >= 0 ? game.indexOf(`  private ${name}(`) : game.indexOf(`  private async ${name}(`);
  return game.slice(at, game.indexOf('\n  }\n', at));
};

const fallen = (over: Partial<FallenHero> = {}): FallenHero => ({
  cls: 'sorceress',
  level: 48,
  xp: 160_000_000,
  difficulty: 'hell',
  act: 4,
  at: Date.UTC(2026, 9, 26, 12) / 1000,
  time: 1500,
  by: 'Venom Lord',
  ...over,
});

describe('the Dark Wanderer (darkWanderer.ts, camp.ts)', () => {
  test("D2's figure: monstats.txt's darkwanderer in his idle and his one walk, named as D2's string table names him", () => {
    expect(WANDERER_UNIT).toEqual({ id: 'darkwanderer', palette: 'act1', modes: ['NU', 'WL'] });
    expect(DARK_WANDERER).toMatchObject({ id: 'darkwanderer', name: 'Dark Wanderer' });
    expect(CAMP_ROLES.darkwanderer).toBe('mode');
    expect((ko as Record<string, string>)['Dark Wanderer']).toBe('어둠의 방랑자');
  });

  test("his line in Softcore's camp is Hardcore's, warned the first time and on Safari; in Hardcore's, Softcore's, never warned", () => {
    expect(wandererLine('softcore', { beenTo: false, safari: null })).toEqual({ to: 'hardcore', label: 'Hardcore', warning: HARDCORE_WARNING });
    expect(wandererLine('softcore', { beenTo: true, safari: null }).warning).toEqual([]);
    const safari = wandererLine('softcore', { beenTo: true, safari: SAFARI_HARDCORE_LINE }).warning;
    expect(safari.join(' ')).toBe(SAFARI_HARDCORE_LINE);
    expect(safari.length).toBe(2);
    expect(wandererLine('hardcore', { beenTo: true, safari: SAFARI_HARDCORE_LINE })).toEqual({ to: 'softcore', label: 'Softcore', warning: [] });
    expect(MODE_NAMES).toEqual({ softcore: 'Softcore', hardcore: 'Hardcore' });
  });

  test("the owner's warning, word for word, a line each", () => {
    expect(HARDCORE_WARNING.join(' ')).toBe(
      'Hardcore: a hero who dies is dead for good, with everything worn and carried. Your Softcore heroes, gold and stash stay as they are. Nothing crosses between the two.',
    );
  });

  test('the first time is while no Hardcore save is stored', () => {
    localStorage.removeItem(saveKeys('hardcore').save);
    expect(hardcoreBeenTo()).toBe(false);
    localStorage.setItem(saveKeys('hardcore').save, '{}');
    expect(hardcoreBeenTo()).toBe(true);
    localStorage.removeItem(saveKeys('hardcore').save);
  });

  test('his menu: the line armed under its warning in red, greyed where Hardcore can\'t hold, then his walk off and the switch', () => {
    expect(game).toContain("if (role === 'mode') return this.talkToWanderer();");
    const talk = method('talkToWanderer');
    // Online (HOR-7092) Safari's storage warning doesn't apply: the server holds the save.
    expect(talk).toContain('wandererLine(saveMode(), { beenTo: hardcoreBeenTo(), safari: online ? null : hardcoreWarning() })');
    expect(talk).toContain("row.note = { text: refused, color: 'red' };");
    expect(talk).toContain("row.note = { text: AGAIN_MODE, color: 'red' };");
    expect(talk).toContain('warned && !armed ? this.talkToWanderer(true)');
    const leave = method('leaveByWanderer');
    // He walks off before the fade, and the switch comes after it.
    expect(leave.indexOf('wanderer.walkOff(')).toBeGreaterThan(0);
    expect(leave.indexOf('wanderer.walkOff(')).toBeLessThan(leave.indexOf('this.veil.down(WANDERER_FADE)'));
    expect(leave.indexOf('this.veil.down(WANDERER_FADE)')).toBeLessThan(leave.indexOf('this.switchMode(to, true)'));
    // Into Hardcore, Diablo's warning as he goes (the owner, 27 Oct), the fade and the reload waiting it out.
    expect(leave).toContain("const warning = to === 'hardcore' ? diabloWarns() : null;");
    expect(leave.indexOf('diabloWarns()')).toBeLessThan(leave.indexOf('this.veil.down(WANDERER_FADE)'));
    expect(leave).toContain('Math.max(WANDERER_WALK, (warning ?? 0) - WANDERER_FADE) * 1000');
  });

  test("Diablo's warning: D2's Act IV taunt's first take, loaded with the camp, and after a Hardcore hero's death cry", () => {
    const audio = read('src/game/audio.ts');
    expect(audio).toContain("const key = 'taunt.diablo';");
    expect(audio).toContain('return startSound(key, { take: HARDCORE_TAUNT, delay });');
    expect(audio).toContain('const variant = def.variants[pickTake(def.variants.length, options.take)];');
    expect(method('layCamp')).toContain("voices.add('taunt.diablo');");
    // And as a Hardcore hero dies, after her cry; a Softcore death has none.
    const forGood = method('dieForGood');
    expect(forGood.indexOf('diabloWarns(DEATH_WARNING_DELAY)')).toBeGreaterThan(forGood.indexOf('play(`${cls}.death`)'));
    expect(method('die')).not.toContain('diabloWarns');
  });

  test("a Hardcore death is written before anything else of it happens: her run ended, then her burial, then the server, her cry and the screen (HOR-7924)", () => {
    // hardcoreDeath writes the save at once (hardcoreDeath.test.ts holds its own order: grave, save, service), so a tab
    // closed or a page reloaded as the death plays out finds her buried. Moved after the cry, the screen or the online
    // batch, a crash or a closed tab there would leave her alive on the device.
    const forGood = method('dieForGood');
    const at = (text: string) => {
      const i = forGood.indexOf(text);
      expect(i, text).toBeGreaterThan(0);
      return i;
    };
    const ended = at('this.runSaver.ended(cls)');
    const buried = at('hardcoreDeath(this.save, fallen)');
    expect(at("this.state = 'dead'")).toBeLessThan(buried);
    expect(ended).toBeLessThan(buried);
    for (const after of ["this.onlineRun?.finish('death')", 'play(`${cls}.death`)', 'diabloWarns(DEATH_WARNING_DELAY)', 'this.showEnding(']) expect(at(after), after).toBeGreaterThan(buried);
  });
});

describe('in the camp (campView.ts)', () => {
  const look = { frames: [new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 32, 40) })], anchorX: 0.5, anchorY: 38 / 40, fps: 0, glow: null };
  const anim = (directions: number) => ({ frames: Array.from({ length: directions }, () => [Texture.WHITE]), directions, framesPerDirection: 1, anchorX: 0.5, anchorY: 1, fps: 12.5, velocity: 2 });
  const size = 200;
  const map: CampGrid = { width: size, height: size, blocked: new Uint8Array(Math.ceil((size * 5) ** 2 / 8)) };
  const art = ({ wanderer = true, stones = true, pieces = [] as { layer: string; x: number; y: number; sheet: number }[] } = {}) => ({
    manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [{}, {}], pieces, blocked: '', objects: [], npcs: [], ...(stones && { graves: [0, 1] }), yard: { cells: GRAVEYARD_CLUTTER, open: [] } },
    map,
    grid: map,
    looks: [look, look],
    npcs: new Map(),
    animals: new Map(),
    cain: null,
    ...(wanderer && { wanderer: { NU: anim(8), WL: anim(1) } }),
  });
  const lay = (options: Parameters<typeof art>[0] = {}, dead: FallenHero[] = []) =>
    new CampView(art(options) as never, { layer: new Container() } as unknown as World, undefined, { graves: graves(dead, 2, 'en'), names: new Container() });

  test('he stands at his spot, in the way, a click and the pad reaching him, lit and named under the pointer', () => {
    const view = lay();
    const him = view.npc(DARK_WANDERER.id)!;
    expect(him).toMatchObject({ x: DARK_WANDERER.x, y: DARK_WANDERER.y, name: 'Dark Wanderer' });
    expect(view.spotAt(him.x, him.y)).toBe(him);
    expect(view.spots().map((s) => s.id)).toContain(DARK_WANDERER.id);
    expect(view.obstacles).toContainEqual({ x: him.x, y: him.y, room: NPC_ROOM });
    view.update({ x: him.x - 400, y: him.y }, 0.016, { x: him.x, y: him.y });
    expect(him.sprite.filters).toEqual([LIT]);
    expect(him.label!.visible).toBe(true);
  });

  test('not without his art (a Units part from before him)', () => {
    expect(lay({ wanderer: false }).npc(DARK_WANDERER.id)).toBeNull();
  });

  test('walking off he goes into the dark in his walk, out of reach of a click and the pad', () => {
    const view = lay();
    const him = view.npc(DARK_WANDERER.id)!;
    him.walkOff(anim(1) as never, 40, DARK_WANDERER.leave);
    for (let i = 0; i < 10; i++) view.update({ x: 0, y: 0 }, 0.1, null);
    // Away from the camera: up and to the left on the screen, along the floor's axis (HOR-3821).
    expect(him.x - DARK_WANDERER.x).toBeCloseTo(40 * (-2 / Math.hypot(2, 1)), 0);
    expect(him.y - DARK_WANDERER.y).toBeCloseTo(40 * (-1 / Math.hypot(2, 1)), 0);
    expect(him.leaving).toBe(true);
    expect(view.spotAt(him.x, him.y)).toBeNull();
    expect(view.spots().map((s) => s.id)).not.toContain(DARK_WANDERER.id);
  });

  test('his walk, drawn facing north-east, faces the way he leaves: mirrored, north-west (HOR-3821)', () => {
    // Drawn with his back to the camera, so he leaves away from it, up the screen, as the walk goes.
    expect(DARK_WANDERER.walk).toEqual({ x: 1, y: -1 });
    expect(Math.sign(DARK_WANDERER.leave.y)).toBe(Math.sign(DARK_WANDERER.walk.y));
    expect(mirroredWalk(DARK_WANDERER.walk, DARK_WANDERER.leave.x)).toBe(true);
    const him = lay().npc(DARK_WANDERER.id)!;
    him.walkOff(anim(1) as never, 40, DARK_WANDERER.leave);
    him.update({ x: 0, y: 0 }, 0.1);
    expect(him.sprite.scale.x).toBe(-1);
    // North-east, as drawn; straight up, as drawn too.
    expect(mirroredWalk(DARK_WANDERER.walk, 2)).toBe(false);
    expect(mirroredWalk(DARK_WANDERER.walk, 0)).toBe(false);
    const east = lay().npc(DARK_WANDERER.id)!;
    east.walkOff(anim(1) as never, 40, { x: 2, y: -1 });
    east.update({ x: 0, y: 0 }, 0.1);
    expect(east.sprite.scale.x).toBe(1);
  });

  // His idle, a texture a direction, so the way he faces shows; and the camp laid with `random` for his stroll.
  const facing = Array.from({ length: 8 }, () => new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 32, 40) }));
  const layWith = (random: () => number) => {
    const a = art();
    a.wanderer!.NU = { ...anim(8), frames: facing.map((t) => [t]) };
    return new CampView(a as never, { layer: new Container() } as unknown as World, random, { graves: [], names: new Container() });
  };
  const far = (him: { x: number; y: number }) => ({ x: him.x - 400, y: him.y });

  test('he strolls a few steps round his spot now and then, in his walk, and the obstacle he is goes with him', () => {
    const view = layWith(() => 0.99);
    const him = view.npc(DARK_WANDERER.id)!;
    const own = view.obstacles.find((o) => o.x === him.x && o.y === him.y)!;
    // He stands his wait out first (STROLL_WAIT).
    for (let t = 0; t < STROLL_WAIT[0] - 0.2; t += 0.1) view.update(far(him), 0.1, null);
    expect([him.x, him.y]).toEqual([DARK_WANDERER.x, DARK_WANDERER.y]);
    let walked = false;
    for (let t = 0; t < STROLL_WAIT[1] + 2; t += 0.1) {
      view.update(far(him), 0.1, null);
      walked ||= him.strolling;
    }
    expect(walked).toBe(true);
    // Two subtiles out along each of the floor's axes: straight down the screen.
    expect([him.x, him.y]).toEqual([DARK_WANDERER.x, DARK_WANDERER.y + 32]);
    expect(Math.hypot(him.x - DARK_WANDERER.x, him.y - DARK_WANDERER.y)).toBeLessThanOrEqual(STROLL_REACH * Math.hypot(32, 16));
    expect(own).toMatchObject({ x: him.x, y: him.y });
  });

  test('he keeps still while the hero is near', () => {
    const view = layWith(() => 0.99);
    const him = view.npc(DARK_WANDERER.id)!;
    for (let t = 0; t < 20; t += 0.1) view.update({ x: him.x + STROLL_HALT - 10, y: him.y }, 0.1, null);
    expect([him.x, him.y]).toEqual([DARK_WANDERER.x, DARK_WANDERER.y]);
    expect(him.strolling).toBe(false);
  });

  test('standing, he glances a turn to one side of the fire and back', () => {
    const view = layWith(() => 0.1);
    const him = view.npc(DARK_WANDERER.id)!;
    const seen = new Set<Texture>();
    for (let t = 0; t < STROLL_WAIT[0] - 0.2; t += 0.1) {
      view.update(far(him), 0.1, null);
      seen.add(him.sprite.texture);
    }
    // His rest and one turn of it within his first wait (GLANCE_FOR).
    expect(GLANCE_FOR[0]).toBeLessThan(STROLL_WAIT[0]);
    expect(seen.size).toBe(2);
  });

  test('the newest fallen stand as graves at their spots, in the way, lit and named under the pointer; none in Softcore', () => {
    expect(lay().graves).toEqual([]);
    const dead = Array.from({ length: 15 }, (_, i) => fallen({ level: 50 - i }));
    const view = lay({}, dead);
    expect(view.graves.length).toBe(GRAVE_COUNT);
    view.graves.forEach((grave, i) => {
      expect({ x: grave.x, y: grave.y }).toEqual(graveSpot(i));
      expect(view.obstacles).toContainEqual({ x: grave.x, y: grave.y, room: GRAVE_ROOM });
    });
    const first = view.graves[0];
    view.update({ x: 0, y: 0 }, 0.016, { x: first.x, y: first.y - 10 });
    expect(first.pointed).toBe(true);
    expect(first.sprite.filters).toEqual([LIT]);
    expect(first.labels.every((label) => label.visible)).toBe(true);
    expect(view.graves.slice(1).some((g) => g.pointed)).toBe(false);
    // Nothing to talk to.
    expect(view.spotAt(first.x, first.y - 10)).toBeNull();
    view.update({ x: 0, y: 0 }, 0.016, null);
    expect(first.pointed).toBe(false);
  });

  test('no graves without the gravestones (a Town part from before them)', () => {
    expect(lay({ stones: false }, [fallen()]).graves).toEqual([]);
  });

  test("Hardcore's camp clears the yard's clutter for its graveyard; Softcore's keeps it, and both keep its floor and stone wall", () => {
    // A clutter cell's floor, shadow and wall (TownE1's cell (43, 25), the stump), and the yard's stone wall (cell (39, 23)).
    const cell = (cx: number, cy: number) => ({ x: (cx - cy) * 80, y: (cx + cy) * 40 });
    const stump = cell(43, 25);
    const wall = cell(39, 23);
    const pieces = [
      { layer: 'floor', ...stump, sheet: 0 },
      { layer: 'shadow', ...stump, sheet: 0 },
      { layer: 'wall', ...stump, sheet: 0 },
      { layer: 'wall', ...wall, sheet: 0 },
    ];
    expect(inGraveyardClutter(stump.x, stump.y, GRAVEYARD_CLUTTER)).toBe(true);
    expect(inGraveyardClutter(wall.x, wall.y, GRAVEYARD_CLUTTER)).toBe(false);
    expect(inGraveyardClutter(stump.x, stump.y, undefined)).toBe(false);
    const drawnAt = (graveyard: boolean, at: { x: number; y: number }) => {
      const layer = new Container();
      new CampView(art({ pieces }) as never, { layer } as unknown as World, undefined, { graveyard, names: new Container() });
      const all = (c: Container): Container[] => c.children.flatMap((child) => [child, ...all(child as Container)]);
      return all(layer).filter((s) => s instanceof Sprite && s.position.x === at.x && s.position.y === at.y).length;
    };
    expect(drawnAt(false, stump)).toBe(3);
    expect(drawnAt(true, stump)).toBe(1);
    expect(drawnAt(false, wall)).toBe(1);
    expect(drawnAt(true, wall)).toBe(1);
    // Game.ts lays it in Hardcore's camp alone.
    expect(game).toContain('graveyard: hardcore(),');
  });
});

describe("a grave's lines (campGraves.ts)", () => {
  test("her level and class, where she fell, what slew her, and the day, as the owner's example", () => {
    expect(graveLines(fallen(), 'en')).toEqual(['Level 48 Sorceress', 'Fell in Hell, Act IV', 'Slain by Venom Lord', '26 Oct 2026']);
  });

  test('a Terror tier, a side area, no killer named, and a hero laid to rest by START OVER', () => {
    expect(graveLines(fallen({ cls: 'barbarian', tier: 3, act: 2, by: undefined }), 'en')).toEqual(['Level 48 Barbarian', 'Fell in Terror 3, Act II', '26 Oct 2026']);
    expect(graveLines(fallen({ side: 'tristram', act: 1 }), 'en')[1]).toBe('Fell in Hell, Tristram');
    expect(graveLines(fallen({ side: 'cows', act: 1 }), 'en')[1]).toBe('Fell in Hell, The Secret Cow Level');
    expect(graveLines(fallen({ end: 'startOver' }), 'en')).toEqual(['Level 48 Sorceress', 'Laid to rest by START OVER', '26 Oct 2026']);
  });

  test('Korean: every line', () => {
    expect(graveDate(fallen().at, 'ko')).toBe('2026년 10월 26일');
    expect(graveLines(fallen({ by: undefined }), 'ko').map((line) => t.translate(line))).toEqual(['레벨 48 원소술사', '지옥, 4막에서 쓰러졌습니다', '2026년 10월 26일']);
    expect(t.translate('Slain by Bishibosh')).toBe('비시보시에게 쓰러졌습니다');
    expect(t.translate('Laid to rest by START OVER')).toBe('다시 시작으로 안식에 들었습니다');
  });

  test('the newest twelve, each on the same headstone each time', () => {
    const dead = Array.from({ length: 20 }, (_, i) => fallen({ at: fallen().at - i * 86_400 }));
    const first = graves(dead, 6, 'en');
    expect(first.length).toBe(GRAVE_COUNT);
    expect(graves(dead, 6, 'en')).toEqual(first);
    expect(new Set(first.map((g) => g.stone)).size).toBeGreaterThan(1);
    expect(first.every((g) => g.stone >= 0 && g.stone < 6)).toBe(true);
    expect(graves(undefined, 6)).toEqual([]);
  });

  test("the Town part's gravestones: the Burial Grounds' own headstones", () => {
    expect(GRAVE_TILES).toMatchObject({ file: 'Act1/Graveyard/graveyrd.dt1', orientation: 12, main: 10 });
  });
});

describe("D2's Hardcore titles (titles.ts)", () => {
  const fresh = (mode?: 'hc'): Save => ({ ...loadSave('sorceress'), unlocked: {}, baalSlain: undefined, ...(mode && { mode }) });

  test('Destroyer, Conqueror and Guardian in a Hardcore save, for men and women alike', () => {
    expect(['normal', 'nightmare', 'hell'].map((d) => titleFor('sorceress', d as 'hell', true))).toEqual(['Destroyer', 'Conqueror', 'Guardian']);
    expect(titleFor('barbarian', 'hell', true)).toBe('Guardian');
    const save = fresh('hc');
    slayBaal(save, 'sorceress', 'nightmare');
    expect(heroTitle(save, 'sorceress')).toBe('Conqueror');
    const soft = fresh();
    slayBaal(soft, 'sorceress', 'nightmare');
    expect(heroTitle(soft, 'sorceress')).toBe('Champion');
  });

  test("Korean: D2R's", () => {
    expect(['Destroyer', 'Conqueror', 'Guardian'].map((title) => t.translateAs('title', title))).toEqual(['디스트로이어', '컨커러', '가디언']);
  });
});

describe('the hint that names him (campHint.ts)', () => {
  let save: Save;
  beforeEach(() => {
    save = loadSave('sorceress');
    delete save.waypointFound;
    delete save.wandererNamed;
    save.bestTimes = { normal: 0, nightmare: 0, hell: 0 };
  });

  test('once a save, once the waypoint is known', () => {
    expect(campHintDue(save)).toBe(true);
    expect(wandererHintDue(save)).toBe(false);
    save.waypointFound = true;
    expect(wandererHintDue(save)).toBe(true);
    wandererNamed(save);
    expect(wandererHintDue(save)).toBe(false);
    expect(WANDERER_HINT.softcore).toContain('Hardcore');
    expect(WANDERER_HINT.hardcore).toContain('Softcore');
  });

  test('the save keeps it, and a code carries it', async () => {
    save.waypointFound = true;
    wandererNamed(save);
    const code = await saveCode(save);
    const back = await readSaveCode(code);
    expect('save' in back && back.save.wandererNamed).toBe(true);
  });

  test('said on arrival in the camp after the waypoint, not on a swap', () => {
    const lay = method('layCamp');
    expect(lay).toContain("} else if (!swapped && view.npc(DARK_WANDERER.id) && wandererHintDue(this.save)) {");
    expect(lay).toContain('wandererNamed(this.save);');
  });
});

describe("Hardcore's camp at night (Game.ts)", () => {
  test('its night is a subtle dark red: a deep red-brown past the lights, a faint red over the lit ground', () => {
    const rgb = (c: number) => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
    const [r, g, b] = rgb(NIGHT.ambient);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    expect(r).toBeLessThan(0x48);
    const tint = rgb(NIGHT.tint!);
    expect(tint[0]).toBe(0xff);
    for (const c of tint) expect(c).toBeGreaterThanOrEqual(0xe0);
  });


  test("night with the fires' light, Tristram's music, the camp's own ambience, Hardcore red under its name", () => {
    const night = method('campAtNight');
    expect(night).toContain('this.lighting.night = true;');
    // The camp's own lights (HOR-3672) at NIGHT_FIRES of their reach.
    expect(night).toContain('view.lights.map((l) => ({ ...l, light: { ...l.light, radius: l.light.radius * NIGHT_FIRES } }))');
    expect(night).toContain("playMusic('tristram');");
    expect(night).toContain("playAmbience('Rogue Encampment', 0);");
    expect(method('layCamp')).toContain("if (hardcore()) this.campAtNight(view);\n    else playMusic('town');");
    // And it goes with the camp.
    const leave = method('leaveCamp');
    expect(leave).toContain('this.lighting.night = false;');
    expect(leave).toContain('this.lighting.fixed = [];');
    expect(game).toContain("act: this.camp ? (hardcore() ? 'Hardcore' : '')");
    expect(read('src/style.css')).toContain('.in-camp:not(.hardcore-camp) #run-info > #act');
  });

  test("the ring's names in Hardcore's red; the main menu says nothing of the mode (the owner, 27 Oct)", () => {
    expect(method('standHeroes')).toContain("nameColor: hardcore() ? 'red' : 'white'");
    const screens = read('src/game/frontend/screens.ts');
    expect(screens).not.toContain('HARDCORE');
    expect(screens).not.toContain('hardcore()');
  });
});

const TOWN = 'public/d2/town.json';
describe.skipIf(!existsSync(TOWN))('their spots in the Rogue Encampment', () => {
  if (!existsSync(TOWN)) return;
  const town = JSON.parse(read(TOWN));
  const grid = closeWaysOut({ width: town.width, height: town.height, blocked: decodeBlocked(town.blocked) }, town.file);
  const people = [...(town.npcs as { x: number; y: number }[]), CAIN].map((n) => ({ x: n.x, y: n.y, room: NPC_ROOM }));
  const waypoint = town.objects.find((o: { kind: string }) => o.kind === 'waypoint');
  const fire = town.objects.find((o: { kind: string }) => o.kind === 'bonfire');
  const stones = Array.from({ length: GRAVE_COUNT }, (_, i) => graveSpot(i));

  test('he stands on the floor south-west of the bonfire past the ring, clear of the camp\'s people, and a hero walks up to talk to him', () => {
    expect(walkable(grid, DARK_WANDERER.x, DARK_WANDERER.y, people)).toBe(true);
    // South-west of the fire on the screen, a little past the heroes' ring (HERO_RING, 7 subtiles), facing it.
    const { sx, sy } = subtileAt(DARK_WANDERER.x, DARK_WANDERER.y);
    expect([sx, sy]).toEqual([163, 96]);
    expect(DARK_WANDERER.x).toBeLessThan(fire.x);
    expect(DARK_WANDERER.y).toBeGreaterThan(fire.y);
    const out = floorDistance(DARK_WANDERER.x - fire.x, DARK_WANDERER.y - fire.y);
    expect(out).toBeGreaterThan(8);
    expect(out).toBeLessThan(16);
    expect(Math.sign(DARK_WANDERER.facing.x)).toBe(Math.sign(fire.x - DARK_WANDERER.x));
    expect(Math.sign(DARK_WANDERER.facing.y)).toBe(Math.sign(fire.y - DARK_WANDERER.y));
    // The ring still stands clear of him, as it stands clear of the camp's people.
    const withHim = [...people, { x: DARK_WANDERER.x, y: DARK_WANDERER.y, room: NPC_ROOM }];
    for (const spot of heroSpots(grid, fire, 7, withHim)) expect(floorDistance(spot.x - DARK_WANDERER.x, spot.y - DARK_WANDERER.y)).toBeGreaterThanOrEqual(NPC_ROOM);
    expect(Math.min(...people.map((p) => floorDistance(p.x - DARK_WANDERER.x, p.y - DARK_WANDERER.y)))).toBeGreaterThan(6);
    // From where the hero comes in, the camp's ways round its walls reach a subtile within talk of him.
    const obstacles = [...people, { x: DARK_WANDERER.x, y: DARK_WANDERER.y, room: NPC_ROOM }];
    const walls = new MapWalls(withObstacles(grid, obstacles), { x: 0, y: 0 }, arrivalSpot(grid, waypoint));
    let reachable = false;
    for (let dy = -4; dy <= 4 && !reachable; dy++) {
      for (let dx = -4; dx <= 4 && !reachable; dx++) {
        const at = subtileCentre(sx + dx, sy + dy);
        reachable = inTalkReach(at.x - DARK_WANDERER.x, at.y - DARK_WANDERER.y) && walkable(walls.grid, at.x, at.y);
      }
    }
    expect(reachable).toBe(true);
  });

  // Into Hardcore he walks till Diablo's warning has played out (diablotaunt1.m4a, 4.53 s) and the camp has faded to black;
  // into Softcore, WANDERER_WALK, then the fade. His walk at monstats.txt's Velocity (npcs.json), subtiles a second.
  const TAUNT = 4.53;
  const npcs = existsSync('public/d2/npcs.json') ? JSON.parse(read('public/d2/npcs.json')) : null;
  const velocity: number = npcs?.darkwanderer?.WL?.velocity ?? 2;
  const walked = velocity * (Math.max(WANDERER_WALK, TAUNT - WANDERER_FADE) + WANDERER_FADE);

  test.each(['softcore', 'hardcore'])(
    "in %s's camp his whole walk off, from his spot or wherever his stroll left him, crosses no wall, the bonfire, the ring, the camp's people, the book, the waypoint or a grave (HOR-3821)",
    (mode) => {
      const ground = mode === 'hardcore' ? openGraveyard(grid, town.yard?.open) : grid;
      const him = { x: DARK_WANDERER.x, y: DARK_WANDERER.y, room: NPC_ROOM };
      const ring = heroSpots(ground, fire, 7, [...people, him]).map((s) => ({ ...s, room: NPC_ROOM }));
      const obstacles = [
        ...people,
        ...ring,
        { x: BOARD.x, y: BOARD.y, room: BOARD_ROOM },
        { x: waypoint.x, y: waypoint.y, room: WAYPOINT_REACH },
        { ...arrivalSpot(ground, waypoint), room: NPC_ROOM },
        ...(mode === 'hardcore' ? stones.map((s) => ({ ...s, room: GRAVE_ROOM })) : []),
      ];
      // The camp's walls, the bonfire's logs among them, and each obstacle's room with a click's way's clearance.
      const blocked = withObstacles(ground, obstacles);
      expect(blockedAt(blocked, fire.x, fire.y)).toBe(true);
      // Where his stroll may have left him when the hero talked to him (STROLL_REACH along each of the floor's axes).
      const starts = [];
      for (let ox = -STROLL_REACH; ox <= STROLL_REACH; ox++) {
        for (let oy = -STROLL_REACH; oy <= STROLL_REACH; oy++) {
          const at = { x: DARK_WANDERER.x + 16 * (ox - oy), y: DARK_WANDERER.y + 8 * (ox + oy) };
          if (walkable(ground, at.x, at.y, [...people, ...ring])) starts.push(at);
        }
      }
      expect(starts).toContainEqual({ x: DARK_WANDERER.x, y: DARK_WANDERER.y });
      const length = Math.hypot(DARK_WANDERER.leave.x, DARK_WANDERER.leave.y);
      const subtile = Math.hypot(16, 8);
      for (const start of starts) {
        for (let k = 0; k <= walked * 1.5; k += 0.25) {
          const x = start.x + (DARK_WANDERER.leave.x / length) * subtile * k;
          const y = start.y + (DARK_WANDERER.leave.y / length) * subtile * k;
          expect(blockedAt(blocked, x, y), `${mode}: from ${start.x}, ${start.y}, ${k} subtiles on (${Math.round(x)}, ${Math.round(y)})`).toBe(false);
          // Outside the heroes' ring round the fire all the way.
          expect(floorDistance(x - fire.x, y - fire.y)).toBeGreaterThan(HERO_RING + NPC_ROOM);
        }
      }
    },
  );

  // On Hardcore's ground, the graveyard's yard cleared: a Town part before town.json's yard still has its clutter there.
  test.skipIf(!town.yard)('the graves stand on the floor, apart, clear of him, the people, the ring and where the hero comes in', () => {
    const yard = openGraveyard(grid, town.yard.open);
    for (const stone of stones) expect(walkable(yard, stone.x, stone.y, people)).toBe(true);
    for (let i = 1; i < stones.length; i++) expect(floorDistance(stones[i].x - stones[i - 1].x, stones[i].y - stones[i - 1].y)).toBeGreaterThanOrEqual(2);
    const away = (a: { x: number; y: number }) => Math.min(...stones.map((s) => floorDistance(s.x - a.x, s.y - a.y)));
    expect(away(DARK_WANDERER)).toBeGreaterThan(4);
    expect(Math.min(...people.map(away))).toBeGreaterThanOrEqual(2);
    expect(Math.min(...heroSpots(grid, fire, 7, people).map(away))).toBeGreaterThan(10);
    expect(away(arrivalSpot(grid, waypoint))).toBeGreaterThan(10);
  });

  test("a graveyard: a grid of four by three round GRAVES, in the south corner's yard, which Hardcore's camp clears", () => {
    // The newest first along a row, three rows; rows run along the floor's down-right axis, (16, 8) a subtile.
    expect(stones[1].x - stones[0].x).toBe(64);
    expect(stones[1].y - stones[0].y).toBe(32);
    expect(stones[4].x - stones[0].x).toBe(-64);
    expect(stones[4].y - stones[0].y).toBe(32);
    const mid = { x: stones.reduce((s, g) => s + g.x, 0) / stones.length, y: stones.reduce((s, g) => s + g.y, 0) / stones.length };
    expect(mid).toEqual(GRAVES);
    // Each in the yard: TownE1's cells 40-46 by 22-27, where the clutter stood.
    for (const stone of stones) {
      const { sx, sy } = subtileAt(stone.x, stone.y);
      expect(Math.floor(sx / 5)).toBeGreaterThanOrEqual(40);
      expect(Math.floor(sx / 5)).toBeLessThanOrEqual(46);
      expect(Math.floor(sy / 5)).toBeGreaterThanOrEqual(22);
      expect(Math.floor(sy / 5)).toBeLessThanOrEqual(27);
    }
    // Softcore's ground is as it was.
    expect(openGraveyard(grid, undefined)).toBe(grid);
  });

  test.skipIf(!town.yard)("the Town part's yard opens only ground the clutter blocked, in its cells", () => {
    expect(town.yard.cells).toEqual(GRAVEYARD_CLUTTER);
    const yard: number[] = town.yard.open;
    expect(yard.length).toBeGreaterThan(20);
    const cells = new Set(GRAVEYARD_CLUTTER.map(([cx, cy]) => `${cx},${cy}`));
    const w = town.width * 5;
    for (const i of yard) {
      expect(cells.has(`${Math.floor((i % w) / 5)},${Math.floor(Math.floor(i / w) / 5)}`)).toBe(true);
      expect(grid.blocked[i >> 3] & (1 << (i & 7))).not.toBe(0);
    }
    const opened = openGraveyard(grid, yard);
    for (const i of yard) expect(opened.blocked[i >> 3] & (1 << (i & 7))).toBe(0);
    // The rest of the camp's ground is as it was.
    let changed = 0;
    for (let b = 0; b < grid.blocked.length; b++) if (grid.blocked[b] !== opened.blocked[b]) changed++;
    expect(changed).toBeLessThanOrEqual(yard.length);
  });

  // A Town part from before HOR-3538 has neither.
  test.skipIf(!town.graves)("the Town part's torches, bonfire and waypoint give objects.txt's light, and it has the gravestones", () => {
    const lit = town.objects.filter((o: { light?: unknown }) => o.light).map((o: { kind: string }) => o.kind);
    expect(lit).toContain('torch');
    expect(lit).toContain('bonfire');
    expect(town.objects.find((o: { kind: string }) => o.kind === 'torch').light).toEqual({ radius: 19, color: 0xffecb0 });
    expect(town.graves?.length).toBe(GRAVE_TILES.subs.length);
  });
});
