/**
 * The live heroes' test (HOR-4942): real heroes off the leaderboard, each played at her own Terror tier on one code
 * and on another, so a balance change is read on the builds and gear players hold, not one kit (liveHeroes.ts).
 *
 * Usage:
 *   node tools/harness/live-heroes.ts --pick --db <a backup's .db.gz> [--per 4] --out <dir>
 *       picks --per heroes a class in each band (LIVE_BANDS: tiers 5-15, 25-35, 50-70) from the Softcore runs that
 *       count and kept their record, spread from slow to fast by their kills a minute, into picks.json: each hero's
 *       build and gear, her tier, what she did live and her damage's sources. Nothing that names a player.
 *   node tools/harness/live-heroes.ts --pick --deep 4 [--steps 1,1.15,1.35] --db <backup> | --api --out <dir>
 *       the wall test: each class's --deep deepest heroes (one a player, by their best tier), each to be played at her
 *       best tier and at each step above it (×1.15, ×1.35): what stops her climbing, deaths or the timer, and what.
 *       --api reads them off the public leaderboard instead of a backup (liveApi.ts, HOR-7534): the same records
 *       (D2S_LIVE_API=https://api.d2survivors.example/v1/lb the online boards); --below <tier> picks each class's deepest
 *       from that tier down, a band of the board rather than its top; --class paladin[,druid] picks those classes alone.
 *   node tools/harness/live-heroes.ts --kits noforge,nogear,bare --out <dir>
 *       the picks in gear kits (HOR-7534, liveHeroes.ts GEAR_KITS): without the Forge, nothing worn, no charms either,
 *       each a folder of its own (kit-<name>/) to --play or read with hero-damage.ts as any other.
 *   node tools/harness/live-heroes.ts --saves --out <dir>
 *       makes the picks' saves (heroes/) alone, as --play does first: what hero-damage.ts --heroes <dir>/heroes reads.
 *   node tools/harness/live-heroes.ts --play --label <name> [--root <checkout> | --against <commit>] [--keep] [--seeds 2] [--workers 3] --out <dir>
 *       makes their saves (tests/liveHeroesRun.test.ts, this checkout's code) once, then plays each at her tier on
 *       --root's code (default this checkout), Act I and III by seed, 99 Resurrects, the bot by her archetype; into
 *       runs-<label>/. To play the game players have, --against origin/main (or the live build's tag): a worktree of that
 *       commit with this checkout's tools/harness (against.ts), removed after unless --keep; or --root a checkout of it
 *       you made with this one's tools/harness.
 *       --merc none plays each without her mercenary, --merc desert:jab,might (any hire.ts readMercSpec) with that one in
 *       his place, and --merc-gear endgame dresses him in mercKit.ts's uniques (HOR-8680: the four types side by side
 *       on the heroes players have); without them she plays with her own, as the record has him.
 *   node tools/harness/live-heroes.ts --pick --popular 3 [--from 50] [--tiers 50,100,150] --db <backup> --out <dir>
 *       the DPS test: each class's archetypes most of its players hold at Terror --from and deeper (a tenth of them and
 *       three at least), each by the real hero who wears the most of what they wear, at each tier, with her mercenary
 *       and alone ('-solo'). Play it with --play --god: standing, monsters' blows doing nothing; --god --step lets a
 *       melee hero step to the nearest monster while none is in her reach, as a player steps up to swing (job.ts stepIn).
 *   node tools/harness/live-heroes.ts --dps [--label <name>] --out <dir>
 *       dps.md and dps.json: per hero (or build) and tier, damage a second (no overkill, past the first minute), kills,
 *       the act boss's seconds, how full the field stood and her damage's sources; any picks played with --god, a
 *       --popular build's alone ('-solo') beside her with her mercenary.
 *   node tools/harness/live-heroes.ts --report [--base <label>] --out <dir>
 *       live-heroes.md: by class and band, her live kills a minute, each label's replay (kills a minute and deaths per
 *       1,000 kills), and each label's classes against the median class. With --base, each other label's classes
 *       against that label's (liveHeroes.ts againstBase): kills a minute's ratio hero by hero (docs/working.md's way),
 *       with its 95% range, over all and by band or step; deaths a 1,000 kills and runs cleared, each side.
 * The backup's copy and the folder stay out of the repo (docs/working.md: the live database).
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { gunzipSync, inflateRawSync } from 'node:zlib';
import { sourceStamp, type CheckpointFile } from './checkpoints.ts';
import { tierAct } from './checkRows.ts';
import { atTier, depthRowOf, HARNESS_BUILD, median, type DepthRow } from './depthRows.ts';
import { againstBase, archetypeOf, dpsRun, GEAR_KITS, kitHero, LIVE_BANDS, mercOf, spread, type DpsRun, type GearKit, type LiveHero } from './liveHeroes.ts';
import { against } from './against.ts';
import { deepRuns, LIVE_API } from './liveApi.ts';
import { children, NodeWorker } from './headless/pool.ts';
import type { Job, Settings } from './job.ts';
import { readMercSpec } from '../../src/game/hire.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const root = fileURLToPath(new URL('../..', import.meta.url));
const out = resolve(opt('out', ''));
if (!opt('out', '')) throw new Error('--out <dir> is needed');
mkdirSync(out, { recursive: true });

/** A record's hero as the tool keeps her: her build and gear, nothing of the player. */
function heroOf(cls: string, band: string, tier: number, r: { kp: number; dp: number }, rec: any): LiveHero | null {
  const h = rec?.hero;
  if (!h?.skills?.length || !h.points || !Array.isArray(h.gear)) return null;
  const sources = (Array.isArray(rec.pace?.sources) ? rec.pace.sources : []) as [string, number][];
  return {
    id: '',
    cls,
    band,
    tier,
    kp: r.kp,
    dp: r.dp,
    sources,
    archetype: archetypeOf(cls, sources),
    hero: {
      level: h.level,
      skills: h.skills.map((s: any) => ({ id: s.id, level: s.level, ...(s.mod && { mod: s.mod }) })),
      passives: h.passives.map((p: any) => ({ id: p.id, level: p.level, ...(p.mod && { mod: p.mod }) })),
      trees: h.trees,
      attributes: h.attributes,
      points: { cards: h.points.cards, spent: h.points.spent, charsi: h.points.charsi },
      gear: h.gear,
      ...(h.charms && { charms: h.charms }),
      // Her mercenary as the record has him (HOR-5266), never his name.
      ...(mercOf(rec.merc) && { merc: mercOf(rec.merc) }),
    },
  };
}

