#!/usr/bin/env bash
# The VPS's half of deploy/site-aop.sh (HOR-9409): sent over SSH as `bash -s -- <step> ...` and run as D2_DEPLOY_HOST's
# user (root@, .env.deploy.example), as update-site.sh's steps are: systemctl and systemd-run with no sudo. Each step
# is one transaction on the box; none needs the site to be up. D2S_AOP_ETC and D2S_AOP_RUN stand in for /etc/caddy
# and /run/d2s-site-aop in tests/siteAop.test.ts, D2S_AOP_WAIT for the operation lock's tries.
#
#   check                        what it needs: Caddy 2.8+, the import line in the live block, the CA readable by Caddy
#   arm <token> <revert s> <b64> stage the snippet outside the imported glob, validate the Caddyfile with it, arm the box's
#                                own revert for this token, then activate (an atomic rename into the glob) and reload
#   confirm <token>              `armed <token>` becomes `on <token>`: no revert of this token acts after it
#   rollback <token>             this token's activation taken off while still `armed`; anything else is left alone
#   off                          the snippet removed whatever its token, every revert stopped: the emergency override
#   status                       the state, the armed reverts, Caddy's version, the CA
#
# The state ($ETC/d2survivors-aop.state, written whole by a rename): `off`, `armed <token>` (live, being verified, its
# revert armed) or `on <token>` (confirmed). A token's revert and its rollback act only on `armed <token>`, so neither
# an older activation's nor a confirmed one's is ever undone by them. Every step and every revert holds one short
# operation lock ($RUN/op, a directory with its holder's pid; a dead holder's is taken over), so a revert that has
# begun finishes before a confirm reads the state, or finds it confirmed and does nothing.
set -uo pipefail
ETC=${D2S_AOP_ETC:-/etc/caddy}
RUN=${D2S_AOP_RUN:-/run/d2s-site-aop}
SNIPPET=$ETC/d2survivors-aop.caddy
STAGED=$ETC/aop-staging/d2survivors-aop.caddy
STATE=$ETC/d2survivors-aop.state
CHECK=$ETC/.Caddyfile.aop-check
CA=$ETC/cloudflare-aop.pem
OPLOCK=$RUN/op
UNIT=d2s-site-aop-revert
OPWAIT=${D2S_AOP_WAIT:-300}

state() { cat "$STATE" 2>/dev/null || echo off; }
# The state written whole: a file beside it, then a rename. 0 only when both worked.
write_state() { printf '%s\n' "$1" > "$STATE.new" && mv -f "$STATE.new" "$STATE"; }
validate() { caddy validate --config "$1" --adapter caddyfile >/dev/null 2>&1; }
timer_active() { systemctl is-active --quiet "$UNIT-$1.timer"; }
# Caddy reloaded, or restarted where the reload fails; 0 only with Caddy running after.
reload() { systemctl reload caddy 2>/dev/null || systemctl restart caddy 2>/dev/null; systemctl is-active --quiet caddy; }

# The operation lock, waited for up to ~30 s; taken over from a holder that's gone (its pid dead, or none written
# after a minute). 1 when it stays busy.
oplock() {
  local i=0 pid age
  mkdir -p "$RUN" || return 1
  while ! mkdir "$OPLOCK" 2>/dev/null; do
    pid=$(cat "$OPLOCK/pid" 2>/dev/null || true)
    age=$(($(date +%s) - $(stat -c %Y "$OPLOCK" 2>/dev/null || stat -f %m "$OPLOCK" 2>/dev/null || date +%s)))
    if { [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; } || { [ -z "$pid" ] && [ "$age" -ge 60 ]; }; then
      rm -rf "$OPLOCK"
      continue
    fi
    i=$((i + 1))
    [ "$i" -ge "$OPWAIT" ] && return 1
    sleep 0.1
  done
  echo $$ > "$OPLOCK/pid" || { rm -rf "$OPLOCK"; return 1; }
}
opunlock() { [ "$(cat "$OPLOCK/pid" 2>/dev/null)" = "$$" ] && rm -rf "$OPLOCK"; return 0; }

# `token`'s activation taken off, only while it's `armed <token>`; the lock held. 0 done or nothing to do, 4 when it
# was taken off but Caddy isn't running after, 1 when the file or the state couldn't be changed.
do_rollback() {
  local token=$1 now
  now=$(state)
  systemctl stop "$UNIT-$token.timer" >/dev/null 2>&1 || true
  rm -f "$RUN/revert-$token.sh"
  if [ "$now" != "armed $token" ]; then echo "nothing of $token's to take off (state: $now)"; return 0; fi
  rm -f "$SNIPPET" || { echo "couldn't remove $SNIPPET" >&2; return 1; }
  [ ! -e "$SNIPPET" ] || { echo "$SNIPPET is still there" >&2; return 1; }
  write_state off || { echo "couldn't write $STATE (the file is off)" >&2; return 1; }
  reload || { echo "ROLLBACK FAILED: $token's file is off, and Caddy isn't running. On the box: systemctl status caddy." >&2; return 4; }
  echo "took $token off"
}

step=${1:-}
case "$step" in arm | confirm | rollback | off) oplock || { echo "Another step is running on the box; try again in a minute." >&2; exit 7; }; trap opunlock EXIT ;; esac

