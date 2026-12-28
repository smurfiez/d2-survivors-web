-- A player's lease reads tens of rows, not thousands (HOR-8519: 23 Nov, live, ~650 online, five of the lease's queries
-- read about 70M rows an hour and the server's errors climbed). src/playerReplays.ts `lease`. Safe under the Worker
-- before it, and back under it after a rollback: it names every column it writes, reads `players` nowhere, and each of
-- its queries still has an index (replay_waiting_game and _kind stay for its waiting queries).

-- The jobs waiting that players' apps have had (a player_jobs row: open, left to the box, proven...): 1, else null. A
-- lease read past them all, the highest and oldest waiting, before reaching one to hand out (3,000 to 5,000 rows a
-- lease); the players' waiting indexes leave them out, and those still on the queue or in a place's hands (`ready`
-- null, `taken`). Marked as a job's row is written and unmarked as the hourly sweep deletes it (src/playerReplays.ts).
ALTER TABLE replay_waiting ADD COLUMN players INTEGER;
UPDATE replay_waiting SET players = 1 WHERE job IN (SELECT job FROM player_jobs);
CREATE INDEX replay_waiting_players ON replay_waiting (build, data, priority DESC, asked) WHERE ready IS NOT NULL AND taken IS NULL AND players IS NULL;
CREATE INDEX replay_waiting_players_kind ON replay_waiting (build, data, kind, priority DESC, asked) WHERE ready IS NOT NULL AND taken IS NULL AND players IS NULL;

-- A job whose second lease is out keeps `second_for` (the app that has it) with `second_by` null, so the drawable jobs'
-- index leaves it out: before, it read every open job of the build to keep 5 (2,500 rows a lease). The jobs open with
-- their second lease out already marked so here.
UPDATE player_jobs SET second_for = (SELECT l.player FROM player_leases l WHERE l.job = player_jobs.job AND l.canary = 0 ORDER BY l.leased DESC LIMIT 1)
  WHERE state = 'open' AND second_for IS NULL AND (SELECT COUNT(*) FROM player_leases l WHERE l.job = player_jobs.job AND l.state IN ('out', 'back')) >= 2;
-- The jobs never drawn for a second lease in `ready` order; those drawn for an app that never came, by `second_by`; and
-- those drawn for one app, by it (no index had `second_for`: 1,100 rows a lease). player_jobs_open's (state, build,
-- data) is the first two's start, for open jobs.
CREATE INDEX player_jobs_drawable ON player_jobs (build, data, second_for, ready) WHERE state = 'open';
CREATE INDEX player_jobs_lapsed ON player_jobs (build, data, second_by) WHERE state = 'open';
CREATE INDEX player_jobs_second ON player_jobs (second_for, second_by) WHERE state = 'open';
DROP INDEX player_jobs_open;

-- The apps stopped, read once a lease beside the apps asking lately, instead of a lookup for each of them.
CREATE INDEX player_replayers_stopped ON player_replayers (account) WHERE stopped IS NOT NULL;
