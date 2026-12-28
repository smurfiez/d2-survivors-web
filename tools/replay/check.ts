/**
 * The replay service's check (HOR-7090): online runs played headlessly by the harness's bot through the game's own
 * online page and run client (onlinePlay.ts), against the Worker's own code in Node (localServer.ts), whose queue sends
 * each replay to the replay service (service.ts) by URL, playing this checkout as the build. Then each run's proof is
 * read back as staging's smoke reads it. Exits 1 unless:
 *
 * - a clean run is proven (every act agreed), and its log leaves R2; every stop it claimed is shown in its turns, so
 *   the server credits it (HOR-7466), and no check takes its rank;
 * - a run that cheats is refused by its replay: the hero's damage ×1.5, her speed ×1.1, no damage taken (god mode),
 *   and an item made up in her stash; and a game clock at four times real time is ended by the server's clock check;
 * - an essence stack (HOR-7090): a run holding one is proven, and one claiming five essences more in it than it picked
 *   up is refused by its replay;
 * - an item of her start save dropped and picked up again into the same cell, a batch without it between, is proven
 *   (HOR-7600); and a run re-drafted at Akara before its first act is proven, never refused, the account never flagged
 *   (HOR-7600);
 * - Hardcore's tail: a hero whose connection is cut is locked, and her tail's replay unlocks her, buried if she died in
 *   it, alive if she didn't.
 *
 *   node tools/replay/check.ts [--seconds 60] [--class sorceress] [--only clean,damage,...] [--keep]
 *     [--service http://127.0.0.1:8080]   a replay service already running (its image), rather than this checkout's
 *     [--repeat N]                        every case N times
 *     [--only ...,tiersmith]              a Terror tier felled, its smith walked up to beside his loot, a gamble: proven, the same
 *       [--tiersmith-classes a,b]         at every tick (HOR-7757; sorceress, amazon, barbarian unless said)
 *     [--only ...,scenerylost]            a clean run whose page never gets the Blood Moor's second scenery page, its
 *                                         replays every file: proven, the same at every tick (HOR-8181)
 *     [--only ...,tainted]                an online run on a page that counts for no quest of Cain's, Rakanishu held as its
 *                                         replay holds him: proven, the same at every tick (HOR-8181)
 *     [--only ...,tierwin]                a Terror tier felled, its smith walked up to, then into its portal: won, proven, the
 *       [--tierwin-classes a,b]           same at every tick (HOR-8157: a won run's end; sorceress unless said)
 *       [--tierwin-tier N]                a replay of Terror N instead, her ladder cleared to it: proven, the same at every
 *                                         tick however it ends (HOR-8136: a deep tier's count and boss)
 *     [--only ...,ubertristram]           Uber Tristram from a deep tier's offer, an organ set carried, the Prime Evils
 *       [--ubertristram-tier 206]         brought to her with a point of life: won, never refused by the server's batches
 *       [--ubertristram-class assassin]   (HOR-8460; its replay parts by design). D2S_HERO_SAVE plays a save as it stands
 *     [--replay-late ms]                  every file each replay fetches that late, the live game's at once (HOR-7724)
 *     [--page-refuse regex]               the live game's pages never get a file it matches, the replays all (HOR-8157)
 *     [--replay-art withheld]             no picture of D2's ever comes to a replay, the live game's at once (HOR-7987)
 *     [--replay-yield n]                  each replay's wait on real time (an item's hash) n turns longer (HOR-8133)
 *     [--only ...,siege]                  a run of The Siege (HOR-8155): its red portals taken, boons picked, two acts or 20
 *       [--siege-classes a,b]             minutes, SAVE AND EXIT: proven, the same at every tick (sorceress unless said)
 *     [--only ...,betacopy]               the beta's one sign-in and COPY MY LIVE SAVE (HOR-8709), with a local stand-in
 *       [--betacopy-class sorceress]      for live: live's session refused where live refuses it, then entered on the beta
 *       [--betacopy-seconds 300]          (the beta account keyed on the live one, fresh), the class's Terror hero copied
 *                                         by the game's own first-entry copy (liveCopy.ts), held and replaced when asked;
 *                                         then a run of The Siege and a Pit run (a Terror tier) from it, each SAVE AND
 *                                         EXIT: both proven by their replay
 *     [--only ...,betapack]               the beta's own sim pack (HOR-8709): the server holding none for the page's game
 *       [--betapack-class sorceress]      data (as the beta held none for its testers' extractions), a start refused
 *       [--betapack-seconds 120]          `no_simulation` has the game send its own (the desktop app's builder,
 *                                         desktop/betaPack.ts) and ask again: the server keeps it, the run starts and
 *                                         is proven by its replay on it; sent again it's held, never replaced; a pack
 *                                         naming other data is refused. Run it on its own (--only betapack)
 *     [--only ...,siegedoor]              a run of The Siege whose log takes a portal it never had: refused by its replay
 *     [--only ...,siegestash]             a run of The Siege whose hero puts an item of her bag in the stash chest at its first
 *                                         act boss's fall, then goes on through a red portal: proven, the same at every tick,
 *                                         the item in the server's stash after (HOR-8700)
 *     [--only ...,craft]                  Tools of the Trade's run online (HOR-8111), its hero past Terror 100: two picks,
 *       [--craft-classes a,b]             then The Smith: proven, the same at every tick (the endgame's red team)
 *       [--craft-leave N] [--craft-seconds S]  leave after N picks (1: the base alone, the weakest Smith) and play S seconds,
 *                                         so a hero can win: its fall's end proven too (HOR-8942: the floor's gear taken at it)
 *       [--craft-win]                     play on to The Smith's fall (or her death), not only into his fight: the case
 *                                         then asks for a win, and says the gear still lying once he fell (HOR-8942)
 *     [--only ...,siegeboon]              a run of The Siege whose page wears a boon no hand dealt: refused by its replay
    [--only ...,chains]                 a run ended by her death, its death screen's button starting the next at once in
      [--chains-classes a,b]            the same page (Siege PLAY AGAIN, a tier's replay, a Hell run's PLAY AGAIN): the next
      [--chains-ways name,...]          run proven by its replay (HOR-8788's class: what a run leaves carried into the next)
    [--only ...,siegeagain]             a run of The Siege with boons ended by her death, its PLAY AGAIN at once: the next
                                        run's hero is made with none of its boons (HOR-8788: the page alone wore them)
 *     [--replay-slow f]                   each replay's every tick f times as long, a box that much slower (HOR-8168)
 *     [--only ...,smith]                  the act's smith: a gamble mid-run, worn (up to three 15-minute runs)
 *     [--only ...,resurrect]              her hireling fallen in an earlier run up at the act's smith (HOR-8762): proven
 *     [--only ...,exit]                   SAVE AND EXIT as the act's boss falls, his loot on the floor: proven (HOR-7457)
 *     [--only ...,baalwares]              past Baal, a rank of Charsi's wares bought, END THE RUN: won, proven (HOR-7988)
 *     [--only ...,exitrace]               SAVE AND EXIT with a batch in flight, its answer late: proven, three runs (HOR-7630)
 *     [--only ...,baal]                   CONTINUE TO NIGHTMARE after Baal, from a saved run of Normal's Act V: proven (HOR-7488)
 *     [--only ...,baalend]                END THE RUN, then Charsi's wares, on Baal's screen: each won and proven (HOR-7725)
 *     [--only ...,release]                a clean run's own job played again as a release build's: proven the same (HOR-7721)
 *     [--only ...,stack]                  an essence stack in her inventory: a run proven, one growing it unpicked refused
 *     [--only ...,regrab]                 an item of her start save dropped and picked up again into its cell (or the first
 *                                         free one, loot she picked up meanwhile over it): proven (HOR-7600, HOR-7879)
 *     [--only ...,redraft]                a run re-drafted at Akara before its first act: proven (HOR-7600)
 *     [--only ...,lootfilter]             the LOOT FILTER changed mid-run: proven (HOR-7689)
 *     [--only ...,tristram]               the Cairn Stones lit, Tristram walked into and Cain freed, mid-run: proven (HOR-7725)
 *     [--only ...,clone]                  the Diablo Clone a sold Stone of Jordan called, in her next tier: proven (HOR-7725)
 *     [--only ...,ubers]                  the Moo Moo Farm (an offer the save holds) and an Uber level (a key set), Terror offers: proven (HOR-7725)
 *     [--only ...,quest]                  a Lam Esen's Tome and a Book of Skill read mid-run: proven (HOR-7725)
 *     [--only ...,calls]                  W swapped, AUTO STATS off and on, a Skill Modifier set, level-up reroll, banish
 *                                         and skip, all mid-run: proven (HOR-7725)
 *     [--only ...,again]                  PLAY AGAIN after a death on Normal: a run with its ticket, her copy the server's (HOR-7693)
 *     [--only ...,codex]                  a Codex found, picked up and read before the next batch: the run goes on, proven (HOR-7684)
 *     [--only ...,merchand]               an item found in the run handed to her hireling mid-run: the run goes on, proven (HOR-7676)
 *     [--only ...,mercover]               the same, his panel opened over her character screen: proven (HOR-7724)
 *     [--only ...,christmas]              the Christmas event on 6 Dec's server clock (HOR-9085): the Frost Grump hired, the day's
 *                                         present, Krampus felled in an old Horns (HOR-9177), the Horns from the tree worn, the
 *                                         twelve more and Krampus's Mask on the Frost Grump, twelve more and Krampus's Lash in
 *                                         his hand (HOR-9184), the last twelve and Krampus's Hide on him (HOR-9188); a run
 *                                         across 5 Dec's midnight with no Krampus: each proven, the same at every tick (only
 *                                         when named)
 *     [--only ...,grumptwo]               the Frost Grump's second weapon (HOR-9179): Krampus's Lash in his right hand, a
 *                                         one-handed mace put in his left in the camp (the server's save action), then a
 *                                         tier; and one right-clicked onto him from his panel mid-run, into his empty left
 *                                         hand: no batch refused, each proven, the same at every tick (only when named)
 *     [--only updateclear]                the beta update's local proof (HOR-7810, deploy/beta.sh): the server held for an
 *                                         update, one honest Terror clear past it under the beta's build name
 *                                         (D2_BUILD_ID="preview <branch>"): proven, on its board, its account gone after
 *       [--updateclear-deep 150,400]      then a replay of each deep tier (HOR-8136 part 3, gate 5c's), the hero's ladder
 *       [--updateclear-deep-classes a,b]  raised to it, played however it ends: proven (sorceress,barbarian unless said)
 *     [--only modesgate]                  the release's modes gate (HOR-8981, modesGate.ts): the server held for an update,
 *       [--modesgate-modes a,b]           one run of each mode past it, loot on (Terror, Replay Terror, The Siege, Tools of
 *                                         the Trade, Hardcore): each must pass. With --server-fault replay-pit (the server
 *                                         of 30 Nov, localServer.ts --fault) the gate must FAIL Replay Terror, refused,
 *                                         and pass every other mode played
 *       [--modesgate-craft-class barbarian]  the class Tools of the Trade plays (modesGate.ts CRAFT_CLASS)
 *     [--server-fault replay-pit]         the local server started with that fault (localServer.ts --fault)
 *     [--only boardtime]                  honest players around a Terror clear, each run timed from its last batch to its
 *       [--boardtime plain,next,...]      proof and its row on the public board (the blue team's, 13 Nov): every clear
 *       [--boardtime-classes a,b,...]     there within --boardtime-most seconds (30), an uber's, a death's never
 *     [--sample all|none|<rate>|dials]    the server's random sample of runs (all; dials: staging's own rules)
 *     [--only ...,update]                 a Hardcore run through an online update: warned, shut, the line down before the
 *                                         page hears it, past the silence as the Worker restarts, open again; it plays on,
 *                                         ends kept, proven (HOR-7716, HOR-8688)
 *     [--only ...,reach]                  what she reached raised in the save her batches claim (her best time too): each refused
 *     [--only ...,keys]                   a Pandemonium key never picked up: refused in a Normal run, and by its replay in a tier
 *     [--only ...,slow]                   a clean run and both Hardcore tails on a slow, uneven device's frames
 *     [--only ...,load]                   a clean run of each mode whose act loads for longer than a batch's interval
 *     [--only ...,switch]                 every class in turn in one page, each run left by SAVE AND EXIT, each the same
 *       [--switch-classes a,b,...]        as its replay at every tick (another order, a class again)
 *     [--campaign [--runs 32]]            long honest runs, every class and mode, each set against its replay tick by
 *                                         tick (with --only none, the campaign alone)
 *       [--campaign-from 0]               where in the campaign's order to begin (a share of it in another process)
 *     [--soak short,long,...|all]         the honest-play soak (HOR-7457): each case's runs counted, every one of them to be
 *       [--soak-runs 7] [--soak-from 0]   proven, never refused, her copy never loaded over (with --only none, alone);
 *       [--soak-seconds N]                no run longer than N seconds:
 *                                         short, long, slow, line, flaky, outage, hidden, closed, smith, onward, switch, terror,
 *                                         training, forge, hell, continue, tiercontinue, tierreplay, tieragain, bench
 *       [--bench-tiers 1,20,40,50]        bench: her hero at each of these Terror tiers, opened by the smoke key (up to
 *                                         50; past it, up to 1,500, by the local server's /local/terror; HOR-7989,
 *                                         tools/replay/benchmark.ts plays it with D2S_KEEP_ALL)
 *       [--soak-classes paladin,...]      only these classes' runs, `--soak-runs` of them (a class's long-lived hero, HOR-7488)
 *     [--soak marathon]                   a run past what the Worker can wait on (HOR-8168): a hero who beat Hell's Baal, a
 *       [--marathon-minutes 100]          fresh Normal run onward past Baal, this long played (a player's: 96, 172,563 ticks),
 *       [--marathon-class barbarian]      its replay by collect on the box (`x-d2s-async`), proven; its replay's pace and
 *                                         the box's budget said (with --replay-slow, the box's pace stood in for)
 *                                         and its job with a middle act's batch forged, refused at that act
 * A page whose boot never opens its camp (a BootError, never a run's verdict) is played again on a fresh page, once, and
 * counted apart (HOR-7457).
 * Needs public/d2 (the extraction). Runs as tests/replayService.test.ts in `npx vitest run`.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { removeTempDir, sweepTemp, tempDir } from '../tempDir.ts';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { BootError, loader } from '../harness/headless/boot.ts';
import { clock, pace } from '../harness/headless/env.ts';
import { realWaits } from '../stage/realWaits.ts';
import { encodeBundle, makeBuild, makePack } from './bundle.ts';
import { packHasWarlock } from '../../src/game/simPack.ts';
import { packAt, packBytes } from '../../desktop/betaPack.ts';
import { call as net, json } from './net.ts';
import { firstField, readTrace } from './trace.ts';
import { BATCH_TICKS_MOST, TICKS_A_SECOND } from '../../online/src/runLimits.ts';
import { SEEN_NOTES } from '../../online/src/saveHash.ts';
import { playOnline, playOnlineRuns, REACHES, smokeSession, type Cheat, type PlayOptions, type Played } from './onlinePlay.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../..', import.meta.url));
const seconds = Number(opt('seconds', '60'));
const cls = opt('class', 'sorceress');
const only = opt('only', '').split(',').filter(Boolean);
const want = (name: string) => !only.length || only.includes(name);
/**
 * A level-up's hand taken as a player takes it, its first card by its key (the screen's logged pick, HOR-7756): the
 * cases' own walks set the state back to play, unlogged, and a run met a hand under a busy Mac's late answers parted
 * from its replay.
 */
const pickCard = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }));
/** God mode's hero: a class no other case plays, so she wears nothing (HOR-7090). */
const GOD_CLASS = 'paladin';
// Its folder removed as it ends, done, failed or killed (HOR-8073: 339 left by 16 Nov, 11 GB, a full disk), unless
// --keep; and what checks before it left behind swept first.
sweepTemp();
const work = tempDir('replay-check', args.includes('--keep'));
// The campaign and the slow line's loading set every run's live game against its replay tick by tick: both write a
// trace (D2S_TRACE_SUMS), the service's processes too, so it's set before they start.
const campaign = args.includes('--campaign');
const soak = opt('soak', '').split(',').filter(Boolean);
if ((campaign || soak.some((s) => s !== 'marathon') || want('load') || want('baal') || want('baalwares') || want('exitrace') || only.includes('switch') || only.includes('quest') || only.includes('ubers') || only.includes('tiersmith') || only.includes('tierwin') || only.includes('siege') || only.includes('siegedoor') || only.includes('siegestash') || only.includes('siegeboon') || only.includes('siegeagain') || only.includes('chains') || only.includes('craft') || only.includes('tainted') || only.includes('scenerylost') || only.includes('christmas') || only.includes('grumptwo')) && !process.env.D2S_TRACE_SUMS) {
  mkdirSync(join(work, 'trace'), { recursive: true });
  process.env.D2S_TRACE_SUMS = join(work, 'trace', 't');
}

/** A child process that says its port as a JSON line once it's up. */
function start(script: string, argv: string[], env: NodeJS.ProcessEnv = process.env): Promise<{ child: ChildProcess; port: number; line: Record<string, unknown> }> {
  const child = spawn(process.execPath, [join(root, script), ...argv], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env });
  return new Promise((done, fail) => {
    createInterface({ input: child.stdout! }).on('line', (text) => {
      try {
        const line = JSON.parse(text);
        if (line.listening) done({ child, port: line.listening, line });
      } catch {
        // Its own log lines.
      }
    });
    child.on('exit', (code) => fail(new Error(`${script} ended (${code}) before it listened`)));
  });
}

const children: ChildProcess[] = [];
const stop = () => children.forEach((c) => c.kill('SIGKILL'));
process.on('exit', stop);

// The sim pack of this extraction, as staging's bucket would hold it; the build is this checkout as it stands.
const pack = makePack();
const packFile = join(work, 'pack.gz');
writeFileSync(packFile, encodeBundle(pack));
// The service: this checkout as build "dev", or one already running (--service, the image: docker run -p 8080:8080
// d2s-replay), handed this checkout's simulation by the server as a bundle, as staging's would be.
const external = opt('service', '');
let serviceUrl = external;
/** A release's build id (HOR-7721): the local service plays this checkout under it too, as live's runs all name one. */
const RELEASE = '20261112.1';
/** The local service itself, past the stand-in that keeps what the server hands it. */
let serviceDirect = '';
/** Each job the server handed the service, by run (`release`: a run's own job played again as a release build's). */
const jobsSent = new Map<string, Record<string, any>[]>();
/** The runs whose job the server handed over by collect (`x-d2s-async`, HOR-8168): a long run's. */
const collectSent = new Set<string>();
const buildArgs: string[] = [];
if (external) {
  const buildFile = join(work, 'build.gz');
  writeFileSync(buildFile, encodeBundle(makeBuild('dev')));
  buildArgs.push('--build', buildFile, '--build-id', 'dev');
} else {
  // The service plays build "dev" from this checkout itself, so it never asks for the bucket's; a stand-in there is what
  // the server's run tickets look for (HOR-7464: a ticket on a build the server holds no simulation for is refused).
  const buildFile = join(work, 'build.gz');
  const standIn = 'stand-in: the service plays dev from its build root';
  writeFileSync(buildFile, standIn);
  buildArgs.push('--build', buildFile, '--build-id', 'dev');
  // The server hands it "dev" as "dev.<that object's etag>" (replayer.ts servedBuild, HOR-7718): this checkout under
  // that name too, so a job reaches it as staging's do and its worker loads the name as the dev build.
  const served = `dev.${createHash('md5').update(standIn).digest('hex').slice(0, 12)}`;
  // --replay-late <ms> (HOR-7724): every file each replay fetches comes that much later on its page's clock (env.ts
  // D2S_FILE_LATE), the live game's at once: what a browser's late art does to its run, the other way round. Anything
  // that plays or that the checksum reads by when art came parts the traced runs at its tick.
  const replayLate = opt('replay-late', '');
  // --replay-art withheld (HOR-7987): no picture of D2's ever comes to a replay (env.ts D2S_ART_WITHHELD), the tables as
  // ever: what plays must play the same as the live game's, which has all its art. Anything that plays by art parts there.
  const artWithheld = opt('replay-art', '') === 'withheld';
  // --replay-yield <n> (HOR-8133): each wait of a replay's on real time (an item's hash, play.ts realTime) n macrotasks
  // longer, the page's timers firing on meanwhile (play.ts D2S_REPLAY_YIELD), as on a box busy with other jobs.
  // Anything the replay says by how long such a wait took parts or refuses the runs there.
  const replayYield = opt('replay-yield', '');
  // --replay-slow <factor> (HOR-8168): each replay's every tick that many times as long (play.ts D2S_REPLAY_SLOW), as on
  // a box that much slower than this machine: what a long run's proof takes there.
  const replaySlow = opt('replay-slow', '');
  // --page-refuse (HOR-8157): the live game's pages never get the files it matches (env.ts D2S_FILE_REFUSED), its
  // replays get them all.
  const pageRefused = opt('page-refuse', '');
  if (pageRefused) process.env.D2S_FILE_REFUSED = pageRefused;
  const { D2S_FILE_REFUSED: _refused, ...pageEnv } = process.env;
  const serviceEnv = { ...pageEnv, ...(replayLate && { D2S_FILE_LATE: replayLate }), ...(artWithheld && { D2S_ART_WITHHELD: '1' }), ...(replayYield && { D2S_REPLAY_YIELD: replayYield }), ...(replaySlow && { D2S_REPLAY_SLOW: replaySlow }) };
  const service = await start('tools/replay/service.ts', ['--port', '0', '--data', join(work, 'service'), '--workers', '2', '--build-root', `dev=${root}`, '--build-root', `${served}=${root}`, '--build-root', `${RELEASE}=${root}`, '--no-key'], serviceEnv);
  children.push(service.child);
  serviceDirect = `http://127.0.0.1:${service.port}`;
  // Between the server and the service, a stand-in that passes every call on as it comes (its answer streamed: the
  // service's newlines while it plays) and keeps each job it's handed.
  const relay = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c)).on('end', () => {
      const body = Buffer.concat(chunks);
      if (req.method === 'POST' && req.url === '/replay') {
        try {
          const job = JSON.parse(body.toString('utf8')) as Record<string, any>;
          jobsSent.set(job.run, [...(jobsSent.get(job.run) ?? []), job]);
          if (req.headers['x-d2s-async'] === '1') collectSent.add(job.run);
        } catch {
          // Not a job: the service says so.
        }
      }
      const out = httpRequest(`${serviceDirect}${req.url}`, { method: req.method, headers: { ...req.headers, 'content-length': String(body.length) } }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      });
      out.on('error', () => res.writeHead(502).end());
      out.end(body);
    });
  });
  await new Promise<void>((done) => relay.listen(0, '127.0.0.1', done));
  process.on('exit', () => relay.close());
  serviceUrl = `http://127.0.0.1:${(relay.address() as { port: number }).port}`;
}
// --sample: the server's random sample of runs nothing else picks (localServer.ts --sample): every run by default; `dials`
// leaves REPLAY_SAMPLE unset, as staging and live run, so only what the server's rules pick is replayed (`boardtime`).
const sampled = opt('sample', 'all');
// betacopy (HOR-8709): a second local server stands in for live, its BETA_COPY off; the beta's (the one below) asks it.
const liveStandIn = only.includes('betacopy') ? await start('tools/replay/localServer.ts', ['--port', '0', '--replay-url', serviceUrl, '--beta-copy', 'off']) : null;
if (liveStandIn) children.push(liveStandIn.child);
const liveBase = liveStandIn ? `http://127.0.0.1:${liveStandIn.port}` : '';
const server = await start('tools/replay/localServer.ts', ['--port', '0', '--replay-url', serviceUrl, ...(sampled === 'dials' ? [] : ['--sample', sampled]), '--pack', packFile, '--pack-id', pack.id, ...(packHasWarlock(pack.files) ? ['--d2r'] : []), ...buildArgs, ...(liveBase ? ['--live-url', liveBase] : []), ...(opt('server-fault', '') ? ['--fault', opt('server-fault', '')] : [])]);
children.push(server.child);
const base = `http://127.0.0.1:${server.port}`;
const smokeKey = String(server.line.smokeKey);
const adminKey = String(server.line.adminKey);

/**
 * The server's clock: the page's virtual one from a fixed day, so a fast page is never "ahead" of it. The `christmas`
 * case's from 6 Dec, the Christmas event's first day (christmas.ts CHRISTMAS).
 */
const DAY = only.includes('christmas') || only.includes('grumptwo') ? Date.UTC(2026, 11, 6, 6, 0, 0) : Date.UTC(2026, 10, 8, 12, 0, 0);
// The page's waits on the server in real time (tools/stage/realWaits.ts, HOR-7871/HOR-7873): unpaced, the page's clock,
// which the server takes as its own, raced on through its frames while a call was in flight, more on a slower machine.
// Only the calls to the server count (`base`), not the relay's to the replay service, which run while pages play.
const waits = realWaits(pace, undefined, (url) => url.startsWith(base));
process.on('exit', () => waits.restore());
let offset = 0;
const headers = () => ({ 'x-d2s-now': String(DAY + offset + clock()) });

const l = await loader(root);
const BUILD_ID: string = (await l.load('/src/game/online/config.ts')).onlineBuild();
const token = await smokeSession(base, smokeKey, BUILD_ID, headers());

/** A run's proof as staging's smoke reads it (the smoke key: the whole truth); `as`, the session of the run's account. */
async function proofOf(mode: string, run: string, as = token) {
  return json(await net(`${base}/v1/run/${mode}/${run}`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${as}`, 'x-d2s-smoke': smokeKey, ...headers() } }));
}

/**
 * Waits for every replay of `run` to be done (real seconds), and a place for its chain too (HOR-7772): a placing run
 * stays "being checked" till every run of the account's before it is proven, whatever its own replay found.
 */
async function settled(mode: string, run: string, wait = 600, as = token) {
  const since = Date.now();
  for (;;) {
    const proof = await proofOf(mode, run, as);
    const jobs = (proof.jobs ?? []) as { state: string }[];
    if (jobs.length && jobs.every((j) => j.state !== 'queued') && proof.truth !== 'checking') return proof;
    if (proof.truth === null && !jobs.length && proof.replay !== 'tail' && proof.replay !== 'waiting' && Date.now() - since > 5000) return proof;
    if (Date.now() - since > wait * 1000) return proof;
    // Node's own timer: the harness's page has put its virtual clock in setTimeout's place.
    await sleep(500);
  }
}

let failed = 0;
const say = (ok: boolean, what: string, detail: string) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}: ${detail}`);
};
const verdictLine = (proof: Record<string, any>) => {
  const job = (proof.jobs ?? []).at(-1);
  const v = job?.verdict;
  if (!v) return `no verdict (${proof.truth ?? 'none'})`;
  const j = v.judged;
  const how = j?.kind === 'refused' ? `refused at act ${j.act} tick ${j.tick}: ${j.why}` : j?.kind === 'proven' ? `proven, acts ${j.acts.join(',')}` : `${j?.kind}: ${j?.why ?? v.error}`;
  // The run's own standing where it isn't its last replay's verdict (16 Dec: a Clone run's replay proven, the run not).
  const truth = proof.truth !== j?.kind ? `; the run stands ${proof.truth ?? 'unjudged'}${proof.why ? ` (${proof.why})` : ''}` : '';
  return `${how}; replay ${v.ticks} ticks in ${Number(v.seconds).toFixed(1)} s (boot ${Number(v.bootSeconds).toFixed(1)} s), peak ${v.maxRssMB} MB${truth}`;
};

/** Pages whose boot never opened the camp, each played again on a fresh one (`play`, `pages`). */
const bootFailures: string[] = [];

/**
 * `work` on a page, once more on a fresh page where the first one's boot never opened its camp (a BootError: the
 * harness's page, never the server's verdict on a run, HOR-7457). Said and counted, never quietly.
 */
async function pages<T>(name: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof BootError)) throw error;
    bootFailures.push(`${name}: ${error.message}`);
    console.log(`  ${name}: the page's boot failed, played again on a fresh page: ${error.message}`);
    offset += 3_600_000;
    return work();
  }
}

async function play(name: string, options: PlayOptions): Promise<Played> {
  offset += 3_600_000;
  const played = await pages(name, () => playOnline(l, { base, token, headers }, { cls, seconds, ...options }));
  const ticks = played.played === undefined ? `${played.ticks} page ticks` : `${played.played} ticks played, ${played.confirmed} confirmed`;
  console.log(`  ${name}: run ${played.run} ${played.ended ? `${played.ended.reason}${played.ended.ranked ? ', ranked' : ''}${played.ended.locked ? ', locked' : ''}` : 'open'}, ${ticks}${played.cheated ? `, cheated: ${played.cheated}` : ''}`);
  return played;
}

/**
 * A hero who beat Hell's Baal made the account's save of `mode` (the balance check's fixed heroes, tools/harness/heroes/:
 * the camp after Hell's Baal, Terror open at tier 1, her gear worn), so what a fresh save can't reach can be played:
 * a Terror tier, the Training Ground, the Forge on her gear, Hell. And `essences` Burning Essences of Terror in her stash.
 */
