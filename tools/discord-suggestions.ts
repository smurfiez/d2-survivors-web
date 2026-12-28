// Exports every suggestion the Suggestions bot posted in the server's #suggestions channel, through our own bot
// (DISCORD_BOT_TOKEN in the git-ignored .env.deploy, or the environment; never printed). It only reads: it never posts,
// reacts or edits. It writes tools/discord-export/suggestions.json (everything, the cards raw too),
// suggestions.csv (one row per suggestion: who, status, up and down votes, the text) and changes.json (what's new
// and which votes moved since the previous export in this checkout), all git-ignored: they hold players' messages.
// The discord-suggestions skill runs it when the owner asks to read new suggestions. The cards are read as components v2 (Suggestions.gg's layout, see readCard) or as embeds.
// The bot needs View Channel and Read Message History there (#suggestion is Verified-only, so the bot's role needs
// them on the channel itself), and Message Content Intent turned on in the Developer Portal: without it, Discord
// blanks other bots' cards.
//   node tools/discord-suggestions.ts                  finds the channel named like "suggestion(s)"
//   node tools/discord-suggestions.ts --channel <id>   that channel instead
//   node tools/discord-suggestions.ts --threads        also each suggestion's discussion thread
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { csvCell, oneLine } from './printable.ts';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const withThreads = args.includes('--threads');
const OUT = 'tools/discord-export';

const env: Record<string, string> = existsSync('.env.deploy')
  ? Object.fromEntries(
      readFileSync('.env.deploy', 'utf8')
        .split('\n')
        .map((line) => line.match(/^\s*([A-Z0-9_]+)=(.*)$/))
        .filter((m): m is RegExpMatchArray => !!m)
        .map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, '')]),
    )
  : {};
const token = process.env.DISCORD_BOT_TOKEN ?? env.DISCORD_BOT_TOKEN;
if (!token) throw new Error('No DISCORD_BOT_TOKEN in .env.deploy or the environment');
const API = 'https://discord.com/api/v10';

async function get<T>(path: string): Promise<T> {
  for (;;) {
    const response = await fetch(`${API}${path}`, { headers: { Authorization: `Bot ${token}` } });
    if (response.status === 429) {
      const wait = Number(((await response.json()) as { retry_after?: number }).retry_after ?? 1);
      await new Promise((r) => setTimeout(r, wait * 1000 + 100));
      continue;
    }
    if (!response.ok) throw new Error(`GET ${path}: ${response.status} ${await response.text()}`);
    return (await response.json()) as T;
  }
}

interface Guild { id: string; name: string }
interface Channel { id: string; name: string; type: number; guild_id?: string }
interface User { id: string; username: string; global_name?: string | null; bot?: boolean }
interface Embed {
  title?: string;
  description?: string;
  color?: number;
  author?: { name?: string };
  footer?: { text?: string };
  fields?: { name: string; value: string }[];
}
interface Component {
  type: number;
  label?: string;
  emoji?: { id?: string | null; name?: string };
  custom_id?: string;
  content?: string; // a text display (type 10)
  accent_color?: number | null; // a container (type 17)
  components?: Component[];
}
interface Message {
  id: string;
  timestamp: string;
  edited_timestamp?: string | null;
  author: User;
  content: string;
  embeds: Embed[];
  components?: Component[];
  reactions?: { count: number; emoji: { name?: string | null; id?: string | null } }[];
  thread?: { id: string; name: string; message_count?: number };
  flags?: number;
  type?: number; // 21: a thread's opening system message
  attachments?: { filename: string; url: string }[];
}
const COMPONENTS_V2 = 1 << 15;

// Every message in a channel, oldest first (Discord pages newest first, 100 at a time).
async function history(channelId: string): Promise<Message[]> {
  const all: Message[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await get<Message[]>(`/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ''}`);
    all.push(...page);
    if (page.length < 100) break;
    before = page[page.length - 1].id;
    process.stdout.write(`\r${all.length} messages…`);
  }
  process.stdout.write('\r');
  return all.reverse();
}

async function findChannel(): Promise<Channel> {
  const id = flag('--channel');
  if (id) return get<Channel>(`/channels/${id}`);
  const guilds = await get<Guild[]>('/users/@me/guilds');
  for (const guild of guilds) {
    const channels = await get<Channel[]>(`/guilds/${guild.id}/channels`);
    const match = channels.find((c) => /suggestion/i.test(c.name) && (c.type === 0 || c.type === 5));
    if (match) return match;
  }
  throw new Error('No channel named like "suggestions" the bot can see; pass --channel <id>');
}

