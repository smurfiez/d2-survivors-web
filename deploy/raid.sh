#!/usr/bin/env bash
# The AX42's software RAID after an unclean stop (HOR-9386, deploy/selfhost.md "After a reboot"), from the owner's
# terminal on the Mac. On 13 Dec the box lost power and md2 resynced for ~13 minutes at ~106 MB/s while the server came
# up; shard 0's D1 read its cold pages from that busy disk and timed the other shards out till the resync ended.
#   deploy/raid.sh check     read-only: each array's state and bitmap, the resync speed limits, a resync running
#   deploy/raid.sh install   each redundant array without a write-intent bitmap given an internal one, so an unclean
#                            stop resyncs only the regions the bitmap marks rather than the whole array (the AX42's
#                            arrays had them already: its 13 Dec resync still took ~13 min); and
#                            /etc/sysctl.d/60-d2s-raid.conf capping a resync or check at SPEED_MAX KB/s a disk, so one
#                            never takes the disks from the server. Refuses while a resync, recovery or check runs.
# Reaches the AX42 as .env.deploy's D2_SERVER_HOST with D2_DEPLOY_KEY; the script travels on ssh's stdin. Changes
# nothing in the server, its data or its containers; `mdadm --grow --bitmap=internal` runs on a mounted array.
set -euo pipefail
cd "$(dirname "$0")/.."
source .env.deploy
: "${D2_SERVER_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}"

# KB/s a disk: half the ~106 MB/s md2 resynced at on 13 Dec. A resync takes about twice as long at it, with half the load; the
# monthly check of the whole array (mdadm's own timer) takes ~3 h at it instead of ~1.5.
SPEED_MAX=50000
cmd="${1:-}"
mask() { perl -pe 's/\b(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}\b/$1.$2.x.x/g'; }
remote() { ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes "$D2_SERVER_HOST" "bash -s -- $1 $SPEED_MAX" 2>&1 | mask; }

case "$cmd" in
  check | install) ;;
  *) echo "usage: deploy/raid.sh check|install" >&2; exit 2 ;;
esac

remote "$cmd" <<'BOX'
set -euo pipefail
cmd="$1"; max="$2"
arrays=$(awk '/^md[0-9]+ *: *active/ && /raid(1|4|5|6|10)/ {print $1}' /proc/mdstat)
busy=$(grep -E '(resync|recovery|check|repair|reshape) *= *([0-9.]+%|DELAYED|PENDING)' /proc/mdstat || true)
echo "uptime: $(uptime -p)"
for md in $arrays; do
  state=$(cat /sys/block/$md/md/array_state)
  sync=$(cat /sys/block/$md/md/sync_action)
  bitmap=$(mdadm --detail /dev/$md | awk -F': ' '/Intent Bitmap/ {print $2}')
  size=$(lsblk -bno SIZE /dev/$md | head -1 | awk '{printf "%.0f GB", $1/1e9}')
  echo "$md: $size, $state, sync $sync, bitmap ${bitmap:-none}"
done
echo "speed_limit_min $(sysctl -n dev.raid.speed_limit_min) KB/s, speed_limit_max $(sysctl -n dev.raid.speed_limit_max) KB/s"
[ -f /etc/sysctl.d/60-d2s-raid.conf ] && echo "drop-in: $(grep -v '^#' /etc/sysctl.d/60-d2s-raid.conf)"
systemctl list-timers --all --no-pager 2>/dev/null | grep -i mdcheck || true
[ -n "$busy" ] && echo "busy now: $busy"
[ "$cmd" = check ] && exit 0

if [ -n "$busy" ]; then echo "REFUSED: an array is syncing; run install again once /proc/mdstat shows none." >&2; exit 1; fi
for md in $arrays; do
  if mdadm --detail /dev/$md | grep -q 'Intent Bitmap'; then continue; fi
  echo "$md: adding an internal write-intent bitmap"
  mdadm --grow --bitmap=internal /dev/$md
done
printf '%s\n' '# HOR-9386 (deploy/raid.sh): a resync or check never takes the disks from the online server.' "dev.raid.speed_limit_max = $max" > /etc/sysctl.d/60-d2s-raid.conf
sysctl -q -p /etc/sysctl.d/60-d2s-raid.conf
echo "installed:"
for md in $arrays; do echo "$md: bitmap $(mdadm --detail /dev/$md | awk -F': ' '/Intent Bitmap/ {print $2}')"; done
echo "speed_limit_max $(sysctl -n dev.raid.speed_limit_max) KB/s"
BOX
