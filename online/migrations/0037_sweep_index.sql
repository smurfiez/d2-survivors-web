-- The boards' rows as the hourly sweep's looks read them (HOR-8778; boards.ts placingClears, deepCuts and headlineAccepted):
-- each board's rows by player and time, with the proof, hiding and logs the looks ask of each. On 29 Nov, live (on our
-- own box, D1 inside shard 0's process): each slice of the unchecked look read about 10,000 rows of board_runs itself
-- (each row ~10 KB, its record), about 0.3 s a statement, 64 of them, and the cut walk's statements up to 0.4 s; every
-- save, run end and login on shard 0 waited behind them, 2.5 minutes each hour. Read from here alone, a slice is a few
-- ms. Building it reads board_runs once (the release applies it with the server stopped).
-- Safe under the Worker before it: it reads and writes board_runs as ever.
CREATE INDEX IF NOT EXISTS board_runs_sweep ON board_runs (mode, tier, class, account, time, proof, hidden, logs_gone);
