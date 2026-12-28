// The chaos harness's plan and its reading (HOR-8181, chaos.ts): which pages and runs a sweep plays under which
// stresses, the files a page never gets, a page's trace set beside its replay's, and the sweep's report. Nothing here
// touches a browser or Node's own modules, so the tests read it as the game's code is read.
import { DRAWN, firstField } from '../replay/traceDetail.ts';

export const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
export const STRESSES = ['art-late', 'art-order', 'art-never', 'hide', 'slow', 'skip', 'screens', 'pages', 'continue', 'replay', 'input'] as const;
export type Stress = (typeof STRESSES)[number];
/**
 * What a page plays (HOR-8181; the endgame's modes, HOR-8155, HOR-8179, HOR-8111): Normal from the waypoint, a Terror
 * tier (the Pit: no loot till its boss, pit.ts pitTier), The Siege or The Infernal Siege (its doors and boons), or Tools
 * of the Trade's craft run (from Charsi's menu, its picks a wave's end).
 */
export type Tier = 'normal' | number | EndgameMode;
export const ENDGAME_MODES = ['siege', 'infernal', 'craft'] as const;
export type EndgameMode = (typeof ENDGAME_MODES)[number];
export const isEndgameMode = (t: Tier): t is EndgameMode => (ENDGAME_MODES as readonly unknown[]).includes(t);
export type Start = { kind: 'new'; difficulty: 'normal' } | { kind: 'terror'; offer: number } | { kind: 'replay'; tier: number } | { kind: 'continue' } | { kind: 'again' } | { kind: 'siege'; infernal: boolean } | { kind: 'craft' };

/** A tier as `--tiers` says it: normal, a number, or one of the endgame's modes. */
export function readTier(text: string): Tier {
  if (text === 'normal' || isEndgameMode(text as Tier)) return text as Tier;
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1) throw new Error(`no tier "${text}" (normal, a Terror tier, ${ENDGAME_MODES.join(', ')})`);
  return n;
}

/** A page's first run's start for its tier: the waypoint's Normal, a Terror offer (the Pit), The Siege's, the craft's. */
export function firstStart(tier: Tier): Start {
  if (tier === 'normal') return { kind: 'new', difficulty: 'normal' };
  if (tier === 'siege' || tier === 'infernal') return { kind: 'siege', infernal: tier === 'infernal' };
  if (tier === 'craft') return { kind: 'craft' };
  return { kind: 'terror', offer: 0 };
}

export interface RunPlan {
  cls: string;
  start: Start;
  seconds: number;
  /** How it's left: SAVE AND EXIT (a CONTINUE or another run follows) or its end as it comes. */
  leave: 'exit' | 'end';
}
export interface PagePlan {
  id: string;
  tier: Tier;
  /** Every page a desktop's. */
  device: 'desktop';
  stresses: Stress[];
  runs: RunPlan[];
  seed: number;
}

/** A small seeded generator (mulberry32): the plan and every stress's timing, the same for the same --seed. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number from `text` and `seed` in [0, 1): which files a page never gets, the same at every try. */
export function fileDraw(text: string, seed: number) {
  // FNV-1a 32, then mulberry32's finish to spread it.
  let h = 0x811c9dc5 ^ seed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return seeded(h >>> 0)();
}

/**
 * The sweep's pages: for each tier and class, `runs` pages, each with a seeded `perPage` of the stresses (one of them
 * the next in turn, so each is played about as often), every page a desktop's. A page's runs follow from its stresses:
 * CONTINUE after SAVE AND EXIT, a hero switch or a second offer, a tier's REPLAY.
 */
