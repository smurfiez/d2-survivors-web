# Verified climbs: a Terror tier counts only when the hero's chain earned it

2026-10-25, on `claude/hor-3060-verified-climbs`. HOR-3060. Built for the owner's review; nothing deployed. The
service's part goes live with the release that carries the game's.

The owner, 25 Oct: "how can we do a more robust leaderboard to avoid second guessing every high tier?", then "ok build
it". Reviewing the board's tier 100+ runs took forensics. An imported Amazon at tier 176 had no tiers 2-175 behind
her, and nothing on the board could prove or refute her. Since HOR-2866 the service holds each run to the legit rules
(the save's seal, items within their rolls, stat points), but it sees single runs only.

D2 1.14 has no such thing: Battle.net's ladder trusted its own realm servers, which held the character. The genre's
leaderboards (Vampire Survivors, Halls of Torment) trust the client. The choice: the game keeps a record of every tier
the hero clears and sends it with every run; the service keeps where each hero's chain stands and counts a tier only
when the chain holds the one below it.

## What was settled with the owner

- It works in the desktop app too, with offline play, SEND MY RUNS off and late updates.
- It never breaks a save. The new fields are optional, nothing in the game depends on them, and one missing or damaged
  only leaves runs unverified.
- The save, its code and a run's post stay small in the worst case: a hero climbing all 9,999 tiers with sending off.
- A run that fails is never dropped: it shows on its tier's unverified list with the reason.
- Never deployed by a session: the service's update goes live with a release.

## The hero id

Each hero has a permanent random id (16 random bytes, base64url, as the player id), made with her climb record and kept
in the sealed save (`Save.climbs`, `src/game/climb.ts`). A hero from before the chain gets one as the save loads. Akara's
restart and swap bring another hero, so the record goes with them and the next one is made afresh.

The service never keeps the id itself, as it never keeps the player id: a hero's chain is kept under the SHA-256 of it
(`climb.ts` `heroKey`).

## The climb record

`src/leaderboard/climb.ts`, shared by the game and the service. For each tier she clears:

- the tier, her world clock as its boss fell, the tier run's time, and its date;
- a fingerprint: the first 8 bytes of SHA-256 over the fingerprint before it and those numbers.

It holds only what came since the last run the service confirmed (the `base`), and a confirmation trims it
(`confirm`). The latest 50 clears are kept one by one (`CLIMB_STEPS`). Every older clear folds into one stretch
(`ClimbFold`): the tier the chain must hold before it, the highest tier in it, its clears, the clocks and dates at its
two ends, its seconds and one fingerprint. A stretch always starts at the base, so the tier it needs is worked out as it
grows: a clear more than one past the stretch's own highest raises it.

The worst case, every tier from 1 to 9,999 with sending off, is one stretch and 50 clears: under 6 KB of save a hero,
about 4 KB more on a run's post, under 60 KB for seven such heroes in one save and well under a twentieth of the code's
1,000,000 characters (`tests/verifiedClimbs.test.ts`).

What goes on it: every tier clear that counts for the save, sent or not (SEND MY RUNS off, an edited save, offline). Not
a run on a page with a play-changing parameter, under automation or the harness (`leaderboardSend.ts` `runClimbs`): its
tier isn't the hero's to vouch for. A replay goes on it too; it never raises the chain past what she holds.

## Every run carries it

The record is a run's `climb` (record version 4): the hero id, the base and what came since, plus the save's longest
world clock, its furthest tier and the save's birth for the item checks. So a run lost offline, held by SEND MY RUNS off, dropped by the
queue's 40-run cap or refused leaves no hole: the next run carries the clears it held.

A stored run's answer gives the head the record made (its fingerprint and the tier the chain holds). The game hears it
(`leaderboardSend.ts` `onClimbConfirmed`) and trims what that run covered, counted in clears since the record began
(`base.n`). A confirmation whose clears end inside the stretch (folded since the run was sent) trims nothing; the service
still holds the old base.

## The service

`src/leaderboard/chains.ts` (pure, held by the index) and `server/leaderboard.ts`:

- **Heads:** each hero keeps her last 16 heads, the most recently used first. A queue of runs made offline from one base
  all walk from it, so one base serves them all.
- **Where a record walks from:** the head its base names, with the service's own tier, clock and date. Any other base is
  a claim: a new hero (tier 0), a hero from before the chain (her own climb's tier), an old backup restored, a copy of a
  save, a record started again. A claim counts only up to what the service already holds for that player with that
  class: her best head, or her furthest verified tier run. So a fork never counts past what was proven.
- **The walk** (`climb.ts` `walk`): each clear counts towards the tier the chain holds only when nothing is wrong with it:
  - it's within one of what the chain holds (`gap`);
  - its fingerprint is the one that follows (`hash`);
  - her clock grew by its tier's time, at 90%, and the tier took at least 95% of 6:00 (`clock`);
  - its date is at least 90% of its tier's time past the one before, with 60 seconds' leeway, and no more than a day past
    the service's clock (`date`). The game's clock never runs ahead of the wall's (a slow frame loses time), so a game
    played faster than real time fails here.

  A clear that fails holds the chain where it was; its clock and date still carry on.
- **The verdict on a tier run** (`chains.ts` `verdict`): unverified when its own clear (the record's last, its tier the
  run's) fails, with what failed on the way, or a fingerprint was changed anywhere. Beside the chain:
  - `band`: its damage a second or kills a minute past 10 times the median of its class's verified runs on the tiers
    within 5 (or a tenth of the tier) each side, read only from 20 runs;
  - `items`: an item worn (or a charm, or the mercenary's) whose level is past where the save's heroes have been, or
    whose id's date (`newId`: `Date.now()` in base 36) is more than a day after the run or before the save was made. An
    item's level is its price where it dropped (HOR-3051, merged the same day): at most Hell's at item level 99, or the
    save's furthest tier's, 105 and 8 more a tier. One made before it kept its run's minute, so the save's longest clock
    in minutes (plus a tenth and 60) is allowed too. Its stash is shared, so it's the save's heroes, every class's.

  These two leave the chain as it is: a strong build isn't held back for good by one outlier.
- **A difficulty's run** walks too, to keep the hero's head, and is never unverified.
- **Grandfathering:** a record before version 4 has nothing to walk. Its tier is taken as runs always were, and it counts
  towards the player's furthest tier with her class, where a claim carries on from. Every run stored before the chain
  counts the same. Such builds age out of the build rule 45 days after they're replaced (`legit.ts` `RECENT_DAYS`).
- **Unverified runs** are stored with their reasons (`StoredRun.unverified`) and kept off the main board, the tiers and
  the statistics; each tier's board answers them apart (`BoardResponse.unverified`), each player's best with each class,
  at most 100. A player's page lists them marked. The record's climb itself isn't kept.
- **The file:** a hero's heads as a line of their own, appended as a run moves them; each player's furthest tier with a
  class written by compaction, so one whose runs rolled into the days still caps her claims. A removal on request takes
  them with the player's last run.

## Deaths in a tier: a save restored from before one

The owner, 25 Oct, through the triage session: catch save scumming. A player exports the save before a Terror run, dies
in it, and imports the old code, which undoes the death's cost (`terror.ts` `tierLost`: the tier open drops back one,
and 10% of a level's experience goes). The restored copy is sealed and legit on the device, so only the service can
tell. Before this, a death sent nothing.

- **On the record:** a death in a tier is a step of its own (`ClimbStep.x`, its fingerprint a death's), with its tier,
  her clock as she fell, the tier run's time and its date (`src/game/climb.ts` `climbLost`, from `Game.ts` `die` after
  `tierLost` banked her as she fell). It never raises the tier the chain holds, and a stretch counts its deaths
  (`ClimbFold.k`). A death needs no tier's time, so the clock check holds it only to growing.
- **Sent at once** when her runs are sent (`leaderboardSend.ts` `sendDeath`, `POST /deaths`: the player, the build, her
  class and her climb record, its last step the death), never queued: one that can't go rides with her next run. Its
  answer trims the record as a run's does. Nothing of it is stored but the chain.
- **The service** counts the deaths each walk passes, keeps the most a hero's chain has held (`HeroChain.dm`), and the
  fingerprints of the chains that brought them (`pre`, the last 128). A tier run whose chain holds fewer, and doesn't
  end on one of those fingerprints, comes from a save restored from before a death: unverified, `restored`. The line it
  starts stays so (each run from it holds as few) until it dies as often. A run made before the death and sent after it
  (queued, or sent as the death went) ends on one of the death's fingerprints, and counts.
- **Can't be told:** a death the service never heard of, offline or with SEND MY RUNS off, the save restored before it
  was sent: accepted by the owner. Nor a backup older than her last 16 heads, which walks as a claim, held to her deaths
  as known (a claim never counts against her).
- **A legit restore** after a lost save whose last death was sent (Safari's storage wiped, last week's code imported)
  looks the same and is unverified the same way until she dies once more.

## Rollback and older builds

- **An older build** keeps `Save.climbs` as a field it doesn't know (`meta.ts` `loadSave`), and its import of a newer
  code leaves it behind. Its runs are version 3, taken as before.
- **Back on this build** (`climb.ts` `syncClimb`): a record behind the tier her climb has cleared (`seen`) starts again
  as a claim on it, the same hero id, its count past every earlier one. A record whose clock is past the hero's (an older
  build restarted or swapped her) is another hero's: a new id and a claim.
- **A service rolled back** reads the new file's summaries (their new keys ignored) and skips the chain lines; a kept
  record with `unverified` won't read, and its summary stays. Unverified runs then show on its boards as any run.

## What it can't stop

- **A record built by someone who reads the game's code.** The fingerprints and checks are the game's own, so a chain
  can be made up from tier 1 with plausible clocks and dates spread over the hours the tiers take. The seal (HOR-2866)
  stops a save editor; nothing on a client stops a determined author. A claim never counts past what the service has
  seen, so the forgery has to be posted as a climb.
- **A copy of another player's save code** posts as that player, chain and all: the anonymous identity of HOR-2716, with
  no accounts.
- **A death the service never heard of** (offline, or SEND MY RUNS off, the save restored before it was sent): its
  undoing can't be told (above).
- **Grandfathered records:** for 45 days after the release, a record made to look like an older build's carries no chain.

The owner asked (25 Oct) whether the service should also sign its confirmations with a private key. The chain heads the
service keeps are already the authority, and the game can't write one, so a signed receipt the save carries would repeat
what the service holds, and a copied save would carry it too. It would let the service check a chain without keeping it,
or vouch for one after losing its data, at the cost of a private key on the VPS. Left out; it can come later.

## Tests (deaths)

`tests/verifiedClimbs.test.ts` "save scumming": exported before a tier run, dead in it and the old code imported, its
next runs restored; a death and the climb on from it all counting; a run queued before a death and sent after it; a
death offline carried by the next run, and one restored away before it was sent never told; a death folded; a death's
record that doesn't end on one refused. `tests/verifiedClimbsQueue.test.ts`: a death sent at once from the website and
the desktop app.

## Tests

`tests/verifiedClimbs.test.ts` and `tests/verifiedClimbsQueue.test.ts`: a climb with every run sent; SEND MY RUNS off for
thirty tiers; lost and late runs; forty queued runs from one base; the imported Amazon's gap; a fingerprint changed, a
clock that didn't grow, a sped-up game; an item made after the run or before the save; the band; grandfathering and a
claim past what's known; an old backup and a stranger's copy; a rollback; Akara's restart; a stored save, a damaged
record and a save code; the worst case's sizes; the service restarted and compacted; a removal; the smoke gate's
returning players; and through the queue, on the website and in the desktop app, offline, SEND MY RUNS off then on, and
an update from a build before the chain.
