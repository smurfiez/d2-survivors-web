-- When a consumer took a placing job's latest message to play it (HOR-7983): a placing job counts as waiting, and the
-- jobs below a place step aside for it (replayCost.ts placingWaits), only while its message is sent and not yet taken.
-- One playing on the box no longer holds the rest back. Cleared each time its message goes again (a wait for the box,
-- the sweep). Null for every job below a place. Safe under the Worker before it: it names the columns it writes and
-- never reads this one.
ALTER TABLE replay_waiting ADD COLUMN taken INTEGER;
