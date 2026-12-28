-- Unproven runs' logs that never placed go 30 days after their run ended (HOR-9552, the owner's 19 Dec: "30 days";
-- replays.ts sweepLogs). An account object comes due for its sweep as its runs end or by log_sweeps' time, which before
-- this was set only for refused logs (90 days on): most objects had none, and the hourly cron never asked them. Every
-- account and mode that ended a run in run_facts' 30 days (live keeps 30 days of them, its logs since 21 Nov) comes due
-- now, and the hourly cron asks LOG_SWEEP_MOST of them an hour, each sweeping EXPIRE_MOST runs a pass (replayer.ts
-- sweepOldLogs); an object holding no runs answers so and its row goes. A due already sooner stays. Applied in the
-- update's hold, before the new server starts: a Worker before it, asked by the cron, would sweep only refused logs and
-- take these rows away again (no harm: each account's backlog would wait for its next run's end instead).
INSERT INTO log_sweeps (account, mode, due)
SELECT account, mode, 0 FROM run_facts WHERE true GROUP BY account, mode
ON CONFLICT (account, mode) DO UPDATE SET due = MIN(due, excluded.due);
