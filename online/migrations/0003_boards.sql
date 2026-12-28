-- The online boards and their moderation (HOR-7091; the design, section 8): what everyone reads. Each account's object
-- stays the truth and writes its rows here as a run ends and as its proof or a moderator's hide changes
-- (src/boardRows.ts); the Worker reads them (src/boards.ts). Safe under the Worker before it: it reads none of these.

-- A Terror tier's clear, played online: one row a run.
CREATE TABLE board_runs (
  id TEXT PRIMARY KEY,                -- the run's id (runs.ts)
  account TEXT NOT NULL,              -- whose: never shown
  player TEXT NOT NULL,               -- the account's public id (boards.ts playerOf), what the API shows
  mode TEXT NOT NULL CHECK (mode IN ('softcore', 'hardcore')),
  tier INTEGER NOT NULL,
  class TEXT NOT NULL,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  time REAL NOT NULL,                 -- seconds, the server's clock of the run (its ticks)
  ended INTEGER NOT NULL,             -- ms since the epoch
  proof TEXT NOT NULL CHECK (proof IN ('checking', 'proven', 'refused')),
  hidden INTEGER NOT NULL DEFAULT 0,  -- shown to its own player alone: a refused replay, a record's fault or a moderator
  row TEXT NOT NULL,                  -- the board row's own fields as JSON (api.ts BoardRow: act, replay, glow, build...)
  record TEXT NOT NULL                -- the run's page as JSON (api.ts StoredRun, its player and name filled in as read)
);
CREATE INDEX board_runs_board ON board_runs (mode, tier, class, time);
CREATE INDEX board_runs_account ON board_runs (account);
CREATE INDEX board_runs_player ON board_runs (player);

-- Hardcore's ladder: a hero (a class's, until she dies: `life` counts her class's deaths before her) by her clears.
CREATE TABLE board_heroes (
  account TEXT NOT NULL,
  player TEXT NOT NULL,
  mode TEXT NOT NULL,
  class TEXT NOT NULL,
  life INTEGER NOT NULL,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  deep INTEGER NOT NULL,              -- her deepest tier cleared
  run TEXT NOT NULL,                  -- her latest clear
  dead TEXT,                          -- where she fell, as JSON (life.ts LifeDeath), null while she lives
  hidden INTEGER NOT NULL DEFAULT 0,  -- her latest clear's
  updated INTEGER NOT NULL,
  PRIMARY KEY (account, mode, class, life)
);

-- Every moderator's action and every ban wave applied, with its reason: what was done, never undone by deleting a row.
CREATE TABLE moderation (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,                -- who: the owner's tool names itself, the cron 'wave'
  action TEXT NOT NULL,               -- hide-run, unhide-run, hide-account, unhide-account, ban, unban
  account TEXT,
  mode TEXT,
  run TEXT,
  reason TEXT NOT NULL
);
CREATE INDEX moderation_account ON moderation (account);

-- The accounts a refused replay marked for a ban wave (replays.ts, nextBanWave), each mode's, until it's applied.
CREATE TABLE ban_waves (
  account TEXT NOT NULL,
  mode TEXT NOT NULL,
  wave TEXT NOT NULL,                 -- YYYY-MM-DD, a Monday
  why TEXT NOT NULL,
  marked INTEGER NOT NULL,
  applied INTEGER,                    -- when its ban came, null till then
  PRIMARY KEY (account, mode)
);

-- A ban undone gives the account back the state it had before it (hidden or active).
ALTER TABLE accounts ADD COLUMN before_ban TEXT;
