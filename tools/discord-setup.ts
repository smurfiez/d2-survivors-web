// Sets up the D2 Survivors Discord server: channels, roles, permissions, safety settings, AutoMod and the pinned
// texts, through a bot the server's owner made and invited (DISCORD_BOT_TOKEN in the git-ignored .env.deploy; never
// printed). It only adds what's missing, by name, so it can run again; it never deletes. It also points the release
// webhook (D2_DISCORD_WEBHOOK, deploy/announce.ts) at #changelog.
//   node tools/discord-setup.ts            what it would do, changing nothing
//   node tools/discord-setup.ts --apply    do it
import { readFileSync } from 'node:fs';

const apply = process.argv.includes('--apply');
const env = Object.fromEntries(
  readFileSync('.env.deploy', 'utf8')
    .split('\n')
    .map((line) => line.match(/^\s*([A-Z0-9_]+)=(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, '')]),
);
const token = env.DISCORD_BOT_TOKEN;
if (!token) throw new Error('No DISCORD_BOT_TOKEN in .env.deploy');
const API = 'https://discord.com/api/v10';

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  for (;;) {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 429) {
      const wait = Number((await response.json() as { retry_after?: number }).retry_after ?? 1);
      await new Promise((r) => setTimeout(r, wait * 1000 + 100));
      continue;
    }
    if (!response.ok) throw new Error(`${method} ${path.replace(/\/webhooks\/\d+\/[^/]+/, '/webhooks/…')}: ${response.status} ${await response.text()}`);
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }
}

// Discord's permission bits used here.
const VIEW = 1n << 10n;
const SEND = 1n << 11n;
const ATTACH = 1n << 15n;
const EMBED = 1n << 14n;
const ADD_REACTIONS = 1n << 6n;
const THREADS_PUBLIC = 1n << 35n;
const SEND_IN_THREADS = 1n << 38n;
const MANAGE_MESSAGES = 1n << 13n;
const MODERATE = 1n << 40n;
const KICK = 1n << 1n;

interface Channel { id: string; name: string; type: number; parent_id?: string | null; position: number }
interface Role { id: string; name: string }
interface Guild { id: string; name: string }

const READ_ONLY = 'read-only';
type Tag = { name: string; emoji_name: string; moderated?: boolean };
type Spec = { name: string; topic: string; mode?: typeof READ_ONLY; slowmode?: number; forum?: { tags: Tag[]; vote?: boolean } };
const LAYOUT: { category: string; channels: Spec[] }[] = [
  {
    category: '📢 INFO',
    channels: [
      { name: 'start-here', topic: 'The rules, and where to play and download.', mode: READ_ONLY },
      { name: 'announcements', topic: 'Important news from the dev.', mode: READ_ONLY },
      { name: 'changelog', topic: 'Every new build and what changed, posted automatically.', mode: READ_ONLY },
    ],
  },
  {
    category: '💬 COMMUNITY',
    channels: [
      { name: 'general', topic: 'Talk about the game. English and 한국어 welcome.', slowmode: 5 },
      { name: 'd2s-development', topic: 'Development news, roadmap and behind-the-scenes of D2 Survivors.' },
      { name: 'builds-and-gear', topic: 'Builds, skills, items and drops. Share what works.' },
      { name: 'hardcore-chat', topic: 'Hardcore runs, deaths and close calls.' },
      { name: 'screenshots', topic: 'Your best moments: big drops, wild fields, Baal kills.' },
      { name: 'help', topic: 'Questions about playing. Players help players.' },
    ],
  },
  {
    category: '🗳️ FEEDBACK',
    channels: [
      {
        name: 'bug-reports',
        topic: [
          'Best way: Esc → REPORT in the game. It sends your build, gear and diagnostics to the dev.',
          'Posting here: one bug per post. Say what happened, what you expected, and where (browser or desktop app, Windows or Mac, which act).',
        ].join('\n'),
        slowmode: 60,
        forum: {
          tags: [
            { name: 'Gameplay', emoji_name: '⚔️' },
            { name: 'Visual', emoji_name: '🎨' },
            { name: 'Audio', emoji_name: '🔊' },
            { name: 'Performance', emoji_name: '🐢' },
            { name: 'Crash or freeze', emoji_name: '💥' },
            { name: 'Desktop app', emoji_name: '💻' },
            { name: 'Fixed', emoji_name: '✅', moderated: true },
          ],
        },
      },
      {
        name: 'suggestions',
        topic: 'One suggestion per post. Search first, and 👍 the ones you want: the most wanted get looked at first. The dev reads them, but can\'t answer each one.',
        slowmode: 60,
        forum: {
          vote: true,
          tags: [
            { name: 'Skills', emoji_name: '✨' },
            { name: 'Items', emoji_name: '🗡️' },
            { name: 'Monsters', emoji_name: '👹' },
            { name: 'Endgame', emoji_name: '🔥' },
            { name: 'UI', emoji_name: '🖥️' },
            { name: 'Planned', emoji_name: '📌', moderated: true },
            { name: 'Done', emoji_name: '✅', moderated: true },
          ],
        },
      },
    ],
  },
  {
    category: '⚔️ CLASS DISCUSSIONS',
    channels: [
      { name: 'amazon', topic: 'Amazon builds, skills and questions.' },
      { name: 'assassin', topic: 'Assassin builds, skills and questions.' },
      { name: 'barbarian', topic: 'Barbarian builds, skills and questions.' },
      { name: 'druid', topic: 'Druid builds, skills and questions.' },
      { name: 'necromancer', topic: 'Necromancer builds, skills and questions.' },
      { name: 'paladin', topic: 'Paladin builds, skills and questions.' },
      { name: 'sorceress', topic: 'Sorceress builds, skills and questions.' },
      { name: 'warlock', topic: 'Warlock builds, skills and questions.' },
    ],
  },
];

