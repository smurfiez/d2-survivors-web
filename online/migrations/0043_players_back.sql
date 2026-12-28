-- HOR-9128 (the lead's and the owner's 5 Dec): the jobs the box holds for nothing a replay said go back to players' apps,
-- once. On 5 Dec from 02:00 UTC two in three leases never reached their app and were given up at its next ask
-- (HOR-9127): at 14:25 CET the Terror boards' and The Siege's top 10 places alone had 1,496 jobs with the box for a
-- lost lease, 432 more whose second app never came (`no partner in time`), and 192 a box pull took with no player ever
-- asked (HOR-9102's let-go passes a pulled job by).
--
-- Here, only what the Worker's code needs, so it applies at the same restart as HOR-9127's: no row is changed. The
-- repair itself is a command run later with no restart (`online-mod players-back`, playerReplays.ts `playersBack`),
-- once HOR-9127 is live and leases come back as before.
--
-- `back`: a job the box took (`taken`) that goes back to players if the box hasn't started it. The Worker stops asking
-- for it, the box drops it unplayed, and only once the box no longer holds it is it handed back (replayer.ts `markedBack`,
-- playerReplays.ts `backToPlayers`); one the box started meanwhile stays its own, its mark cleared.
-- Under the Worker before it: `back` read nowhere. docs/reference/online.md "Players' replays" says how to hand the
-- repair's jobs to the box on a rollback.
ALTER TABLE replay_waiting ADD COLUMN back INTEGER;
-- The marked ones read by their own small index (the Worker reads them once a minute).
CREATE INDEX IF NOT EXISTS replay_waiting_back ON replay_waiting (job) WHERE back = 1;