async function heroSave(c: string, mode: 'softcore' | 'hardcore', essences = 0, edit?: (save: Record<string, any>) => void) {
  // D2S_HERO_SAVE=<file>: a whole save in the heroes' place, a player's own (a diagnosis only: HOR-7724 played a player's
  // Sorceress from her refused run's start save to trace her live game against its replay).
  const save = (process.env.D2S_HERO_SAVE ? JSON.parse(readFileSync(process.env.D2S_HERO_SAVE, 'utf8')) : JSON.parse(readFileSync(join(root, 'tools/harness/heroes', `${c}-terror.json`), 'utf8')).checkpoint) as Record<string, any>;
  edit?.(save);
  if (mode === 'hardcore') save.mode = 'hc';
  else delete save.mode;
  await net(`${base}/v1/save/${mode}`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() } });
  const put = json(await net(`${base}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, save }) }));
  if (put.given !== 1) throw new Error(`the hero's save never went in (${JSON.stringify(put)})`);
  if (essences) {
    const { makeEssence, TERROR_ESSENCE } = await l.load('/src/game/items.ts');
    const item = { ...makeEssence(40, essences, TERROR_ESSENCE), at: { x: 9, y: 9 } };
    await net(`${base}/local/give`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, cls: c, grid: 'stash', item }) });
  }
}

/**
 * Each time the server's save was loaded over her copy (Played `resets`), but the run's end, which adopts the server's
 * save as the copy by design (run.ts `finished`), and the Training Ground's, whose copy goes back to the server's save as
 * it's left, keeping nothing (Game.ts leaveTraining).
 */
const loadedOver = (played: Played) => played.resets.filter((why) => why !== 'run' && why !== 'training');

/** A run the game ended (Save and Exit, a death, a win): its last batch reached the server with every tick it played. */
function lastBatch(played: Played, how = '') {
  if (played.played === undefined) return;
  say(played.confirmed === played.played, `its last batch${how} reaches the server whole`, `${played.confirmed} of ${played.played} ticks confirmed`);
}

/**
 * A run's live game set against its replay tick by tick, from their traces (D2S_TRACE_SUMS): `same` where the world's
 * checksum never parts; `detailed` where a field outside it does (worth knowing, never the run's refusal).
 */
function everyTick(run: string, refused = false) {
  const prefix = String(process.env.D2S_TRACE_SUMS);
  const read = (side: string) => (existsSync(`${prefix}-${run}-${side}.json`) ? readTrace(readFileSync(`${prefix}-${run}-${side}.json`, 'utf8')) : null);
  const live = read('play');
  const replayed = read('replay');
  // Where the world's checksum first parts (drift: what plays differs), and where the detail does alone.
  let parted = -1;
  let detailed = -1;
  if (live && replayed) {
    const n = Math.min(live.length, replayed.length);
    for (let t = 0; t < n && parted < 0; t++) {
      if (live[t].all !== replayed[t].all) parted = t;
      else if (detailed < 0 && live[t].dh !== replayed[t].dh) detailed = t;
    }
  }
  // A parting's traces and job kept where D2S_KEEP_JOBS says (the soak's: HOR-7457), to replay it again in full; and a
  // refused run's, though its every tick agreed (a batch's checksum taken outside a tick).
  // D2S_KEEP_ALL (the replay benchmark's, HOR-7989): every traced run's, parted or not.
  const keep = process.env.D2S_KEEP_JOBS;
  if (keep && (parted >= 0 || refused || process.env.D2S_KEEP_ALL)) {
    mkdirSync(keep, { recursive: true });
    for (const side of ['play', 'replay', 'job']) if (existsSync(`${prefix}-${run}-${side}.json`)) copyFileSync(`${prefix}-${run}-${side}.json`, join(keep, `t-${run}-${side}.json`));
  }
  const at = parted >= 0 ? parted : detailed;
  const field = at >= 0 && live?.[at].detail && replayed?.[at].detail ? `: ${firstField(live[at].detail!, replayed[at].detail!)}` : '';
  // The checksum's sections that part there (each line carries them: trace.ts traceLine).
  const sections = parted >= 0 ? Object.keys(live![parted]).filter((k) => !['all', 'dh', 'state', 'turn', 'detail', 'fl'].includes(k) && live![parted][k] !== replayed![parted][k]) : [];
  const text = !live || !replayed ? 'no trace' : parted >= 0 ? `parts at tick ${parted}${sections.length ? ` (${sections.join(', ')})` : ''}${field}` : `every tick's checksum the same (${replayed.length} of ${live.length} traced)${detailed >= 0 ? `; a field outside it parts at tick ${detailed}${field}` : ''}`;
  return { same: !!live && !!replayed && parted < 0, detailed: detailed >= 0, text };
}

/**
 * An honest run kept up with real time on its stops (HOR-7466): every ms of stop time the game claimed credited where its
 * turns show the run stood, and no check took its rank away.
 */
function stopsCredited(proof: Record<string, any>, what: string) {
  const claimed = proof.stops?.claimed ?? {};
  const stood = proof.stops?.stood;
  const credited = stood ? Object.fromEntries(Object.keys(claimed).map((k) => [k, (stood.credit?.[k] ?? 0) + (stood.owed?.[k] ?? 0)])) : {};
  const all = Object.keys(claimed).every((k) => credited[k] === claimed[k]);
  say(all && !proof.why, `${what}: every stop it claimed is shown in its turns`, `claimed ${JSON.stringify(claimed)}, credited ${JSON.stringify(credited)}${proof.why ? `; unranked: ${proof.why}` : ''}`);
}

