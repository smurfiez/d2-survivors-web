/**
 * The endgame's pay, measured (HOR-8155, HOR-8179): the live heroes' test's picks (live-heroes.ts) played in The Siege
 * and in the Pit, in Node, so the modes' numbers are read on the heroes players hold.
 *
 * Usage (each kit a picks folder of live-heroes.ts's, its saves made with --saves: the hero as worn, kit-noforge/ and
 * any other kit folder beside it):
 *   node tools/harness/siege-pay.ts --siege --label <name> [--kits .,kit-noforge,kit-temper2] [--seeds 2] [--minutes 45] [--workers 3] --out <dir>
 *       a run of The Siege for each hero and seed (Act I, from Terror 1, the class's kept hero with Charsi's own
 *       Resurrects), the bot on into the first red portal at every act boss, never the blue one, so a run ends at a death
 *       past her Resurrects or the gate's fall; its boon hands by driver.ts boonPick's fixed rule. Into
 *       <kit>/siege-<label>/.
 *       --infernal plays The Infernal Siege instead (from SIEGE_PACE.infernalTier, opened on the save); --pick farm takes the red
 *       portals as a farming player does (driver.ts siegePick: the thief's, else a key holder's act, else the first);
 *       --pick cow the Moo Moo Farm's whenever one is offered (HOR-8322), with --leg a Wirt's Leg in her bag from the
 *       start, so Act I's portals hold one.
 *   node tools/harness/siege-pay.ts --pit --label <name> --tiers <kit>:<t,t,...>[;<kit>:...] [--seeds 2] [--workers 3] [--root <checkout>] --out <dir>
 *       each hero at each of her kit's tiers as the Pit (a Terror tier, 99 Resurrects, lost at its 10:00), Acts I, III
 *       and V by seed. Into <kit>/pit-<label>/. --root plays another checkout's game (this one's tools/harness copied in).
 *   node tools/harness/siege-pay.ts --report [--label <name>] --out <dir>
 *       siege-pay.md: per kit and class, The Siege's minutes, deepest tier, how it ended, deaths, jumps, run levels and
 *       boons, and what it paid (items, uniques, gold, keys, thieves and their Burning Essences) a run and an hour; the Pit's clear, Burning
 *       Essences, gold and items a clear and an hour by tier, the gold set against Charsi's ranks.
 * Nothing names a player; the folder stays out of the repo.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceStamp, type CheckpointFile } from './checkpoints.ts';
import { tierAct } from './checkRows.ts';
import { atTier, HARNESS_BUILD, median } from './depthRows.ts';
import { children, NodeWorker } from './headless/pool.ts';
import type { Job, Settings } from './job.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const root = fileURLToPath(new URL('../..', import.meta.url));
if (!opt('out', '')) throw new Error('--out <dir> is needed');
const out = resolve(opt('out', ''));
const kits = opt('kits', '.,kit-noforge,kit-temper2').split(',');
/** A kit folder's name as the record reads it: the hero as worn is "strong", without the Forge "mid". */
const KIT_NAME: Record<string, string> = { '.': 'strong', 'kit-noforge': 'mid', 'kit-temper2': 'temper2' };
const kitName = (kit: string) => KIT_NAME[kit] ?? kit;

interface Made {
  id: string;
  cls: string;
  archetype: string;
  tier: number;
}

const madeOf = (kit: string): Made[] => {
  const file = join(out, kit, 'heroes', 'heroes.json');
  if (!existsSync(file)) throw new Error(`no saves in ${join(out, kit)}: live-heroes.ts --saves --out ${join(out, kit)} first`);
  return (JSON.parse(readFileSync(file, 'utf8')) as { made: Made[] }).made;
};

/** One run to play: a hero of a kit, a seed, The Siege or a Pit tier. */
interface Todo {
  kit: string;
  h: Made;
  seed: number;
  tier: number | null;
  dir: string;
  name: string;
}

