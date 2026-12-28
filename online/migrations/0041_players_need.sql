-- HOR-9052 phase 1: how many apps a players' job needs before it settles (src/playerReplays.ts needNow): 2 as today, or 3
-- while the dial that asked for it is still on, read again each time, so a dial set back to its default lets go of the
-- jobs it raised (the review of 3 Dec: a stored 3 kept waiting for a third app with the dial off).
--   need:   the apps its players' refusal asks (`player-refuse` at 3 raises a job two apps parted alike on); 2 otherwise.
--   top:    1 where it was first leased as a top 10 place's with `player-top-apps` at 3.
--   strict: 1 where its account object escalated it as it was first leased (`refused-escalate`): three established apps
--           and the box's audit before it counts, never a top 10 place's audit after.
-- The Worker before it never reads them, and every row it leaves has the defaults.
ALTER TABLE player_jobs ADD COLUMN need INTEGER NOT NULL DEFAULT 2;
ALTER TABLE player_jobs ADD COLUMN top INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_jobs ADD COLUMN strict INTEGER NOT NULL DEFAULT 0;
