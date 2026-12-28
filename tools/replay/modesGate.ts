/**
 * The release's modes gate (HOR-8981; docs/release.md, "The server and the apps go live together", rule 2): one run of
 * each mode online, played by the harness's bot through the game's own online page and run client (onlinePlay.ts) on the
 * release's own game, against a server held for its update, loot on: Terror, Replay Terror, The Siege, Tools of the
 * Trade and a Hardcore run. Each must end as the server accepts it, and keep the loot its mode's rules give. It replaced
 * the owner's hand-played runs (the owner, 2 Dec: "i dont want to rely on me testing, should be the tests suite enough").
 *
 * Why: on 30 Nov one server line (runs.ts pitRun) held REPLAY TERROR N runs to the Pit's no-loot rule while the apps
 * dropped loot all run, and every replay was refused at its first batch for seven hours ("N items found before the tier's
 * boss fell", HOR-8852, HOR-8883), while every per-step check had passed. Only a run of each mode on the real server with
 * the real app meets a mismatch like that.
 *
 * Per mode, on its own account (`smoke+load99998<n>`, whose code the smoke key is answered, emailCode.ts smokeAddress):
 *   1. signed in fresh (an account a gate before left is deleted and signed into again), the harness's hero who beat
 *      Hell's Baal put whole by the smoke key's `smoke-save` (tools/harness/heroes/<class>-terror.json): her ladder
 *      cleared to tier 1 for Replay Terror, to 101 for Tools of the Trade (craftSave.ts craftUnlocked), in Hardcore for
 *      the Hardcore run;
 *   2. the run played and left by SAVE AND EXIT, as a player leaves it (it banks what she found): a Terror tier's first
 *      offer, a REPLAY of Terror 1 and a Hardcore Terror tier, each `seconds` of play; The Siege three times that (its
 *      first minute can drop nothing); Tools of the Trade (CRAFT_CLASS) its first wave, one pick taken by the dev build's
 *      own hand (`__craftAuto`) and left as The Smith comes (the harness's heroes, at Terror 1's gear, die to him far
 *      more often than they win), or as he falls;
 *   3. judged (`judge`): it started; the server ended it as the game did (never `refused`, `speed`, `silence`, `reload`
 *      or `gap`: the server's own line said, e.g. the 30 Nov refusal); her save on the server after it holds the loot the
 *      mode's rules give (`lootRule`): a run that drops loot all run (The Siege; Terror and its REPLAY with the Pit's
 *      switch off, pit.ts PIT) has items or gold credited by the server and something of it banked in her save (gold,
 *      or an item she holds: a potion drunk is credited and gone); Tools of the Trade reached The Smith, what it credited
 *      banked, and his item kept where he fell; a Pit tier owes none before its boss; and where a replay was asked for
 *      it, proven.
 * A death is played once more; any other failure is the gate's. Every account is deleted at
 * the end, whatever happened. Every call carries the smoke key as X-D2S-Past-Shut, which the server honours only on
 * staging (env.ts smokeEnv, emailCode.ts pastShutCall) and only while an update holds online, so it
 * plays the held server before any player is let back in. The runs' starts and batches carry no smoke key: each is
 * judged as a player's (the server's simulation for the page's game data, its item checks, its loot bounds).
 *
 * The page is the release's game in Node (the harness's), as its app plays it: this checkout's code, named as its build
 * names it (the build tag on its commit, or D2_BUILD_ID), its import.meta.env.DEV on so Tools of the Trade's picks are
 * taken. Live can't be played while held (the smoke key's pass is staging's alone): the gate plays
 * staging running the release's server build, before the window.
 *
 *   node tools/replay/modesGate.ts staging              in real time; ONLINE_<TARGET>_SMOKE_KEY from the environment
 *                                                       (.env.deploy: `set -a; . ./.env.deploy; set +a` first)
 *     [--modes terror,replay,siege,craft,hardcore] [--class sorceress] [--seconds 90] [--verdict-wait 600]
 *     [--root <checkout>]                               another checkout's page and heroes
 *   D2_BUILD_ID="preview <branch>" ...                  the build name the server's pages carry (the beta's on staging)
 * Locally (its own test): tools/replay/check.ts --only modesgate, the Worker in Node and this checkout's replay service,
 * the server held for an update; with --server-fault replay-pit the server is 30 Nov's and the gate must FAIL Replay
 * Terror (tests/modesGate.test.ts runs both).
 * Prints a PASS or FAIL line per mode, then `MODES GATE {json}`, and exits 0 only where every mode passed.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { BootError, type Loader } from '../harness/headless/boot.ts';
import { json, retried } from './net.ts';
import { playOnline, smokeSession, type PlayOptions, type Played } from './onlinePlay.ts';
import { deepSave, heroSave, type ClearServer } from './updateClear.ts';

export const MODES = ['terror', 'replay', 'siege', 'craft', 'hardcore'] as const;
export type ModeName = (typeof MODES)[number];
export const MODE_NAMES: Record<ModeName, string> = { terror: 'Terror', replay: 'Replay Terror', siege: 'The Siege', craft: 'Tools of the Trade', hardcore: 'Hardcore' };

/** Each mode's own account, the load test's addresses (emailCode.ts smokeAddress), past the update clear's 99999x. */
export const modeAccount = (mode: ModeName) => {
  const n = MODES.indexOf(mode) + 1;
  return { address: `smoke+load99998${n}@d2survivors.example`, name: `ModeCheck-${'ABCDE'[n - 1]}` };
};

