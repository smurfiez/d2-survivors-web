-- HOR-8829 (0037_players_again in the 20261130.2 branch, held out of live and renumbered after HOR-8778's 0037_sweep_index), the owner's 30 Nov ("we need to rely on user client replay"): a job that lost a lease for nothing the run
-- did (given up, lapsed, its app asked again, its first lease not written) goes back to players' apps up to
-- RETRIES_MOST times before it's the box's (src/playerReplays.ts `lose`). `tries`: the times it went back.
-- `state` 'again': none of its leases stands, its job offered again as a first lease with the ticks the row keeps.
-- Under the Worker before it: `tries` read nowhere, an 'again' row's job never leased (it has a row) and the box's
-- pull takes it (not 'open'). A rollback leaves the jobs given a new partner below waiting on it (that Worker counts
-- every lease of a job: no second is written); docs/reference/online.md "Players' replays" says how to hand them back.
ALTER TABLE player_jobs ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;

-- The jobs left to the box that way before it, still parked and no place's: the players' again, as `lose` would have
-- had them. One of whose leases stands: open, a new partner drawn from the pool (never its first lease's not written:
-- that one's lease was asked other ticks than its row keeps).
UPDATE player_jobs SET state = 'open', tries = 1, second_for = NULL, second_by = NULL, why = NULL, settled = NULL
  WHERE state = 'box' AND why IN ('a lease given up', 'a lease lapsed', 'its app asked again')
    AND job IN (SELECT job FROM replay_waiting WHERE ready IS NOT NULL AND taken IS NULL)
    AND (SELECT COUNT(*) FROM player_leases l WHERE l.job = player_jobs.job AND l.canary = 0 AND l.state IN ('out', 'back')) = 1;
-- None of whose leases stands: offered again as a first lease, unmarked from the players' waiting indexes.
UPDATE player_jobs SET state = 'again', tries = 1, second_for = NULL, second_by = NULL
  WHERE state = 'box' AND why IN ('a lease given up', 'a lease lapsed', 'its app asked again', 'its first lease not written')
    AND job IN (SELECT job FROM replay_waiting WHERE ready IS NOT NULL AND taken IS NULL)
    AND NOT EXISTS (SELECT 1 FROM player_leases l WHERE l.job = player_jobs.job AND l.canary = 0 AND l.state IN ('out', 'back'));
UPDATE replay_waiting SET players = NULL WHERE players = 1 AND job IN (SELECT job FROM player_jobs WHERE state = 'again');
