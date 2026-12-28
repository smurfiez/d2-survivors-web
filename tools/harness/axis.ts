/**
 * The balance axes (HOR-2215's next steps, the user's 22 Oct): what the gate (gate.ts) can't say with its one smart
 * build a class and whatever gear drops, and the immunities it sees only in deaths and tiers. Report-only: no bands.
 *
 *   builds  each of the 20 D2 archetypes (tools/balance/ladder.ts ARCHETYPES) plays the gate's arms as its own build
 *           (targets.ts GATE_ARMS, matrix.ts --builds <class>:<plan>, the plans in builds.ts): its careers from Normal's
 *           Act I to Hell's Baal, a god-mode career where none killed him (flagged), then its Terror push and standing
 *           still in Hell and Terror tier 1 as those heroes. Rows by build.
 *   gear    each class's Terror hero (a career's save, as the gate's push starts her) pushed in four fixed kits
 *           (matrix.ts --gear-kit, harnessHand.ts wearKit): her own as the career left her, poor (a typical player's
 *           Normal magic), typical (the same slots of Hell's magic) and best (ENDGAME's: Hell's rare or better in every
 *           slot), none swapped for what she finds. Rows by kit and class: what gear is worth by tier.
 *
 * Every push's tiers carry the probe's immunity tally (balanceProbe.ts Immunity, driver.ts immunitySince): the share of
 * her damage an immunity stopped or a resistance took off, by build and tier, and how long the elites immune to her
 * lived against the rest.
 *
 * Usage:
 *   node tools/harness/axis.ts builds [--archetypes javazon,blizzard] [--careers 2] [--runs 3] [--workers N] [--out dir]
 *   node tools/harness/axis.ts gear [--checkpoints dir] [--runs 3] [--workers N] [--out dir]
 *     --archetypes   ARCHETYPES ids (default all 20); a class's alone as class:id where two share one
 *     --careers      careers a build (default 2): its heroes
 *     --runs         the push's and standing still's runs a build, or a class and kit (default 3)
 *     --checkpoints  gear: the folder her career's saves are in (matrix.ts's: default this checkout's), e.g. a gate's
 *     --out          default tools/harness/reports/<date>-axis-<axis>; runs already there are kept (matrix.ts)
 *     --report       plays nothing: the rows of what --out holds
 *     --ladder       builds: the arena ladder's rows for the scorecard's damage (default this checkout's
 *                    tools/harness/reports/ladder/archetypes.json, as npm run balance:ladder writes it)
 *     --against      builds: another builds axis's folder (another commit's: live's against a batch's), each build both
 *                    have set against it: Hell's Baal, the push's tier and kills, standing in Terror tier 1, deaths
 *     --reuse-stale  every matrix.ts keeps the runs --out holds from other harness code (an axis resumed after a
 *                    harness fix that doesn't touch them), and says so
 * It writes <out>/<axis>.md and <axis>.json.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFor, playedClasses } from './builds.ts';
import { archetypesIn, deathsOf, immunity, isGod, lowQuarter, PLAN_OF, pushTier, SCORE_READS, stoodFor, tierKills, tierMinutes, TIER_BUCKETS, verdictOf, whyDied, wonOn } from './axisRows.ts';
import type { CurveRun } from './curves.ts';
import { ARM_ARGS, CLASSES, GATE_ARMS, medianOf } from './targets.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = fileURLToPath(new URL('../..', import.meta.url));
const today = new Date().toLocaleDateString('sv');
const axis = args[0];
if (axis !== 'builds' && axis !== 'gear') throw new Error('usage: node tools/harness/axis.ts builds|gear [--runs 3] [--workers N] [--out dir] [--report] (see its header)');
const out = resolve(opt('out', join(root, 'tools/harness/reports', `${today}-axis-${axis}`)));
const runs = opt('runs', '3');
const workers = opt('workers', '');
const pass = workers ? ['--workers', workers] : [];

let child: ChildProcess[] = [];
const stop = () => {
  for (const c of child) c.kill('SIGTERM');
  process.exit(130);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

/** Runs matrix.ts with `argv`, its output through; resolves with its exit code. */
function matrix(argv: string[]): Promise<number> {
  console.error(`[axis] node tools/harness/matrix.ts ${argv.map((a) => (a.startsWith(root) ? relative(root, a) : a)).join(' ')}`);
  const proc = spawn(process.execPath, [join(root, 'tools/harness/matrix.ts'), ...argv, ...(flag('reuse-stale') ? ['--reuse-stale'] : [])], { cwd: root, stdio: 'inherit' });
  child.push(proc);
  return new Promise((done) => proc.on('exit', (code) => done(code ?? 1)));
}

