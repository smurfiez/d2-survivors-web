// The replay service (HOR-7090, tools/replay/check.ts): online runs played headlessly through the game's own online
// page and run client, against the Worker's own code in Node, each proven or refused by the replay service playing
// this checkout: a clean run proven with its last batch whole, and the hero's damage ×1.5, her speed ×1.1, god mode and a forged item each
// refused by its replay; a run holding an essence stack proven, and one claiming more in it than it picked up refused (HOR-7090);
// an item of the start save dropped and picked up again proven, and a run re-drafted before its first act held against
// no one (HOR-7600); what a save editor raised in the save the batches claim (her level, her stats, the Terror ladder, Hell) refused; a game clock at four times real time ended by the server; and Hardcore's tails, a hero whose
// connection is cut settled by her tail's replay, buried where she died in it (four minutes standing in the horde) and
// unlocked where she lived; and a clean run and both tails again on a slow, uneven device's frames and late answers;
// and a clean run of each mode on a slow line, whose act loads for longer than a batch's interval, the same as its
// replay at every tick (HOR-7090: refused at its tick 0 before); and heroes switched in one page, each run left by SAVE AND
// EXIT, proven and the same as its replay at every tick (HOR-7090: refused for the gold its leaving banked before).
// and a run continued past Baal into Nightmare proven, the same at every tick, though each of its replay's waits on real
// time runs 50 turns of the page's clock longer (HOR-8133).
// And an online run on a page that counts for no quest of Cain's, Rakanishu held there as in its replay, and one whose
// page never got its first area's scenery page, its act's lights and shrines' neither (HOR-8181).
// And Tools of the Trade started from Charsi's menu, played to The Smith and proven (HOR-8247).
// In processes of their own, side by side, from the extraction in public/d2 (skipped without one).
// And the service's image installs the very packages the checkout's game loads.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const run = promisify(execFile);
const extracted = ['public/d2/monster-catalog.json', 'public/d2/timings.json', 'public/d2/scenery.json'].every((file) => existsSync(file));

/** How long one check.ts may take: its runs, its replays and the pages' boots on a busy Mac (the full suite beside it). */
const CHECK_MS = 700_000;
/** A test's time: a check, once more where its setup failed (`setupFailed`), and room to read them. */
const TEST_MS = 2 * CHECK_MS + 60_000;

/**
 * Whether a check's output says its setup failed, not a run's verdict (HOR-7725): killed at its time with a case still
 * playing (the full suite's load), or a page whose camp never opened. A refusal or a failed check says FAIL and is
 * never taken for one, so a red run is a bug's.
 */
function setupFailed(out: string, killed: boolean): boolean {
  if (out.includes('every clean run proven, every cheat refused, every tail settled')) return false;
  if (/^FAIL /m.test(out)) return false;
  return killed || /camp never opened|BootError|never booted/.test(out);
}

/** check.ts on `cases`, its output whether it passed or not; once more where its setup failed (`setupFailed`). */
async function check(cases: string, more: string[] = []): Promise<string> {
  let out = '';
  for (let tries = 0; tries < 2; tries++) {
    try {
      const { stdout } = await run(process.execPath, ['tools/replay/check.ts', '--seconds', '45', '--only', cases, ...more], { encoding: 'utf8', timeout: CHECK_MS, maxBuffer: 64 << 20 });
      return stdout;
    } catch (e) {
      const failed = e as { stdout?: string; stderr?: string; killed?: boolean; signal?: string | null };
      out = `${out}${tries ? '\n(setup failed once: played again)\n' : ''}${failed.stdout ?? ''}\n${failed.stderr ?? ''}`;
      if (!setupFailed(`${failed.stdout ?? ''}\n${failed.stderr ?? ''}`, !!failed.killed || failed.signal === 'SIGTERM')) return out;
    }
  }
  return out;
}