/** A clean run (Softcore unless `mode` says), proven and its log gone from R2. `how`: what the case says of its frames. */
async function cleanCase(how = '', mode: 'softcore' | 'hardcore' = 'softcore') {
  const played = await play(`clean${how}`, { mode });
  lastBatch(played, how);
  const proof = played.run ? await settled(mode, played.run) : null;
  say(proof?.truth === 'proven', `a clean ${mode === 'hardcore' ? 'Hardcore ' : ''}run${how} is proven`, proof ? verdictLine(proof) : 'no run');
  if (proof) say(proof.archived === 2, `its log${how} leaves R2 once it's proven`, `archived ${proof.archived}`);
  if (proof) stopsCredited(proof, `a clean ${mode === 'hardcore' ? 'Hardcore ' : ''}run${how}`);
  // And her copy was the server's save all along: never loaded over but by the run's end (HOR-7457: the old leaderboard's
  // Stone of Jordan ledger, marked on the copy alone, had every page's first ticket answered `differs`).
  const over = loadedOver(played);
  say(!over.length, `her copy${how} is the server's save throughout`, over.length ? `loaded over it: ${over.join(', ')}` : 'never loaded over but by the run\'s end');
  if (mode === 'hardcore') {
    // The old leaderboard's life record stays off an online save (HOR-7457): kept there, it lost its empty lists on the
    // server and threw as her next run began, and it rode on her clears' records, which the online boards hid as faulty.
    const save = json(await net(`${base}/v1/save/hardcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() } })).save;
    say(!!save && save.lives === undefined, `a Hardcore run${how} writes no life record of the old leaderboard's into her online save`, save ? `lives: ${JSON.stringify(save.lives ?? null).slice(0, 80)}` : 'no save');
  }
  return played.run;
}

for (let round = 0; round < Number(opt('repeat', '1')); round++) {
if (want('clean')) await cleanCase();

if (want('release')) {
  // A release build's replay (HOR-7721): live's runs all name a release's id, which loads the game with DEV off, where
  // the game never set `game` for the replay to find (only a dev build or ?smoke does), so every one errored ("never
  // opened its camp"). A clean run proven as "dev", then its own job played again by the service as a release build's:
  // proven the same.
  if (external) say(false, "a clean run's job replayed as a release build's", '--service: the case needs the local service');
  else {
    const run = await cleanCase(' (then replayed as a release build)');
    const proof = run ? await settled('softcore', run) : null;
    const dev = proof?.jobs?.at(-1)?.verdict;
    const job = run ? jobsSent.get(run)?.at(-1) : undefined;
    let verdict: Record<string, any> | null = null;
    if (job) {
      const answer = await net(`${serviceDirect}/replay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...job, build: RELEASE }) });
      verdict = json({ status: answer.status, text: answer.text.trim().split('\n').filter(Boolean).at(-1) ?? '' });
    }
    say(!!verdict && !verdict.error && verdict.parted === null && (verdict.agreed ?? []).length > 0, `a clean run's own job replayed as a release build's (${RELEASE}) is proven`, verdict ? `${verdict.error ?? (verdict.parted ? `parted ${JSON.stringify(verdict.parted)}` : `acts ${verdict.agreed.join(',')}`)}; ${verdict.ticks} ticks in ${Number(verdict.seconds).toFixed(1)} s (boot ${Number(verdict.bootSeconds).toFixed(1)} s)` : job ? 'no verdict' : 'the server handed the service no job for it');
    // The server keeps a verdict's marks cut to those its run claimed (HOR-9297, replays.ts slimVerdict): the release
    // build's whole list is cut to the same marks before the two are compared.
    const kept = new Set<string>(dev?.marks ?? []);
    const same = (v: Record<string, any> | null | undefined) => v && JSON.stringify([v.agreed, v.ticks, v.died, v.gold, v.xp, Object.keys(v.items ?? {}).sort(), v.reach, v.marks?.filter((m: string) => kept.has(m))]);
    say(!!dev && same(verdict) === same(dev), 'and the same as its replay as "dev": acts, ticks, death, gold, experience, items, reach, marks', dev ? `dev ${same(dev)?.slice(0, 160)}` : 'no dev verdict');
  }
}

if (want('trail')) {
  // The page's checksums every 150 ticks (HOR-8849, run.ts trailed): a clean run's batches carry them and its box job
  // with them, and its own job with its last checkpoint's checksum spoiled parts there, its refusal naming the stretch
  // from the last trail tick the two worlds agreed at to that checkpoint. Every one before it agreed: the page's trail
  // and the replay's are taken at the same ticks of the same world.
  if (external) say(false, "a clean run's trail agrees with its replay's", '--service: the case needs the local service');
  else {
    const run = await cleanCase(' (then replayed with its last checksum spoiled)');
    const job = run ? jobsSent.get(run)?.at(-1) : undefined;
    const batches = (job?.batches ?? []) as { n: number; act: number; from: number; count: number; sum: number | null; trail?: { from: number; sums: number[] } }[];
    const trails = batches.filter((b) => b.trail);
    const sums = trails.reduce((n, b) => n + b.trail!.sums.length, 0);
    say(sums > 0 && trails.every((b) => b.trail!.from > b.from && b.trail!.from <= b.from + b.count), "a clean run's box job carries its batches' trails, each inside its batch's ticks", `${sums} checksums in ${trails.length} of ${batches.length} batches`);
    const last = batches.filter((b) => b.sum !== null && b.count > 0).at(-1);
    let verdict: Record<string, any> | null = null;
    if (job && last) {
      const spoiled = { ...job, batches: batches.map((b) => (b === last ? { ...b, sum: (b.sum! ^ 1) >>> 0, check: undefined } : b)) };
      const answer = await net(`${serviceDirect}/replay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(spoiled) });
      verdict = json({ status: answer.status, text: answer.text.trim().split('\n').filter(Boolean).at(-1) ?? '' });
    }
    const parted = verdict?.parted as { tick: number; why: string; window?: [number, number] } | null | undefined;
    const lastTrail = last ? trails.filter((b) => b.act === last.act && b.trail!.from <= last.from + last.count).flatMap((b) => b.trail!.sums.map((_, i) => b.trail!.from + i * 150)).filter((t) => t <= last.from + last.count).at(-1) : undefined;
    say(!!parted?.window && lastTrail !== undefined && parted.window[0] === lastTrail && parted.window[1] === parted.tick && /, apart between ticks \d+ and \d+/.test(parted.why), "its job with the last checksum spoiled names the stretch from the last trail tick, every one before agreeing", parted ? `${parted.why}; window ${JSON.stringify(parted.window ?? null)}, the last trail tick ${lastTrail}` : verdict ? `no parting: ${verdict.error ?? 'proven'}` : 'no verdict');
  }
}

if (want('steps')) {
  // The act's opening steps (HOR-9268, run.ts stepSums): a clean run's box job carries the world's checksum by part at its
  // act's start and every 10 ticks to the 150th, 16 steps from the act's first tick. Replayed with them and without them
  // (a build before), its verdict is the same, proven: taken alone, as the checksum is, they change nothing either side.
  // Its own job with one part of one step perturbed (the monsters, 30 ticks into the act) and its next checkpoint's
  // checksum spoiled, so it parts there: the refusal names that part and that step, every step before agreeing.
  if (external) say(false, "a clean run's opening steps agree with its replay's", '--service: the case needs the local service');
  else {
    const run = await cleanCase(' (then replayed with its opening steps perturbed)');
    const job = run ? jobsSent.get(run)?.at(-1) : undefined;
    type Batch = { n: number; act: number; from: number; count: number; sum: number | null; check?: unknown; steps?: { from: number; sums: string[] } };
    const batches = (job?.batches ?? []) as Batch[];
    const acts = [...new Set(batches.map((b) => b.act))];
    const opening = (act: number) => batches.filter((b) => b.act === act && b.steps).flatMap((b) => b.steps!.sums.map((hex, i) => [b.steps!.from + i * 10, hex] as const));
    const firstFrom = (act: number) => batches.find((b) => b.act === act && b.count > 0)?.from;
    const whole = acts.filter((a) => opening(a).length === 16 && opening(a)[0][0] === firstFrom(a) && opening(a).every(([t], i) => t === opening(a)[0][0] + i * 10));
    const size = batches.reduce((n, b) => n + (b.steps ? JSON.stringify(b.steps).length : 0), 0);
    say(acts.length > 0 && whole.length === acts.filter((a) => batches.filter((b) => b.act === a).reduce((n, b) => n + b.count, 0) >= 150).length && whole.length > 0, "a clean run's box job carries each act's opening steps, 16 from its first tick", `acts ${acts.join(',')}: steps whole in ${whole.join(',') || 'none'}, ${size} characters in all`);
    const replay = async (j: unknown) => {
      const answer = await net(`${serviceDirect}/replay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(j) });
      return json({ status: answer.status, text: answer.text.trim().split('\n').filter(Boolean).at(-1) ?? '' }) as Record<string, any> | null;
    };
    const same = (v: Record<string, any> | null | undefined) => v && JSON.stringify([v.error ?? null, v.parted, v.agreed, v.ticks, v.died, v.gold, v.xp, v.items, v.reach, v.marks, v.lastBosses, v.end]);
    const stepped = job ? await replay(job) : null;
    const bare = job ? await replay({ ...job, batches: batches.map(({ steps: _s, ...b }) => b) }) : null;
    say(!!stepped && !stepped.error && stepped.parted === null && same(stepped) === same(bare), 'replayed with its opening steps and without them, proven the same: acts, ticks, gold, experience, items, reach, marks', `with ${same(stepped)?.slice(0, 120) ?? 'no verdict'}; without ${same(bare)?.slice(0, 120) ?? 'no verdict'}`);
    const act = whole[0];
    const from = act !== undefined ? opening(act)[0][0] : -1;
    const due = act !== undefined ? batches.find((b) => b.act === act && b.sum !== null && b.count > 0 && b.from + b.count >= from + 30) : undefined;
    let verdict: Record<string, any> | null = null;
    if (job && due) {
      // The monsters' hash at the step 30 ticks into the act, one bit off (CHECK_PARTS: the sixth part, hex 40-47).
      const perturb = (hex: string) => hex.slice(0, 40) + ((parseInt(hex.slice(40, 48), 16) ^ 1) >>> 0).toString(16).padStart(8, '0') + hex.slice(48);
      const spoiled = batches.map((b) => {
        const steps = b.act === act && b.steps ? { ...b.steps, sums: b.steps.sums.map((hex, i) => (b.steps!.from + i * 10 === from + 30 ? perturb(hex) : hex)) } : b.steps;
        return { ...b, ...(steps && { steps }), ...(b === due && { sum: (b.sum! ^ 1) >>> 0, check: undefined }) };
      });
      verdict = await replay({ ...job, batches: spoiled });
    }
    const parted = verdict?.parted as { tick: number; why: string; steps?: { tick: number; parts: string[]; steps: [number, string[]][] } } | null | undefined;
    const before = parted?.steps?.steps.filter(([t]) => t < from + 30) ?? [];
    say(!!parted?.steps && parted.steps.tick === from + 30 && JSON.stringify(parted.steps.parts) === '["monsters"]' && before.length === 3 && before.every(([, p]) => !p.length) && parted.why.includes(`, first apart 30 ticks into the act at tick ${from + 30}, in monsters`), 'its job with the monsters perturbed 30 ticks into the act names that part and that step, every step before agreeing', parted ? `${parted.why.slice(0, 220)}; steps ${JSON.stringify(parted.steps ?? null).slice(0, 200)}` : verdict ? `no parting: ${verdict.error ?? 'proven'}` : due ? 'no verdict' : 'no checkpoint after the step');
  }
}

for (const cheat of ['damage', 'speed', 'god', 'forge'] as Cheat[]) {
  if (!want(cheat)) continue;
  // Each cheat where it changes something: weapon damage on a Barbarian (a Sorceress's spells don't read it), god mode
  // on a hero standing in the horde for long enough to be hit. The damage for three times as long: Act I's monsters fall
  // to her first blow either way at first, the cheat changing nothing a replay could see, and in 45 s a quarter of the
  // runs went so to their end and were proven (HOR-7090); a monster that lives through a blow ×1.5 is left with less
  // life, and later ones fall a blow sooner, which the next checkpoints see.
  // God mode on a hero who can't outgrow the horde, from 30 s in, played on a batch and a half past the first life it put
  // back, then ended in a tick it puts life back (`cheatFor`), up to four times as long: the Sorceress the other cases play
  // wore what they found, and once she killed Act I's horde before it reached her, nothing hit her, the cheat put back no
  // life, and the run was rightly proven, its replay the same at every tick (HOR-7090, 1 run in 6). Her own class,
  // wearing nothing, she's hit; and a Paladin's Prayer heals the honest hero whole again, so a run ended anywhere was
  // proven where nothing hit her after the last checkpoint's heal (1 in 3 after the merge): ended as the cheat puts life
  // back, the run's last checkpoint holds life her replay hasn't.
  const played = await play(cheat, {
    tamper: cheat,
    ...(cheat === 'damage' && { cls: 'barbarian', seconds: seconds * 3 }),
    ...(cheat === 'god' && { cls: GOD_CLASS, equip: false, afk: true, seconds: seconds * 4, cheatFrom: (seconds * 2) / 3, cheatFor: seconds }),
  });
  lastBatch(played);
  const proof = played.run ? await settled('softcore', played.run) : null;
  const refused = proof?.truth === 'refused';
  if (cheat === 'god') {
    say(played.effect > 0, 'god mode had blows to shrug off', played.effect > 0 ? `${played.effect} life put back, the first ${played.changedAt!.toFixed(1)} s into the act` : 'none: nothing hit her, the cheat changed nothing and its run proves nothing');
    say(!!played.endedOn, 'the run ended in a tick god mode put life back', played.endedOn ? `${played.endedOn.toFixed(2)} life` : `never after ${seconds} s past its first: its last checkpoint may hold nothing the cheat did`);
  }
  if (cheat === 'damage') say(played.effect > 0, 'the damage cheat left a monster less life than an honest blow', `${played.effect} blows ×1.5 a monster lived through`);
  say(refused && !!played.cheated, `a run cheating (${played.cheated ?? cheat}) is refused by its replay`, proof ? `${verdictLine(proof)}${cheat === 'forge' ? `; items claimed ${JSON.stringify(proof.claims)}, gains ${JSON.stringify(proof.gains)}, replayed items ${Object.keys(proof.jobs?.at(-1)?.verdict?.items ?? {}).length}` : ''}` : 'no run');
  if (refused) say(proof.hidden === true && !!proof.marks?.wave, 'the refused run is hidden and the account marked for a ban wave', `hidden ${proof.hidden}, wave ${proof.marks?.wave}`);
}

if (want('stack')) {
  // Her essences (HOR-7090): a stack of three Burning Essences of Terror put into her stash in the server's save (no
  // fresh save has one, and only a Terror tier drops them; her bag is a new hero's, emptied as each case's run starts),
  // then a run that holds it, proven, and one that claims five more in it than it picked up, refused by its replay, which
  // never grew it. A stack that did grow in the replay and was claimed past that is refused by its size in the item's
  // hash (online/test/replays.test.ts): no run of these minutes finds an essence, which only a Terror tier drops.
  const auth = { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() };
  await net(`${base}/v1/save/softcore`, { headers: auth });
  const { makeEssence, TERROR_ESSENCE } = await l.load('/src/game/items.ts');
  const stack = { ...makeEssence(40, 3, TERROR_ESSENCE), at: { x: 9, y: 9 } };
  const given = json(await net(`${base}/local/give`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', cls, grid: 'stash', item: stack }) }));
  say(given.given === 1, 'an essence stack put in her save', `${given.given ?? 0} saves given ${stack.id}`);
  const honest = await play('stack, honest', {});
  lastBatch(honest);
  const held = honest.run ? await settled('softcore', honest.run) : null;
  say(held?.truth === 'proven', 'a run holding an essence stack is proven', held ? verdictLine(held) : 'no run');
  const played = await play('stack', { tamper: 'stack' });
  // A cheating run the batches' essence bound refuses ends at that batch, so none of its ticks are confirmed: whole only
  // where it ran to its own end (HOR-8589: which of the two comes first is timing, so the check failed at random).
  if (played.ended?.reason !== 'refused') lastBatch(played);
  const proof = played.run ? await settled('softcore', played.run) : null;
  // Refused by its replay ("never made as claimed"), or before any replay by the batches' essence bound (HOR-8171,
  // runs.ts essencesFound): outside a Terror tier no essence drops, so a stack grown there ends the run at its batch.
  const byReplay = proof?.truth === 'refused' && /never made as claimed/.test(proof.jobs?.at(-1)?.verdict?.judged?.why ?? '');
  const byBatch = played.ended?.reason === 'refused';
  say(!!played.cheated && (byReplay || byBatch), `a run cheating (${played.cheated ?? 'stack'}) is refused by its replay or its batch`, byReplay ? verdictLine(proof!) : `ended ${played.ended?.reason ?? 'not'} at its batch`);
}

if (want('regrab')) {
  // An item of her start save dropped and picked up again (HOR-7600): a Short Sword put in her bag's first cell in the
  // server's save (a class no other case plays, wearing nothing she finds, so her bag holds it where it was put), then a run in
  // which she drops it at her feet, walks away till a batch without it is confirmed, and walks back onto it, which puts
  // it into the same cell. The batch that brings it back claims it as an item added; its replay must have made it too.
  // It does: the drop goes through her hand (the gear screen's pickUp, then drop), where the item lies in no cell, and
  // the replay notes it there, as changed from the start save's; picked up again, its hash is that one's (it names no
  // cell: replayJob.ts itemHash). Where an item she picked up meanwhile lies over the cell it left (her walk away passes
  // over the act's loot, which comes to her: 1 run in 4 on a Linux runner, whose batches are confirmed later, HOR-7879),
  // it comes back to the first free cell, as the game puts any: said with that item, and its proof held as strictly.
  const own = 'necromancer';
  const auth = { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() };
  await net(`${base}/v1/save/softcore`, { headers: auth });
  const { rollBase } = await l.load('/src/game/items.ts');
  const sword = { ...rollBase('Short Sword', 'normal', 5, 5), at: { x: 0, y: 0 } };
  const given = json(await net(`${base}/local/give`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', cls: own, item: sword }) }));
  say(given.given === 1, 'a Short Sword put in her bag', `${given.given ?? 0} saves given ${sword.id}`);
  const played = await play('regrab', { cls: own, equip: false, seconds: 600, regrab: { at: 15, id: sword.id } });
  lastBatch(played);
  const back = played.regrabbed;
  const same = typeof back === 'object' && back.from.x === back.to.x && back.from.y === back.to.y;
  const taken = typeof back === 'object' && !same && !!back.took;
  say(same || taken, 'an item of her start save is dropped, a batch without it confirmed, and picked up again into its cell (or the first free one, where an item she picked up meanwhile took it)', typeof back === 'object' ? `cell ${back.from.x},${back.from.y} to ${back.to.x},${back.to.y}${back.took ? `, its cell taken by ${back.took.name} (${back.took.id}) at ${back.took.at.x},${back.took.at.y}, picked up meanwhile` : ''}; dropped at tick ${back.dropped}, a batch confirmed to ${back.confirmedPast}, back at ${back.back}` : String(back ?? 'no run'));
  const proof = played.run ? await settled('softcore', played.run) : null;
  say(proof?.truth === 'proven', 'a run that drops an item of her start save and picks it up again is proven', proof ? `${verdictLine(proof)}; items claimed ${JSON.stringify(proof.claims)}` : 'no run');
}

if (want('redraft')) {
  // Akara's re-draft before the run (HOR-7600): a hero who beat Hell's Baal (the balance check's fixed hero) reset at
  // Akara in the camp (her free reset, the `akaraReset` save action), so her next start re-drafts her on the level-up's
  // cards over the camp before its first act. Online it's the server's save actions (HOR-7599), drafted before the
  // run's ticket is asked (Game.ts redraftBeforeTicket), so the run starts from her drafted hero and its replay plays
  // her as she picked: proven, every time (`--repeat`). Asked for after the ticket, the re-draft's first hand waited for
  // the server's seed while the start ended its ticket as one that went nowhere, and the run came out proven, said
  // unplayable, or a replay error that counted against the account, by how the answers fell.
  const own = 'barbarian';
  const save = JSON.parse(readFileSync(join(root, 'tools/harness/heroes', `${own}-terror.json`), 'utf8')).checkpoint as Record<string, any>;
  delete save.mode;
  await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() } });
  const put = json(await net(`${base}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', save }) }));
  say(put.given === 1, "a hero who beat Hell's Baal in the server's save", `${put.given ?? 0} saves`);
  // Long enough to play once her re-draft is drafted: its hands come answer by answer, and the harness's clock runs.
  const played = await play('redraft', {
    cls: own,
    seconds: seconds * 5,
    start: { kind: 'new', difficulty: 'hell' },
    redraft: true,
    inCamp: async (game, sleep) => {
      // Her hero standing in the camp, as a player's page has the hero she starts (the harness's stands the last one).
      // A page just opened may still be standing its camp: asked again till she stands (a swap under way waits).
      for (let i = 0; i < 100 && game.kit?.id !== own; i++) {
        if (!game.swapping) await game.swapHero(own);
        await sleep(100);
      }
      const reset = game.act({ kind: 'akaraReset', cls: own });
      for (let i = 0; i < 50 && game.save.heroes?.[own]?.kept?.run?.redraft === undefined; i++) await sleep(100);
      await sleep(2000);
      return `${game.kit?.id} in the camp, Akara's reset ${reset.ok ? 'applied' : `refused (${reset.error})`}, ${game.save.heroes?.[own]?.kept?.run?.redraft ?? 0} picks owed`;
    },
  });
  lastBatch(played);
  say(/applied/.test(played.camp ?? '') && (played.redrafted ?? 0) > 0, 'her start re-drafted her on the cards over the camp', `${played.camp ?? 'no camp'}; ${played.redrafted ?? 0} cards picked before the run`);
  const proof = played.run ? await settled('softcore', played.run) : null;
  const job = (proof?.jobs ?? []).at(-1);
  // Proven, and on ticks she played: a run of none proves nothing of her build.
  say(!!job && proof?.truth === 'proven' && job.state === 'done' && job.tries === 0 && (played.played ?? 0) > 0 && !proof?.hidden && Number(proof?.marks?.errors ?? 0) === 0, 'a run re-drafted at its start is proven, never refused, the account never flagged', proof ? `${verdictLine(proof)}; ${played.played ?? 0} ticks played; job ${job?.state ?? 'none'} after ${job?.tries ?? 0} tries${job?.verdict?.unplayable ? `, ${job.verdict.unplayable}` : ''}; truth ${proof.truth}, marks ${JSON.stringify(proof.marks)}; tier 2's flags ${JSON.stringify(proof.stats?.flags ?? [])}` : 'no run');
}

if (want('reach')) {
  // What she reached, raised in the copy her batches claim (HOR-7090, onlinePlay.ts Reach): her level one more, or 99,
  // five stat points, the Terror ladder open at tier 500, Hell opened, her best time on Normal at five hours (HOR-7458).
  // Each refused: by the batch's gate where only a win opens it (runPatch.ts reachFault), the experience it would cost
  // is past the run's cap or the best time past the run's clock (clockFault), else by the replay, whose save never
  // reached as much (replayJob.ts judge).
  // Each cheat on a bank of hers on a class of its own: a bank the batches kept (the replay refuses it later) would be
  // the next run's start for her class.
  const own: Partial<Record<string, string>> = { level: 'amazon', ladder: 'assassin', stats: 'druid' };
  for (const cheat of REACHES) {
    const played = await play(cheat, { tamper: cheat, ...(own[cheat] && { cls: own[cheat] }) });
    const proof = played.run ? await settled('softcore', played.run) : null;
    const why = played.ended?.reason === 'refused' ? `the batch's check: ${proof?.why ?? played.ended.reason}` : proof ? verdictLine(proof) : 'no run';
    say(!!played.cheated && (played.ended?.reason === 'refused' || proof?.truth === 'refused'), `a run cheating (${played.cheated ?? cheat}) is refused`, why);
  }
}

if (want('keys')) {
  // Pandemonium's keys (HOR-7598): the save holds them as ids, no item a check reads, so a batch could write any. A Key
  // of Terror she never picked up, written into her copy: in a Normal run refused by the batch's gate (they drop in a
  // Terror tier alone, runPatch.ts runFault); in a Terror tier, where she might have found one, the run is replayed whole
  // and refused by its replay, which never held it (replayJob.ts judge, the verdict's marks).
  const normal = await play('keys', { tamper: 'keys' });
  const gate = normal.run ? await proofOf('softcore', normal.run) : null;
  say(!!normal.cheated && normal.ended?.reason === 'refused' && /pandemonium/.test(gate?.why ?? ''), `a run cheating (${normal.cheated ?? 'keys'}) in a Normal run is refused by the batch's gate`, gate ? `${normal.ended?.reason}: ${gate.why}` : 'no run');
  const hero = 'barbarian';
  await heroSave(hero, 'softcore');
  const tier = await play('keys in a tier', { tamper: 'keys', cls: hero, start: { kind: 'terror', offer: 0 }, seconds: 90, cheatFrom: 30 });
  const proof = tier.run ? await settled('softcore', tier.run) : null;
  const judged = proof?.jobs?.at(-1)?.verdict?.judged;
  say(!!tier.cheated && proof?.truth === 'refused' && /pk1:forgedkeyaaaaaaa claimed, never replayed/.test(judged?.why ?? ''), `a run cheating (${tier.cheated ?? 'keys'}) in a Terror tier is replayed whole and refused`, proof ? `${verdictLine(proof)}; job ${proof.jobs?.at(-1)?.reason ?? 'none'}` : `no run (${tier.ended?.reason ?? 'open'})`);
}

if (want('clock')) {
  // Twice the play: the sped clock past the server's slack with room to spare, on a busy machine too.
  const played = await play('clock', { tamper: 'clock', seconds: seconds * 2 });
  say(played.ended?.reason === 'speed', "a game clock at four times real time is ended by the server's clock check", `${played.ended?.reason ?? 'not ended'}`);
}

if (want('smith')) {
  // The act's smith after Andariel: a gamble rolled by the server's seed mid-run, worn; its replay must roll the same.
  // Every run's world is the server's seed's: up to three runs, a class each, till one fells Andariel within 15 minutes
  // and reaches her smith.
  const CLASSES = ['assassin', 'barbarian', 'paladin'];
  let played = await play('smith', { smith: true, cls: CLASSES[0], seconds: 900 });
  for (let tries = 1; tries < CLASSES.length && typeof played.gambled === 'string' && played.gambled.includes('never fell'); tries++) {
    played = await play('smith', { smith: true, cls: CLASSES[tries], seconds: 900 });
  }
  const gambled = played.gambled;
  if (!played.run || typeof gambled !== 'object') say(false, "a gamble at the act's smith mid-run replays the same", `${typeof gambled === 'string' ? gambled : 'no run'}${played.run ? `; the run ${played.ended?.reason}: ${(await proofOf('softcore', played.run)).why}` : ''}`);
  else {
    const proof = await settled('softcore', played.run);
    const job = (proof.jobs ?? []).at(-1);
    const items = job?.verdict?.items ?? {};
    say(proof.truth === 'proven' && !!items[gambled.id], `a gamble at the act's smith mid-run (${gambled.name}), worn, replays the same`, `${verdictLine(proof)}; the replay ${items[gambled.id] ? 'made' : 'never made'} ${gambled.id}`);
  }
}

if (want('resurrect')) {
  // HOR-7725: Resurrect at the act's smith mid-run: her hireling fallen in an earlier run (his record `dead`), and her
  // gold; she fells the act's boss and goes to the smith. Since HOR-8762 (the owner, 28 Nov: "no need to revive") he
  // gets up at the run's first frame, his death forgotten in her save, so her window offers no Resurrect and he is up;
  // where he fell again within MERC_BACK's seconds of reaching her, she resurrects him through the window's own line.
  // Either way the run is proven. Up to three runs, a class each, till one reaches the smith.
  const CLASSES = ['assassin', 'barbarian', 'paladin'];
  let played: Played | null = null;
  for (let k = 0; k < CLASSES.length && (!played || !played.resurrected || /never/.test(played.resurrected)); k++) {
    const c = CLASSES[k];
    await heroSave('amazon', 'softcore', 0, (save) => {
      save.gold = 50_000;
      save.mercs = { ...(save.mercs ?? {}), [c]: { active: 'rogue', hired: { rogue: { name: 0, picks: [], dead: true } } } };
    });
    played = await play(`resurrect ${k + 1}`, { smith: true, resurrect: true, cls: c, seconds: 900 });
  }
  const said = played?.resurrected ?? 'no run';
  const proof = played?.run ? await settled('softcore', played.run) : null;
  say(/resurrected for|hireling is up/.test(said), "her hireling fallen in an earlier run is up at the act's smith (HOR-8762), or resurrected there", said);
  say(!!played?.run && played.ended?.reason !== 'refused' && proof?.reason !== 'refused', 'the run goes on, never refused', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
  if (/resurrected for|hireling is up/.test(said)) say(proof?.truth === 'proven', 'and is proven', proof ? verdictLine(proof) : 'no run');
}

if (want('baal')) {
  // CONTINUE TO NIGHTMARE after Baal (HOR-7488): Baal's screen's way on went into no log, the act's last batch took the
  // world past it (the floor swept, her action dropped), its replay stood on Baal's screen, and every run continued past
  // Baal was refused. A level 92 Barbarian (the balance check's hero, her bank Hell's Act V) given a saved run of
  // Normal's Act V, so CONTINUE starts her there and Baal falls in minutes; then on into Nightmare, proven, and the same
  // as its replay at every tick.
  const hero = 'barbarian';
  await heroSave(hero, 'softcore', 0, (save) => {
    const kept = save.heroes[hero].kept;
    const { continuedAt: _at, pastBaal: _past, ...run } = kept.run;
    save.heroes[hero].run = { ...structuredClone(kept), difficulty: 'normal', act: 5, run };
  });
  const played = await play('baal', { cls: hero, start: { kind: 'continue' }, onward: 1, seconds: 600 });
  const proof = played.run ? await settled('softcore', played.run) : null;
  const traced = played.run ? everyTick(played.run) : null;
  say(played.reached === 'nightmare', 'a run continued past Baal reaches Nightmare', `${played.reached ?? 'never past Baal'}; ended ${played.ended?.reason ?? 'open'}`);
  say(proof?.truth === 'proven' && !!traced?.same, 'a run continued past Baal into Nightmare is proven, and the same as its replay at every tick', proof ? `${verdictLine(proof)}; ${traced?.text}` : 'no run');
}

if (want('baalend')) {
  // HOR-7725: Baal's screen's other ways out, which no case pressed: END THE RUN (the run ends won, his fall its last
  // boss's) and Charsi's wares (`town`). The `baal` case's hero, a saved run of Normal's Act V, plays CONTINUE till Baal
  // falls, then presses one; each run must be proven, never refused, END THE RUN's won.
  const hero = 'barbarian';
  for (const way of (process.env.D2S_BAALEND ? [process.env.D2S_BAALEND] : ['end', 'town']) as ('end' | 'town')[]) {
    await heroSave(hero, 'softcore', 0, (save) => {
      const kept = save.heroes[hero].kept;
      const { continuedAt: _at, pastBaal: _past, ...run } = kept.run;
      save.heroes[hero].run = { ...structuredClone(kept), difficulty: 'normal', act: 5, run };
    });
    const played = await play(`baalend ${way}`, { cls: hero, start: { kind: 'continue' }, afterBaal: way, seconds: 600 });
    const proof = played.run ? await settled('softcore', played.run) : null;
    say(/pressed/.test(played.afterBaal ?? ''), `Baal felled, ${way === 'end' ? 'END THE RUN' : "Charsi's wares"} pressed`, `${played.afterBaal ?? 'no Baal'}; ended ${played.ended?.reason ?? 'open'}`);
    // END THE RUN ends it won; Charsi's window leads back to Baal's screen, and the bot leaves by SAVE AND EXIT (quit).
    say((way === 'end' ? played.ended?.reason === 'won' : played.ended?.reason !== 'refused') && proof?.reason !== 'refused' && proof?.truth === 'proven', way === 'end' ? 'the run ends won and is proven' : 'the run goes on, never refused, and is proven', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? ` (${proof.why})` : ''}; ${verdictLine(proof)}` : 'no run');
  }
}

if (want('baalwares')) {
  // HOR-7988: past Baal, Charsi's wares, a rank of them bought, back to his screen and END THE RUN, as a player's run did on
  // 15 Nov. END THE RUN banked the run without ending its act's log: the ways and the buy past Baal's last tick never
  // reached the run's last batch, the replay never bought the rank, its hero parted from the page's, and the honest run
  // was refused. The `baal` case's hero; the run ends won and is proven, the same as its replay at every tick.
  const hero = 'barbarian';
  await heroSave(hero, 'softcore', 0, (save) => {
    const kept = save.heroes[hero].kept;
    const { continuedAt: _at, pastBaal: _past, ...run } = kept.run;
    save.heroes[hero].run = { ...structuredClone(kept), difficulty: 'normal', act: 5, run };
    // A rank of Strength short of its maximum, so the rank she buys is a whole one, which raises her at once.
    if ((save.ranks?.strength ?? 0) > 0) save.ranks.strength -= 1;
  });
  const played = await play('baalwares', { cls: hero, start: { kind: 'continue' }, afterBaal: 'wares', seconds: 600 });
  const proof = played.run ? await settled('softcore', played.run) : null;
  const traced = played.run ? everyTick(played.run) : null;
  say(/bought for [1-9]/.test(played.afterBaal ?? ''), "Baal felled, Charsi's wares pressed, a rank bought, END THE RUN pressed", `${played.afterBaal ?? 'no Baal'}; ended ${played.ended?.reason ?? 'open'}`);
  say(played.ended?.reason === 'won' && proof?.truth === 'proven' && !!traced?.same, 'a run that bought a rank past Baal and ended ends won, is proven, and is the same as its replay at every tick', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? ` (${proof.why})` : ''}; ${verdictLine(proof)}; ${traced?.text}` : 'no run');
}

for (const over of [false, true]) {
  if (!want(over ? 'mercover' : 'merchand')) continue;
  // `mercover` (HOR-7724): the same with her character screen open first, his panel opened over it (O), as D2's left
  // panels replace each other: the game shuts hers through its close button (Game.ts shutLeft), which the replay's page
  // never pressed, so his panel never opened in the replay and the move on his doll failed, an honest run refused.
  // HOR-7676: a weapon handed to her hireling mid-run from his panel (a right-click onto his paper doll), as the report's
  // video did with a spear. His doll's hands weren't logged: the move happened on the device and the server, never in
  // the run's replay, whose hireling fought unarmed, and the honest run was refused. A hero who beat Hell's Baal, a
  // spear in her bag and a Desert Mercenary fighting for her unarmed, plays Hell till the bot stops; the spear goes onto
  // him and she plays on past two batches. The run goes on and is proven. D2S_CHECK_SAVE=<file> plays that save instead
  // (a diagnosis only).
  const hero = (process.env.D2S_CHECK_CLS ?? 'amazon') as string;
  const own = process.env.D2S_CHECK_SAVE;
  if (own) {
    await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() } });
    const save = JSON.parse(readFileSync(own, 'utf8'));
    // D2S_CHECK_ADD=<base>@x,y: that base rolled into her bag there first (a diagnosis only).
    const add = /^(.+)@(\d+),(\d+)$/.exec(process.env.D2S_CHECK_ADD ?? '');
    if (add) {
      const { rollBase } = await l.load('/src/game/items.ts');
      save.inventoryByClass[hero].push({ ...rollBase(add[1], 'magic', 50, 50, hero), at: { x: Number(add[2]), y: Number(add[3]) } });
    }
    const put = json(await net(`${base}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', save }) }));
    if (put.given !== 1) throw new Error(`the save never went in (${JSON.stringify(put)})`);
  } else {
    // A spear in her bag, its first cell, and him unarmed: what goes on him is hers, the same every run.
    const { rollBase } = await l.load('/src/game/items.ts');
    const spear = { ...rollBase('Spear', 'magic', 30, 30, hero), at: { x: 0, y: 0 } };
    await heroSave(hero, 'softcore', 0, (save) => {
      save.inventoryByClass[hero] = [spear];
      save.mercs = { ...(save.mercs ?? {}), [hero]: { active: 'desert', hired: { desert: { name: 0, picks: [] } } } };
      // The Dark Wanderer not named yet: the camp names him on her copy alone, and a batch re-based on the server's save
      // after his doll's moves (`differs`) wrote the note, which no run may: the run refused (HOR-7748).
      delete save.wandererNamed;
    });
  }
  const played = await play(over ? 'mercover' : 'merchand', {
    cls: hero,
    equip: false,
    seconds: seconds * 4,
    start: own ? { kind: 'continue' } : { kind: 'new', difficulty: 'hell' },
    inRun: {
      at: Number(process.env.D2S_CHECK_AT ?? 90),
      act: async (game, page, gear, mercGear) => {
        game.app.ticker.start();
        delete game.input.moveVector;
        game.input.release();
        const run = game.onlineRun;
        if (!run) return 'no run';
        for (let i = 0; i < 300 && game.state !== 'playing'; i++) await page.sleep(100);
        if (game.state !== 'playing') return `she stands in '${game.state}'`;
        const merc = game.save.mercs?.[hero];
        const worn = () => merc?.hired?.[merc.active]?.worn ?? {};
        const before = JSON.stringify(Object.fromEntries(Object.entries(worn()).map(([k, v]: [string, any]) => [k, v?.id])));
        if (over) {
          game.command('character', 'playing');
          if (game.state !== 'character') return `her screen never opened ('${game.state}')`;
        }
        game.command('merc');
        // His paper doll's hands (Game.ts showCharacter's `mercGear`): a right-click from her bag puts it on him.
        const hand = mercGear();
        if (game.state !== 'character' || !hand) return `his panel never opened ('${game.state}')`;
        // Her bag's items, each tried on him with a right-click till one goes on: the spear her save holds, or (her own
        // save, D2S_CHECK_SAVE) what she found in the run first.
        const bag = game.inventoryOf(hero) as any[];
        const runFound = (i: any) => game.itemIndex?.().refOf(i)?.$r !== undefined;
        const found = [...bag.filter(runFound), ...bag.filter((i) => !runFound(i))];
        const tried: string[] = [];
        for (const item of found) {
          hand.equip(item);
          tried.push(`${item.base}`);
          if (JSON.stringify(Object.fromEntries(Object.entries(worn()).map(([k, v]: [string, any]) => [k, v?.id]))) !== before) break;
        }
        const after = JSON.stringify(Object.fromEntries(Object.entries(worn()).map(([k, v]: [string, any]) => [k, v?.id])));
        // Shut as a player shuts it (the screen's close, logged), back to play.
        gear()?.close?.();
        if (game.state !== 'playing') return `his panel shut, she stands in '${game.state}'`;
        if (after === before) return `nothing in her bag goes on him (${found.length}: ${tried.join(', ') || 'none'})`;
        const at = run.ticks + run.turns.length;
        // Played on past two batches: the bot's walk, round where she stands.
        const here = { x: game.world.player.x, y: game.world.player.y };
        for (let i = 0; i < 1200 && run.ticks <= at + 60 * 30 && !run.over && game.state !== 'dead'; i++) {
          if (game.state === 'levelUp') pickCard();
          if (game.state === 'playing' && i % 20 === 0) game.command('walk', { x: here.x + (i % 40 < 20 ? 200 : -200), y: here.y });
          await page.sleep(100);
        }
        return `${tried.at(-1)} onto him at tick ${at}; ${run.over ? `the run ended ${run.over.reason}` : `played on to tick ${run.ticks}`}`;
      },
    },
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  const handed = /onto him/.test(played.inRun ?? '');
  say(handed, `an item of her bag goes onto her hireling mid-run, from his panel${over ? ' opened over her character screen' : ''}`, played.inRun ?? 'no run');
  say(handed && played.ended?.reason !== 'refused' && proof?.reason !== 'refused', 'the run goes on: no batch refused', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
  if (handed) say(proof?.truth === 'proven', 'and is proven', proof ? verdictLine(proof) : 'no run');
  // And her copy was the server's save all along (HOR-7724): a move the server put back reloaded her copy, the spear
  // back in her bag, which the replay's copy never had, so a later read of it parted the run, now and then.
  const reloads = loadedOver(played);
  if (handed) say(!reloads.length, "her copy is the server's save throughout", reloads.length ? `loaded over it: ${reloads.join(', ')}` : "never loaded over but by the run's end");
}

if (only.includes('christmas')) {
  // HOR-9085's event, played as its first days will be (5 Dec: the replay check before it turns on by date): the server's
  // clock on 6 Dec (DAY), so its runs' start stamps are the event's, as a live run's ticket is. A hero who beat Hell's
  // Baal, 11 Stolen Presents back already, hires the Frost Grump at Kashya and takes the tree's present a day (each the
  // server's save action at its stamp), a present she or he can wear put on, then a Terror tier, where Krampus comes at
  // 30-100 s (krampus.ts KRAMPUS_TERROR): felled, the twelfth present. Then the tree gives Krampus's Horns, she wears
  // them, and a second tier with the Horns and the Frost Grump. Each run proven and the same as its replay at every
  // tick. Last a run started at 23:57 UTC on 5 Dec and played past midnight: no Krampus in it nor in its replay.
  const hero = (process.env.D2S_CHECK_CLS ?? 'barbarian') as string;
  // HOR-9177: she starts in a Krampus's Horns as 20261205.3 made it (its +4 and the level 20 Blizzard on kill), two
  // tempers on the proc's line and two on its All Skills, as a live account holds one: the server keeps it so, the page
  // and every replay bring it up as they read it (items.ts upgradeOwnUnique), the same at every tick.
  const itemsMod = await l.load('/src/game/items.ts');
  const statsMod = await l.load('/src/game/itemStats.ts');
  const { OWN_PAST } = await l.load('/src/game/ownUniques.ts');
  statsMod.useItemStats(JSON.parse(readFileSync(join(root, 'public/d2/itemstats.json'), 'utf8')));
  const oldHorns = { ...itemsMod.makeKrampusHorns(), forge: { t: { s0: 2, s6: 2 } } };
  oldHorns.stats = statsMod.fixedRowStats(OWN_PAST["Krampus's Horns"][0].props, oldHorns.roll?.[2] ?? 85);
  statsMod.useItemStats(null);
  await heroSave(hero, 'softcore', 0, (save) => {
    save.gold = 5_000_000;
    save.christmas = { presents: 11 };
    delete save.christmasGift;
    // Room in her bag for the tree's present and the Horns.
    save.inventoryByClass[hero] = [];
    save.equippedByClass[hero] = { ...save.equippedByClass[hero], head: oldHorns };
  });
  const { onlineHere } = await l.load('/src/game/online/page.ts');
  const { mercOwner } = await l.load('/src/game/mercGear.ts');
  const auth = () => ({ 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() });
  const serverSave = async () => json(await net(`${base}/v1/save/softcore`, { headers: auth() })).save as Record<string, any>;
  const stand = async (game: any, sleep: (ms: number) => Promise<void>) => {
    for (let i = 0; i < 100 && game.kit?.id !== hero; i++) {
      if (!game.swapping) await game.swapHero(hero);
      await sleep(100);
    }
  };
  const settle = async (sleep: (ms: number) => Promise<void>) => {
    for (let k = 0; k < 100 && (onlineHere()?.sync.busy || onlineHere()?.sync.rolling); k++) await sleep(100);
  };
  const act = async (game: any, sleep: (ms: number) => Promise<void>, body: Record<string, unknown>) => {
    const r = game.act(body);
    await settle(sleep);
    return r as { ok: boolean; error?: string; done?: { item?: { id: string; name: string; base: string; type: string } } };
  };
  const worn = (game: any) => Object.values((game.equippedOf(hero) ?? {}) as Record<string, { name: string } | null>).filter(Boolean).map((i) => i!.name);
  const grump = (game: any) => {
    const m = game.save.mercs?.[hero];
    return m?.active === 'frostGrump' ? `the Frost Grump fights for her (picks ${m.hired.frostGrump.picks.join(', ')}; wears ${Object.values(m.hired.frostGrump.worn ?? {}).filter(Boolean).map((i: any) => i.name).join(', ') || 'nothing'})` : `no Frost Grump (${m?.active ?? 'none'})`;
  };
  const judged = async (name: string, played: Played) => {
    lastBatch(played);
    const proof = played.run ? await settled('softcore', played.run) : null;
    say(proof?.truth === 'proven' && !proof?.hidden && Number(proof?.marks?.errors ?? 0) === 0, `${name}: proven, never refused`, proof ? `${verdictLine(proof)}; truth ${proof.truth}, marks ${JSON.stringify(proof.marks)}` : 'no run');
    if (played.run) {
      const ticks = everyTick(played.run);
      say(ticks.same, `${name}: the same as its replay at every tick`, ticks.text);
    }
    return proof;
  };
  // Krampus as the run stands 150 s into its act (he comes at 30-100 s in a tier, krampus.ts KRAMPUS_TERROR).
  const krampusNow = { at: 150, act: (game: any) => JSON.stringify({ roll: game.world.krampus ?? null, standing: game.world.enemies.some((e: any) => e.krampus && !e.dead) }) };
  const bag = (game: any) => (game.inventoryOf(hero) as { id: string; name: string; base: string }[]).map((i) => ({ id: i.id, name: i.name, base: i.base }));
  const day = () => new Date(DAY + offset + clock()).toISOString();

  const first = await play('christmas 1', {
    cls: hero,
    equip: false,
    seconds: 360,
    start: { kind: 'terror', offer: 0 },
    midRun: krampusNow,
    inCamp: async (game, sleep) => {
      await stand(game, sleep);
      const hire = await act(game, sleep, { kind: 'hire', cls: hero, type: 'frostGrump', name: 0 });
      const had = new Set(bag(game).map((i) => i.id));
      const gift = await act(game, sleep, { kind: 'christmasGift', cls: hero });
      for (let k = 0; k < 100 && game.save.christmasGift === undefined; k++) await sleep(100);
      const day1 = game.save.christmasGift;
      const item = bag(game).find((i) => !had.has(i.id));
      const count = bag(game).length;
      const again = await act(game, sleep, { kind: 'christmasGift', cls: hero });
      await sleep(2000);
      await settle(sleep);
      const second = bag(game).length === count ? 'nothing more given' : 'ANOTHER GIVEN';
      // A ring or an amulet onto the Frost Grump (his slots, HOR-8679); a jewel or a charm stays in her bag.
      const onHim = item && (item.base === 'Ring' || item.base === 'Amulet') ? await act(game, sleep, { kind: 'equip', cls: hero, owner: mercOwner('frostGrump'), item: item.id, stash: false }) : null;
      return `${day()}: hire ${hire.ok ? 'applied' : `refused (${hire.error})`}; present ${day1 !== undefined ? `given (day ${day1}): ${item?.name ?? 'essences into the count'}` : `none (${gift.ok ? 'answered' : gift.error})`}; a second the same day: ${second} (${again.ok ? 'asked' : again.error})${onHim ? `; onto him ${onHim.ok ? 'applied' : `refused (${onHim.error})`}` : ''}; ${grump(game)}`;
    },
  });
  console.log(`  christmas 1 camp: ${first.camp}`);
  await judged("a Christmas run with the Frost Grump, in an old Krampus's Horns (HOR-9177)", first);
  let afterFirst = await serverSave();
  // Krampus left standing when the bot stops (a tier's last wave fells him with no present): up to two runs more, each
  // a Christmas run proven at every tick, till one fells him for the twelfth present.
  for (let k = 0; k < 2 && afterFirst?.christmas?.presents !== 12; k++) {
    const more = await play(`christmas 1 again ${k + 1}`, { cls: hero, equip: false, seconds: 360, start: { kind: 'terror', offer: 0 }, midRun: krampusNow });
    console.log(`  christmas 1 again ${k + 1}: Krampus ${more.midRun}`);
    await judged(`a Christmas run again (${k + 1})`, more);
    afterFirst = await serverSave();
  }
  say(afterFirst?.christmas?.presents === 12, 'Krampus fell in a run: the twelfth present in the server save', JSON.stringify(afterFirst?.christmas ?? null));
  say(/hire applied; present given/.test(first.camp ?? '') && /nothing more given/.test(first.camp ?? '') && /the Frost Grump fights/.test(first.camp ?? ''), "Kashya's Frost Grump and the day's present taken on 6 Dec, no second that day", first.camp ?? 'no camp');
  say(/"met":true/.test(first.midRun ?? ''), 'Krampus came in the first run', first.midRun ?? 'not read');

  const second = await play('christmas 2', {
    cls: hero,
    equip: false,
    seconds: 300,
    start: { kind: 'terror', offer: 0 },
    midRun: krampusNow,
    inCamp: async (game, sleep) => {
      await stand(game, sleep);
      // What she picked up in the first run sold at Charsi's, so the Horns have room, as a player makes it.
      for (const item of bag(game)) await act(game, sleep, { kind: 'sell', cls: hero, item: item.id });
      const tree = await act(game, sleep, { kind: 'christmasTree', cls: hero });
      for (let k = 0; k < 100 && !game.save.christmas?.given; k++) await sleep(100);
      const horns = bag(game).find((i) => i.name === "Krampus's Horns");
      const on = horns ? await act(game, sleep, { kind: 'equip', cls: hero, owner: 'hero', item: horns.id, stash: false }) : null;
      return `${day()}: the tree ${horns ? `gives ${horns.name}` : `gave nothing (${tree.ok ? 'answered' : tree.error})`}; worn ${on?.ok ? 'applied' : `refused (${on?.error ?? 'none'})`}; she wears ${worn(game).join(', ')}; ${grump(game)}`;
    },
  });
  console.log(`  christmas 2 camp: ${second.camp}`);
  await judged("a Christmas run with Krampus's Horns worn and the Frost Grump", second);
  const afterSecond = await serverSave();
  const head = afterSecond?.equippedByClass?.[hero]?.head;
  say(head?.name === "Krampus's Horns" && afterSecond?.christmas?.given === true, "the Horns from the tree, worn, in the server save", `${head?.name ?? 'nothing'} on her head; ${JSON.stringify(afterSecond?.christmas ?? null)}`);
  say(/"met":true/.test(second.midRun ?? ''), 'Krampus came again in the second run (one a run, the first of twelve more)', second.midRun ?? 'not read');
  // The old Horns, taken off for the tree's (HOR-9177): as the server holds it (the old row or today's: either is legit),
  // and as every page reads it, its seed's stats on today's row and its tempers on the same lines.
  const held = [...(afterSecond?.inventoryByClass?.[hero] ?? [])].find((i: any) => i.id === oldHorns.id);
  statsMod.useItemStats(JSON.parse(readFileSync(join(root, 'public/d2/itemstats.json'), 'utf8')));
  const oldNow = held ? itemsMod.readItem(JSON.parse(JSON.stringify(held))) : null;
  const legitNow = oldNow ? itemsMod.rollMatches(oldNow) : null;
  statsMod.useItemStats(null);
  say(
    !!oldNow && oldNow.stats?.some((st: any) => st.stat === 'item_aura') && !oldNow.stats?.some((st: any) => st.stat === 'item_skillonkill') && JSON.stringify(oldNow.forge) === JSON.stringify(oldHorns.forge) && legitNow === true,
    'the old Horns, read as a page reads it: brought up to the row, tempers kept, its seed rolling it',
    oldNow ? `held as ${held.stats.some((st: any) => st.stat === 'item_skillonkill') ? 'the old row' : "today's row"}; read: ${oldNow.stats.map((st: any) => `${st.stat} ${st.value}`).join(', ')}; forge ${JSON.stringify(oldNow.forge)}; seed ${legitNow}` : 'not in her bag',
  );

  // HOR-9177's twelve more: eleven back already (the server's save as a live account's would hold them), Krampus felled
  // for the twelfth, then the tree gives Krampus's Mask, put on the Frost Grump, and a tier with it. Each run proven and
  // the same as its replay at every tick.
  await net(`${base}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', save: { ...afterSecond, christmas: { ...afterSecond.christmas, mask: 11 } } }) });
  let afterMore = await serverSave();
  for (let k = 0; k < 3 && afterMore?.christmas?.mask !== 12; k++) {
    const more = await play(`christmas mask ${k + 1}`, { cls: hero, equip: false, seconds: 360, start: { kind: 'terror', offer: 0 }, midRun: krampusNow });
    console.log(`  christmas mask ${k + 1}: Krampus ${more.midRun}`);
    await judged(`a Christmas run for the twelve more (${k + 1})`, more);
    afterMore = await serverSave();
  }
  say(afterMore?.christmas?.mask === 12 && afterMore?.christmas?.presents === 12, 'Krampus fell for the twelfth of the twelve more, in the server save', JSON.stringify(afterMore?.christmas ?? null));
  const masked = await play('christmas mask worn', {
    cls: hero,
    equip: false,
    seconds: 300,
    start: { kind: 'terror', offer: 0 },
    inCamp: async (game, sleep) => {
      await stand(game, sleep);
      for (const item of bag(game)) await act(game, sleep, { kind: 'sell', cls: hero, item: item.id });
      const tree = await act(game, sleep, { kind: 'christmasTree', cls: hero });
      for (let k = 0; k < 100 && !game.save.christmas?.maskGiven; k++) await sleep(100);
      const mask = bag(game).find((i) => i.name === "Krampus's Mask");
      const on = mask ? await act(game, sleep, { kind: 'equip', cls: hero, owner: mercOwner('frostGrump'), item: mask.id, stash: false }) : null;
      return `${day()}: the tree ${mask ? `gives ${mask.name}` : `gave nothing (${tree.ok ? 'answered' : tree.error})`}; onto him ${on?.ok ? 'applied' : `refused (${on?.error ?? 'none'})`}; ${grump(game)}`;
    },
  });
  console.log(`  christmas mask worn camp: ${masked.camp}`);
  await judged("a Christmas run with Krampus's Mask on the Frost Grump and the Horns on her", masked);
  const afterMask = await serverSave();
  const onHim = afterMask?.mercs?.[hero]?.hired?.frostGrump?.worn?.head;
  say(onHim?.name === "Krampus's Mask" && afterMask?.christmas?.maskGiven === true, "the Mask from the tree, on the Frost Grump, in the server save", `${onHim?.name ?? 'nothing'} on his head; ${JSON.stringify(afterMask?.christmas ?? null)}`);

  // HOR-9184's twelve more past the Mask's: eleven back already, Krampus felled for the twelfth, then the tree gives Krampus's Lash, put
  // in the Frost Grump's hand (its Conviction borne round him), and a tier with it. Each run proven and the same as its
  // replay at every tick.
  await net(`${base}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', save: { ...afterMask, christmas: { ...afterMask.christmas, lash: 11 } } }) });
  let afterLast = await serverSave();
  for (let k = 0; k < 3 && afterLast?.christmas?.lash !== 12; k++) {
    const more = await play(`christmas lash ${k + 1}`, { cls: hero, equip: false, seconds: 360, start: { kind: 'terror', offer: 0 }, midRun: krampusNow });
    console.log(`  christmas lash ${k + 1}: Krampus ${more.midRun}`);
    await judged(`a Christmas run for the Lash's twelve (${k + 1})`, more);
    afterLast = await serverSave();
  }
  say(afterLast?.christmas?.lash === 12 && afterLast?.christmas?.mask === 12, "Krampus fell for the twelfth of the Lash's twelve, in the server save", JSON.stringify(afterLast?.christmas ?? null));
  const lashed = await play('christmas lash worn', {
    cls: hero,
    equip: false,
    seconds: 300,
    start: { kind: 'terror', offer: 0 },
    inCamp: async (game, sleep) => {
      await stand(game, sleep);
      for (const item of bag(game)) await act(game, sleep, { kind: 'sell', cls: hero, item: item.id });
      const tree = await act(game, sleep, { kind: 'christmasTree', cls: hero });
      for (let k = 0; k < 100 && !game.save.christmas?.lashGiven; k++) await sleep(100);
      const lash = bag(game).find((i) => i.name === "Krampus's Lash");
      const on = lash ? await act(game, sleep, { kind: 'equip', cls: hero, owner: mercOwner('frostGrump'), item: lash.id, stash: false }) : null;
      return `${day()}: the tree ${lash ? `gives ${lash.name}` : `gave nothing (${tree.ok ? 'answered' : tree.error})`}; into his hand ${on?.ok ? 'applied' : `refused (${on?.error ?? 'none'})`}; ${grump(game)}`;
    },
  });
  console.log(`  christmas lash worn camp: ${lashed.camp}`);
  await judged("a Christmas run with Krampus's Lash and Mask on the Frost Grump and the Horns on her", lashed);
  const afterLash = await serverSave();
  const inHand = afterLash?.mercs?.[hero]?.hired?.frostGrump?.worn?.weapon;
  say(inHand?.name === "Krampus's Lash" && afterLash?.christmas?.lashGiven === true, "the Lash from the tree, in the Frost Grump's hand, in the server save", `${inHand?.name ?? 'nothing'} in his hand; ${JSON.stringify(afterLash?.christmas ?? null)}`);

  // HOR-9188's last twelve: eleven back already, Krampus felled for the twelfth, then the tree gives Krampus's Hide, put
  // on the Frost Grump (its Lower Resist on his blows), and a tier with it. Each run proven and the same as its replay at
  // every tick.
  await net(`${base}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', save: { ...afterLash, christmas: { ...afterLash.christmas, hide: 11 } } }) });
  let afterFinal = await serverSave();
  for (let k = 0; k < 3 && afterFinal?.christmas?.hide !== 12; k++) {
    const more = await play(`christmas hide ${k + 1}`, { cls: hero, equip: false, seconds: 360, start: { kind: 'terror', offer: 0 }, midRun: krampusNow });
    console.log(`  christmas hide ${k + 1}: Krampus ${more.midRun}`);
    await judged(`a Christmas run for the last twelve (${k + 1})`, more);
    afterFinal = await serverSave();
  }
  say(afterFinal?.christmas?.hide === 12 && afterFinal?.christmas?.lash === 12, 'Krampus fell for the twelfth of the last twelve, in the server save', JSON.stringify(afterFinal?.christmas ?? null));
  const hidden = await play('christmas hide worn', {
    cls: hero,
    equip: false,
    seconds: 300,
    start: { kind: 'terror', offer: 0 },
    inCamp: async (game, sleep) => {
      await stand(game, sleep);
      for (const item of bag(game)) await act(game, sleep, { kind: 'sell', cls: hero, item: item.id });
      const tree = await act(game, sleep, { kind: 'christmasTree', cls: hero });
      for (let k = 0; k < 100 && !game.save.christmas?.hideGiven; k++) await sleep(100);
      const hide = bag(game).find((i) => i.name === "Krampus's Hide");
      const on = hide ? await act(game, sleep, { kind: 'equip', cls: hero, owner: mercOwner('frostGrump'), item: hide.id, stash: false }) : null;
      return `${day()}: the tree ${hide ? `gives ${hide.name}` : `gave nothing (${tree.ok ? 'answered' : tree.error})`}; onto him ${on?.ok ? 'applied' : `refused (${on?.error ?? 'none'})`}; ${grump(game)}`;
    },
  });
  console.log(`  christmas hide worn camp: ${hidden.camp}`);
  await judged("a Christmas run with Krampus's Hide, Lash and Mask on the Frost Grump and the Horns on her", hidden);
  const afterHide = await serverSave();
  const onBody = afterHide?.mercs?.[hero]?.hired?.frostGrump?.worn?.body;
  say(onBody?.name === "Krampus's Hide" && afterHide?.christmas?.hideGiven === true, 'the Hide from the tree, on the Frost Grump, in the server save', `${onBody?.name ?? 'nothing'} on him; ${JSON.stringify(afterHide?.christmas ?? null)}`);

  // Across midnight: started on 5 Dec, a few minutes before the event, played past it. Not a Christmas run, in the page
  // and in its replay alike (both by the server's start stamp).
  offset = Date.UTC(2026, 11, 5, 23, 57) - DAY - 3_600_000;
  const before = JSON.stringify(afterHide?.christmas ?? null);
  const eve = await play('christmas eve', {
    cls: hero,
    equip: false,
    seconds: 300,
    start: { kind: 'terror', offer: 0 },
    inCamp: async () => `${day()}`,
    midRun: krampusNow,
  });
  console.log(`  christmas eve camp: ${eve.camp}; ended ${day()}`);
  await judged('a run started at 23:57 UTC on 5 Dec, played past midnight', eve);
  const afterEve = await serverSave();
  say(JSON.stringify(afterEve?.christmas ?? null) === before && /"roll":null/.test(eve.midRun ?? ''), 'no Krampus in it: no roll, no present', `${eve.midRun ?? 'not read'}; ${JSON.stringify(afterEve?.christmas ?? null)}`);
}

if (want('codex')) {
  // HOR-7684: a Horadric Codex found in a run, picked up and read before the next batch, is in no save the server held:
  // its batch read as a Skill Modifier point with no Codex read, and the run was ended. A hero who beat Hell's Baal, her
  // save's bad luck at its most and Magic Find on a ring raising the Codex's chance (codexDrop.ts: both the save's), plays
  // Hell till one drops; she walks onto it, reads it on her character screen before the run's next batch, and plays on
  // past two batches. The run goes on and is proven. Up to four runs, till one finds a Codex.
  const hero = 'amazon';
  const { isCodex } = await l.load('/src/game/questItems.ts');
  let found: Played | null = null;
  let last: Played | null = null;
  for (let k = 0; k < 4 && !found; k++) {
    await heroSave(hero, 'softcore', 0, (save) => {
      save.codexDry = 100;
      const ring = save.equippedByClass[hero].ring1;
      ring.mods = [...ring.mods, { stat: 'magicFind', value: 3000 }];
    });
    const played = await play(`codex ${k + 1}`, {
      cls: hero,
      equip: false,
      seconds: 900,
      start: { kind: 'new', difficulty: 'hell' },
      inRun: {
        at: 0,
        when: (game) => !!game.world?.codex?.found,
        act: async (game, page, gear) => {
          game.app.ticker.start();
          delete game.input.moveVector;
          game.input.release();
          const run = game.onlineRun;
          if (!run) return 'no run';
          const confirmedAtDrop = run.ticks;
          const lying = game.world.pickups.find((p: any) => !p.dead && p.item && isCodex(p.item));
          const bagged = () => (game.inventoryOf(hero) as any[]).find((i) => isCodex(i));
          if (!lying && !bagged()) return 'a Codex dropped but lies nowhere';
          // Onto it, as a player's walk picks it up: up to two and a half minutes (HOR-7756: 40 s, and with the Mac busy
          // beside the full suite she never reached it, a setup's miss read as the case's failure).
          for (let i = 0; i < 1500 && !bagged() && !run.over && game.state !== 'dead'; i++) {
            if (game.state === 'levelUp') pickCard();
            if (game.state === 'playing' && i % 10 === 0 && lying && !lying.dead) game.command('walk', { x: lying.x, y: lying.y });
            await page.sleep(100);
          }
          const codex = bagged();
          if (!codex) return `never picked up ('${game.state}'${run.over ? `, the run ended ${run.over.reason}` : ''})`;
          const points = game.save.skillMods?.[hero]?.points ?? 0;
          game.command('character', 'playing');
          const hand = gear();
          if (game.state !== 'character' || !hand) return `C opened no character screen ('${game.state}')`;
          hand.equip(codex);
          const read = (game.save.skillMods?.[hero]?.points ?? 0) === points + 1 && !bagged();
          hand.close?.();
          // Before the next batch: no batch past the drop answered yet, so no save the server holds has the Codex.
          const before = run.ticks === confirmedAtDrop;
          if (!read) return `the Codex wasn't read (${points} points)`;
          const at = run.ticks + run.turns.length;
          const here = { x: game.world.player.x, y: game.world.player.y };
          for (let i = 0; i < 1200 && run.ticks <= at + 60 * 30 && !run.over && game.state !== 'dead'; i++) {
            if (game.state === 'levelUp') pickCard();
            if (game.state === 'playing' && i % 20 === 0) game.command('walk', { x: here.x + (i % 40 < 20 ? 200 : -200), y: here.y });
            await page.sleep(100);
          }
          return `found, picked up and read ${before ? 'before' : 'after'} the next batch at tick ${at} (${points} to ${points + 1} points); ${run.over ? `the run ended ${run.over.reason}` : `played on to tick ${run.ticks}`}`;
        },
      },
    });
    // A Codex she never reached (a pack in the way, a busy Mac) is another try's, as one that never dropped is; and one
    // she reached only once a batch past its drop was answered (HOR-7756: the walk long beside the full suite), whose
    // run no longer tests what the case is for.
    const inRun = played.inRun ?? '';
    if (/read before/.test(inRun) || /wasn't read|lies nowhere/.test(inRun)) found = played;
    else {
      if (played.run) last = played;
      console.log(`  codex ${k + 1}: ${played.inRun ?? 'no run'}`);
    }
  }
  const kept = found ?? last;
  const said = kept?.inRun ?? 'no Codex dropped in four runs';
  const proof = kept?.run ? await settled('softcore', kept.run) : null;
  say(/read before the next batch/.test(said), 'a Codex found in the run, picked up and read before the next batch', said);
  say(!!proof && proof.reason !== 'refused' && kept?.ended?.reason !== 'refused', 'the run goes on: no batch refused', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
  if (proof && proof.reason !== 'refused') say(proof.truth === 'proven', 'and is proven', verdictLine(proof));
}

if (want('calls')) {
  // HOR-7725: what a player does mid-run that no case played: the weapon set swapped (W) and back, AUTO STATS turned off
  // and on (Options), a Skill Modifier set from the skill window, and the run's first level-up hands rerolled, a card
  // banished and one skipped. Each is a logged command the replay must press where the log says. A hero who beat Hell's
  // Baal, a Skill Modifier point in her save, plays Hell; 25 s in, the calls, and the bot plays on past two batches. The
  // run is proven.
  const hero = 'amazon';
  const { SKILL_MODS } = await l.load('/src/game/skillMods.ts');
  const { rollBase } = await l.load('/src/game/items.ts');
  // A spear in her weapon set II, so W has something to swap to.
  const spear = rollBase('Spear', 'magic', 30, 30, hero);
  await heroSave(hero, 'softcore', 0, (save) => {
    save.skillMods = { ...(save.skillMods ?? {}), [hero]: { points: Math.max(1, save.skillMods?.[hero]?.points ?? 0), on: {} } };
    save.weaponSets = { ...(save.weaponSets ?? {}), [hero]: { active: 1, weapon: spear } };
  });
  const played = await play('calls', {
    cls: hero,
    seconds: 240,
    start: { kind: 'new', difficulty: 'hell' },
    inRun: {
      at: 25,
      act: async (game, page) => {
        game.app.ticker.start();
        delete game.input.moveVector;
        game.input.release();
        const run = game.onlineRun;
        if (!run) return 'no run';
        const said: string[] = [];
        const playOn = async (seconds: number) => {
          const here = { x: game.world.player.x, y: game.world.player.y };
          for (let i = 0; i < seconds * 10 && !run.over && game.state !== 'dead'; i++) {
            if (game.state === 'levelUp') pickCard();
            if (game.state === 'playing' && i % 20 === 0) game.command('walk', { x: here.x + (i % 40 < 20 ? 200 : -200), y: here.y });
            await page.sleep(100);
          }
        };
        const swapped = game.command('swap') === true;
        said.push(swapped ? 'W swapped' : 'W refused (her set II empty?)');
        await playOn(3);
        if (swapped) game.command('swap');
        game.command('autoStatsOn', false);
        await playOn(2);
        game.command('autoStatsOn', true);
        said.push('AUTO STATS off and on');
        const skill = (game.build.skills as { id: string }[]).map((k) => k.id).find((id) => (SKILL_MODS[id] ?? []).length);
        if (skill) {
          const option = SKILL_MODS[skill][0].id;
          game.command('mod', skill, option);
          said.push(game.save.skillMods?.[hero]?.on?.[skill] === option ? `${skill}'s ${option} on` : `${skill}'s ${option} didn't take`);
        } else said.push('no skill of hers takes a modifier');
        const at = run.ticks + run.turns.length;
        while (!run.over && game.state !== 'dead' && run.ticks <= at + 60 * 30) await playOn(5);
        return `${said.join('; ')} by tick ${at}; ${run.over ? `the run ended ${run.over.reason}` : `played on to tick ${run.ticks}`}`;
      },
    },
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  const done = /W swapped|W refused/.test(played.inRun ?? '');
  say(done, 'W swapped and back, AUTO STATS off and on, a Skill Modifier set, mid-run', played.inRun ?? 'no run');
  say(done && played.ended?.reason !== 'refused' && proof?.reason !== 'refused', 'the run goes on: no batch refused', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
  if (done) say(proof?.truth === 'proven', 'and is proven', proof ? verdictLine(proof) : 'no run');
  // The level-up's other buttons: a fresh hero on Normal (a new build's two of each), her first hands rerolled, a card
  // banished and one skipped, the bot taking its cards after.
  const fresh = await play('calls: cards', { cls: 'barbarian', seconds: 150, cards: ['reroll', 'banish', 'skip'] });
  const pressed = fresh.cards ?? [];
  const cardsProof = fresh.run ? await settled('softcore', fresh.run) : null;
  say(pressed.length === 3 && pressed.every((p) => !p.includes('none')), "the run's level-up hands: reroll, banish, skip", pressed.join(', ') || 'no hand came');
  say(cardsProof?.truth === 'proven', 'and the run is proven', cardsProof ? verdictLine(cardsProof) : 'no run');
}

if (want('tristram')) {
  // HOR-7725: Act I's Tristram, which no case played: a fresh hero on Normal carrying the Key to the Cairn Stones plays
  // till Rakanishu falls and the stones stand; the bot stops there and she walks into each stone (lit, the fifth opens
  // the red portal), through the portal to Tristram (an act of its own: its seed asked for, its log begun), and into
  // the gibbet (Cain freed), then plays on a few batches there. The run is proven. Griswold's cow portal (the Moo Moo
  // Farm) needs him felled, which this walk doesn't: that's left.
  const hero = 'barbarian';
  const { searchItem } = await l.load('/src/game/questItems.ts');
  const key = { ...searchItem('key'), at: { x: 0, y: 0 } };
  await heroSave('amazon', 'softcore', 0, (save) => {
    save.inventoryByClass[hero] = [key];
  });
  const played = await play('tristram', {
    cls: hero,
    seconds: 900,
    inRun: {
      at: 0,
      when: (game) => !!game.search?.stones?.logic && !game.clearing,
      act: async (game, page) => {
        game.app.ticker.start();
        delete game.input.moveVector;
        game.input.release();
        const run = game.onlineRun;
        if (!run) return 'no run';
        const said: string[] = [];
        const walkTo = async (at: () => { x: number; y: number } | null, done: () => boolean, seconds: number) => {
          for (let i = 0; i < seconds * 10 && !done() && !run.over && game.state !== 'dead'; i++) {
            // Her level-up's cards as a player takes them: the first, by its key (the screen's logged pick).
            if (game.state === 'levelUp') document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }));
            const spot = at();
            if (game.state === 'playing' && spot && i % 5 === 0) game.command('walk', { x: spot.x, y: spot.y });
            await page.sleep(100);
          }
          return done();
        };
        const stones = game.search.stones.logic;
        for (let k = 0; k < stones.spots.length && !stones.done; k++) {
          const spot = stones.spots[k];
          await walkTo(() => spot, () => stones.done || !!stones.lit?.[k], 40);
        }
        said.push(stones.done ? 'the stones lit' : 'the stones not all lit');
        const inTristram = await walkTo(() => game.search?.portalSpot ?? null, () => !!game.world?.tristram, 90);
        said.push(inTristram ? 'into Tristram' : `never into Tristram ('${game.state}'${game.clearing ? ', the act cleared' : ''})`);
        if (inTristram) {
          const freed = await walkTo(() => game.search?.gibbetSpot ?? null, () => !game.search?.gibbetSpot, 90);
          said.push(freed ? 'the gibbet open, Cain freed' : 'the gibbet never reached');
        }
        const at = run.ticks + run.turns.length;
        const here = { x: game.world.player.x, y: game.world.player.y };
        for (let i = 0; i < 900 && run.ticks <= at + 40 * 30 && !run.over && game.state !== 'dead'; i++) {
          if (game.state === 'levelUp') document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }));
          if (game.state === 'playing' && i % 20 === 0) game.command('walk', { x: here.x + (i % 40 < 20 ? 150 : -150), y: here.y });
          await page.sleep(100);
        }
        return `${said.join('; ')} by tick ${at}; ${run.over ? `the run ended ${run.over.reason}` : `played on to tick ${run.ticks}`}`;
      },
    },
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  const been = /into Tristram/.test(played.inRun ?? '') && !/never into/.test(played.inRun ?? '');
  say(been, "the Cairn Stones lit, Tristram walked into, Cain's gibbet opened", played.inRun ?? 'no run');
  say(!!played.run && played.ended?.reason !== 'refused' && proof?.reason !== 'refused', 'the run goes on, never refused', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
  if (been) say(proof?.truth === 'proven', 'and is proven', proof ? verdictLine(proof) : 'no run');
}

if (want('ubers')) {
  // HOR-7725: the Terror offers that turn into something else, which no honest case played: a Moo Moo Farm offer a save
  // still holds (HOR-8155: the offers no longer roll it, nor does Wirt's Leg turn one, but a save from before keeps it),
  // a set of Pandemonium's three keys adds an Uber level's row (cowLevel.ts offersShown). A hero
  // who beat Hell's Baal, each from her save, plays that offer for up to three minutes (she may well fall to the ubers:
  // a death is a run to prove too). Each run is proven, never refused.
  const hero = 'amazon';
  const { farmOf } = await l.load('/src/game/terror.ts');
  const { offersShown } = await l.load('/src/game/cowLevel.ts');
  const { newId } = await l.load('/src/game/items.ts');
  for (const kind of (process.env.D2S_UBERS ? [process.env.D2S_UBERS] : ['farm', 'uber']) as ('farm' | 'uber')[]) {
    let offer = -1;
    await heroSave(hero, 'softcore', 0, (save) => {
      if (kind === 'farm') save.terror[hero].offers[0] = farmOf(save.terror[hero].offers[0]);
      else save.pandemonium = { pk1: [newId()], pk2: [newId()], pk3: [newId()] };
      // Each row by the row it's taken by (HOR-8160: a key set's level is a row of its own, past the three offers).
      const shown = offersShown(save, hero, save.terror[hero]) as { row: number; offer: { cow?: boolean; uber?: string } }[];
      offer = shown.find(({ offer: o }) => (kind === 'farm' ? !!o.cow : !!o.uber))?.row ?? -1;
    });
    if (offer < 0) {
      say(false, `the ${kind === 'farm' ? 'Moo Moo Farm' : 'Uber level'}'s offer shown`, 'none of her offers turned');
      continue;
    }
    const played = await play(`ubers ${kind}`, { cls: hero, seconds: 180, start: { kind: 'terror', offer } });
    const proof = played.run ? await settled('softcore', played.run) : null;
    const name = kind === 'farm' ? 'the Moo Moo Farm, an offer her save holds' : 'an Uber level, from a key set';
    say(!!played.run && played.ended?.reason !== 'refused' && proof?.reason !== 'refused', `${name}: the run goes on, never refused`, proof ? `ended ${played.ended?.reason ?? proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
    const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
    say(proof?.truth === 'proven', `${name}: proven`, proof ? `${verdictLine(proof)}; ${traced?.text ?? 'no trace'}` : 'no run');
  }
}

if (want('clone')) {
  // HOR-7725: the Diablo Clone, which no case played: a Stone of Jordan she sold with her tiers open calls him (clone.ts:
  // Save.clones, Save.sojSold), and in her next Terror tier the first super unique to come is him. A hero who beat
  // Hell's Baal, a Clone waiting on her, plays a tier for up to four minutes (she may well fall to him: a death is a run
  // to prove too). The run is proven, never refused.
  const hero = 'amazon';
  const { newId } = await l.load('/src/game/items.ts');
  const stone = newId();
  await heroSave(hero, 'softcore', 0, (save) => {
    save.clones = { [hero]: { soj: stone } };
    save.sojSold = [stone];
  });
  let came = false;
  const played = await play('clone', {
    cls: hero,
    seconds: 240,
    start: { kind: 'terror', offer: 0 },
    during: [
      {
        at: 1,
        act: async (game) => {
          for (let i = 0; i < 960 && !came; i++) {
            if (game.world?.clone?.met || (game.world?.enemies ?? []).some((e: { clone?: boolean }) => e.clone)) came = true;
            await new Promise((done) => setTimeout(done, 250));
          }
          return came ? 'the Clone came' : 'no Clone came';
        },
      },
    ],
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  say(came, 'the Diablo Clone came in her tier', (played.during ?? []).join('; ') || 'not watched');
  say(!!played.run && played.ended?.reason !== 'refused' && proof?.reason !== 'refused', 'the run goes on, never refused', proof ? `ended ${played.ended?.reason ?? proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
  say(proof?.truth === 'proven', 'and is proven', proof ? verdictLine(proof) : 'no run');
}

if (want('quest')) {
  // HOR-7725: Cain's gifts read mid-run, which no case played: a Lam Esen's Tome (an attribute's five points) and a Book
  // of Skill (a tree's +1), each given and not yet read (Cain's record 'g'), read from her character screen (the Tome's
  // attribute and the Book's tree through the logged calls `tome` and `tree`), her screen left open past a batch after
  // the Tome (the run standing still, the read's command not yet in a turn). A hero who beat Hell's Baal plays Hell;
  // 25 s in, both read, and the bot plays on past two batches. The run is proven, every tick the same.
  const hero = 'amazon';
  const { questItem } = await l.load('/src/game/questItems.ts');
  const tome = { ...questItem('N3'), at: { x: 6, y: 0 } };
  const book = { ...questItem('N6'), at: { x: 8, y: 0 } };
  await heroSave(hero, 'softcore', 0, (save) => {
    save.inventoryByClass[hero] = [...(save.inventoryByClass[hero] ?? []), tome, book];
    save.cain = { freed: hero, quests: { [hero]: { N3: 'g', N6: 'g' } } };
  });
  const played = await play('quest', {
    cls: hero,
    seconds: 240,
    start: { kind: 'new', difficulty: 'hell' },
    inRun: {
      at: 25,
      act: async (game, page, gear) => {
        game.app.ticker.start();
        delete game.input.moveVector;
        game.input.release();
        const run = game.onlineRun;
        if (!run) return 'no run';
        const said: string[] = [];
        const bagged = (id: string) => (game.inventoryOf(hero) as any[]).find((i) => i.id === id);
        const marks = () => game.save.cain?.quests?.[hero] ?? {};
        game.command('character', 'playing');
        let hand = gear();
        if (game.state !== 'character' || !hand) return `C opened no character screen ('${game.state}')`;
        const t = bagged(tome.id);
        if (!t) return 'the Tome lies nowhere';
        hand.equip(t);
        game.command('tome', 'strength');
        said.push(marks().N3 && marks().N3 !== 'g' ? `the Tome read (strength, ${marks().N3})` : `the Tome wasn't read (${marks().N3})`);
        // As a player reading her new numbers: the character screen (the run stood still) stays open past a batch.
        const n0 = (run as any).n as number;
        for (let i = 0; i < 900 && (run as any).n === n0 && !run.over; i++) await page.sleep(100);
        said.push((run as any).n > n0 ? `a batch (${(run as any).n}) confirmed while her screen stood open` : 'no batch while her screen stood open');
        hand = gear();
        const b = bagged(book.id);
        if (hand && b) {
          hand.equip(b);
          // As D2's tree takes a tab's second click (d2hud.ts takeShown): the tree closed, then the pick, logged.
          const d2 = game.hud.d2;
          if (d2?.skillsOpen) {
            d2.treeChoice = null;
            d2.togglePopup();
          }
          game.command('tree', 1);
          said.push(marks().N6 && marks().N6 !== 'g' ? `the Book read (tree 1, ${marks().N6})` : `the Book wasn't read (${marks().N6})`);
        } else said.push(`no Book to read (${hand ? 'not in her bag' : 'no screen'})`);
        gear()?.close?.();
        for (let i = 0; i < 30 && game.state !== 'playing'; i++) {
          if (game.state === 'character') gear()?.close?.();
          await page.sleep(100);
        }
        said.push(`then '${game.state}'`);
        const at = run.ticks + run.turns.length;
        const here = { x: game.world.player.x, y: game.world.player.y };
        for (let i = 0; i < 1200 && run.ticks <= at + 60 * 30 && !run.over && game.state !== 'dead'; i++) {
          if (game.state === 'levelUp') pickCard();
          if (game.state === 'playing' && i % 20 === 0) game.command('walk', { x: here.x + (i % 40 < 20 ? 200 : -200), y: here.y });
          await page.sleep(100);
        }
        return `${said.join('; ')} by tick ${at}; ${run.over ? `the run ended ${run.over.reason}` : `played on to tick ${run.ticks}`}`;
      },
    },
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  const read = /Tome read/.test(played.inRun ?? '') && /Book read/.test(played.inRun ?? '');
  say(read, "a Lam Esen's Tome and a Book of Skill read mid-run", played.inRun ?? 'no run');
  say(read && played.ended?.reason !== 'refused' && proof?.reason !== 'refused', 'the run goes on: no batch refused', proof ? `ended ${proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
  const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
  if (read) say(proof?.truth === 'proven', 'and is proven', proof ? `${verdictLine(proof)}; ${traced?.text ?? 'no trace'}` : 'no run');
}

if (want('lootfilter')) {
  // HOR-7689: the LOOT FILTER changed mid-run (Options), magic and rare gear sold as she walks onto it from then on. The
  // change went to the server but into no log: the replay kept the run's old filter, kept what she'd sold, and parted,
  // and a Hell run refused so at Baal's fall never went on into Terror. A hero who beat Hell's Baal plays Hell; 20 s in,
  // her filter changes through the Options screen's own setter, and the bot plays on. The run is proven.
  const hero = 'amazon';
  await heroSave(hero, 'softcore');
  const played = await play('lootfilter', {
    cls: hero,
    seconds: 150,
    start: { kind: 'new', difficulty: 'hell' },
    midRun: {
      at: 20,
      act: (game) => {
        const filter = { magic: 'sell', rare: 'sell', gloves: 'hidesell', quiver: 'keep' };
        const set = game.frontend?.actions?.lootFilter?.set;
        if (typeof set === 'function') set(filter);
        else return 'no Options setter on this page';
        return `filter set at ${game.world.time.toFixed(1)} s: ${JSON.stringify(game.save.lootFilter)}`;
      },
    },
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  const changed = /filter set/.test(played.midRun ?? '');
  say(changed, "her LOOT FILTER changed mid-run through the Options screen's setter", played.midRun ?? 'no run');
  say(changed && proof?.truth === 'proven', 'the run is proven', proof ? verdictLine(proof) : 'no run');
}

if (want('update')) {
  // HOR-7716: one online update, one interruption, no run lost. A Hardcore run (a batch every 30 s since 24 Nov) is warned
  // of an update due 40 s on (the batch's notice), online play is shut for it, and the line goes down before the page's
  // next batch can hear the shut (HOR-8688: at 30 s batches the warning and the shut may both fall between two of them),
  // for 92 s of the page's clock, past the server's silence and its grace since her last batch, while the Worker restarts
  // (every account object made again on its storage) and the object's alarm fires (early: a run whose batches are held
  // has it 10 minutes on, runs.ts HOLD_ALARM_MS); then the line is back, the page hears the shut, online opens, the notice
  // is cleared, and the run plays on to SAVE AND EXIT. It must end as the game ended it, nothing locked, her copy never
  // loaded over, its last batch whole, and be proven; and the page's game must have heard the warning, the shut and the
  // open. Before HOR-8688 the page gave up at the ticket's 90 s silence, never having heard the shut, and locked her.
  const admin = async (path: string, body: Record<string, unknown>) =>
    json(await net(`${base}/v1/admin${path}`, { method: 'POST', headers: { authorization: `Bearer ${adminKey}`, 'content-type': 'application/json', ...headers() }, body: JSON.stringify({ actor: 'check', reason: 'the update case', ...body }) }));
  const local = async (path: string) => json(await net(`${base}/local/${path}`, { method: 'POST', headers: headers() }));
  const serverNow = () => Math.round(Number(headers()['x-d2s-now']));
  const played = await play('update', {
    mode: 'hardcore',
    seconds: 225,
    outage: [48, 140],
    during: [
      {
        at: 3,
        act: async () => {
          const at = serverNow() + 40_000;
          const set = await admin('/update', { update: { at, back: at + 15 * 60_000 } });
          return `warned: ${set.update ? 'set' : JSON.stringify(set)}`;
        },
      },
      { at: 40, act: async (game) => `heard before the shut: ${game.notices?.last?.update && !game.notices.shut ? 'the update' : 'nothing'}` },
      { at: 45, act: async () => `shut: ${(await admin('/shut', { shut: true })).shut === true}` },
      { at: 80, act: async () => `the Worker restarted: ${(await local('restart')).restarted} objects` },
      { at: 130, act: async () => `alarms fired while shut: ${(await local('alarms?early')).fired}` },
      { at: 160, act: async (game) => `heard the shut: ${game.notices?.shut === true}, the run still ${game.onlineRun?.over ? `over (${game.onlineRun.over.reason})` : 'going'}` },
      {
        at: 165,
        act: async () => {
          const cleared = await admin('/update', { update: null });
          const open = await admin('/shut', { shut: false });
          return `open: ${open.shut === false && !cleared.update}`;
        },
      },
      // The batch after the open: one a rhythm (30 s) after the first through once the line is back, near the open's time.
      { at: 215, act: async (game) => `heard the open: ${game.notices?.shut === false}` },
    ],
  });
  const steps = played.during ?? [];
  const proof = played.run ? await settled('hardcore', played.run) : null;
  console.log(`  update: ${steps.join('; ')}`);
  const fired = Number(/alarms fired while shut: (\d+)/.exec(steps.join(';'))?.[1] ?? 0);
  say(steps.length === 8 && fired > 0 && steps.every((step) => !/failed|false|nothing|over \(/.test(step)), 'warned, shut, the Worker restarted, the alarm fired while shut, open again; the page heard each', steps.join('; ') || 'nothing done');
  say(played.ended?.reason === 'quit' && !played.ended.locked, 'the run plays on through the update and ends as the game ended it, nothing locked', JSON.stringify(played.ended));
  say(loadedOver(played).length === 0, 'her copy is never loaded over', played.resets.join(', ') || 'never');
  lastBatch(played);
  say(proof?.truth === 'proven', 'the run is proven', proof ? verdictLine(proof) : 'no run');
}

if (only.includes('grumptwo')) {
  // HOR-9179: the Frost Grump's left hand takes a second one-handed axe, mace or club, and his blows go right, left,
  // right. A hero who beat Hell's Baal, the Frost Grump fighting for her with Shock Wave (his blows' own pick) and
  // Krampus's Lash in his right hand, on the event's day as live is. Two ways a player fills his left hand, each a
  // different door of the server's: in the camp, the save action `equip` on his doll, then a Terror tier; and mid-run, a
  // right-click from her bag on his panel (mercSlotFor: his empty left hand), played on past two batches. Each run's
  // batches taken, proven by its replay and the same at every tick, his left hand's weapon in the server's save after.
  const hero = (process.env.D2S_CHECK_CLS ?? 'sorceress') as string;
  const itemsMod = await l.load('/src/game/items.ts');
  const { mercOwner } = await l.load('/src/game/mercGear.ts');
  const { onlineHere } = await l.load('/src/game/online/page.ts');
  const auth = () => ({ 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() });
  const serverSave = async () => json(await net(`${base}/v1/save/softcore`, { headers: auth() })).save as Record<string, any>;
  const wornNames = (worn: Record<string, any> | undefined) => Object.entries(worn ?? {}).filter(([, i]) => i).map(([slot, i]) => `${slot} ${i.name}`).join(', ') || 'nothing';
  const start = (bases: string[]) =>
    heroSave(hero, 'softcore', 0, (save) => {
      save.gold = 5_000_000;
      save.inventoryByClass[hero] = bases.map((base, k) => ({ ...itemsMod.rollBase(base, 'magic', 30, 30, hero), at: { x: 2 * k, y: 0 } }));
      save.mercs = { ...(save.mercs ?? {}), [hero]: { active: 'frostGrump', hired: { frostGrump: { name: 0, picks: ['shockWave', 'arcticBlast'], worn: { weapon: itemsMod.makeKrampusLash() } } } } };
      delete save.wandererNamed;
    });
  const judged = async (name: string, played: Played) => {
    lastBatch(played);
    const proof = played.run ? await settled('softcore', played.run) : null;
    say(played.ended?.reason !== 'refused' && proof?.reason !== 'refused', `${name}: no batch refused`, proof ? `ended ${proof.reason ?? 'open'}${proof.why ? `: ${proof.why}` : ''}` : 'no run');
    say(proof?.truth === 'proven' && !proof?.hidden && Number(proof?.marks?.errors ?? 0) === 0, `${name}: proven`, proof ? `${verdictLine(proof)}; truth ${proof.truth}, marks ${JSON.stringify(proof.marks)}` : 'no run');
    if (played.run) {
      const ticks = everyTick(played.run);
      say(ticks.same, `${name}: the same as its replay at every tick`, ticks.text);
    }
    const reloads = loadedOver(played);
    say(!reloads.length, `${name}: her copy is the server's save throughout`, reloads.length ? `loaded over it: ${reloads.join(', ')}` : "never loaded over but by the run's end");
  };
  /** His blows by hand so far (the game's own count of them is his kind's; here, what his body holds): both hands' weapons worn and working. */
  const hands = (game: any) => `his body ${game.world.merc?.player?.leftHand ? 'strikes with both hands' : 'strikes with one hand'}`;

  // In the camp: the server's save action puts the Flail in his left hand.
  await start(['Flail']);
  const camp = await play('grumptwo camp', {
    cls: hero,
    equip: false,
    seconds: 300,
    start: { kind: 'terror', offer: 0 },
    inCamp: async (game, sleep) => {
      for (let i = 0; i < 100 && game.kit?.id !== hero; i++) {
        if (!game.swapping) await game.swapHero(hero);
        await sleep(100);
      }
      const flail = (game.inventoryOf(hero) as any[]).find((i) => i.base === 'Flail');
      const on = flail ? game.act({ kind: 'equip', cls: hero, owner: mercOwner('frostGrump'), item: flail.id, stash: false }) : null;
      for (let k = 0; k < 100 && (onlineHere()?.sync.busy || onlineHere()?.sync.rolling); k++) await sleep(100);
      return `the Flail onto him ${on?.ok ? 'applied' : `refused (${on?.error ?? 'no Flail in her bag'})`}; he wears ${wornNames(game.save.mercs?.[hero]?.hired?.frostGrump?.worn)}`;
    },
    midRun: { at: 120, act: hands },
  });
  console.log(`  grumptwo camp: ${camp.camp}; mid-run ${camp.midRun}`);
  say(/applied/.test(camp.camp ?? '') && /left hand|shield/.test(camp.camp ?? ''), "the server's save action puts a second one-handed mace in the Frost Grump's left hand", camp.camp ?? 'no camp');
  say(/both hands/.test(camp.midRun ?? ''), 'in the run he strikes with both hands', camp.midRun ?? 'no run');
  await judged('a tier with a weapon in each of his hands', camp);
  const afterCamp = await serverSave();
  const campWorn = afterCamp?.mercs?.[hero]?.hired?.frostGrump?.worn;
  say(campWorn?.weapon?.name === "Krampus's Lash" && campWorn?.shield?.base === 'Flail', "the Lash in his right hand and the Flail in his left, in the server's save", wornNames(campWorn));

  // Mid-run: a right-click from her bag on his panel puts the Mace in his empty left hand.
  await start(['Mace']);
  const mid = await play('grumptwo run', {
    cls: hero,
    equip: false,
    seconds: seconds * 4,
    start: { kind: 'terror', offer: 0 },
    inRun: {
      at: 60,
      act: async (game, page, gear, mercGear) => {
        game.app.ticker.start();
        delete game.input.moveVector;
        game.input.release();
        const run = game.onlineRun;
        if (!run) return 'no run';
        for (let i = 0; i < 300 && game.state !== 'playing'; i++) await page.sleep(100);
        if (game.state !== 'playing') return `she stands in '${game.state}'`;
        const worn = () => game.save.mercs?.[hero]?.hired?.frostGrump?.worn ?? {};
        game.command('merc');
        const hand = mercGear();
        if (game.state !== 'character' || !hand) return `his panel never opened ('${game.state}')`;
        const mace = (game.inventoryOf(hero) as any[]).find((i) => i.base === 'Mace');
        if (!mace) return 'no Mace in her bag';
        hand.equip(mace);
        const after = wornNames(worn());
        gear()?.close?.();
        if (game.state !== 'playing') return `his panel shut, she stands in '${game.state}'`;
        if (worn().shield?.base !== 'Mace') return `the Mace never went into his left hand (he wears ${after})`;
        const at = run.ticks + run.turns.length;
        const here = { x: game.world.player.x, y: game.world.player.y };
        for (let i = 0; i < 1200 && run.ticks <= at + 60 * 30 && !run.over && game.state !== 'dead'; i++) {
          if (game.state === 'levelUp') pickCard();
          if (game.state === 'playing' && i % 20 === 0) game.command('walk', { x: here.x + (i % 40 < 20 ? 200 : -200), y: here.y });
          await page.sleep(100);
        }
        return `the Mace into his left hand at tick ${at} (he wears ${after}; ${hands(game)}); ${run.over ? `the run ended ${run.over.reason}` : `played on to tick ${run.ticks}`}`;
      },
    },
  });
  console.log(`  grumptwo run: ${mid.inRun}`);
  say(/into his left hand at tick/.test(mid.inRun ?? '') && /both hands/.test(mid.inRun ?? ''), "a right-click on his panel mid-run puts a second one-handed mace in the Frost Grump's left hand", mid.inRun ?? 'no run');
  await judged('a tier whose second weapon went into his left hand mid-run', mid);
  const afterMid = await serverSave();
  const midWorn = afterMid?.mercs?.[hero]?.hired?.frostGrump?.worn;
  say(midWorn?.weapon?.name === "Krampus's Lash" && midWorn?.shield?.base === 'Mace', "the Lash in his right hand and the Mace in his left, in the server's save", wornNames(midWorn));
}

if (only.includes('updateclear')) {
  // HOR-7810: the beta update's local proof (deploy/beta.sh, gate 1), before anyone is warned. The server held for an
  // update as staging is while the update goes up (its notice set and online shut), then updateClear.ts plays one honest
  // Terror clear past the shut with the smoke key, under the beta's exact build name (D2_BUILD_ID="preview <branch>":
  // HOR-7806's record check refused that name and no "dev" run met it), on the update's own account and hero, the start
  // judged as a player's: proven by this checkout's replay service, on its tier's board for anyone, then its account
  // deleted and its row gone. Asked for by name alone (--only updateclear): the beta's name is the gate's to give.
  const { updateClear } = await import('./updateClear.ts');
  const admin = async (path: string, body: Record<string, unknown>) =>
    json(await net(`${base}/v1/admin${path}`, { method: 'POST', headers: { authorization: `Bearer ${adminKey}`, 'content-type': 'application/json', ...headers() }, body: JSON.stringify({ actor: 'check', reason: 'the update clear', ...body }) }));
  const serverNow = () => Math.round(Number(headers()['x-d2s-now']));
  const held = await admin('/update', { update: { at: serverNow() - 60_000, back: serverNow() + 30 * 60_000 } });
  const shut = await admin('/shut', { shut: true });
  say(!!held.update && shut.shut === true, 'the server held for an update, as staging is while it goes up', JSON.stringify({ update: held.update ?? null, shut: shut.shut }));
  offset += 3_600_000;
  const cleared = await pages('updateclear', () => updateClear(l, root, { base, smokeKey, headers }, { cls: opt('class', 'sorceress'), say: (line) => console.log(`  updateclear: ${line}`) }));
  say(cleared.ok, `an honest Terror clear under the beta's build name: proven, on the board, its account gone after`, cleared.failed ? `failed at ${cleared.failed}: ${cleared.lines.at(-1)}` : `run ${cleared.run}, tier ${cleared.tier}, "${cleared.label}"`);
  // --updateclear-deep (HOR-8136 part 3, gate 5c's): a replay of each deep tier, the hero's ladder raised to it, played
  // however it ends and proven by this checkout's replay service, each on its own account (deepAccount), one at a time.
  const deepTiers = opt('updateclear-deep', '').split(',').map(Number).filter((t) => Number.isInteger(t) && t > 0);
  const deepClasses = opt('updateclear-deep-classes', 'sorceress,barbarian').split(',');
  let slot = 0;
  for (const tier of deepTiers)
    for (const cls of deepClasses) {
      slot = (slot % 4) + 1;
      const deep = await pages(`updateclear T${tier} ${cls}`, () => updateClear(l, root, { base, smokeKey, headers }, { cls, deep: tier, slot, adminKey, askAfter: Number(opt('updateclear-ask-after', '60')), verdictWait: 1200, say: (line) => console.log(`  updateclear T${tier} ${cls}: ${line}`) }));
      say(deep.ok, `a replay of Terror ${tier} (${cls}) under the beta's build name, played however it ends: proven, its account gone after`, deep.failed ? `failed at ${deep.failed}: ${deep.lines.at(-1)}` : `run ${deep.run}, "${deep.label}"`);
      console.log(`UPDATE CLEAR ${JSON.stringify({ ok: deep.ok, failed: deep.failed ?? null, label: deep.label, run: deep.run, tier: deep.tier, verdict: deep.verdict, deep: tier, cls })}`);
    }
  await admin('/update', { update: null });
  await admin('/shut', { shut: false });
  console.log(`UPDATE CLEAR ${JSON.stringify({ ok: cleared.ok, failed: cleared.failed ?? null, label: cleared.label, run: cleared.run, tier: cleared.tier, verdict: cleared.verdict })}`);
}

if (only.includes('modesgate')) {
  // HOR-8981: the release's modes gate (docs/release.md, rule 2), locally. The server held for an update as staging is
  // while one goes up, then modesGate.ts plays one run of each mode past the shut with the smoke key, loot on, each
  // judged by the server and this checkout's replay service. With --server-fault replay-pit the server is 30 Nov's
  // (REPLAY TERROR N held to the Pit's no-loot bounds, HOR-8852): the gate must FAIL Replay Terror, refused at a batch,
  // and pass every other mode it plays, or it has lost its teeth.
  const { modesGate, gateLine, MODES } = await import('./modesGate.ts');
  const admin = async (path: string, body: Record<string, unknown>) =>
    json(await net(`${base}/v1/admin${path}`, { method: 'POST', headers: { authorization: `Bearer ${adminKey}`, 'content-type': 'application/json', ...headers() }, body: JSON.stringify({ actor: 'check', reason: 'the modes gate', ...body }) }));
  const serverNow = () => Math.round(Number(headers()['x-d2s-now']));
  const held = await admin('/update', { update: { at: serverNow() - 60_000, back: serverNow() + 30 * 60_000 } });
  const shut = await admin('/shut', { shut: true });
  say(!!held.update && shut.shut === true, 'the server held for an update, as staging is while it goes up', JSON.stringify({ update: held.update ?? null, shut: shut.shut }));
  const fault = opt('server-fault', '');
  const modes = opt('modesgate-modes', MODES.join(',')).split(',') as (typeof MODES)[number][];
  const gate = await modesGate(l, root, { base, smokeKey, headers }, { modes, cls, seconds, verdictWait: 900, ...(opt('modesgate-craft-class', '') && { craftClass: opt('modesgate-craft-class', '') }), beforeRun: () => (offset += 3_600_000), say: (line) => console.log(`  modesgate: ${line}`) });
  console.log(gateLine(gate));
  if (fault === 'replay-pit') {
    const replay = gate.results.find((r) => r.mode === 'replay');
    say(!!replay && !replay.ok && /refused/.test(replay.line), "the modes gate FAILS Replay Terror against 30 Nov's server (REPLAY TERROR held to the Pit)", replay ? replay.line : 'Replay Terror never played');
    const others = gate.results.filter((r) => r.mode !== 'replay');
    say(others.every((r) => r.ok), "and passes every other mode on it (the fault is Replay Terror's alone)", others.map((r) => `${r.mode} ${r.ok ? 'passed' : `failed: ${r.line}`}`).join('; ') || 'none played');
  } else {
    say(gate.ok, `the modes gate passes: one run of each mode (${modes.join(', ')}) accepted by the server, its loot kept`, gate.results.map((r) => `${r.mode} ${r.ok ? 'passed' : `FAILED: ${r.line}`}`).join('; '));
  }
  await admin('/update', { update: null });
  await admin('/shut', { shut: false });
}

if (only.includes('boardtime')) {
  // The blue team (13 Nov, the owner: honest runs end up on the leaderboard as expected, within a few seconds): honest
  // players, each a fresh account of the load test's (smoke+load<n>, never the smoke's own, whose runs no board shows)
  // and a hero who beat Hell's Baal, play what a player does around a Terror clear. For each run: its end as the server
  // answered its last batch, then, polled every quarter second on Node's clock, when its proof came (the smoke key's
  // whole truth) and when its row showed on its tier's public board, read signed out. Every won, ranked clear must be
  // proven and on its board within --boardtime-most seconds (30); an Uber level's or Uber Tristram's clear must never
  // show (HOR-7815), nor a death or a run left by SAVE AND EXIT. Run it with the build's name the players' pages carry
  // (D2_BUILD_ID="preview <branch>") and --sample dials, staging's: what the server replays is its own rules' pick.
  //   --boardtime plain,next,continue,replay,gear,forge,uber,death,hardcore   --boardtime-classes sorceress,amazon,...
  const parts = opt('boardtime', 'plain,next,continue,replay,gear,forge,uber,death,hardcore').split(',');
  const classes = opt('boardtime-classes', 'sorceress,amazon,barbarian,paladin,druid').split(',');
  const most = Number(opt('boardtime-most', '30'));
  console.log(`  boardtime: the page's build "${(await l.load('/src/game/build.ts')).BUILD_ID}", the server's sample ${sampled}`);
  type Timed = { scenario: string; cls: string; mode: 'softcore' | 'hardcore'; run: string; ended: string; expect: 'row' | 'none'; truth: string | null; proofS: number | null; tier: number | null; boardS: number | null; checking: boolean; note: string };
  const timed: Timed[] = [];
  const watching: Promise<void>[] = [];
  let accounts = 0;
  const letters = (n: number) => {
    let t = '';
    for (n += 26; n > 0; n = Math.floor(n / 26) - 1) t = String.fromCharCode(97 + (n % 26)) + t;
    return t;
  };
  const heroOf = (c: string) => JSON.parse(readFileSync(join(root, 'tools/harness/heroes', `${c}-terror.json`), 'utf8')).checkpoint as Record<string, any>;
  /** A fresh account with `c`'s hero put whole into its save of `mode` (the smoke key's smoke-save, staging's). */
  const account = async (c: string, mode: 'softcore' | 'hardcore', edit?: (save: Record<string, any>) => void) => {
    accounts++;
    const tok = await smokeSession(base, smokeKey, BUILD_ID, headers(), `smoke+load${920000 + accounts}@d2survivors.example`, `Blue_${letters(accounts)}`);
    const save = heroOf(c);
    edit?.(save);
    if (mode === 'hardcore') save.mode = 'hc';
    else delete save.mode;
    const put = await net(`${base}/v1/save/${mode}/smoke-save`, { method: 'POST', headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${tok}`, 'content-type': 'application/json', 'x-d2s-smoke': smokeKey, ...headers() }, body: JSON.stringify({ save }) });
    if (put.status !== 200) throw new Error(`the hero's save wasn't taken (${put.status}: ${put.text.slice(0, 200)})`);
    return tok;
  };
  const proofFor = async (tok: string, mode: string, run: string) => json(await net(`${base}/v1/run/${mode}/${run}`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${tok}`, 'x-d2s-smoke': smokeKey, ...headers() } }));
  /**
   * The tier whose public board (signed out) shows `run`, or is checking it; null where none of 1 to BOARD_TIERS does.
   * NEXT TIER three times can pass tier 8: a fast clear opens two or three tiers on (terror.ts tierCleared), and on
   * 13 Nov a page's 1, 3, 6 then 9 read as "no row" while 1-8 alone were looked at, its clear proven and placed.
   */
  const BOARD_TIERS = 20;
  const onBoard = async (mode: string, run: string) => {
    for (let tier = 1; tier <= BOARD_TIERS; tier++) {
      const body = json(await net(`${base}/v1/lb/boards/${mode === 'hardcore' ? 'hc-' : ''}tier-${tier}`, { headers: headers() })) as { rows?: { id: string }[]; checking?: { id: string }[] };
      if ((body.rows ?? []).some((r) => r.id === run)) return { tier, row: true };
      if ((body.checking ?? []).some((r) => r.id === run)) return { tier, row: false };
    }
    return null;
  };
  /** Watches one ended run (the case's comment): its proof and its row, timed from its end. */
  const watch = (scenario: string, cls: string, mode: 'softcore' | 'hardcore', tok: string, run: string, ended: NonNullable<Played['ended']>, at: number, expect: 'row' | 'none', others: () => string[]) => {
    const row: Timed = { scenario, cls, mode, run, ended: `${ended.reason}${ended.ranked ? ', ranked' : ''}`, expect, truth: null, proofS: null, tier: null, boardS: null, checking: false, note: '' };
    timed.push(row);
    watching.push(
      (async () => {
        const limit = expect === 'row' ? 240_000 : 60_000;
        let proof: Record<string, any> = {};
        for (;;) {
          const now = Date.now();
          proof = await proofFor(tok, mode, run);
          if (row.proofS === null && (proof.truth === 'proven' || proof.truth === 'refused')) row.proofS = (Date.now() - at) / 1000;
          row.truth = proof.truth ?? null;
          const seen = await onBoard(mode, run);
          if (seen?.row && row.boardS === null) {
            row.boardS = (Date.now() - at) / 1000;
            row.tier = seen.tier;
          } else if (seen && !seen.row) {
            row.checking = true;
            row.tier = seen.tier;
          }
          const decided = row.proofS !== null || (proof.truth === null && !(proof.jobs ?? []).length && now - at > 20_000);
          if (expect === 'row' && row.proofS !== null && row.boardS !== null) break;
          // A run that must show nowhere: watched 15 s past its proof (or past its end where nothing replays it).
          if (expect === 'none' && decided && now - at > 15_000 + (row.proofS ?? 0) * 1000) break;
          if (now - at > limit) break;
          await sleep(250);
        }
        const jobs = ((proof.jobs ?? []) as { reason: string; state: string; tries: number; verdict: any }[]).map((j) => `${j.reason} ${j.state}${j.tries ? ` (${j.tries} tries)` : ''}${j.verdict?.judged?.kind ? ` ${j.verdict.judged.kind}${j.verdict.judged.why ? `: ${String(j.verdict.judged.why).slice(0, 120)}` : ''}` : j.verdict?.error ? ` error: ${String(j.verdict.error).slice(0, 120)}` : ''}${j.verdict?.seconds ? ` in ${Number(j.verdict.seconds).toFixed(1)} s` : ''}`);
        row.note = `replay ${proof.replay ?? 'none'}; jobs: ${jobs.join('; ') || 'none'}${proof.why ? `; why ${proof.why}` : ''}${proof.hidden ? '; HIDDEN' : ''}${!ended.ranked ? `; stops ${JSON.stringify(proof.stops)}` : ''}`;
        // Where a clear's row is late or missing: what the account's other runs wait on (its holds' jobs).
        if (expect === 'row' && (row.boardS === null || row.boardS > most)) {
          for (const other of others().filter((r) => r !== run)) {
            const p = await proofFor(tok, mode, other);
            row.note += ` | ${other}: truth ${p.truth ?? 'none'}, jobs ${((p.jobs ?? []) as { reason: string; state: string; verdict: any }[]).map((j) => `${j.reason} ${j.state}${j.verdict?.error ? ` (${String(j.verdict.error).slice(0, 80)})` : ''}`).join(', ') || 'none'}`;
          }
        }
        console.log(`  settled: ${row.scenario} ${row.cls} ${row.mode} ${row.run} ${row.ended}: ${row.truth ?? 'no verdict'} ${row.proofS?.toFixed(1) ?? '-'} s, ${row.boardS !== null ? `tier ${row.tier} row ${row.boardS.toFixed(1)} s` : row.checking ? `checking (tier ${row.tier})` : 'no row'}; ${row.note}`);
      })(),
    );
  };
  /** One page of runs on a fresh account; each run watched from its end. `uber`: its clear must show on no board. */
  const scenario = async (name: string, c: string, mode: 'softcore' | 'hardcore', list: PlayOptions[], edit?: (save: Record<string, any>) => void, uber = false) => {
    const tok = await account(c, mode, edit);
    const runs: string[] = [];
    offset += 3_600_000;
    const onEnded = (run: string, ended: NonNullable<Played['ended']>, at: number) => {
      runs.push(run);
      watch(name, c, mode, tok, run, ended, at, ended.reason === 'won' && ended.ranked && !uber ? 'row' : 'none', () => runs);
    };
    let played: Played[];
    try {
      played = await pages(name, () => playOnlineRuns(l, { base, token: tok, headers }, list.map((o) => ({ cls: c, mode, ...o, onEnded }))));
    } catch (error) {
      // The page's own trouble (the harness's, never a run's verdict): said, its ended runs still watched.
      say(false, `${name} (${c} ${mode}): the page`, (error as Error).message.slice(0, 400));
      played = [];
    }
    console.log(`  ${name}: ${c} ${mode}: ${played.map((p) => `${p.run ?? 'no run'} ${p.ended?.reason ?? 'open'}${p.camp ? ` (${p.camp})` : ''}${p.gambled ? ` [smith: ${typeof p.gambled === 'object' ? `gambled ${p.gambled.name}` : p.gambled}${p.sold ? `; sold ${p.sold}` : ''}${p.portal ? `; ${p.portal}` : ''}]` : ''}`).join(', ')}`);
    await Promise.all(watching.splice(0));
    return played;
  };
  const won = (p: Played[]) => p.some((r) => r.ended?.reason === 'won');
  if (parts.includes('plain')) {
    // 1. A plain Terror tier clear, each class: up to three offers till one is cleared (a death is watched too).
    for (const c of classes) for (let k = 0; k < 3 && !won(await scenario(`plain ${k + 1}`, c, 'softcore', [{ start: { kind: 'terror', offer: k }, seconds: 900 }])); k++);
  }
  if (parts.includes('next')) {
    // 2. A tier won, then NEXT TIER on its victory screen, three times in one page: four clears.
    await scenario('next tier', classes[0], 'softcore', [0, 1, 2, 3].map(() => ({ start: { kind: 'terror' as const, offer: 0 }, seconds: 900, afterWin: 'next' as const })));
  }
  if (parts.includes('continue')) {
    // 3. SAVE AND EXIT a minute into a tier, then CONTINUE and clear it.
    for (const c of classes.slice(0, 2)) await scenario('save, continue', c, 'softcore', [{ start: { kind: 'terror', offer: 0 }, seconds: 60 }, { start: { kind: 'continue' }, seconds: 900 }]);
  }
  if (parts.includes('replay')) {
    // 4. "Replay a cleared tier" (HOR-7802): tier 1 cleared on her climb, played again from the waypoint's replay row.
    for (const c of classes)
      await scenario('replay tier', c, 'softcore', [{ start: { kind: 'replay', tier: 1 }, seconds: 900 }], (save) => {
        Object.assign(save.terror[c], { best: Math.max(save.terror[c].best ?? 0, 1), cleared: Math.max(save.terror[c].cleared ?? 0, 1) });
      });
  }
  if (parts.includes('gear')) {
    // 5. Gear found in one run and worn into the next run's clear (HOR-7816's holds: a placing clear waits on the acts
    // behind its gear). A Hell run first, wearing what she finds; in the camp, a piece she found put on through the gear
    // screen's save action where she wears none yet; then a tier. --boardtime-gear-from normal: the first run on Normal,
    // which the server's stats flag less often than a level-92 hero's Hell run, so its acts may still wait unproven as
    // the clear ends and hold it.
    const c = classes[0];
    const from = opt('boardtime-gear-from', 'hell') as 'normal' | 'hell';
    let before = new Set<string>();
    const ids = (game: any) => [...(game.inventoryOf(c) as { id: string }[]), ...(Object.values(game.equippedOf(c) ?? {}).filter(Boolean) as { id: string }[]), ...((game.save.stashTabs?.[c] ?? []) as { id: string }[])].map((i) => i.id);
    await scenario('gear held', c, 'softcore', [
      { start: { kind: 'new', difficulty: from }, seconds: 300, inCamp: async (game) => ((before = new Set(ids(game))), `${before.size} items before`) },
      {
        start: { kind: 'terror', offer: 0 },
        seconds: 900,
        inCamp: async (game, sleep) => {
          const worn = Object.values((game.equippedOf(c) ?? {}) as Record<string, { id: string; name: string } | null>).filter((i): i is { id: string; name: string } => !!i);
          const found = worn.filter((i) => !before.has(i.id));
          if (found.length) return `wears ${found.map((i) => i.name).join(', ')} from the first run`;
          const bag = (game.inventoryOf(c) as { id: string; name: string }[]).filter((i) => !before.has(i.id));
          const { onlineHere } = await l.load('/src/game/online/page.ts');
          for (const item of bag) {
            const r = game.act({ kind: 'equip', cls: c, owner: 'hero', item: item.id, stash: false });
            for (let k = 0; k < 100 && onlineHere()?.sync.busy; k++) await sleep(100);
            if (r.ok) return `put on ${item.name} from the first run`;
          }
          return `nothing from the first run to wear (${bag.length} found in her bag)`;
        },
      },
    ]);
  }
  if (parts.includes('forge')) {
    // 6. Charsi's Forge page's flag left up in the camp (HOR-7816), then a tier: its smith walked up to beside the boss's
    // loot, a gamble, a buy and a sale there, then into the portal, the tier won.
    for (const c of classes.slice(0, 3))
      await scenario('forge, smith sale', c, 'softcore', [
        {
          start: { kind: 'terror', offer: 0 },
          seconds: 900,
          smith: true,
          sell: true,
          thenPortal: true,
          inCamp: async (game, sleep) => {
            // The Forge's page shown and left up (its store's `showing`, which no input log holds: HOR-7816's leftover
            // flag). The window itself isn't opened: its page's anvil marks need a DOM the harness's stand-in hasn't.
            await sleep(500);
            game.forgeActions(c, 1, () => {}).showing(true);
            return `the Forge page's flag left up as its window leaves it: ${game.forgeUp ? 'up' : 'down'}`;
          },
        },
      ]);
  }
  if (parts.includes('uber')) {
    // 7. An Uber level (a key set) and Uber Tristram (an organ set): a clear goes on no board (HOR-7815).
    const { newId } = await l.load('/src/game/items.ts');
    const { offersShown } = await l.load('/src/game/cowLevel.ts');
    for (const kind of ['uber', 'finale'] as const)
      for (const c of classes.slice(0, 3)) {
        let offer = -1;
        const edit = (save: Record<string, any>) => {
          save.pandemonium = kind === 'uber' ? { pk1: [newId()], pk2: [newId()], pk3: [newId()] } : { mbr: [newId()], dhn: [newId()], bey: [newId()] };
          offer = (offersShown(save, c, save.terror[c]) as { row: number; offer: { uber?: string; finale?: boolean } }[]).find(({ offer: o }) => (kind === 'uber' ? !!o.uber : !!o.finale))?.row ?? -1;
        };
        edit(heroOf(c));
        if (offer < 0) {
          console.log(`  ${kind}: no offer turned for ${c}`);
          continue;
        }
        if (won(await scenario(kind === 'uber' ? 'uber level' : 'uber tristram', c, 'softcore', [{ start: { kind: 'terror', offer }, seconds: 600 }], edit, true))) break;
      }
  }
  if (parts.includes('death')) {
    // 8a. A death in a tier, each mode: standing in its horde, her gear and hireling left in the camp (a hero who beat
    // Hell's Baal, geared, outlives a tier's horde standing still and clears it as its portal's backstop runs out).
    const c = classes[0];
    const bare = (save: Record<string, any>) => {
      save.equippedByClass = { ...save.equippedByClass, [c]: {} };
      if (save.weaponSets?.[c]) save.weaponSets[c] = {};
      if (save.charmsByClass?.[c]) save.charmsByClass[c] = [];
      if (save.mercs?.[c]) delete save.mercs[c];
    };
    for (const mode of ['softcore', 'hardcore'] as const) await scenario('death', c, mode, [{ start: { kind: 'terror', offer: 0 }, seconds: 900, afk: true, equip: false }], bare);
  }
  if (parts.includes('hardcore')) {
    // 8b. A Hardcore tier clear, on its own board.
    for (const c of classes) if (won(await scenario('hardcore', c, 'hardcore', [{ start: { kind: 'terror', offer: 0 }, seconds: 900 }]))) break;
  }
  const s1 = (n: number | null) => (n === null ? '-' : n.toFixed(1));
  console.log('boardtime:');
  console.log('  scenario | class | mode | run | ended | proof | proof s | board | board s | expected');
  for (const t of timed) {
    const board = t.boardS !== null ? `tier ${t.tier}` : t.checking ? `checking (tier ${t.tier})` : 'no row';
    const ok = t.expect === 'row' ? t.truth === 'proven' && t.boardS !== null && t.boardS <= most : t.boardS === null;
    say(ok, `${t.scenario} (${t.cls} ${t.mode}, ${t.run})`, `${t.ended}; ${t.truth ?? 'no verdict'} ${s1(t.proofS)} s; ${board} ${s1(t.boardS)} s; expected ${t.expect === 'row' ? `a row within ${most} s` : 'no row'}; ${t.note}`);
    console.log(`  ${t.scenario} | ${t.cls} | ${t.mode} | ${t.run} | ${t.ended} | ${t.truth ?? '-'} | ${s1(t.proofS)} | ${board} | ${s1(t.boardS)} | ${t.expect}`);
  }
  console.log(`BOARDTIME ${JSON.stringify(timed)}`);
}

if (want('again')) {
  // HOR-7693: PLAY AGAIN from her death's screen, on Normal with no hero kept, began the next run with no ticket: no
  // batch carried what it found, and the first save action naming it (boots put on) was refused `gone` and loaded the
  // server's save over the copy, the items and the gold gone. A fresh Sorceress plays Normal and dies 20 s in; PLAY AGAIN
  // starts a run that takes its ticket, played on past two batches and left by SAVE AND EXIT. Her copy is then the
  // server's save, never loaded over but by each run's end.
  const { stableJson } = await l.load('/online/src/saveHash.ts');
  const played = await play('again', {
    cls: 'sorceress',
    seconds: 240,
    start: { kind: 'new', difficulty: 'normal' },
    inRun: {
      at: 20,
      act: async (game, page) => {
        game.app.ticker.start();
        delete game.input.moveVector;
        game.input.release();
        const first = game.onlineRun;
        if (!first) return 'no run';
        // Her death, as a blow's: the run's end goes, answered with the server's save.
        game.die();
        for (let i = 0; i < 600 && !first.over; i++) await page.sleep(100);
        if (!first.over) return `the first run never ended ('${game.state}')`;
        if (game.state !== 'dead') return `no death screen ('${game.state}')`;
        // PLAY AGAIN, the death screen's way on.
        game.playAgain();
        for (let i = 0; i < 1200 && !(game.onlineRun && game.onlineRun !== first && game.state === 'playing'); i++) {
          if (game.state === 'levelUp') pickCard();
          await page.sleep(100);
        }
        const second = game.onlineRun;
        if (!second || second === first) return `PLAY AGAIN played a run with no ticket ('${game.state}', ${game.world && !game.camp ? 'a world playing' : 'no world'})`;
        // Played on past two batches: her walk, round where she stands, picking up what falls.
        const at = second.ticks + second.turns.length;
        const here = { x: game.world.player.x, y: game.world.player.y };
        for (let i = 0; i < 1500 && second.ticks <= at + 60 * 30 && !second.over && game.state !== 'dead'; i++) {
          if (game.state === 'levelUp') pickCard();
          if (game.state === 'playing' && i % 20 === 0) game.command('walk', { x: here.x + (i % 40 < 20 ? 200 : -200), y: here.y });
          await page.sleep(100);
        }
        if (game.state === 'levelUp') pickCard();
        if (game.state === 'playing') {
          game.pause();
          game.leaveRun();
        }
        for (let i = 0; i < 600 && !second.over; i++) await page.sleep(100);
        // Her copy (the game's save) against the server's, read as the smoke reads it.
        const server = json(await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() } }));
        const there = (server.save ?? {}) as Record<string, unknown>;
        const mine = game.save as Record<string, unknown>;
        // A seen note (a hint shown) is the page's alone, left out of the server's save hash by design (saveHash.ts
        // SEEN_NOTES): the Wanderer's named mid-run on 16 Dec, and the copies read apart only by it.
        const parted = [...new Set([...Object.keys(there), ...Object.keys(mine)])].filter((k) => !SEEN_NOTES.has(k) && stableJson({ k: there[k] }) !== stableJson({ k: mine[k] }));
        const same = !!server.save && !parted.length;
        return `a second run ${second.ticket.run} with its ticket, ${second.ticks} ticks confirmed, ended ${second.over?.reason ?? 'open'}; her copy ${same ? 'is' : 'is NOT'} the server's save${parted.length ? ` (${parted.join(', ')} apart, gold ${mine.gold} here, ${there.gold} there)` : ''}`;
      },
    },
  });
  const said = played.inRun ?? 'no run';
  say(/with its ticket/.test(said), 'PLAY AGAIN after a death starts a run with its ticket', said);
  say(/copy is the server's/.test(said), "her copy is the server's save after it ends", said);
  const over = loadedOver(played);
  say(!over.length, "her copy is never loaded over but by each run's end", over.length ? `loaded over it: ${over.join(', ')}` : 'never');
}

if (only.includes('tiersmith')) {
  // HOR-7757: a Terror tier's boss felled, then the walk up to the smith beside his loot, her window opened as a player's
  // page opens it, a gamble there: each run proven and the same as its replay at every tick (two of 11 Nov's runs parted
  // at a smith mid-run, one at its boss's fall). The heroes' Terror saves (their hirelings and gear), a class each.
  for (const hero of opt('tiersmith-classes', 'sorceress,amazon,barbarian').split(',')) {
    await heroSave(hero, 'softcore');
    const played = await play(`tiersmith ${hero}`, { cls: hero, smith: true, start: { kind: 'terror', offer: 0 }, seconds: 600 });
    const proof = played.run ? await settled('softcore', played.run) : null;
    const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
    const smith = typeof played.gambled === 'object' ? `gambled ${played.gambled.name}` : String(played.gambled);
    say(proof?.truth === 'proven' && !!traced?.same, `a Terror tier felled and its smith walked up to (${hero}) is proven, the same at every tick`, proof ? `${smith}; ${verdictLine(proof)}; ${traced?.text}; ended ${proof.reason ?? 'open'}` : 'no run');
  }
}

if (only.includes('tierwin')) {
  // HOR-8157: a won run's end, as tiersmith's never played (its bot leaves by SAVE AND EXIT): a Terror tier's boss felled,
  // his smith walked up to beside his loot and a gamble there, then into his portal, the tier won. The end's work (the
  // last portal's sweep of the floor, his chests opened, the run banked) runs in the tick she steps through, and the end
  // batch's checksum is the world after it on the page; its replay steps the same tick. Proven, the same at every tick,
  // ended won.
  // --tierwin-tier N (HOR-8136): the tier a replay of which she plays instead of her first offer, her ladder cleared to
  // it, so a deep tier's count and its boss's own players come through the online proof. A deep tier may beat the bot:
  // there the run must be proven and the same at every tick however it ends.
  const deep = Number(opt('tierwin-tier', '0'));
  for (const hero of opt('tierwin-classes', 'sorceress').split(',')) {
    await heroSave(hero, 'softcore', 0, deep ? (save) => {
      // Best and cleared alone: the open tier stays, as its three offers must stand at it (terror.ts readTerrorRecord),
      // and a replay reaches any tier up to the cleared.
      const record = save.terror?.[hero];
      if (!record) throw new Error(`the ${hero}'s Terror save has no ladder`);
      save.terror = { ...save.terror, [hero]: { ...record, best: Math.max(record.best ?? 0, deep), cleared: deep } };
    } : undefined);
    const start = deep ? ({ kind: 'replay', tier: deep } as const) : ({ kind: 'terror', offer: 0 } as const);
    const played = await play(`tierwin ${hero}${deep ? ` T${deep}` : ''}`, { cls: hero, smith: true, thenPortal: true, start, seconds: 900 });
    const proof = played.run ? await settled('softcore', played.run) : null;
    const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
    const ended = deep || proof?.reason === 'won';
    say(proof?.truth === 'proven' && ended && !!traced?.same, `a Terror tier${deep ? ` ${deep}` : ''} ${deep ? 'played' : 'won past its smith'} (${hero}) is proven, the same at every tick`, proof ? `${played.portal ?? 'no portal'}; ${verdictLine(proof)}; ${traced?.text}; ended ${proof.reason ?? 'open'}` : 'no run');
  }
}

if (only.includes('siege')) {
  // HOR-8155: a run of The Siege online, its hero the class's Terror one: its act bosses' four portals, the bot taking
  // the first red one each time (driver.ts endPortal, the logged `exitPortal` command), its run levels' boon cards taken
  // as the level-up's are (the logged `boons` screen), till two acts are behind her or its 20 minutes are up; then left
  // by SAVE AND EXIT. Proven, the same at every tick.
  for (const hero of opt('siege-classes', 'sorceress').split(',')) {
    await heroSave(hero, 'softcore');
    const played = await play(`siege ${hero}`, {
      cls: hero,
      start: { kind: 'siege', infernal: false },
      seconds: 1200,
      inRun: {
        at: 0,
        when: (game) => (game.world?.siege?.acts ?? 0) >= 2 && !game.clearing,
        act: async (game) => {
          const siege = game.world.siege;
          return `${siege.acts} acts, Terror ${game.world.terror?.tier}, run level ${siege.boons?.level ?? 0}, ${siege.boons?.picks?.length ?? 0} boons (${(siege.boons?.picks ?? []).map((p: { key: string }) => p.key).join(', ')})`;
        },
      },
    });
    const proof = played.run ? await settled('softcore', played.run) : null;
    const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
    const boons = Number(/(\d+) boons/.exec(played.inRun ?? '')?.[1] ?? 0);
    say(!!played.inRun && boons > 0, `a run of The Siege (${hero}) goes through its red portals and picks its boons`, played.inRun ?? `never two acts (${played.ended?.reason ?? 'open'})`);
    say(proof?.truth === 'proven' && !!traced?.same, `a run of The Siege with boons (${hero}) is proven, the same at every tick`, proof ? `${verdictLine(proof)}; ${traced?.text}; ended ${proof.reason ?? 'open'}` : 'no run');
  }
}

if (only.includes('siegeagain')) {
  // HOR-8788 (the beta's 29 Nov Siege refusals): a run of The Siege with boons picked ends by her death, and its death
  // screen's PLAY AGAIN starts the next run at once, with no camp between. Its hero wears none of the run before's boons
  // (Game.ts charmsFor read while this.world was still the dead run's: the page alone wore them), and the run is proven.
  for (const hero of opt('siege-classes', 'sorceress').split(',')) {
    await heroSave(hero, 'softcore');
    let second: string | null = null;
    const played = await play(`siegeagain ${hero}`, {
      cls: hero,
      start: { kind: 'siege', infernal: false },
      seconds: 1200,
      inRun: {
        at: 0,
        when: (game) => (game.world?.siege?.boons?.picks?.length ?? 0) >= 2 && !game.clearing && game.state === 'playing',
        act: async (game, page) => {
          const first = game.onlineRun?.ticket?.run ?? null;
          const old = game.world;
          // Her death in play, no hand of boons up (a boon screen holds the run, and her life with it).
          for (let i = 0; i < 600 && game.state !== 'dead'; i++) {
            if (game.state === 'levelUp') game.hud.d2?.offer?.choose?.(0);
            // Her death as the game ends a run for it (Game.ts die: The Siege's death screen), the first run's own replay aside.
            else if (game.state === 'playing' && game.world === old) game.die();
            await page.sleep(100);
          }
          const picks = old.siege?.boons?.picks?.length ?? 0;
          const dead = game.state;
          if (dead !== 'dead') return `never died (${dead}), ${picks} boons`;
          // What makePlayer is handed as the next run's hero is made: this.world is still the dead run's then.
          const made: boolean[] = [];
          const makePlayer = game.makePlayer.bind(game);
          game.makePlayer = (...a: any[]) => {
            made.push((a[3] ?? game.charmsFor(a[1] ?? game.kit.id)).some((c: { id: string }) => c.id === 'siege-boons'));
            return makePlayer(...a);
          };
          game.siegeAgain();
          // The boons' charm as the new run's world first stands (refreshGear puts her gear right later on).
          let charm: boolean | null = null;
          for (let i = 0; i < 9000; i++) {
            await page.sleep(10);
            if (charm === null && game.world !== old && game.world?.siege) charm = (game.charmsOn ?? []).some((c: { id: string }) => c.id === 'siege-boons');
            const id = game.onlineRun?.ticket?.run ?? null;
            if (id && id !== first && game.world !== old && game.world?.siege && game.world.time > 4) { second = id; break; }
          }
          const fresh = game.world?.siege?.boons?.picks?.length ?? 0;
          game.makePlayer = makePlayer;
          return `${picks} boons, ${dead} after her death, PLAY AGAIN -> run ${second}: made with the boons' charm ${JSON.stringify(made)}, its boons ${fresh}, the boons' charm worn: ${charm}`;
        },
      },
    });
    say(!!second, `siegeagain ${hero}: PLAY AGAIN after a death in The Siege starts the next run`, played.inRun ?? 'never acted');
    say(!!played.inRun && /made with the boons' charm \[false\]/.test(played.inRun) && /charm worn: false/.test(played.inRun), `siegeagain ${hero}: the new run's hero is made with none of the run before's boons`, played.inRun ?? '');
  }
}

if (only.includes('chains')) {
  // HOR-8788's class of bug: what a run leaves in the page carried into the next one an end screen starts at once, with
  // no camp between (Game.ts reset while this.world is still the run before's). Each way: the first run ends by her
  // death (Game.die, its own replay aside), its death screen's button starts the next run, which plays a minute in the
  // same page and must be proven by its replay: PLAY AGAIN after a run of The Siege (siegeAgain, boons picked first),
  // the tier's replay after a Terror tier's death (replayTier), PLAY AGAIN after a Hell run's (playAgain). Terror's red
  // "Terror N+1" portal is boardtime's (afterWin: 'next'); Tools of the Trade's Craft Again waits on a won craft.
  // A tier's replay is offered for a tier she's cleared (Game.ts replayShown): her ladder cleared to 5, as tierwin's is.
  const clearedTo = (hero: string, tier: number) => (save: Record<string, any>) => {
    const record = save.terror?.[hero];
    if (!record) throw new Error(`the ${hero}'s Terror save has no ladder`);
    save.terror = { ...save.terror, [hero]: { ...record, best: Math.max(record.best ?? 0, tier), cleared: tier } };
  };
  const ways: { name: string; start: PlayOptions['start']; edit?: (hero: string) => (save: Record<string, any>) => void; ready: (game: any) => boolean; again: (game: any, before: { tier: number | null }) => void }[] = [
    { name: 'siege PLAY AGAIN', start: { kind: 'siege', infernal: false }, ready: (game) => (game.world?.siege?.boons?.picks?.length ?? 0) >= 2, again: (game) => game.siegeAgain() },
    { name: 'tier replay', start: { kind: 'replay', tier: 5 }, edit: (hero) => clearedTo(hero, 5), ready: (game) => game.world?.time > 20, again: (game, before) => game.replayTier(before.tier) },
    { name: 'run PLAY AGAIN', start: { kind: 'new', difficulty: 'hell' }, ready: (game) => game.world?.time > 20, again: (game) => game.playAgain() },
  ];
  const wanted = opt('chains-ways', ways.map((w) => w.name).join(',')).split(',');
  for (const hero of opt('chains-classes', 'sorceress').split(',')) {
    for (const way of ways.filter((w) => wanted.includes(w.name))) {
      await heroSave(hero, 'softcore', 0, way.edit?.(hero));
      let second: string | null = null;
      const played = await play(`chains ${hero} ${way.name}`, {
        cls: hero,
        start: way.start,
        seconds: 900,
        saveAndExit: true,
        inRun: {
          at: 0,
          when: (game) => way.ready(game) && !game.clearing && game.state === 'playing',
          act: async (game, page) => {
            const first = game.onlineRun?.ticket?.run ?? null;
            const old = game.world;
            const before = { tier: old.terror?.tier ?? null };
            for (let i = 0; i < 600 && game.state !== 'dead'; i++) {
              if (game.state === 'levelUp') game.hud.d2?.offer?.choose?.(0);
              else if (game.state === 'playing' && game.world === old) game.die();
              await page.sleep(100);
            }
            if (game.state !== 'dead') return `never died (${game.state})`;
            way.again(game, before);
            for (let i = 0; i < 1200; i++) {
              await page.sleep(100);
              const id = game.onlineRun?.ticket?.run ?? null;
              if (id && id !== first && game.world !== old && game.world.time > 4) { second = id; break; }
            }
            // The next run plays on in the same page, as a player's does, its batches sent and answered.
            for (let i = 0; i < 60 && second && game.onlineRun?.ticket?.run === second; i++) {
              if (game.state === 'levelUp') game.hud.d2?.offer?.choose?.(0);
              await page.sleep(1000);
            }
            return `died (${before.tier === null ? 'no tier' : `Terror ${before.tier}`}), ${way.name} -> run ${second}`;
          },
        },
      });
      say(!!second, `chains ${hero}: ${way.name} after a death starts the next run in the same page`, played.inRun ?? 'never acted');
      const proof = second ? await settled('softcore', second) : null;
      say(proof?.truth === 'proven', `chains ${hero}: the run ${way.name} started is proven by its replay`, proof ? `${verdictLine(proof)}; ended ${proof.reason ?? 'open'}` : 'no run');
    }
  }
}

if (only.includes('betacopy')) {
  // HOR-8709: the beta's one sign-in and COPY MY LIVE SAVE, as the beta app and /next/ make them, with a local stand-in
  // for live (liveBase: a second local server, its BETA_COPY off) and the beta's own server (base, LIVE_API naming the
  // stand-in). The player's live account (signed in on the stand-in) holds the class's Terror hero in Softcore. Its
  // session is first refused where live refuses it, then entered on the beta: the beta account keyed on the live one,
  // fresh, so the game's own first-entry copy (liveCopy.ts copyLiveSaves, live read with `?copy=1`, handed over by
  // `POST /v1/save/softcore/beta-copy`) takes it. A second entry finds the same account, no longer fresh; the copy asked
  // again is refused as held, then replaces it with `replace`. Then from that save a run of The Siege and a Pit run (her
  // first Terror offer) on the beta, each a few minutes and left by SAVE AND EXIT: both proven by their replay.
  const hero = opt('betacopy-class', 'sorceress');
  const seconds = Number(opt('betacopy-seconds', '300'));
  const liveSave = JSON.parse(readFileSync(join(root, 'tools/harness/heroes', `${hero}-terror.json`), 'utf8')).checkpoint as Record<string, any>;
  delete liveSave.mode;
  // The player on live: signed in there, the hero as their live Softcore save.
  const liveToken = await smokeSession(liveBase, String(liveStandIn!.line.smokeKey), BUILD_ID, headers(), 'smoke@d2survivors.example', 'Deckard');
  await net(`${liveBase}/v1/save/softcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${liveToken}`, ...headers() } });
  await net(`${liveBase}/local/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', save: liveSave }) });
  // The game's own clients, each call carrying the check's clock, the session as a bearer token (the desktop app's way).
  const { OnlineClient } = await l.load('/src/game/online/api.ts');
  const { copyLiveSaves, enterWithLive } = await l.load('/src/game/online/liveCopy.ts');
  const clientOf = (server: string, held: string | null) => {
    let session = held;
    return new OnlineClient({
      held: () => session,
      build: () => '20261125.1',
      call: async (method: string, path: string, body?: unknown) => {
        const sent = path === '/v1/auth/live' && body && typeof body === 'object' ? { ...body, session: 'bearer' } : body;
        const answer = await net(`${server}${path}`, { method, headers: { 'x-d2s-build': BUILD_ID, ...(session && path !== '/v1/auth/live' && { authorization: `Bearer ${session}` }), ...(sent !== undefined && { 'content-type': 'application/json' }), ...headers() }, ...(sent !== undefined && { body: JSON.stringify(sent) }) });
        const answered = json(answer);
        if (path === '/v1/auth/live' && answer.status === 200 && answered.session?.token) session = answered.session.token;
        return { status: answer.status, body: answered };
      },
    });
  };
  const live = clientOf(liveBase, liveToken);
  const beta = clientOf(base, null);
  const liveRead = async () => json(await net(`${liveBase}/v1/save/softcore?copy=1`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${liveToken}`, ...headers() } }));
  const liveBefore = await liveRead();
  // A session live refuses enters nothing.
  const refused = await enterWithLive(clientOf(liveBase, `${liveToken.slice(0, -4)}0000`), clientOf(base, null));
  say(refused.status === 401 && refused.body.error === 'live_refused', "a session live refuses doesn't enter the beta", `${refused.status} ${JSON.stringify(refused.body)}`);
  const entered = await enterWithLive(live, beta);
  const betaToken = beta.transport.held() as string;
  const liveMe = json(await net(`${liveBase}/v1/me`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${liveToken}`, ...headers() } }));
  say(entered.status === 200 && entered.body.fresh === true && entered.body.created === true && entered.body.account?.name === 'Deckard' && entered.body.account?.id !== liveMe.account?.id && !!betaToken, "live's session enters the beta: a fresh beta account keyed on the live one, with its name", `${entered.status} ${JSON.stringify({ ...entered.body, session: undefined })}`);
  const first = await copyLiveSaves(live, beta);
  say(JSON.stringify(first.copied) === '["softcore"]' && !first.failed.length, "the first entry copies the live save with progress (the game's own copy)", JSON.stringify(first));
  const again = await enterWithLive(live, clientOf(base, null));
  say(again.status === 200 && again.body.created === false && again.body.fresh === false && again.body.account?.id === entered.body.account?.id, 'entered again: the same beta account, no longer fresh', `${again.status} ${JSON.stringify({ ...again.body, session: undefined })}`);
  const held = await beta.betaCopy('softcore', liveSave, false);
  say(held.status === 409 && held.body.error === 'beta_held' && held.body.held?.gold === liveSave.gold, 'COPY MY LIVE SAVE over a beta save that holds progress is refused unless asked to replace it, saying what it holds', `${held.status} ${JSON.stringify(held.body)}`);
  const replaced = await beta.betaCopy('softcore', liveSave, true);
  say(replaced.status === 200 && replaced.body.replaced?.gold === liveSave.gold, 'asked to, it replaces the beta save', `${replaced.status} ${JSON.stringify(replaced.body)}`);
  const loaded = json(await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${betaToken}`, ...headers() } }));
  say(JSON.stringify(loaded.save?.terror?.[hero]) === JSON.stringify(liveSave.terror?.[hero]) && loaded.save?.gold === liveSave.gold, 'the beta save is the live one', `gold ${loaded.save?.gold}, Terror ${JSON.stringify(loaded.save?.terror?.[hero]?.open)}`);
  const liveAfter = await liveRead();
  say(liveAfter.save?.gold === liveSave.gold && liveAfter.version === liveBefore.version && liveAfter.hash === liveBefore.hash, 'live is only read: its save is as it was', `gold ${liveAfter.save?.gold}, version ${liveBefore.version} to ${liveAfter.version}`);
  for (const [name, start] of [
    ['The Siege', { kind: 'siege', infernal: false }],
    ['the Pit', { kind: 'terror', offer: 0 }],
  ] as const) {
    offset += 3_600_000;
    const played = await pages(`betacopy ${name} ${hero}`, () => playOnline(l, { base, token: betaToken, headers }, { cls: hero, seconds, start }));
    console.log(`  betacopy ${name} ${hero}: run ${played.run} ${played.ended ? played.ended.reason : 'open'}`);
    const proof = played.run ? await settled('softcore', played.run, 600, betaToken) : null;
    say(proof?.truth === 'proven', `a run of ${name} from a copied live save (${hero}) on the beta account is proven by its replay`, proof ? `run ${played.run}; ${verdictLine(proof)}; ended ${proof.reason ?? 'open'}` : 'no run');
  }
}

