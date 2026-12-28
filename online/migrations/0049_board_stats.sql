-- The leaderboard's statistics as running counts (GET /v1/lb/stats, boards.ts `stats`), kept by triggers as board_runs
-- and accounts change, so a read of them never counts the boards' rows. 14 Dec, live, 16:57-17:02: four reads of /stats
-- each counted Softcore's every row, 3.9M rows read a statement; its per-day count read each row's `ended` from the
-- table itself, and once the table fell out of the page cache each took 67-83 s of shard 0's one thread, every
-- player's call waiting behind it (four stalls of 71-86 s, ~130 players dropped). It had read 10 s on 12 and 13 Dec.
--
-- What they count is the rows anyone sees (the old WHERE with no viewer): a mode's rows not being checked, shown, of an
-- active account. The viewer's own rows beyond those (hidden, or her account hidden or banned) are added as she reads,
-- from her account's own rows. Each count stays exact by construction: every write to board_runs or to an account's
-- state, by any code, old or new, goes through these triggers in the same statement. A row's count leaves when it
-- leaves the set and comes back when it's back; a count at 0 is deleted, so each MAX and each COUNT of players reads
-- only what is there.
--
-- Safe under the Worker before it (a rollback): it reads and writes board_runs and accounts as ever, and the triggers
-- keep the counts with its writes too. One write needs care: an INSERT OR REPLACE into board_runs that replaces a row
-- deletes it without its trigger (SQLite fires delete triggers on REPLACE only with recursive_triggers), so no code
-- writes board_runs so (boardReset.ts' undo deletes first; tests/boardStats.test.ts holds it).
--
-- In the update's hold: the counts filled from the partial index of the rows anyone sees (board_runs_tiers, migration
-- 0029: mode, tier, account, proof, hidden, time, level, ended, class), never the table's records.

-- A mode's visible runs and its players (accounts with one at least).
CREATE TABLE board_stat_modes (mode TEXT PRIMARY KEY, runs INTEGER NOT NULL DEFAULT 0, players INTEGER NOT NULL DEFAULT 0);
-- Each class's runs and players in a mode.
CREATE TABLE board_stat_classes (mode TEXT NOT NULL, class TEXT NOT NULL, runs INTEGER NOT NULL DEFAULT 0, players INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (mode, class));
-- Each class's runs a tier: a class's furthest tier is its key's last.
CREATE TABLE board_stat_tiers (mode TEXT NOT NULL, class TEXT NOT NULL, tier INTEGER NOT NULL, runs INTEGER NOT NULL, PRIMARY KEY (mode, class, tier));
-- Each tier's runs, every class.
CREATE TABLE board_stat_tier_runs (mode TEXT NOT NULL, tier INTEGER NOT NULL, runs INTEGER NOT NULL, PRIMARY KEY (mode, tier));
-- Each day's runs a class (the day the run ended, UTC).
CREATE TABLE board_stat_days (mode TEXT NOT NULL, day TEXT NOT NULL, class TEXT NOT NULL, runs INTEGER NOT NULL, PRIMARY KEY (mode, day, class));
-- Each day's runs a class and tier: that day's furthest tier is its key's last.
CREATE TABLE board_stat_day_tiers (mode TEXT NOT NULL, day TEXT NOT NULL, class TEXT NOT NULL, tier INTEGER NOT NULL, runs INTEGER NOT NULL, PRIMARY KEY (mode, day, class, tier));
-- Each account's runs a class: a row is a player of that class.
CREATE TABLE board_stat_players (mode TEXT NOT NULL, account TEXT NOT NULL, class TEXT NOT NULL, runs INTEGER NOT NULL, PRIMARY KEY (mode, account, class));
-- Each account's classes with a run: a row is a player of the mode.
CREATE TABLE board_stat_accounts (mode TEXT NOT NULL, account TEXT NOT NULL, classes INTEGER NOT NULL, PRIMARY KEY (mode, account));

-- The counts as they stand, from the rows anyone sees (a table of its own for the fill, dropped after it).
CREATE TABLE board_stat_seen AS
  SELECT b.mode, b.account, b.class, b.tier, date(b.ended / 1000, 'unixepoch') AS day, COUNT(*) AS runs
  FROM board_runs b INDEXED BY board_runs_tiers JOIN accounts a ON a.id = b.account
  WHERE b.proof != 'checking' AND b.hidden = 0 AND a.state = 'active'
  GROUP BY b.mode, b.account, b.class, b.tier, day;