const RULES = [
  '**Welcome to D2 Survivors**: a free, unofficial fan game that plays Diablo II\'s world as a survivors-like.',
  '',
  '**Rules**',
  '1. Be decent. No harassment, hate or slurs.',
  '2. No piracy: never share or ask for Diablo II\'s game files, MPQs, cracks or keys. Use your own copy.',
  '3. No selling or trading for money, no ads, no self-promotion spam.',
  '4. Keep each channel on topic. English and 한국어 are both welcome.',
  '5. Builds and spoilers are fine; spreading exploits is not.',
  '',
  '**About the dev:** D2 Survivors is made by one person, who reads the in-game REPORT, #bug-reports and #suggestions, but can\'t answer every message.',
  '',
  'D2 Survivors is an unofficial fan project, not affiliated with or endorsed by Blizzard Entertainment. Diablo® is a trademark of Blizzard Entertainment, Inc.',
].join('\n');
const LINKS = [
  '🎮 **Play in your browser:** https://d2s.smurfiez.com/',
  '💻 **Desktop app** (plays from your own Diablo II or D2R files):',
  '　Windows: https://d2s.smurfiez.com/download/D2-Survivors-Setup-win-x64.exe',
  '　Mac (Apple silicon): https://d2s.smurfiez.com/download/D2-Survivors-mac-arm64.dmg',
  '　Mac (Intel): https://d2s.smurfiez.com/download/D2-Survivors-mac-x64.dmg',
  '🐦 **The dev on X:** https://www.reddit.com/r/diablo2survivors/',
  '🌐 https://github.com/smurfiez',
].join('\n');
const OWN_FILES = [
  '📣 **Heads-up: D2 Survivors is moving to your own game files**',
  'Soon the game will run **only on your own copy of Diablo II or Diablo II: Resurrected**. It already can: on the website choose **USE MY OWN FILES**, or get the desktop app (#start-here).',
  'Your heroes come with you: **Options → Transfer Save** gives you a code to paste into the desktop app.',
  '',
  '📣 **안내: D2 Survivors는 곧 본인의 게임 파일로만 실행됩니다**',
  '디아블로 II 또는 디아블로 II: 레저렉션이 필요합니다. 웹사이트에서 **USE MY OWN FILES** 를 선택하거나 데스크톱 앱을 사용하세요. 저장 데이터는 내보내서 그대로 가져갈 수 있습니다.',
].join('\n');
// Text channels' posts, pinned, in order.
const POSTS: [string, string][] = [
  ['start-here', RULES],
  ['start-here', LINKS],
  ['announcements', OWN_FILES],
];
// Forum channels' first posts, pinned at the top.
const GUIDES: [string, string, string][] = [
  ['bug-reports', 'How to report a bug', [
    '**The best way: Esc → REPORT in the game** (also on the death and victory screens). It sends your build, gear and diagnostics straight to the dev, which a post here can\'t.',
    '',
    'Posting here instead? **One bug per post**, with a tag, and say:',
    '• what happened, and what you expected',
    '• where: browser or desktop app, Windows or Mac, which act and difficulty',
    '• a screenshot if you can',
    '',
    'Someone posted it already? 👍 it and add what you saw. Fixed bugs get the ✅ Fixed tag.',
    '',
    '**버그 신고:** 게임에서 **Esc → REPORT** 가 가장 좋습니다. 여기에 올릴 때는 글 하나에 버그 하나씩 올려 주세요.',
  ].join('\n')],
  ['suggestions', 'How suggestions work', [
    '**One suggestion per post**, with a tag. Search first: if it\'s there, 👍 it instead of posting it again.',
    'The suggestions with the most 👍 get looked at first. 📌 Planned means it\'s coming; ✅ Done means it shipped.',
    '',
    'D2 Survivors aims to stay close to the original Diablo II, so suggestions that fit its world have the best chance.',
    '',
    '**제안:** 글 하나에 제안 하나씩. 원하는 제안에는 👍 를 눌러 주세요.',
  ].join('\n')],
];

