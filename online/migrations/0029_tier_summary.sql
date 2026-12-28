-- The boards' tier picker as anyone sees it, kept for every isolate (HOR-8515; 23 Nov, live: its query read every run of
-- the mode, 771,058 rows and 1.3 s of D1 a time, 222 times an hour, and the players' run batches and save actions queued
-- behind it till D1 refused 1-3% of them as overloaded). boards.ts `tiers`: a request that finds a mode's a minute old
-- computes it again, one at a time; every other reads this row and merges in the viewer's own runs as they stand.
-- Safe under the Worker before it: it reads and writes none of this.

-- A mode's tiers with runs anyone sees, as JSON (`tiers`): each tier's runs (being checked left out), its players and
-- its best (a proven run where it has one, then the fastest, the lower level, the earlier: its placed, time, level,
-- ended, class and its account's name then), by tier. `computed`: when (ms), 0 for never. One row a mode, made here,
-- so a refresh is an UPDATE whose WHERE (a minute old) lets one request through and the next finds it fresh.
CREATE TABLE tier_summary (
  mode TEXT PRIMARY KEY,
  tiers TEXT NOT NULL,
  computed INTEGER NOT NULL
);
INSERT INTO tier_summary (mode, tiers, computed) VALUES ('softcore', '[]', 0), ('hardcore', '[]', 0);

-- What the refresh reads (boards.ts ANYONE_TIERS): the board's rows anyone may see, by mode and tier, with every column
-- it needs, so it reads this index alone and never the rows, whose records (6-10 KB each) leave a page one or two of
-- them. Partial, as the refresh's WHERE is, so no other query can use it: SQLite without statistics guesses any index's
-- first column as narrow, and an account's query by mode would read the whole mode through it. Building it reads the
-- table once, as the migration is applied (2.3 s on a board of live's size in Miniflare's D1, 23 Nov).
CREATE INDEX board_runs_tiers ON board_runs (mode, tier, account, proof, hidden, time, level, ended, class) WHERE proof != 'checking' AND hidden = 0;
