-- HOR-9281 (the owner's 8 Dec: the disk is for good): a won run's record kept against a base record of the same hero's
-- class (online/src/recordStore.ts), so board_runs' copy of each record costs ~1 KB where its JSON was ~12.7 KB. The
-- bases are records kept whole, one row each, written in the batch of every board row kept against one (`INSERT OR IGNORE`),
-- and read by every reader of a board row's record by its account and key. Never deleted but with their account.
--
-- Only with the `pack-stored` dial on, which is turned on once the release that carries this stands: until then no row
-- needs a base and the table stays empty. Under the Worker before it: never read, never written.
CREATE TABLE IF NOT EXISTS record_bases (
  account TEXT NOT NULL,              -- whose base: an account's records are only ever kept against its own
  key TEXT NOT NULL,                  -- a hash of its JSON, 'h…' (the account object's base), or '.' and a board row's id (D1's sweep)
  grp TEXT NOT NULL,                  -- its mode and class: a record is kept against its group's latest base
  json TEXT NOT NULL,                 -- the base record's JSON, the dictionary its rows are deflated with
  at INTEGER NOT NULL,
  PRIMARY KEY (account, key)
) WITHOUT ROWID;
-- D1's sweep finds a group's latest base by it.
CREATE INDEX IF NOT EXISTS record_bases_grp ON record_bases (account, grp, at);
-- The `pack-stored` dial's dry run (storeSweep.ts sweepBoards at 1): each group's base as the sweep would make it, by the
-- board row it'd be made from (still JSON while the dial is at 1), so the dry run counts no more bases than the sweep.
-- A row a group: no record kept here.
CREATE TABLE IF NOT EXISTS record_bases_dry (
  account TEXT NOT NULL,
  grp TEXT NOT NULL,
  id TEXT NOT NULL,                   -- the board row (board_runs or board_runs_reset) whose record is the base
  PRIMARY KEY (account, grp)
) WITHOUT ROWID;