const plan: string[] = [];
const say = (line: string) => plan.push(line);

const guilds = await api<Guild[]>('GET', '/users/@me/guilds');
if (guilds.length !== 1) throw new Error(`The bot is in ${guilds.length} servers; it must be in exactly one (yours)`);
const guild = guilds[0];
console.log(`Server: ${guild.name}${apply ? '' : '  (dry run: nothing is changed)'}`);

// Server settings: medium verification, explicit media scanned for everyone, notifications for mentions only.
say('settings: verification level medium, explicit media filter for all members, default notifications: mentions only');
if (apply) await api('PATCH', `/guilds/${guild.id}`, { verification_level: 2, explicit_content_filter: 2, default_message_notifications: 1 });

// Roles.
let roles = await api<Role[]>('GET', `/guilds/${guild.id}/roles`);
const everyone = roles.find((r) => r.name === '@everyone')!;
async function role(name: string, permissions: bigint, color: number, hoist: boolean) {
  const found = roles.find((r) => r.name === name);
  if (found) return found;
  say(`role: create @${name}`);
  if (!apply) return { id: `new-${name}`, name };
  const made = await api<Role>('POST', `/guilds/${guild.id}/roles`, { name, permissions: String(permissions), color, hoist, mentionable: false });
  roles = [...roles, made];
  return made;
}
const moderator = await role('Moderator', MANAGE_MESSAGES | MODERATE | KICK, 0xc7922f, true);

// Channels.
let channels = await api<Channel[]>('GET', `/guilds/${guild.id}/channels`);
const readOnly = (role: { id: string }) => [
  { id: everyone.id, type: 0, allow: String(VIEW | ADD_REACTIONS), deny: String(SEND | THREADS_PUBLIC | SEND_IN_THREADS) },
  { id: role.id, type: 0, allow: String(SEND | EMBED | ATTACH), deny: '0' },
];
const ids: Record<string, string> = {};
const isForum = (spec: Spec) => !!spec.forum;
for (const [i, group] of LAYOUT.entries()) {
  let category = channels.find((c) => c.type === 4 && c.name === group.category);
  if (!category) {
    say(`category: create ${group.category}`);
    if (apply) {
      category = await api<Channel>('POST', `/guilds/${guild.id}/channels`, { name: group.category, type: 4, position: i });
      channels = [...channels, category];
    }
  }
  for (const spec of group.channels) {
    const type = isForum(spec) ? 15 : 0;
    const existing = channels.find((c) => c.type === type && c.name === spec.name);
    const body = {
      topic: spec.topic,
      parent_id: category?.id,
      rate_limit_per_user: spec.slowmode ?? 0,
      ...(spec.mode === READ_ONLY ? { permission_overwrites: readOnly(moderator) } : {}),
      ...(spec.forum
        ? {
            available_tags: spec.forum.tags.map((t) => ({ name: t.name, emoji_name: t.emoji_name, moderated: !!t.moderated })),
            ...(spec.forum.vote ? { default_reaction_emoji: { emoji_name: '👍' } } : {}),
            default_sort_order: 0,
          }
        : {}),
    };
    const what = [
      spec.forum ? `forum, tags ${spec.forum.tags.map((t) => t.emoji_name + t.name).join(' ')}${spec.forum.vote ? ', 👍 on every post' : ''}` : '',
      spec.mode ? 'read-only' : '',
      spec.slowmode ? `${spec.slowmode} s slow mode` : '',
    ].filter(Boolean).join('; ');
    if (existing) {
      say(`channel: #${spec.name} exists: update it${what ? ` (${what})` : ''} under ${group.category}`);
      if (apply) await api('PATCH', `/channels/${existing.id}`, body);
      ids[spec.name] = existing.id;
    } else {
      say(`channel: create #${spec.name}${what ? ` (${what})` : ''} under ${group.category}`);
      if (apply) {
        const made = await api<Channel>('POST', `/guilds/${guild.id}/channels`, { name: spec.name, type, ...body });
        channels = [...channels, made];
        ids[spec.name] = made.id;
      }
    }
  }
}