if (only.includes('betapack')) {
  // HOR-8709: the beta's testers extract with batch/next's extractor, whose game data hash no pack on the beta server
  // had, so every run start was refused `no_simulation`. Here the server holds no pack for the page's data (dropped,
  // its 10-minute memory of one passed); the page's transport sends one as the beta app's main process builds it
  // (desktop/betaPack.ts, from this checkout's public/d2), so the game's own withTicket sends it where the start is refused
  // and asks again. The server keeps it, the run starts, and its replay is played on the pack sent.
  const hero = opt('betapack-class', 'sorceress');
  const seconds = Number(opt('betapack-seconds', '120'));
  const simulation = async () => json(await net(`${base}/v1/admin/simulation?build=dev&data=${pack.id}`, { headers: { authorization: `Bearer ${adminKey}` } }));
  const dropped = json(await net(`${base}/local/drop-pack`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: pack.id }) }));
  offset += 3_600_000;
  const before = await simulation();
  say(dropped.dropped === true && before.pack === false && before.playable === false, "the server holds no sim pack for the page's game data, and a start on it wouldn't play", `${pack.id}: ${JSON.stringify(before)}`);
  const built = await packAt(join(root, 'public/d2'));
  const bytes = await packBytes(built);
  const post = async (data: string, body: Uint8Array) => {
    // Bytes as they are: net.ts writes its body to the request whole, and counts its length as Node does a Buffer's.
    const answer = await net(`${base}/v1/beta/pack?data=${data}`, { method: 'POST', headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, 'content-type': 'application/gzip', ...headers() }, body: Buffer.from(body) as unknown as string, timeoutMs: 120_000 });
    return { status: answer.status, body: json(answer) };
  };
  const sent: { data: string; status: number | null; body: Record<string, unknown> }[] = [];
  const sendPack = async (data: string) => {
    const answer = await post(data, bytes);
    sent.push({ data, ...answer });
    return answer;
  };
  offset += 3_600_000;
  const played = await pages(`betapack ${hero}`, () => playOnline(l, { base, token, headers, sendPack }, { cls: hero, seconds }));
  console.log(`  betapack ${hero}: run ${played.run} ${played.ended ? played.ended.reason : 'open'}; sent ${JSON.stringify(sent)}`);
  say(built.id === pack.id && sent.some((s) => s.data === pack.id && s.status === 200 && s.body.stored === true), "the start refused for want of a simulation sends the page's own sim pack (the desktop app's builder), which the server keeps", `${built.id}, ${(bytes.length / 1e6).toFixed(1)} MB; ${JSON.stringify(sent)}`);
  const after = await simulation();
  say(after.pack === true && after.playable === true, "the server holds it under the page's game data, and a start on it plays", JSON.stringify(after));
  const proof = played.run ? await settled('softcore', played.run, 600) : null;
  say(proof?.truth === 'proven', `the run started on it (${hero}) is proven by its replay on the pack sent`, proof ? `run ${played.run}; ${verdictLine(proof)}; ended ${proof.reason ?? 'open'}` : 'no run');
  const again = await post(pack.id, bytes);
  say(again.status === 200 && again.body.held === true && again.body.stored === false, 'sent again, it is held: a pack never replaces another', JSON.stringify(again));
  const elsewhere = await post('0123456789abcdef', bytes);
  say(elsewhere.status === 400 && elsewhere.body.error === 'wrong_hash', "a pack naming other game data than its files' is refused", JSON.stringify(elsewhere));
}