/** The run records in `dir` (matrix.ts writes one JSON a run, and matrix.json). */
function records(dir: string): CurveRun[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'matrix.json')
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as CurveRun);
}

const armArgs = (id: string) => GATE_ARMS.find((a) => a.id === id)!.args;

const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : '–');
const pct1 = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '–');
const secs = (x: number) => (x === Infinity ? 'never' : Number.isFinite(x) ? String(Math.round(x)) : '–');
const num = (x: number, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '–');
const within = (xs: number[]) => (xs.length ? `${xs.filter((s) => s <= 90).length} of ${xs.length}` : '–');

function write(lines: string[], json: unknown) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${axis}.md`), lines.join('\n') + '\n');
  writeFileSync(join(out, `${axis}.json`), JSON.stringify(json, null, 1));
  console.log(lines.join('\n'));
}

// ---- builds ----

// The Warlock's only where the extraction installs him (builds.ts playedClasses), as the ladder lists him (HOR-4429).
const PLAYED = playedClasses();
const ARCHETYPES = archetypesIn(readFileSync(join(root, 'tools/balance/ladder.ts'), 'utf8')).filter((a) => PLAYED.includes(a.cls));
if (!ARCHETYPES.length) throw new Error('no ARCHETYPES read off tools/balance/ladder.ts');

/** A build of the axis: its archetype, name, class and builds.ts plan. */
type AxisBuild = { archetype: string; name: string; cls: string; plan: string; key: string };
const own = (b: { cls: string; plan: string }) => (r: CurveRun) => r.cls === b.cls && r.build === b.plan;

/** Each build's rows from a builds axis's folder `dir`: its careers, push and standing still. */
function rowsOf(dir: string, list: AxisBuild[]) {
  const career = records(join(dir, 'career'));
  const god = records(join(dir, 'career-god'));
  const push = records(join(dir, 'terror-push'));
  const stillHell = records(join(dir, 'still-hell'));
  const stillTerror = records(join(dir, 'still-terror'));
  return list.map((b) => {
    const c = career.filter(own(b));
    const p = push.filter(own(b));
    return {
      ...b,
      careers: c.length,
      normal: c.filter((r) => wonOn(r, 'normal')).length,
      nightmare: c.filter((r) => wonOn(r, 'nightmare')).length,
      hell: c.filter((r) => wonOn(r, 'hell')).length,
      deaths: c.length ? c.reduce((s, r) => s + deathsOf(r), 0) / c.length : NaN,
      god: god.some(own(b)) || p.some(isGod),
      tiers: p.map(pushTier),
      tier: medianOf(p.map(pushTier)),
      kills: medianOf(p.map(tierKills)),
      stillHell: stillHell.filter(own(b)).map(stoodFor),
      stillTerror: stillTerror.filter(own(b)).map(stoodFor),
      died: whyDied([...c, ...p]),
      immunity: immunity(p),
      byTier: Object.fromEntries(TIER_BUCKETS.map(([label, lo, hi]) => [label, immunity(p, lo, hi)])),
      errors: [...c, ...p, ...stillHell.filter(own(b)), ...stillTerror.filter(own(b))].filter((r) => r.error).length,
    };
  });
}

async function builds() {
  const careers = opt('careers', '2');
  const named = opt('archetypes', '').split(',').filter(Boolean);
  const list: AxisBuild[] = ARCHETYPES.filter((a) => !named.length || named.includes(a.id) || named.includes(`${a.cls}:${a.id}`)).map((a) => {
    const plan = PLAN_OF[a.id] ?? a.id;
    if (!buildFor(a.cls, plan)) throw new Error(`no builds.ts plan ${plan} for the ${a.name} (${a.cls})`);
    return { archetype: a.id, name: a.name, cls: a.cls, plan, key: `${a.cls}:${plan}` };
  });

  if (!flag('report')) {
    const keys = list.map((b) => b.key).join(',');
    const started = Date.now();
    // The careers: each build's heroes, then a god-mode career for a build none of whose careers killed Hell's Baal.
    await matrix(['--builds', keys, '--modes', 'kite', ...armArgs('career'), '--runs', careers, '--out', join(out, 'career'), ...pass]);
    const careerRuns = records(join(out, 'career'));
    const missing = list.filter((b) => !careerRuns.filter(own(b)).some((r) => !!r.career?.reached?.includes('terror')));
    if (missing.length) {
      console.error(`[axis] no career killed Hell's Baal for ${missing.map((b) => b.name).join(', ')}: a god-mode career each (flagged)`);
      await matrix(['--builds', missing.map((b) => b.key).join(','), '--modes', 'god', ...armArgs('career'), '--runs', '1', '--out', join(out, 'career-god'), ...pass]);
    }
    // Then the arms from them: the push, and standing still beside it on a few workers.
    const few = workers ? String(Math.max(1, Math.floor(Number(workers) / 4))) : '2';
    await Promise.all([
      matrix(['--builds', keys, ...ARM_ARGS.slice(2), ...armArgs('terror-push'), '--runs', runs, '--out', join(out, 'terror-push'), ...pass]),
      (async () => {
        for (const arm of ['still-hell', 'still-terror']) await matrix(['--builds', keys, ...ARM_ARGS.slice(2), ...armArgs(arm), '--runs', runs, '--out', join(out, arm), '--workers', few]);
      })(),
    ]);
    console.error(`[axis] played in ${((Date.now() - started) / 60_000).toFixed(1)} minutes`);
  }

  const rows = rowsOf(out, list);
  // --against: the same builds in another axis's folder, before → after.
  const against = opt('against', '');
  const before = against ? rowsOf(resolve(against), list) : [];
  const versus = before.flatMap((a, i) => (a.careers && rows[i].careers ? [{ a, b: rows[i] }] : []));

  // The scorecard: four reads of each build, the bot's three and the arena's (no bot), each ranked among the builds.
  const ladder = ladderRows(opt('ladder', join(root, 'tools/harness/reports/ladder/archetypes.json')));
  const arena = (id: string, stage: string) => ladder.find((l) => l.archetype === id && l.stage === stage);
  const reads = rows.map((r) => ({
    progress: r.careers ? r.hell / r.careers : NaN,
    push: r.tier,
    damage: arena(r.archetype, 'terror1')?.killsX ?? NaN,
    survival: medianOf(r.stillTerror),
  }));
  const keys = SCORE_READS;
  const low = Object.fromEntries(keys.map((k) => [k, lowQuarter(reads.map((x) => x[k]))])) as Record<(typeof keys)[number], (x: number) => boolean>;
  const cards = rows.map((r, i) => {
    const lows = keys.filter((k) => low[k](reads[i][k]));
    const verdict = verdictOf(lows);
    return { ...r, reads: reads[i], boss: arena(r.archetype, 'terror1')?.bossX ?? NaN, lows, verdict };
  });
  write(
    [
      `# The builds axis, ${today}`,
      '',
      `${list.length} builds (tools/balance/ladder.ts ARCHETYPES), ${careers} careers and ${runs} push and standing runs each, the gate's arms (targets.ts GATE_ARMS). From \`${relative(root, out)}\`. Report-only.`,
      '',
      '## The scorecard',
      '',
      `Four reads of each build, each ranked among the ${list.length}: **progress**, its careers that killed Hell's Baal (the bot's); **push**, its median Terror tier (the bot's); **damage**, its kills in the arena's Terror tier 1 as a multiple of the median build's (tools/balance/ladder.ts, no bot${ladder.length ? '' : ': no ladder rows found, run npm run balance:ladder'}); **survival**, its median seconds standing still in Terror tier 1 (the bot's, its merc fighting). A read in its bottom quarter is low. Low on two or more: **underperforming**. Low on progress alone points at the bot or its gear more than the build; low on damage alone, a build that lives on the rest. (g): its push and Terror tier 1 start as a god-mode career's hero.`,
      '',
      "| Build | Class | Hell's Baal | Push tier | Arena kills ×median | Arena boss ×median | Terror 1 stood s | Low on | Verdict |",
      '|---|---|---|---|---|---|---|---|---|',
      ...cards.map(
        (c) =>
          `| ${c.name}${c.god ? ' (g)' : ''} | ${c.cls} | ${c.hell} of ${c.careers} | ${num(c.tier, 1)} | ${num(c.reads.damage, 2)} | ${num(c.boss, 2)} | ${secs(c.reads.survival)} | ${c.lows.join(', ') || '–'} | ${c.verdict || '–'} |`,
      ),
      '',
      ...(versus.length
        ? [
            `## Against \`${relative(root, resolve(against))}\``,
            '',
            "Each build both axes played, that folder's → this one's: its careers that killed Hell's Baal, its push's median tier and kills a minute, its median seconds standing in Terror tier 1 (never: she stood the 10 minutes) and its deaths a career. (g): a god-mode career's hero.",
            '',
            "| Build | Class | Hell's Baal | Push tier | Kills/min | Terror 1 stood s | Deaths a career |",
            '|---|---|---|---|---|---|---|',
            ...versus.map(
              ({ a, b }) =>
                `| ${b.name} | ${b.cls} | ${a.hell} of ${a.careers} → ${b.hell} of ${b.careers} | ${num(a.tier, 1)}${a.god ? ' (g)' : ''} → ${num(b.tier, 1)}${b.god ? ' (g)' : ''} | ${num(a.kills)} → ${num(b.kills)} | ${secs(medianOf(a.stillTerror))} → ${secs(medianOf(b.stillTerror))} | ${num(a.deaths, 1)} → ${num(b.deaths, 1)} |`,
            ),
            '',
          ]
        : []),
      '## By build',
      '',
      "Careers: those that killed each difficulty's Baal; deaths a career. Push: each run's tier reached (where she died, or was at 120 world minutes), their median and kills a minute. Standing still: each run's seconds to death, and how many died within 1:30 (the gate's limit). **(g)**: the push and Terror tier 1 start as a god-mode career's hero (no career of the build killed Hell's Baal).",
      '',
      '| Build | Class | Baal N / NM / Hell | Deaths | Push tiers | Median | Kills/min | Still Hell s | ≤1:30 | Still Terror 1 s | ≤1:30 |',
      '|---|---|---|---|---|---|---|---|---|---|---|',
      ...rows.map(
        (r) =>
          `| ${r.name}${r.god ? ' (g)' : ''} | ${r.cls} | ${r.normal} / ${r.nightmare} / ${r.hell} of ${r.careers} | ${num(r.deaths, 1)} | ${r.tiers.map((t) => num(t)).join(', ') || '–'} | ${num(r.tier, 1)} | ${num(r.kills)} | ${r.stillHell.map(secs).join(', ') || '–'} | ${within(r.stillHell)} | ${r.stillTerror.map(secs).join(', ') || '–'} | ${within(r.stillTerror)} |`,
      ),
      '',
      '## Why they die',
      '',
      "Every death of the build's careers and push, by its killing blow as the death screen tells it (balanceProbe.ts ProbeDeath.cause): a one-shot is a blow that alone took more than her life; elites are champions, uniques, their minions and act bosses.",
      '',
      '| Build | Deaths | One-shots | To elites | Elements | Killers |',
      '|---|---|---|---|---|---|',
      ...rows.map((r) => `| ${r.name} | ${r.died.deaths} | ${pct(r.died.oneShot)} | ${pct(r.died.elite)} | ${r.died.elements.join(', ') || '–'} | ${r.died.killers.join(', ') || '–'} |`),
      '',
      '## Immunities on the push',
      '',
      "Of the damage her hits (and her summons', not her merc's) would deal at no resistance, the share an immunity stopped whole, and the share a resistance under 100 took off (balanceProbe.ts Immunity), over her push's tiers. Elites are champions, uniques and act bosses slain: the seconds from arrival to death of those immune to one of her hits, against the rest.",
      '',
      "| Build | Tiers | Lost to immunity | Lost to resistance | Immunity at 1-5 | 6-10 | 11-15 | 16+ | Immune elites slain | Their seconds | Other elites' |",
      '|---|---|---|---|---|---|---|---|---|---|---|',
      ...rows.map(
        (r) =>
          `| ${r.name} | ${r.immunity.tiers} | ${pct1(r.immunity.immune)} | ${pct(r.immunity.resisted)} | ${TIER_BUCKETS.map(([label]) => pct1(r.byTier[label].immune)).join(' | ')} | ${r.immunity.immuneElites} | ${num(r.immunity.immuneElite)} | ${num(r.immunity.otherElite)} |`,
      ),
      ...(rows.some((r) => r.errors) ? ['', `Errored runs: ${rows.filter((r) => r.errors).map((r) => `${r.name} ${r.errors}`).join(', ')}.`] : []),
    ],
    { date: today, careers: Number(careers), runs: Number(runs), rows: cards },
  );
}

