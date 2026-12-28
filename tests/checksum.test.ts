// The world's checksum by section (HOR-1655, src/game/checksum.ts): the same world hashes the same, and a change
// shows in its own section alone.
import { describe, expect, test } from 'vitest';
import { checksum, HashLog, parted, SECTIONS, sumState } from '../src/game/checksum.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, type Build, type Choice } from '../src/game/upgrades.ts';

function world() {
  return {
    time: 12.5,
    random: { state: 99 },
    kills: 3,
    act: 0,
    actStart: 0,
    gold: 10,
    player: { x: 1, y: 2, facingX: 1, facingY: 0, life: 50, maxLife: 60, speed: 150, level: 4, revives: 0, stillFor: 0, might: 1, resist: { fire: 10 }, animTime: 0.3 },
    merc: { standing: true, player: { x: 4, y: 4, life: 30, maxLife: 30 } },
    enemies: [{ type: { id: 'zombie1' }, rank: 'normal', mode: 'walk', x: 10, y: 20, life: 5, maxLife: 9, animTime: 0.5, dead: false, damage: 4, speed: 60, resists: { fire: 0 }, dressAs: 'a' }],
    afflictions: { poison: { dps: 0, left: 0 }, chill: 0, frozen: 0, amplify: 0, decrepify: 0, curse: null },
    projectiles: [{ x: 3, y: 4, vx: 100, vy: 0, life: 1, dead: false }],
    hostiles: [],
    zones: [],
    timers: [],
    pickups: [{ kind: 'gold', x: 5, y: 5, value: 12, dead: false }],
    corpses: [],
    view: { halfW: 533.33, halfH: 300 },
    belt: { rows: 2, columns: [['mana'], [], [], []] },
    shield: { mana: 40, max: 50 },
  } as unknown as World;
}

