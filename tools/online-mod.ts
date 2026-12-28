/**
 * The online boards' moderation, from the owner's terminal (HOR-7091; online/src/moderation.ts): every action reversible
 * and logged on the server with its reason. The admin key is read from .env.deploy (ONLINE_STAGING_ADMIN_KEY,
 * ONLINE_LIVE_ADMIN_KEY: each the ADMIN_KEY of its server's env file on the box, deploy/selfhost.md), never printed or passed on a command line.
 *
 * Usage (staging by default; --env live asks a person at a terminal before any change):
 *   node tools/online-mod.ts log [--limit 50]                    the moderation log, newest first
 *   node tools/online-mod.ts look --name <name> | --id <account> | --run <run id>
 *                                                                an account: its state, runs on the boards, wave, log
 *   node tools/online-mod.ts run <run id> [--account <account> --mode softcore|hardcore]
 *                                                                a run as its account object holds it (HOR-8460): why
 *                                                                it ended so (a batch's refusal by the server), its
 *                                                                truth, acts, jobs; account and mode from its facts
 *   node tools/online-mod.ts integrity [--since <time>] [--days N] [--limit N]
 *                                                                the accounts whose runs carried an integrity note
 *                                                                that says something (a patched app.asar, a page
 *                                                                script), the latest first, from their run facts; the
 *                                                                last 7 days unset. --since: a date or time (2026-11-24,
 *                                                                2026-11-24T18:00Z), or back from now (24h, 3d). A
 *                                                                signal to read: nothing acts on it by itself
 *   node tools/online-mod.ts unpressed [--since <time>] [--days N] [--limit N]
 *                                                                the accounts whose runs showed an outside script
 *                                                                (HOR-8849: save actions with no press from frames in
 *                                                                no chunk of ours, `unpressed`; gear screen presses
 *                                                                with the world running, `pressed-running`; gear
 *                                                                screens opened for a blink, `quick-screens`; a run
 *                                                                steered by a script's walk, `scripted-walk`; a trade
 *                                                                window at a tier's end nothing brought the hero to,
 *                                                                `window-unreached`: HOR-9748), with
 *                                                                their run ids, the latest first, from the moderation
 *                                                                log; the last day unset. A note: nothing acts on it
 *   node tools/online-mod.ts unpressed-scan [--since <time>] [--days 7] [--limit 25] [--gap 2000]
 *                                                                the back-scan: runs ended since then (7 days unset)
 *                                                                whose R2 archive shows a sign, read a page
 *                                                                of --limit runs a call, --gap ms apart. Read-only
 *   node tools/online-mod.ts hide-run <run id> --reason "..."    off the boards for all but its player
 *   node tools/online-mod.ts unhide-run <run id> --reason "..."
 *   node tools/online-mod.ts hide-account <account> --reason "..."   shadow hiding: it plays, shown to itself alone
 *   node tools/online-mod.ts unhide-account <account> --reason "..."
 *                                                                shown again; its refused runs' faulted items and
 *                                                                the essences they took back are its own (HOR-8171)
 *   node tools/online-mod.ts junk-loot <account> --reason "..."  junk loot for a proven cheater (HOR-8420): its runs
 *                                                                keep nothing better than magic, nor their gold, and its
 *                                                                sales in the camp pay 1 gold; nothing tells the player.
 *                                                                A person's call alone: nothing automatic sets it
 *   node tools/online-mod.ts junk-loot-off <account> --reason "..."
 *                                                                lifted from the next run's end; what runs took stays
 *                                                                taken (online.md, Junk loot)
 *   node tools/online-mod.ts ban <account> --reason "..."        closed, its runs off every board
 *   node tools/online-mod.ts unban <account> --reason "..."      given back the state it had before
 *   node tools/online-mod.ts reset-name <account> --reason "..." a generic name for an insulting, hateful or
 *                                                                impersonating one (HOR-7092); the old one in the log
 *   node tools/online-mod.ts waves                               the ban waves due: accounts a refused replay marked
 *   node tools/online-mod.ts waves --apply --reason "..."        every due wave applied, each with its replay's reason
 *   node tools/online-mod.ts republish <account> --reason "..."  its rows written again from its objects (a repair)
 *   node tools/online-mod.ts board-reset --above 100 --reason "..." [--apply]
 *                                                                the Terror boards started over past a tier (the owner's
 *                                                                17 Nov, online/src/boardReset.ts): its clears archived
 *                                                                and off the boards, Hardcore heroes' deepest moved to
 *                                                                their kept clears, heroes keeping their tiers. A dry run
 *                                                                that prints what it would change, unless --apply; one
 *                                                                line in the log. deploy/beta.sh's gate 5d runs it
 *                                                                (--board-reset-above), right before online opens
 *   node tools/online-mod.ts board-reset --undo <at> --reason "..."
 *                                                                the reset made at <at> (ms, its answer's) undone: its
 *                                                                clears back on the boards, its heroes' deepest given
 *                                                                back, the reset gone; one line in the log
 *                                                                (deploy/rollback-update.sh). Each Terror board-reset
 *                                                                answer ends with a line `BOARD RESET {json}` for the
 *                                                                scripts
 *   node tools/online-mod.ts board-reset --siege [--above 300] --reason "..." [--apply]
 *                                                                The Siege's board started over on its own (HOR-8155):
 *                                                                its runs past the tier, or all of them, archived and off
 *                                                                it; each class's best stays in the saves
 *   node tools/online-mod.ts players-back --reason "..." [--apply]
 *                                                                HOR-9128's one-off repair: the jobs the replay box holds
 *                                                                for a lost lease or a missing partner, and the top 10
 *                                                                places' it took with no player asked, go back to
 *                                                                players' apps (online/src/playerReplays.ts
 *                                                                `playersBack`). A dry run that prints the counts by
 *                                                                group unless --apply; a second --apply changes nothing.
 *                                                                No restart, no hold; only once HOR-9127 is live and
 *                                                                leases come back (docs/reference/online.md)
 *   node tools/online-mod.ts players                             players online now, waiting in the queue, and the cap
 *   node tools/online-mod.ts players-most <n|default> --reason "..."
 *                                                                the cap on players online at once, at once (HOR-7092)
 *   node tools/online-mod.ts replays                             today's Containers use and its ceiling, in seconds
 *                                                                and dollars, the replays waiting, and the dials
 *   node tools/online-mod.ts replays <dial> <n|default> --reason "..."
 *                                                                a dial, at once (HOR-7090): container-seconds (a
 *                                                                day's), sample-new, sample-least, sample-flagged
 *                                                                (shares, 0.006 is 0.6%), hero-acts, backlog-runs,
 *                                                                silent-ends, flag-days (counts; 0 turns the last
 *                                                                two's hiding off), ladder-places (0 to 100; 0: none
 *                                                                of the Hardcore ladder's climbers replayed),
 *                                                                chain-runs (HOR-7772: a hero's chain replayed at
 *                                                                once before her place counts; 0 turns it off),
 *                                                                player-replays (HOR-8447: the share of accounts
 *                                                                whose desktop app replays others' runs; 0, off),
 *                                                                player-audit (the share of what two apps agree on
 *                                                                still left for the box, 0.03), player-pool (the
 *                                                                fewest apps asking a second lease is drawn among, 4),
 *                                                                player-audit-async (HOR-9052: 1, an audited
 *                                                                agreement counts at once, the box audits it after),
 *                                                                player-canary-made (HOR-9052: 1, canaries made from
 *                                                                jobs waiting), player-reputation (HOR-9052: 1, two
 *                                                                apps not yet established never paired),
 *                                                                player-top-apps (HOR-9052: 3, top 10 places to three
 *                                                                established apps), top-audit (the share of those
 *                                                                the box audits after, 1), refused-escalate (HOR-9052:
 *                                                                refusals in a day past which three apps and an
 *                                                                audit), player-refuse (HOR-9052: 2 or 3 apps parting
 *                                                                alike send it to the box first, nothing done till
 *                                                                its word), player-refuse-audit (the share of those
 *                                                                sent first, 1), player-retries (HOR-9430: the times
 *                                                                a job goes back to players after a lost lease, 8)
 *   node tools/online-mod.ts flagged [--days 7] [--limit 50]     the accounts the replays flagged, latest first
 *                                                                (HOR-7468): tier 2's flags, replays that errored on
 *                                                                every try, silent Hardcore ends, refusals, and runs
 *                                                                the clock ended (`speed`, HOR-8171), and apps leased
 *                                                                no more of others' runs (HOR-8447: `canary`,
 *                                                                `player-apart`, `player-audit`), and runs two apps
 *                                                                agreed against at a held-back checksum
 *                                                                (`apps-against`, HOR-8533)
 *   node tools/online-mod.ts replay-again <account> --reason "..."
 *                                                                its replays left as errors asked for again, once the
 *                                                                cause is fixed (HOR-7464)
 *   node tools/online-mod.ts replay-run <run id> --reason "..."  a run refused by a replay that erred (a stale simulation,
 *                                                                a bug since fixed) replayed again: its refusal taken back
 *                                                                while it's checked; proven, it ranks (HOR-7725)
 *     [--account <id> --mode softcore|hardcore]                  for a run with no board row (any -run command)
 *   node tools/online-mod.ts free-locked <run id> --account <id> --mode hardcore --reason "..."
 *                                                                a Hardcore hero locked for a tail known lost (a crash,
 *                                                                HOR-8446) freed without burial: the run's tail job asked
 *                                                                with no tail, its replay of the batches the server holds
 *                                                                settles her (alive: unlocked as her last batch left her)
 *   node tools/online-mod.ts appeals [--unfiled] [--limit 50]   the players' appeals of their standing (HOR-9453), newest
 *                                                                first, each with its text, its Linear issue or none,
 *                                                                and the facts the server kept; --unfiled: those not in
 *                                                                Linear yet (no LINEAR_API_KEY, or Linear failed)
 *   node tools/online-mod.ts appeal-filed <appeal #> <HOR-123> --reason "..."
 *                                                                an appeal filed in Linear by hand: its issue noted
 *   node tools/online-mod.ts locked [--days 7]                  live's Hardcore heroes locked by the tail rule now, changing nothing:
 *                                                                each one's account, class, run, how it ended, whether her
 *                                                                tail came, and how long she has waited (HOR-9443; locks
 *                                                                from the moderation log's `locked` lines, of the last
 *                                                                --days, 30 at most)
 *   node tools/online-mod.ts run-state <run id> [--account <id> --mode softcore|hardcore]
 *                                                                a run's server-side state whole, read-only: its end,
 *                                                                lock, replay and proof, its jobs, its tail (stored here,
 *                                                                in R2 or nowhere), its batches, what it waits on, and the
 *                                                                repairs repair-run would take now (online/src/repair.ts)
 *   node tools/online-mod.ts repair-run <run id> --account <id> --mode hardcore --set locked=0,replay=alive --reason "..." [--apply]
 *                                                                a run's fields set from a whitelist, as the code writes
 *                                                                them: locked=0,replay=alive (a tail lock lifted, she's
 *                                                                unlocked as she stood) or its undo, locked=1,replay=
 *                                                                waiting|tail. A dry run printing each field before ->
 *                                                                after unless --apply; logged with the values replaced.
 *                                                                Any other field or combination is refused, naming the
 *                                                                command that does it
 *   node tools/online-mod.ts backups <account>                   the save's daily backups, both modes (HOR-7725)
 *   node tools/online-mod.ts restore-hero <account> <mode> --hero <class> --from <YYYY-MM-DD|before-v<n>|before-restore-<ms>> --reason "..." [--apply] [--leave-elsewhere]
 *                                                                one hero (a class has one) put back from a backup, the
 *                                                                rest of the save as it stands: a dry run printing her
 *                                                                level, tier, gear and items now and in the backup, and
 *                                                                what refuses it, unless --apply. Her items now elsewhere
 *                                                                in the save (a shared tab, sold) are left there only
 *                                                                with --leave-elsewhere. Applied, the save it replaced is
 *                                                                kept as before-restore-<ms> (the answer's `undo`)
 *   node tools/online-mod.ts restore-records <account> <mode> --reason "..." [--apply] [--take-back]
 *                                                                the board places HOR-8921 lost given back (HOR-8934,
 *                                                                online/src/restoreRecords.ts): a dry run printing each
 *                                                                lost win it would give back (tier, time, act, proof, the
 *                                                                sheet it borrows) and those it leaves with why, unless
 *                                                                --apply. --take-back takes away what it gave (with
 *                                                                --apply), or lists it
 *   node tools/online-mod.ts restore-save <account> <mode> --from <YYYY-MM-DD|before-v<n>|before-restore-<ms>> --reason "..." [--apply]
 *                                                                a save put back from that day's backup, or from before
 *                                                                its migration from version n (HOR-7765): a dry run that
 *                                                                prints what it would change, unless --apply; never while
 *                                                                a run is open
 *   node tools/online-mod.ts held                                the refusals held for review (HOR-7725): while many players
 *                                                                are refused at once, or replays err, a refusal hides no
 *                                                                account and marks no ban wave till a moderator says
 *   node tools/online-mod.ts engines [--days 7]                  runs proven and refused a day by the page's engine family
 *                                                                (HOR-8091: webkit/desktop, blink/desktop...), each run's first
 *                                                                verdict of each kind; "unknown" where its page named none
 *   node tools/online-mod.ts apply-held-run <run id> --reason "..." its account hidden and marked for the ban wave after all
 *   node tools/online-mod.ts drop-held-run <run id> --reason "..."  nothing done to its account (the run stays refused)
 *   node tools/online-mod.ts other-build                         the runs whose page played another build than the
 *                                                                replays' simulation (HOR-7802), or whose start no replay
 *                                                                plays (unplayable: a re-draft): held "being checked",
 *                                                                with the account's later places, never refused;
 *                                                                replay-again <account> once its build is served, or
 *                                                                settle-run
 *   node tools/online-mod.ts settle-run <run id> --reason "..."  a run held "being checked" by replays that can't run,
 *                                                                looked at: it ranks (HOR-7464); refused while a run
 *                                                                before it in the account's chain is refused or unproven
 *                                                                (HOR-7772), unless --past-refused; one no replay plays
 *                                                                (other-build, a re-draft) only with --unplayable, which
 *                                                                accepts its gold, experience and items unchecked; a run
 *                                                                not being checked is refused, never settled: refused (it
 *                                                                names the place behind it to settle --past-refused),
 *                                                                already proven, not checked yet, or not found; printed,
 *                                                                and the command exits 1 (HOR-8035)
 *   node tools/online-mod.ts rechain <account> --mode softcore|hardcore [--apply --reason "..."]
 *                                                                the soft refusals' pass (HOR-9072): its places held
 *                                                                behind a refused run, each refused run in their chains
 *                                                                read hard (a cheat signal: holds for good) or soft (a
 *                                                                replay mismatch, its gains within honest play: passes,
 *                                                                the run itself still refused and off the boards). A dry
 *                                                                run that lists what it would release, unless --apply:
 *                                                                then each pass is logged and the places settle as the
 *                                                                account object's alarms run; one line in the log
 *   node tools/online-mod.ts rechain-all [--hours 24] [--gap 3000] [--apply --reason "..."]
 *                                                                the same for every account and mode with a place
 *                                                                "being checked" that ended over --hours ago, one call
 *                                                                every --gap ms; a dry run unless --apply ("live" typed
 *                                                                once, on live). The one-off pass over the places held
 *                                                                before the split: the owner's word first
 *   node tools/online-mod.ts redraft-release <account> --mode softcore|hardcore [--apply --reason "..."]
 *                                                                the re-draft pass (HOR-9399): the account's jobs left as
 *                                                                an error for a start's re-draft that places still hold,
 *                                                                and those places (being checked, or on the board before
 *                                                                their replay). A dry run of counts, unless --apply: then
 *                                                                each job is released again and every place holding it
 *                                                                reads its run as HOR-9367 does (read hard, a shown row
 *                                                                comes off; clean, its items count). No replay asked;
 *                                                                safe to run again; one line in the log
 *   node tools/online-mod.ts redraft-release-all [--gap 3000] [--apply --reason "..."]
 *                                                                the same for every account and mode the replays ever
 *                                                                flagged `unplayable` (a re-draft), one call every --gap
 *                                                                ms; a dry run unless --apply ("live" typed once, on
 *                                                                live): the owner's word first
 *   node tools/online-mod.ts stuck [--minutes 30]                the watch's read (HOR-9072): the last --minutes'
 *                                                                refusals by account and mode, and the places being
 *                                                                checked behind each; its first line the alert's
 *   node tools/online-mod.ts shut --reason "..."                 online play shut, at once (HOR-7092): no sign of play
 *                                                                starts or changes; runs under way finish
 *   node tools/online-mod.ts open --reason "..."                 online play open again
 *   node tools/online-mod.ts shut-line                           shut or open, and the line players read when shut
 *   node tools/online-mod.ts shut-line --en "..." --ko "..."     that line, in both languages (one line, 200 at most)
 *   node tools/online-mod.ts shut-line clear                     no line: the screen's own words alone
 *   node tools/online-mod.ts update                              an online update's notice, if one is set (HOR-7716)
 *   node tools/online-mod.ts update --in 10 --for 15 --reason "..."
 *                                                                one set: at 10 minutes from now, online back 15 after;
 *                                                                every player warned (deploy/beta.sh sets its own)
 *   node tools/online-mod.ts update clear --reason "..."         the notice cleared (online opened by `open` apart)
 *   node tools/online-mod.ts alerts                              the alerts (HOR-7538): where they go, what the check
 *                                                                finds now (nothing sent), those firing and clearing,
 *                                                                its last run, the dials
 *   node tools/online-mod.ts alerts <dial> <n|default> --reason "..."
 *                                                                a dial, at once: error-share (0.02 is 2%),
 *                                                                error-least, queue-jobs, queue-hours, checking-hours,
 *                                                                checking-runs, place-minutes, stuck-minutes,
 *                                                                box-minutes, starts-refused, containers-share,
 *                                                                door-waiting, refused-runs, refused-accounts, gapped-runs,
 *                                                                remind-hours, clear-minutes, check-late-minutes (0
 *                                                                fires it always, to the log alone)
 *   node tools/online-mod.ts alerts check --reason "..."         the check at once, sent where ALERT_TO says (those
 *                                                                that mean players are blocked where ALERT_BLOCKED_TO
 *                                                                says: the owner's email on staging, HOR-7874)
 *   node tools/online-mod.ts alerts test-email --reason "..."    one "Test: alerts reach you" through the server's
 *                                                                path, at once (`alerts` shows it). Staging's alone
 *   node tools/online-mod.ts invites                             the beta's invite codes (HOR-7814): each unused, used
 *                                                                (by which account, when) or revoked, newest first
 *   node tools/online-mod.ts invites new [--count N] [--out <file>] --reason "..."
 *                                                                N codes (1 by default, 100 at most, in one call), one a
 *                                                                tester: printed here alone, never in the log; with
 *                                                                --out, written to <file> instead, one code a line (a
 *                                                                new file, never one that's there)
 *   node tools/online-mod.ts invites revoke <code|number> --reason "..."
 *                                                                a code taken back: the account that used it can no
 *                                                                longer play online until it enters another
 *   node tools/online-mod.ts retire-old-jobs --builds <b1,b2,...> --reason "..." [--apply] [--limit N] [--keep <file>]
 *                                      [--share 0.02] [--pace <ms>] [--state <file>]
 *                                                                old builds' replay jobs that no longer matter taken off
 *                                                                the queue at a release (online/src/retire.ts; the
 *                                                                owner's 28 Nov): a dry run of the whole queue first, its
 *                                                                counts by build, kind, reason and keep-rule and a
 *                                                                sample; with --apply one account object at a time,
 *                                                                spaced, stopping where the server slows, resumable
 *                                                                (tools/online-retire.ts). --keep: a file of account
 *                                                                ids kept whole (the lead's watched accounts). Never
 *                                                                destructive: a retired job only leaves the queue
 *   node tools/online-mod.ts unretire --builds <b1,...> [--account <account> [--mode softcore|hardcore]] [--since <time>] --reason "..."
 *                                                                the way back: retired jobs asked again as they were,
 *                                                                one account's, or every account a retire-jobs line
 *                                                                names since --since (30 days back unset), paced
 * Options: --env staging|live, --base <url> (wrangler dev, with --key-from <.env name>), --actor <name> (the log's; by
 * default this Mac's user).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { oneLine, printable, printableJson } from './printable.ts';
import { applyPlan, CALL_MS, dryRun, planText, readKeep, readState, SLOW_MS, stateFile, unretireAll, writeState, type Health, type Post } from './online-retire.ts';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const SERVERS = { staging: 'https://api-staging.d2survivors.example', live: 'https://api.d2survivors.example' } as const;
const WRITES: Record<string, string> = {
  'hide-run': '/run/hide',
  'unhide-run': '/run/unhide',
  'hide-account': '/account/hide',
  'unhide-account': '/account/unhide',
  ban: '/account/ban',
  unban: '/account/unban',
  'reset-name': '/account/reset-name',
  'junk-loot': '/account/junk-loot',
  'junk-loot-off': '/account/junk-loot-off',
  republish: '/republish',
  'replay-again': '/replay-again',
  'settle-run': '/run/settle',
  'replay-run': '/run/replay-again',
  'free-locked': '/run/free-locked',
  'apply-held-run': '/run/apply-held',
  'drop-held-run': '/run/drop-held',
};

/** The command line, read: the command, its one argument, and the options. */
export function readArgs(argv: string[]) {
  const options: Record<string, string | true> = {};
  const words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) words.push(a);
    else if (a === '--apply') options.apply = true;
    else if (a === '--siege') options.siege = true;
    else if (a === '--past-refused') options['past-refused'] = true;
    else if (a === '--unplayable') options.unplayable = true;
    else if (a === '--leave-elsewhere') options['leave-elsewhere'] = true;
    else if (a === '--take-back') options['take-back'] = true;
    else if (a === '--unfiled') options.unfiled = true;
    else options[a.slice(2)] = argv[++i] ?? '';
  }
  return { command: words[0] ?? '', target: words[1] ?? null, value: words[2] ?? null, options };
}