describe("a check's setup failure (HOR-7725)", () => {
  it('is a check killed at its time or a camp that never opened, never a refusal or a failed check', () => {
    expect(setupFailed('  clean: run r1 quit\n', true)).toBe(true);
    expect(setupFailed('Error: the camp never opened again after run 1 (the game in \'town\')', false)).toBe(true);
    expect(setupFailed('FAIL a clean run is proven: refused at act 1 tick 75', true)).toBe(false);
    expect(setupFailed('ok   a clean run is proven\nevery clean run proven, every cheat refused, every tail settled', false)).toBe(false);
    expect(setupFailed('ok   a clean run is proven\n1 failed', false)).toBe(false);
  });
});

describe.skipIf(!extracted)('online runs proven or refused by the replay service', { concurrent: true }, () => {
  // What comes with art never moves what plays or what the checksum reads (HOR-7724): a browser's art comes late, and
  // a hireling's run cycle and a body's dead pose in the checksum refused 11 Nov's honest Terror runs. Terror tiers of
  // six classes, each with a hireling and her summons, traced, every file each replay fetches 3 s late, the live game's
  // at once: each proven, its checksum the same at every tick. The checksum before the fix parted every one at tick 2.
  for (const [from, classes] of [[0, 'Amazon, Assassin, Barbarian'], [3, 'Druid, Necromancer, Paladin']] as const)
    it(`proves Terror runs of ${classes} whose replays get every file 3 s late (HOR-7724)`, async () => {
      const out = await check('none', ['--soak', 'terror', '--soak-from', String(from), '--soak-runs', '3', '--soak-seconds', '60', '--replay-late', '3000']);
      expect(out).toMatch(/^SOAK \{"terror":\{"runs":3,"proven":3,"refused":0,/m);
      expect(out.match(/every tick's checksum the same/g) ?? []).toHaveLength(3);
    }, 600_000);

  // What plays never reads art (HOR-7987): a slow page plays with art it hasn't loaded yet, and Bone Prison's pieces,
  // Lure's totem, a revived monster's rise and Grim Ward's start went by it, so an honest Necromancer's run parted from
  // its replay. Terror tiers of six classes, traced, their replays given no art at all, the live game all of it: each
  // proven, its checksum the same at every tick.
  for (const [from, classes] of [[0, 'Amazon, Assassin, Barbarian'], [3, 'Druid, Necromancer, Paladin']] as const)
    it(`proves Terror runs of ${classes} whose replays get no art at all (HOR-7987)`, async () => {
      const out = await check('none', ['--soak', 'terror', '--soak-from', String(from), '--soak-runs', '3', '--soak-seconds', '60', '--replay-art', 'withheld']);
      expect(out).toMatch(/^SOAK \{"terror":\{"runs":3,"proven":3,"refused":0,/m);
      expect(out.match(/every tick's checksum the same/g) ?? []).toHaveLength(3);
    }, 600_000);

  // The replay's waits on real time never move what it says (HOR-8133): an item's hash settles on a thread pool while
  // the page's timers fire on, so on a box busy with other jobs 263c99118's replay set a player's act-end batch against
  // Nightmare's world on some jobs and proved it on others. A run continued past Baal into Nightmare (the race's ground,
  // Baal's way onward travelling as the act's last batches are met), every replay's wait on real time 50 turns of the
  // page's clock longer: proven, the same at every tick. Its batches rarely end on the very tick the act ends, so this
  // case shows the waits change nothing; the race itself is held by tests/replayCheckpoints.test.ts (17 Nov: with
  // 263c99118's reading put back, this case was still proven, and the unit tests failed).
  it("proves a run continued past Baal into Nightmare whose replay's waits on real time each run 50 turns longer (HOR-8133)", async () => {
    const out = await check('baal', ['--replay-yield', '50']);
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a run continued past Baal into Nightmare is proven, and the same as its replay at every tick/m);
  }, TEST_MS);

  it("proves a run whose hero bought a rank of Charsi's wares past Baal and ended it, the same at every tick (HOR-7988)", async () => {
    const out = await check('baalwares');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}Baal felled, Charsi's wares pressed, a rank bought, END THE RUN pressed/m);
    expect(out).toMatch(/^ok {3}a run that bought a rank past Baal and ended ends won, is proven, and is the same as its replay at every tick/m);
  }, TEST_MS);

  it("proves a Terror tier felled and its smith walked up to beside his loot, the same at every tick (HOR-7757)", async () => {
    const out = await check('tiersmith', ['--tiersmith-classes', 'sorceress']);
    // A run whose hero has no gold for the smith's wares gambles nothing; its walk to him is proven all the same.
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a Terror tier felled and its smith walked up to \(sorceress\) is proven, the same at every tick: (gambled |nothing she can pay for)/m);
  }, 600_000);

  it("starts Tools of the Trade online from Charsi's menu, plays it to The Smith and proves it, the same at every tick (HOR-8247)", async () => {
    const out = await check('craft', ['--craft-classes', 'sorceress']);
    // Before HOR-8247 the craft opened on the server alone and the page went back to the camp: "the run never started".
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out.split('\n').filter((line) => /craft/.test(line)).join('\n')).toMatch(/^ok {3}a craft run \(sorceress\) online is started from Charsi's menu, played to The Smith, proven, the same at every tick: wave \d, \d picks, (the final fight|won)/m);
  }, 900_000);

  it('proves an online run on a page that counts for no quest, Rakanishu held there as in its replay, the same at every tick (HOR-8181)', async () => {
    const out = await check('tainted');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    // The case's own lines, so a failure says what the run did.
    expect(out.split('\n').filter((line) => /tainted|Rakanishu/.test(line)).join('\n')).toMatch(/^ok {3}an online run on a page that counts for no quest holds Rakanishu as its replay: proven, the same at every tick: Rakanishu held/m);
  }, 600_000);

  it("proves a run whose page never got its first area's scenery page nor its act's, the same at every tick (HOR-8181)", async () => {
    const out = await check('scenerylost');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out.split('\n').filter((line) => /scenerylost|scenery page/.test(line)).join('\n')).toMatch(/^ok {3}a run whose page never got its first area's scenery page is proven, the same at every tick/m);
  }, 600_000);

  it('proves a clean run and refuses every cheat', async () => {
    const out = await check('clean,damage,speed,god,forge,clock');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a clean run is proven: proven/m);
    for (const cheat of ['damage ×1.5', 'speed ×1.1', 'no damage taken', 'a copy of']) expect(out).toMatch(new RegExp(`^ok {3}a run cheating \\(${cheat}.*\\) is refused by its replay`, 'm'));
  }, TEST_MS);

  it("names the stretch where a run's world parted from its replay's, from its batches' trails (HOR-8849)", async () => {
    const out = await check('trail');
    expect(out).toMatch(/^ok {3}a clean run's box job carries its batches' trails/m);
    expect(out).toMatch(/^ok {3}its job with the last checksum spoiled names the stretch from the last trail tick, every one before agreeing/m);
  }, TEST_MS);

  it("names the first part and 10-tick step where a run's world parted from its replay's, from its acts' opening steps (HOR-9268)", async () => {
    const out = await check('steps');
    expect(out).toMatch(/^ok {3}a clean run's box job carries each act's opening steps, 16 from its first tick/m);
    expect(out).toMatch(/^ok {3}replayed with its opening steps and without them, proven the same/m);
    expect(out).toMatch(/^ok {3}its job with the monsters perturbed 30 ticks into the act names that part and that step, every step before agreeing/m);
  }, TEST_MS);

  it("replays a run's own job as a release build's, proven the same as its replay as dev (HOR-7721)", async () => {
    // Live's runs all name a release's id, which loads the game with DEV off: its replay never found the game.
    const out = await check('release');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a clean run's own job replayed as a release build's \(20261112\.1\) is proven/m);
    expect(out).toMatch(/^ok {3}and the same as its replay as "dev"/m);
  }, TEST_MS);

  it('proves a run holding an essence stack, and refuses one claiming more in it than it picked up (HOR-7090)', async () => {
    const out = await check('stack');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a run holding an essence stack is proven: proven/m);
    expect(out).toMatch(/^ok {3}a run cheating \(a stack of 3 essences claimed as 8\) is refused by its replay or its batch: (refused .*never made as claimed|ended refused at its batch)/m);
  }, TEST_MS);

  it('refuses what a save editor raised in the save the batches claim: her level, her stats, the Terror ladder, Hell, her best time (HOR-7090, HOR-7458)', async () => {
    const out = await check('reach');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    for (const cheat of ['her bank at level', 'her bank at level 99', 'her bank with five stat points', 'the Terror ladder open at tier 500', 'Hell opened', 'her best time on Normal claimed as five hours']) expect(out).toMatch(new RegExp(`^ok {3}a run cheating \\(${cheat}.*\\) is refused`, 'm'));
    expect(out).toMatch(/^ok {3}a run cheating \(her best time on Normal claimed as five hours\) is refused: the batch's check: a run can't raise bestTimes\.normal that way/m);
  }, TEST_MS);

  it("proves a run left by SAVE AND EXIT as its act's boss falls, his loot on the floor (HOR-7457), and one left with a batch on its way (HOR-7630)", async () => {
    // Leaving swept the floor (his portal's gold, gems and chests the run's) in no tick the log held: the run's last
    // batch held a world its replay never reached, and every such honest run was refused.
    // And left with a batch still on its way, its answer late (HOR-7630): the end's checksum was taken once that batch was
    // answered, from the camp's world, and the run refused now and then with the Mac busy.
    const out = await check('exit,exitrace');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a run left by SAVE AND EXIT as its act's boss falls, his loot on the floor, is proven: proven/m);
    expect(out.match(/^ok {3}a run left by SAVE AND EXIT with a batch in flight is proven \(\d of 3\): proven/gm)?.length).toBe(3);
  }, TEST_MS);

  it("proves a run whose hireling was handed a weapon mid-run from his panel (HOR-7676)", async () => {
    // His paper doll's moves went unlogged: the spear went on him on the device and the server, never in the replay,
    // whose hireling fought unarmed, and the honest run was refused at the next tick.
    const out = await check('merchand');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}an item of her bag goes onto her hireling mid-run, from his panel: Spear onto him/m);
    expect(out).toMatch(/^ok {3}and is proven: proven/m);
  }, TEST_MS);

  it('proves one whose hireling was handed a weapon from his panel opened over her character screen (HOR-7724)', async () => {
    // The screen shut through its close button, which the replay's page never pressed: his panel never opened there.
    const out = await check('mercover');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}an item of her bag goes onto her hireling mid-run, from his panel opened over her character screen: Spear onto him/m);
    expect(out).toMatch(/^ok {3}and is proven: proven/m);
  }, TEST_MS);

  it('proves a run whose Codex was found, picked up and read before the next batch (HOR-7684)', async () => {
    // In no save the server held, its batch read as a point with no Codex read, and the run was ended:
    // "a run can't change skillMods.amazon.points (1 more, 0 Codex read)".
    const out = await check('codex');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a Codex found in the run, picked up and read before the next batch: found/m);
    expect(out).toMatch(/^ok {3}and is proven: proven/m);
  }, TEST_MS);

  it('proves a run whose LOOT FILTER changed mid-run (HOR-7689)', async () => {
    // The change reached the server but no log: the replay kept the old filter, kept what she'd sold, and parted.
    const out = await check('lootfilter');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}her LOOT FILTER changed mid-run through the Options screen's setter: filter set/m);
    expect(out).toMatch(/^ok {3}the run is proven: proven/m);
  }, TEST_MS);

  it('proves a Hell run left by SAVE AND EXIT and its CONTINUE, and a run whose tab closed and the next page (HOR-7457)', async () => {
    // CONTINUE threw on the empty lists the server's save had lost (HOR-7458), then was refused for its unlogged Act I;
    // a hidden page banked the run's gold off the world the checksum reads, and its last batch was refused.
    const out = await check('none', ['--soak', 'continue,closed', '--soak-runs', '1', '--soak-seconds', '60']);
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out.match(/^ok {3}continue \(r\w+\): proven/gm)?.length).toBe(2);
    expect(out.match(/^ok {3}closed \(r\w+\): proven/gm)?.length).toBe(2);
  }, TEST_MS);

  it('proves an item of the start save dropped and picked up again; holds a run re-drafted before its first act against no one (HOR-7600)', async () => {
    // Picked up into the cell it left (or the first free one, where loot she picked up meanwhile took it: HOR-7879), the
    // item is the start save's as it was, and the batch that brings it back claims it as added: the replay noted it in her
    // hand on its way to the floor. A run re-drafted at Akara before its first act was refused, its account hidden
    // ("skills 97 claimed, 0 replayed").
    const out = await check('regrab,redraft');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}an item of her start save is dropped, a batch without it confirmed, and picked up again into its cell/m);
    expect(out).toMatch(/^ok {3}a run that drops an item of her start save and picks it up again is proven: proven/m);
    expect(out).toMatch(/^ok {3}a run re-drafted at its start is proven, never refused, the account never flagged: proven/m);
  }, TEST_MS);

  it("settles a Hardcore hero by her tail's replay, buried where she died and unlocked where she lived", async () => {
    const out = await check('tail');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    // Both tails settled as the game had them. The "lives" case's bot may die in its tail on a busy Mac (the tail plays
    // on after the cut), so either outcome counts there; the standing-still case must die (13 Nov: the beta update's
    // gate stopped twice on "she lived" missing while her death was settled rightly).
    expect(out.match(/^ok {3}a Hardcore tail is replayed and settles her as the game had it \((she lived|she died in it)\)/gm)?.length).toBe(2);
    expect(out).toMatch(/^ok {3}a Hardcore hero standing in the horde dies in her tail: she did/m);
  }, TEST_MS);

  it('proves them the same on a slow, uneven device: late frames, a hidden tab, late answers', async () => {
    const out = await check('slow');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}a clean run on slow frames is proven: proven/m);
    // Both tails settled as the game had them. The "lives" case's bot may die in its tail on a busy Mac (the tail plays
    // on after the cut), so either outcome counts there; the standing-still case must die (13 Nov: the beta update's
    // gate stopped twice on "she lived" missing while her death was settled rightly).
    expect(out.match(/^ok {3}a Hardcore tail on slow frames is replayed and settles her as the game had it \((she lived|she died in it)\)/gm)?.length).toBe(2);
    expect(out).toMatch(/^ok {3}a Hardcore hero standing in the horde dies in her tail on slow frames: she did/m);
  }, TEST_MS);

  it('proves a run whose act loads for longer than a batch takes to go, the same at every tick', async () => {
    const out = await check('load');
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    for (const mode of ['', 'Hardcore ']) {
      expect(out).toMatch(new RegExp(`^ok {3}a clean ${mode}run on a slow line is proven: proven`, 'm'));
      expect(out).toMatch(new RegExp(`^ok {3}a clean ${mode}run on a slow line is the same as its replay at every tick: every tick's checksum the same`, 'm'));
    }
  }, TEST_MS);

  it('proves runs of one page, a hero after another, each left by SAVE AND EXIT, the same at every tick', async () => {
    // A player switching heroes plays run after run in one page, leaving each by SAVE AND EXIT, which banks the gold she
    // found into the save, unlogged: the replay counted only what the save held, and refused every such run (HOR-7090).
    const order = ['necromancer', 'assassin', 'barbarian'];
    const out = await check('switch', ['--switch-classes', order.join(',')]);
    expect(out).toContain('every clean run proven, every cheat refused, every tail settled');
    expect(out).toMatch(/^ok {3}SAVE AND EXIT banked the gold the runs found, as the server counted it/m);
    for (const cls of order) expect(out).toMatch(new RegExp(`^ok {3}${cls}, played after .* in one page, is proven and the same as its replay at every tick: proven.*every tick's checksum the same`, 'm'));
  }, TEST_MS);
});

describe("the replay service's image", () => {
  it("installs the packages the game loads at package-lock.json's versions", () => {
    const docker = readFileSync('tools/replay/Dockerfile', 'utf8');
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version: string }> };
    for (const name of ['vite', 'pixi.js', 'galmuri', '@fontsource/cinzel']) expect(docker).toContain(`${name}@${lock.packages[`node_modules/${name}`].version}`);
  });
});