/** The tier Replay Terror plays: her ladder cleared to it (deepSave). */
export const REPLAY_TIER = 1;
/** The class Tools of the Trade plays unless said: the harness's Barbarian lives through its first wave. */
export const CRAFT_CLASS = 'barbarian';
/** Tools of the Trade opens past Terror 100 (craft.ts CRAFT_UNLOCK): her best raised to this. */
export const CRAFT_BEST = 101;

/**
 * What loot a mode's run keeps by its rules, on the release's own game:
 * - `all-run`: drops all run, so a short run finds some: The Siege, and a Terror tier (its REPLAY and Hardcore's too)
 *   with the Pit's switch off (pit.ts PIT, the owner's 30 Nov);
 * - `boss`: a Pit tier, nothing before its boss (the switch on): only the run's acceptance is judged;
 * - `craft`: Tools of the Trade, no gold and its waves' essences (craftRun.ts), its item made as The Smith falls
 *   (saveActions.ts craftClaim): whatever it credited kept, and The Smith's item where it was won.
 */
export type LootRule = 'all-run' | 'boss' | 'craft';
export function lootRule(mode: ModeName, pitOn: boolean): LootRule {
  if (mode === 'craft') return 'craft';
  if (mode === 'siege') return 'all-run';
  return pitOn ? 'boss' : 'all-run';
}

/** The ends the server makes itself, never the game's (runs.ts RunEnd past GameEnd): each a failure of the gate. */
const SERVER_ENDS = ['refused', 'speed', 'silence', 'reload', 'gap'];

/** What a mode's run left, as the gate read it. */
export interface Seen {
  run: string | null;
  ended: Played['ended'];
  died: boolean;
  /** The run's proof as the smoke key reads it whole (replays.ts proofOf): its end, why, gains and replay. */
  proof: Record<string, any> | null;
  /** What her save on the server gained from the run's start to its end: items new or grown, and gold. */
  kept: { items: number; gold: number } | null;
  /** Real seconds the verdict was waited for, where it was. */
  waited?: number;
  /** What the run did on its way (Tools of the Trade: its waves and picks, and whether The Smith came or fell). */
  note?: string;
}

export interface Judged {
  ok: boolean;
  /** She died: played once more, nothing judged. */
  again?: boolean;
  line: string;
}

