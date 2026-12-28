-- Runs proven and refused by the page's engine family, a day at a time (HOR-8091, engines.ts): the owner's view
-- (`online:mod -- engines`) sets refusals against proven runs by engine, as some honest runs part from their replays on
-- real phones alone (HOR-8019). A family is `engine/device` (src/game/online/platform.ts), "other" for one the server
-- doesn't know and "unknown" for a run whose page named none. Never shown to players. Safe under the Worker before
-- it: a new table nothing before reads or writes.
CREATE TABLE engine_days (
  day TEXT NOT NULL,
  platform TEXT NOT NULL,
  proven INTEGER NOT NULL DEFAULT 0,
  refused INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, platform)
);
