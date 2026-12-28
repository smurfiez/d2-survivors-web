-- The Siege's board (HOR-8155): one board for The Siege and The Infernal Siege, by mode and class as Terror's, each row a
-- run's best as its account object kept it (src/siegeRows.ts), read by the Worker (src/boards.ts siegeBoard). Only adds:
-- safe under the Worker before it, which reads and writes none of these tables, and nothing it reads changes shape. A
-- Worker rolled back past this leaves the tables be: no run of The Siege starts there (its `siege` kind is unknown to
-- it), an account it deletes leaves its rows, which every read joins to `accounts` and so never shows, and the next
-- Worker's delete takes them.
-- Numbered 0033 on 24 Nov: the endgame's branch had it as 0024, which batch/next's 0024_run_facts.sql took, with
-- 0025-0032 after it. Each statement IF NOT EXISTS, so a D1 that applied it under its old name takes this one as done.

-- A run of The Siege that wrote its class's best (Save.siege), played online: one row a run.
CREATE TABLE IF NOT EXISTS siege_runs (
  id TEXT PRIMARY KEY,                -- the run's id (runs.ts)
  account TEXT NOT NULL,              -- whose: never shown
  player TEXT NOT NULL,               -- the account's public id (player.ts playerOf), what the API shows
  mode TEXT NOT NULL CHECK (mode IN ('softcore', 'hardcore')),
  class TEXT NOT NULL,
  infernal INTEGER NOT NULL DEFAULT 0, -- The Infernal Siege's run
  tier INTEGER NOT NULL,              -- the deepest tier it reached
  kills INTEGER NOT NULL,
  time REAL NOT NULL,                 -- seconds survived
  level INTEGER NOT NULL,             -- her level as the run ended
  ended INTEGER NOT NULL,             -- ms since the epoch
  proof TEXT NOT NULL CHECK (proof IN ('checking', 'proven', 'refused', 'unchecked')),
  hidden INTEGER NOT NULL DEFAULT 0   -- shown to its own player alone: a refused replay or a moderator
);
CREATE INDEX IF NOT EXISTS siege_runs_board ON siege_runs (mode, class, tier DESC, kills DESC, time);
CREATE INDEX IF NOT EXISTS siege_runs_account ON siege_runs (account);

-- The Siege's board started over (`online-mod board-reset --siege`, boardReset.ts): the runs deeper than `above` that
-- ended before `at` leave it for good. Its own table, never board_resets: a Worker before it reads board_resets as
-- Terror's, and would take a Siege reset's tier for a Terror one.
CREATE TABLE IF NOT EXISTS siege_resets (
  at INTEGER PRIMARY KEY,
  above INTEGER NOT NULL,             -- 0: the whole board
  actor TEXT NOT NULL,
  runs INTEGER NOT NULL,
  reason TEXT NOT NULL
);

-- The rows a Siege reset took off, whole, with its time: a siege_runs row's columns and the reset's `at`.
CREATE TABLE IF NOT EXISTS siege_runs_reset (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  player TEXT NOT NULL,
  mode TEXT NOT NULL,
  class TEXT NOT NULL,
  infernal INTEGER NOT NULL,
  tier INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  time REAL NOT NULL,
  level INTEGER NOT NULL,
  ended INTEGER NOT NULL,
  proof TEXT NOT NULL,
  hidden INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS siege_runs_reset_account ON siege_runs_reset (account);
