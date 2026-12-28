/**
 * A seeded run for the balance harness (HOR-513): the same seed, class, build and difficulty play the same run, in a
 * browser (matrix.ts --browser --seed) or in Node (matrix.ts --seed, headless/run.ts). Sent into the page as source before it loads, so it keeps
 * to itself but for `fdlibm` (src/game/simMath.ts), whose source matrix.ts sends in with it.
 *
 * The run's random numbers are the game's own (src/game/simRandom.ts, HOR-1647): `seed` goes in as __d2sSeed before
 * the game's modules load, and every run's world draws from it as it starts, so Math.random is never touched. What's
 * drawn before the first run (a carried kit's gear, ?carry and ?replay) comes from a stream of its own, from the seed too
 * (HOR-515). As `window.game` is set (Game's constructor, dev builds) it wraps the game's reset to stop the ticker, so no
 * real-time frame plays between the run's start and the driver taking over (driver.ts steps it from there). Sounds and
 * lights draw their own numbers (src/game/cosmeticRandom.ts), so what plays or draws doesn't move the run's.
 */
import { fdlibm } from '../../src/game/simMath.ts';

export function seedRuns(seed: number, trace = 0, detail: [number, number] | null = null, pin = false) {
  const w = window as any;
  // Engines' Math functions differ by a unit in the last place (HOR-1167). Play calls the simulation's own
  // (src/game/simMath.ts, HOR-1651); --pin-math puts the same in Math's place for whatever else still calls Math's. In a
  // page, `fdlibm` is the source matrix.ts sends in before this.
  if (pin) Object.assign(Math, fdlibm());
  w.__d2sSeed = seed >>> 0;
  // A seeded run is never a Christmas run by the calendar (christmas.ts offlineDay, HOR-9086): the same seed plays the
  // same run in December.
  w.__d2sToday = null;
  // With `trace` (the spike's diagnosis): the call site of the run's first `trace` draws, and each frame's draw count,
  // clock and hero, in window.__seedTrace.
  const log: any = (w.__seedTrace = { draws: 0, sites: [] as string[], frames: [] as any[] });
  /** Counts the draws of the world's generator (SimRandom.next) from its prototype, once. */
  const count = (random: any) => {
    const proto = random && Object.getPrototypeOf(random);
    if (!proto || proto.__traced) return;
    proto.__traced = true;
    const next = proto.next;
    proto.next = function (this: any) {
      if (log.draws < trace) log.sites.push(`${log.draws} t=${game?.world?.time?.toFixed?.(3)} ${String(new Error().stack).split('\n').slice(3, 6).map((l) => l.trim().replace(/\(.*\/(src|tools)\//, '($1/').replace(/\?[^:)]*/, '')).join(' < ')}`);
      log.draws++;
      return next.call(this);
    };
  };
  /** mulberry32 from `from`: Math.random's stand-in for a checkout from before HOR-1647 (below). */
  const generator = (from: number) => {
    let state = from >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  let game: any = null;
  Object.defineProperty(w, 'game', {
    configurable: true,
    get: () => game,
    set(g: any) {
      game = g;
      // A checkout from before HOR-1647 (a --against or --root of older code) draws its run from Math.random, which
      // never took __d2sSeed (simRandom.ts sets __d2sSeedTaken as it loads): seed it as the harness did then, the
      // carried kit's stream from the seed too, each run's from its reset.
      const legacy = !w.__d2sSeedTaken;
      if (legacy) Math.random = generator(seed ^ 0x5bd1e995);
      const reset = g.reset;
      g.reset = function (this: any, ...args: unknown[]) {
        log.draws = 0;
        if (legacy) Math.random = generator(seed);
        if (trace) count(this.world?.random);
        const out = reset.apply(this, args);
        if (trace) count(this.world?.random);
        this.app.ticker.stop();
        if (trace && !this.__traced) {
          this.__traced = true;
          const update = this.update;
          this.update = function (this: any, dt: number) {
            const out = update.call(this, dt);
            const world = this.world;
            if (log.frames.length < trace) {
              // A digest of what the driver steers by: the monsters, the floor's pickups, the missiles.
              let e = 0;
              for (const m of world.enemies) e += m.x * 1.3 + m.y * 0.7 + m.life * 0.1;
              let p = 0;
              for (const k of world.pickups) p += k.x + k.y * 1.7 + (k.dead ? 1 : 0);
              let m = 0;
              for (const k of world.hostiles) m += k.x + k.y * 1.1;
              if (detail && world.time >= detail[0] && world.time <= detail[1]) {
                for (const k of world.enemies) log.frames.push(`  ${k.type?.id} ${k.rank} x${k.x.toFixed(4)} y${k.y.toFixed(4)} ${k.mode} f${k.frame} a${k.animTime?.toFixed?.(4)} m${k.modeTime?.toFixed?.(4)} life${k.life.toFixed(2)} ai${k.aiTime?.toFixed?.(3)} cd${k.attackCooldown?.toFixed?.(3)} anim${k.anim ? 1 : 0} ret${k.retiring ? 1 : 0} head${k.heading ? `${k.heading.x.toFixed(3)},${k.heading.y.toFixed(3)}` : '-'} look${k.look} demand${world.monsters?.demand?.looks?.has?.(k.look) ? 1 : 0}`);
              }
              const bank = world.monsters;
              if (bank && Math.floor(world.time) !== Math.floor(world.time - dt)) {
                const looks = [...bank.looks].map(([look, entry]: [string, any]) => `${look}${entry.trimmed ? '*' : ''}:${[...entry.modes].map(([m, st]: [string, any]) => m + (typeof st === 'string' ? st[0] : '')).sort().join('')}`).sort();
                log.frames.push(`  bank ${looks.join(' ')} | demand ${[...bank.demand.looks.keys()].sort().join(',')} | missiles ${[...bank.missiles.keys()].sort().join(',')} | bytes ${bank.bytes}`);
              }
              log.frames.push(`${world.time.toFixed(4)} d${log.draws} x${world.player.x.toFixed(3)} y${world.player.y.toFixed(3)} l${world.player.life.toFixed(2)} e${world.enemies.length}:${e.toFixed(1)} p${world.pickups.length}:${p.toFixed(1)} m${world.hostiles.length}:${m.toFixed(1)} k${world.kills}`);
            }
            return out;
          };
        }
        return out;
      };
    },
  });
}
