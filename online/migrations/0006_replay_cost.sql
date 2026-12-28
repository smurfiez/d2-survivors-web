-- What replays cost (HOR-7090; the design, section 6's list and cost): src/replayCost.ts. Safe under the Worker before
-- it: it reads and writes none of the new tables, and every proof it writes is still allowed.

-- A board row's proof gains 'unchecked': a ranked clear that didn't place as it ended (outside its class's top 100, or
-- slower than her own ranked run), so nothing replays it unless a sample picks it. It never ranks, and never shows
-- "being checked" (boards.ts). SQLite can't change a CHECK, so the table is made again and its rows copied.
CREATE TABLE board_runs_new (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  player TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('softcore', 'hardcore')),
  tier INTEGER NOT NULL,
  class TEXT NOT NULL,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  time REAL NOT NULL,
  ended INTEGER NOT NULL,
  proof TEXT NOT NULL CHECK (proof IN ('checking', 'proven', 'refused', 'unchecked')),
  hidden INTEGER NOT NULL DEFAULT 0,
  row TEXT NOT NULL,
  record TEXT NOT NULL
);
INSERT INTO board_runs_new SELECT id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record FROM board_runs;
DROP TABLE board_runs;
ALTER TABLE board_runs_new RENAME TO board_runs;
CREATE INDEX board_runs_board ON board_runs (mode, tier, class, time);
CREATE INDEX board_runs_account ON board_runs (account);
CREATE INDEX board_runs_player ON board_runs (player);
CREATE INDEX board_runs_proof ON board_runs (proof, mode, tier, class, time);

-- Every replay job asked for and not yet judged, with the queue message that asks for it: the hourly sweep sends again
-- one whose message was lost (retries used up, or past the queue's retention while it waited).
CREATE TABLE replay_waiting (
  job TEXT PRIMARY KEY,               -- the job's id, as the account object keeps it (replays.ts queue)
  account TEXT NOT NULL,
  created INTEGER NOT NULL,           -- the account's, which the message carries
  mode TEXT NOT NULL,
  priority INTEGER NOT NULL,
  asked INTEGER NOT NULL,             -- ms: when the job was first sent
  sent INTEGER NOT NULL,              -- ms: when its message last went
  resent INTEGER NOT NULL DEFAULT 0   -- how many times the sweep sent it again
);
CREATE INDEX replay_waiting_sent ON replay_waiting (sent);

-- Each day's replays on Cloudflare Containers (UTC): the seconds their calls took and the jobs, and the times a job was
-- held for the VPS once the day's ceiling was reached (a placing run asks again every minute, so once each time).
CREATE TABLE replay_days (
  day TEXT PRIMARY KEY,               -- YYYY-MM-DD, UTC
  seconds REAL NOT NULL DEFAULT 0,
  jobs INTEGER NOT NULL DEFAULT 0,
  held INTEGER NOT NULL DEFAULT 0
);

-- The owner's numbers for the server's dials, set by the admin call with no deploy (moderation.ts), each winning over
-- its wrangler.toml default; logged in `moderation`.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value REAL NOT NULL,
  at INTEGER NOT NULL
);
