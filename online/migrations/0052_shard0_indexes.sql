-- The last broad reads online/test/planGuard.ts found on shard 0 (14 Dec), each given the index that makes it a key's,
-- a window's or a working set's read. Safe under the Worker before it: it reads and writes these tables as ever, and
-- names none of these indexes; the one dropped here it named once (playerReplays.ts settle, INDEXED BY player_leases_job,
-- this branch's alone, never live's). Building them reads player_leases, player_jobs, replay_waiting and replay_canaries
-- once each, in the update's hold.

-- A job's leases by their state (playerReplays.ts settle, boxJudged, the draw's `standing` count, the box's jobs left):
-- with no statistics SQLite read a verdict's leases back by the state's index, every lease back on live (166,614 rows,
-- 3.0 s of the thread, 14 Dec). It replaces 0026's, whose column it begins with.
CREATE INDEX IF NOT EXISTS player_leases_job_state ON player_leases (job, state, canary);
DROP INDEX IF EXISTS player_leases_job;

-- The jobs by when they settled (playersNow, phaseZero: the owner's view of the replays, which names it): its one
-- statement summed every job's state, ~1.06M rows on live; each of the day's counts is now the day's jobs alone. When
-- first: led by the state, SQLite (no statistics) would take it for the open jobs too, over their partial indexes.
CREATE INDEX IF NOT EXISTS player_jobs_settled ON player_jobs (settled, state);

-- The jobs in each state the owner's view counts whole (playersNow, phaseZero): back to players, and the audits waiting
-- with when each settled, the oldest's wait. Each a working set, the rows in that state alone (0028 dropped the state's
-- own index, player_jobs_open, for the leases' partial ones).
CREATE INDEX IF NOT EXISTS player_jobs_again ON player_jobs (settled) WHERE state = 'again';
CREATE INDEX IF NOT EXISTS player_jobs_audit ON player_jobs (settled) WHERE state = 'audit';
CREATE INDEX IF NOT EXISTS player_jobs_audit_after ON player_jobs (settled) WHERE state = 'audit-after';
CREATE INDEX IF NOT EXISTS player_jobs_refuse_after ON player_jobs (settled) WHERE state = 'refuse-after';

-- The jobs waiting by when they were asked (opsCheck.ts, the five-minute alerts; replayCost.ts backgroundSince): the
-- jobs waiting past a minute, never the queue.
CREATE INDEX IF NOT EXISTS replay_waiting_asked ON replay_waiting (asked);

-- The jobs a consumer took and no verdict came back for (playerReplays.ts playersBack's `lost` and `top`): a working set.
CREATE INDEX IF NOT EXISTS replay_waiting_taken ON replay_waiting (job) WHERE taken IS NOT NULL AND back IS NULL;

-- The jobs whose message is out, not parked (replayCost.ts shelveLost, hourly), highest first then oldest: a working set
-- since the pull (HOR-8473).
CREATE INDEX IF NOT EXISTS replay_waiting_unparked ON replay_waiting (priority DESC, sent) WHERE ready IS NULL;

-- The canaries by when they were made (the hourly sweep's 90 days) and by account (a release's retire list, an export).
CREATE INDEX IF NOT EXISTS replay_canaries_at ON replay_canaries (at);
CREATE INDEX IF NOT EXISTS replay_canaries_account ON replay_canaries (account);
