# Back up and restore

What the online server's backup holds, and how to get a player, or everything, back from it.

**Which restore do you need?**

| What happened | Do this |
|---|---|
| One player's save is damaged, and the account still exists | [One account's save](#one-accounts-save). No archive needed, and nobody else is touched |
| An account was deleted, or its last good day is too old | [Something only the archive has](#something-only-the-archive-has) |
| The database or many accounts are wrong | [The whole server](#the-whole-server). Everybody loses what they played since the backup |
| The box is dead | [A new box](#a-new-box) |

<!-- covers:
  deploy/selfhost/backup.sh
  deploy/selfhost/d2s-online-backup.service
  deploy/selfhost/d2s-online-backup.timer
  tools/selfhost/install-backup.sh
-->

## What is backed up, and what isn't

**The nightly archive.** `d2s-online-backup.timer` starts `deploy/selfhost/backup.sh` at 04:40 UTC while the server runs. It copies every SQLite file under `/var/lib/d2s-online` into one `d2s-online-<time>.tar.zst` in `/var/backups/d2s-online`:

- **the database (D1):** the accounts, sign-ins, boards, moderation log, waiting replays and the shut switch;
- **the account objects,** one file per account and mode: saves, runs and verdicts. The folders `shard-1`, `shard-2` and so on hold them;
- **the gate:** who is online.

Each file is whole on its own. The run takes minutes, so two files can differ by the calls in between.

**Each player's daily saves.** Apart from the archive, the server keeps every account's save as it stood at its first call of each day it played, the last 7 such days, in the runs bucket.

**Not backed up by any script.** Keep your own copy of these, away from the box:
- `/etc/d2s-online.env`. Without its `ADDRESS_KEY`, no email account can ever be found again, archive or not.
- `/etc/d2s-replay.env`, `/etc/d2s-online-backup.env`, and the certificates in `/etc/caddy/`.
- `.env.deploy` on your computer.
- The R2 buckets: run logs, simulations, replay kits and the daily saves. They stay on R2 and aren't copied anywhere.

**How many are kept.** One night on the box (`KEEP=1`), and seven at `RCLONE_DEST` (`REMOTE_KEEP=7`). Last night's archive stays on the box until tonight's is whole and sent.

### Why the script works the way it does

- **It never fills the disk.** It copies one file at a time, adds it to the archive and deletes the copy. It starts only with room for the largest file, another archive and 10 GB more. An older version copied everything first. On 1 December 2026 that filled the disk and took the server down for about an hour.
- **It never uses the `sqlite3` shell's `.backup`.** That starts again whenever the file changes, and on a busy 5.7 GB database it never finished. It never uses `VACUUM INTO` either, which may renumber rows.
- **It stays out of the players' way:** low priority, its own CPUs (`CPUAffinity=6-7` in the unit: change it for your box), and stopped after 2 hours.

## Setting it up

The timer's install is step 7 of [Set up a server](set-up-a-server.md#7-the-backups). To send the archives off the box, write `/etc/d2s-online-backup.env` (root, mode 600). The script reads `RCLONE_DEST`, and rclone reads its remote from `RCLONE_CONFIG_*`:

```
RCLONE_DEST=backups:<your backups bucket>
RCLONE_CONFIG_BACKUPS_TYPE=s3
RCLONE_CONFIG_BACKUPS_PROVIDER=Cloudflare
RCLONE_CONFIG_BACKUPS_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
RCLONE_CONFIG_BACKUPS_ACCESS_KEY_ID=<key>
RCLONE_CONFIG_BACKUPS_SECRET_ACCESS_KEY=<secret>
```

Give it a private bucket of its own, with a token for that bucket alone. The five `RCLONE_CONFIG_*` lines follow rclone's own naming and weren't tried for this page: run a backup by hand and look in the bucket.

**After a change to the script,** `sh tools/selfhost/install-backup.sh` puts it on the box at once, tests the newest archive, and plays a backup and a restore on a tiny state. It needs a `backup.sh` on the box already, which `tools/selfhost/box-image.sh` puts there.

## Looking at it

Every week, and after any change to the box:

```bash
ssh -i "$D2_DEPLOY_KEY" "$D2_SERVER_HOST" 'journalctl -u d2s-online-backup --since "3 days ago" --no-pager | grep backup; ls -lh /var/backups/d2s-online; df -h /var/lib'
```

- A good night ends with a line that has the archive's name, `files`, `kb`, `seconds` and `sent`. `"sent":"none"` means it never left the box.
- `"backup":"skipped","why":"disk"` means **no backup was made**. Free some disk.
- **Watch how both numbers grow.** The archive grew by about 0.8 GB a day at the original project's size. A full disk stops the server.

## One account's save

Nothing here touches another player, and online stays open. Find the account with `npm run online:mod -- look --name <name> --env live`.

1. **Which days there are:**
   ```bash
   npm run online:mod -- backups <account> --env live
   ```
2. **What it would change.** Without `--apply` this only prints. Pick the latest day from before the damage: everything the player did since that day's first call goes.
   ```bash
   npm run online:mod -- restore-save <account> <softcore|hardcore> --from <YYYY-MM-DD> --env live --reason "<what broke>"
   ```
3. **Put it back:** the same line with `--apply`. It's refused while a run is open.

To put back one hero and leave the rest, use `restore-hero`. The details are in [Restoring an account's save](../../deploy/online.md#restoring-an-accounts-save).

## Something only the archive has

For a deleted account, or a save older than its daily copies.

> **Two rules, both learned the hard way.**
> - **Prove which account it is before you restore anything.** Names change and players mix them up. An earlier restore put back the wrong account.
> - **Never unpack an archive on the live box.** It needs several times its own size on the server's disk, and it takes the disk from the players.

Work on another machine, with enough disk for the whole state: a 9.3 GB archive unpacked to 55 GB. The archive holds players' data, so delete it when you're done.

### 1. Take out the database alone

```bash
mkdir d1 && zstd -dc d2s-online-<time>.tar.zst | tar -xf - -C d1 './v3/d1/*'
```

With GNU tar (Linux), add `--wildcards` before the pattern. The database is the `.sqlite` file in `d1/v3/d1/miniflare-D1DatabaseObject/` that isn't `metadata.sqlite`.

### 2. Prove the account

The server keeps no email address, only its HMAC under `ADDRESS_KEY`. So ask the player for the address they signed in with, make the same HMAC, and look for it. Confirm first that they own the address: have them write to you from it.

Save this as `who.mjs`, outside the repo:

```js
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const address = readFileSync(0, 'utf8').normalize('NFC').trim().toLowerCase();
const hash = createHmac('sha256', process.env.ADDRESS_KEY).update(`email:${address}`).digest('hex');
const db = new DatabaseSync(process.argv[2], { readOnly: true });
console.log(db.prepare("SELECT id, name, state, datetime(created / 1000, 'unixepoch') AS made FROM accounts WHERE address = ?").all(hash));
```

Then, from the repo's root:

```bash
set -a; . ./.env.deploy; set +a
ADDRESS_KEY="$ONLINE_LIVE_ADDRESS_KEY" node who.mjs d1/v3/d1/miniflare-D1DatabaseObject/<file>.sqlite
```

Type the address, Enter, then Ctrl-D. One row is the account, and its `id` is what every later step uses. No row means the wrong address, the wrong key, or a night when the account didn't exist: try another night. Don't fall back on the name.

An account made with Google or Discord has a row in `identities` (`provider`, `subject`, `account`). It has an `address` too only if the provider said the email was verified. Without one, you need the player's id at that provider.

### 3. Read the save

Unpack the whole archive on that machine and start it sealed, as in [Testing a restore](#testing-a-restore), with the line `SELFHOST_MOVE=on` in its env file. Then ask for the account's object:

```bash
curl -s -H "authorization: Bearer <the sealed server's admin key>" "http://127.0.0.1:8799/v1/admin/selfhost/dump?id=<account>&mode=softcore" > softcore.json
```

That file is everything the object holds, as JSON.

### 4. Put it back

**No tool here puts a deleted account back on a live server, and nobody has tested a way.** What exists:

- `POST /v1/admin/selfhost/import` writes a dump into an account's object (`online/src/selfhostMove.ts`). It needs `SELFHOST_MOVE=on` on that server, the same build on both sides, and the account in the target's database. It refuses an object that already holds a save unless told to replace it. `tools/selfhost/move.ts --id <account>` runs both halves for an account that has the same id on both servers.
- A deleted account's row is gone from the database, and its object keeps a mark that refuses every call. The player signs up again and gets a new id. So the dump would have to go into the new account.

Try it on a beta server or a sealed copy first, start to finish, with the same steps. Turn `SELFHOST_MOVE` off on live as soon as you're done: it lets the admin key read and replace whole accounts.

## The whole server

Everybody loses what they played since that night's backup. Use it when the state is wrong for many players and no smaller repair fits.

1. **Shut online play and say why:** [Shutting online play](../../deploy/online.md#shutting-online-play).
2. **Get the archive** onto the box, from `/var/backups/d2s-online` or your backups bucket. Test it: `zstd -t <archive>`.
3. **Check the disk.** You need room for the unpacked state beside the current one. If there isn't, restore on [a new box](#a-new-box).
4. **Stop the server, then unpack and swap.** The shutdown makes this the one time you may unpack on the server's own box.
   ```bash
   systemctl stop d2s-online d2s-online-backup.timer
   mkdir /var/lib/d2s-online.new
   tar --zstd -xf <archive> -C /var/lib/d2s-online.new
   chown -R 1000:1000 /var/lib/d2s-online.new
   mv /var/lib/d2s-online /var/lib/d2s-online.old && mv /var/lib/d2s-online.new /var/lib/d2s-online
   systemctl start d2s-online d2s-online-backup.timer
   ```
   The files come out as root's. Without the `chown` the server can't open them.
5. **Check** every shard's `/health` on the box, then `/health` through Cloudflare.
6. **Shut again.** The switch is in the database, so it went back to what it was that night, which is open. Shut before players come in if you still have something to check.
7. **Open** when you're satisfied. Keep `/var/lib/d2s-online.old` until you're sure, then delete it: it takes as much disk as the server's state.

**The shard count must match.** The archive has the folders of the count the server ran with that night. If the unit's `--shards` has changed since, run `reshard.ts` with the server stopped before you start it: [Several cores](../../deploy/selfhost.md#several-cores).

**The code must not be older than the backup.** Migrations only add. A newer server's migrations can be applied to an older state with the command in [Set up a server, step 4](set-up-a-server.md#4-the-online-server).

## A new box

1. Follow [Set up a server](set-up-a-server.md), steps 2 to 5, with **your saved** `/etc/d2s-online.env`. Don't start `d2s-online` yet, and leave the `api` record alone.
2. Unpack the newest archive into `/var/lib/d2s-online` and run `chown -R 1000:1000` on it.
3. Start the server, check every port, then point the `api` record at the new box. An Origin CA certificate names your domain, not the address, so the saved one works.
4. Set `D2_SERVER_HOST` in `.env.deploy`, and install the backup timer.

If a watchdog is installed, pause it first (`deploy/watchdog.sh pause`): it would keep trying to wake the dead box.

## Testing a restore

**Do this before you have players, and again after any change to the backup or the server's storage.** A backup nobody has restored is only a hope. Use another machine, never the live box.

1. **Get the newest archive** and test it: `zstd -t <archive>`.
2. **Unpack all of it:**
   ```bash
   mkdir /tmp/restore && zstd -dc <archive> | tar -xf - -C /tmp/restore
   ```
3. **Write an env file with no real secret,** so the copy can't reach a bucket, a player or a mailbox. Save it as `/tmp/sealed.env`:
   ```
   SESSION_KEY=sealed-session
   ADDRESS_KEY=sealed-address
   ADMIN_KEY=sealed-admin-key-of-32-letters-or-more
   REPLAY_PLACE=off
   ```
   The admin key has to be 32 letters or longer, or every admin call answers "No such call."
4. **Start it sealed,** from a checkout of the commit live runs, with live's shard count:
   ```bash
   node online/build.ts
   node online/selfhost/serve.mjs --state /tmp/restore --env-file /tmp/sealed.env --shards <N> --no-crons --local-r2
   ```
   `--no-crons` keeps the sweeps from running. `--local-r2` gives it empty buckets on your disk. If the checkout has an `online/.dev.vars`, move it away first: wrangler reads it too, and a key in it would reach the copy.
5. **Check** every port's `/health` (8799 up to 8799 + N − 1), then look up an account you know:
   ```bash
   curl -s -H 'authorization: Bearer sealed-admin-key-of-32-letters-or-more' "http://127.0.0.1:8799/v1/admin/account?name=<name>"
   ```
6. **Stop it and delete** the copy, the archive and the env file.

On the original box, an archive of 9.26 GB took 24 s to test and 82 s to unpack into 55 GB and 16,159 files, and all shards answered 47 s after the start. Write down your own times: they tell you how long a real restore takes.
