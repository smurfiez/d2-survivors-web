-- The alerts that reach the owner when players are blocked (HOR-7874, src/alerts.ts and src/opsCheck.ts). Safe under
-- the Worker before it: it names the columns it writes in both tables, and reads none of these.

-- Run starts refused for want of their simulation (account.ts, 426 `no_simulation`), by the minute, beside the answers:
-- the `starts-refused` alert. Each counted as it's refused, one write each (normally none).
ALTER TABLE answer_minutes ADD COLUMN refused INTEGER NOT NULL DEFAULT 0;

-- Whether an alert started as players blocked (alerts.ts BLOCKING, its dial above 0): its reminders and its clear go
-- where its start went (the owner's email on staging), never a clear for a start he wasn't sent.
ALTER TABLE alerts ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;

-- ms: when a players-blocked alert first measured fine again; null while it fires. It's sent as cleared once it has
-- stayed fine `clear-minutes`, so one flapping is one incident.
ALTER TABLE alerts ADD COLUMN fine INTEGER;