// The buttons and reactions, as "label emoji" → count where the bot puts the count in the label.
function votes(m: Message): string {
  const buttons: string[] = [];
  const walk = (cs: Component[] = []) => {
    for (const c of cs) {
      if (c.type === 2) buttons.push([c.emoji?.name, c.label].filter(Boolean).join(' '));
      walk(c.components);
    }
  };
  walk(m.components);
  const reactions = (m.reactions ?? []).map((r) => `${r.emoji.name ?? r.emoji.id} ${r.count}`);
  return [...buttons, ...reactions].join(' | ');
}

// Suggestions.gg posts its cards as components v2 (no embed): one container of text displays, each opening with a
// bold heading ("**Suggestion**", "**Submitter**", "**Results So Far**"), then a footer line with the suggestion's
// id, and a row of up/down vote buttons while voting is open. The tallies sit in "Results So Far", one line per
// button's emoji ("<:nerdSuccess:id>: **3**").
interface Card {
  by?: string;
  byId?: string;
  title?: string;
  text?: string;
  fields: Record<string, string>;
  footer?: string;
  color?: number;
  suggestionId?: string;
  up?: number;
  down?: number;
  open?: boolean;
}

function readCard(m: Message): Card | undefined {
  if (!(m.flags! & COMPONENTS_V2)) {
    const embed = m.embeds[0];
    if (!embed) return undefined;
    return {
      by: embed.author?.name,
      title: embed.title,
      text: embed.description,
      fields: Object.fromEntries((embed.fields ?? []).map((f) => [f.name, f.value])),
      footer: embed.footer?.text,
      color: embed.color,
    };
  }
  const texts: string[] = [];
  const buttons: Component[] = [];
  let color: number | undefined;
  const walk = (cs: Component[] = []) => {
    for (const c of cs) {
      if (c.type === 10 && c.content) texts.push(c.content);
      if (c.type === 2) buttons.push(c);
      if (c.type === 17 && c.accent_color != null) color ??= c.accent_color;
      walk(c.components);
    }
  };
  walk(m.components);
  if (!texts.length) return undefined;
  const fields: Record<string, string> = {};
  let footer: string | undefined;
  for (const t of texts) {
    const heading = t.match(/^\*\*(.+?)\*\*\n?([\s\S]*)$/);
    if (heading) fields[heading[1]] = heading[2].trim();
    else footer = footer ? `${footer}\n${t}` : t;
  }
  const submitter = fields.Submitter?.match(/^(.*?)\s*\(<@!?(\d+)>\)$/);
  const tally = (kind: string) => {
    const emojiId = buttons.find((b) => b.custom_id?.includes(`_${kind}_vote`))?.emoji?.id;
    const line = emojiId && fields['Results So Far']?.split('\n').find((l) => l.includes(emojiId));
    return line ? Number(line.match(/\*\*(\d+)\*\*/)?.[1] ?? 0) : undefined;
  };
  return {
    by: submitter ? submitter[1] : fields.Submitter,
    byId: submitter?.[2],
    text: fields.Suggestion,
    fields,
    footer,
    color,
    suggestionId: footer?.match(/Suggestion ID: \[([^\]]+)\]/)?.[1],
    up: tally('up'),
    down: tally('down'),
    open: buttons.some((b) => b.custom_id?.includes('_vote')),
  };
}

const name = (u: User) => u.global_name ?? u.username;

const channel = await findChannel();
console.log(`#${oneLine(channel.name)} (${channel.id})`);
const messages = await history(channel.id);
const guildId = channel.guild_id;