/** A mode's run judged (the module's header): pass or fail, with its line. `settled`: the verdict's wait is over. */
export function judge(mode: ModeName, rule: LootRule, seen: Seen, settled = true): Judged {
  const fail = (line: string): Judged => ({ ok: false, line });
  if (!seen.run) return fail('no run started (its start refused, or the page never reached the server)');
  if (!seen.ended) return fail(`run ${seen.run} never ended: the server never answered its end`);
  const proof = seen.proof ?? {};
  const reason = String(proof.reason ?? seen.ended.reason);
  if (SERVER_ENDS.includes(reason) || SERVER_ENDS.includes(seen.ended.reason)) return fail(`run ${seen.run} ended \`${reason}\` by the server${proof.why ? `: ${proof.why}` : ''}`);
  if (reason === 'death' || seen.died) return { ok: false, again: true, line: `run ${seen.run}: she died, so its loot can't be judged` };
  const ends = ['quit', 'won'];
  if (!ends.includes(reason)) return fail(`run ${seen.run} ended \`${reason}\`, not ${ends.map((e) => `\`${e}\``).join(' or ')}`);
  if (seen.ended.locked || proof.locked) return fail(`run ${seen.run} ended ${reason}, but its hero is locked`);
  const gains = (proof.gains ?? {}) as { items?: number; gold?: number };
  const credited = `${gains.items ?? 0} items and ${gains.gold ?? 0} gold credited`;
  const kept = seen.kept ? `${seen.kept.items} items and ${seen.kept.gold} gold kept in her save` : 'her save not read';
  let loot: string;
  if (rule === 'all-run') {
    if (!((gains.items ?? 0) > 0 || (gains.gold ?? 0) > 0)) return fail(`run ${seen.run} ended ${reason} with no loot credited where ${MODE_NAMES[mode]} drops it all run (${credited}; ${kept})`);
    // Something banked, gold or an item she holds: not every item credited (a potion drunk), but never nothing.
    if (!seen.kept || !(seen.kept.items > 0 || seen.kept.gold > 0)) return fail(`run ${seen.run}: the server credited loot (${credited}) but her save kept none (${kept})`);
    loot = `${credited}, ${kept}`;
  } else if (rule === 'craft') {
    if (!/The Smith come|won/.test(seen.note ?? '')) return fail(`run ${seen.run} ended ${reason} before The Smith came (${seen.note ?? 'no wave played'})`);
    if (reason === 'won' && (!seen.kept || seen.kept.items < 1)) return fail(`run ${seen.run} won, but no item made as The Smith fell is in her save (${kept})`);
    if ((gains.items ?? 0) + (gains.gold ?? 0) > 0 && !(seen.kept && (seen.kept.items > 0 || seen.kept.gold > 0))) return fail(`run ${seen.run}: the server credited loot (${credited}) but her save kept none (${kept})`);
    loot = `${seen.note}; ${credited}, ${kept}`;
  } else loot = `a Pit tier, nothing due before its boss (${credited})`;
  const jobs = (proof.jobs ?? []) as { state: string; verdict?: Record<string, any> | null }[];
  const last = jobs.at(-1)?.verdict;
  const why = last?.judged?.why ?? last?.error ?? last?.parted?.why ?? '';
  if (proof.truth === 'refused') return fail(`run ${seen.run} refused by its replay${why ? `: ${why}` : ''}`);
  if (jobs.some((j) => j.state === 'error')) return fail(`run ${seen.run}: its replay erred${why ? `: ${why}` : ''}`);
  if (proof.truth === 'checking' || jobs.some((j) => j.state === 'queued')) {
    if (settled) return fail(`run ${seen.run}: its replay still being checked after ${Math.round(seen.waited ?? 0)} s`);
    return { ok: true, line: `run ${seen.run} ended ${reason}; ${loot}; its replay being checked` };
  }
  const verdict = proof.truth === 'proven' ? 'proven by its replay' : 'kept (no replay asked for it)';
  return { ok: true, line: `run ${seen.run} ended ${reason}; ${loot}; ${verdict}` };
}

export interface GateOptions {
  modes?: readonly ModeName[];
  cls?: string;
  /** World seconds of each run left by SAVE AND EXIT (90). */
  seconds?: number;
  /** World seconds The Siege plays (three times `seconds`: its first minute can drop nothing). */
  siegeSeconds?: number;
  /** World seconds Tools of the Trade plays at most, till The Smith comes (900). */
  craftSeconds?: number;
  /** The class Tools of the Trade plays (CRAFT_CLASS). */
  craftClass?: string;
  /** Real time (a real server's). */
  paced?: boolean;
  /** Real seconds each replay asked for is waited for, all at once at the end (600). */
  verdictWait?: number;
  /** Runs a mode plays where she died (2). */
  tries?: number;
  /** Before each run's page boots: a local server's clock moved on (check.ts). */
  beforeRun?: () => void;
  say?: (line: string) => void;
}

export interface ModeResult {
  mode: ModeName;
  ok: boolean;
  run: string | null;
  rule: LootRule;
  line: string;
}

export interface GateResult {
  ok: boolean;
  label: string;
  build: string;
  pitOn: boolean;
  results: ModeResult[];
  /** Real seconds the whole gate took. */
  seconds: number;
}

/** One run of each mode on `server` (the module's header). `l` is the harness's loader on the release's checkout. */
export async function modesGate(l: Loader, root: string, server: ClearServer, options: GateOptions = {}): Promise<GateResult> {
  const began = Date.now();
  const say = (line: string) => options.say?.(line);
  const cls = options.cls ?? 'sorceress';
  const modes = options.modes ?? MODES;
  const craftCls = options.craftClass ?? CRAFT_CLASS;
  const clsOf = (mode: ModeName) => (mode === 'craft' ? craftCls : cls);
  const label: string = (await l.load('/src/game/build.ts')).BUILD_ID;
  const build: string = (await l.load('/src/game/online/config.ts')).onlineBuild();
  const pitOn: boolean = !!(await l.load('/src/game/pit.ts')).PIT.on;
  const { gainsOf } = await l.load('/src/game/online/runPatch.ts');
  /** What a save's heroes hold: Charsi's wares and the gamble screen left out, which the run's end rolls again. */
  const held = (save: Record<string, unknown>) => Object.fromEntries(Object.entries(save).filter(([key]) => !/stock|gamble|buyBack/i.test(key)));
  say(`the page's build: "${label}" (online as ${build}); the Pit's switch ${pitOn ? 'on' : 'off'}; ${server.base}`);
  const past = () => ({ ...server.headers?.(), 'x-d2s-past-shut': server.smokeKey });
  const paced = !!options.paced;

  type Account = { mode: ModeName; token: string | null };
  const accounts: Account[] = [];
  const auth = (a: Account) => ({ 'x-d2s-build': build, authorization: `Bearer ${a.token}`, ...past() });
  const signIn = async (mode: ModeName) => {
    const { address, name } = modeAccount(mode);
    let last: unknown = null;
    for (let i = 0; i < 3; i++) {
      try {
        return await smokeSession(server.base, server.smokeKey, build, past(), address, name);
      } catch (error) {
        last = error;
        await sleep(Number(process.env.D2S_NET_GAP_MS ?? 2000) * (i + 1));
      }
    }
    throw last;
  };
  const remove = async (a: Account) => {
    if (!a.token) return true;
    const gone = await retried(`${server.base}/v1/me`, { method: 'DELETE', headers: auth(a) });
    if (gone.status !== 200) say(`${MODE_NAMES[a.mode]}: its account wasn't deleted (${gone.status}: ${gone.text.slice(0, 200)}): delete ${modeAccount(a.mode).address} by hand`);
    else a.token = null;
    return gone.status === 200;
  };
  const used = async (a: Account) => {
    const me = await retried(`${server.base}/v1/me`, { headers: auth(a) });
    if (me.status !== 200) throw new Error(`GET /v1/me: ${me.status} ${me.text.slice(0, 200)}`);
    return Object.values((json(me).modes ?? {}) as Record<string, { save?: { empty?: boolean } }>).some((m) => m.save?.empty === false);
  };
  const saveOf = async (a: Account, mode: 'softcore' | 'hardcore') => {
    const read = await retried(`${server.base}/v1/save/${mode}`, { headers: auth(a) });
    if (read.status !== 200) throw new Error(`GET /v1/save/${mode}: ${read.status} ${read.text.slice(0, 200)}`);
    return json(read).save as Record<string, unknown>;
  };
  const proofOf = async (a: Account, mode: 'softcore' | 'hardcore', run: string) => json(await retried(`${server.base}/v1/run/${mode}/${run}`, { headers: { ...auth(a), 'x-d2s-smoke': server.smokeKey } }));

  /** The mode's hero, its save as the mode wants it. */
  const heroFor = (mode: ModeName) => {
    const hero = heroSave(root, clsOf(mode));
    if (mode === 'replay') return deepSave(hero, cls, REPLAY_TIER);
    if (mode === 'craft') return deepSave(hero, craftCls, CRAFT_BEST);
    if (mode === 'hardcore') return { ...hero, mode: 'hc' };
    return hero;
  };
  const playFor = (mode: ModeName): PlayOptions => {
    const seconds = options.seconds ?? 90;
    // Left as a player leaves it, SAVE AND EXIT, which banks what she found (left otherwise, the harness only ends the
    // run's ticket, and her save never takes the run: nothing kept).
    const common = { cls, paced, saveAndExit: true, ...(paced && { runClock: 'wall' as const }) };
    switch (mode) {
      case 'terror':
        return { ...common, start: { kind: 'terror', offer: 0 }, seconds };
      case 'replay':
        return { ...common, start: { kind: 'replay', tier: REPLAY_TIER }, seconds };
      case 'siege':
        return { ...common, start: { kind: 'siege', infernal: false }, seconds: options.siegeSeconds ?? seconds * 3 };
      case 'hardcore':
        return { ...common, mode: 'hardcore', start: { kind: 'terror', offer: 0 }, seconds };
      case 'craft':
        // Its first wave played and picked, then left by SAVE AND EXIT as The Smith comes (or as he falls, where she
        // beats him first): the harness's heroes, at Terror 1's gear, die to him far more often than they win.
        return {
          ...common,
          cls: craftCls,
          start: { kind: 'craft' } as unknown as PlayOptions['start'],
          seconds: options.craftSeconds ?? 900,
          // The dev build's own hand takes its picks (Game.ts openCraftPick, `__craftAuto`), leaving after the first: set
          // in the camp, after the page's boot, which clears every global a run before set.
          inCamp: async () => {
            (globalThis as { __craftAuto?: { leave: number } }).__craftAuto = { leave: 1 };
            return 'its picks the dev hand\'s, leaving after the first';
          },
          inRun: {
            at: 0,
            when: (game) => !!game.world?.craft && (game.world.craft.final || game.world.craft.won),
            act: async (game) => `wave ${game.world.craft.wave + 1}, ${game.world.craft.state?.picks?.length ?? 0} picks, ${game.world.craft.won ? 'won' : 'The Smith come'}`,
          },
        };
    }
  };

  /** One run of `mode` on its account: its hero put, played, its save and proof read after. */
  async function once(a: Account, mode: ModeName): Promise<Seen> {
    const saveMode = mode === 'hardcore' ? 'hardcore' : 'softcore';
    const put = await retried(`${server.base}/v1/save/${saveMode}/smoke-save`, { method: 'POST', headers: { ...auth(a), 'content-type': 'application/json', 'x-d2s-smoke': server.smokeKey }, body: JSON.stringify({ save: heroFor(mode) }) });
    if (put.status !== 200) throw new Error(`the hero's save wasn't taken (${put.status}: ${put.text.slice(0, 200)})`);
    const before = await saveOf(a, saveMode);
    options.beforeRun?.();
    let played: Played;
    try {
      played = await playOnline(l, { base: server.base, token: a.token!, headers: past }, playFor(mode));
    } finally {
      delete (globalThis as { __craftAuto?: unknown }).__craftAuto;
    }
    say(`${MODE_NAMES[mode]}: run ${played.run ?? 'none'} ${played.ended ? `${played.ended.reason}${played.ended.ranked ? ', ranked' : ''}${played.ended.locked ? ', locked' : ''}` : 'not ended'} after ${played.seconds.toFixed(0)} s${played.played !== undefined ? ` (${(played.played / 1800).toFixed(1)} min of play)` : ''}`);
    const seen: Seen = { run: played.run, ended: played.ended, died: played.died, proof: null, kept: null, ...(played.inRun && { note: played.inRun }) };
    if (!played.run) return seen;
    seen.proof = await proofOf(a, saveMode, played.run);
    const after = await saveOf(a, saveMode);
    const gains = gainsOf(held(before), held(after), clsOf(mode)) as { gold: number; added: unknown[]; stacked: number };
    seen.kept = { items: gains.added.length + gains.stacked, gold: Math.max(0, gains.gold) };
    return seen;
  }

  const results: ModeResult[] = [];
  const pending: { a: Account; mode: ModeName; seen: Seen; ended: number }[] = [];
  try {
    for (const mode of modes) {
      const rule = lootRule(mode, pitOn);
      const a: Account = { mode, token: null };
      accounts.push(a);
      try {
        a.token = await signIn(mode);
        // A gate before this one that never deleted its account left its runs: deleted, and signed into again, fresh.
        if (await used(a)) {
          say(`${MODE_NAMES[mode]}: ${modeAccount(mode).address} has a save already (a gate before left it): deleted, and signed into again`);
          await remove(a);
          a.token = await signIn(mode);
        }
        let seen: Seen | null = null;
        let early: Judged | null = null;
        const tries = Math.max(1, options.tries ?? 2);
        for (let i = 0; i < tries; i++) {
          try {
            seen = await once(a, mode);
          } catch (error) {
            // A page whose camp never opened is the harness's, never the server's verdict: played on a fresh page.
            if (!(error instanceof BootError) || i === tries - 1) throw error;
            say(`${MODE_NAMES[mode]}: the page's boot failed, played again on a fresh page: ${error.message}`);
            continue;
          }
          early = judge(mode, rule, seen, false);
          if (!early.again) break;
          say(`${MODE_NAMES[mode]}: ${early.line}${i < tries - 1 ? ': played once more' : ''}`);
        }
        if (!seen || !early || !early.ok) {
          results.push({ mode, ok: false, run: seen?.run ?? null, rule, line: early?.line ?? 'never played' });
          continue;
        }
        pending.push({ a, mode, seen, ended: Date.now() });
      } catch (error) {
        results.push({ mode, ok: false, run: null, rule, line: `stopped: ${(error as Error).message}` });
      }
    }
    // The replays asked for, waited for all at once: each mode's verdict, then its judgement.
    const until = Date.now() + (options.verdictWait ?? 600) * 1000;
    for (const p of pending) {
      const saveMode = p.mode === 'hardcore' ? 'hardcore' : 'softcore';
      for (;;) {
        const proof = await proofOf(p.a, saveMode, p.seen.run!);
        p.seen.proof = { ...proof, gains: p.seen.proof?.gains ?? proof.gains };
        const jobs = (proof.jobs ?? []) as { state: string }[];
        const asked = jobs.length > 0 || proof.truth === 'checking' || proof.replay === 'queued';
        if (proof.truth === 'proven' || proof.truth === 'refused' || jobs.some((j) => j.state === 'error')) break;
        // None asked once its end has had a few seconds to queue one: kept as it ended.
        if (!asked && Date.now() - p.ended > 10_000) break;
        if (Date.now() > until) break;
        await sleep(3000);
      }
      p.seen.waited = (Date.now() - p.ended) / 1000;
      const judged = judge(p.mode, lootRule(p.mode, pitOn), p.seen, true);
      results.push({ mode: p.mode, ok: judged.ok, run: p.seen.run, rule: lootRule(p.mode, pitOn), line: judged.line });
    }
  } finally {
    for (const a of accounts) await remove(a).catch((error: Error) => say(`${MODE_NAMES[a.mode]}: its account wasn't deleted (${error.message}): delete ${modeAccount(a.mode).address} by hand`));
  }
  results.sort((x, y) => modes.indexOf(x.mode) - modes.indexOf(y.mode));
  for (const r of results) say(`${r.ok ? 'PASS' : 'FAIL'} ${MODE_NAMES[r.mode]}: ${r.line}`);
  return { ok: results.length === modes.length && results.every((r) => r.ok), label, build, pitOn, results, seconds: (Date.now() - began) / 1000 };
}

