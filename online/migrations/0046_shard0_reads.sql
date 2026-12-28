-- Shard 0's longest reads, each given the index it lacked (13 Dec, live, 630 online: shard 0's slow log and its stalls,
-- half of them in the minute after the five-minute cron). Safe under the Worker before it: it reads and writes these
-- tables as ever, names none of these indexes, and never named the one dropped here. Building them reads board_runs,
-- moderation and player_leases once each, in the update's hold (a copy of live's size on the Mac: ~10 s, most of it
-- board_runs_top's).

-- The moderation log by who wrote it, what and when (opsCheck.ts, moderation.ts, replays.ts, replayer.ts): the alerts'
-- outside-scripts count read the whole log by its account index, all 461,000 rows, to group the last hour's few
-- hundred (0.8-1.2 s of the thread each five minutes, and at every look at the alerts). Each look by actor reads its own
-- rows of the window alone.
CREATE INDEX IF NOT EXISTS moderation_actor ON moderation (actor, action, at);

-- Each class's ranked runs, deepest and fastest first (topUse.ts topRuns): the top 20 of a class read from its head
-- down to its 20th player, never the whole board (2.1M rows and 1.3-1.9 s of the thread each five minutes on live).
-- Partial, as the boards' ranked rows are: proven and shown.
CREATE INDEX IF NOT EXISTS board_runs_top ON board_runs (mode, class, tier DESC, time, level, ended, account) WHERE proof = 'proven' AND hidden = 0;

-- The leases by when they were leased, with what the hourly prune and the owner's view of the replays read of each
-- (playerReplays.ts sweepPlayerReplays, playersNow), never the row. The leases of jobs still being audited stay past their
-- two days (27,000 on live, 13 Dec), and each prune round walked them all again row by row, ~180,000 rows read and
-- 1.6-2.2 s a round; the view read every lease, 3-6 s, shard 0's four longest stalls of the morning. It replaces 0045's,
-- whose column it begins with.
CREATE INDEX IF NOT EXISTS player_leases_prune ON player_leases (leased, state, job, lease, player, canary);
DROP INDEX IF EXISTS player_leases_leased;

-- The tier picker computed a slice of tiers a statement (boards.ts refreshTiers): `claimed` is when a request took the
-- computing of it (ms, 0 for never), so the requests that find it a minute old meanwhile answer with the kept row
-- rather than compute it too. Its one statement read Softcore's every visible run, ~1.2M rows and 0.6-0.9 s of the thread
-- each minute. The Worker before it never reads it.
ALTER TABLE tier_summary ADD COLUMN claimed INTEGER NOT NULL DEFAULT 0;
