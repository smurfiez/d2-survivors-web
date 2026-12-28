-- Why each replay job waiting was asked for (HOR-7772): the owner's view (`online:mod -- replays`) counts the proven
-- chains' runs waiting and the accounts whose place waits on them, and the background's backlog. Safe under the Worker before it: it names the columns
-- it writes and never reads this one.

-- The job's reason as its account object asked for it (replayRules.ts REASONS: place, chain, sample...); null for one
-- sent before this column, and kept as it was when the sweep or a wait sends it again.
ALTER TABLE replay_waiting ADD COLUMN reason TEXT;

-- A background job's (HOR-7772): the account's unproven runs after its proven point as it was sent, its backlog; the
-- owner's view adds them up. Null for every other job.
ALTER TABLE replay_waiting ADD COLUMN behind INTEGER;