if (only.includes('siegedoor')) {
  // HOR-8155: a run of The Siege whose log takes a portal it never had. At the first act boss's four portals the page
  // goes through the first red one while its log says a fourth red one (exitPortal 4): the replay's press does nothing
  // (Game.ts takeExit), so it stays at the portals while the page's world went on into the act, and the run is
  // refused by its replay.
  const hero = opt('siege-classes', 'sorceress').split(',')[0];
  await heroSave(hero, 'softcore');
  const played = await play(`siegedoor ${hero}`, {
    cls: hero,
    start: { kind: 'siege', infernal: false },
    seconds: 900,
    holdDoors: true,
    inRun: {
      at: 0,
      when: (game) => !!game.clearing?.exits && game.world.time - game.clearing.portalAt > 1,
      act: async (game, page) => {
        if (!game.clearing?.exits) return `no portals: she stands in Act ${game.world.act + 1}`;
        const real = game.takeExit.bind(game);
        game.takeExit = () => real(1);
        try {
          game.command('exitPortal', 4);
        } finally {
          game.takeExit = real;
        }
        for (let i = 0; i < 300 && game.state !== 'playing'; i++) await page.sleep(100);
        for (const until = game.world.time + 20; game.world.time < until && game.state === 'playing'; ) await page.sleep(200);
        return `logged portal 4, went through portal 1 into Act ${game.world.act + 1}`;
      },
    },
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  // Traced, so a refused run's job is kept (D2S_KEEP_JOBS) for triage's signatures (siege-door-unlogged).
  if (played.run) everyTick(played.run, proof?.truth === 'refused');
  say(/logged portal 4/.test(played.inRun ?? '') && proof?.truth === 'refused', 'a run of The Siege taking a portal it never had is refused by its replay', proof ? `${played.inRun ?? 'no portals'}; ${verdictLine(proof)}; ended ${proof.reason ?? 'open'}` : `no run (${played.ended?.reason ?? 'open'})`);
}

if (only.includes('siegestash')) {
  // HOR-8700: The Siege's stash chest. At the first act boss's fall, beside his portals, she walks to the chest (a logged
  // walk) and calls on it with the pad's interact (logged), so its window opens as she comes up to it, on the page and in
  // the replay alike; an item of her bag goes into the stash by the window's own logged Ctrl-click (`toStash`, the save
  // action the server applies as a smith's window's), the window is left, and she goes on through the first red portal
  // (the logged `exitPortal`) into the next act, then SAVE AND EXIT. Proven, the same at every tick, and the item in the
  // server's save's stash after, off her bag.
  const hero = opt('siege-classes', 'sorceress').split(',')[0];
  let stashed: { id: string; name: string } | null = null;
  // The gate can fall before the first act boss (the harness's hero meets a full field for a minute): that run never
  // stands at the portals, so it's played again, a fresh run, up to three in all.
  let played: Played = { run: null } as Played;
  for (let tries = 0; tries < 3; tries++) {
    await heroSave(hero, 'softcore');
    played = await play(`siegestash ${hero}${tries ? ` (run ${tries + 1})` : ''}`, {
      cls: hero,
      start: { kind: 'siege', infernal: false },
      seconds: 900,
      trade: true,
      holdDoors: true,
      saveAndExit: true,
      inRun: {
        at: 0,
        when: (game) => !!game.clearing?.chest,
        act: async (game, page, _gear, _merc, town) => {
          game.app.ticker.start();
          delete game.input.moveVector;
          game.input.release();
          const chest = game.clearing?.chest;
          if (!chest) return `no chest by the portals: she stands in '${game.state}', Act ${(game.world?.act ?? -1) + 1}, ${game.world?.siege?.acts ?? 0} acts cleared, ${game.clearing?.exits ? 'portals open' : 'no portals'}${game.onlineRun?.over ? `, the run over (${game.onlineRun.over.reason})` : ''}`;
          for (let i = 0; i < 900 && game.clearing?.chest && game.state !== 'town'; i++) {
            if (game.state === 'levelUp') pickCard();
            else if (game.state === 'playing') {
              const { x, y } = game.world.player;
              const near = Math.hypot(x - chest.x, y - chest.y) < 24;
              if (near && i % 10 === 0) game.command('interact');
              else if (!near && i % 20 === 0) game.command('walk', { x: chest.x, y: chest.y });
            }
            await page.sleep(100);
          }
          const window = town() as [number, unknown[], Record<string, (...a: unknown[]) => unknown>, { actions?: Record<string, (...a: unknown[]) => unknown>; only?: string }] | null;
          if (game.state !== 'town' || !window) return `no window: she stands in '${game.state}'`;
          if (window[3]?.only !== 'stash') return `a window, but not the stash's (${window[3]?.only ?? 'none'})`;
          await page.sleep(1000);
          const bag = (game.inventoryOf(game.kit.id) as { id: string; name: string; quest?: unknown; type?: string }[]).filter((i) => !i.quest && i.type !== 'quest');
          const item = bag[0];
          if (!item) return 'nothing in her bag to stash';
          window[3].actions?.toStash?.(item);
          await page.sleep(1000);
          await game.onlineRun?.settle();
          await page.sleep(2000);
          const tabs = Object.values((game.save.stashTabs ?? {}) as Record<string, { id: string }[]>).flat();
          const inStash = tabs.some((i) => i.id === item.id);
          if (inStash) stashed = { id: item.id, name: item.name };
          window[2].leave?.();
          for (let i = 0; i < 100 && game.state !== 'playing'; i++) await page.sleep(100);
          const acts = game.world.siege.acts;
          game.command('exitPortal', 1);
          for (let i = 0; i < 600 && !(game.state === 'playing' && !game.clearing && game.world.siege.acts === acts); i++) {
            if (game.state === 'levelUp') pickCard();
            await page.sleep(100);
          }
          for (const until = game.world.time + 5; game.world.time < until && game.state === 'playing'; ) await page.sleep(200);
          return `${item.name} ${inStash ? 'into the stash' : 'NOT in the stash'} at the chest, then a red portal into Act ${game.world.act + 1} (${game.state})`;
        },
      },
    });
    if (!/^no chest by the portals/.test(played.inRun ?? '')) break;
  }
  const proof = played.run ? await settled('softcore', played.run) : null;
  const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
  const server = json(await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() } })).save as Record<string, any> | undefined;
  const item = stashed as { id: string; name: string } | null;
  const there = !!item && Object.values((server?.stashTabs ?? {}) as Record<string, { id: string }[]>).flat().some((i) => i.id === item.id);
  const offBag = !!item && !((server?.inventoryByClass?.[hero] ?? []) as { id: string }[]).some((i) => i.id === item.id);
  say(!!item && /red portal into Act/.test(played.inRun ?? ''), `a run of The Siege (${hero}) stashes an item at the chest and goes on through a red portal`, played.inRun ?? `never at the chest (${played.ended?.reason ?? 'open'})`);
  say(proof?.truth === 'proven' && !!traced?.same, `a run of The Siege with the stash chest (${hero}) is proven, the same at every tick`, proof ? `${verdictLine(proof)}; ${traced?.text}; ended ${proof.reason ?? 'open'}` : 'no run');
  say(there && offBag, "the stashed item is in the server's stash after, off her bag", item ? `${item.name} (${item.id}): ${there ? 'in the stash' : 'NOT in the stash'}, ${offBag ? 'off her bag' : 'STILL in her bag'}` : 'nothing stashed');
}

