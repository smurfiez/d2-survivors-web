-- Each online run's facts as it ends (HOR-8414): what the server measured of it, and a few numbers its page said, kept
-- to calibrate the plausibility checks on proven runs before any flags on them (docs/reference/online.md, Run facts).
-- Nothing reads them to judge a run. Written by the account object as a run ends (replays.ts recordFacts), its proof
-- once its replay judges it; swept after 30 days (limits.ts sweep). Safe under the Worker before it: a new table.
CREATE TABLE run_facts (
  run TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  mode TEXT NOT NULL,
  class TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- run, continue, terror, replay
  difficulty TEXT NOT NULL,
  tier INTEGER,                       -- a Terror tier's, null outside Terror
  ended INTEGER NOT NULL,             -- ms
  reason TEXT,                        -- how it ended: won, death, quit, left, silence...
  minutes REAL NOT NULL,              -- world minutes, its ticks (the server's)
  real_minutes REAL NOT NULL,         -- the server's clock from its ticket to its end
  level INTEGER,                      -- the hero's as it ended, the server's save
  magic_find REAL,                    -- hers as it ended (rules magicFind)
  gold INTEGER NOT NULL,              -- gained, the server's diffs of the save
  xp REAL NOT NULL,
  items INTEGER NOT NULL,
  rares INTEGER,                      -- rare and better its batches brought (tier 2's)
  essences INTEGER,                   -- the most it held of every kind, summed
  deaths INTEGER NOT NULL,            -- its `death` events
  fall_seconds REAL,                  -- a tier's boss's fall, its tick (held to its replay's)
  kills INTEGER,                      -- the page's word: its last batch's check
  damage REAL,                        -- the page's word: a clear's record, its pace's damage dealt
  flags TEXT NOT NULL,                -- tier 2's, as JSON
  proof TEXT                          -- null as it ends; proven or refused once its replay judges it
);
CREATE INDEX run_facts_calibration ON run_facts (mode, class, tier, proof);
CREATE INDEX run_facts_ended ON run_facts (ended);
