-- The flagged accounts' tallies (GET /v1/admin/flagged with no `days`, moderation.ts flaggedNow), kept as the log's
-- lines come and go, so the list never reads the whole log: 13-14 Dec, live, each look read the replays' flags of all
-- time, ~1.6M rows and 0.6-1.2 s of shard 0's one thread, 105 times in two days.
--
-- A line counts where the flagged list counts it: the replays' flags (moderation.ts FLAGS, which
-- online/test/moderationFlags.test.ts holds this list to) and the clock's speed stops. Each account's counts by kind,
-- all its lines, and its latest line's id. The log's lines are never changed, only written and, past two years, deleted
-- (sweepModeration). Safe under the Worker before it: it writes the log as ever, and the triggers keep the tallies.
-- In the update's hold: filled from the log by its actor index, the flags' lines alone.
CREATE TABLE moderation_flags (
  account TEXT PRIMARY KEY,
  total INTEGER NOT NULL,
  flags INTEGER NOT NULL,
  errors INTEGER NOT NULL,
  silent INTEGER NOT NULL,
  refused INTEGER NOT NULL,
  speed INTEGER NOT NULL,
  modified INTEGER NOT NULL,
  canaries INTEGER NOT NULL,
  last INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX moderation_flags_last ON moderation_flags (last);

INSERT INTO moderation_flags (account, total, flags, errors, silent, refused, speed, modified, canaries, last)
  SELECT account, COUNT(*), SUM(action = 'flag'), SUM(action = 'replay-error'), SUM(action = 'silent-end'), SUM(action = 'refused'),
    SUM(action = 'speed'), SUM(action = 'modified'), SUM(action IN ('canary', 'player-apart', 'player-audit')), MAX(id)
  FROM moderation INDEXED BY moderation_actor
  WHERE account IS NOT NULL
    AND ((actor = 'replays' AND action IN ('flag', 'replay-error', 'silent-end', 'refused', 'modified', 'canary', 'player-apart', 'player-audit', 'apps-against', 'players-refused', 'foreign-app'))
      OR (actor = 'runs' AND action = 'speed'))
  GROUP BY account;

CREATE TRIGGER moderation_flag_in AFTER INSERT ON moderation
WHEN NEW.account IS NOT NULL
  AND ((NEW.actor = 'replays' AND NEW.action IN ('flag', 'replay-error', 'silent-end', 'refused', 'modified', 'canary', 'player-apart', 'player-audit', 'apps-against', 'players-refused', 'foreign-app'))
    OR (NEW.actor = 'runs' AND NEW.action = 'speed'))
BEGIN
  INSERT INTO moderation_flags (account, total, flags, errors, silent, refused, speed, modified, canaries, last)
    VALUES (NEW.account, 1, NEW.action = 'flag', NEW.action = 'replay-error', NEW.action = 'silent-end', NEW.action = 'refused', NEW.action = 'speed',
      NEW.action = 'modified', NEW.action IN ('canary', 'player-apart', 'player-audit'), NEW.id)
    ON CONFLICT (account) DO UPDATE SET total = total + 1, flags = flags + excluded.flags, errors = errors + excluded.errors, silent = silent + excluded.silent,
      refused = refused + excluded.refused, speed = speed + excluded.speed, modified = modified + excluded.modified, canaries = canaries + excluded.canaries,
      last = MAX(last, excluded.last);
END;

-- A line swept: its counts taken off, its account's latest read again by the account's index where it was the latest.
CREATE TRIGGER moderation_flag_out AFTER DELETE ON moderation
WHEN OLD.account IS NOT NULL
  AND ((OLD.actor = 'replays' AND OLD.action IN ('flag', 'replay-error', 'silent-end', 'refused', 'modified', 'canary', 'player-apart', 'player-audit', 'apps-against', 'players-refused', 'foreign-app'))
    OR (OLD.actor = 'runs' AND OLD.action = 'speed'))
BEGIN
  UPDATE moderation_flags SET total = total - 1, flags = flags - (OLD.action = 'flag'), errors = errors - (OLD.action = 'replay-error'),
    silent = silent - (OLD.action = 'silent-end'), refused = refused - (OLD.action = 'refused'), speed = speed - (OLD.action = 'speed'),
    modified = modified - (OLD.action = 'modified'), canaries = canaries - (OLD.action IN ('canary', 'player-apart', 'player-audit'))
    WHERE account = OLD.account;
  DELETE FROM moderation_flags WHERE account = OLD.account AND total = 0;
  UPDATE moderation_flags SET last = COALESCE((SELECT MAX(m.id) FROM moderation m INDEXED BY moderation_account WHERE m.account = OLD.account
      AND ((m.actor = 'replays' AND m.action IN ('flag', 'replay-error', 'silent-end', 'refused', 'modified', 'canary', 'player-apart', 'player-audit', 'apps-against', 'players-refused', 'foreign-app'))
        OR (m.actor = 'runs' AND m.action = 'speed'))), 0)
    WHERE account = OLD.account AND last = OLD.id;
END;
