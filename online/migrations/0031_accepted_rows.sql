-- The rows on their boards before their replay (HOR-8399: a row's `accepted`, boardRows.ts), deepest first, for the hourly
-- sweep's look for those that are headline places now (boards.ts headlineAccepted, HOR-8468; 23 Nov, live: that look read
-- every row of the boards, 6 s of D1, and D1 refused the players' calls for a minute after it, "too many resources
-- consumed within a 10 second window"). A few thousand rows of the boards' 800,000, read from here alone, the columns the
-- sweep needs in it. Building it reads board_runs once.
-- Safe under the Worker before it: it reads and writes board_runs as ever.
CREATE INDEX board_runs_accepted ON board_runs (tier DESC, time, id, mode, class, account) WHERE proof = 'proven' AND hidden = 0 AND json_extract(row, '$.accepted') = 1;
