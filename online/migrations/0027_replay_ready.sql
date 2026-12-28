-- The replays waiting for room stay in D1, not on the queue (HOR-8473; 22 Nov, live: 38,000 messages queued, nearly all
-- jobs sent again every 30 s to 5 minutes while they waited, and a locked Hardcore hero's tail sat 1.5 h behind them).
-- `ready`: null while a message for the job is on the queue or a place plays it; set where the job waits parked, the
-- time from which a pull may send it (replayCost.ts park, pullable; replayer.ts pullReplays). `long`: a job past what
-- the Worker waits on that plays in the box's spare room alone (HOR-8399), so a pull for the owner's PC's room alone
-- never sends it. `pulled`: when a pull sent its message (ms), null for a message its object or a collect sent: a pull
-- counts its own messages untaken against the room, never a job's first, which parks (below a place's priority). The
-- index is the pull's: the parked jobs by priority, then by age.
-- Safe under the Worker before it: it names the columns it writes and never reads these; a job it sends again comes with
-- `ready` left as it was, which the Worker after it reads as parked and sends by a pull.
ALTER TABLE replay_waiting ADD COLUMN ready INTEGER;
ALTER TABLE replay_waiting ADD COLUMN long INTEGER;
ALTER TABLE replay_waiting ADD COLUMN pulled INTEGER;
CREATE INDEX replay_waiting_ready ON replay_waiting (priority DESC, asked) WHERE ready IS NOT NULL;