if (only.includes('ubertristram')) {
  // HOR-8460: Uber Tristram taken from a deep Terror tier's offer (an organ set carried), which live
  // once wrongly refused at a batch, the Hellfire Torch lost with it. Her ladder open at
  // --ubertristram-tier (200), its three offers rolled there, the three organs in her save: the offer Uber Tristram turns
  // is taken, the three Prime Evils come, and the run goes into the portal once they fall. The bot can't fell three
  // Prime Evils at their tier, so the harness brings each to her with a point of life left (outside the simulation: its
  // replay parts there, by design). What this case holds is the server's batches: the run's end, never refused by them.
  const tier = Number(opt('ubertristram-tier', '200'));
  const hero = opt('ubertristram-class', 'assassin');
  const { rollOffers } = await l.load('/src/game/terror.ts');
  const { offersShown } = await l.load('/src/game/cowLevel.ts');
  const { newId } = await l.load('/src/game/items.ts');
  let offer = -1;
  await heroSave(hero, 'softcore', 0, (save) => {
    // A whole save in the hero's place (D2S_HERO_SAVE, a diagnosis) plays as it stands: its own ladder and organs.
    if (!process.env.D2S_HERO_SAVE) {
      const record = save.terror?.[hero];
      if (!record) throw new Error(`the ${hero}'s Terror save has no ladder`);
      save.terror = { ...save.terror, [hero]: { ...record, open: tier, best: tier - 1, cleared: tier - 1, offers: rollOffers(tier) } };
      save.pandemonium = { mbr: [newId()], dhn: [newId()], bey: [newId()] };
    }
    offer = (offersShown(save, hero, save.terror[hero]) as { row: number; offer: { finale?: boolean } }[]).find(({ offer: o }) => !!o.finale)?.row ?? -1;
  });
  if (offer < 0) say(false, `Uber Tristram's offer shown at T${tier}`, 'none of her offers turned');
  else {
    // Each Prime Evil that stands, brought beside her with a point of life, every few seconds.
    const cut = async (game: any) => {
      const p = game.world?.player;
      const primes = (game.world?.enemies ?? []).filter((e: { prime?: boolean; dead?: boolean }) => e.prime && !e.dead);
      for (const [i, e] of primes.entries()) Object.assign(e, { life: 1, x: p.x + 40 + 20 * i, y: p.y });
      return `${primes.length} primes`;
    };
    const played = await play(`ubertristram ${hero} T${tier}`, { cls: hero, start: { kind: 'terror', offer }, redraft: true, thenPortal: true, seconds: 300, during: Array.from({ length: 90 }, (_, i) => ({ at: 3 + 3 * i, act: cut })) });
    const proof = played.run ? await settled('softcore', played.run) : null;
    say(!!played.run && played.ended?.reason === 'won', `Uber Tristram from a T${tier} offer (${hero}) won, never refused by the server's batches`, `${played.redrafted ? `${played.redrafted} re-draft cards; ` : ''}ended ${played.ended?.reason ?? 'open'}${proof?.why ? `: ${proof.why}` : ''}; ${played.during?.filter((d) => d !== '0 primes').slice(-3).join(', ') || 'no primes'}`);
  }
}

