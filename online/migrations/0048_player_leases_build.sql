-- A lease's build, written as it's handed out (HOR-9409's second review): the kit route asks it of the lease itself,
-- so a made canary's kit stays its app's for the lease and its grace even once the job it was made from is judged by
-- the box and leaves replay_waiting (replayCost.ts forgetJob). Leases from before have none, and are matched by their
-- job as before (playerKits.ts kitAllowed). Adding a column with no default rewrites nothing: instant at any size.
-- Safe under the Worker before it: its INSERTs name their columns, and this one is nullable.
ALTER TABLE player_leases ADD COLUMN build TEXT;