INSERT INTO board_stat_players (mode, account, class, runs) SELECT mode, account, class, SUM(runs) FROM board_stat_seen GROUP BY mode, account, class;
INSERT INTO board_stat_accounts (mode, account, classes) SELECT mode, account, COUNT(*) FROM board_stat_players GROUP BY mode, account;
INSERT INTO board_stat_tiers (mode, class, tier, runs) SELECT mode, class, tier, SUM(runs) FROM board_stat_seen GROUP BY mode, class, tier;
INSERT INTO board_stat_tier_runs (mode, tier, runs) SELECT mode, tier, SUM(runs) FROM board_stat_tiers GROUP BY mode, tier;
INSERT INTO board_stat_day_tiers (mode, day, class, tier, runs) SELECT mode, day, class, tier, SUM(runs) FROM board_stat_seen GROUP BY mode, day, class, tier;
INSERT INTO board_stat_days (mode, day, class, runs) SELECT mode, day, class, SUM(runs) FROM board_stat_day_tiers GROUP BY mode, day, class;
INSERT INTO board_stat_classes (mode, class, runs, players)
  SELECT t.mode, t.class, t.runs, (SELECT COUNT(*) FROM board_stat_players p WHERE p.mode = t.mode AND p.class = t.class)
  FROM (SELECT mode, class, SUM(runs) AS runs FROM board_stat_tiers GROUP BY mode, class) t;
INSERT INTO board_stat_modes (mode, runs, players)
  SELECT t.mode, t.runs, (SELECT COUNT(*) FROM board_stat_accounts c WHERE c.mode = t.mode)
  FROM (SELECT mode, SUM(runs) AS runs FROM board_stat_classes GROUP BY mode) t;
DROP TABLE board_stat_seen;

-- One run joining (n = 1) or leaving (n = -1) the rows anyone sees: every count it's in moves by n.
CREATE VIEW board_stat_delta AS SELECT '' AS mode, '' AS account, '' AS class, 0 AS tier, '' AS day, 0 AS n WHERE 0;
CREATE TRIGGER board_stat_delta_apply INSTEAD OF INSERT ON board_stat_delta
BEGIN
  INSERT INTO board_stat_modes (mode, runs) VALUES (NEW.mode, NEW.n) ON CONFLICT (mode) DO UPDATE SET runs = runs + excluded.runs;
  INSERT INTO board_stat_classes (mode, class, runs) VALUES (NEW.mode, NEW.class, NEW.n) ON CONFLICT (mode, class) DO UPDATE SET runs = runs + excluded.runs;
  INSERT INTO board_stat_tiers (mode, class, tier, runs) VALUES (NEW.mode, NEW.class, NEW.tier, NEW.n) ON CONFLICT (mode, class, tier) DO UPDATE SET runs = runs + excluded.runs;
  DELETE FROM board_stat_tiers WHERE mode = NEW.mode AND class = NEW.class AND tier = NEW.tier AND runs = 0;
  INSERT INTO board_stat_tier_runs (mode, tier, runs) VALUES (NEW.mode, NEW.tier, NEW.n) ON CONFLICT (mode, tier) DO UPDATE SET runs = runs + excluded.runs;
  DELETE FROM board_stat_tier_runs WHERE mode = NEW.mode AND tier = NEW.tier AND runs = 0;
  INSERT INTO board_stat_days (mode, day, class, runs) VALUES (NEW.mode, NEW.day, NEW.class, NEW.n) ON CONFLICT (mode, day, class) DO UPDATE SET runs = runs + excluded.runs;
  DELETE FROM board_stat_days WHERE mode = NEW.mode AND day = NEW.day AND class = NEW.class AND runs = 0;
  INSERT INTO board_stat_day_tiers (mode, day, class, tier, runs) VALUES (NEW.mode, NEW.day, NEW.class, NEW.tier, NEW.n) ON CONFLICT (mode, day, class, tier) DO UPDATE SET runs = runs + excluded.runs;
  DELETE FROM board_stat_day_tiers WHERE mode = NEW.mode AND day = NEW.day AND class = NEW.class AND tier = NEW.tier AND runs = 0;
  -- Last, so the players' triggers below find the class's and the mode's rows there.
  INSERT INTO board_stat_players (mode, account, class, runs) VALUES (NEW.mode, NEW.account, NEW.class, NEW.n) ON CONFLICT (mode, account, class) DO UPDATE SET runs = runs + excluded.runs;
  DELETE FROM board_stat_players WHERE mode = NEW.mode AND account = NEW.account AND class = NEW.class AND runs = 0;
END;

-- A player of a class comes and goes with her first and last run of it; a player of the mode with her first and last class.
CREATE TRIGGER board_stat_player_in AFTER INSERT ON board_stat_players
BEGIN
  UPDATE board_stat_classes SET players = players + 1 WHERE mode = NEW.mode AND class = NEW.class;
  INSERT INTO board_stat_accounts (mode, account, classes) VALUES (NEW.mode, NEW.account, 1) ON CONFLICT (mode, account) DO UPDATE SET classes = classes + 1;
