-- The runs' facts by account (accounts.ts' delete, accountExport.ts' export): an account deleted read every row of
-- run_facts to find its own (13-14 Dec, live: four deletes, 2.4M rows and 9 s of shard 0's one thread each, every
-- player's call waiting behind it). Building it reads run_facts once, in the update's hold. Safe under the Worker
-- before it: it reads and writes run_facts as ever and names no index.
CREATE INDEX IF NOT EXISTS run_facts_account ON run_facts (account);
