# What running online play cost

The first online server ran on Cloudflare's paid platform. It opened to everyone on 21 November 2026 and moved to a rented machine on 25 November, because the bill grew with every player. This page has the estimates, the real figures, what was tried and what was left at the end. It also covers the outside services sign-in uses: Resend, Google and Discord.

If you run your own server, start on your own machine: [Set up a server](../runbooks/set-up-a-server.md). Prices here are what Cloudflare and Hetzner listed in November and December 2026, so check today's.

## Why Cloudflare first

The design of 6 November chose it so one provider would hold everything: the API (Workers), one object with its own storage per account and mode (Durable Objects), the directory and boards (D1), run logs (R2), the replay queue, extra machines for replays (Containers) and sign-in emails. There was no server to look after, and it could grow by itself. The owner's limit was that $400 a month is too much for a project with no income ([the design](../design/2026-11-06-online-heroes.md#9-cost)).

## What it was expected to cost

For 42,000 players a day, an hour each:

| Part | Estimate a month |
|---|---|
| Workers, Durable Objects, D1 and R2, a batch every 60 seconds | about $40 |
| The same, every 30 seconds | about $75 |
| The same, every 15 seconds | about $150 |
| Replays on Containers, as first built (every ranked run replayed) | $4,000 to $6,300 |
| Replays on Containers, after cutting what is replayed and setting a daily ceiling | about $150 at most |
| Sign-in emails through Cloudflare | $2.50 to $6 |

The replay figure was caught before opening. Only runs that would place, and small samples, are replayed since ([what replays cost](../reference/replay.md#what-replays-cost)).

## What it did cost

| When | What was seen |
|---|---|
| 21 Nov, opening day | Containers were costing about $5 a day. That was too much for a free game, so their ceiling was set to 0 that evening. Replays went on with the rented box and the owner's PC |
| 23 Nov | Cloudflare's budget alert: **$54.20 so far in the billing cycle, $45.00 of it for one line, "Durable Objects Storage Rows Written"** |
| 23 Nov, midday | 4.28 million rows an hour with about 1,000 players online. At $1 a million, that is $3 to $4 an hour, or **$70 to $100 a day** if it had gone on |
| 24 Nov, after the first cuts | about 445,000 rows an hour with about 815 players in runs, and about $19.50 a day in all |
| 25 Nov | The server moves to the rented box, and Workers stop serving players |
| 7 Dec | **The invoice for 7 November to 7 December: $163.91**, paid. The one before it was $5.00 |

So about four days of open play on Cloudflare, with the beta before it and the file storage after, came to $163.91. The $70 to $100 a day is a rate worked out from one hour. Kept up for a month, it would have been $2,100 to $3,000. The invoice is the whole account's: its split by product isn't recorded here.

## What made the bill

**Rows written, not requests or players' data.** The plan included 50 million rows a month and charged $1 for each million after that. The estimate had counted on requests being the thing to keep down. Each answer to a player wrote about 15 rows:

- A batch of play wrote about 8 rows, and 3 more for each item found.
- A save action wrote 3, and a run's start 7 or 8.
- Every index entry counts as a row, and so does setting an alarm.
- An update that changes nothing still counts.

## What was tried before leaving

All of it is HOR-8536, on 23 and 24 November:

1. **Write only what changed.** Alarms left where they were, an action's three rows made one, only the changed pieces of a save stored. It helped a little.
2. **Hold batches in memory and write them together.** It failed on staging: 991 of 1,198 runs broke. Cloudflare puts an object to sleep 10 seconds after its last request and drops its memory, and batches came every 30 seconds.
3. **One row a batch.** Everything a batch brings goes in one row of the run's log, and the run and the save are written whole at its end. A batch went from about 8 rows to between 1.3 and 1.6. On your own machine rows are free and this is switched off (`HOLD_BATCHES=0`), because reading the held rows back was slow.
4. **Fewer batches.** Softcore went from one a minute to one every 5 minutes, Hardcore from every 10 seconds to every 30.

More cuts would have stopped at about $5 to $9 a day. The project already rented a machine for replays that had room for the server, so the owner chose to move.

## After the move

The same code runs under Miniflare on a rented machine, where a row written costs nothing ([Running it yourself](../../deploy/selfhost.md)). Hetzner's prices are its list prices in Helsinki, seen again on 26 December.

It moved once more on 3 December, for more cores: [why the machine changed](../architecture/server.md#why-the-machine-changed).

| Part | Cost |
|---|---|
| The first machine, a Hetzner CCX33, 25 Nov to 3 Dec | €117.99 a month (€142.77 with 21% VAT) |
| The last machine, a Hetzner AX42, since 3 Dec | €99 a month and €49 once (€119.79 and €59.29 with VAT), its IPv4 address included |
| Cloudflare's DNS, proxy and Turnstile | Free plans |
| Resend, for sign-in codes and alerts | $20 a month, its basic paid plan |
| R2, the one part of Cloudflare still billed by use | $14.52 from 7 to 26 December: $10.02 for storage and $4.50 for writes. That's $0.73 a day, or about $22 a month. It held 1.06 TB of run logs on 19 December. Unproven logs have gone after 30 days since ([the buckets](../../deploy/selfhost.md#the-buckets-stay-on-r2)) |

The last Workers, databases, queues and Containers were deleted on 19 December (HOR-9552). Servers that cost money, with few players and no income, are why online play closes on 31 December.

## Sign-in: Resend, Google and Discord

None of these depends on where the server runs, so the move didn't touch them. There are no passwords: a player signs in with a code by email, with Google or with Discord. The same verified address opens the same account whichever way they come in.

**Email codes.** Cloudflare's Email Service was the first choice. It was a beta, with 3,000 emails a month in the paid plan and $0.35 for each 1,000 more. On 10 November its quota turned out to be **200 emails a day**, shared by the test and live servers: opening day would have used it up in about an hour, and later players would have waited until the next day. Codes have gone through **Resend** since (HOR-7610), and so have the alert emails (HOR-7874). On Cloudflare, its Email Service took over when Resend failed. **On your own machine there's no second sender:** if Resend is down or its quota is spent, Miniflare only logs the email, so the game says a code was sent and none arrives. Look for `resend failed` in the server's log. The project paid for Resend's basic plan, $20 a month. Check the plan's daily and monthly limits against the sign-ups you expect.

**Google and Discord** (HOR-7092) are two apps made in their consoles. No charge for either is recorded. They send no email, so they keep working when the email quota is spent. Three things to know:

- **They ask for very little:** Google for `openid` and the email address, Discord for `identify` and `email`. The server keeps the provider's id for the player and a keyed hash of the address if it's verified, never a name, a picture or a token.
- **Google's app has to be published,** with your domain as its authorised domain.
- **Each server address needs its own redirect address** in both consoles first. A new domain breaks both buttons until that's done.

Setting them up: [the accounts and keys](../setup/README.md) and [Set up a server](../runbooks/set-up-a-server.md). How they work: [Google and Discord](../reference/online.md#google-and-discord).

## If you try a pay-by-use platform

- **Find the unit you'll be billed for and count it per player action** before opening. A test does it now: `online/test/rowsWritten.test.ts` fails when a call writes more rows than its budget.
- **Set a budget alert on the first day.** It's what caught this, two days in.
- **Put a ceiling on anything that can grow by itself.** Containers had one, which the owner could set to 0 without an update. Rows written had none.
- **Look up every quota before opening,** email above all.
- **Keep the code able to leave.** It moved in about two days, with one pause of online play, because the same Worker runs under Miniflare.