async function play(todo: Todo[], minutes: number) {
  // --root: another checkout's game (with this one's tools/harness copied in), as live-heroes.ts --play --root.
  const playRoot = resolve(opt('root', root));
  // The played checkout's own Infernal unlock (siege.ts INFERNAL_UNLOCK, HOR-8728), read from its source: imported, the
  // game's modules came with it, its fonts among them, which Node can't load (HOR-8766: siege-pay stopped at its start).
  const INFERNAL_UNLOCK = Number(/export const INFERNAL_UNLOCK = (\d+)/.exec(readFileSync(join(playRoot, 'src/game/siege/siege.ts'), 'utf8'))?.[1] ?? NaN);
  if (infernal && !Number.isFinite(INFERNAL_UNLOCK)) throw new Error(`no INFERNAL_UNLOCK in ${playRoot}'s siege.ts`);
  const stamp = sourceStamp(playRoot);
  const workers = Math.max(1, Number(opt('workers', '3')));
  console.error(`[siege-pay] ${todo.length} runs on ${workers} workers, ${playRoot} (${stamp.commit})`);
  const worker = async () => {
    const node = new NodeWorker({ root: playRoot, maxMemory: 4096, runsPerProcess: 4, timeout: 30 });
    while (todo.length) {
      const t = todo.shift()!;
      const heroFile = join(out, t.kit, 'heroes', `${t.h.id}.json`);
      const file = JSON.parse(readFileSync(heroFile, 'utf8')) as CheckpointFile;
      const siege = t.tier === null;
      // The Siege needs the tiers open (Game.startSiege); the Pit plays its tier, Act I and III by seed.
      const data = atTier(file, t.h.cls, siege ? 1 : t.tier!, tierAct(t.seed));
      // --infernal: The Infernal Siege opened for her class: Terror 300 cleared (HOR-8728, siege.ts infernalOpen).
      if (siege && infernal) {
        const save = data.checkpoint as any;
        save.terror = { ...save.terror, [t.h.cls]: { ...save.terror?.[t.h.cls], best: Math.max(save.terror?.[t.h.cls]?.best ?? 0, INFERNAL_UNLOCK) } };
      }
      // --leg (HOR-8322): a Wirt's Leg in her bag (items.ts wirtsLeg), so Act I's portals hold the Moo Moo Farm's.
      if (siege && leg) {
        const save = data.checkpoint as any;
        save.inventoryByClass = { ...save.inventoryByClass, [t.h.cls]: [...(save.inventoryByClass?.[t.h.cls] ?? []), { id: `leg-${t.seed}`, base: "Wirt's Leg", type: 'weapon', rarity: 'unique', name: "Wirt's Leg", level: 0, mods: [] }] };
      }
      const plan = HARNESS_BUILD[t.h.archetype] ?? t.h.archetype;
      const settings: Settings = {
        minutes,
        timeout: 30,
        cow: false,
        continueRun: 0,
        savedStarts: 0,
        equip: false,
        afkFrom: 0,
        bare: false,
        carryKit: '',
        replay: '',
        seed: t.seed,
        trace: 0,
        traceDetail: null,
        pinMath: true,
        fromSave: { point: siege ? 'siege' : 'terror', climb: false, ...(siege && infernal && { infernal: true }) },
        ...(siege && pick && { siegePick: pick }),
        // The Siege with her own Resurrects (Charsi's, as a player's run has them), so a run ends where hers would; the
        // Pit with 99, as the live heroes' test plays a tier, a death counted and the tier played on.
        revives: siege ? 0 : 99,
        wade: true,
        saveTo: '',
        stamp,
      };
      const job: Job = { id: t.name, cls: t.h.cls, build: plan, mode: 'kite', difficulty: 'normal', run: t.seed, saveAs: plan, saved: { file: heroFile, data, notes: [] } };
      let record: any = await node.play(job, settings);
      if (record.error) record = { ...(await node.play(job, settings)), firstError: record.error };
      mkdirSync(t.dir, { recursive: true });
      writeFileSync(join(t.dir, `${t.name}.json`), JSON.stringify(record));
      const s = record.siege;
      console.error(`[siege-pay] ${kitName(t.kit)} ${t.name}: ${record.error ? `ERROR ${record.error}` : s ? `${(s.played / 60).toFixed(1)} min, T${s.deepest}, ${s.ended}, run level ${s.runLevel}` : `${record.end?.reason} at ${record.end?.time}`} (${todo.length} left)`);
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
}

const infernal = flag('infernal');
const leg = flag('leg');
const pick = (['farm', 'cow'] as const).find((p) => p === opt('pick', ''));
const seeds = Math.max(1, Number(opt('seeds', '2')));
const label = opt('label', 'base');

/** A run's file name: her class, or her pick's id where the kit holds two heroes of a class (--deep 2), so none overwrites another. */
const heroName = (made: Made[], h: Made) => (made.filter((m) => m.cls === h.cls).length > 1 ? h.id : h.cls);

function siegeTodo(): Todo[] {
  return kits.flatMap((kit) =>
    madeOf(kit).flatMap((h, _, made) =>
      Array.from({ length: seeds }, (_, i) => ({ kit, h, seed: i + 1, tier: null, dir: join(out, kit, `siege-${label}`), name: `${heroName(made, h)}-seed${i + 1}` })),
    ),
  );
}

/** --tiers ".:100,300;kit-noforge:50,100": each kit's Pit tiers. */
function pitTodo(): Todo[] {
  const spec = Object.fromEntries(
    opt('tiers', '')
      .split(';')
      .filter(Boolean)
      .map((part) => {
        const [kit, tiers] = part.split(':');
        return [kit, tiers.split(',').map(Number)] as const;
      }),
  );
  if (!Object.keys(spec).length) throw new Error('--pit needs --tiers <kit>:<t,t,...>[;<kit>:...]');
  return Object.entries(spec).flatMap(([kit, tiers]) =>
    madeOf(kit).flatMap((h) =>
      tiers.flatMap((tier) => Array.from({ length: seeds }, (_, i) => ({ kit, h, seed: i + 1, tier, dir: join(out, kit, `pit-${label}`), name: `${h.cls}-t${tier}-seed${i + 1}` }))),
    ),
  );
}

const done = (t: Todo) => existsSync(join(t.dir, `${t.name}.json`));

// --- The report ------------------------------------------------------------------------------------------------------

/** Every one of Charsi's ranks to its maximum (meta.ts powerUpCost, the endgame economy's sum). */
const CHARSI_ALL = 161_630;
/** Between tiers: loot, portal, waypoint (the endgame economy's assumption). */
const BETWEEN = 30;

const f = (n: number | null | undefined, p = 0) => (n === null || n === undefined || !Number.isFinite(n) ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: p, minimumFractionDigits: p }));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const ITEM_RARITIES = new Set(['magic', 'rare', 'set', 'unique', 'runeword']);
/**
 * What a record's loot paid: items (gear, charms, jewels), uniques, keys and Burning Essences (each stack's count as the
 * record has it; a record from before HOR-8313 has none, and a stack's count is read as its price over the cheapest's).
 */