const inflate = (z: Uint8Array) => {
  try {
    return JSON.parse(inflateRawSync(z).toString('utf8'));
  } catch {
    return null;
  }
};

/** The wall test's heroes (--deep N): each class's N deepest, one a player, each at her tier and each --steps step above. */
function deepHeroes(rows: { board: string; class: string; dp: number; kp: number; rec: () => any }[], deep: number): LiveHero[] {
  const heroes: LiveHero[] = [];
  const steps = opt('steps', '1,1.15,1.35').split(',').map(Number);
  for (const cls of [...new Set(rows.map((r) => r.class))].sort()) {
    // Her deepest run, one a player (the record's anonymous save id, never kept), the deepest first.
    const seen = new Set<string>();
    const best: LiveHero[] = [];
    for (const r of rows.filter((x) => x.class === cls).sort((a, b) => +b.board.slice(5) - +a.board.slice(5))) {
      if (best.length >= deep) break;
      const rec = r.rec();
      if (!rec || seen.has(rec.player)) continue;
      const h = heroOf(cls, 'deep', +r.board.slice(5), r, rec);
      if (!h) continue;
      seen.add(rec.player);
      best.push(h);
    }
    best.forEach((h, i) => steps.forEach((x) => heroes.push({ ...h, id: `${cls}-deep${i + 1}-x${x}`, band: `x${x}`, tier: Math.round(h.tier * x) })));
  }
  return heroes;
}

