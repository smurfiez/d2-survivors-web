-- The jobs waiting that no player has had, by their build and data, oldest first (the owner's 28 Nov: nothing starves):
-- a share of players' leases takes one of the oldest of any kind and priority (src/playerReplays.ts `lease`,
-- OLDEST_SHARE), read from this index as the others read theirs (HOR-8519). Safe under the Worker before it and after
-- a rollback: nothing else reads it, and it names no new column.
CREATE INDEX IF NOT EXISTS replay_waiting_players_old ON replay_waiting (build, data, asked) WHERE ready IS NOT NULL AND taken IS NULL AND players IS NULL;