END;
CREATE TRIGGER board_stat_player_out AFTER DELETE ON board_stat_players
BEGIN
  UPDATE board_stat_classes SET players = players - 1 WHERE mode = OLD.mode AND class = OLD.class;
  UPDATE board_stat_accounts SET classes = classes - 1 WHERE mode = OLD.mode AND account = OLD.account;
  DELETE FROM board_stat_accounts WHERE mode = OLD.mode AND account = OLD.account AND classes = 0;
END;
CREATE TRIGGER board_stat_account_in AFTER INSERT ON board_stat_accounts
BEGIN
  UPDATE board_stat_modes SET players = players + 1 WHERE mode = NEW.mode;
END;
CREATE TRIGGER board_stat_account_out AFTER DELETE ON board_stat_accounts
BEGIN
  UPDATE board_stat_modes SET players = players - 1 WHERE mode = OLD.mode;
END;

-- A board row written, changed or deleted: its old self leaves the counts where anyone saw it, its new self joins.
CREATE TRIGGER board_stat_run_in AFTER INSERT ON board_runs
WHEN NEW.proof != 'checking' AND NEW.hidden = 0 AND (SELECT state FROM accounts WHERE id = NEW.account) = 'active'
BEGIN
  INSERT INTO board_stat_delta (mode, account, class, tier, day, n) VALUES (NEW.mode, NEW.account, NEW.class, NEW.tier, date(NEW.ended / 1000, 'unixepoch'), 1);
END;
CREATE TRIGGER board_stat_run_out AFTER DELETE ON board_runs
WHEN OLD.proof != 'checking' AND OLD.hidden = 0 AND (SELECT state FROM accounts WHERE id = OLD.account) = 'active'
BEGIN
  INSERT INTO board_stat_delta (mode, account, class, tier, day, n) VALUES (OLD.mode, OLD.account, OLD.class, OLD.tier, date(OLD.ended / 1000, 'unixepoch'), -1);
END;
-- Only where what it counts by changed: a proof from proven to refused, or a new time, moves nothing.
CREATE TRIGGER board_stat_run_change AFTER UPDATE ON board_runs
WHEN ((OLD.proof != 'checking' AND OLD.hidden = 0) IS NOT (NEW.proof != 'checking' AND NEW.hidden = 0))
  OR OLD.mode IS NOT NEW.mode OR OLD.account IS NOT NEW.account OR OLD.class IS NOT NEW.class OR OLD.tier IS NOT NEW.tier OR OLD.ended IS NOT NEW.ended
BEGIN
  INSERT INTO board_stat_delta (mode, account, class, tier, day, n)
    SELECT OLD.mode, OLD.account, OLD.class, OLD.tier, date(OLD.ended / 1000, 'unixepoch'), -1
    WHERE OLD.proof != 'checking' AND OLD.hidden = 0 AND (SELECT state FROM accounts WHERE id = OLD.account) = 'active';
  INSERT INTO board_stat_delta (mode, account, class, tier, day, n)
    SELECT NEW.mode, NEW.account, NEW.class, NEW.tier, date(NEW.ended / 1000, 'unixepoch'), 1
    WHERE NEW.proof != 'checking' AND NEW.hidden = 0 AND (SELECT state FROM accounts WHERE id = NEW.account) = 'active';
END;

-- An account hidden, banned or shown again (moderation.ts, replays.ts), made or deleted: its shown rows, read by its
-- account's index, leave or join the counts.
CREATE TRIGGER board_stat_account_state AFTER UPDATE OF state ON accounts
WHEN (OLD.state IS 'active') != (NEW.state IS 'active')
BEGIN
  INSERT INTO board_stat_delta (mode, account, class, tier, day, n)
    SELECT mode, account, class, tier, date(ended / 1000, 'unixepoch'), CASE WHEN NEW.state IS 'active' THEN 1 ELSE -1 END
    FROM board_runs INDEXED BY board_runs_account WHERE account = NEW.id AND proof != 'checking' AND hidden = 0;
END;
CREATE TRIGGER board_stat_account_made AFTER INSERT ON accounts
WHEN NEW.state IS 'active'
BEGIN
  INSERT INTO board_stat_delta (mode, account, class, tier, day, n)
    SELECT mode, account, class, tier, date(ended / 1000, 'unixepoch'), 1
    FROM board_runs INDEXED BY board_runs_account WHERE account = NEW.id AND proof != 'checking' AND hidden = 0;
END;
CREATE TRIGGER board_stat_account_gone AFTER DELETE ON accounts
WHEN OLD.state IS 'active'
BEGIN
  INSERT INTO board_stat_delta (mode, account, class, tier, day, n)
    SELECT mode, account, class, tier, date(ended / 1000, 'unixepoch'), -1
    FROM board_runs INDEXED BY board_runs_account WHERE account = OLD.id AND proof != 'checking' AND hidden = 0;
END;
