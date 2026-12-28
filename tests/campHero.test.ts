// The Rogue Encampment's hero and its way out.
//
// HOR-1428: the camp made its hero as a new run's, level 1 with no build, so the character screen (C) and the skill tree
// (T) said a kept level-80 hero was level 1 while the ring round the bonfire named her at 80. The camp's hero is now the
// one the ring names (meta.ts campSelf): her saved run's or her kept hero's, at her level with her build replayed, as a
// saved run is put back.
//
// HOR-1290: about 25 players took the camp for a dead end: nothing named the waypoint (its one way out) or said the
// heroes round the bonfire are theirs to play, and a touch screen has no hover to find either. Till the waypoint is
// first taken, each arrival has one line naming both, and the waypoint's name stays up over it.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CAMP_HINT, CAMP_TOUCH_HINT, campHintDue, waypointFound } from '../src/game/campHint.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import { applyPowerUps, applyRunPowerUps, campSelf, keepRun, bankHero, loadSave, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { applyBuild, replayHero, type SavedRun } from '../src/game/resume.ts';
import { newBuild } from '../src/game/upgrades.ts';

const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
const campView = new TextDecoder().decode(readFileSync('src/game/campView.ts'));

/** The body of Game.ts's method `name`. */
function method(name: string) {
  const start = Math.max(game.indexOf(`\n  private ${name}(`), game.indexOf(`\n  private async ${name}(`));
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

/** A hero at `level` who took nothing but levels (and five Vitality), as a save holds her. */
function hero(difficulty: SavedRun['difficulty'], level: number): SavedRun {
  const history = [...Array.from({ length: level - 1 }, () => 'level'), 'attribute:vitality'];
  const build = { level, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 5, energy: 0 }, trees: [0, 0, 0] as [number, number, number], rerolls: 0, skips: 0, banishes: 0, history };
  return { version: 1, cls: 'amazon', difficulty, act: 1, time: 0, run: { xp: 1234, level, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, build, hero: { revives: 0 }, world: { kills: 0, belt: null } } as SavedRun;
}

const fresh = (): Save => loadSave('amazon');

describe("the camp's hero (HOR-1428)", () => {
  test('a new hero is none: the camp makes her as a new run does', () => {
    expect(campSelf(fresh(), 'amazon')).toBeNull();
    const save = fresh();
    keepRun(save, hero('normal', 1));
    expect(campSelf(save, 'amazon')).toBeNull();
  });

  test("is the class's one hero as she stands (HOR-2240): her run under way, else her bank", () => {
    const save = fresh();
    const saved = hero('normal', 20);
    keepRun(save, saved);
    expect(campSelf(save, 'amazon')).toBe(saved);
    // Baal fell in Hell at 85: her run ends and she's banked as he fell.
    const hell = hero('hell', 85);
    save.heroes!.amazon = {};
    bankHero(save, hell);
    expect(campSelf(save, 'amazon')).toBe(hell);
    expect(campSelf(save, 'sorceress')).toBeNull();
    // A run from her bank is her as she stands.
    const run = hero('nightmare', 86);
    keepRun(save, run);
    expect(campSelf(save, 'amazon')).toBe(run);
  });

  test('stands at her level with her build, as the camp lays her (layCamp)', () => {
    const save = fresh();
    const kept = hero('hell', 80);
    bankHero(save, kept);
    const kit = kitFor('amazon')!;
    const make = () => {
      const player = newPlayer('amazon', {} as HeroView);
      applyPowerUps(save, player);
      return player;
    };
    const newHero = make();
    // layCamp's steps for a hero with a campSelf.
    const self = campSelf(save, 'amazon')!;
    const build = newBuild(kit, 'normal');
    const player = make();
    applyRunPowerUps(save, build);
    applyBuild(build, self.build);
    replayHero(player, self.build.history, gearTotals({}));
    build.level = player.level = self.run.level;
    expect(player.level).toBe(80);
    expect(build.level).toBe(80);
    expect(build.attributes.vitality).toBe(newBuild(kit, 'normal').attributes.vitality + 5);
    expect(player.maxLife).toBeGreaterThan(newHero.maxLife * 3);
  });

  test('the camp lays her so, and the ring names her by the same hero', () => {
    const lay = method('layCamp');
    expect(lay).toContain('let self = campSelf(this.save, this.kit.id);');
    for (const step of ['applyRunPowerUps(this.save, this.build);', 'applyBuild(this.build, self.build);', 'replayHero(player, self.build.history, gearTotals(this.gearOn, this.charmsOn));', 'this.level = this.build.level = player.level = self.run.level;', 'this.xp = self.run.xp;']) {
      expect(lay).toContain(step);
    }
    expect(lay.indexOf('this.refreshGear();')).toBeGreaterThan(lay.indexOf('this.world = this.newWorld(player);'));
    expect(game).toContain('return campSelf(save, cls)?.run.level ?? null;');
  });

  test("a hero who can't be replayed stands as a new one, never a camp that won't open", () => {
    const lay = method('layCamp');
    const guarded = lay.slice(lay.indexOf('try {'), lay.indexOf('this.world = this.newWorld(player);'));
    expect(guarded).toContain('replayHero(');
    expect(guarded).toContain('} catch (error) {');
    expect(guarded).toContain('player = this.makePlayer(hero, this.kit.id, undefined, charms);');
    // A replay that throws, as an unknown step does.
    expect(() => replayHero(newPlayer('amazon', {} as HeroView), ['level', 'nonsense:1'], gearTotals({}))).toThrow();
  });

  // Her stat points were spent in a run only, the camp's hero being her saved one's copy; HOR-2900 places them there,
  // written to her save (meta.ts spendCampPoints, tests/akaraPoints.test.ts).
  test("the character screen in the camp is hers, not a new run's; her stat points are placed there", () => {
    const view = method('characterView');
    expect(view).toContain('const live = inRun || (!!this.camp && this.world?.player.cls === cls);');
    expect(view).toContain('const p = live ? this.world.player :');
    expect(view).toContain('const learned: Learned = live ? this.build :');
    expect(view).toContain('...((inRun || (live && this.campStands())) && this.build.unspent ?');
    expect(game).toContain('statPoints: !this.camp || this.campStands() ? (this.build.unspent ?? 0) : 0,');
    expect(method('spendStatPoints')).toContain("this.act({ kind: 'spendPoints', cls: this.kit.id, attribute, n: placed })");
    expect(readFileSync('src/game/saveActions.ts', 'utf8')).toContain('const put = spendCampPoints(save, cls, attribute, n);');
  });
});

describe("the camp's way out (HOR-1290)", () => {
  test('is named till the waypoint is first taken, in that save', () => {
    const save = fresh();
    expect(campHintDue(save)).toBe(true);
    waypointFound(save);
    expect(campHintDue(save)).toBe(false);
    writeSave(save);
    expect(campHintDue(loadSave('sorceress'))).toBe(false);
  });

  test('a save code carries it to the other browser', async () => {
    const save = fresh();
    waypointFound(save);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.waypointFound).toBe(true);
  });

  test('one line on arrival, not on a hero swap; the waypoint named over it', () => {
    const lay = method('layCamp');
    expect(lay).toContain('if (campHintDue(this.save)) {');
    expect(lay).toContain('view.nameWaypoint = true;');
    expect(lay).toContain("if (!swapped) this.hud.banner(TOUCH ? CAMP_TOUCH_HINT : CAMP_HINT, 'normal', { key: 'camp-hint', ms: CAMP_HINT_MS });");
    // After the notices are cleared for the camp, or they'd take it down.
    expect(lay.indexOf('this.hud.banner(TOUCH')).toBeGreaterThan(lay.indexOf('this.hud.clearNotices();'));
    expect(campView).toContain('this.waypointLabel.visible = onWaypoint || this.nameWaypoint;');
  });

  test('taking the waypoint marks it found, and the name goes', () => {
    const take = method('takeWaypoint');
    expect(take).toContain('waypointFound(this.save);');
    expect(take).toContain('writeSave(this.save);');
    expect(take).toContain('camp.view.nameWaypoint = false;');
    expect(take.indexOf('waypointFound(this.save);')).toBeLessThan(take.indexOf('this.hud.showWaypoint('));
  });

  test('both lines read in Korean, D2R’s 웨이포인트', () => {
    const korean = ko as Record<string, string>;
    for (const line of [CAMP_HINT, CAMP_TOUCH_HINT]) expect(korean[line]).toContain('웨이포인트');
  });
});
