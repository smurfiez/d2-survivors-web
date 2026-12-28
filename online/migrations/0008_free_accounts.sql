-- Free accounts' holes closed (HOR-7469, the owner's decision of 9 Nov): a banned account's sign-in ids kept off new
-- accounts, and unproven runs' logs swept 90 days after their run. Safe under the Worker before it: it reads and writes
-- neither table, and the new column has a default.

-- The sign-in ids of an account that deleted itself while banned, or while marked for a ban wave (accounts.ts
-- deleteAccount): its email address's HMAC (as accounts.address holds it) and each Google or Discord identity's HMAC
-- under ADDRESS_KEY (addresses.ts identityHash). No new account is made for any of them; an existing account is never
-- touched. Kept for good: no sweep, no account id, no address or subject id.
CREATE TABLE denied (
  hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('email', 'google', 'discord')),
  at INTEGER NOT NULL
);

-- When an account object's oldest unproven run's logs in R2 come due for the sweep (replays.ts sweepLogs): one row an
-- account and mode while it has any, which the hourly cron reads for the objects not used since (index.ts hourly).
CREATE TABLE log_sweeps (
  account TEXT NOT NULL,
  mode TEXT NOT NULL,
  due INTEGER NOT NULL,
  PRIMARY KEY (account, mode)
);
CREATE INDEX log_sweeps_due ON log_sweeps (due);

-- A clear whose logs the sweep deleted can never be replayed, so the hourly sweep of clears that would place
-- (boards.ts placingUnchecked) passes it by.
ALTER TABLE board_runs ADD COLUMN logs_gone INTEGER NOT NULL DEFAULT 0;
