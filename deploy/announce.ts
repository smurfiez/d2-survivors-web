// Posts a live build's notes to the Discord server's #changelog, through a webhook (deploy.sh and downloads.sh run it
// after the build is live). The webhook's URL is a secret: it comes only from D2_DISCORD_WEBHOOK (the git-ignored
// .env.deploy), is never printed, and without it nothing is posted.
//   node deploy/announce.ts <build>                       post the build's changelog lines
//   node deploy/announce.ts <build> --notes <file.md>     post the owner's approved patch notes instead (21 Nov: the
//                                                         desktop-only release's notes, written for players, where the
//                                                         raw lines still spoke of the website)
//   ... --dry-run                                         print the messages instead
// A notes file: its first line the title (**bold**), then sections, each a **bold** heading and its "- " lines; a
// heading ending " (continued)" goes on the section before it.
import { readFileSync } from 'node:fs';

interface Entry {
  build: string;
  lines: { kind: 'new' | 'fix'; text: string }[];
}

const args = process.argv.slice(2);
const build = args[0];
const dry = args.includes('--dry-run');
const notesAt = args.indexOf('--notes');
const notes = notesAt >= 0 ? args[notesAt + 1] : null;
if (!build || build.startsWith('--') || (notesAt >= 0 && !notes)) throw new Error('Usage: node deploy/announce.ts <build> [--notes file.md] [--dry-run]');

// Discord's embed description holds 4096 characters, and a message's embeds 6000 together. A big release has more
// (20261025's had 52 lines, about 5,000 characters, and its one embed stopped short), so each section is cut into as
// many embeds as it needs, none past EMBED_TEXT, no line split.
const EMBED_TEXT = 3900;
const MESSAGE_TEXT = 5500;
function chunks(lines: string[]) {
  const out: string[] = [];
  let text = '';
  for (const line of lines) {
    const next = `${text}${text ? '\n' : ''}${line}`;
    if (next.length > EMBED_TEXT && text) {
      out.push(text);
      text = line;
    } else text = next;
  }
  if (text) out.push(text);
  return out;
}

/** The sections to post: the notes file's, or the changelog's New and Fixes. Null where there's nothing. */
function sections(): { title: string; list: { name: string; lines: string[] }[] } | null {
  if (notes) {
    const rows = readFileSync(notes, 'utf8').trim().split('\n');
    const list: { name: string; lines: string[] }[] = [{ name: '', lines: [] }];
    for (const row of rows.slice(1)) {
      const heading = /^\*\*(.+)\*\*$/.exec(row.trim());
      if (heading) {
        const name = heading[1].replace(/ \(continued\)$/, '');
        if (list.at(-1)!.name !== name) list.push({ name, lines: [] });
      } else if (row.trim()) list.at(-1)!.lines.push(row.trim().replace(/^- /, '• '));
    }
    return { title: rows[0].replace(/\*\*/g, '').trim(), list: list.filter((s) => s.lines.length) };
  }
  const entries = JSON.parse(readFileSync('public/changelog.json', 'utf8')) as Entry[];
  const entry = entries.find((e) => e.build === build);
  if (!entry || !entry.lines.length) return null;
  const bullet = (line: Entry['lines'][number]) => `${line.kind === 'new' ? '✦' : '•'} ${line.text}`;
  return {
    title: `Build ${build} is live`,
    list: [
      { name: 'New', lines: entry.lines.filter((l) => l.kind === 'new').map(bullet) },
      { name: 'Fixes', lines: entry.lines.filter((l) => l.kind !== 'new').map(bullet) },
    ].filter((s) => s.lines.length),
  };
}

const found = sections();
if (!found) {
  console.log(`announce: build ${build} has no changelog lines, nothing posted`);
  process.exit(0);
}
// Each embed: the first carries the title and the link, an untitled section (the notes' opening lines) under the title.
const embeds = found.list.flatMap((s, si) =>
  chunks(s.lines).map((description, i) => {
    const name = s.name ? (i ? `${s.name} (more)` : s.name) : '';
    const title = si === 0 && i === 0 ? (name && !notes ? `${found.title} · ${name}` : name || found.title) : name;
    return { title, description };
  }),
);
if (notes && found.list[0]?.name) embeds.unshift({ title: found.title, description: '' });
// As few messages as fit: up to 10 embeds and MESSAGE_TEXT characters each, in order.
const groups: (typeof embeds)[] = [];
let size = 0;
for (const e of embeds) {
  const n = e.title.length + e.description.length;
  if (!groups.length || size + n > MESSAGE_TEXT || groups.at(-1)!.length === 10) {
    groups.push([]);
    size = 0;
  }
  groups.at(-1)!.push(e);
  size += n;
}
const footer = notes ? 'The desktop app updates itself · d2survivors.example/download/' : 'd2survivors.example · the desktop app updates itself';
const messages = groups.map((group, gi) => ({
  username: 'D2 Survivors',
  embeds: group.map((e, i) => ({
    title: e.title,
    ...(gi === 0 && i === 0 && { url: notes ? 'https://d2survivors.example/download/' : 'https://d2survivors.example/' }),
    ...(e.description && { description: e.description }),
    color: 0xc7922f,
    ...(gi === groups.length - 1 && i === group.length - 1 && { footer: { text: footer } }),
  })),
  allowed_mentions: { parse: [] },
}));

if (dry) {
  console.log(JSON.stringify(messages, null, 2));
  console.log(`announce: would post ${messages.length} message${messages.length === 1 ? '' : 's'} (${notes ? `the notes ${notes}` : 'the changelog lines'})`);
  process.exit(0);
}
const hook = process.env.D2_DISCORD_WEBHOOK;
if (!hook) {
  console.log('announce: no D2_DISCORD_WEBHOOK, nothing posted');
  process.exit(0);
}
if (!/^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//.test(hook)) {
  console.log('announce: D2_DISCORD_WEBHOOK is not a Discord webhook URL, nothing posted');
  process.exit(0);
}
// In order, one at a time, so the channel reads them in order. Never the URL in the output: only whether each went.
let sent = 0;
for (const message of messages) {
  const response = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message) });
  if (!response.ok) {
    console.log(`announce: Discord answered ${response.status} on message ${sent + 1} of ${messages.length}, the rest not posted`);
    process.exit(0);
  }
  sent++;
  await new Promise((done) => setTimeout(done, 1000));
}
console.log(`announce: build ${build} posted to Discord in ${sent} message${sent === 1 ? '' : 's'}`);
