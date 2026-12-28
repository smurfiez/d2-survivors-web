-- The page's guard failures in an online run (HOR-8129): a system that throws is skipped on the page alone (the game's
-- frameGuard.ts), never in its replay, and nothing else told the server. Each batch carries the count so far and the
-- first one's system, act and tick; the account object keeps the latest here, by run, for the owner's
-- `online:mod -- look` (by account, or by run though the run is on no board). Never shown to players, never a reason to
-- refuse a run. Safe under the Worker before it: a new table nothing before reads or writes.
CREATE TABLE guard_fails (
  run TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  mode TEXT NOT NULL,
  count INTEGER NOT NULL,
  first_where TEXT,
  first_act INTEGER,
  first_tick INTEGER,
  at INTEGER NOT NULL
);
CREATE INDEX guard_fails_account ON guard_fails (account, at);