describe("the world's checksum", () => {
  test('the same world, the same hashes; a section each and one of them all', () => {
    const a = checksum(world());
    expect(checksum(world())).toEqual(a);
    expect(Object.keys(a).sort()).toEqual([...SECTIONS, 'all'].sort());
  });

  test('what only draws changes nothing: the walk cycle, the art a monster is dressed as, a key set in another order', () => {
    const base = checksum(world());
    for (const change of [(w: any) => (w.player.animTime = 9), (w: any) => (w.enemies[0].dressAs = 'b'), (w: any) => (w.player = { ...Object.fromEntries(Object.entries(w.player).reverse()) })]) {
      const w = world();
      change(w);
      expect(checksum(w)).toEqual(base);
    }
  });

  test("her growth, her build and her summons, told beside the world, and the systems' own state (HOR-7090)", () => {
    const growth = { xp: 10.4, level: 3, pendingLevelUps: 0, pendingChests: [] };
    const build = { level: 3, skills: [{ id: 'fireBolt', level: 2, cooldown: 0.5 }], passives: {}, banished: new Set<string>(), attributes: { strength: 10 }, trees: [1, 0, 0], rerolls: 1, skips: 1, banishes: 1 } as never;
    const base = checksum(world(), { growth, build, allies: [{ x: 1, life: 5 }] });
    expect(checksum(world(), { growth: { ...growth, xp: 10.9 }, build, allies: [{ x: 1, life: 5 }] })).toEqual(base);
    const cases: [object, string][] = [
      [{ growth: { ...growth, xp: 11 }, build, allies: [{ x: 1, life: 5 }] }, 'build'],
      [{ growth, build: { ...(build as object), skills: [{ id: 'fireBolt', level: 2, cooldown: 0 }] }, allies: [{ x: 1, life: 5 }] }, 'build'],
      [{ growth, build: { ...(build as object), attributes: { strength: 11 } }, allies: [{ x: 1, life: 5 }] }, 'build'],
      [{ growth, build, allies: [{ x: 1, life: 6 }] }, 'allies'],
    ];
    for (const [beside, section] of cases) expect(parted(base, checksum(world(), beside))).toEqual([section]);
    const held = { pool: 10 };
    sumState('test pool', (w) => ((w as unknown as { held?: boolean }).held ? held : undefined));
    const w = world() as any;
    w.held = true;
    const on = checksum(w);
    held.pool = 11;
    expect(parted(on, checksum(w))).toEqual(['systems']);
  });

  test("what comes with art a browser gets late changes nothing: the hireling's run cycle, a body's dead pose (HOR-7724)", () => {
    // His AI as merc.ts keeps it (sumState 'merc'), a summon's beside the world, a body a system keeps (`fallen`): each as
    // a replay has it, its art at once, and as a player's browser had it, its art not come yet. On 11 Nov honest runs
    // with a hireling parted from their replays at tick 9, his walkFrames moving in the replay alone, and again where a
    // body took its dead pose (DD) in the replay before the browser had that art.
    const corpse = (art: boolean) => ({ anim: { directions: 8 }, direction: art ? 2 : 0, time: 1.5, dead: false, spent: false, ...(art && { lying: { directions: 8, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.4, fps: 14.8 }, played: 0.9 }) });
    const state = (art: boolean) => ({ mode: 'RN', modeTime: 0.2, walkFrames: art ? 2.5 : 0, fallen: new Map([[63, { body: corpse(art) }]]) });
    let art = true;
    sumState('test art', (w) => ((w as unknown as { arty?: boolean }).arty ? state(art) : undefined));
    const w = world() as any;
    w.arty = true;
    const replayed = checksum(w, { allies: [{ x: 1, life: 5, walkFrames: 3.25 }] });
    art = false;
    expect(checksum(w, { allies: [{ x: 1, life: 5, walkFrames: 0 }] })).toEqual(replayed);
  });

  // HOR-8454: a respec left `rested: undefined` on the skill in the page's save; the server's JSON copy, the replay's start,
  // has no such key, and a player's CONTINUE was refused on b.skills alone (live, 22 Nov).
  test('a key set to undefined hashes as a key that isn’t there, as the save’s JSON drops it; a respec leaves none', () => {
    const growth = { xp: 1, level: 3, pendingLevelUps: 0, pendingChests: [] };
    const build = (skill: object) => ({ level: 3, skills: [skill], passives: {}, banished: new Set<string>(), attributes: {}, trees: [0, 0, 0], rerolls: 0, skips: 0, banishes: 0 }) as never;
    const plain = checksum(world(), { growth, build: build({ id: 'valkyrie', level: 1, banked: 0, cooldown: 0 }) });
    expect(checksum(world(), { growth, build: build({ id: 'valkyrie', level: 1, banked: 0, cooldown: 0, rested: undefined }) })).toEqual(plain);
    expect(parted(plain, checksum(world(), { growth, build: build({ id: 'valkyrie', level: 1, banked: 0, cooldown: 0, rested: true }) }))).toEqual(['build']);
    const respecced = { level: 3, skills: [{ id: 'jab', level: 4, cooldown: 2, rested: true }], passives: {}, history: [] } as unknown as Build;
    applyChoice(respecced, { player: {} } as unknown as World, { type: 'respec', id: 'valkyrie', replaces: 'jab', level: 1, banked: 0 } as Choice);
    expect(respecced.skills[0]).toEqual({ id: 'valkyrie', level: 1, banked: 0, cooldown: 0 });
    expect('rested' in respecced.skills[0]).toBe(false);
  });

  test('a change shows in its own section', () => {
    const base = checksum(world());
    const cases: [(w: any) => void, string][] = [
      [(w) => (w.time += 1 / 30), 'clock'],
      [(w) => (w.random.state = 100), 'clock'],
      [(w) => (w.player.x += 1e-9), 'heroes'],
      // Her belt and Energy Shield's mana, which play (a potion drunk, a hit the shield takes): a hero whose life is put
      // back as she walks onto a potion the honest one drank holds it in her belt instead (HOR-7090, god mode proven).
      [(w) => w.belt.columns[1].push('potion'), 'heroes'],
      [(w) => (w.belt.columns = [[], ['mana'], [], []]), 'heroes'],
      [(w) => (w.belt.rows = 3), 'heroes'],
      [(w) => (w.belt = null), 'heroes'],
      [(w) => (w.shield.mana -= 1), 'heroes'],
      [(w) => (w.shield.max += 1), 'heroes'],
      [(w) => delete w.shield, 'heroes'],
      // Every plain field of hers, what afflicts her, her mercenary (HOR-7090: the audit's fuzz).
      [(w) => (w.player.might *= 1.5), 'heroes'],
      [(w) => (w.player.resist.fire += 1), 'heroes'],
      [(w) => (w.afflictions.chill = 1), 'heroes'],
      [(w) => (w.merc.player.life = 29), 'allies'],
      [(w) => (w.merc.standing = false), 'allies'],
      [(w) => (w.enemies[0].life -= 1), 'monsters'],
      [(w) => (w.enemies[0].damage = 2), 'monsters'],
      [(w) => (w.enemies[0].resists.fire = 50), 'monsters'],
      [(w) => (w.enemies[0].type.id = 'zombie2'), 'monsters'],
      [(w) => (w.projectiles[0].vx = -100), 'missiles'],
      [(w) => (w.pickups[0].value = 13), 'floor'],
      [(w) => (w.view.halfW = 300), 'field'],
    ];
    for (const [change, section] of cases) {
      const w = world();
      change(w);
      const sum = checksum(w);
      expect(parted(base, sum), section).toEqual([section]);
      expect(sum.all).not.toBe(base.all);
    }
  });
});

describe('the hash log (?coopdebug)', () => {
  test('keeps the last ten seconds, and names the first tick and system two logs part at', () => {
    const a = new HashLog();
    const b = new HashLog();
    for (let t = 0; t < 400; t++) {
      const w = world() as any;
      w.time = t / 30;
      a.add(t, checksum(w));
      if (t >= 350) w.enemies[0].life = 1;
      b.add(t, checksum(w));
    }
    expect(a.get(99)).toBeNull();
    expect(a.get(100)).not.toBeNull();
    expect(a.firstParted(b)).toEqual({ tick: 350, sections: ['monsters'] });
    expect(a.firstParted(a)).toBeNull();
  });
});
