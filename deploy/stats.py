# Runs on the server (deploy/stats.sh pipes it in): reads Caddy's JSON access log for d2survivors.example, current and
# rolled, and prints a table per day. A visitor is a distinct client address that day; addresses are only counted.
import glob, gzip, json, sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone

days = int(sys.argv[1]) if len(sys.argv) > 1 else 7
since = datetime.now(timezone.utc) - timedelta(days=days)
# Since HOR-730 the root is the landing and the game is at /play/: a visitor is anyone who opened either, a load is a
# load of the game's page, and the landing's own visitors are counted apart. A log from before has only /.
LANDING = ('/', '/index.html')
GAME = ('/play/', '/play/index.html')
stats = defaultdict(lambda: {'visitors': set(), 'landing': set(), 'loads': 0, 'mac': set(), 'win': set(), 'linux': set(), 'apps': set(), 'referrers': defaultdict(int)})

for path in sorted(glob.glob('/var/log/caddy/d2survivors*.log*')):
    opener = gzip.open if path.endswith('.gz') else open
    with opener(path, 'rt', errors='replace') as f:
        for line in f:
            try:
                e = json.loads(line)
            except ValueError:
                continue
            when = datetime.fromtimestamp(e.get('ts', 0), timezone.utc)
            if when < since:
                continue
            r = e.get('request', {})
            uri = r.get('uri', '').split('?')[0]
            # Behind Cloudflare (since 18 Oct) client_ip is Cloudflare's edge: the player's own address is its header.
            ip = (r.get('headers', {}).get('Cf-Connecting-Ip') or [None])[0] or r.get('client_ip') or r.get('remote_ip', '')
            status = e.get('status', 0)
            day = stats[when.strftime('%Y-%m-%d')]
            if r.get('method') != 'GET' or status >= 400:
                continue
            if uri in LANDING or uri in GAME:
                day['visitors'].add(ip)
                if uri in LANDING:
                    day['landing'].add(ip)
                else:
                    day['loads'] += 1
                # Where they came from: not the landing's own link to the game.
                ref = ((r.get('headers', {}).get('Referer') or ['direct'])[0].split('/')[2:3] or ['direct'])[0]
                if ref != 'd2survivors.example':
                    day['referrers'][ref] += 1
            elif uri.endswith('-mac-arm64.dmg') or uri.endswith('-mac-x64.dmg'):
                day['mac'].add(ip)
            elif uri.endswith('.exe'):
                day['win'].add(ip)
            elif uri.endswith('.AppImage'):
                day['linux'].add(ip)
            elif uri.endswith('latest-mac.yml') or uri.endswith('latest.yml') or uri.endswith('latest-linux.yml'):
                day['apps'].add(ip)

print(f"{'day':<12}{'visitors':>9}{'landing':>8}{'loads':>7}{'mac dl':>8}{'win dl':>8}{'linux dl':>9}{'apps':>6}")
for day in sorted(stats):
    s = stats[day]
    print(f"{day:<12}{len(s['visitors']):>9}{len(s['landing']):>8}{s['loads']:>7}{len(s['mac']):>8}{len(s['win']):>8}{len(s['linux']):>9}{len(s['apps']):>6}")
refs = defaultdict(int)
for s in stats.values():
    for k, v in s['referrers'].items():
        refs[k] += v
if refs:
    print('\ncoming from:', ', '.join(f'{k} {v}' for k, v in sorted(refs.items(), key=lambda kv: -kv[1])[:8]))