export function planSweep({ classes, tiers, runs, seconds, stresses, perPage, seed }: { classes: string[]; tiers: Tier[]; runs: number; seconds: number; stresses: Stress[]; perPage: number; seed: number }): PagePlan[] {
  const rand = seeded(seed);
  const pages: PagePlan[] = [];
  let turn = 0;
  for (const tier of tiers) {
    for (const cls of classes) {
      for (let r = 0; r < runs; r++) {
        const n = pages.length;
        const terror = typeof tier === 'number';
        // Only what the tier can play: a REPLAY needs a Terror tier.
        const fit = stresses.filter((s) => terror || s !== 'replay');
        const chosen = new Set<Stress>();
        if (fit.length) chosen.add(fit[turn++ % fit.length]);
        while (chosen.size < Math.min(perPage, fit.length)) chosen.add(fit[Math.floor(rand() * fit.length)]);
        const has = (s: Stress) => chosen.has(s);
        const list: RunPlan[] = [];
        const first = firstStart(tier);
        const more = has('continue') || has('pages') || has('replay');
        list.push({ cls, start: first, seconds, leave: more ? 'exit' : 'end' });
        if (has('continue')) list.push({ cls, start: { kind: 'continue' }, seconds: Math.round(seconds * 0.6), leave: has('pages') || has('replay') ? 'exit' : 'end' });
        if (has('replay') && terror) list.push({ cls, start: { kind: 'replay', tier }, seconds: Math.round(seconds * 0.6), leave: has('pages') ? 'exit' : 'end' });
        if (has('pages')) {
          // Normal: PLAY AGAIN where she died, else a hero switch to the next class. A tier: her second offer. An
          // endgame mode: its start again from the camp (a second Siege run; the craft's next run, on the same craft).
          const other = classes.length > 1 ? classes[(classes.indexOf(cls) + 1) % classes.length] : CLASSES[(CLASSES.indexOf(cls as (typeof CLASSES)[number]) + 1) % CLASSES.length];
          const again: RunPlan = isEndgameMode(tier) ? { cls, start: first, seconds: Math.round(seconds * 0.6), leave: 'end' } : terror ? { cls, start: { kind: 'terror', offer: 1 }, seconds: Math.round(seconds * 0.6), leave: 'end' } : { cls: other, start: { kind: 'again' }, seconds: Math.round(seconds * 0.6), leave: 'end' };
          list.push(again);
        }
        pages.push({ id: `p${String(n + 1).padStart(3, '0')}-${typeof tier === 'number' ? `t${tier}` : tier}-${cls}`, tier, device: 'desktop', stresses: [...chosen], runs: list, seed: seed * 1000 + n });
      }
    }
  }
  return pages;
}

/** A start as the report names it. */
export function startLabel(start: Start): string {
  if (start.kind === 'replay') return `replay T${start.tier}`;
  if (start.kind === 'terror') return `terror offer ${start.offer}`;
  if (start.kind === 'siege') return start.infernal ? 'infernal siege' : 'siege';
  return start.kind;
}

/** What a run came to: its proof, and where its page and its replay parted. */
export interface RunResult {
  page: string;
  device: string;
  tier: Tier;
  cls: string;
  start: string;
  stresses: Stress[];
  /** What each stress did in this run, in order: "hide 7 s at 31 s", "C: 4 items previewed"... */
  did: string[];
  run: string | null;
  ended: string | null;
  died: boolean;
  ticks: number;
  /** The server's truth: proven, refused, or why neither. */
  truth: string;
  verdict: string;
  /** The first parted checkpoint as the verdict names it (act, tick, why with sections and sub-hashes). */
  parted: { act: number; tick: number; why: string } | null;
  /** The first parted tick from the traces, its sections; or "the same at every tick". */
  traced: string;
  divergent: boolean;
  error?: string;
  /** The page's own errors and guard failures in the run. */
  pageErrors: string[];
}

