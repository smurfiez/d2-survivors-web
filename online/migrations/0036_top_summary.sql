-- What each class's top 20 players use, kept for the website (HOR-8750, topUse.ts): one row a mode, computed again by the
-- five-minute cron from the board's tier index (0029's board_runs_tiers) and the records of the runs new to it, never
-- on a read (24 Nov: one heavy read reset live's D1). Safe under the Worker before it: it reads and writes none of this.

-- A mode's summary as JSON (`top`: api.ts TopResponse's `classes`, as the answer gives them), and when it was computed
-- (ms, 0 for never).
CREATE TABLE top_summary (
  mode TEXT PRIMARY KEY,
  top TEXT NOT NULL,
  computed INTEGER NOT NULL
);
INSERT INTO top_summary (mode, top, computed) VALUES ('softcore', '{}', 0), ('hardcore', '{}', 0);
