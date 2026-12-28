#!/bin/sh
# The online server's nightly backup on the box (HOR-8536, deploy/selfhost.md "Backups"), run by d2s-online-backup.timer
# while the server runs. Each SQLite file of the state (every account object, the gate, D1, the buckets' indexes) is
# copied by SQLite's online backup in a single step (python3's sqlite3 `backup(pages=-1)`: a consistent copy of that file
# page for page, rowids as they are, under one read transaction the server's writes go on beside in WAL), while the
# server goes on writing. Never the sqlite3 shell's `.backup`: it copies 100 pages a step and starts over whenever the
# file changes between steps, so live's D1 (5.7 GB, written all the time) never finished (26 Nov: 2.5 h at a full core,
# stopped). Never VACUUM INTO, which may number rowids anew. The buckets stay on R2 (not backed up here).
#
# Streamed (HOR-8913): each file is copied alone into one scratch file, added to the archive's tar stream and deleted
# before the next, so the disk never holds a second full copy of the state. On 1 Dec the old way (every file copied into
# a work folder first, 52 GB, then tarred) filled the 150 GB disk and live's server failed. What it needs at most: the
# largest file (live's D1) plus the archive. It starts only with that, the last archive's size again and MARGIN_GB free,
# and stops if the disk falls under FLOOR_GB during the run. The archive is written as .partial and named only once
# whole, so a cut run never leaves a file that looks like a backup; a cut run's leftovers are removed by the next.
#
# One archive, zstd, the KEEP newest kept on the box (the older removed before the night's starts, so the disk holds at
# most KEEP+1 while it's written) and, where RCLONE_DEST is set (an R2 bucket of the owner's, through rclone), sent off
# the box, kept there REMOTE_KEEP nights. KEEP is 1 (HOR-9281, 10 Dec: the box's disk can't grow, and each archive kept
# cost ~15 GB and ~0.8 GB more a day; R2 holds the other nights): last night's stays until tonight's is whole and sent,
# so a night whose send fails keeps both on the box. Each file is consistent on its own; across files, a copy is minutes wide (an
# object and D1 may differ by the calls in that window: the same as restoring D1 by Time Travel beside the objects as
# they stand).
#   deploy/selfhost/backup.sh [state dir] [backup dir]       default /var/lib/d2s-online /var/backups/d2s-online
#   restore: mkdir new && tar --zstd -xf <archive> -C new, then serve.mjs --state new (deploy/selfhost.md)
set -eu
STATE=${1:-/var/lib/d2s-online}
OUT=${2:-/var/backups/d2s-online}
KEEP=${KEEP:-1}
REMOTE_KEEP=${REMOTE_KEEP:-7}
MARGIN_GB=${MARGIN_GB:-10}
FLOOR_GB=${FLOOR_GB:-5}
stamp=$(date -u +%Y%m%dT%H%M%SZ)
archive="$OUT/d2s-online-$stamp.tar.zst"
part="$archive.partial"
scratch="$OUT/.copy-$stamp.sqlite"
mkdir -p "$OUT"
began=$(date +%s)
kb() { du -k "$1" | cut -f1; }

# A cut run's leftovers (the old work folders, a scratch copy, a .partial archive) first.
rm -rf "$OUT"/.work-* "$OUT"/.copy-*
rm -f "$OUT"/*.partial
trap 'rm -f "$scratch" "$scratch-journal" "$part"' EXIT

# The KEEP newest archives kept; the older ones go before tonight's is written.
ls -1t "$OUT"/d2s-online-*.tar.zst 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f

# Room for the largest file's scratch copy, an archive the size of the last one (the state's fifth with none yet) and
# the margin, or no backup tonight: a skipped night is a log line, a full disk is live down.
free_kb=$(df -Pk "$OUT" | awk 'NR == 2 { print $4 }')
largest_kb=$(find "$STATE" -name '*.sqlite' -type f -exec du -k {} + | sort -n | tail -1 | cut -f1)
last=$(ls -1t "$OUT"/d2s-online-*.tar.zst 2>/dev/null | head -1 || true)
if [ -n "$last" ]; then archive_kb=$(kb "$last"); else archive_kb=$(( $(du -sk "$STATE" | cut -f1) / 5 )); fi
need_kb=$(( ${largest_kb:-0} + archive_kb + MARGIN_GB * 1024 * 1024 ))
if [ "$free_kb" -lt "$need_kb" ]; then
  echo "{\"backup\":\"skipped\",\"why\":\"disk\",\"free_kb\":$free_kb,\"need_kb\":$need_kb}"
  exit 75
fi

# The stream: one file at a time into the scratch copy, into the tar, deleted; zstd writes the .partial.
files=$(python3 - "$STATE" "$part" "$scratch" "$FLOOR_GB" <<'PY'
import os, shutil, sqlite3, subprocess, sys, tarfile
state, part, scratch, floor_gb = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
floor = floor_gb * 1024 ** 3
zstd = subprocess.Popen(['zstd', '-q', '-T2', '-9', '-o', part], stdin=subprocess.PIPE)
files = 0
with tarfile.open(fileobj=zstd.stdin, mode='w|', format=tarfile.PAX_FORMAT) as tar:
    for root, dirs, names in os.walk(state):
        dirs.sort()
        for name in sorted(names):
            if not name.endswith('.sqlite'):
                continue
            if shutil.disk_usage(os.path.dirname(part)).free < floor:
                sys.exit(f'stopped: under {floor_gb} GB free on the backup disk after {files} files')
            path = os.path.join(root, name)
            src = sqlite3.connect(f'file:{path}?mode=ro', uri=True, timeout=60)
            dst = sqlite3.connect(scratch)
            src.backup(dst, pages=-1)
            dst.close(); src.close()
            tar.add(scratch, arcname='./' + os.path.relpath(path, state), recursive=False)
            os.unlink(scratch)
            files += 1
zstd.stdin.close()
if zstd.wait() != 0:
    sys.exit('zstd failed')
print(files)
PY
)
mv "$part" "$archive"
size=$(kb "$archive")
# Off the box (RCLONE_DEST, its remote set by RCLONE_CONFIG_* in /etc/d2s-online-backup.env): the night's archive sent,
# and the remote's older than REMOTE_KEEP nights deleted.
if [ -n "${RCLONE_DEST:-}" ]; then
  rclone copyto "$archive" "$RCLONE_DEST/$(basename "$archive")"
  rclone delete --min-age "${REMOTE_KEEP}d" --include "d2s-online-*.tar.zst" "$RCLONE_DEST"
fi
ls -1t "$OUT"/d2s-online-*.tar.zst | tail -n +$((KEEP + 1)) | xargs -r rm -f
echo "{\"backup\":\"$archive\",\"files\":$files,\"kb\":$size,\"seconds\":$(( $(date +%s) - began )),\"sent\":\"${RCLONE_DEST:-none}\"}"
