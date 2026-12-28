-- The places "being checked" on The Siege's board and Hardcore's ladder, by account and mode (HOR-9072): what the one-off
-- pass over places held behind a refusal lists (`online:mod -- rechain-all`, moderation.ts stuckAccounts), with
-- Terror's boards' own (board_runs_proof). Partial, so each holds the few rows being checked, and building it reads its
-- table once. Safe under the Worker before it: it reads and writes these tables as ever.
CREATE INDEX IF NOT EXISTS siege_runs_checking ON siege_runs (account, mode) WHERE proof = 'checking';
CREATE INDEX IF NOT EXISTS board_heroes_checking ON board_heroes (account, mode) WHERE checking = 1;