if (only.includes('scenerylost')) {
  // HOR-8181 (the chaos harness's second parting: a Barbarian whose page never got the Blood Moor's second
  // scenery page, refused at batch 2 with her place and the generator apart): the page loads Act I's lights and its
  // first area's set as it boots, outside lockstep, and that load waits on their pictures; one that never comes left the
  // set (or the act's lights and shrines) null, and the lockstep run took it so: no scenery in the area, nothing in her
  // way, no chest, where the replay, which had every picture, had them all. A clean run on a page that never gets
  // scenery/moor-1.png nor Act I's own page, the replays every file: proven, the same at every tick.
  const was = process.env.D2S_FILE_REFUSED;
  process.env.D2S_FILE_REFUSED = 'scenery/(moor-1|act1-0)\\.png';
  let played: Played;
  try {
    played = await play('scenerylost', { cls: 'barbarian', seconds: 60 });
  } finally {
    if (was === undefined) delete process.env.D2S_FILE_REFUSED;
    else process.env.D2S_FILE_REFUSED = was;
  }
  const proof = played.run ? await settled('softcore', played.run) : null;
  const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
  say(proof?.truth === 'proven' && !!traced?.same, "a run whose page never got its first area's scenery page is proven, the same at every tick", proof ? `${verdictLine(proof)}; ${traced?.text}` : 'no run');
}

if (only.includes('tainted')) {
  // HOR-8181 (the chaos harness's first parting): an online run on a page that counts for no quest of Cain's offline (a
  // play parameter in its address, a browser under automation; here the harness's dev page as it is) held no Rakanishu
  // for the Search for Cain where its replay, which always counts, held him: the run parted from its replay at his spawn
  // in the monsters. The Amazon's hero holds the Key to the Cairn Stones; tier 1 opened till an offer is Act I's, played
  // till Rakanishu stands: proven, the same at every tick, and he holds his ground on the page too.
  const cls = 'amazon';
  await heroSave(cls, 'softcore');
  let offer = -1;
  for (let tries = 0; tries < 20 && offer < 0; tries++) {
    const opened = await net(`${base}/v1/save/softcore/smoke-terror`, { method: 'POST', headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-d2s-smoke': smokeKey, ...headers() }, body: JSON.stringify({ cls, open: 1 }) });
    if (opened.status !== 200) throw new Error(`tier 1 never opened for the ${cls} (${opened.status})`);
    const save = json(await net(`${base}/v1/save/softcore`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, ...headers() } })).save;
    offer = ((save?.terror?.[cls]?.offers ?? []) as { act: number }[]).findIndex((o) => o.act === 0);
  }
  if (offer < 0) say(false, 'a tainted page held Rakanishu as its replay', 'no Act I offer in 20 rolls');
  else {
    const played = await play('tainted', {
      cls,
      counts: false,
      start: { kind: 'terror', offer },
      seconds: 240,
      inRun: {
        at: 0,
        when: (game) => game.world.enemies.some((e: { name?: string; dead?: boolean }) => e.name === 'Rakanishu' && !e.dead),
        act: async (game) => {
          const him = game.world.enemies.find((e: { name?: string }) => e.name === 'Rakanishu');
          return him ? `Rakanishu ${him.questHeld ? 'held' : 'not held'}` : 'no Rakanishu';
        },
      },
    });
    const proof = played.run ? await settled('softcore', played.run) : null;
    const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
    say(proof?.truth === 'proven' && !!traced?.same && played.inRun === 'Rakanishu held', 'an online run on a page that counts for no quest holds Rakanishu as its replay: proven, the same at every tick', proof ? `${played.inRun}; ${verdictLine(proof)}; ${traced?.text}` : 'no run');
  }
}

if (only.includes('craft')) {
  const toWin = args.includes('--craft-win');
  // The endgame's red team (HOR-8111): Tools of the Trade's run online from Charsi's menu, the class's Terror hero past
  // Terror 100 (craftSave.ts craftUnlocked): its craft opened by the server's seed (craftOpen), each wave's pick taken by
  // the dev build's own hand (Game.ts openCraftPick, `__craftAuto`: the best tier's card, through the logged `craft`
  // screen), left after two picks for The Smith. Proven, the same at every tick.
  for (const hero of opt('craft-classes', 'sorceress').split(',')) {
    await heroSave(hero, 'softcore');
    // Terror 101 opened and its best (localServer.ts /local/terror: fresh offers), as the chaos harness opens a tier.
    const opened = json(await net(`${base}/local/terror`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'softcore', cls: hero, open: 101, best: 101 }) }));
    if (!opened.opened) throw new Error(`Terror 101 never opened (${JSON.stringify(opened)})`);
    const auto = globalThis as { __craftAuto?: { leave?: number } };
    auto.__craftAuto = { leave: Number(opt('craft-leave', '2')) };
    let played: Played;
    try {
      played = await play(`craft ${hero}`, {
        cls: hero,
        start: { kind: 'craft' } as unknown as PlayOptions['start'],
        seconds: Number(opt('craft-seconds', '900')),
        inRun: {
          at: 0,
          when: (game) => !!game.world?.craft && ((!toWin && game.world.craft.final) || game.world.craft.won || game.state === 'dead'),
          // Won, the gear still lying (HOR-8942): what she dropped herself, which nothing takes, and none else.
          act: async (game) => {
            const lying = (game.world.pickups as { dead?: boolean; item?: unknown; discarded?: boolean }[]).filter((p) => !p.dead && p.item);
            const left = game.world.craft.won ? `, gear lying: ${lying.filter((p) => p.discarded).length} hers, ${lying.filter((p) => !p.discarded).length} else` : '';
            return `wave ${game.world.craft.wave + 1}, ${game.world.craft.state?.picks?.length ?? 0} picks, ${game.world.craft.won ? 'won' : 'the final fight'}${left}`;
          },
        },
      });
    } finally {
      delete auto.__craftAuto;
    }
    const proof = played.run ? await settled('softcore', played.run) : null;
    const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
    // Started from Charsi's menu and played to The Smith (HOR-8247: the page went back to the camp, the craft opened on the
    // server alone): a wave's picks taken, then the final fight.
    const smith = toWin ? /won, gear lying: \d+ hers, 0 else/.test(played.inRun ?? '') : /the final fight|won/.test(played.inRun ?? '');
    say(proof?.truth === 'proven' && !!traced?.same && smith, `a craft run (${hero}) online is started from Charsi's menu, played to The Smith, proven, the same at every tick`, proof ? `${played.inRun ?? 'no wave ended'}; ${verdictLine(proof)}; ${traced?.text}; ended ${proof.reason ?? 'open'}` : `no run (${played.ended?.reason ?? 'open'}; ${JSON.stringify(played).slice(0, 400)})`);
  }
}

if (only.includes('siegeboon')) {
  // The endgame's red team (HOR-8155): a run of The Siege whose page claims a boon no hand of its log dealt. Once the run
  // has picked its first boon, the page alone puts a unique fire damage boon in its run's boons and wears it (Game.ts
  // offerBoons' wear, refreshGear), as a page that edits its hand would: the replay's hero never had it, and the run is
  // refused by its replay (tools/replay/signatures.ts siege-boon-claimed reads its shape).
  const hero = opt('siege-classes', 'sorceress').split(',')[0];
  await heroSave(hero, 'softcore');
  const played = await play(`siegeboon ${hero}`, {
    cls: hero,
    start: { kind: 'siege', infernal: false },
    seconds: 420,
    inRun: {
      at: 0,
      when: (game) => (game.world?.siege?.boons?.picks?.length ?? 0) >= 1 && game.state === 'playing',
      act: async (game, page) => {
        const boons = game.world.siege.boons;
        const picked = boons.picks.length;
        // Unique damage boons of every element (a damage boon of one alone may touch none of her skills), each taken as a
        // pick (boons.ts pickBoon, which makes the boons' charm again) of a card no hand dealt, and worn.
        const { pickBoon } = await l.load('/src/game/siege/boons.ts');
        for (const element of ['fire', 'cold', 'lightning', 'poison', 'magic', 'physical']) pickBoon(boons, { boon: { kind: 'damage', element }, rarity: 'unique', value: 40 });
        game.refreshGear();
        // 60 s of play with them, the bot fighting through any screen, 3 real minutes at the most.
        for (const until = game.world.time + 60, cap = Date.now() + 180_000; game.world.time < until && game.state !== 'dead' && Date.now() < cap; ) await page.sleep(200);
        return `unique damage boons of every element worn no hand dealt, beside ${picked} picked`;
      },
    },
  });
  const proof = played.run ? await settled('softcore', played.run) : null;
  if (played.run) everyTick(played.run, proof?.truth === 'refused');
  say(!!played.inRun && proof?.truth === 'refused', 'a run of The Siege wearing a boon no hand dealt is refused by its replay', proof ? `${played.inRun ?? 'no boon picked'}; ${verdictLine(proof)}; ended ${proof.reason ?? 'open'}` : `no run (${played.ended?.reason ?? 'open'})`);
}

if (want('exitrace')) {
  // SAVE AND EXIT with a batch still in flight (HOR-7630), its answer late (a slow line, a busy machine): the end's batch
  // waits behind it. Each run proven, the same as its replay at every tick, the end's world its last tick's.
  const was = process.env.D2S_NET_JITTER;
  process.env.D2S_NET_JITTER = '4000';
  try {
    for (let k = 0; k < 3; k++) {
      const played = await play(`exitrace ${k}`, { cls: ['sorceress', 'barbarian', 'amazon'][k], saveAndExit: true, leaveInFlight: true });
      // Its end goes behind the late answer, in real time: the server has it once the run's no longer open.
      for (let i = 0; played.run && i < 240 && !(await proofOf('softcore', played.run)).reason; i++) await sleep(250);
      const proof = played.run ? await settled('softcore', played.run) : null;
      const traced = played.run ? everyTick(played.run, proof?.truth === 'refused') : null;
      say(proof?.truth === 'proven' && proof.reason === 'quit' && !!traced?.same, `a run left by SAVE AND EXIT with a batch in flight is proven (${k + 1} of 3)`, proof ? `${verdictLine(proof)}; ${traced?.text}; ended ${proof.reason ?? 'open'}` : 'no run');
    }
  } finally {
    if (was === undefined) delete process.env.D2S_NET_JITTER;
    else process.env.D2S_NET_JITTER = was;
  }
}

if (want('exit')) {
  // SAVE AND EXIT past an act boss, his loot still on the floor (HOR-7457): leaving does what his portal would have (the
  // floor's gold, gems and chests the run's, Game.ts leaveRun), which no tick did, so the run's last batch held a world
  // its replay never reached, and every such honest run was refused. Up to three runs, a class each, till one fells
  // Andariel within 15 minutes.
  const CLASSES = ['barbarian', 'paladin', 'assassin'];
  // A try the server ended (a batch's check, the clock's) is an honest run refused: said with why.
  const tried = async (k: number) => {
    const run = await play('exit', { cls: CLASSES[k], seconds: 900, bossThenExit: true });
    const reason = run.ended?.reason;
    if (run.run && (reason === 'refused' || reason === 'speed')) {
      const proof = await settled('softcore', run.run);
      say(false, `exit: the ${CLASSES[k]}'s run, honest, is never refused`, `ended ${reason}: ${proof.why ?? 'no reason given'}`);
    }
    return run;
  };
  let played = await tried(0);
  for (let tries = 1; tries < CLASSES.length && !played.floor?.bossDown; tries++) played = await tried(tries);
  if (!played.run || !played.floor?.bossDown) say(false, "a run left by SAVE AND EXIT as its act's boss falls", played.run ? "the act's boss never fell" : 'no run');
  else {
    const proof = await settled('softcore', played.run);
    lastBatch(played);
    say(proof.truth === 'proven' && played.ended?.reason === 'quit', "a run left by SAVE AND EXIT as its act's boss falls, his loot on the floor, is proven", `${verdictLine(proof)}; ${played.floor.pickups} pickups on the floor as she left`);
  }
}

if (want('tail')) await tailCases();

if (want('load')) {
  // A page on a slow line (HOR-7090): every file the page fetches comes 8 s late on its clock, so her class's art and
  // the act's first monsters take longer to load than a batch's interval (30 s, 10 s in Hardcore), and a batch goes
  // while the act loads, before its first tick. Each run must be proven: what the loading does never moves what plays,
  // and a batch from before the act's first tick claims nothing its replay can't meet.
  const was = process.env.D2S_FILE_LATE;
  process.env.D2S_FILE_LATE = '8000';
  try {
    for (const mode of ['softcore', 'hardcore'] as const) {
      const run = await cleanCase(' on a slow line', mode);
      // And the same at every tick, the first included: a world that parts where no batch looks still parts.
      if (run) {
        const traced = everyTick(run);
        say(traced.same, `a clean ${mode === 'hardcore' ? 'Hardcore ' : ''}run on a slow line is the same as its replay at every tick`, traced.text);
      }
    }
  } finally {
    if (was === undefined) delete process.env.D2S_FILE_LATE;
    else process.env.D2S_FILE_LATE = was;
  }
}

if (only.includes('switch')) {
  // Heroes switched in one page (HOR-7090): every class in turn, run after run with no reload between, as a player
  // trying each hero from the camp's swap, each run left by SAVE AND EXIT (the gold she found banked as she leaves, which
  // no log holds); each run proven and the same as its replay, which plays it in a fresh page, at every tick: what a hero
  // played before in the page leaves nothing in the next one's run.
  const order = opt('switch-classes', 'sorceress,barbarian,necromancer,amazon,paladin,druid,assassin').split(',');
  offset += 3_600_000;
  const runs = await pages('switch', () => playOnlineRuns(l, { base, token, headers }, order.map((c) => ({ cls: c, seconds }))));
  let banked = 0;
  let found = 0;
  for (let k = 0; k < order.length; k++) {
    const played = runs[k];
    const before = order.slice(0, k).join(', ') || 'none';
    console.log(`  ${order[k]} after ${before} in one page: run ${played.run} ${played.ended?.reason ?? 'open'}, ${played.played ?? played.ticks} ticks`);
    if (!played.run) {
      say(false, `${order[k]} after ${before}`, 'no run');
      continue;
    }
    const proof = await settled('softcore', played.run);
    const traced = everyTick(played.run);
    banked += Number(proof.gains?.gold ?? 0);
    found += played.banked;
    say(proof.truth === 'proven' && traced.same, `${order[k]}, played after ${before} in one page, is proven and the same as its replay at every tick`, `${verdictLine(proof)}; ${traced.text}; ${proof.gains?.gold ?? 0} gold banked`);
    stopsCredited(proof, `${order[k]} after ${before}`);
  }
  // What her leaving banked, as the server counted it from the batches, against what her bank gained in the game: the
  // same, whatever the runs found (HOR-7457: three 45-second runs that found no gold failed a check that some was).
  say(banked === found, 'SAVE AND EXIT banked the gold the runs found, as the server counted it', `${banked} gold over ${order.length} runs, her bank ${found} more in the game`);
}