/** A value of .env.deploy, from this checkout or the main one (a worktree has none of its own); never printed. */
function deployValue(name: string): string | undefined {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim();
  for (const dir of [ROOT, join(common, '..')]) {
    const file = join(dir, '.env.deploy');
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((text) => text.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  return undefined;
}

/** What a call sends: its method, path and body, for a command (null where the command isn't one). */
export function callFor(command: string, target: string | null, options: Record<string, string | true>, actor: string, value: string | null = null): { method: 'GET' | 'POST'; path: string; body?: Record<string, unknown> } | null {
  const reason = typeof options.reason === 'string' ? options.reason : undefined;
  if (command === 'log') return { method: 'GET', path: `/log?limit=${Number(options.limit) || 50}` };
  if (command === 'look') {
    const by = (['name', 'id', 'run'] as const).find((k) => typeof options[k] === 'string');
    return by ? { method: 'GET', path: `/account?${by}=${encodeURIComponent(options[by] as string)}` } : null;
  }
  if (command === 'run') {
    if (!target) return null;
    const named = (['account', 'mode'] as const).filter((k) => typeof options[k] === 'string').map((k) => `&${k}=${encodeURIComponent(options[k] as string)}`).join('');
    return { method: 'GET', path: `/run?run=${encodeURIComponent(target)}${named}` };
  }
  if (command === 'integrity') {
    const query: string[] = [];
    if (options.since !== undefined) {
      const since = sinceMs(options.since, Date.now());
      if (since === null) return null;
      query.push(`since=${since}`);
    }
    if (Number(options.days) > 0) query.push(`days=${Number(options.days)}`);
    if (Number(options.limit) > 0) query.push(`limit=${Number(options.limit)}`);
    return { method: 'GET', path: `/integrity${query.length ? `?${query.join('&')}` : ''}` };
  }
  if (command === 'unpressed') {
    const query: string[] = [];
    if (options.since !== undefined) {
      const since = sinceMs(options.since, Date.now());
      if (since === null) return null;
      query.push(`since=${since}`);
    }
    if (Number(options.days) > 0) query.push(`days=${Number(options.days)}`);
    if (Number(options.limit) > 0) query.push(`limit=${Number(options.limit)}`);
    return { method: 'GET', path: `/unpressed${query.length ? `?${query.join('&')}` : ''}` };
  }
  if (command === 'players') return { method: 'GET', path: '/players' };
  if (command === 'held') return { method: 'GET', path: '/held' };
  if (command === 'engines') return { method: 'GET', path: `/engines?days=${Number(options.days) > 0 ? Number(options.days) : 7}` };
  if (command === 'other-build') return { method: 'GET', path: '/other-build' };
  if (command === 'backups') return target ? { method: 'GET', path: `/backups?id=${encodeURIComponent(target)}` } : null;
  if (command === 'appeals') {
    const query = [options.unfiled === true ? 'unfiled' : '', Number(options.limit) > 0 ? `limit=${Number(options.limit)}` : ''].filter(Boolean);
    return { method: 'GET', path: `/appeals${query.length ? `?${query.join('&')}` : ''}` };
  }
  if (command === 'appeal-filed') {
    if (!target || !/^\d+$/.test(target) || !value) return null;
    return { method: 'POST', path: '/appeal/filed', body: { actor, reason, id: Number(target), issue: value } };
  }
  if (command === 'locked') return { method: 'GET', path: `/locked${Number(options.days) > 0 ? `?days=${Number(options.days)}` : ''}` };
  if (command === 'run-state') {
    if (!target) return null;
    const named = (['account', 'mode'] as const).filter((k) => typeof options[k] === 'string').map((k) => `&${k}=${encodeURIComponent(options[k] as string)}`).join('');
    return { method: 'GET', path: `/run/state?run=${encodeURIComponent(target)}${named}` };
  }
  if (command === 'repair-run') {
    // A dry run unless --apply: each field before and after.
    const set = typeof options.set === 'string' ? readSet(options.set) : null;
    if (!target || !set) return null;
    const owner = typeof options.account === 'string' ? { account: options.account, ...(typeof options.mode === 'string' && { mode: options.mode }) } : {};
    return { method: 'POST', path: '/run/repair', body: { actor, reason, run: target, ...owner, set, apply: options.apply === true } };
  }
  if (command === 'restore-hero') {
    // A dry run unless --apply: her level, tier, gear and items now and in the backup, and what refuses it.
    if (!target || (value !== 'softcore' && value !== 'hardcore') || typeof options.from !== 'string' || typeof options.hero !== 'string') return null;
    return { method: 'POST', path: '/account/restore-hero', body: { actor, reason, account: target, mode: value, hero: options.hero, from: options.from, apply: options.apply === true, leaveElsewhere: options['leave-elsewhere'] === true } };
  }
  if (command === 'restore-records') {
    // A dry run unless --apply: each lost win it would give back, and those it leaves with why.
    if (!target || (value !== 'softcore' && value !== 'hardcore')) return null;
    return { method: 'POST', path: '/account/restore-records', body: { actor, reason, account: target, mode: value, apply: options.apply === true, undo: options['take-back'] === true } };
  }
  if (command === 'restore-save') {
    // A dry run unless --apply: what the backup would change.
    if (!target || (value !== 'softcore' && value !== 'hardcore') || typeof options.from !== 'string') return null;
    return { method: 'POST', path: '/account/restore-save', body: { actor, reason, account: target, mode: value, from: options.from, apply: options.apply === true } };
  }
  if (command === 'board-reset') {
    // Undone: the reset made at --undo <at>.
    if (options.undo !== undefined) {
      const at = Number(options.undo);
      return Number.isSafeInteger(at) && at > 0 ? { method: 'POST', path: '/board-reset', body: { actor, reason, undo: at } } : null;
    }
    // The Siege's board on its own (HOR-8155): past --above, or the whole board without it.
    if (options.siege) {
      const above = options.above === undefined ? 0 : Number(options.above);
      if (!Number.isInteger(above) || above < 0) return null;
      return { method: 'POST', path: '/board-reset', body: { actor, reason, board: 'siege', above, apply: options.apply === true } };
    }
    // A dry run unless --apply: what starting the boards over past the tier would change.
    const above = Number(options.above);
    if (!Number.isInteger(above) || above < 1) return null;
    return { method: 'POST', path: '/board-reset', body: { actor, reason, above, apply: options.apply === true } };
  }
  // A dry run unless --apply: how many jobs go back to players' apps, by group (HOR-9128).
  if (command === 'players-back') return { method: 'POST', path: '/players-back', body: { actor, reason, apply: options.apply === true } };
  if (command === 'flagged') return { method: 'GET', path: `/flagged?limit=${Number(options.limit) || 50}${Number(options.days) > 0 ? `&days=${Number(options.days)}` : ''}` };
  if (command === 'players-most') {
    const most = target === 'default' ? null : Number(target);
    return most === null || (target !== null && Number.isInteger(most) && most >= 0) ? { method: 'POST', path: '/players-most', body: { actor, reason, most } } : null;
  }
  if (command === 'replays') {
    if (target === null) return { method: 'GET', path: '/replays' };
    const number = value === 'default' ? null : Number(value);
    return value !== null && (number === null || Number.isFinite(number)) ? { method: 'POST', path: '/replays', body: { actor, reason, dial: target, value: number } } : null;
  }
  if (command === 'alerts') {
    if (target === null) return { method: 'GET', path: '/alerts' };
    if (target === 'check') return { method: 'POST', path: '/alerts/check', body: { actor, reason } };
    if (target === 'test-email') return { method: 'POST', path: '/alerts/test-email', body: { actor, reason } };
    const number = value === 'default' ? null : Number(value);
    return value !== null && (number === null || Number.isFinite(number)) ? { method: 'POST', path: '/alerts', body: { actor, reason, dial: target, value: number } } : null;
  }
  if (command === 'shut' || command === 'open') return { method: 'POST', path: '/shut', body: { actor, reason, shut: command === 'shut' } };
  if (command === 'shut-line') {
    if (target === 'clear') return { method: 'POST', path: '/shut-line', body: { actor, reason: reason ?? 'cleared', line: null } };
    const { en, ko } = options;
    if (typeof en === 'string' && typeof ko === 'string') return { method: 'POST', path: '/shut-line', body: { actor, reason: reason ?? 'set', line: { en, ko } } };
    return target === null && en === undefined && ko === undefined ? { method: 'GET', path: '/shut' } : null;
  }
  if (command === 'update') {
    if (target === 'clear') return { method: 'POST', path: '/update', body: { actor, reason: reason ?? 'cleared', update: null } };
    if (target === null && options.in === undefined) return { method: 'GET', path: '/update' };
    const inMin = Number(options.in);
    const forMin = options.for === undefined ? 15 : Number(options.for);
    if (target !== null || !Number.isFinite(inMin) || inMin < 0 || !Number.isFinite(forMin) || forMin < 0) return null;
    const at = Date.now() + Math.round(inMin * 60_000);
    return { method: 'POST', path: '/update', body: { actor, reason, update: { at, back: at + Math.round(forMin * 60_000) } } };
  }
  if (command === 'invites') {
    if (target === null) return { method: 'GET', path: '/invites' };
    if (target === 'new') {
      const count = options.count === undefined ? 1 : Number(options.count);
      return value === null && Number.isInteger(count) && count >= 1 ? { method: 'POST', path: '/invites/new', body: { actor, reason, count } } : null;
    }
    if (target === 'revoke' && value !== null) return { method: 'POST', path: '/invites/revoke', body: { actor, reason, invite: value } };
    return null;
  }
  if (command === 'stuck') return { method: 'GET', path: `/stuck?minutes=${Number(options.minutes) > 0 ? Number(options.minutes) : 30}` };
  if (command === 'rechain') {
    if (!target || (options.mode !== 'softcore' && options.mode !== 'hardcore')) return null;
    if (options.apply === true) return { method: 'POST', path: '/chain/release', body: { actor, reason, account: target, mode: options.mode } };
    return { method: 'GET', path: `/chain/soft?id=${encodeURIComponent(target)}&mode=${options.mode}` };
  }
  if (command === 'redraft-release') {
    if (!target || (options.mode !== 'softcore' && options.mode !== 'hardcore')) return null;
    if (options.apply === true) return { method: 'POST', path: '/redraft/release', body: { actor, reason, account: target, mode: options.mode } };
    return { method: 'GET', path: `/redraft?id=${encodeURIComponent(target)}&mode=${options.mode}` };
  }
  if (command === 'waves') return options.apply ? { method: 'POST', path: '/waves/apply', body: { actor, reason } } : { method: 'GET', path: '/waves' };
  const path = WRITES[command];
  if (!path || !target) return null;
  const field = command.endsWith('-run') || command === 'free-locked' ? 'run' : 'account';
  // A run with no board row (a difficulty's) is found by its account and mode, named (moderation.ts runOwner).
  const owner = field === 'run' && typeof options.account === 'string' ? { account: options.account, ...(typeof options.mode === 'string' && { mode: options.mode }) } : {};
  // settle-run past a refused or unproven run in the account's chain only when told to (HOR-7772).
  const past = command === 'settle-run' && options['past-refused'] === true ? { pastChain: true } : {};
  // And one no replay plays only when told to, accepting what it claims unchecked (round 5b).
  const unplayable = command === 'settle-run' && options.unplayable === true ? { unplayable: true } : {};
  return { method: 'POST', path, body: { actor, reason, [field]: target, ...owner, ...past, ...unplayable } };
}

/** `--set`'s fields, `locked=0,replay=alive`, each name to its value as written; null where one isn't `name=value`. */
export function readSet(text: string): Record<string, string> | null {
  const set: Record<string, string> = {};
  for (const part of text.split(',')) {
    const m = /^\s*([a-z_]+)\s*=\s*([^=,\s]*)\s*$/i.exec(part);
    if (!m || m[1] in set) return null;
    set[m[1]] = m[2];
  }
  return Object.keys(set).length ? set : null;
}

/**
 * `repair-run`'s and `restore-hero`'s answers as lines to read: a repair's fields before -> after, a hero's level, tier,
 * gear and items now and in the backup, and what refuses it. Null for any other answer.
 */
export function repairText(command: string, body: Record<string, unknown>): string | null {
  const head = (applied: unknown) => (applied ? 'Done' : 'Dry run (nothing changed; --apply to do it)');
  // Every value as one line (HOR-9113): a save's item names and slots are a player's to write.
  const v = (x: unknown) => (x === null || x === undefined ? 'none' : typeof x === 'object' ? printableJson(x) : oneLine(x));
  if (command === 'repair-run') {
    const from = (body.from ?? {}) as Record<string, unknown>;
    const to = (body.to ?? {}) as Record<string, unknown>;
    return [`${head(body.applied)}: run ${v(body.run)} (${v(body.cls)})`, ...Object.keys(to).map((k) => `  ${oneLine(k)}: ${v(from[k])} -> ${v(to[k])}`)].join('\n');
  }
  if (command !== 'restore-hero') return null;
  const items = (body.items ?? {}) as { now?: number; backup?: number; lost?: { id: string; name: string }[]; back?: { id: string; name: string }[]; elsewhere?: { id: string; name: string; where: string }[] };
  const gear = (body.gear ?? {}) as { now?: Record<string, string>; backup?: Record<string, string> };
  const pair = (x: unknown) => {
    const p = (x ?? {}) as { now?: unknown; backup?: unknown };
    return `${v(p.now)} -> ${v(p.backup)}`;
  };
  const slots = [...new Set([...Object.keys(gear.now ?? {}), ...Object.keys(gear.backup ?? {})])].sort();
  const from = (body.from ?? {}) as { day?: unknown };
  const blockers = (body.blockers ?? []) as { error: string; message: string }[];
  const list = (label: string, rows: { id: string; name: string; where?: string }[] | undefined) => (rows?.length ? [`  ${label} (${rows.length}): ${rows.map((r) => `${v(r.name)} ${v(r.id)}${r.where ? ` in ${v(r.where)}` : ''}`).join('; ')}`] : []);
  return [
    `${head(body.applied)}: the ${v(body.hero)} put back from ${v(from.day)}, every other hero and what they share as they stand`,
    `  level: ${pair(body.level)}`,
    `  tier: ${pair(body.tier)}`,
    `  difficulty open: ${pair(body.unlocked)}`,
    ...slots.map((slot) => `  ${v(slot)}: ${v(gear.now?.[slot] ?? '-')} -> ${v(gear.backup?.[slot] ?? '-')}`),
    `  items on her: ${v(items.now)} -> ${v(items.backup)}`,
    ...list('back', items.back),
    ...list('lost (on her now, nowhere in the backup)', items.lost),
    ...list('elsewhere (left where they are)', items.elsewhere),
    `  her fields that change: ${((body.changed ?? []) as string[]).map(v).join(', ') || 'none'}`,
    `  untouched: gold ${v((body.shared as { gold?: unknown } | undefined)?.gold)}, the essences, the shared tabs, ${((body.others ?? []) as string[]).map(v).join(', ') || 'no other hero'}`,
    ...(blockers.length ? ['Refused as it stands:', ...blockers.map((b) => `  ${v(b.error)}: ${v(b.message)}`)] : []),
    ...(body.undo ? [`Undo: restore-hero ${v(body.hero)} --from ${v(body.undo)} (or restore-save --from ${v(body.undo)})`] : []),
  ].join('\n');
}

/** `--since`'s time, ms: back from `now` (`24h`, `3d`, `90m`), or a date or time Date reads (`2026-11-24`); null for neither. */
export function sinceMs(value: string | true, now: number): number | null {
  if (typeof value !== 'string') return null;
  const back = /^(\d+(?:\.\d+)?)([mhd])$/.exec(value.trim());
  if (back) return Math.round(now - Number(back[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[back[2] as 'm' | 'h' | 'd']);
  const at = /^\d{4}-\d{2}-\d{2}/.test(value.trim()) ? Date.parse(value.trim()) : NaN;
  return Number.isFinite(at) && at > 0 ? at : null;
}

interface InviteRow {
  n: number;
  code: string;
  state: 'unused' | 'used' | 'revoked';
  made: number;
  reason: string;
  usedBy: { account: string; name: string | null } | null;
  usedAt: number | null;
  revoked: number | null;
}

/** A time as the owner reads it: `2026-11-12 22:40 UTC`. */
const utc = (ms: number) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/**
 * The invites commands' answers as lines to read (HOR-7814): the codes made, one a line, to hand out; the list, each code
 * with its state and who used it; a revoke, what it took back. Null for any other answer (printed as JSON).
 */
export function invitesText(command: string, target: string | null, body: Record<string, unknown>): string | null {
  if (command !== 'invites') return null;
  const off = body.on === false ? ['', 'Note: the gate is off on this server (INVITES isn\'t "on"): every account plays without a code.'] : [];
  if (target === 'new') {
    const made = (body.made ?? []) as { n: number; code: string }[];
    return [`${made.length} new code${made.length === 1 ? '' : 's'}, one per tester:`, ...made.map((m) => `  #${m.n}  ${m.code}`), ...off].join('\n');
  }
  if (target === 'revoke') {
    const usedBy = body.usedBy as InviteRow['usedBy'];
    if (body.was === 'revoked') return `#${body.n} was revoked already: nothing changed.`;
    return `#${body.n} revoked.${usedBy ? ` ${usedBy.name ?? '(no name)'} (${usedBy.account}) can no longer play online until it enters another code.` : ' Nobody had used it.'}`;
  }
  const rows = (body.invites ?? []) as InviteRow[];
  const lines = rows.map((r) => {
    const who = r.usedBy ? `${r.usedBy.name ?? '(no name)'} (${r.usedBy.account})` : '';
    const state = r.state === 'used' ? `used by ${who}, ${utc(r.usedAt!)}` : r.state === 'revoked' ? `revoked ${utc(r.revoked!)}${who ? `, was ${who}'s` : ''}` : 'unused';
    return `  #${r.n}  ${r.code}  ${state}   (made ${utc(r.made)}: ${r.reason})`;
  });
  return [`${body.unused} unused, ${body.used} used, ${body.revoked} revoked`, ...lines, ...off].join('\n');
}

/**
 * `integrity`'s answer as lines to read: each account with a noted run, the latest first, its name and state, how many
 * such runs, its latest one's time, mode and run, and what that note said. Null for any other answer.
 */
export function integrityText(command: string, body: Record<string, unknown>): string | null {
  if (command !== 'integrity') return null;
  const rows = (body.accounts ?? []) as { account: string; name: string | null; state: string | null; runs: number; last: number; run: string; mode: string; note: unknown }[];
  const said = (note: unknown) => {
    const n = note as { asar?: unknown; page?: unknown } | null;
    if (!n || typeof n !== 'object') return String(note);
    const parts = [n.asar === 'patched' ? 'app.asar patched' : null, Array.isArray(n.page) && n.page.length ? `page: ${n.page.join(', ')}` : null].filter(Boolean);
    return parts.join('; ') || JSON.stringify(n);
  };
  const head = `${rows.length} account${rows.length === 1 ? '' : 's'} with runs noted since ${utc(Number(body.since))} (a signal to read: nothing acts on it by itself)`;
  const lines = rows.map((r) => `  ${r.name ?? '(no name)'} (${r.account}, ${r.state ?? '?'}): ${r.runs} run${r.runs === 1 ? '' : 's'}, latest ${utc(r.last)} ${r.mode} ${r.run}: ${said(r.note)}`);
  return [head, ...lines].join('\n');
}

/**
 * `locked`'s answer as lines to read (HOR-9443): each Hardcore hero locked now, the longest waiting first: her name and
 * account, class, run, how her run ended, whether her tail came (`no tail yet`: nothing the server can replay; `tail
 * replaying`: asked at the queue's head), how long she has waited and when LAY TO REST opens. Null for any other answer.
 */
export function lockedText(command: string, body: Record<string, unknown>): string | null {
  if (command !== 'locked') return null;
  const rows = (body.heroes ?? []) as { account: string; name: string | null; mode: string; cls: string; run: string; reason: string | null; replay: string | null; lockedSince: number; restAt: number; minutes: number }[];
  const waited = (m: number) => (m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} days`);
  const head = `${rows.length} Hardcore hero${rows.length === 1 ? '' : 'es'} locked now (from ${body.lines} lock lines of the last ${body.days} days, ${body.accounts} accounts; ${body.freed} freed since${Number(body.unread) ? `; ${body.unread} accounts unread` : ''}${Number(body.accounts) > Number(body.asked) ? `; only ${body.asked} asked` : ''}${body.truncated ? '; TRUNCATED: older lines left out, try fewer --days' : ''})`;
  const lines = rows.map(
    (r) => `  ${r.name ?? '(no name)'} (${r.account}) ${r.cls} ${r.run}: ended ${r.reason ?? '?'}, ${r.replay === 'waiting' ? 'no tail yet' : r.replay === 'tail' ? 'tail replaying' : (r.replay ?? '?')}, waiting ${waited(r.minutes)} since ${utc(r.lockedSince)}, LAY TO REST from ${utc(r.restAt)}`,
  );
  return [head, ...lines].join('\n');
}

/**
 * `unpressed`'s answer as lines to read (HOR-8849): each account whose runs showed an outside script, the latest first,
 * its name and state, and each run: its time, mode, id, sign and the server's reason (its act, kinds and first frames,
 * or the presses made with the world running).
 * Null for any other answer.
 */
export function unpressedText(command: string, body: Record<string, unknown>): string | null {
  if (command !== 'unpressed') return null;
  const rows = (body.accounts ?? []) as { account: string; name: string | null; state: string | null; last: number; runs: { run: string; action?: string; mode: string; at: number; reason: string }[] }[];
  const runs = rows.reduce((n, r) => n + r.runs.length, 0);
  const head = `${rows.length} account${rows.length === 1 ? '' : 's'} with ${runs} run${runs === 1 ? '' : 's'} showing an outside script since ${utc(Number(body.since))} (a note: nothing acts on it by itself)`;
  const lines = rows.flatMap((r) => [
    `  ${r.name ?? '(no name)'} (${r.account}, ${r.state ?? '?'}): ${r.runs.length} run${r.runs.length === 1 ? '' : 's'}, latest ${utc(r.last)}`,
    ...r.runs.map((x) => `    ${utc(x.at)} ${x.mode} ${x.run} [${oneLine(x.action ?? 'unpressed')}]: ${oneLine(x.reason)}`),
  ]);
  return [head, ...lines].join('\n');
}

/** A back-scan page's runs (moderation.ts unpressedScan) as lines: time, account, mode, run and what it saved, from where. */
export const scanLines = (found: { account: string; mode: string; run: string; ended: number; note: string }[]) => found.map((f) => `  ${utc(f.ended)} ${f.account} ${f.mode} ${f.run}: ${oneLine(f.note)}`);

/**
 * `unpressed-scan` (HOR-8849): the back-scan's pages asked in turn, `wait` between calls, each page's finds printed as
 * they come, then the totals. Read-only on the server. An answer that isn't 200 stops it, saying where to start again.
 */
export async function* unpressedScanPages(
  first: string,
  ask: (path: string) => Promise<{ status: number; text: string; body: Record<string, any> | null }>,
  wait: () => Promise<unknown>,
): AsyncGenerator<{ text: string; err?: boolean }> {
  let path: string | null = first;
  let scanned = 0;
  let archived = 0;
  const accounts = new Set<string>();
  let runs = 0;
  let since = 0;
  while (path) {
    const answer = await ask(path);
    if (!answer.body) {
      yield { text: `${answer.status} ${oneLine(answer.text.slice(0, 300))}: stopped at ${path} (ask that page again to go on).`, err: true };
      return;
    }
    const page = answer.body as { since: number; scanned: number; archived: number; found: { account: string; mode: string; run: string; ended: number; note: string }[]; next: string | null };
    since = page.since;
    scanned += page.scanned;
    archived += page.archived;
    runs += page.found.length;
    for (const f of page.found) accounts.add(f.account);
    for (const line of scanLines(page.found)) yield { text: line };
    path = page.next ? `${first.split('&after=')[0]}&after=${encodeURIComponent(page.next)}` : null;
    if (path) await wait();
  }
  yield { text: `Scanned ${scanned} runs ended since ${utc(since)} (${archived} with an archive in R2; a proven run's is gone): ${runs} run${runs === 1 ? '' : 's'} of ${accounts.size} account${accounts.size === 1 ? '' : 's'} showed an outside script. Nothing was written.` };
}

/** `unpressed-scan`'s first page's path, or null where --since doesn't read. */
export function unpressedScanPath(options: Record<string, string | true>, now: number): string | null {
  const query: string[] = [];
  if (options.since !== undefined) {
    const since = sinceMs(options.since, now);
    if (since === null) return null;
    query.push(`since=${since}`);
  } else query.push(`days=${Number(options.days) > 0 ? Number(options.days) : 7}`);
  query.push(`limit=${Number(options.limit) > 0 ? Math.min(25, Number(options.limit)) : 25}`);
  return `/unpressed/scan?${query.join('&')}`;
}

/** `unpressed-scan` from the terminal: its key, its pages paced (--gap ms, 2000 unset, 1000 at least). */
async function unpressedScanMain(options: Record<string, string | true>, env: 'staging' | 'live') {
  const first = unpressedScanPath(options, Date.now());
  const gap = options.gap === undefined ? 2000 : Number(options.gap);
  if (!first || !Number.isFinite(gap) || gap < 1000) {
    console.error('--since is a date or time (2026-12-02), or back from now (24h, 3d); --gap is 1000 ms or more (admin calls stay spaced).');
    process.exit(2);
  }
  const keyName = typeof options['key-from'] === 'string' ? options['key-from'] : `ONLINE_${env.toUpperCase()}_ADMIN_KEY`;
  const key = deployValue(keyName);
  if (!key) {
    console.error(`No ${keyName} in .env.deploy: the same as ADMIN_KEY in the server's env file on the box (deploy/selfhost.md).`);
    process.exit(2);
  }
  const base = typeof options.base === 'string' ? options.base.replace(/\/$/, '') : SERVERS[env];
  const ask = async (path: string) => {
    const response = await fetch(`${base}/v1/admin${path}`, { headers: { authorization: `Bearer ${key}` } });
    const text = await response.text();
    return { status: response.status, text, body: response.ok ? (JSON.parse(text) as Record<string, any>) : null };
  };
  for await (const line of unpressedScanPages(first, ask, () => new Promise((done) => setTimeout(done, gap)))) {
    (line.err ? console.error : console.log)(printable(line.text));
    if (line.err) process.exitCode = 1;
  }
}

/** `board-reset`'s answer as lines to read: the rows it takes off by mode and tier band, by proof, and the heroes it moves. */
export function boardResetText(command: string, body: Record<string, unknown>): string | null {
  if (command !== 'board-reset') return null;
  // The Siege's (HOR-8155): its runs by mode and proof; no hero moves.
  if (body.board === 'siege') {
    const siege = body.runs as { total: number; byMode: Record<string, number>; byProof: Record<string, number> };
    const above = Number(body.above);
    return [
      `${body.apply ? 'Done' : 'Dry run (nothing changed; --apply to do it)'}: The Siege's board${above ? ` past tier ${above}` : ', all of it'}, as of ${utc(Number(body.at))}.`,
      `${siege.total} runs ${body.apply ? 'archived and taken off' : 'to archive and take off'} its board:`,
      ...Object.entries(siege.byMode).map(([mode, n]) => `  ${mode}: ${n}`),
      `  by proof: ${Object.entries(siege.byProof).map(([p, n]) => `${p} ${n}`).join(', ') || 'none'}`,
    ].join('\n');
  }
  const machine = `BOARD RESET ${JSON.stringify({ apply: body.apply ?? false, undone: body.undone ?? false, at: body.at, above: body.above, runs: (body.runs as { total?: number } | undefined)?.total ?? body.runs, heroes: Array.isArray(body.heroes) ? body.heroes.length : body.heroes })}`;
  if (body.undone) return [`Undone: the reset of ${utc(Number(body.at))} past tier ${body.above}: ${body.runs} clears back on the boards, ${body.heroes} Hardcore heroes' deepest given back.`, machine].join('\n');
  const runs = body.runs as { total: number; byMode: Record<string, Record<string, number>>; byProof: Record<string, number> };
  const heroes = (body.heroes ?? []) as { player: string; class: string; life: number; deep: number; run: string | null; toDeep: number; toRun: string | null }[];
  const band = (b: string) => Number(b.split(/[-+]/)[0]);
  return [
    `${body.apply ? 'Done' : 'Dry run (nothing changed; --apply to do it)'}: the boards past tier ${body.above}, as of ${utc(Number(body.at))}.`,
    `${runs.total} clears ${body.apply ? 'archived and taken off' : 'to archive and take off'} the boards:`,
    ...Object.entries(runs.byMode).flatMap(([mode, bands]) => [`  ${mode}:`, ...Object.entries(bands).sort((a, b) => band(a[0]) - band(b[0])).map(([b, n]) => `    tiers ${b}: ${n}`)]),
    `  by proof: ${Object.entries(runs.byProof).map(([p, n]) => `${p} ${n}`).join(', ') || 'none'}`,
    `${heroes.length} Hardcore heroes whose deepest tier ${body.apply ? 'moved' : 'moves'}:`,
    ...heroes.map((h) => `  ${h.player} ${h.class} (life ${h.life}): ${h.deep} -> ${h.toDeep}, latest clear ${h.run ?? 'none'} -> ${h.toRun ?? 'none'}`),
    machine,
  ].join('\n');
}

/**
 * A refused settle-run as lines to read (HOR-8035): the server's why and what to do (`refused: ... settle-run <the place
 * behind it> --past-refused`, `already proven: ...`, `not found: ...`), never as done. Null for any other answer.
 */
export function settleRefusedText(command: string, target: string | null, status: number, text: string): string | null {
  if (command !== 'settle-run' || (status >= 200 && status < 300)) return null;
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // Not the server's JSON (a proxy's page): its status and first words below.
  }
  const why = typeof body.message === 'string' ? body.message : text.slice(0, 500);
  return `settle-run ${target ?? ''} NOT settled (${status}${typeof body.error === 'string' ? ` ${body.error}` : ''}): ${why}\nNothing changed and nothing was logged.`;
}

/** The codes made, as `--out` writes them: one a line, to hand out. */
export const inviteFileText = (made: { code: string }[]) => made.map((m) => `${m.code}\n`).join('');

/**
 * `invites new --out <file>`: where the codes go, checked before any is made: a new file in a folder that's there, never
 * one already there (an earlier list lost). Null where the command writes no file; an error's words otherwise.
 */
export function inviteOut(command: string, target: string | null, options: Record<string, string | true>): { path: string } | { error: string } | null {
  if (command !== 'invites' || target !== 'new' || options.out === undefined) return null;
  if (typeof options.out !== 'string' || !options.out) return { error: '--out takes a file to write the codes to.' };
  const path = resolve(options.out);
  if (existsSync(path)) return { error: `${path} is there already: name a new file, so no list of codes is lost.` };
  if (!existsSync(resolve(path, '..'))) return { error: `No folder ${resolve(path, '..')} to write ${path} in.` };
  return { path };
}

async function main() {
  const { command, target, value, options } = readArgs(process.argv.slice(2));
  const env = options.env === 'live' ? 'live' : 'staging';
  const actor = typeof options.actor === 'string' ? options.actor : userInfo().username;
  if (command === 'retire-old-jobs' || command === 'unretire') return retireMain(command, options, env, actor);
  if (command === 'rechain-all') return rechainAll(options, env, actor);
  if (command === 'redraft-release-all') return redraftAll(options, env, actor);
  if (command === 'unpressed-scan') return unpressedScanMain(options, env);
  const call = callFor(command, target, options, actor, value);
  if (!call) {
    console.error(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^\/\*\*|^ \* ?/gm, ''));
    process.exit(2);
  }
  if (call.body && !call.body.reason) {
    console.error('Every change takes --reason "...": it goes in the log.');
    process.exit(2);
  }
  const out = inviteOut(command, target, options);
  if (out && 'error' in out) {
    console.error(out.error);
    process.exit(2);
  }
  const keyName = typeof options['key-from'] === 'string' ? options['key-from'] : `ONLINE_${env.toUpperCase()}_ADMIN_KEY`;
  const key = deployValue(keyName);
  if (!key) {
    console.error(`No ${keyName} in .env.deploy: the same as ADMIN_KEY in the server's env file on the box (deploy/selfhost.md).`);
    process.exit(2);
  }
  if (env === 'live' && call.method === 'POST') {
    if (!process.stdin.isTTY) throw new Error("Live's moderation changes are made from a person's terminal only.");
    // deploy/live-release.sh's dials (--dials): "live" typed once at its start, at this same terminal (D2S_LIVE_CONFIRMED).
    if (process.env.D2S_LIVE_CONFIRMED === 'live') console.log(`${command} ${target ?? ''} ${value ?? ''} on LIVE: "live" was typed at deploy/live-release.sh's start`);
    else {
      const reader = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await reader.question(`${command} ${target ?? ''} ${value ?? ''} on LIVE. Type "live": `);
      reader.close();
      if (answer.trim() !== 'live') throw new Error('Stopped.');
    }
  }
  const base = typeof options.base === 'string' ? options.base.replace(/\/$/, '') : SERVERS[env];
  const response = await fetch(`${base}/v1/admin${call.path}`, {
    method: call.method,
    headers: { authorization: `Bearer ${key}`, ...(call.body && { 'content-type': 'application/json' }) },
    ...(call.body && { body: JSON.stringify(call.body) }),
  });
  const text = await response.text();
  const read = response.ok ? (JSON.parse(text) as Record<string, unknown>) : null;
  if (read && out) {
    // The codes to the file alone (HOR-7814), owner-only; printed instead only where the file can't be written.
    const made = (read.made ?? []) as { n: number; code: string }[];
    try {
      writeFileSync(out.path, inviteFileText(made), { flag: 'wx', mode: 0o600 });
      console.log(`${made.length} new code${made.length === 1 ? '' : 's'} (#${made[0]?.n} to #${made.at(-1)?.n}) written to ${out.path}, one a line.${read.on === false ? '\nNote: the gate is off on this server (INVITES isn\'t "on"): every account plays without a code.' : ''}`);
      return;
    } catch (error) {
      console.error(`${out.path} couldn't be written (${error instanceof Error ? error.message : String(error)}): the codes, here instead:`);
    }
  }
  const shown = answerShown(command, target, response.status, text);
  (shown.stream === 'err' ? console.error : console.log)(shown.text);
  process.exitCode = shown.exit;
}

/** "live" typed at a person's terminal before a change on live (as every live POST here asks it). */
async function liveTyped(what: string) {
  if (!process.stdin.isTTY) throw new Error("Live's moderation changes are made from a person's terminal only.");
  if (process.env.D2S_LIVE_CONFIRMED === 'live') return console.log(`${what} on LIVE: "live" was typed at deploy/live-release.sh's start`);
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await reader.question(`${what} on LIVE. Type "live": `);
  reader.close();
  if (answer.trim() !== 'live') throw new Error('Stopped.');
}

/**
 * `retire-old-jobs` and `unretire` (tools/online-retire.ts): many calls, paced, the server's health read before each.
 * The dry run changes nothing and asks nothing typed; --apply and unretire ask "live" typed once, on live.
 */
async function retireMain(command: string, options: Record<string, string | true>, env: 'staging' | 'live', actor: string) {
  const reason = typeof options.reason === 'string' ? options.reason : '';
  const builds = typeof options.builds === 'string' ? options.builds.split(',').map((b) => b.trim()).filter(Boolean) : [];
  if (!reason || (command === 'retire-old-jobs' && !builds.length)) {
    console.error(`${command} takes --builds <b1,b2,...> and --reason "..." (it goes in the log): node tools/online-mod.ts with no command lists every option.`);
    process.exit(2);
  }
  const keyName = typeof options['key-from'] === 'string' ? options['key-from'] : `ONLINE_${env.toUpperCase()}_ADMIN_KEY`;
  const key = deployValue(keyName);
  if (!key) {
    console.error(`No ${keyName} in .env.deploy: the same as ADMIN_KEY in the server's env file on the box (deploy/selfhost.md).`);
    process.exit(2);
  }
  const base = typeof options.base === 'string' ? options.base.replace(/\/$/, '') : SERVERS[env];
  const post: Post = async (path, body, ms) => {
    const started = Date.now();
    try {
      const response = await fetch(`${base}/v1/admin${path}`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ actor, ...body }), signal: AbortSignal.timeout(ms) });
      const text = await response.text();
      let read: Record<string, any>;
      try {
        read = JSON.parse(text) as Record<string, any>;
      } catch {
        read = { text: text.slice(0, 200) };
      }
      return { status: response.status, body: read, ms: Date.now() - started };
    } catch (error) {
      if ((error as Error).name === 'TimeoutError') return null;
      throw error;
    }
  };
  const health: Health = async () => {
    const started = Date.now();
    try {
      const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(SLOW_MS * 3) });
      return { ok: response.ok, ms: Date.now() - started };
    } catch {
      return { ok: false, ms: Date.now() - started };
    }
  };
  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  const pace = options.pace === undefined ? undefined : Number(options.pace);
  if (command === 'unretire') {
    const account = typeof options.account === 'string' ? options.account : null;
    if (env === 'live') await liveTyped(`unretire ${account ?? 'every retired account'}${builds.length ? ` (${builds.join(', ')})` : ''}`);
    if (account) {
      const answer = await post('/replays/unretire', { reason, account, ...(typeof options.mode === 'string' && { mode: options.mode }), ...(builds.length && { builds }) }, CALL_MS);
      console.log(answer ? `${answer.status} ${printableJson(answer.body, 2)}` : `no answer in ${CALL_MS / 1000} s: not sent again (asking again is safe)`);
      process.exitCode = answer?.status === 200 ? 0 : 1;
      return;
    }
    const since = options.since === undefined ? Date.now() - 30 * 86_400_000 : sinceMs(options.since, Date.now());
    if (since === null) throw new Error('--since is a date or time (2026-11-28), or back from now (24h, 3d).');
    const done = await unretireAll(post, health, sleep, { builds: builds.length ? builds : null, reason, since, paceMs: pace }, console.log);
    console.log(`${done.asked} account objects asked, ${done.jobs} jobs asked again${done.stopped ? `. STOPPED: ${done.stopped}` : '.'}`);
    process.exitCode = done.stopped ? 1 : 0;
    return;
  }
  const keep = readKeep(typeof options.keep === 'string' ? options.keep : undefined);
  const share = options.share === undefined ? undefined : Number(options.share);
  const ask = { builds, reason, keep, ...(share !== undefined && { share }) };
  console.log(`The dry run on ${env.toUpperCase()}: the queue's jobs on ${builds.join(', ')}${keep.length ? `, ${keep.length} accounts kept whole` : ''} (nothing changes)...`);
  const plan = await dryRun(post, health, sleep, ask, console.log);
  for (const line of planText(plan, builds)) console.log(line);
  if (!options.apply) return console.log('Dry run: nothing changed. --apply retires them, one account object at a time.');
  const path = stateFile(env, builds, typeof options.state === 'string' ? options.state : undefined);
  const state = readState(path, env, builds);
  const left = plan.objects.filter((o) => !state.done[`${o.account}:${o.mode}`]).length;
  if (env === 'live') await liveTyped(`retire-old-jobs: ${left} account objects (${plan.byRule.retire ?? 0} jobs at most)`);
  console.log(`Applying: ${left} account objects left of ${plan.objects.length} (state ${path}).`);
  const limit = options.limit === undefined ? undefined : Number(options.limit);
  const done = await applyPlan(post, health, sleep, plan, { ...ask, ...(limit !== undefined && Number.isInteger(limit) && limit > 0 && { limit }), paceMs: pace }, state, (s) => writeState(path, s), console.log);
  console.log(`${done.asked} account objects asked, ${done.retired} jobs retired${done.stopped ? `. STOPPED: ${done.stopped}` : '. Done.'}`);
  process.exitCode = done.stopped ? 1 : 0;
}

