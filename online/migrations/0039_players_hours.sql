-- HOR-9052 phase 0 (the owner's 3 Dec: "server should never be the bottleneck"): what the plan to move the validation
-- to players' apps needs measured, read by `online:mod -- replays` (src/playerReplays.ts playersNow). Nothing reads
-- either to decide anything, and the Worker before it never touches them.
--
-- player_hours: the apps asking for jobs as the hourly sweep runs (asked within POOL_WINDOW_MS), a row a build: a job's
-- pool, the N of the plan's collusion odds (k/N)^a, above all in the quietest hour. Kept 30 days.
CREATE TABLE player_hours (
  hour INTEGER NOT NULL,
  build TEXT NOT NULL,
  askers INTEGER NOT NULL,
  kits INTEGER NOT NULL,
  PRIMARY KEY (hour, build)
);

-- box_judged: what the box found of a job players left to it ('proven' or 'refused', replayer.ts tell), so the box's
-- agreement with two apps that both parted alike (HOR-8634: 6,762 of 6,771 on 24-25 Nov) is read on today's build
-- before players may refuse a run (the `player-refuse` dial).
ALTER TABLE player_jobs ADD COLUMN box_judged TEXT;