function lootOf(r: any, from = -Infinity, to = Infinity) {
  const loot = (r.loot ?? []) as [number, string, string, string, number, number?][];
  const rows = loot.filter(([t]) => t >= from && t <= to);
  const isKey = (n: string) => /^Key of /.test(n);
  const burning = rows.filter(([, n]) => n === 'Burning Essence of Terror');
  const one = Math.min(...burning.map(([, , , , price]) => price).filter((p) => p > 0), Infinity);
  return {
    items: rows.filter(([, n, rarity]) => ITEM_RARITIES.has(rarity) && !isKey(n) && !/Essence/.test(n)).length,
    uniques: rows.filter(([, n, rarity]) => rarity === 'unique' && !isKey(n)).length,
    keys: rows.filter(([, n]) => isKey(n)).length,
    essences: burning.reduce((n, [, , , , price, count]) => n + (count ?? (Number.isFinite(one) && one > 0 ? Math.max(1, Math.round(price / one)) : 1)), 0),
  };
}

function readRuns(dir: string) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .map((n) => ({ name: n.slice(0, -5), r: JSON.parse(readFileSync(join(dir, n), 'utf8')) }))
    .filter(({ r }) => !r.error);
}

/**
 * A Siege run read (the endgame economy's model, played): its minutes, and the first minute past the third whose kills
 * fall under a 10-minute tier's (1.2 times the tier's monsters over 10) and the next's too: where she stops keeping up,
 * the economy's overrun, which the gate's fall is meant to end. The run's end "as decided" is the earlier of her death
 * and the overrun's minute; what it paid is counted to there.
 */