case "$step" in
  check)
    v=$(caddy version 2>/dev/null | sed -n 's/^v\([0-9]*\)\.\([0-9]*\).*/\1 \2/p')
    read -r major minor <<<"${v:-0 0}"
    if [ "$major" -lt 2 ] || { [ "$major" -eq 2 ] && [ "$minor" -lt 8 ]; }; then echo "Caddy is $(caddy version 2>/dev/null || echo missing); trust_pool needs 2.8 or later." >&2; exit 1; fi
    echo "ok: Caddy $(caddy version | cut -d' ' -f1)"
    grep -Eq '^[[:space:]]*import /etc/caddy/d2survivors-aop\*\.caddy' "$ETC/Caddyfile" || { echo "The live block has no import line yet: run deploy/update-site.sh with HOR-9409's block first." >&2; exit 1; }
    echo "ok: the live block imports /etc/caddy/d2survivors-aop*.caddy"
    user=$(systemctl show -p User --value caddy 2>/dev/null); user=${user:-root}
    [ -f "$CA" ] || { echo "$CA isn't there: put Cloudflare's Authenticated Origin Pulls CA there (the AX42's same file)." >&2; exit 1; }
    runuser -u "$user" -- test -r "$CA" || { echo "$CA isn't readable by Caddy's user ($user)." >&2; exit 1; }
    subject=$(openssl x509 -in "$CA" -noout -subject 2>/dev/null) || { echo "$CA isn't a PEM certificate." >&2; exit 1; }
    case "$subject" in *origin-pull.cloudflare.net*) ;; *) echo "$CA is not Cloudflare's origin-pull CA ($subject)." >&2; exit 1 ;; esac
    openssl x509 -in "$CA" -noout -checkend 0 >/dev/null || { echo "$CA has expired." >&2; exit 1; }
    openssl x509 -in "$CA" -noout -checkend 2592000 >/dev/null || echo "warn: $CA expires within 30 days"
    echo "ok: $CA, Cloudflare's, readable by $user"
    now=$(state)
    echo "state: $now"
    case "$now" in armed\ *) timer_active "${now#armed }" || echo "warn: $now with no revert armed (a reboot?): deploy/site-aop.sh off" ;; esac
    ;;

  arm)
    token=${2:?token} revert=${3:?seconds} b64=${4:?snippet}
    [[ "$token" =~ ^[A-Za-z0-9-]{1,40}$ ]] && [[ "$revert" =~ ^[0-9]+$ ]] || { echo "bad token or seconds" >&2; exit 2; }
    now=$(state)
    case "$now" in
      on\ *) [ -f "$SNIPPET" ] && { echo "already-on $now"; exit 10; } ;;
      armed\ *) echo "Another activation is being verified ($now); wait for it, or deploy/site-aop.sh off." >&2; exit 3 ;;
    esac
    [ ! -e "$SNIPPET" ] || { echo "$SNIPPET is there with state $now: deploy/site-aop.sh off first." >&2; exit 3; }
    helper=$RUN/revert-$token.sh
    fail() { rm -f "$STAGED" "$CHECK" "$helper" "$helper.new"; echo "$1; nothing changed." >&2; exit 1; }
    # Staged outside the imported glob: nothing reloads it until the rename below.
    mkdir -p "$(dirname "$STAGED")" || fail "Couldn't make $(dirname "$STAGED")"
    { printf '%s' "$b64" | base64 -d > "$STAGED" 2>/dev/null && [ -s "$STAGED" ]; } || fail "The snippet didn't decode"
    { sed "s#import /etc/caddy/d2survivors-aop\*\.caddy#import $STAGED#" "$ETC/Caddyfile" > "$CHECK" && grep -q "import $STAGED" "$CHECK"; } || fail "Couldn't write the copy to validate"
    validate "$CHECK" || fail "Validation failed with it"
    rm -f "$CHECK"
    # The revert first, for this token alone, the same rollback under the same lock: should anything after this die,
    # the box takes it off by itself, and only while this token is still `armed`.
    { { printf '#!/bin/bash\nset -uo pipefail\n'
        declare -p ETC RUN SNIPPET STATE OPLOCK UNIT OPWAIT
        declare -f state write_state timer_active reload oplock opunlock do_rollback
        printf 'oplock || exit 1\ntrap opunlock EXIT\ndo_rollback %q\n' "$token"; } > "$helper.new" && mv -f "$helper.new" "$helper"; } || fail "Couldn't write the revert"
    systemctl reset-failed "$UNIT-$token.timer" "$UNIT-$token.service" >/dev/null 2>&1 || true
    if ! systemd-run --quiet --unit="$UNIT-$token" --on-active="${revert}s" /bin/bash "$helper" || ! timer_active "$token"; then
      systemctl stop "$UNIT-$token.timer" >/dev/null 2>&1 || true
      fail "The revert couldn't be armed"
    fi
    if ! write_state "armed $token"; then
      systemctl stop "$UNIT-$token.timer" >/dev/null 2>&1 || true
      fail "Couldn't write $STATE"
    fi
    if ! mv -f "$STAGED" "$SNIPPET" || [ ! -f "$SNIPPET" ]; then
      rm -f "$SNIPPET"
      write_state off || echo "warn: couldn't write $STATE back to off" >&2
      systemctl stop "$UNIT-$token.timer" >/dev/null 2>&1 || true
      fail "Couldn't put the snippet in place"
    fi
    if ! systemctl reload caddy 2>/dev/null || ! systemctl is-active --quiet caddy; then
      do_rollback "$token"; rc=$?
      [ "$rc" = 0 ] && { echo "Caddy's reload failed with it; it's off again, Caddy running." >&2; exit 1; }
      exit "$rc"
    fi
    echo "armed $token $(($(date +%s) + revert))"
    ;;

  confirm)
    token=${2:?token}
    [ "$(state)" = "armed $token" ] || { echo "Not armed for $token (state: $(state)): the box's revert came first, or another change." >&2; exit 5; }
    { [ -f "$SNIPPET" ] && systemctl is-active --quiet caddy; } || { echo "The file or Caddy isn't as armed." >&2; exit 5; }
    write_state "on $token" || { echo "Couldn't write $STATE: still armed, its revert will take it off." >&2; exit 5; }
    # From here no revert of this token acts (it reads `on`), whether it's stopped or not.
    systemctl stop "$UNIT-$token.timer" >/dev/null 2>&1 || true
    rm -f "$RUN/revert-$token.sh"
    if timer_active "$token"; then echo "warn: $UNIT-$token.timer still armed; it will find $token confirmed and do nothing" >&2; fi
    echo "confirmed $token"
    ;;

  rollback)
    token=${2:?token}
    do_rollback "$token"; exit $?
    ;;

  off)
    for t in $(systemctl list-units --all --plain --no-legend "$UNIT-*.timer" 2>/dev/null | awk '{print $1}'); do systemctl stop "$t" >/dev/null 2>&1 || true; done
    rm -f "$RUN"/revert-*.sh
    was=$(state)
    rm -f "$STAGED" "$CHECK"
    if [ -e "$SNIPPET" ]; then
      { rm -f "$SNIPPET" && [ ! -e "$SNIPPET" ]; } || { echo "couldn't remove $SNIPPET" >&2; exit 1; }
      write_state off || { echo "couldn't write $STATE (the file is off)" >&2; exit 1; }
      reload || { echo "ROLLBACK FAILED: it's off on disk, and Caddy isn't running. On the box: systemctl status caddy." >&2; exit 4; }
      echo "off (was: $was)"
    else
      write_state off || { echo "couldn't write $STATE" >&2; exit 1; }
      echo "already off"
    fi
    ;;

  status)
    echo "state: $(state)"; if [ -f "$SNIPPET" ]; then echo "file: on"; else echo "file: off"; fi
    systemctl list-units --all --plain --no-legend "$UNIT-*.timer" 2>/dev/null | awk '{print "revert: " $1}'
    if [ -d "$OPLOCK" ]; then echo "op lock: pid $(cat "$OPLOCK/pid" 2>/dev/null)"; fi
    caddy version 2>/dev/null | cut -d' ' -f1
    if [ -f "$CA" ]; then openssl x509 -in "$CA" -noout -subject -enddate; fi
    ;;

  *) echo "site-aop-remote.sh check|arm|confirm|rollback|off|status" >&2; exit 2 ;;
esac
