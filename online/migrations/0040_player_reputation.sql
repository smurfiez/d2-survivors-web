-- HOR-9052, the `player-reputation` dial (decision 1's companion in the plan for players' apps to carry the validation):
-- an app is established once it has agreed `ESTABLISHED_AGREED` times, passed an audit and leased for three days
-- (src/playerReplays.ts `established`); with the dial on, two apps that aren't are never paired on a job.
-- `audits`: the audits the box agreed with (`auditSettled`). `since`: its first lease, or this migration for an app
-- leasing already (its first lease is long swept), so no app is established for three days after it.
-- Under the Worker before it: neither read, `since` left as it is.
ALTER TABLE player_replayers ADD COLUMN audits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_replayers ADD COLUMN since INTEGER;
UPDATE player_replayers SET since = CAST(strftime('%s', 'now') AS INTEGER) * 1000;