function readSiege(r: any) {
  const s = r.siege;
  const start = r.fromSave?.time ?? 0;
  const rows = (r.perMinute ?? []).filter((m: any) => m.siegeTier !== undefined);
  const minutes = rows.map((m: any, i: number) => ({ at: m.minute * 60 - start, tier: m.siegeTier, kills: m.kills - (i ? rows[i - 1].kills : 0), need: m.tierMonsters ? (1.2 * m.tierMonsters) / 10 : null, gold: m.gold, level: m.runLevel }));
  let overrun: number | null = null;
  for (let i = 3; i + 1 < minutes.length; i++) {
    const under = (m: any) => m.need !== null && m.kills < m.need;
    if (under(minutes[i]) && under(minutes[i + 1])) {
      overrun = Math.max(0, minutes[i - 1].at);
      break;
    }
  }
  const played = s.played as number;
  const end = overrun === null ? played : Math.min(played, overrun);
  const at = minutes.filter((m: any) => m.at <= end + 1).at(-1);
  const pay = lootOf(r, -Infinity, start + end);
  const gold = at?.gold ?? r.end?.gold ?? 0;
  return { s, played, overrun, end, tierAtEnd: at?.tier ?? s.deepest, levelAtEnd: at?.level ?? s.runLevel, pay, gold, deaths: (r.probe?.deaths ?? []).length };
}

/** Each act's seconds and its jump, from the run's acts as they fell (driver.ts siegeSeen.acts). */
function actsOf(s: any) {
  const acts = (s.actsAt ?? []) as { played: number; jumps: number; tier: number }[];
  return acts.map((a, i) => ({ seconds: a.played - (i ? acts[i - 1].played : 0), jump: a.jumps - (i ? acts[i - 1].jumps : 0), tier: a.tier }));
}

function siegeLines(): string[] {
  const lines = [
    '## The Siege',
    '',
    'Each run from Terror 1, the bot on into the first red portal at every act boss, her own Resurrects, the boons by the fixed rule. "Overrun" is the minute from which her kills a minute fall under a 10-minute tier\'s (the endgame economy\'s model), where the gate\'s fall is meant to end the run; "Ends" is how the game ended it. Pay is counted to the earlier of her death and the overrun. Burning Essences are the treasure thieves\' alone (HOR-8313: The Siege\'s bosses drop none); an hour is the run to there plus a minute between runs.',
    '',
    '| Kit | Class | Seed | Played | Ends | Deaths | Overrun | Run ends | Tier there | Deepest | Acts (seconds each) | Jumps | Run level | Boons held | Items | Uniques | Gold | Keys | Thieves (caught) | Burning Essences | Essences an hour |',
    '| --- | --- | --: | --: | --- | --: | --: | --: | --: | --: | --- | --: | --: | --- | --: | --: | --: | --: | --: | --: | --: |',
  ];
  for (const kit of kits) {
    for (const { name, r } of readRuns(join(out, kit, `siege-${label}`)).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!r.siege) continue;
      const [cls, seed] = name.split('-seed');
      const x = readSiege(r);
      const held = Object.entries(x.s.held as Record<string, number>)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k, v]) => `${k.replace(/^damage:/, '')} +${Math.round(v)}${k.startsWith('damage') || k === 'fcr' ? '%' : ''}`)
        .join(', ');
      const acts = actsOf(x.s);
      lines.push(
        `| ${kitName(kit)} | ${cls} | ${seed} | ${mmss(x.played)} | ${x.s.ended} | ${x.deaths} | ${x.overrun === null ? '–' : mmss(x.overrun)} | ${mmss(x.end)} | ${x.tierAtEnd} | ${x.s.deepest} | ${acts.length} (${acts.map((a) => a.seconds).join(', ')}) | ${f(x.s.jumps / 60)} min | ${x.levelAtEnd} | ${held} | ${f(x.pay.items)} | ${f(x.pay.uniques)} | ${f(x.gold)} | ${x.pay.keys} | ${(r.thieves ?? []).length} (${(r.thieves ?? []).filter((t: any) => t.caught).length}) | ${x.pay.essences} | ${f((x.pay.essences * 3600) / (x.end + 60), 1)} |`,
      );
    }
  }
  lines.push('');
  return lines;
}

