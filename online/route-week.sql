-- The observation week of HOR-9409's switches (docs/reference/online.md "Work refused for copies"): read-only, on live's
-- D1 (on the AX42, `sqlite3 -readonly` on its file, spaced like any admin read). Nothing in route_minutes names who called.
--
-- How to read them:
-- - Every call is counted once by its answer (outcomes not starting `would-`): those are the denominators.
-- - A call a switch at `count` would refuse is counted once more, by what came of it: `would-<switch>` (answered, the
--   work done: what enforcing would spare), `-rejected` (a 4xx anyway), `-error` (a 5xx), `would-origin-session`
--   (the cookie session's own origin check refused it already). `would-both` is the overlap of the two switches,
--   already inside each: never add it.
-- - These are calls, not CPU or bandwidth. `bytes` sums only answers that said their length; `sized` says how many
--   did. Read bytes as "at least", with the share of calls they cover beside them.

-- 1. Each day, each switch: what it would refuse, by what came of it.
SELECT date(minute * 60, 'unixepoch') AS day,
  CASE WHEN outcome LIKE 'would-origin%' THEN 'ORIGIN_EARLY' WHEN outcome LIKE 'would-foreign%' THEN 'FOREIGN_RUNS' ELSE 'both' END AS switch,
  SUM(CASE WHEN outcome IN ('would-origin', 'would-foreign') THEN n ELSE 0 END) AS served_would_spare,
  SUM(CASE WHEN outcome LIKE '%-rejected' THEN n ELSE 0 END) AS rejected_anyway,
  SUM(CASE WHEN outcome LIKE '%-error' THEN n ELSE 0 END) AS errors,
  SUM(CASE WHEN outcome = 'would-origin-session' THEN n ELSE 0 END) AS session_refused_already,
  SUM(CASE WHEN outcome = 'would-both' THEN n ELSE 0 END) AS overlap
FROM route_minutes
WHERE minute >= CAST(strftime('%s', 'now') AS INTEGER) / 60 - 7 * 1440 AND outcome LIKE 'would-%'
GROUP BY day, switch ORDER BY day, switch;

-- 2. The week by class: all calls, and the share ORIGIN_EARLY would spare (served calls), with the bytes known.
SELECT class,
  SUM(CASE WHEN outcome NOT LIKE 'would-%' THEN n ELSE 0 END) AS calls,
  SUM(CASE WHEN outcome = 'would-origin' THEN n ELSE 0 END) AS would_spare,
  ROUND(100.0 * SUM(CASE WHEN outcome = 'would-origin' THEN n ELSE 0 END) / MAX(1, SUM(CASE WHEN outcome NOT LIKE 'would-%' THEN n ELSE 0 END)), 2) AS pct_of_calls,
  SUM(CASE WHEN outcome = 'would-origin' THEN bytes ELSE 0 END) AS would_spare_bytes_known,
  SUM(CASE WHEN outcome = 'would-origin' THEN sized ELSE 0 END) AS would_spare_calls_sized,
  SUM(CASE WHEN outcome = 'refused-session-origin' THEN n ELSE 0 END) AS session_check_refused
FROM route_minutes
WHERE minute >= CAST(strftime('%s', 'now') AS INTEGER) / 60 - 7 * 1440
GROUP BY class ORDER BY would_spare DESC;

-- 3. Run starts each day: all of them, those FOREIGN_RUNS would refuse by what came of them, and the kits.
SELECT date(minute * 60, 'unixepoch') AS day,
  SUM(CASE WHEN class = 'run-start' AND outcome NOT LIKE 'would-%' THEN n ELSE 0 END) AS starts,
  SUM(CASE WHEN class = 'run-start' AND outcome = 'would-foreign' THEN n ELSE 0 END) AS foreign_started,
  SUM(CASE WHEN class = 'run-start' AND outcome IN ('would-foreign-rejected', 'would-foreign-error') THEN n ELSE 0 END) AS foreign_failed_anyway,
  SUM(CASE WHEN class = 'replay-kit' AND outcome = 'ok' THEN n ELSE 0 END) AS kits_served,
  SUM(CASE WHEN class = 'replay-kit' AND outcome = 'kit-refused' THEN n ELSE 0 END) AS kits_refused
FROM route_minutes
WHERE minute >= CAST(strftime('%s', 'now') AS INTEGER) / 60 - 7 * 1440
GROUP BY day ORDER BY day;

-- 4. The busiest minutes of calls ORIGIN_EARLY would spare (a copy's burst, or a steady trickle?).
SELECT datetime(minute * 60, 'unixepoch') AS at, SUM(n) AS calls FROM route_minutes
WHERE outcome = 'would-origin' AND minute >= CAST(strftime('%s', 'now') AS INTEGER) / 60 - 7 * 1440
GROUP BY minute ORDER BY calls DESC LIMIT 10;
