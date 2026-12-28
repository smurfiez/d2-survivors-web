-- The alerts (HOR-7538, src/alerts.ts and src/opsCheck.ts): the Worker's answers counted by the minute, for the error
-- rate, and the alerts firing now, so each is sent as it starts, again every few hours while it lasts, and once as it
-- clears. Safe under the Worker before it: it reads and writes neither table.

-- The API's answers and its server errors (a 5xx the owner didn't choose: not `closed`, `full` or `tables_missing`), by
-- the minute, each isolate adding what it counted about once a minute. Kept two days.
CREATE TABLE answer_minutes (
  minute INTEGER PRIMARY KEY,         -- ms since the epoch / 60,000
  answers INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0
);

-- Each alert firing now: since when, when it was last sent, and what it last measured.
CREATE TABLE alerts (
  name TEXT PRIMARY KEY,              -- alerts.ts ALERTS
  since INTEGER NOT NULL,             -- ms: when it started firing
  sent INTEGER NOT NULL,              -- ms: when it was last sent
  value REAL NOT NULL,
  line TEXT NOT NULL                  -- what it said
);