/** --pick: the heroes, out of a copy of the backup, or with --api (--deep only) off the public leaderboard (liveApi.ts). */
async function pick() {
  const deep = Number(opt('deep', '0'));
  if (flag('api')) {
    if (!(deep > 0)) throw new Error('--api picks the wall test alone: --pick --deep N --api');
    const rows = (await deepRuns(deep, undefined, Number(opt('below', 'Infinity')), opt('class', '').split(',').filter(Boolean))).map((r) => ({ ...r, rec: () => r.rec }));
    const heroes = deepHeroes(rows, deep);
    writeFileSync(join(out, 'picks.json'), JSON.stringify(heroes));
    console.error(`[live] ${heroes.length} heroes picked off ${LIVE_API}: ${join(out, 'picks.json')}`);
    return;
  }
  const from = opt('db', '');
  if (!from) throw new Error('--pick needs --db <a backup .db.gz>, or --deep N --api');
  const per = Math.max(1, Number(opt('per', '4')));
  const work = mkdtempSync(join(tmpdir(), 'd2s-live-heroes-'));
  const heroes: LiveHero[] = [];
  try {
    const copy = join(work, 'leaderboard.db');
    if (from.endsWith('.gz')) writeFileSync(copy, gunzipSync(readFileSync(from)));
    else copyFileSync(from, copy);
    const db = new DatabaseSync(copy, { readOnly: true });
    const rows = db.prepare(`SELECT r.board, r.class, r.dp, r.kp, z.z FROM runs r JOIN records z ON z.rid = r.rid WHERE r.hc = 0 AND r.flags = 0 AND r.uv = 0 AND r.board LIKE 'tier-%' AND r.kp > 0`).all() as { board: string; class: string; dp: number; kp: number; z: Uint8Array }[];
    db.close();
    if (deep > 0) heroes.push(...deepHeroes(rows.map((r) => ({ ...r, rec: () => inflate(r.z) })), deep));
    const popular = Number(opt('popular', '0'));
    if (popular > 0) heroes.push(...popularBuilds(rows, popular));
    for (const band of deep > 0 || popular > 0 ? [] : LIVE_BANDS) {
      for (const cls of [...new Set(rows.map((r) => r.class))].sort()) {
        const at = rows.filter((r) => r.class === cls && +r.board.slice(5) >= band.from && +r.board.slice(5) <= band.to).sort((a, b) => a.kp - b.kp);
        const picked: LiveHero[] = [];
        for (const r of at) {
          const h = heroOf(cls, band.id, +r.board.slice(5), r, inflate(r.z));
          if (h) picked.push(h);
        }
        spread(picked, per).forEach((h, i) => heroes.push({ ...h, id: `${cls}-${band.id}-${i + 1}` }));
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  writeFileSync(join(out, 'picks.json'), JSON.stringify(heroes));
  console.error(`[live] ${heroes.length} heroes picked: ${join(out, 'picks.json')}`);
}

/**
 * The DPS test's builds (--popular N): of each class's players at Terror --from (50) and deeper, by each player's deepest
 * run, the N archetypes most of them play (archetypeOf), those held by at least a tenth of the class and three players.
 * Each is played by one real hero: the one whose worn items match most of what that archetype's players wear in each
 * slot (by item name, a rare by its base). Each goes to every --tiers tier (50,100,150), once with her mercenary and once
 * alone ('-solo'). A class with one popular archetype gets one; none is made up.
 */
function popularBuilds(rows: { board: string; class: string; dp: number; kp: number; z: Uint8Array }[], n: number): LiveHero[] {
  const from = Number(opt('from', '50'));
  const tiers = opt('tiers', '50,100,150').split(',').map(Number);
  const heroes: LiveHero[] = [];
  const itemOf = (g: { item?: { n?: string; b?: string } }) => g.item?.n || g.item?.b || '';
  for (const cls of [...new Set(rows.map((r) => r.class))].sort()) {
    const seen = new Set<string>();
    const players: LiveHero[] = [];
    for (const r of rows.filter((x) => x.class === cls && +x.board.slice(5) >= from).sort((a, b) => +b.board.slice(5) - +a.board.slice(5))) {
      const rec = inflate(r.z);
      if (!rec || seen.has(rec.player)) continue;
      const h = heroOf(cls, 'popular', +r.board.slice(5), r, rec);
      if (!h) continue;
      seen.add(rec.player);
      players.push(h);
    }
    const counts = new Map<string, LiveHero[]>();
    for (const h of players) counts.set(h.archetype, [...(counts.get(h.archetype) ?? []), h]);
    const kept = [...counts.entries()].filter(([, hs]) => hs.length >= Math.max(3, players.length / 10)).sort((a, b) => b[1].length - a[1].length).slice(0, n);
    console.error(`[live] ${cls}: ${players.length} players at T${from}+, archetypes ${[...counts.entries()].map(([a, hs]) => `${a} ${hs.length}`).join(', ')}; kept ${kept.map(([a]) => a).join(', ')}`);
    for (const [archetype, hs] of kept) {
      // Each slot's most worn item among her archetype's players; the hero matching the most slots plays it.
      const worn = new Map<string, Map<string, number>>();
      for (const h of hs) for (const g of h.hero.gear as { slot: string; item?: { n?: string; b?: string } }[]) {
        const slot = worn.get(g.slot) ?? new Map<string, number>();
        slot.set(itemOf(g), (slot.get(itemOf(g)) ?? 0) + 1);
        worn.set(g.slot, slot);
      }
      const typical = new Map([...worn.entries()].map(([slot, m]) => [slot, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]]));
      const score = (h: LiveHero) => (h.hero.gear as { slot: string }[]).filter((g) => typical.get(g.slot) === itemOf(g)).length;
      const h = [...hs].sort((a, b) => score(b) - score(a) || b.tier - a.tier)[0];
      for (const tier of tiers) {
        heroes.push({ ...h, id: `${cls}-${archetype}-t${tier}`, band: `t${tier}`, tier });
        const { merc: _merc, ...solo } = h.hero;
        heroes.push({ ...h, hero: solo, id: `${cls}-${archetype}-t${tier}-solo`, band: `t${tier}`, tier });
      }
    }
  }
  return heroes;
}

/** Their saves (tests/liveHeroesRun.test.ts), once. */
function makeSaves() {
  const dir = join(out, 'heroes');
  if (existsSync(join(dir, 'heroes.json'))) return;
  const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [vitest, 'run', 'tests/liveHeroesRun.test.ts', '--maxWorkers', '1', '--reporter=dot'], { cwd: root, stdio: 'inherit', env: { ...process.env, LIVE_HEROES_IN: join(out, 'picks.json'), LIVE_HEROES_OUT: dir } });
  if (r.status !== 0 || !existsSync(join(dir, 'heroes.json'))) throw new Error(`the saves weren't made (vitest exit ${r.status})`);
}

interface Made {
  id: string;
  cls: string;
  archetype: string;
  tier: number;
  band: string;
  kp: number;
  dp: number;
}

/** --play: each hero at her tier on --root's code. */
async function play() {
  const label = opt('label', '');
  if (!label) throw new Error('--play needs --label <name>');
  makeSaves();
  // --against <commit>: that commit's game with this checkout's harness, in a worktree of its own (against.ts).
  const base = opt('against', '') ? against(opt('against', ''), root, { harness: true }) : null;
  const playRoot = base?.root ?? resolve(opt('root', root));
  const stamp = sourceStamp(playRoot);
  const seeds = Math.max(1, Number(opt('seeds', '2')));
  const workers = Math.max(1, Number(opt('workers', '3')));
  const maxLoad = Number(opt('max-load', '16'));
  const god = flag('god');
  // --step: a melee hero standing in god mode steps to the nearest monster while none is in her reach (job.ts stepIn).
  const step = god && flag('step');
  // --merc none | <spec>, --merc-gear endgame (HOR-8680): her mercenary taken away, or another in his place (?merc,
  // hire.ts debugHire), dressed in mercKit.ts's uniques (?mercgear).
  const merc = opt('merc', '');
  if (merc && merc !== 'none' && !readMercSpec(merc)) throw new Error(`--merc: ${merc} is no hireling (none, rogue, desert:jab,might, ...)`);
  const mercGear = opt('merc-gear', '') === 'endgame' ? ('endgame' as const) : undefined;
  const { made } = JSON.parse(readFileSync(join(out, 'heroes', 'heroes.json'), 'utf8')) as { made: Made[] };
  const runs = join(out, `runs-${label}`);
  mkdirSync(runs, { recursive: true });
  writeFileSync(join(runs, 'source.json'), JSON.stringify({ root: playRoot, ...stamp, ...(base && { against: opt('against', '') }) }));
  const todo = made.flatMap((h) => Array.from({ length: seeds }, (_, i) => ({ h, seed: i + 1 }))).filter(({ h, seed }) => !existsSync(join(runs, `${h.id}-seed${seed}.json`)));
  console.error(`[live] ${label}: ${todo.length} runs on ${workers} workers, ${playRoot} (${stamp.commit})`);
  const worker = async () => {
    const node = new NodeWorker({ root: playRoot, maxMemory: 4096, runsPerProcess: 8, timeout: 10 });
    while (todo.length) {
      const { h, seed } = todo.shift()!;
      for (let waited = 0; loadavg()[0] > maxLoad && waited < 600; waited += 10) await sleep(10_000);
      const file = JSON.parse(readFileSync(join(out, 'heroes', `${h.id}.json`), 'utf8')) as CheckpointFile;
      // Act I and III by seed (tierAct's first two): the depth test's Act V too, for 2 seeds a hero.
      const data = atTier(file, h.cls, h.tier, tierAct(seed));
      if (merc === 'none') delete data.checkpoint.mercs?.[h.cls];
      const plan = HARNESS_BUILD[h.archetype] ?? h.archetype;
      // --god (the DPS test): monsters' blows do nothing and she stands where the tier puts her (afkFrom from the save's
      // act, job.ts), so what she deals is her build's, not the bot's steering or her survival.
      const settings: Settings = { minutes: 12, timeout: 10, cow: false, continueRun: 0, savedStarts: 0, equip: false, afkFrom: god ? 1 : 0, bare: false, carryKit: '', replay: '', seed: 1, trace: 0, traceDetail: null, pinMath: true, fromSave: { point: 'terror', climb: false }, revives: god ? 0 : 99, wade: !god, ...(step && { stepIn: true }), ...(merc && merc !== 'none' && { merc }), ...(mercGear && { mercGear }), saveTo: '', stamp };
      const job: Job = { id: `${h.id}-seed${seed}`, cls: h.cls, build: plan, mode: god ? 'god' : 'kite', difficulty: 'normal', run: seed, saveAs: plan, saved: { file: join(out, 'heroes', `${h.id}.json`), data, notes: [] } };
      let record: any = await node.play(job, settings);
      if (record.error) record = { ...(await node.play(job, settings)), firstError: record.error };
      writeFileSync(join(runs, `${h.id}-seed${seed}.json`), JSON.stringify(record));
      const row = depthRowOf({ way: 'off', archetype: h.archetype, cls: h.cls, tier: h.tier, seed }, record);
      console.error(`[live] ${label} ${job.id} T${h.tier}: ${row.error ? `ERROR ${row.error}` : `${row.kpm} kills/min (live ${Math.round(h.kp)}), ${row.deaths} deaths`} (${todo.length} left)`);
    }
  };
  const stop = () => {
    for (const child of children) child.kill('SIGKILL');
    process.exit(130);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await Promise.all(Array.from({ length: Math.min(workers, todo.length) }, worker));
  for (const child of children) child.kill('SIGTERM');
  if (base?.made && !flag('keep')) {
    // Its workers gone before their folder goes.
    for (let waited = 0; children.size && waited < 30; waited++) await sleep(1000);
    base.remove();
  }
}

/** --report: by class and band, live against each label's replay. */
function report() {
  const { made } = JSON.parse(readFileSync(join(out, 'heroes', 'heroes.json'), 'utf8')) as { made: Made[] };
  const labels = readdirSync(out).filter((n) => n.startsWith('runs-')).map((n) => n.slice(5));
  const rows: Record<string, (DepthRow & { id: string })[]> = {};
  for (const label of labels) {
    rows[label] = [];
    for (const h of made) {
      for (const name of readdirSync(join(out, `runs-${label}`)).filter((n) => n.startsWith(`${h.id}-seed`))) {
        const seed = Number(name.match(/seed(\d+)/)![1]);
        const row = depthRowOf({ way: 'off', archetype: h.archetype, cls: h.cls, tier: h.tier, seed }, JSON.parse(readFileSync(join(out, `runs-${label}`, name), 'utf8')));
        if (row.outcome !== 'error') rows[label].push({ ...row, id: h.id });
      }
    }
  }
  const f = (n: number | null, p = 0) => (n === null ? '–' : n.toFixed(p));
  const per1k = (rs: DepthRow[]) => {
    const kills = rs.reduce((n, r) => n + r.kills, 0);
    return kills ? (rs.reduce((n, r) => n + r.deaths, 0) / kills) * 1000 : null;
  };
  const lines = [
    '# Live heroes, replayed',
    '',
    `Written by \`node tools/harness/live-heroes.ts\` (HOR-4942): ${made.length} live heroes off the leaderboard's backup (Softcore runs that count, a record kept), spread from slow to fast in each class and band, each played at her own tier with her build, gear and charms (her mercenary at home), 99 Resurrects, the bot by her archetype. Labels: ${labels.map((l) => `${l} (${JSON.parse(readFileSync(join(out, `runs-${l}`, 'source.json'), 'utf8')).commit})`).join(', ')}. No player is named.`,
    '',
  ];
  if (made.some((h) => h.band.startsWith('x'))) return wall(made, rows, labels);
  for (const band of LIVE_BANDS) {
    const classes = [...new Set(made.filter((h) => h.band === band.id).map((h) => h.cls))].sort();
    const kpOf = (label: string, cls: string) => median(rows[label].filter((r) => r.cls === cls && made.find((h) => h.id === r.id)!.band === band.id).map((r) => r.kpm));
    lines.push(`## Tiers ${band.from}-${band.to}`, '', `| Class | Heroes | Live kills/min | ${labels.map((l) => `${l}: kills/min | ×median class | deaths/1k`).join(' | ')} |`, `| -- | --: | --: | ${labels.map(() => '--: | --: | --:').join(' | ')} |`);
    const mids = Object.fromEntries(labels.map((l) => [l, median(classes.flatMap((c) => (kpOf(l, c) === null ? [] : [kpOf(l, c)!])))]));
    for (const cls of classes) {
      const hs = made.filter((h) => h.cls === cls && h.band === band.id);
      const cells = labels.map((l) => {
        const rs = rows[l].filter((r) => hs.some((h) => h.id === r.id));
        const k = median(rs.map((r) => r.kpm));
        return `${f(k)} | ${k !== null && mids[l] ? (k / mids[l]!).toFixed(2) : '–'} | ${f(per1k(rs), 1)}`;
      });
      lines.push(`| ${cls} | ${hs.length} | ${f(median(hs.map((h) => h.kp)))} | ${cells.join(' | ')} |`);
    }
    lines.push('');
  }
  if (opt('base', '')) lines.push(...baseLines(made, rows, labels, opt('base', '')));
  writeFileSync(join(out, 'live-heroes.md'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

/**
 * The wall test's report: each class's deepest heroes at their best tier and each step above it, by label: cleared
 * runs, runs she died in, deaths per 1,000 kills, kills a minute (her live one beside it at her best), what killed her
 * (by element) and what dealt her damage, so what stops her climbing reads off it: the timer or deaths, and of what.
 */
function wall(made: Made[], rows: Record<string, (DepthRow & { id: string })[]>, labels: string[]) {
  const steps = [...new Set(made.map((h) => h.band))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const f = (n: number | null, p = 0) => (n === null ? '–' : n.toFixed(p));
  const top = (parts: Record<string, number>, n = 3) => Object.entries(parts).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${Math.round(v)}%`).join(', ');
  const lines = [
    '# The wall test',
    '',
    `Written by \`node tools/harness/live-heroes.ts\` (HOR-4942): each class's ${new Set(made.map((h) => h.id.replace(/-x.*$/, ''))).size / new Set(made.map((h) => h.cls)).size} deepest live heroes (one a player), each played with her build, gear and charms at her best tier and at ${steps.slice(1).join(', ')} it, 99 Resurrects so each death counts, the bot by her archetype. Labels: ${labels.join(', ')}. No player is named.`,
    '',
  ];
  for (const label of labels) {
    lines.push(`## ${label}`, '', '| Class | Step | Tiers | Cleared | Died in | Deaths/1k kills | Kills/min (live at best) | Killing blows | Her damage |', '| -- | -- | -- | --: | --: | --: | --: | -- | -- |');
    for (const cls of [...new Set(made.map((h) => h.cls))].sort()) {
      for (const step of steps) {
        const hs = made.filter((h) => h.cls === cls && h.band === step);
        const rs = rows[label].filter((r) => hs.some((h) => h.id === r.id));
        if (!rs.length) continue;
        const kills = rs.reduce((n, r) => n + r.kills, 0);
        const deaths = rs.reduce((n, r) => n + r.deaths, 0);
        const elements: Record<string, number> = {};
        for (const r of rs) for (const k of r.killers) elements[k.element] = (elements[k.element] ?? 0) + 1;
        const killers = Object.values(elements).reduce((n, v) => n + v, 0) || 1;
        const dealt: Record<string, number> = {};
        for (const r of rs) for (const [k, v] of Object.entries(r.dealt)) dealt[k] = (dealt[k] ?? 0) + v / rs.length;
        const tiers = hs.map((h) => h.tier);
        lines.push(
          `| ${cls} | ${step} | ${Math.min(...tiers)}-${Math.max(...tiers)} | ${rs.filter((r) => r.outcome === 'cleared').length}/${rs.length} | ${rs.filter((r) => r.deaths > 0).length}/${rs.length} | ${kills ? f((deaths / kills) * 1000, 1) : '–'} | ${f(median(rs.map((r) => r.kpm)))}${step === steps[0] ? ` (${f(median(hs.map((h) => h.kp)))})` : ''} | ${deaths ? top(Object.fromEntries(Object.entries(elements).map(([k, v]) => [k, (v / killers) * 100]))) : '–'} | ${top(Object.fromEntries(Object.entries(dealt).map(([k, v]) => [k, v * 100])))} |`,
        );
      }
    }
    lines.push('');
  }
  if (opt('base', '')) lines.push(...baseLines(made, rows, labels, opt('base', '')));
  writeFileSync(join(out, 'wall.md'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

/** --report --base: each other label's classes against the base label's (liveHeroes.ts againstBase). */
function baseLines(made: Made[], rows: Record<string, (DepthRow & { id: string })[]>, labels: string[], base: string): string[] {
  if (!labels.includes(base)) throw new Error(`--base ${base}: no runs-${base}/ in ${out} (${labels.join(', ')})`);
  const f = (n: number | null, p = 2) => (n === null ? '–' : n.toFixed(p));
  const lines: string[] = [];
  for (const label of labels.filter((l) => l !== base)) {
    const classes = againstBase(made, rows[base], rows[label]);
    const bands = [...new Set(classes.flatMap((c) => c.bands.map((b) => b.band)))];
    lines.push(
      `## ${label} against ${base}`,
      '',
      `Each hero (her tier or step its own) on ${label} against the same hero on ${base}, as docs/working.md reads a class against livecode: her kills a minute (her seeds both played: the same acts, the same monsters) over ${base}'s, and the class's the geometric mean of its heroes', with its 95% range. A class whose range holds ×1.00 hasn't moved, as far as these runs can tell; more seeds narrow it.`,
      '',
      `| Class | Heroes | Kills/min × | 95% range | ${bands.join(' | ')} | Deaths/1k kills, ${base} → ${label} | Cleared, ${base} → ${label} |`,
      `| -- | --: | --: | -- | ${bands.map(() => '--:').join(' | ')} | -- | -- |`,
    );
    for (const c of classes) {
      const at = (band: string) => c.bands.find((b) => b.band === band)?.ratio ?? null;
      lines.push(
        `| ${c.cls} | ${c.heroes} | ${c.ratio === null ? '–' : `×${f(c.ratio)}`} | ${c.range ? `×${f(c.range[0])} to ×${f(c.range[1])}` : '–'} | ${bands.map((b) => (at(b) === null ? '–' : `×${f(at(b))}`)).join(' | ')} | ${f(c.deaths.base, 1)} → ${f(c.deaths.label, 1)} | ${c.cleared.base[0]}/${c.cleared.base[1]} → ${c.cleared.label[0]}/${c.cleared.label[1]} |`,
      );
    }
    lines.push('');
  }
  return lines;
}

/**
 * --dps: the DPS test's report, each hero (a --popular build, a wall test's hero) at each tier or step she was played
 * at, with --god. A --popular build was played alone too ('-solo'): her kills, boss, field and sources are from those;
 * any other hero's from her own runs.
 */
function dpsReport() {
  const { made } = JSON.parse(readFileSync(join(out, 'heroes', 'heroes.json'), 'utf8')) as { made: Made[] };
  const label = opt('label', readdirSync(out).find((n) => n.startsWith('runs-'))?.slice(5) ?? '');
  const runs = join(out, `runs-${label}`);
  const of = (id: string) =>
    readdirSync(runs)
      .filter((n) => n.startsWith(`${id}-seed`))
      .map((n) => dpsRun(JSON.parse(readFileSync(join(runs, n), 'utf8'))))
      .filter((r): r is DpsRun => !!r);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const m = (n: number | null) => (n === null ? '–' : n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : `${(n / 1e6).toFixed(1)}M`);
  // Each hero once a tier or step (a --popular build's '-solo' beside her), by her build's name and then her tier.
  const heroes = made
    .filter((h) => !h.id.endsWith('-solo'))
    .map((h) => ({ h, build: h.id.replace(/-(t\d+|x[\d.]+)$/, '') }))
    .sort((a, b) => a.build.localeCompare(b.build) || a.h.tier - b.h.tier);
  const tiers = [...new Set(made.map((h) => h.tier))].sort((a, b) => a - b);
  const popular = made.some((h) => h.id.endsWith('-solo'));
  const json: Record<string, unknown>[] = [];
  const lines = [
    '# The DPS test',
    '',
    `Written by \`node tools/harness/live-heroes.ts --dps\` (HOR-4942): ${popular ? `each class's most played archetypes among players at Terror ${opt('from', '50')}+, each played by one real hero (her points, gear, charms, Charsi's ranks, Cain's gifts and mercenary), standing in god mode at Terror ${tiers.join(', ')}, the same acts and seeds for every build` : `each picked live hero (her points, gear, charms, Charsi's ranks, Cain's gifts and mercenary) at her tier, standing in god mode, the same acts and seeds for every hero; "alone" is empty, as only a --popular build is played without her mercenary`}. Damage a second counts each monster's life left (no overkill), past the run's first minute and before its last. "Field" is the monsters standing on average: the waves top it up toward 80-150 as she kills, so a field well under that means the waves' pace capped her, not her damage. Label ${label}. No player is named.`,
    '',
    `| ${popular ? 'Build' : 'Hero'} | Tier | Damage/s${popular ? ', with merc' : ''} | alone | Kills/s${popular ? ', alone' : ''} | Act boss s${popular ? ', alone' : ''} | Field${popular ? ', alone' : ''} | Her damage${popular ? ' (alone)' : ''} |`,
    '| -- | --: | --: | --: | --: | --: | --: | -- |',
  ];
  for (const { h, build } of heroes) {
    const withMerc = of(h.id);
    const alone = of(`${h.id}-solo`);
    if (!withMerc.length && !alone.length) continue;
    // Her kills, boss, field and sources: alone where she was played alone, else her own runs.
    const own = alone.length ? alone : withMerc;
    const sources: Record<string, number> = {};
    for (const r of own) {
      const total = Object.values(r.sources).reduce((a, b) => a + b, 0) || 1;
      for (const [k, v] of Object.entries(r.sources)) sources[k] = (sources[k] ?? 0) + v / total / own.length;
    }
    const top = Object.entries(sources).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ');
    const row = {
      build,
      tier: h.tier,
      withMerc: mean(withMerc.map((r) => r.horde)),
      alone: mean(alone.map((r) => r.horde)),
      kills: mean(own.map((r) => r.kills)),
      boss: mean(own.flatMap((r) => (r.boss === null ? [] : [r.boss]))),
      alive: mean(own.map((r) => r.alive)),
      sources,
    };
    json.push(row);
    lines.push(`| ${build} | ${h.tier} | ${m(row.withMerc)} | ${m(row.alone)} | ${row.kills?.toFixed(1) ?? '–'} | ${row.boss?.toFixed(0) ?? '–'} | ${row.alive?.toFixed(0) ?? '–'} | ${top} |`);
  }
  writeFileSync(join(out, 'dps.md'), lines.join('\n') + '\n');
  writeFileSync(join(out, 'dps.json'), JSON.stringify({ label, rows: json }, null, 1));
  console.log(lines.join('\n'));
}

/** --kits: the picks in each gear kit (liveHeroes.ts GEAR_KITS), each a folder of its own, kit-<name>/picks.json. */
function kits() {
  const names = opt('kits', '').split(',').filter(Boolean) as GearKit[];
  const unknown = names.filter((k) => !(GEAR_KITS as readonly string[]).includes(k));
  if (!names.length || unknown.length) throw new Error(`--kits takes ${GEAR_KITS.join(',')}${unknown.length ? `, not ${unknown.join(',')}` : ''}`);
  const picks = JSON.parse(readFileSync(join(out, 'picks.json'), 'utf8')) as LiveHero[];
  for (const kit of names) {
    const dir = join(out, `kit-${kit}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'picks.json'), JSON.stringify(picks.map((h) => ({ ...h, hero: kitHero(h.hero, kit) }))));
    console.error(`[live] ${picks.length} heroes in kit ${kit}: ${join(dir, 'picks.json')}`);
  }
}

if (flag('pick')) await pick();
else if (opt('kits', '')) kits();
else if (flag('saves')) makeSaves();
else if (flag('play')) await play();
else if (flag('dps')) dpsReport();
else if (flag('report')) report();
else throw new Error('--pick, --kits, --saves, --play, --dps or --report');
