# What the online server is for, and why it needs cores

Three questions people ask before running their own: what the server does besides storing saves and checking runs, why processor cores decide how many players it holds, and why the original project went from Cloudflare to one rented machine and then to another. The details are in [the online server](../reference/online.md) and [Running it yourself](../../deploy/selfhost.md).

## What it does

The game itself is played on the player's computer. The server never runs the fight as it happens. It's the **referee and the bank**: it decides what counts, and holds what everyone owns.

| Job | What that means |
|---|---|
| **Signs players in** | Codes by email, Google, Discord, sessions, unique names, deleting an account |
| **Owns the save** | The game never uploads one. It asks for an action ("buy this", "socket that"), and the server applies it with the game's own rules code. Two tabs or two devices can't both spend the same gold |
| **Rolls the dice in camp** | Charsi, gambling, the Forge and re-drafts use the server's secret seeds, so nobody can retry until the roll is good |
| **Hands out each run** | A ticket with the run's seed. Each later act's seed comes only as that act begins, so its drops can't be known ahead |
| **Checks a run as it's played** | Every batch: is time running at the right speed, may a run change this part of the save, is an item held twice, are the gains possible |
| **Ends runs fairly** | A lost connection, a closed game, and Hardcore: a hero whose connection drops is locked until her last moments are known, so pulling the plug doesn't save her |
| **Decides what needs proof** | Picks the runs to replay, orders the queue, hands jobs to players' apps and to the replay service, and acts on the verdicts |
| **Serves the boards** | Rankings, players' pages, Hardcore's ladder, statistics |
| **Guards the door** | Limits on calls, a cap on players at once with a queue, a minimum build |
| **Lets people run it** | Moderation and its log, appeals, notices before an update, holding online play, alerts |
| **Keeps copies** | Daily backups of each save, and the save a player copies to offline |

So a plain file store couldn't replace it. Without the referee, a save is whatever its owner says it is, and a board means nothing. Offline play needs none of this.

The replay service is a **second program** on the same machine. It plays finished runs again ([how runs are checked](replays.md)). The two compete for the processor, which is where cores come in.

## Why cores matter

**One server process can use only one core.** Its JavaScript runs on one thread, and everything in that process waits its turn. When the core is full, more cores change nothing: on the 8 virtual CPUs of the project's first machine, about 410 real players filled one process, and the simplest call took up to 3 seconds.

**So the server is split into shards,** each a process with its own share of the accounts. More shards hold more players, as long as there are cores to run them:

| Shards with players | Players at once | How it went |
|---|---|---|
| 1 | 410 | Full |
| 3 | 900 | All full |
| 5 | 800 | Saves took seconds |
| 8 | 856 | Some saves took 10 to 50 seconds |
| 10 | 856 | Good: no save over 10 seconds, health checks under 300 ms |

One more shard holds the database, the door and the queue for everybody. It can't be split, so a slow query there stalls every player however many cores are free.

**A replay fills a core by itself.** It's the whole game run as fast as the processor can go. More replays at once than threads doesn't check more runs, it only makes each slower: eight on two CPUs left each a quarter of one, and 14% of the long ones ran out of time.

**The two must not share a core.** A replay on a shard's core slows every player on that shard. That's why each has its own cores set by hand, and why lending the replays more was refused.

What this means when choosing a machine:

- **Count real cores, not threads.** Two threads of one core share its strength. On the AX42, going from 10 threads to 16 raised replays from about 1,390 an hour to 1,900.
- **Fast cores help too,** because each shard and each replay is limited by one.
- **Then the disk.** The server writes about 95 KB for each request, and its thread waits for it. Use NVMe.
- **Memory comes last,** except for very long replays, which can take 7.5 GB each.
- **A small group needs none of this.** One shard and one or two replays at a time fit a small machine.

## Why the machine changed

| When | What changed | Why |
|---|---|---|
| 10 Nov 2026 | The server is on Cloudflare. Replays get a small rented machine, a Hetzner CCX23 (4 virtual CPUs, 16 GB) | Replays are pure processor work, the dearest thing to buy by the second |
| 19 Nov | That machine is resized to a **CCX33** (8 virtual CPUs, 32 GB) | 26 players online had filled its four replay places, two days before the opening |
| 25 Nov | **The server leaves Cloudflare for the CCX33** | Cloudflare's bill grew with every player, at a rate of $70 to $100 a day ([the whole story](../history/online-costs.md)), and the CCX33 was already paid for |
| 2 and 3 Dec | **Everything moves to an AX42**, a whole physical machine (8 cores, 16 threads, 61 GB): the replays first, the server a day later | Nearly the same price for much more processor: a real server instead of virtual CPUs. The CCX33 had too little for both |

**What was wrong with the CCX33.** The server took six of its CPUs, which left the replays two. On 2 December about 680 to 830 won runs were waiting for their board place, for hours. Those two CPUs finished about 21 replays an hour while 32 long ones arrived, so that queue was some 18 hours behind and growing by one more every hour. A bug added to it (HOR-8977). The owner's own PC was carrying about 960 an hour, which was only meant as a stopgap.

**Why the AX42.** Mainly the price: it cost about the same as the CCX33 and had far more processor power. The CCX33 is a slice of a bigger machine, and each of its 8 virtual CPUs is one thread, half a core. The AX42 is a whole server: 8 real cores, 16 threads, shared with nobody. List prices before VAT were €99 a month and €49 once, against €117.99 a month. On the ten threads first left to the replays it played about 1,390 test runs an hour. The owner's PC could be switched off on 4 December. It helped again for a while and went off for good on the night of 13 December, after which the queue was changed to do without it (HOR-9430). On 6 December, with about 800 players on, the server went from three cores to five and the replays kept three, since players' apps were doing most of the checking by then.

An AX42 had been considered for the replays in early November, before the server left Cloudflare.

**What it cost in other ways.** A rented physical machine can't be resized with a click, and nobody restarts it for you. On 13 December it lost power and stayed off for almost six hours, which is why [the watchdog](../../deploy/watchdog.md) exists.

## If you run your own

Start with one shard on whatever you have, and add shards when a `workerd` thread stays near 100% in `top -H`. [Set up a server](../runbooks/set-up-a-server.md) has the settings to change, and [Several cores](../../deploy/selfhost.md#several-cores) the full measurements.
