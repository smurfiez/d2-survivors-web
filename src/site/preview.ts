// A run's link preview (HOR-8691, deploy/site.md "Run links"): the page a chat app reads at d2survivors.example/run/<id>,
// its Open Graph tags saying the run in a line (who, class, tier, time, mode), its colour the class's, its picture the
// site's share card; a person is sent on to the run on the leaderboard (#run=<id>). Written by the preview service
// (server/sitePreview.ts) from live's public run record. Text only, escaped: a player's name is other people's text.
import type { StoredRun } from '../leaderboard/api.ts';

export const SITE = 'https://d2survivors.example';
export const CARD = `${SITE}/assets/og-card.png`;

/** Each class's colour, as site.css --c-<class>: a chat app's stripe beside the preview. */
export const CLASS_COLOURS: Record<string, string> = {
  amazon: '#f0a64b',
  assassin: '#c38cff',
  barbarian: '#ec5a40',
  druid: '#9fd05e',
  necromancer: '#77dcc2',
  paladin: '#f5e3a3',
  sorceress: '#66aaff',
  warlock: '#e0567a',
};

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const title = (cls: string) => cls.replace(/^./, (c) => c.toUpperCase());
const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** A run id as the boards make them: letters and digits, nothing a path or a page could misread. */
export const RUN_ID = /^[A-Za-z0-9_-]{6,40}$/;

/** The preview's page for run `id` (`run` null when the server doesn't have it: the site's own preview then). */
export function previewPage(id: string, run: StoredRun | null, hc: boolean): string {
  const target = `/leaderboards/#run=${encodeURIComponent(id)}${hc ? '&hc=1' : ''}`;
  let heading = 'D2 Survivors · Leaderboard';
  let line = 'A run on the D2 Survivors online leaderboard.';
  let colour = '#d6a84e';
  if (run) {
    const h = run.hero;
    const where = run.board.kind === 'tier' ? `Terror tier ${run.board.tier}` : title(run.board.difficulty);
    heading = `${run.name ?? title(h.class)}: ${title(h.class)}, ${where} in ${time(run.time)}`;
    const gear = h.gear.map((g) => (g.item.n && g.item.n !== g.item.b ? g.item.n : '')).filter(Boolean).slice(0, 5);
    const skills = h.skills.filter((s) => s.level > 0).sort((a, b) => b.level - a.level).slice(0, 3).map((s) => s.name);
    line = [`Level ${h.level} ${hc ? 'Hardcore' : 'Softcore'} ${title(h.class)}.`, skills.length ? `Skills: ${skills.join(', ')}.` : '', gear.length ? `Wearing ${gear.join(', ')}.` : ''].filter(Boolean).join(' ');
    colour = CLASS_COLOURS[h.class] ?? colour;
  }
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${esc(heading)}</title>
    <meta name="description" content="${esc(line)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="D2 Survivors" />
    <meta property="og:title" content="${esc(heading)}" />
    <meta property="og:description" content="${esc(line)}" />
    <meta property="og:url" content="${SITE}/run/${esc(encodeURIComponent(id))}" />
    <meta property="og:image" content="${CARD}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="theme-color" content="${colour}" />
    <meta http-equiv="refresh" content="0; url=${esc(target)}" />
  </head>
  <body style="background:#08070b;color:#ddd2bc;font-family:Georgia,serif">
    <p><a href="${esc(target)}" style="color:#d6a84e">${esc(heading)}</a></p>
  </body>
</html>
`;
}