const suggestions = [];
for (const m of messages) {
  const card = m.author.bot ? readCard(m) : undefined;
  if (!card) continue; // only the bot's suggestion cards, not chatter
  const thread = m.thread && withThreads ? await history(m.thread.id) : undefined;
  // A card still carrying its vote buttons is open; anything else shows its status as a field, if the bot gives one.
  const status = card.fields.Status ?? (card.open ? 'open' : card.open === false ? 'closed' : undefined);
  suggestions.push({
    id: m.id,
    suggestionId: card.suggestionId,
    link: guildId ? `https://discord.com/channels/${guildId}/${channel.id}/${m.id}` : undefined,
    posted: m.timestamp,
    edited: m.edited_timestamp ?? undefined,
    by: card.by,
    byId: card.byId,
    title: card.title,
    text: card.text,
    status,
    up: card.up,
    down: card.down,
    fields: card.fields,
    footer: card.footer,
    color: card.color,
    votes: votes(m),
    thread: m.thread
      ? {
          name: m.thread.name,
          messages: m.thread.message_count,
          // Players' screenshots come as attachments (their links are signed and expire after a while).
          discussion: thread
            ?.filter((t) => t.type !== 21)
            .map((t) => ({
              by: name(t.author),
              at: t.timestamp,
              text: t.content,
              files: t.attachments?.length ? t.attachments.map((a) => a.url) : undefined,
            })),
        }
      : undefined,
    raw: { content: m.content, embeds: m.embeds, components: m.components, reactions: m.reactions },
  });
}

// What changed since the last export in this checkout: the suggestions it hadn't seen and the votes that moved.
// changes.json holds them for the discord-suggestions skill ("read new suggestions").
mkdirSync(OUT, { recursive: true });
const previousFile = `${OUT}/suggestions.json`;
const previous: { id: string; up?: number; down?: number }[] | undefined = existsSync(previousFile)
  ? JSON.parse(readFileSync(previousFile, 'utf8'))
  : undefined;
const since = previous ? statSync(previousFile).mtime.toISOString() : undefined;
const before = new Map((previous ?? []).map((s) => [s.id, s]));
const fresh = previous ? suggestions.filter((s) => !before.has(s.id)) : [];
const moved = suggestions
  .filter((s) => before.has(s.id) && (before.get(s.id)!.up !== s.up || before.get(s.id)!.down !== s.down))
  .map((s) => ({ id: s.id, suggestionId: s.suggestionId, link: s.link, was: { up: before.get(s.id)!.up, down: before.get(s.id)!.down }, now: { up: s.up, down: s.down } }));
const gone = (previous ?? []).filter((s) => !suggestions.some((n) => n.id === s.id)).map((s) => s.id);
writeFileSync(
  `${OUT}/changes.json`,
  JSON.stringify({ since, at: new Date().toISOString(), new: fresh.map(({ raw, ...s }) => s), votes: moved, gone }, null, 2),
);
writeFileSync(previousFile, JSON.stringify(suggestions, null, 2));
const shown = new Set(['Suggestion', 'Submitter', 'Results So Far']); // already in their own columns
const fieldNames = [...new Set(suggestions.flatMap((s) => Object.keys(s.fields)))].filter((f) => !shown.has(f));
const header = ['posted', 'suggestion id', 'by', 'status', 'up', 'down', 'title', 'text', ...fieldNames, 'footer', 'votes', 'thread messages', 'link'];
const rows = suggestions.map((s) =>
  [
    s.posted,
    s.suggestionId ?? '',
    s.by ?? '',
    s.status ?? '',
    String(s.up ?? ''),
    String(s.down ?? ''),
    s.title ?? '',
    s.text ?? '',
    ...fieldNames.map((f) => s.fields[f] ?? ''),
    s.footer ?? '',
    s.votes,
    String(s.thread?.messages ?? ''),
    s.link ?? '',
  ].map(csvCell).join(','),
);
writeFileSync(`${OUT}/suggestions.csv`, '﻿' + [header.map(csvCell).join(','), ...rows].join('\r\n'));

const blank = suggestions.filter((s) => !s.text && !s.title).length;
console.log(`${suggestions.length} suggestions of ${messages.length} messages → ${OUT}/suggestions.json, .csv`);
if (blank) console.log(`${blank} have empty embeds: turn on Message Content Intent for the bot in the Developer Portal.`);
if (!previous) console.log('First export here: next time, changes.json lists what is new since now.');
else {
  console.log(`Since ${since}: ${fresh.length} new, ${moved.length} with votes moved${gone.length ? `, ${gone.length} gone` : ''} → ${OUT}/changes.json`);
  // A player's words, as the terminal can't be fooled by them (HOR-9113): escape codes shown, not run.
  for (const s of fresh) console.log(`  new +${s.up ?? '?'}/-${s.down ?? '?'}  ${oneLine(s.by)}: ${oneLine((s.text ?? s.title ?? '').replace(/\s+/g, ' ').slice(0, 100))}`);
}
