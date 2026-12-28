/**
 * Helpers a video beat's functions use in the page (HOR-187), installed as `window.__kit` (sent as source, so it keeps
 * to itself). The dev build exposes `window.game`; the game's modules come in by the same URLs the dev server gives
 * the game, so they're the very instances the run is using.
 */
export function pageKit() {
  const w = window as any;
  const game = w.game;
  const kit: any = (w.__kit = { game, mods: {} as Record<string, any>, move: { x: 0, y: 0 }, marks: {} as Record<string, number> });

  /** Notes the frame something happened on, once (saved with the beat, for placing its cuts). */
  kit.mark = (name: string, f: number) => {
    kit.marks[name] ??= f;
  };

  /** The game modules a beat reaches into, by file name under src/game. */
  kit.load = async (...names: string[]) => {
    for (const name of names) kit.mods[name] ??= await import(/* @vite-ignore */ `/src/game/${name}.ts`);
    return kit.mods;
  };
  /** The run's world (a new one each run). */
  kit.world = () => game.world;
  kit.player = () => game.world.player;

  /** The hero walks this way (0, 0 stands still); the game reads it as if it were the keys. */
  kit.steer = (x: number, y: number) => {
    const d = Math.hypot(x, y);
    kit.move.x = d ? x / d : 0;
    kit.move.y = d ? y / d : 0;
  };
  kit.takeInput = () => {
    game.input.moveVector = () => kit.move;
  };

  /** A key press, as the keyboard would send it. */
  kit.key = (code: string, key = code.replace(/^(Key|Digit)/, '')) => {
    const init = { key, code, bubbles: true, cancelable: true };
    document.dispatchEvent(new KeyboardEvent('keydown', init));
    document.dispatchEvent(new KeyboardEvent('keyup', init));
  };

  /**
   * The run's first card (HOR-420), if it's up: taken as a player would, its first. A beat's query takes it as its own
   * build's skill instead (`first=`, config.ts), so this is for one without (a --query tried elsewhere): no beat is held
   * on the card. True while it's up.
   */
  kit.firstCard = () => {
    if (game.state !== 'levelUp' || !game.build || game.build.skills.length > 0 || game.world?.time > game.world?.actStart + 5) return false;
    kit.key('Digit1');
    return true;
  };

  /** The game modules the helpers below use as a frame steps (they can't wait for an import there). */
  kit.prepare = () => kit.load('upgrades', 'audio', 'life', 'experience', 'enemies');

  /**
   * Gives the hero a build: her level, skills at their levels (evolutions at 1) and passives at theirs, as if she had
   * picked them, and loads their art. The level brings the life D2 gives for it (god mode keeps her from losing any, but
   * the globe should read like the level's); `life` is the share of it she has, `xp` how far she is to the next level.
   * From here on the experience she earns fills her bar at `xpRate` of its pace and never levels her (kit.levelUp does,
   * when the beat says), so no level-up screen comes up unscripted. `might` multiplies her damage.
   */
  kit.grant = async ({ level, skills = {}, passives = {}, life = 1, xp = 0.4, xpRate = 0.25, might }: { level?: number; skills?: Record<string, number>; passives?: Record<string, number>; life?: number; xp?: number; xpRate?: number; might?: number }) => {
    const mods = await kit.prepare();
    // A level gained while the page settled waits as a level-up, or is up: not in this scene.
    game.pendingLevelUps = 0;
    if (game.state === 'levelUp') {
      kit.key('Digit1');
      game.state = 'playing';
    }
    const build = game.build;
    const world = game.world;
    const player = world.player;
    if (level) {
      if (level > player.level) mods.life.gainLevelLife(player, level - player.level);
      game.level = build.level = player.level = level;
      game.xp = Math.round(mods.experience.xpForLevel(level) * xp);
    }
    build.skills = Object.entries(skills).map(([id, lvl]) => ({ id, level: lvl, cooldown: Math.random() }));
    for (const [id, lvl] of Object.entries(passives)) {
      for (let l = (build.passives[id] ?? 0) + 1; l <= (lvl as number); l++) mods.upgrades.applyChoice(build, world, { type: 'passive', id, level: l });
    }
    player.life = Math.round(player.maxLife * life);
    if (might) player.might = might;
    game.gainXp = (amount: number) => {
      game.xp = Math.min(game.xp + amount * xpRate, Math.floor(mods.experience.xpForLevel(game.level) * 0.97));
    };
    game.keepClassArt();
  };

  /**
   * The director stands down: no more of its monsters, packs or events (a super unique's banner mid-scene), so the
   * horde on screen is the beat's own (kit.surround). With `clear`, the monsters already out go too (their kinds stay
   * in kit.kinds). The act's title card, still up from the start, goes.
   */
  kit.hush = ({ clear = false } = {}) => {
    const world = game.world;
    kit.kinds = kit.meleeKinds();
    game.director.update = () => {};
    if (clear) {
      for (const e of world.enemies) {
        if (e.dead || e.rank === 'breakable') continue;
        e.dead = true;
        e.sprite.destroy();
      }
    }
    document.getElementById('act-card')?.classList.add('hidden');
    game.hud.clearNotices();
  };

  /** The run's tallies so far, as a run this long would have them. */
  kit.tally = ({ kills, gold }: { kills?: number; gold?: number }) => {
    if (kills !== undefined) game.world.kills = kills;
    if (gold !== undefined) game.world.gold = gold;
  };

  /**
   * A level gained now, with these cards on offer (upgrades.ts Choices, in order): the level's life, its sound and the
   * level-up screen as the game shows them, the game held until a card is picked (kit.key('Digit1')). Needs
   * kit.prepare() (or kit.grant) first.
   */
  kit.levelUp = (choices: any[]) => {
    const { upgrades, audio, life, experience } = kit.mods;
    const build = game.build;
    const world = game.world;
    const player = world.player;
    const level = game.level + 1;
    game.level = build.level = player.level = level;
    life.gainLevelLife(player);
    game.xp = Math.round(experience.xpForLevel(level) * 0.04);
    audio.play('levelUp');
    game.state = 'levelUp';
    game.classArt.want(choices.flatMap((c: any) => (c.type === 'skill' ? [c.id] : [])));
    game.hud.showLevelUp(
      choices.map((c: any) => upgrades.describeChoice(c, build)),
      build,
      {
        pick: (i: number) => {
          upgrades.applyChoice(build, world, choices[i]);
          game.keepClassArt();
          game.state = 'playing';
        },
        reroll: () => {},
        skip: () => {},
        banish: () => {},
      },
    );
  };

  /**
   * Call each frame from a beat's step: a level-up's cards (kit.levelUp's `choices`) up at frame `f0`, the cursor
   * coming onto card `pick` (0-2) from beside the hero and clicking it at `f0 + hold`, then gone. Marks `cards` and
   * `picked`.
   */
  kit.pickCard = (f: number, f0: number, hold: number, pick: number, choices: any[]) => {
    if (f === f0) {
      kit.levelUp(choices);
      kit.mark('cards', f);
      kit.pointer = { x: window.innerWidth * 0.56, y: window.innerHeight * 0.58 };
      kit.cursor(true);
    }
    const card = () => document.querySelectorAll('.d2-choice')[pick] ?? document.querySelectorAll('.choice')[pick];
    const glideFrom = f0 + hold - 32;
    if (f === glideFrom) kit.cardFrom = { ...kit.pointer };
    if (f > glideFrom && f < f0 + hold) kit.glide(kit.cardFrom, card(), (f - glideFrom) / 30);
    if (f === f0 + hold) {
      kit.mouse(card(), { click: true });
      // The click counts once the screen's grace is up; its key is the sure way.
      if (game.state === 'levelUp') kit.key(`Digit${pick + 1}`);
      kit.mark('picked', f);
    }
    if (f === f0 + hold + 6) kit.cursor(false);
  };

  /**
   * The horde closing in: `count` monsters of `kinds` (default: the field's) on `rings` ellipses around the hero, the
   * first just off the screen's edge and each further one `gap` farther out, evenly spread with a little jitter; `life`
   * scales theirs (a showcase build carves through faster than a real run's would). Needs kit.prepare() first.
   */
  kit.surround = ({ count, kinds = kit.fieldKinds(), rings = 3, gap = 0.14, from = 1.08, life = 1 }: { count: number; kinds?: string[]; rings?: number; gap?: number; from?: number; life?: number }) => {
    const { enemies } = kit.mods;
    const world = game.world;
    const { x, y } = world.player;
    const { halfW, halfH } = world.view;
    const each = Math.ceil(count / rings);
    let made = 0;
    for (let r = 0; r < rings && made < count; r++) {
      const k = from + r * gap;
      const offset = Math.random() * Math.PI * 2;
      for (let i = 0; i < each && made < count; i++, made++) {
        const a = offset + ((i + (Math.random() - 0.5) * 0.6) / each) * Math.PI * 2;
        const j = 1 + (Math.random() - 0.5) * 0.08;
        const e = enemies.spawnEnemy(world, kinds[Math.floor(Math.random() * kinds.length)], x + Math.cos(a) * (halfW + 30) * k * j, y + Math.sin(a) * (halfH + 30) * k * j);
        e.life = e.maxLife *= life;
      }
    }
  };

  /**
   * A pack coming in from one side: `count` monsters of `kinds` on an arc of the ellipse just off the screen's edge (as
   * kit.surround's first ring), `spread` radians wide around `angle` (screen angle from the hero; 0 is east, π/2 south).
   */
  kit.pack = ({ count, angle, spread = 1.2, kinds = kit.fieldKinds(), from = 1.08, depth = 0.18, life = 1 }: { count: number; angle: number; spread?: number; kinds?: string[]; from?: number; depth?: number; life?: number }) => {
    const { enemies } = kit.mods;
    const world = game.world;
    const { x, y } = world.player;
    const { halfW, halfH } = world.view;
    for (let i = 0; i < count; i++) {
      const a = angle + (i / Math.max(1, count - 1) - 0.5) * spread + (Math.random() - 0.5) * (spread / count);
      const k = from + Math.random() * depth;
      const e = enemies.spawnEnemy(world, kinds[Math.floor(Math.random() * kinds.length)], x + Math.cos(a) * (halfW + 30) * k, y + Math.sin(a) * (halfH + 30) * k);
      e.life = e.maxLife *= life;
    }
  };

  /**
   * The hero kites, a frame at a time, as a practised survivors player does (after the balance harness's driver,
   * tools/harness/driver.ts): he keeps running, round the horde's edge at about `keep` from the nearest monster, the
   * horde chasing in a trail behind; he reads the gaps ahead (the clearance along each of 48 headings, a few strides
   * out, wanting `margin` of it) and threads them, sidesteps what's closing, and turns smoothly (at most `turnRate`
   * radians a second, his rate of turn eased too) so he runs in arcs rather than jinking. `goal` (a point) draws him to it through the gaps (a chest, a drop); `avoid`
   * points he steers round (gear he isn't to pick up yet); `turn` (1 or -1) is the way he circles, which a beat flips to
   * change direction. Props that block (trees, pillars) count as threats. Returns his heading.
   */
  kit.kite = ({ keep = 110, margin = 70, turnRate = 1.7, goal = null, goalPull = 2.2, avoid = [], turn, sight = 460 }: { keep?: number; margin?: number; turnRate?: number; goal?: { x: number; y: number } | null; goalPull?: number; avoid?: { x: number; y: number }[]; turn?: number; sight?: number } = {}) => {
    const world = game.world;
    const p = world.player;
    const dt = 1 / 60;
    const s = (kit.kiteState ??= { heading: Math.atan2(kit.move.y || 0.4, kit.move.x || 1), want: null as number | null, omega: 0, turn: 1 });
    if (turn) s.turn = turn;
    // A screen over the run holds it: he picks up where he was going once it's gone.
    if (game.state !== 'playing') return s.heading;
    const threats: { x: number; y: number; r: number }[] = [];
    let cx = 0;
    let cy = 0;
    let n = 0;
    let nearest = Infinity;
    for (const e of world.enemies) {
      if (e.dead || e.rank === 'breakable' || e.retiring || e === goal) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > sight) continue;
      threats.push({ x: e.x, y: e.y, r: e.radius });
      cx += e.x;
      cy += e.y;
      n++;
      nearest = Math.min(nearest, d - e.radius);
    }
    for (const o of game.scenery?.obstacles ?? []) {
      if (Math.hypot(o.x - p.x, o.y - p.y) < sight) threats.push({ x: o.x, y: o.y, r: (o.kind?.block ?? 20) + 24 });
    }
    // Where he'd like to go: round the horde (its centre to one side, out when it's close, in when it falls behind),
    // or to the goal.
    let pref = s.heading;
    let prefW = 0.5;
    if (goal) {
      pref = Math.atan2(goal.y - p.y, goal.x - p.x);
      prefW = goalPull;
    } else if (n && Math.hypot(cx / n - p.x, cy / n - p.y) > 90) {
      const toward = Math.atan2(cy / n - p.y, cx / n - p.x);
      const radial = Math.max(-1, Math.min(1, (nearest - keep) / keep));
      // Tangent, leaning out (radial < 0) or in (radial > 0).
      pref = toward - s.turn * (Math.PI / 2 - radial * 0.7);
      prefW = 1.1;
    }
    const looks = [55, 110, 175, 250];
    const weights = [1.3, 1, 0.7, 0.4];
    // Every heading scored; the wanted one is their soft best (a weighted mean of the good ones), so it moves on
    // smoothly as the horde does rather than hopping between two gaps.
    let sx = 0;
    let sy = 0;
    const scores: number[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      let score = 0;
      looks.forEach((L, k) => {
        const qx = p.x + ux * L;
        const qy = p.y + uy * L;
        let clear = 140;
        for (const t of threats) {
          const c = Math.hypot(t.x - qx, t.y - qy) - t.r;
          if (c < clear) clear = c;
        }
        score += weights[k] * Math.max(-1.5, Math.min(1, clear / margin - 0.4));
        for (const v of avoid) if (Math.hypot(v.x - qx, v.y - qy) < 50) score -= weights[k] * 2;
      });
      scores.push(score + 0.9 * Math.cos(a - s.heading) + prefW * Math.cos(a - pref));
    }
    const top = Math.max(...scores);
    scores.forEach((score, i) => {
      const w = Math.exp((score - top) / 0.25);
      sx += Math.cos((i / 48) * Math.PI * 2) * w;
      sy += Math.sin((i / 48) * Math.PI * 2) * w;
    });
    const best = Math.atan2(sy, sx);
    // Eased: the wanted heading follows the best, and he leans into a turn and out of it (his rate of turn eases too,
    // no faster than `turnRate`), so his run is arcs. Closing on a goal, he turns as sharply as he needs to reach it.
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const close = goal && Math.hypot(goal.x - p.x, goal.y - p.y) < 170;
    // The last strides to a goal go straight at it.
    if (close) s.want = Math.atan2(goal.y - p.y, goal.x - p.x);
    else s.want = s.want === null ? best : s.want + wrap(best - s.want) * 0.15;
    // Making for a goal he turns harder (a player cuts back for loot), hardest in the last strides.
    const limit = close ? turnRate * 4 : goal ? turnRate * 1.8 : turnRate;
    const aim = Math.max(-limit, Math.min(limit, wrap(s.want - s.heading) * (close ? 6 : 3)));
    s.omega = s.omega + (aim - s.omega) * (close ? 0.4 : 0.1);
    s.heading = wrap(s.heading + s.omega * dt);
    if (close && Math.hypot(goal.x - p.x, goal.y - p.y) < 50) [s.heading, s.omega] = [s.want, 0];
    kit.steer(Math.cos(s.heading), Math.sin(s.heading));
    // His run, for a probe to look over (how far, how straight, how near the horde).
    (kit.path ??= []).push([Math.round(p.x), Math.round(p.y), +s.heading.toFixed(3), Math.round(nearest)]);
    return s.heading;
  };

  /**
   * How far (x, y) lies from the nearest tree or other tall or blocking prop the scenery has laid out (near the view):
   * a tree stands up the screen from its foot and hides what's behind it there, so it's the distance to that column.
   */
  kit.openness = (x: number, y: number) => {
    let clear = Infinity;
    for (const o of [...(game.scenery?.obstacles ?? []), ...(game.scenery?.tall ?? [])]) clear = Math.min(clear, Math.hypot(o.x - x, Math.max(0, o.y - 180 - y, y - o.y - 20)));
    return clear;
  };

  /**
   * Of the headings `angles` (screen angles from the hero), the one whose spot `dx` across and `dy` down that way (and
   * the way there) is most open (kit.openness): open ground for a portal, where nothing stands over it.
   */
  kit.openWay = (angles: number[], dx: number, dy: number) => {
    const p = game.world.player;
    let best = angles[0];
    let bestClear = -Infinity;
    for (const a of angles) {
      const clear = Math.min(...[0.5, 1, 1.25].map((k) => kit.openness(p.x + Math.cos(a) * dx * k, p.y + Math.sin(a) * dy * k)));
      if (clear > bestClear) [best, bestClear] = [a, clear];
    }
    return best;
  };

  /** The spot nearest (x, y), within about 150, that's clear of the props by `want` (or the most open there is). */
  kit.openSpot = (x: number, y: number, want = 110) => {
    let best = { x, y };
    let bestScore = -Infinity;
    for (let r = 0; r <= 150; r += 30) {
      for (let i = 0; i < (r ? 12 : 1); i++) {
        const a = (i / 12) * Math.PI * 2;
        const at = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.6 };
        const score = Math.min(want, kit.openness(at.x, at.y)) - r * 0.05;
        if (score > bestScore) [best, bestScore] = [at, score];
      }
    }
    return best;
  };

  /** Whether the art of every skill the build holds is in (they don't cast before it is). */
  kit.skillsReady = () => game.build.skills.every((s: any) => game.classArt.ready(s.id));

  /** Whether the act's monster art has all come in. */
  kit.monstersIn = () => {
    const bank = game.world.monsters;
    if (!bank.settled) return false;
    for (const entry of bank.looks.values()) for (const state of entry.modes.values()) if (state === 'loading') return false;
    return true;
  };

  /** The kinds of the ordinary monsters on the field. */
  kit.fieldKinds = () => [...new Set(game.world.enemies.filter((e: any) => !e.dead && e.rank === 'normal').map((e: any) => e.kind))];

  /** The kinds of the field's monsters that walk up to the hero (no shooters, casters or nests): the ones that close in. */
  kit.meleeKinds = () => {
    const far = ['ranged', 'shaman', 'nest', 'prop'];
    return [...new Set(game.world.enemies.filter((e: any) => !e.dead && e.rank === 'normal' && !far.includes(e.type.behaviour)).map((e: any) => e.kind))];
  };

  /** About `count` more of the field's monsters, in their packs, just off-screen. */
  kit.horde = (count: number, kinds: string[] = kit.fieldKinds()) => {
    let left = count;
    for (let tries = 0; left > 0 && tries < count * 2 && kinds.length; tries++) {
      left -= game.director.spawnPack(game.world, kinds[Math.floor(Math.random() * kinds.length)], left);
    }
  };

  /** A director event now: a ring of `monster`, a champion pack, a super unique. */
  kit.fire = async (event: any) => {
    const { 'acts/index': acts } = await kit.load('acts/index');
    const world = game.world;
    const phase = acts.phaseAt(acts.ACTS[world.act], world.time - world.actStart);
    game.director.fire(world, { at: 0, ...event }, phase);
  };

  /** Gear on the floor `dx`, `dy` from the hero, rolled as a drop of that rarity at least. */
  kit.drop = async (dx: number, dy: number, options: any = {}) => {
    const { pickups } = await kit.load('pickups');
    const p = game.world.player;
    pickups.dropItem(game.world, p.x + dx, p.y + dy, options);
  };

  /**
   * Dresses the hero as a run `minute` minutes in would have her: magic and rare gear she can wear in each of `worn`
   * (with `classWeapon`, her class's own weapon: the Assassin's claws) and `carried` more in her inventory, rolled
   * from `seed` so every beat of a video shows the same gear; `bank`, the gold her inventory panel shows (Charsi's,
   * from earlier runs). `life` is the share of her life she has once the gear is on. Needs kit.grant first (gear works
   * by her level).
   */
  kit.dress = async ({ seed = 1, minute = 20, worn = ['weapon', 'head', 'body', 'belt', 'boots', 'amulet', 'ring1'], carried = 4, bank = 0, life, classWeapon = false }: { seed?: number; minute?: number; worn?: string[]; carried?: number; bank?: number; life?: number; classWeapon?: boolean }) => {
    const { items, itemGrid } = await kit.load('items', 'itemGrid');
    const player = game.world.player;
    const cls = player.cls;
    w.__vt?.reseed(seed);
    const roll = (accept: (item: any) => boolean) => {
      for (let tries = 0; tries < 2000; tries++) {
        const rarity = Math.random() < 0.4 ? 'rare' : 'magic';
        const item = items.rollItem(minute, player.magicFind, { minRarity: rarity, cls, itemLevel: items.itemLevelAt(minute) });
        if (item.rarity !== 'unique' && items.canEquip(item, cls) && items.itemClasses(item).every((c: string) => c === cls) && accept(item)) return item;
      }
      return null;
    };
    const equipped: Record<string, any> = {};
    for (const slot of worn) {
      const item = roll((it) => items.fitsSlot(it, slot) && (slot !== 'weapon' || (items.suitsClass(it, cls) && (!classWeapon || items.itemClasses(it).includes(cls)))));
      if (item) equipped[slot] = item;
    }
    game.save.equippedByClass[cls] = equipped;
    const bag: any[] = (game.save.inventoryByClass[cls] = []);
    for (let i = 0; i < carried; i++) {
      const item = roll((it) => it.type !== 'weapon' || items.suitsClass(it, cls));
      if (item) itemGrid.stow(bag, [item], itemGrid.INVENTORY);
    }
    game.save.gold = bank;
    game.refreshGear();
    if (life !== undefined) player.life = Math.round(player.maxLife * life);
  };

  /** The unique `name` as a drop `minute` minutes into the run rolls its properties (its D2 ranges, at that item level). */
  kit.unique = async (name: string, minute: number) => {
    const { items } = await kit.load('items');
    const def = items.uniqueList().find((u: any) => u.name === name);
    return items.makeUnique(def, minute, items.itemLevelAt(minute));
  };

  /**
   * `item` dropping on the floor `dx`, `dy` from the hero, as the game drops gear: its own flight (a unique's own
   * art), sound and label. (The game rolls what it drops; this lays a roll down and makes it `item`.)
   */
  kit.dropAs = async (dx: number, dy: number, item: any) => {
    const { pickups, itemArt, worldText, audio } = await kit.load('pickups', 'itemArt', 'worldText', 'audio');
    const world = game.world;
    const p = world.player;
    const heard = w.__soundLog?.length;
    pickups.dropItem(world, p.x + dx, p.y + dy, { minRarity: item.rarity });
    // The roll's sounds go: the item's own play below.
    if (heard !== undefined) w.__soundLog.length = heard;
    const pickup = world.pickups.at(-1);
    pickup.item = item;
    const flippy = itemArt.itemFlippy(world.art.items, item);
    if (flippy) {
      pickup.flippy = { anim: flippy.anim, direction: 0, time: 0 };
      pickup.sprite.texture = flippy.anim.frames[0][0];
      pickup.sprite.anchor.set(flippy.anim.anchorX, flippy.anim.anchorY);
    }
    const label = worldText.itemLabel(item.name, item.rarity);
    label.position.set(pickup.x, pickup.y + (flippy?.restTop ?? -7) - 2);
    label.zIndex = pickup.label.zIndex;
    label.visible = !pickup.flippy;
    pickup.label.destroy();
    world.layer.addChild(label);
    pickup.label = label;
    audio.itemDropped(item);
    return pickup;
  };

  /**
   * A finger's tap on `target` (an element or a selector), `dx`, `dy` CSS pixels off its centre: the pointer events a
   * touch screen sends, then the click. The element under that point gets them, as a real tap's would.
   */
  kit.tap = (target: any, dx = 0, dy = 0) => {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const x = box.left + box.width / 2 + dx;
    const y = box.top + box.height / 2 + dy;
    const under = document.elementFromPoint(x, y) ?? el;
    const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 1, isPrimary: true };
    under.dispatchEvent(new PointerEvent('pointermove', init));
    under.dispatchEvent(new PointerEvent('pointerdown', init));
    under.dispatchEvent(new PointerEvent('pointerup', init));
    under.dispatchEvent(new MouseEvent('click', init));
    return under;
  };

  /** Where kit.mouse last left the mouse (CSS pixels), for kit.glide to start from. */
  kit.pointer = { x: 0, y: 0 };

  /**
   * D2's gauntlet, drawn where kit.mouse leaves the pointer while `on`: a screenshot has no cursor of its own, so the
   * capture draws the one the game sets on the page (d2hud.ts, its 2x art at its hotspot). It gives way to the item in
   * the hand while one is held, as the game hides the cursor then (body.holding).
   */
  kit.cursor = (on: boolean) => {
    let img = document.getElementById('vt-cursor') as HTMLImageElement | null;
    if (!img) {
      const src = /url\("?([^")]+)"?\)/.exec(document.body.style.cursor)?.[1];
      if (!src) return;
      img = document.createElement('img');
      img.id = 'vt-cursor';
      img.src = src;
      Object.assign(img.style, { position: 'fixed', zIndex: '2147483647', pointerEvents: 'none', width: '64px', height: '52px', imageRendering: 'pixelated' });
      document.body.append(img);
    }
    img.dataset.on = on ? '1' : '';
    kit.drawCursor();
  };
  kit.drawCursor = () => {
    const img = document.getElementById('vt-cursor');
    if (!img) return;
    img.style.left = `${kit.pointer.x - 2}px`;
    img.style.top = `${kit.pointer.y - 4}px`;
    img.style.display = img.dataset.on && !document.body.classList.contains('holding') ? 'block' : 'none';
  };

  /**
   * The mouse on `target` (an element or a selector), `dx`, `dy` CSS pixels off its centre: moved there (its hover, as
   * the element under it sees it: D2's box over an item), and with `click`, pressed and let go there. Returns the point.
   */
  kit.mouse = (target: any, { click = false, dx = 0, dy = 0 } = {}) => {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const at = { x: box.left + box.width / 2 + dx, y: box.top + box.height / 2 + dy };
    kit.mouseAt(at.x, at.y, click);
    return at;
  };
  kit.mouseAt = (x: number, y: number, click = false) => {
    kit.pointer = { x, y };
    kit.drawCursor();
    const under = document.elementFromPoint(x, y);
    if (!under) return;
    const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1, isPrimary: true };
    under.dispatchEvent(new PointerEvent('pointerover', init));
    under.dispatchEvent(new PointerEvent('pointerenter', { ...init, bubbles: false }));
    under.closest('.item')?.dispatchEvent(new PointerEvent('pointerenter', { ...init, bubbles: false }));
    under.dispatchEvent(new PointerEvent('pointermove', init));
    if (!click) return;
    under.dispatchEvent(new PointerEvent('pointerdown', init));
    under.dispatchEvent(new PointerEvent('pointerup', init));
    under.dispatchEvent(new MouseEvent('click', init));
  };
  /** The mouse `t` (0..1) of the way from where it is to `target`'s centre, eased: call it a frame at a time. */
  kit.glide = (from: { x: number; y: number }, target: any, t: number) => {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    kit.mouseAt(from.x + (box.left + box.width / 2 - from.x) * e, from.y + (box.top + box.height / 2 - from.y) * e);
  };

  /** A chest on the floor `dx`, `dy` from the hero. */
  kit.chest = async (dx: number, dy: number) => {
    const { pickups } = await kit.load('pickups');
    const p = game.world.player;
    pickups.spawnPickup(game.world, 'chest', p.x + dx, p.y + dy, 0);
  };

  /** The nearest live monster to the hero, of `rank` if given. */
  kit.nearest = (rank?: string) => {
    const p = game.world.player;
    let best: any = null;
    let bestD = Infinity;
    for (const e of game.world.enemies) {
      if (e.dead || e.rank === 'breakable' || (rank && e.rank !== rank)) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) [best, bestD] = [e, d];
    }
    return best;
  };

  /** The hero's state, for logs. */
  kit.status = () => {
    const world = game.world;
    return {
      state: game.state,
      time: world && +world.time.toFixed(2),
      act: world && world.act + 1,
      level: game.level,
      enemies: world && world.enemies.filter((e: any) => !e.dead && e.rank !== 'breakable').length,
      kills: world?.kills,
      skills: game.build?.skills.map((s: any) => `${s.id}${s.level}`).join(' '),
      area: game.terrainState?.()?.here,
    };
  };
  return true;
}
