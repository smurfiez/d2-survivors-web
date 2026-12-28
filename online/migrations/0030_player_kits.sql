-- Players' apps replaying runs of other builds than their own (playerKits.ts, the owner's 23 Nov: the backlog was the
-- old build's): an app that fetches replay kits says so on its lease ask, and a job's second lease may be drawn from the
-- apps that do as well as from those on the job's own build. Safe under the Worker before it: it names the columns it
-- writes and reads, and never this one (its rows' `kits` stay null, read as an app on its own build alone).
ALTER TABLE player_askers ADD COLUMN kits INTEGER;
