-- The reset's archive read by its board (online/src/retire.ts topHero, the owner's 28 Nov): whether a hero was in the
-- top 100 of a board past the reset's tier before it counts the other players' clears faster on that board, which
-- board_runs_reset held by account and reset alone. Made before the release's reset fills it (empty on live till then).
CREATE INDEX IF NOT EXISTS board_runs_reset_board ON board_runs_reset (mode, tier, class, time);
-- Safe under the Worker before it: it reads and writes board_runs_reset as ever.