/** The page's trace and the replay's set side by side: the first tick whose checksum parts, and its sections. */
export function partedTick(live: { all: number; [k: string]: unknown }[], replayed: { all: number; [k: string]: unknown }[]): { tick: number; sections: string[]; field: string | null; text: string } {
  const n = Math.min(live.length, replayed.length);
  for (let t = 0; t < n; t++) {
    if (live[t].all === replayed[t].all) continue;
    const sections = Object.keys(live[t]).filter((k) => !['all', 'dh', 'state', 'turn', 'detail', 'fl'].includes(k) && live[t][k] !== replayed[t][k]);
    // Both traced in full (--detail): the first field that parts (trace.ts firstField), the state of each side's page.
    const a = live[t].detail as Parameters<typeof firstField>[0] | undefined;
    const b = replayed[t].detail as Parameters<typeof firstField>[1] | undefined;
    const systems = (d: unknown) => ((d as { systems?: string[] } | undefined)?.systems ?? []) as string[];
    const system = systems(a).find((line, i) => line !== systems(b)[i]);
    // A monster born at the parting tick: its first field that differs, from each side's whole list (traceDetail.ts born).
    const bornOf = (d: unknown) => ((d as { born?: string[][] } | undefined)?.born ?? []) as string[][];
    const bornField = (() => {
      for (const x of bornOf(a)) {
        const y = bornOf(b).find((o) => o[0] === x[0]);
        if (!y) continue;
        const n = Math.max(x.length, y.length);
        for (let i = 1; i < n; i++) if (x[i] !== y[i] && !DRAWN.test(x[i] ?? '') && !DRAWN.test(y[i] ?? '')) return `monster ${x[0].slice(1)} born: ${x[i] ?? '(none)'}  /  ${y[i] ?? '(none)'}`;
      }
      return null;
    })();
    const field = a && b ? (bornField ?? firstField(a, b) ?? (system ? `system ${system} / ${systems(b).find((l) => l.split('=')[0] === system.split('=')[0]) ?? '(none)'}` : null)) : null;
    return { tick: t, sections, field, text: `parts at tick ${t}${sections.length ? ` (${sections.join(', ')})` : ''}${field ? `: ${field}` : ''}` };
  }
  return { tick: -1, sections: [], field: null, text: `the same at every tick (${n} traced, ${live.length} played, ${replayed.length} replayed)` };
}

// --- the report -------------------------------------------------------------------------------------------------------

export function report(results: RunResult[], { plan, commit, seconds, stresses, seed }: { plan: PagePlan[]; commit: string; seconds: number; stresses: Stress[]; seed: number }) {
  const lines: string[] = [];
  const parted = results.filter((r) => r.divergent);
  lines.push(`# Chaos sweep (HOR-8181)`, '', `${new Date().toISOString()}, ${commit}; seed ${seed}, ${seconds} s a first run, stresses ${stresses.join(', ') || 'none'}.`, '');
  lines.push(`${results.length} runs on ${plan.length} pages: ${results.filter((r) => r.truth === 'proven').length} proven, ${parted.length} parted from their replay, ${results.filter((r) => r.truth !== 'proven' && !r.divergent).length} neither (said below).`, '');
  const byStress = new Map<string, { runs: number; parted: number }>();
  for (const r of results) for (const s of r.stresses) {
    const e = byStress.get(s) ?? { runs: 0, parted: 0 };
    e.runs++;
    if (r.divergent) e.parted++;
    byStress.set(s, e);
  }
  lines.push('| Stress | Runs | Parted |', '| --- | --- | --- |', ...[...byStress].map(([s, e]) => `| ${s} | ${e.runs} | ${e.parted} |`), '');
  if (parted.length) {
    lines.push('## Divergences', '');
    for (const r of parted) lines.push(`- **${r.page}** ${r.cls} ${r.start} (${r.device}; ${r.stresses.join(', ')}), run ${r.run}: ${r.verdict}. Traces: ${r.traced}. What the stresses did: ${r.did.join('; ') || 'nothing yet'}.`);
    lines.push('');
  }
  lines.push('## Every run', '', '| Page | Device | Class | Start | Stresses | Truth | Where | Traces | Did |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of results) lines.push(`| ${r.page} | ${r.device} | ${r.cls} | ${r.start} | ${r.stresses.join(', ')} | ${r.truth}${r.died ? ' (died)' : ''} | ${(r.parted ? `act ${r.parted.act} tick ${r.parted.tick}: ${r.parted.why}` : r.error ?? '').replace(/\|/g, '/').slice(0, 300)} | ${r.traced} | ${r.did.join('; ').replace(/\|/g, '/').slice(0, 300)} |`);
  return `${lines.join('\n')}\n`;
}