function pitLines(): string[] {
  const lines = ['## The Pit', '', `Each hero at each tier, 99 Resurrects, a tier lost at its 10:00. A clear's pay is what its boss paid (the chest's gold, his picks and essences); an hour is the tier replayed, each clear its mean time plus ${BETWEEN} s between tiers, a lost seed counted at its 10:00 and what it paid. "Charsi's ranks an hour" is the gold an hour over all of Charsi's ranks to their maximum (${f(CHARSI_ALL)}).`, ''];
  lines.push('| Kit | Class | Tier | Cleared | Clear | Deaths | Burning Essences a clear | Gold a clear | Items a clear | Uniques a clear | Keys a clear | Essences an hour | Gold an hour | Charsi\'s ranks an hour |');
  lines.push('| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |');
  for (const kit of kits) {
    const runs = readRuns(join(out, kit, `pit-${label}`));
    const cells = new Map<string, any[]>();
    for (const { name, r } of runs) {
      const [, cls, tier] = /^(.+)-t(\d+)-seed\d+$/.exec(name)!;
      const key = `${cls}|${tier}`;
      cells.set(key, [...(cells.get(key) ?? []), r]);
    }
    const keys = [...cells.keys()].sort((a, b) => a.split('|')[0].localeCompare(b.split('|')[0]) || +a.split('|')[1] - +b.split('|')[1]);
    for (const key of keys) {
      const [cls, tier] = key.split('|');
      const rs = cells.get(key)!;
      const tiers = rs.map((r) => r.tiers?.[0]).filter(Boolean);
      const start = (r: any) => r.tiers?.[0]?.start ?? -Infinity;
      const cleared = rs.filter((r) => r.tiers?.[0]?.outcome === 'cleared');
      const seconds = rs.map((r) => (r.tiers?.[0]?.outcome === 'cleared' ? r.tiers[0].end - r.tiers[0].start : 600));
      // A Pit run is its one tier: its Burning Essences by the record's own count (stacks counted whole).
      const pays = rs.map((r) => ({ ...lootOf(r, start(r)), essences: r.essences?.['Burning Essence of Terror'] ?? 0, gold: r.end?.gold ?? 0 }));
      const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
      const clear = mean(seconds);
      const perHour = 3600 / (clear + BETWEEN);
      const deaths = rs.reduce((n, r) => n + (r.probe?.deaths ?? []).filter((d: any) => d.t >= start(r) - 1).length, 0);
      const ess = mean(pays.map((p) => p.essences));
      const gold = mean(pays.map((p) => p.gold));
      lines.push(
        `| ${kitName(kit)} | ${cls} | ${tier} | ${cleared.length}/${rs.length} | ${cleared.length ? mmss(median(cleared.map((r) => r.tiers[0].end - r.tiers[0].start))!) : 'lost'} | ${deaths} | ${f(ess, 1)} | ${f(gold)} | ${f(mean(pays.map((p) => p.items)), 1)} | ${f(mean(pays.map((p) => p.uniques)), 1)} | ${f(mean(pays.map((p) => p.keys)), 2)} | ${f(ess * perHour)} | ${f(gold * perHour)} | ${f((gold * perHour) / CHARSI_ALL, 1)} |`,
      );
      void tiers;
    }
  }
  lines.push('');
  return lines;
}

function report() {
  const lines = [
    '# The endgame\'s pay, measured',
    '',
    `Written by \`node tools/harness/siege-pay.ts --report\` (HOR-8155, HOR-8179), label ${label}: the live heroes' picks in each kit (${kits.map(kitName).join(', ')}), played in Node. No player is named.`,
    '',
    ...siegeLines(),
    ...pitLines(),
  ];
  writeFileSync(join(out, `siege-pay-${label}.md`), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

if (flag('siege')) await play(siegeTodo().filter((t) => !done(t)), Number(opt('minutes', '45')));
else if (flag('pit')) await play(pitTodo().filter((t) => !done(t)), 12);
else if (flag('report')) report();
else throw new Error('--siege, --pit or --report');