/** The arena ladder's rows (tools/balance/ladder.ts Row, written to its archetypes.json): each build's kills and boss damage by stage, as multiples of the stage's median. */
function ladderRows(file: string): { archetype: string; stage: string; killsX: number; bossX: number }[] {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}

// ---- gear ----

const KITS = ['own', 'poor', 'typical', 'best'] as const;
const KIT_NAMES: Record<(typeof KITS)[number], string> = {
  own: 'her own, as the career left her',
  poor: "poor: a typical player's Normal magic (weapon, helm, armour, belt, boots, amulet, a ring)",
  typical: "typical: the same slots of Hell's magic",
  best: "best: ENDGAME's, Hell's rare or better in every slot",
};

async function gear() {
  const checkpoints = opt('checkpoints', '');
  if (!flag('report')) {
    const started = Date.now();
    // The four kits side by side, each on a share of the workers.
    const share = workers ? String(Math.max(1, Math.floor(Number(workers) / KITS.length))) : '';
    await Promise.all(
      KITS.map((kit) => matrix([...ARM_ARGS, ...armArgs('terror-push'), '--gear-kit', kit, '--runs', runs, ...(checkpoints ? ['--checkpoints', checkpoints] : []), '--out', join(out, kit), ...(share ? ['--workers', share] : [])])),
    );
    console.error(`[axis] played in ${((Date.now() - started) / 60_000).toFixed(1)} minutes`);
  }
  const byKit = Object.fromEntries(KITS.map((kit) => [kit, records(join(out, kit))])) as Record<(typeof KITS)[number], CurveRun[]>;
  const rows = KITS.map((kit) => {
    const rs = byKit[kit];
    return {
      kit,
      runs: rs.length,
      tier: medianOf(rs.map(pushTier)),
      kills: medianOf(rs.map(tierKills)),
      classes: Object.fromEntries(CLASSES.map((cls) => [cls, rs.filter((r) => r.cls === cls).map(pushTier)])),
      minutes: Object.fromEntries(TIER_BUCKETS.map(([label, lo, hi]) => [label, tierMinutes(rs, lo, hi)])),
      god: [...new Set(rs.filter(isGod).map((r) => r.cls))],
      worn: Object.fromEntries(CLASSES.map((cls) => [cls, rs.find((r) => r.cls === cls)?.gearKit?.worn ?? null])),
      errors: rs.filter((r) => r.error).length,
    };
  });
  write(
    [
      `# The gear axis, ${today}`,
      '',
      `Each class's Terror hero (her career's save${checkpoints ? ` from \`${relative(root, resolve(checkpoints)) || checkpoints}\`` : ''}, the gate's smart build) on the push in four fixed kits, ${runs} runs each, never swapping them for what she finds (matrix.ts --gear-kit, harnessHand.ts wearKit). The kits: ${KITS.map((k) => KIT_NAMES[k]).join('; ')}. From \`${relative(root, out)}\`. Report-only.`,
      '',
      '## By kit',
      '',
      "The tier reached (where she died, or was at 120 world minutes): the median of every run, and each class's runs. Then the world minutes a tier took to clear (median), by tier.",
      '',
      `| Kit | Runs | Median tier | Kills/min | ${CLASSES.map((c) => c.slice(0, 3)).join(' | ')} | ${TIER_BUCKETS.map(([l]) => `Minutes ${l}`).join(' | ')} |`,
      `|---|---|---|---|${CLASSES.map(() => '---').join('|')}|${TIER_BUCKETS.map(() => '---').join('|')}|`,
      ...rows.map((r) => `| ${r.kit} | ${r.runs} | ${num(r.tier, 1)} | ${num(r.kills)} | ${CLASSES.map((c) => r.classes[c].map((t) => num(t)).join(', ') || '–').join(' | ')} | ${TIER_BUCKETS.map(([l]) => num(r.minutes[l], 1)).join(' | ')} |`),
      '',
      ...(rows.some((r) => r.god.length) ? [`God-mode careers' heroes: ${[...new Set(rows.flatMap((r) => r.god))].join(', ')}.`, ''] : []),
      '## What each class wore',
      '',
      ...rows.flatMap((r) => [`- **${r.kit}**: ${CLASSES.map((c) => `${c} ${r.worn[c] ? Object.values(r.worn[c]!).join(', ') : '–'}`).join('; ')}`]),
      ...(rows.some((r) => r.errors) ? ['', `Errored runs: ${rows.filter((r) => r.errors).map((r) => `${r.kit} ${r.errors}`).join(', ')}.`] : []),
    ],
    { date: today, runs: Number(runs), checkpoints: checkpoints || null, rows },
  );
}

await (axis === 'builds' ? builds() : gear());
