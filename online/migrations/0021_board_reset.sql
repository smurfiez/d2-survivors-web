-- The Terror boards started over past a tier (the owner's 17 Nov: past 100 at the beta update that made those tiers
-- harder, HOR-8136 part 3), heroes keeping their tiers: src/boardReset.ts. Safe under the Worker before it: it reads
-- and writes neither table, and nothing it reads changes shape.

-- Each reset: the clears past `above` that ended before `at` leave the boards for good. The account objects stay the
-- truth and keep every run, so boardRows.ts reads this table and never writes such a clear (or counts it for a
-- Hardcore hero's deepest tier) again: a refused run proven later, a moderator's repair or a chain closing would put it
-- back otherwise.
CREATE TABLE board_resets (
  at INTEGER PRIMARY KEY,             -- ms since the epoch: the clears that ended before it
  above INTEGER NOT NULL,             -- the tiers past it
  actor TEXT NOT NULL,
  runs INTEGER NOT NULL,              -- the rows it took off the boards
  heroes INTEGER NOT NULL,            -- the Hardcore heroes whose deepest tier it moved
  reason TEXT NOT NULL
);

-- The rows a reset took off the boards, whole, with its time: what they were, for a moderator or a case still open
-- (docs/runbooks/moderation.md). A board_runs row's columns (0003, 0006's proof, 0008's logs_gone) and the reset's `at`.
CREATE TABLE board_runs_reset (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  player TEXT NOT NULL,
  mode TEXT NOT NULL,
  tier INTEGER NOT NULL,
  class TEXT NOT NULL,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  time REAL NOT NULL,
  ended INTEGER NOT NULL,
  proof TEXT NOT NULL,
  hidden INTEGER NOT NULL,
  row TEXT NOT NULL,
  record TEXT NOT NULL,
  logs_gone INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX board_runs_reset_account ON board_runs_reset (account);