/** The gate's one line for a deploy log: every mode's pass or fail, and its run. */
export const gateLine = (gate: GateResult) =>
  `MODES GATE ${JSON.stringify({ ok: gate.ok, label: gate.label, build: gate.build, pit: gate.pitOn, seconds: Math.round(gate.seconds), modes: Object.fromEntries(gate.results.map((r) => [r.mode, { ok: r.ok, run: r.run, rule: r.rule }])) })}`;

// ——— The command line: staging ———

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const opt = (name: string, fallback: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
  };
  const target = args[0];
  if (target !== 'staging') {
    console.error('usage: node tools/replay/modesGate.ts staging [--modes terror,replay,siege,craft,hardcore] [--class sorceress] [--seconds 90] [--verdict-wait 600] [--root <checkout>]  (locally: tools/replay/check.ts --only modesgate)');
    process.exit(2);
  }
  const modes = opt('modes', MODES.join(',')).split(',') as ModeName[];
  const unknown = modes.filter((m) => !MODES.includes(m));
  if (unknown.length) {
    console.error(`modesGate.ts: no mode ${unknown.join(', ')} (${MODES.join(', ')})`);
    process.exit(2);
  }
  const keyName = `ONLINE_${target.toUpperCase()}_SMOKE_KEY`;
  const smokeKey = process.env[keyName];
  if (!smokeKey) {
    console.error(`modesGate.ts: no ${keyName} in the environment (set -a; . ./.env.deploy; set +a)`);
    process.exit(1);
  }
  const root = opt('root', fileURLToPath(new URL('../..', import.meta.url)));
  const { loader } = await import('../harness/headless/boot.ts');
  const l = await loader(root);
  const base = (process.env.D2S_ONLINE_BASE ?? `https://api-${target}.d2survivors.example`).replace(/\/$/, '');
  const gate = await modesGate(l, root, { base, smokeKey }, {
    modes,
    cls: opt('class', 'sorceress'),
    seconds: Number(opt('seconds', '90')),
    verdictWait: Number(opt('verdict-wait', '600')),
    paced: true,
    say: (line) => console.log(`  ${line}`),
  });
  console.log(gateLine(gate));
  console.log(gate.ok ? `every mode passed on ${target} in ${Math.round(gate.seconds / 60)} min` : `the modes gate FAILED on ${target}: online stays held`);
  process.exit(gate.ok ? 0 : 1);
}