if (want('slow')) {
  // A slow, uneven device (HOR-7090): each frame costs real time and comes up to 300 ms late, one in a hundred two
  // seconds late (a tab hidden and shown), and the server's answers up to 200 ms late (tools/harness/headless/env.ts,
  // net.ts). A clean run and both Hardcore tails must come out as on a fast one: what the run does goes by its ticks,
  // never by how its frames or answers fall.
  const knobs = { D2S_FRAME_COST: '12', D2S_FRAME_JITTER: '300', D2S_NET_JITTER: '200', D2S_FRAME_SEED: String(round + 1) };
  const was = Object.fromEntries(Object.keys(knobs).map((k) => [k, process.env[k]]));
  Object.assign(process.env, knobs);
  try {
    await cleanCase(' on slow frames');
    await tailCases(' on slow frames');
  } finally {
    for (const [k, v] of Object.entries(was)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}
}

/**
 * A Hardcore run whose connection was cut, ended by the server's silence (the alarm, the local server's clock moved past
 * it), its tail then sent by the next page (recoverRuns), as a reload's does; settled by the tail's replay.
 */
async function sendTail(played: Played) {
  offset += 120_000;
  const { recoverRuns } = await l.load('/src/game/online/run.ts');
  const { OnlineClient } = await l.load('/src/game/online/api.ts');
  const client = new OnlineClient({
    call: async (method: string, path: string, body?: unknown) => {
      const r = await net(`${base}${path}`, { method, headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers() }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      return { status: r.status, body: json(r) };
    },
  });
  localStorage.setItem('d2s:online-tail:hardcore', played.tail ?? '');
  await recoverRuns(client, 'hardcore');
  return settled('hardcore', played.run!);
}

/**
 * Her tail sent (sendTail) and waited for till it has settled her, unlocked, for up to `wait` real seconds: on a busy
 * machine (replayService.test.ts plays several checks at once) its replay can take long, or find the service full and
 * be tried again, past settled's ten minutes, and a try that began then found her still locked, its ticket refused, and
 * the check ended with no verdict (HOR-7600).
 */
async function tailSettled(played: Played, wait = 1800) {
  let proof = await sendTail(played);
  const since = Date.now();
  while (proof.locked && Date.now() - since < wait * 1000) {
    await sleep(5000);
    proof = await settled('hardcore', played.run!, 60);
  }
  return proof;
}

/** Hardcore: the connection cut mid-run; the page that opens next sends the tail (recoverRuns), as a reload's does. */
async function tailCases(how = '') {
  for (const afk of [false, true]) {
    // The one who dies does so within the silence (the run's clock Node's, which the page outruns), as a player whose
    // connection drops and who falls before the server ends her run; on the page's clock it ends first, and she lives.
    // Her tail is every turn since the last batch confirmed, and on the run's Node clock the sped-up page may play far
    // past what a page in real time ever keeps before its own silence ends the run (about 70 s): the server takes no
    // tail over BATCH_TICKS_MOST (660 s since 24 Nov's 5-minute batches, 150 s before). So she plays at most a little under it, and where she hasn't died by then the
    // case plays again, up to 4 times (HOR-7092: a death at 170 s made a tail of 5,092 ticks, refused). Each try after
    // the first once the last is settled: until her tail is sent she waits for it, locked, and no run of hers starts
    // (HOR-7457: on slow frames she lived, and the next try stood in the camp, refused its ticket).
    const most = BATCH_TICKS_MOST / TICKS_A_SECOND - 10;
    let played = await play(`${afk ? 'tail, dies' : 'tail, lives'}${how}`, { mode: 'hardcore', cutAt: seconds / 3, afk, seconds: afk ? Math.min(seconds * 5, most) : seconds, ...(afk && { runClock: 'wall' as const }) });
    /** The last try's tail as it settled, where no try followed it (she was still locked). */
    let last: Awaited<ReturnType<typeof tailSettled>> | null = null;
    for (let tries = 1; afk && !played.died && played.run && tries < 4; tries++) {
      // The try before settled first, her tail's replay done, else no run of hers starts (HOR-7600).
      last = await tailSettled(played);
      if (last.locked) break;
      last = null;
      played = await play(`tail, dies${how} (again: she lived ${most} s)`, { mode: 'hardcore', cutAt: seconds / 3, afk, seconds: Math.min(seconds * 5, most), runClock: 'wall' as const });
    }
    if (!played.run) {
      say(false, "Hardcore's tail", 'no run');
      continue;
    }
    const proof = last ?? (await tailSettled(played));
    // The replay settles her as the game had it: buried where she died, unlocked and alive where she didn't.
    const rightly = played.died ? proof.replay === 'died' : proof.replay === 'alive';
    say(!proof.locked && rightly, `a Hardcore tail${how} is replayed and settles her as the game had it (${played.died ? 'she died in it' : 'she lived'})`, `${proof.replay}, ${proof.locked ? 'still locked' : 'unlocked'}; ${verdictLine(proof)}`);
    if (afk) say(played.died, `a Hardcore hero standing in the horde dies in her tail${how}`, played.died ? 'she did' : 'she lived: play longer');
  }
}

if (campaign) {
  // Long honest runs, every class, Softcore and Hardcore, 4 to 10 minutes each (a few standing in the horde, to be hit
  // and die): each must be proven, and its live game and its replay the same at every tick, every field.
  const CLASSES = opt('campaign-classes', 'amazon,assassin,barbarian,druid,necromancer,paladin,sorceress').split(',');
  const MODES = opt('campaign-modes', 'softcore,hardcore').split(',');
  const count = Number(opt('runs', '32'));
  // Where in the campaign's order to begin (a share of it in another process: --campaign-from 11 --runs 11).
  const from = Number(opt('campaign-from', '0'));
  let drift = 0;
  let details = 0;
  let minutes = 0;
  for (let i = from; i < from + count; i++) {
    const cls = CLASSES[i % CLASSES.length];
    const mode = MODES[i % MODES.length];
    const length = 4 + ((i * 3) % 7);
    const afk = i % 5 === 4;
    const played = await play(`${cls} ${mode} ${length} min${afk ? ', standing' : ''}`, { cls, mode, seconds: length * 60, afk });
    if (!played.run) {
      say(false, `${cls} ${mode} run ${i + 1}`, 'no run');
      continue;
    }
    minutes += played.ticks / 1800;
    const proof = await settled(mode, played.run);
    const traced = everyTick(played.run);
    const ok = proof.truth === 'proven' && traced.same;
    if (!ok) drift++;
    if (traced.detailed) details++;
    say(ok, `${cls} ${mode}, ${length} min${afk ? ' standing' : ''}`, `${verdictLine(proof)}; ${traced.text}`);
  }
  console.log(`campaign: ${count} runs, ${minutes.toFixed(0)} minutes of play, ${drift} drifted; ${details} with a field outside the checksum parting`);
}

if (soak.length) {
  // The honest-play soak (HOR-7457): many honest runs of each case, each left as a player leaves it (SAVE AND EXIT into
  // the camp, or the camp after her death), each of which must be proven by its replay, ended by the game alone (never
  // refused by a batch's check or the clock's) and never have the server's save loaded over her copy. Counted by case.
  const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
  const count = Number(opt('soak-runs', '7'));
  const from = Number(opt('soak-from', '0'));
  /** --soak-seconds: no run longer than this (a short one to trace in full, D2S_TRACE_FULL). */
  const most = Number(opt('soak-seconds', '0')) || Infinity;
  /** --soak-classes: only these classes' runs, as many as --soak-runs asks (a class's long-lived hero, HOR-7488). */
  const classesOnly = opt('soak-classes', '').split(',').filter(Boolean);
  const capped = (o: PlayOptions): PlayOptions => (o.seconds && o.seconds > most ? { ...o, seconds: most } : o);
  /** `waiting`: a place still "being checked" past settled's wait, its chain never whole (HOR-7772: none may be). */
  type Tally = { runs: number; proven: number; refused: string[]; other: string[]; waiting: string[]; resets: string[]; minutes: number; notes: string[] };
  const tally: Record<string, Tally> = {};
  /** A run's outcome into its case's count: proven, refused (the server's end or the replay's), or neither (why). */
  const counted = async (name: string, mode: 'softcore' | 'hardcore', played: Played, traced = false, wait = 600) => {
    const t = (tally[name] ??= { runs: 0, proven: 0, refused: [], other: [], waiting: [], resets: [], minutes: 0, notes: [] });
    t.runs++;
    t.minutes += (played.played ?? played.ticks) / 1800;
    const over = loadedOver(played);
    if (over.length) t.resets.push(`${played.run}: ${over.join(', ')}`);
    if (!played.run) {
      t.other.push('no run');
      return say(false, `${name}: a run`, 'no run');
    }
    const proof = await settled(mode, played.run, wait);
    const tick = traced ? everyTick(played.run, proof.truth === 'refused') : null;
    const ended = played.ended?.reason ?? 'open';
    const line = `${verdictLine(proof)}${tick ? `; ${tick.text}` : ''}; ended ${ended}${ended === 'refused' || ended === 'speed' ? ` (${proof.why ?? 'no reason given'})` : ''}${over.length ? `; the save loaded over her copy: ${over.join(', ')}` : ''}${played.lost ? `; ${played.lost} calls lost` : ''}`;
    if (ended === 'refused' || ended === 'speed' || proof.truth === 'refused') t.refused.push(`${played.run}: ${line}`);
    else if (proof.truth === 'proven' && (!tick || tick.same) && !over.length) t.proven++;
    else if (proof.truth === 'checking') t.waiting.push(`${played.run}: ${line}`);
    else t.other.push(`${played.run}: ${line}`);
    const good = proof.truth === 'proven' && (!tick || tick.same) && !over.length && ended !== 'refused' && ended !== 'speed';
    // A failure says the server's whole answer: its truth and each job's reason, state and tries (round 3's soak: a
    // proven replay whose run still waited said only "proven").
    const jobs = ((proof.jobs ?? []) as { reason: string; state: string; tries: number }[]).map((j) => `${j.reason} ${j.state}${j.tries > 1 ? ` x${j.tries}` : ''}`);
    say(good, `${name} (${played.run})`, good ? line : `${line}; truth ${proof.truth ?? 'none'}, jobs: ${jobs.join(', ') || 'none'}`);
  };
  /** The runs of one case, `n` of them, run i's options from `options(i)`. */
  const soakCase = async (name: string, options: (i: number) => PlayOptions & { traced?: boolean }) => {
    if (!soak.includes(name) && !soak.includes('all')) return;
    for (let i = from, n = 0; n < count && i < from + count * 14; i++) {
      const { traced, ...given } = options(i);
      if (classesOnly.length && !classesOnly.includes(given.cls ?? cls)) continue;
      n++;
      const o = capped(given);
      const mode = o.mode ?? 'softcore';
      let played: Played;
      try {
        played = await play(`${name} ${i}: ${o.cls ?? cls} ${mode} ${o.seconds ?? seconds} s`, { saveAndExit: true, ...o });
      } catch (e) {
        // A start that never became a run (onlinePlay.ts says what held it: a ticket refused, a popup up): counted as
        // a refusal, and the soak goes on. HOR-7457's flaky Hardcore start: its ticket's answer lost, pressed again, the
        // server ended the open run as a reload and the hero was locked.
        if (!String((e as Error).message).includes('the run never started')) throw e;
        const t = (tally[name] ??= { runs: 0, proven: 0, refused: [], other: [], waiting: [], resets: [], minutes: 0, notes: [] });
        t.runs++;
        t.refused.push(`${name} ${i} ${o.cls} ${mode}: ${(e as Error).message}`);
        say(false, `${name} ${i}: a run`, (e as Error).message);
        continue;
      }
      await counted(name, mode, played, traced);
      if (o.smith) (tally[name].notes ??= []).push(typeof played.gambled === 'object' ? `gambled ${played.gambled.name}${played.bought ? `, bought ${played.bought}` : ''}` : String(played.gambled));
      if (o.onward) tally[name].notes.push(`reached ${played.reached ?? '?'}`);
    }
  };
  const classOf = (i: number) => CLASSES[i % CLASSES.length];
  const modeOf = (i: number) => (Math.floor(i / CLASSES.length) % 2 ? 'hardcore' : 'softcore') as 'softcore' | 'hardcore';
  const knobs = async (set: Record<string, string>, work: () => Promise<void>) => {
    const was = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
    Object.assign(process.env, set);
    try {
      await work();
    } finally {
      for (const [k, v] of Object.entries(was)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  };
  // Every class in each mode, a minute to three, a sixth standing in the horde.
  const wanted = (name: string) => soak.includes(name) || soak.includes('all');
  await soakCase('short', (i) => ({ cls: classOf(i), mode: modeOf(i), seconds: 60 + ((i * 37) % 120), afk: i % 6 === 5 }));
  // Long: 4 to 12 minutes, the live game and its replay the same at every tick.
  await soakCase('long', (i) => ({ cls: classOf(i), mode: modeOf(i), seconds: (4 + ((i * 3) % 9)) * 60, afk: i % 9 === 8, traced: true }));
  // A slow, uneven device and late answers (as `slow`).
  await knobs({ D2S_FRAME_COST: '12', D2S_FRAME_JITTER: '300', D2S_NET_JITTER: '200' }, () => soakCase('slow', (i) => ({ cls: classOf(i), mode: modeOf(i), seconds: 90 })));
  // A slow line: every file 8 s late, the act loading past a batch's interval (as `load`).
  await knobs({ D2S_FILE_LATE: '8000' }, () => soakCase('line', (i) => ({ cls: classOf(i), mode: modeOf(i), seconds: 60, traced: true })));
  // A bad line: 15% of calls lost, half after the server applied them; and the line down for 10 to 45 s, then back.
  await soakCase('flaky', (i) => ({ cls: classOf(i), mode: modeOf(i), seconds: 120, drop: Number(opt('soak-drop', '0.15')), traced: true }));
  // The line down just after a batch, for 10 to 35 s: back before the server's silence (60 s since the last it heard).
  await soakCase('outage', (i) => ({ cls: classOf(i), mode: modeOf(i), seconds: 120, outage: [35, 45 + ((i * 7) % 26)] }));
  // A page hidden for a few seconds mid-run, then shown and resumed (a backgrounded tab): its gold banked as it
  // hid, the run going on after (HOR-7457).
  await soakCase('hidden', (i) => ({ cls: classOf(i), mode: modeOf(i), seconds: 120, hideFor: [20 + ((i * 7) % 40), 3 + (i % 20)], traced: true }));
  if (wanted('closed')) {
    // A closed tab (HOR-7457): the page hides and goes mid-run, its last batch sent as it goes; then the next page opens on
    // what the server kept and plays a run of hers. Both proven, and the next page's copy the server's save throughout.
    for (let i = from; i < from + count; i++) {
      const o = { cls: classOf(i), mode: modeOf(i) };
      const shut = await play(`closed ${i}: ${o.cls} ${o.mode}, the page closed`, capped({ ...o, seconds: 120, closeAt: 20 + ((i * 13) % 60) }));
      await counted('closed', o.mode, shut, true);
      const next = await play(`closed ${i}: ${o.cls} ${o.mode}, the next page`, capped({ ...o, seconds: 60, saveAndExit: true }));
      await counted('closed', o.mode, next, true);
    }
  }
  // The act's smith mid-run: a gamble and a buy, worn.
  await soakCase('smith', (i) => ({ cls: ['assassin', 'barbarian', 'paladin', 'amazon', 'druid', 'necromancer', 'sorceress'][i % 7], mode: modeOf(i), seconds: 900, smith: true, traced: true }));
  // Baal felled, then CONTINUE TO NIGHTMARE: up to an hour, the strong classes first.
  await soakCase('onward', (i) => ({ cls: ['barbarian', 'paladin', 'druid', 'amazon', 'sorceress', 'necromancer', 'assassin'][i % 7], mode: modeOf(i), seconds: 3600, onward: 1 }));
  /** Hero cases: her save put in first, then a page of runs (`list`), each counted where it's a run the server proves. */
  const heroCase = async (name: string, list: (i: number, c: string, mode: 'softcore' | 'hardcore') => PlayOptions[], essences = 0, edit?: (save: Record<string, any>, c: string) => void) => {
    if (!wanted(name)) return;
    for (let i = from; i < from + count; i++) {
      const c = classOf(i);
      const mode = modeOf(i);
      await heroSave(c, mode, essences, edit && ((save) => edit(save, c)));
      offset += 3_600_000;
      const runs = await pages(`${name} ${i}`, () => playOnlineRuns(l, { base, token, headers }, list(i, c, mode).map((o) => capped({ cls: c, mode, ...o }))));
      console.log(`  ${name} ${i}: ${c} ${mode}: ${runs.map((r) => `${r.run ?? 'no run'} ${r.ended?.reason ?? (r.run ? 'open' : '')}${r.camp ? ` (${r.camp})` : ''}`).join(', ')}`);
      for (const played of runs) {
        if (played.run) await counted(name, mode, played, true);
        else {
          // The Training Ground: no ticket, nothing the server proves; what it took goes back to the server's save.
          const t = (tally[name] ??= { runs: 0, proven: 0, refused: [], other: [], waiting: [], resets: [], minutes: 0, notes: [] });
          t.notes.push(`training ${(played.ticks / 1800).toFixed(1)} min${played.resets.length ? `, copy put back: ${played.resets.join(', ')}` : ''}`);
        }
      }
    }
  };
  // A Terror tier (what ranks): one of her three offers, up to 10 minutes, till its boss falls or she does.
  await heroCase('terror', (i) => [{ start: { kind: 'terror', offer: i % 3 }, seconds: 600 }]);
  // A tier run left by SAVE AND EXIT, then another offer taken in the same page (HOR-7802): the start costs the saved
  // run a tier death first, the open tier one lower; its replay read her reach after that, and refused each such run
  // ("open 36 claimed, 35 replayed") though every tick agreed.
  await heroCase('tieragain', (i) => [0, 1].map((k) => ({ start: { kind: 'terror' as const, offer: (i + k) % 3 }, seconds: 45 })));
  // A replay of a cleared tier (HOR-7802): its act and affixes rolled from the run's seed, as its replay rolls them. Rolled
  // from the page's generator, the replay played another act or other affixes and parted at its first checkpoint.
  await heroCase('tierreplay', () => [{ start: { kind: 'replay', tier: 1 }, seconds: 120 }], 0, (save, c) => {
    const record = save.terror?.[c];
    // Tier 1 cleared on her climb (terror.ts beginReplay reaches `cleared`), her offers still the open tier's.
    if (record) Object.assign(record, { best: Math.max(record.best ?? 0, 1), cleared: Math.max(record.cleared ?? 0, 1) });
  });
  // The replay benchmark's runs (HOR-7989, benchmark.ts): her hero at each of --bench-tiers' Terror tiers, opened on
  // the server's save by the smoke key's call (smoke-terror: tier 50 at most; deeper, the local server's), a run of its first offer for
  // --soak-seconds at most, whatever becomes of her; each job kept with D2S_KEEP_ALL.
  if (wanted('bench')) {
    for (const tier of opt('bench-tiers', '1,20,40,50').split(',').map(Number).filter((t) => t > 0 && t <= 1500)) {
      for (let i = from; i < from + count; i++) {
        const c = classOf(i);
        const mode = modeOf(i);
        await heroSave(c, mode);
        // Past the smoke key's cap of 50 (HOR-9403: the deep tiers the replay box spends its time on), the local
        // server's own call opens it, as the craft case opens Terror 101.
        const opened =
          tier > 50
            ? await net(`${base}/local/terror`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, cls: c, open: tier }) })
            : await net(`${base}/v1/save/${mode}/smoke-terror`, { method: 'POST', headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-d2s-smoke': smokeKey, ...headers() }, body: JSON.stringify({ cls: c, open: tier }) });
        if (opened.status !== 200) throw new Error(`tier ${tier} never opened for the ${c} (${opened.status})`);
        // The local call answers 200 having opened nothing: the count it opened says.
        if (tier > 50 && !(json(opened) as { opened?: number }).opened) throw new Error(`tier ${tier} never opened for the ${c} (no account of ${mode})`);
        offset += 3_600_000;
        const runs = await pages(`bench ${tier} ${i}`, () => playOnlineRuns(l, { base, token, headers }, [capped({ cls: c, mode, start: { kind: 'terror', offer: 0 }, seconds: 600 })]));
        console.log(`  bench ${tier} ${i}: ${c} ${mode}: ${runs.map((r) => `${r.run ?? 'no run'} ${r.ended?.reason ?? (r.run ? 'open' : '')}`).join(', ')}`);
        for (const played of runs) if (played.run) await counted('bench', mode, played, true);
      }
    }
  }
  // The Training Ground, left by Larzuk's way back, then a tier in the same page.
  await heroCase('training', () => [{ start: { kind: 'training' }, seconds: 60 }, { start: { kind: 'terror', offer: 0 }, seconds: 180 }]);
  // Charsi's Forge: a worn rare, set or unique tempered from the camp (the server's roll), worn into a tier.
  await heroCase(
    'forge',
    (i, c) => [
      {
        start: { kind: 'terror', offer: i % 3 },
        seconds: 180,
        inCamp: async (game, sleep) => {
          const worn = Object.values(game.equippedOf(c) as Record<string, { id: string; name: string; rarity: string } | null>).find((item) => item && ['rare', 'set', 'unique'].includes(item.rarity));
          if (!worn) return 'nothing worn to temper';
          game.anvil = worn.id;
          const said = await game.forgeActions(c, 1, () => {}).act('temper');
          const { onlineHere } = await l.load('/src/game/online/page.ts');
          for (let k = 0; k < 100 && onlineHere()?.sync.busy; k++) await sleep(100);
          return `${worn.name}: ${said.text}`;
        },
      },
    ],
    10,
  );
  // A run past what the Worker can wait on (HOR-8168): a player's 17-act run of 172,563 ticks (about 96 minutes) erred 5
  // times "the replay took too long" and held four later clears. A hero who beat Hell's Baal plays a fresh Normal run
  // onward past Baal into Nightmare and Hell, --marathon-minutes of it; its job must go to the box by collect and be
  // proven. Its replay's pace is said against the box's budget: the job's time (its ticks at 60 a second) and what the
  // box takes at its measured 139 a second (HOR-7769).
  if (wanted('marathon')) {
    const c = opt('marathon-class', 'barbarian');
    const minutes = Number(opt('marathon-minutes', '100'));
    for (let i = from; i < from + count; i++) {
      await heroSave(c, 'softcore');
      offset += 3_600_000;
      const runs = await pages(`marathon ${i}`, () => playOnlineRuns(l, { base, token, headers }, [{ cls: c, mode: 'softcore', start: { kind: 'new', difficulty: 'normal' }, seconds: minutes * 60, onward: 2, saveAndExit: true }]));
      const played = runs[0];
      console.log(`  marathon ${i}: ${c}: run ${played.run ?? 'none'} ${played.ended?.reason ?? 'open'}, ${played.played ?? played.ticks} ticks, reached ${played.reached ?? '?'}`);
      if (!played.run) {
        say(false, `marathon ${i}`, 'no run');
        continue;
      }
      // Up to its job's own time and a few minutes: a replay slowed to the box's pace takes the box's time.
      await counted('marathon', 'softcore', played, false, Math.ceil((played.played ?? played.ticks) / 60) + 600);
      const proof = await proofOf('softcore', played.run);
      const job = (proof.jobs ?? []).at(-1) as { verdict?: Record<string, any> } | undefined;
      const v = job?.verdict;
      const sent = (jobsSent.get(played.run) ?? []).at(-1);
      const ticks = (sent?.batches ?? []).reduce((n: number, b: { count: number }) => n + b.count, 0) as number;
      say(collectSent.has(played.run), `marathon ${i}: handed to the box by collect`, `${ticks} ticks, the job's time ${Math.round((sent?.timeout ?? 0) / 1000)} s, past the ${780} s the Worker can wait: ${(sent?.timeout ?? 0) > 780_000}`);
      if (v && ticks) {
        const tps = ticks / Number(v.seconds);
        (tally.marathon.notes ??= []).push(
          `${ticks} ticks (${(ticks / 1800).toFixed(0)} min), reached ${played.reached ?? '?'}: replayed in ${Number(v.seconds).toFixed(0)} s (${tps.toFixed(0)} ticks a second${opt('replay-slow', '') ? `, slowed ${opt('replay-slow', '')}x` : ''}), peak ${v.maxRssMB} MB; the job's time ${Math.round((sent?.timeout ?? 0) / 1000)} s; at the box's 139 a second ${Math.round(ticks / 139)} s`,
        );
      }
      // A cheat in its middle (HOR-8168): the same job, one batch of its middle act claiming a world its turns never
      // made (its checksum changed), handed to the box by collect as the Worker hands it: refused, naming that act.
      if (sent && serviceDirect) {
        const acts = [...new Set((sent.batches as { act: number }[]).map((b) => b.act))].sort((a, b) => a - b);
        const mid = acts[Math.floor(acts.length / 2)];
        const forged = JSON.parse(JSON.stringify(sent)) as { id: string; batches: { act: number; sum: number | null; n: number }[] };
        const checked = forged.batches.filter((b) => b.act === mid && b.sum !== null);
        const batch = checked[Math.floor(checked.length / 2)];
        batch.sum = ((batch.sum as number) ^ 1) >>> 0;
        forged.id = `${forged.id}:forged`;
        const take = await net(`${serviceDirect}/replay`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-d2s-async': '1' }, body: JSON.stringify(forged) });
        let parted: { act: number; why: string } | null = null;
        for (let k = 0; take.status === 202 && k < 4 * 3600; k++) {
          const asked = await net(`${serviceDirect}/replay/${encodeURIComponent(forged.id)}`, {});
          if (asked.status === 200) {
            parted = (json(asked) as { parted: { act: number; why: string } | null }).parted;
            break;
          }
          await sleep(1000);
        }
        say(parted?.act === mid, `marathon ${i}: batch ${batch.n} of its middle act ${mid} forged`, parted ? `refused at act ${parted.act}: ${parted.why}` : `not refused (${take.status})`);
      }
    }
  }
  // Hell from her bank, and a Hell run left by SAVE AND EXIT, then CONTINUE in the same page.
  await heroCase('hell', () => [{ start: { kind: 'new', difficulty: 'hell' }, seconds: 300 }]);
  await heroCase('continue', () => [{ start: { kind: 'new', difficulty: 'hell' }, seconds: 120 }, { start: { kind: 'continue' }, seconds: 120 }]);
  // A Terror tier run left by SAVE AND EXIT, then CONTINUE in the same page (HOR-7708's case, which no check replayed):
  // the continued run counts as that tier's, and its replay proves it from her saved tier run.
  await heroCase('tiercontinue', (i) => [{ start: { kind: 'terror', offer: i % 3 }, seconds: 120 }, { start: { kind: 'continue' }, seconds: 120 }]);
  if (soak.includes('switch') || soak.includes('all')) {
    // Heroes switched in one page, each run left by SAVE AND EXIT, the order turned each round.
    for (let i = from; i < from + count; i++) {
      const order = [0, 1, 2].map((k) => classOf(i * 3 + k));
      const mode = modeOf(i);
      offset += 3_600_000;
      const runs = await pages(`switch ${i}`, () => playOnlineRuns(l, { base, token, headers }, order.map((c) => ({ cls: c, mode, seconds: 60 }))));
      for (const played of runs) await counted('switch', mode, played, true);
    }
  }
  console.log('soak:');
  for (const [name, t] of Object.entries(tally)) {
    console.log(`  ${name}: ${t.runs} runs, ${t.minutes.toFixed(0)} min played, ${t.proven} proven, ${t.refused.length} refused, ${t.waiting.length} left being checked, ${t.other.length} other, ${t.resets.length} with the save loaded over her copy`);
    for (const r of t.waiting) console.log(`    being checked ${r}`);
    for (const r of t.refused) console.log(`    refused ${r}`);
    for (const r of t.other) console.log(`    other ${r}`);
    if (t.notes.length) console.log(`    ${t.notes.join('; ')}`);
  }
  console.log(`SOAK ${JSON.stringify(Object.fromEntries(Object.entries(tally).map(([k, t]) => [k, { runs: t.runs, proven: t.proven, refused: t.refused.length, waiting: t.waiting.length, other: t.other.length, resets: t.resets.length, minutes: Math.round(t.minutes) }])))}`);
}

if (bootFailures.length) console.log(`${bootFailures.length} page${bootFailures.length > 1 ? 's' : ''} whose boot never opened the camp, each played again on a fresh page`);
console.log(failed ? `${failed} failed` : 'every clean run proven, every cheat refused, every tail settled');
// Its children stopped first, then their folder: removed under a replay service still writing to it, it threw ENOTEMPTY
// after every case had passed, and the check exited 1 (HOR-7693).
stop();
if (!args.includes('--keep')) removeTempDir(work);
process.exit(failed ? 1 : 0);