// AutoMod: Discord's own spam and mention-spam filters, its slur and sexual-content lists, and common scam phrases.
interface Rule { id: string; name: string; trigger_type: number }
const rules = await api<Rule[]>('GET', `/guilds/${guild.id}/auto-moderation/rules`);
const block = [{ type: 1, metadata: { custom_message: 'Blocked by the server\'s filter.' } }];
const AUTOMOD = [
  { name: 'D2S spam', event_type: 1, trigger_type: 3, actions: block },
  { name: 'D2S mention spam', event_type: 1, trigger_type: 5, trigger_metadata: { mention_total_limit: 5, mention_raid_protection_enabled: true }, actions: block },
  { name: 'D2S slurs and sexual content', event_type: 1, trigger_type: 4, trigger_metadata: { presets: [2, 3] }, actions: block },
  {
    name: 'D2S scams',
    event_type: 1,
    trigger_type: 1,
    trigger_metadata: {
      keyword_filter: ['*free nitro*', '*discord.gift*', '*nitro giveaway*', '*steam gift*', '*airdrop*', '*crypto giveaway*'],
      // Lookalike domains (Discord's regex has no look-ahead): a misspelt or hyphenated discord or steamcommunity.
      regex_patterns: [
        'd[1l]sc[o0]r[cd]\\.|disc0r[cd]\\.|discorcl\\.|disc[o0]rd-[a-z]+\\.',
        'st[e3]a?r?n?mc[o0]mm?un[1l]ty\\.|stea(?:rn|n)community\\.|steamcomunity\\.|steam-?community-[a-z]+\\.',
      ],
    },
    actions: block,
  },
];
for (const rule of AUTOMOD) {
  const has = rules.some((r) => r.name === rule.name || (rule.trigger_type === 3 && r.trigger_type === 3) || (rule.trigger_type === 5 && r.trigger_type === 5));
  if (has) continue;
  say(`automod: ${rule.name}`);
  if (apply) await api('POST', `/guilds/${guild.id}/auto-moderation/rules`, { ...rule, enabled: true });
}

// The posts, pinned, once each (a pin whose first line matches counts).
const first = (text: string) => text.split('\n')[0];
for (const [name, text] of POSTS) {
  const channel = ids[name];
  if (!apply || !channel) {
    say(`post + pin in #${name}: "${first(text).slice(0, 70)}…"`);
    continue;
  }
  const pins = await api<{ content: string }[]>('GET', `/channels/${channel}/pins`);
  if (pins.some((p) => first(p.content) === first(text))) continue;
  say(`post + pin in #${name}`);
  const message = await api<{ id: string }>('POST', `/channels/${channel}/messages`, { content: text, allowed_mentions: { parse: [] } });
  await api('PUT', `/channels/${channel}/pins/${message.id}`);
}
// The forums' guides: a post of their own, pinned to the top (thread flag PINNED).
for (const [name, title, text] of GUIDES) {
  const forum = ids[name];
  if (!apply || !forum) {
    say(`forum guide in #${name}, pinned: "${title}"`);
    continue;
  }
  const active = await api<{ threads: Channel[] }>('GET', `/guilds/${guild.id}/threads/active`);
  const archived = await api<{ threads: Channel[] }>('GET', `/channels/${forum}/threads/archived/public`);
  if ([...active.threads, ...archived.threads].some((t) => t.parent_id === forum && t.name === title)) continue;
  say(`forum guide in #${name}, pinned: "${title}"`);
  const thread = await api<Channel>('POST', `/channels/${forum}/threads`, { name: title, message: { content: text, allowed_mentions: { parse: [] } } });
  await api('PATCH', `/channels/${thread.id}`, { flags: 2, locked: true });
}

// The release webhook posts to #changelog; its URL is never printed.
const hook = env.D2_DISCORD_WEBHOOK?.match(/\/webhooks\/(\d+)\//)?.[1];
if (hook) {
  say('webhook: the release webhook (deploy/announce.ts) posts to #changelog');
  if (apply && ids.changelog) await api('PATCH', `/webhooks/${hook}`, { channel_id: ids.changelog, name: 'D2 Survivors' });
}

for (const line of plan) console.log(`  ${apply ? '✓' : '·'} ${line}`);
console.log(apply ? 'Done.' : 'Run with --apply to do it.');
