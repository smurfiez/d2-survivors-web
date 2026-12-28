#!/bin/sh
# deploy/selfhost/backup.sh put on the box at once as /root/d2s-online/backup.sh, the one d2s-online-backup.timer runs,
# without a server update (HOR-8913; otherwise the next update-live.sh's box-image.sh carries it). From a person's
# terminal in a checkout with .env.deploy:
#   sh tools/selfhost/install-backup.sh
# 1. the box's copy kept as backup.sh.before-<stamp>; refuses while a backup runs;
# 2. the new one put in place in one rename;
# 3. the newest archive tested (zstd -t): a cut one, named like a whole one, renamed .partial so the next run removes it
#    and the KEEP count never counts it (1 Dec's 20261201T044001Z);
# 4. the new script played on a tiny state in a temporary folder and restored, so the box's python, tar and zstd are known
#    to work before tonight's run.
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENV_FILE=${ENV_FILE:-$ROOT/.env.deploy}
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE (docs/setup/README.md): pass yours as ENV_FILE=<path>." >&2; exit 1; }
set -a; . "$ENV_FILE"; set +a
# The online server's box (docs/runbooks/set-up-a-server.md): D2_SERVER_HOST, else D2_REPLAY_HOST, the box both ran on till the AX42.
D2_SERVER_HOST=${D2_SERVER_HOST:-${D2_REPLAY_HOST:-}}; export D2_SERVER_HOST
: "${D2_DEPLOY_KEY:?.env.deploy needs D2_DEPLOY_KEY}" "${D2_SERVER_HOST:?.env.deploy needs D2_SERVER_HOST (or D2_REPLAY_HOST)}"
box() { ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$D2_SERVER_HOST" "$@"; }
SRC="$ROOT/deploy/selfhost/backup.sh"
OUT=/var/backups/d2s-online

echo "== 1. the box's backup.sh kept"
box "systemctl is-active -q d2s-online-backup && { echo '  a backup is running: try again once it ends' >&2; exit 1; }
  cp -p /root/d2s-online/backup.sh /root/d2s-online/backup.sh.before-\$(date -u +%Y%m%dT%H%M%SZ) && echo '  kept'"

echo "== 2. the new one in place"
box "cat > /root/d2s-online/backup.sh.new && chmod 755 /root/d2s-online/backup.sh.new && mv /root/d2s-online/backup.sh.new /root/d2s-online/backup.sh && md5sum /root/d2s-online/backup.sh" < "$SRC"
echo "  here: $(md5 -q "$SRC" 2>/dev/null || md5sum "$SRC" | cut -d' ' -f1)"

echo "== 3. the newest archive tested"
box "f=\$(ls -1t $OUT/d2s-online-*.tar.zst 2>/dev/null | head -1); [ -n \"\$f\" ] || { echo '  no archive yet'; exit 0; }
  if nice -n 19 ionice -c3 zstd -tq \"\$f\" 2>/dev/null; then echo \"  whole: \$(basename \"\$f\")\"
  else mv \"\$f\" \"\$f.partial\" && echo \"  cut: \$(basename \"\$f\") renamed .partial (the next run removes it)\"; fi
  ls -lh $OUT | tail -n +2; df -h $OUT | tail -1"

echo "== 4. played on a tiny state"
box 'set -e; t=$(mktemp -d); trap "rm -rf $t" EXIT; mkdir -p $t/s/v3/d1 $t/o $t/r
  python3 -c "import sqlite3, sys
c = sqlite3.connect(sys.argv[1]); c.execute(\"create table t(i)\"); c.executemany(\"insert into t values(?)\", [(i,) for i in range(1000)]); c.commit()" $t/s/v3/d1/a.sqlite
  RCLONE_DEST= sh /root/d2s-online/backup.sh $t/s $t/o
  tar --zstd -xf $t/o/d2s-online-*.tar.zst -C $t/r
  n=$(python3 -c "import sqlite3, sys; print(sqlite3.connect(sys.argv[1]).execute(\"select count(*) from t\").fetchone()[0])" $t/r/v3/d1/a.sqlite)
  [ "$n" = 1000 ] && echo "  restored whole: 1000 rows" || { echo "  restored $n rows, not 1000" >&2; exit 1; }'
echo "== done: tonight's 04:40 UTC run is the streamed backup"
