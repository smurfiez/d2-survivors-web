-- The leases by when they were leased (HOR-9299, 10 Dec, live: shard 0's slow log): the hourly prune's look for the
-- leases past their two days (playerReplays.ts sweepPlayerReplays) had no index on `leased`, so each round read all
-- ~1.6M leases, 1.2 s of shard 0's one thread, every player's call waiting behind it. With it, a round reads only the
-- leases older than the two days. `leased` is written with the lease and never changed, so a verdict's update writes
-- nothing more. Building it reads player_leases once (~1-3 s at live's size, in the hold, the server stopped). Safe
-- under the Worker before it: it reads and writes the table as ever.
CREATE INDEX IF NOT EXISTS player_leases_leased ON player_leases (leased);