/**
 * `rechain-all` (HOR-9072): every account and mode with a place "being checked" that ended over `--hours` ago (24 unset),
 * listed by one read of the boards' proof index, then each asked in turn, `--gap` ms apart (3 s unset): a dry run, or
 * with --apply each one's pass ("live" typed once, on live). An answer that isn't 200 is listed and the pass goes on to
 * the next; the exit code is 1 if any was.
 */
async function rechainAll(options: Record<string, string | true>, env: 'staging' | 'live', actor: string) {
  const reason = typeof options.reason === 'string' ? options.reason : '';
  const apply = options.apply === true;
  if (apply && !reason) {
    console.error('rechain-all --apply takes --reason "..." (it goes in the log).');
    process.exit(2);
  }
  const hours = options.hours === undefined ? 24 : Number(options.hours);
  const gap = options.gap === undefined ? 3000 : Number(options.gap);
  if (!Number.isFinite(hours) || hours < 0 || !Number.isFinite(gap) || gap < 1000) {
    console.error('--hours is 0 or more; --gap is 1000 ms or more (admin calls stay spaced).');
    process.exit(2);
  }
  const keyName = typeof options['key-from'] === 'string' ? options['key-from'] : `ONLINE_${env.toUpperCase()}_ADMIN_KEY`;
  const key = deployValue(keyName);
  if (!key) {
    console.error(`No ${keyName} in .env.deploy: the same as ADMIN_KEY in the server's env file on the box (deploy/selfhost.md).`);
    process.exit(2);
  }
  const base = typeof options.base === 'string' ? options.base.replace(/\/$/, '') : SERVERS[env];
  const ask = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>): Promise<Asked> => {
    const response = await fetch(`${base}/v1/admin${path}`, { method, headers: { authorization: `Bearer ${key}`, ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    const text = await response.text();
    return { status: response.status, text, body: response.ok ? (JSON.parse(text) as Record<string, any>) : null };
  };
  const listed = await ask('GET', `/stuck/accounts?hours=${hours}`);
  if (!listed.body) throw new Error(`The list: ${listed.status} ${listed.text.slice(0, 300)}`);
  const rows = (listed.body.accounts ?? []) as { account: string; mode: string; places: number }[];
  console.log(`${rows.length} account-modes with places being checked for over ${hours} h (${rows.reduce((n, r) => n + r.places, 0)} places), on ${env.toUpperCase()}.`);
  if (!rows.length) return;
  if (apply && env === 'live') await liveTyped(`rechain-all --apply: ${rows.length} account-modes`);
  const out = rechainEach(rows, { apply, actor, reason }, ask, () => new Promise((done) => setTimeout(done, gap)));
  for await (const line of out) (line.err ? console.error : console.log)(printable(line.text));
}

/**
 * `redraft-release-all` (HOR-9399): every account and mode the replays flagged `unplayable` (a start's re-draft), listed by
 * one read of the moderation log's actor index, each asked in turn `--gap` ms apart (3 s unset): a dry run, or with
 * --apply each one's pass ("live" typed once, on live). An answer that isn't 200 is listed and the pass goes on; the exit
 * code is then 1.
 */
async function redraftAll(options: Record<string, string | true>, env: 'staging' | 'live', actor: string) {
  const reason = typeof options.reason === 'string' ? options.reason : '';
  const apply = options.apply === true;
  if (apply && !reason) {
    console.error('redraft-release-all --apply takes --reason "..." (it goes in the log).');
    process.exit(2);
  }
  const gap = options.gap === undefined ? 3000 : Number(options.gap);
  if (!Number.isFinite(gap) || gap < 1000) {
    console.error('--gap is 1000 ms or more (admin calls stay spaced).');
    process.exit(2);
  }
  const keyName = typeof options['key-from'] === 'string' ? options['key-from'] : `ONLINE_${env.toUpperCase()}_ADMIN_KEY`;
  const key = deployValue(keyName);
  if (!key) {
    console.error(`No ${keyName} in .env.deploy: the same as ADMIN_KEY in the server's env file on the box (deploy/selfhost.md).`);
    process.exit(2);
  }
  const base = typeof options.base === 'string' ? options.base.replace(/\/$/, '') : SERVERS[env];
  const ask = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>): Promise<Asked> => {
    const response = await fetch(`${base}/v1/admin${path}`, { method, headers: { authorization: `Bearer ${key}`, ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    const text = await response.text();
    return { status: response.status, text, body: response.ok ? (JSON.parse(text) as Record<string, any>) : null };
  };
  const listed = await ask('GET', '/redraft/accounts');
  if (!listed.body) throw new Error(`The list: ${listed.status} ${listed.text.slice(0, 300)}`);
  const rows = (listed.body.accounts ?? []) as { account: string; mode: string; runs: number }[];
  console.log(`${rows.length} account-modes the replays flagged for a re-draft (${rows.reduce((n, r) => n + r.runs, 0)} runs), on ${env.toUpperCase()}.`);
  if (!rows.length) return;
  if (apply && env === 'live') await liveTyped(`redraft-release-all --apply: ${rows.length} account-modes`);
  const out = redraftEach(rows, { apply, actor, reason }, ask, () => new Promise((done) => setTimeout(done, gap)));
  for await (const line of out) (line.err ? console.error : console.log)(printable(line.text));
}

/** What `redraft-release` answers (online/src/moderation.ts redraftPass). */
export interface RedraftAnswer {
  account: string;
  mode: string;
  applied: boolean;
  jobs: number;
  runs: number;
  checking: number;
  accepted: number;
  otherPlaces: number;
  before: number;
  after: number;
  passed: number;
  hard: number;
  unread: number;
  laterDone: number;
  due: number;
  shut: boolean;
}

/** One account and mode's re-draft pass as a line. */
export const redraftLine = (r: RedraftAnswer) =>
  `${r.account} ${r.mode}: ${r.jobs} re-draft job${r.jobs === 1 ? '' : 's'} on ${r.runs} run${r.runs === 1 ? '' : 's'} (${r.before} started before 12 Dec, ${r.after} after); places holding them: ${r.checking} being checked, ${r.accepted} on the board before their replay${r.otherPlaces ? `, ${r.otherPlaces} other` : ''}; reads kept: ${r.passed} passed, ${r.hard} hard, ${r.unread} not read yet${r.laterDone ? `; ${r.laterDone} kept read(s) on a run with a job done since (forgotten on --apply)` : ''}${r.due ? `; ${r.due} release(s) already waiting` : ''}${r.shut ? '; the account is hidden or banned: nothing released (run redraft-release again once it is shown)' : r.applied ? '; released (settling now, a few a call, the alarm the rest)' : ''}`;

/**
 * `redraft-release-all`'s pass over its list (HOR-9399), each account-mode asked in turn, `wait` between calls: each one's
 * line, then the totals. An answer that isn't 200, or a call that throws, is a line on stderr and the pass goes on.
 */
export async function* redraftEach(
  rows: { account: string; mode: string }[],
  { apply, actor, reason }: { apply: boolean; actor: string; reason: string },
  ask: (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => Promise<Asked>,
  wait: () => Promise<unknown>,
): AsyncGenerator<{ text: string; err?: true }> {
  const total = { jobs: 0, checking: 0, accepted: 0, hard: 0, laterDone: 0 };
  const failed: string[] = [];
  for (const [i, row] of rows.entries()) {
    if (i > 0) await wait();
    const answer = await (apply
      ? ask('POST', '/redraft/release', { actor, reason, account: row.account, mode: row.mode })
      : ask('GET', `/redraft?id=${encodeURIComponent(row.account)}&mode=${row.mode}`)
    ).catch((error: unknown): Asked => ({ status: 0, text: error instanceof Error ? error.message : String(error), body: null }));
    if (!answer.body) {
      yield { text: `  ${i + 1}/${rows.length} ${row.account} ${row.mode}: ${answer.status} ${oneLine(answer.text.slice(0, 300))}. Skipped; the pass goes on.`, err: true };
      failed.push(`${row.account} ${row.mode}`);
      process.exitCode = 1;
      continue;
    }
    const r = answer.body as unknown as RedraftAnswer;
    total.jobs += r.jobs;
    total.checking += r.checking;
    total.accepted += r.accepted;
    total.hard += r.hard;
    total.laterDone += r.laterDone;
    yield { text: `  ${i + 1}/${rows.length} ${redraftLine(r)}` };
  }
  yield { text: `${apply ? 'Done' : 'Dry run (nothing changed; --apply to do it)'}: ${total.jobs} re-draft jobs; places holding them: ${total.checking} being checked, ${total.accepted} on the board before their replay; ${total.hard} runs kept as read hard${total.laterDone ? `; ${total.laterDone} kept reads on a run with a job done since (forgotten on --apply)` : ''}.` };
  if (failed.length) yield { text: `${failed.length} account-modes answered with an error, skipped (run redraft-release on each again): ${failed.join(', ')}.`, err: true };
}

/** An admin call's answer as `rechainEach` reads it: its body when it was 200, else null. */
type Asked = { status: number; text: string; body: Record<string, any> | null };

/**
 * `rechain-all`'s pass over its list (HOR-9072), each account-mode asked in turn, `wait` between calls: the lines to
 * print, each one's line, then the totals. An answer that isn't 200, or a call that throws, is a line on stderr and the pass goes on to the
 * next; the exit code is then 1 and the last line lists them, to ask again one by one.
 */
export async function* rechainEach(
  rows: { account: string; mode: string }[],
  { apply, actor, reason }: { apply: boolean; actor: string; reason: string },
  ask: (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => Promise<Asked>,
  wait: () => Promise<unknown>,
): AsyncGenerator<{ text: string; err?: true }> {
  const total = { release: 0, wait: 0, stuck: 0, passes: 0 };
  const failed: string[] = [];
  for (const [i, row] of rows.entries()) {
    if (i > 0) await wait();
    // A call that throws (the network, a timeout) is skipped as an answer that isn't 200 is.
    const answer = await (apply
      ? ask('POST', '/chain/release', { actor, reason, account: row.account, mode: row.mode })
      : ask('GET', `/chain/soft?id=${encodeURIComponent(row.account)}&mode=${row.mode}`)
    ).catch((error: unknown): Asked => ({ status: 0, text: error instanceof Error ? error.message : String(error), body: null }));
    if (!answer.body) {
      yield { text: `  ${i + 1}/${rows.length} ${row.account} ${row.mode}: ${answer.status} ${oneLine(answer.text.slice(0, 300))}. Skipped; the pass goes on.`, err: true };
      failed.push(`${row.account} ${row.mode}`);
      process.exitCode = 1;
      continue;
    }
    const r = answer.body as unknown as Rechained;
    total.release += r.release;
    total.wait += r.wait;
    total.stuck += r.stuck;
    total.passes += r.passes.length;
    yield { text: `  ${i + 1}/${rows.length} ${rechainLine(r)}` };
  }
  yield { text: `${apply ? 'Done' : 'Dry run (nothing changed; --apply to do it)'}: ${total.release} places to release${apply ? ' (settling now, a few a call, the alarm the rest)' : ''} (${total.passes} refused runs ${apply ? 'passed' : 'would pass'}), ${total.wait} waiting on runs not judged yet, ${total.stuck} held for good.` };
  if (failed.length) yield { text: `${failed.length} account-modes answered with an error, skipped (run rechain on each again): ${failed.join(', ')}.`, err: true };
}

/** What `rechain` answers (online/src/moderation.ts chainSoft). */
interface Rechained {
  account: string;
  mode: string;
  applied: boolean;
  places: number;
  release: number;
  wait: number;
  stuck: number;
  shut?: boolean;
  unread?: number;
  passes: { run: string; why: string; refusal: string }[];
  holds: { run: string; why: string; refusal: string }[];
}

/** One account and mode's pass as a line: what it releases, what waits on a replay, what stays held for good. */
export const rechainLine = (r: Rechained) =>
  `${r.account} ${r.mode}: ${r.places} place${r.places === 1 ? '' : 's'} held; ${r.shut ? 'the account is hidden or banned, so none settles till it is shown again' : `${r.release} to release${r.applied ? ' (settling now)' : ''}, ${r.wait} waiting on runs not judged yet, ${r.stuck} held for good`}${r.unread ? `; ${r.unread} refused runs not read this call (ask again)` : ''}`;

/**
 * `rechain`'s and `stuck`'s answers as lines to read (HOR-9072): the pass's places, each refused run that passes and each
 * that holds with why; the watch's line, then each account and mode. Null for any other answer.
 */
export function chainText(command: string, body: Record<string, unknown>): string | null {
  if (command === 'stuck') {
    const rows = (body.accounts ?? []) as { account: string; mode: string; refusals: number; held: number }[];
    return [String(body.line), ...rows.map((r) => `  ${r.account} ${r.mode}: ${r.refusals} refusal${r.refusals === 1 ? '' : 's'}, ${r.held} place${r.held === 1 ? '' : 's'} being checked`)].join('\n');
  }
  if (command === 'redraft-release') {
    const r = body as unknown as RedraftAnswer;
    return `${r.applied ? 'Done' : 'Dry run (nothing changed; --apply to do it)'}: ${redraftLine(r)}`;
  }
  if (command !== 'rechain') return null;
  const r = body as unknown as Rechained;
  const list = (label: string, rows: Rechained['passes']) => (rows.length ? [`  ${label} (${rows.length}):`, ...rows.map((x) => `    ${oneLine(x.run)}: ${oneLine(x.why)} (refused: ${oneLine(x.refusal)})`)] : []);
  return [
    `${r.applied ? 'Done' : 'Dry run (nothing changed; --apply to do it)'}: ${rechainLine(r)}`,
    ...list(r.applied ? 'passed, logged' : 'would pass', r.passes),
    ...list('hold', r.holds),
  ].join('\n');
}

/**
 * How a server's answer is printed, and the exit code: 1 for any refusal. A settle-run refused goes to stderr saying why
 * and what to do (HOR-8035: one answered as done changed nothing); the rest as the commands read them, or as JSON.
 */
export function answerShown(command: string, target: string | null, status: number, text: string): { stream: 'out' | 'err'; text: string; exit: 0 | 1 } {
  const ok = status >= 200 && status < 300;
  const refused = settleRefusedText(command, target, status, text);
  // Printed as the terminal can't be fooled by it (HOR-9113): an answer carries players' text.
  if (refused) return { stream: 'err', text: printable(refused), exit: 1 };
  const read = ok ? (JSON.parse(text) as Record<string, unknown>) : null;
  const shown = read ? (invitesText(command, target, read) ?? chainText(command, read) ?? boardResetText(command, read) ?? integrityText(command, read) ?? lockedText(command, read) ?? unpressedText(command, read) ?? repairText(command, read) ?? JSON.stringify(read, null, 2)) : `${status} ${text.slice(0, 500)}`;
  return { stream: 'out', text: printable(shown), exit: ok ? 0 : 1 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(String(error instanceof Error ? error.message : error));
    process.exitCode = 1;
  });
}
