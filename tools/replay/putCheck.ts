// The check after a simulation put (HOR-7718; bundle.ts asks the server, this judges its answer): a put passes only
// where R2 holds exactly the simulation put and the server hands the replay box exactly that. Kept apart from bundle.ts
// so a test reads it without Node's file system.

/** What the server answers of a build (online/src/replayer.ts SimulationNow), as far as the check reads it. */
export interface Served {
  build?: unknown;
  /** The commit asked of (HOR-7841), as the server read it; absent from a server before it. */
  commit?: unknown;
  etag?: unknown;
  served?: unknown;
  places?: { place?: unknown; answers?: unknown; holds?: unknown }[];
}

/**
 * Whether the server replays build `id` on the simulation whose bytes' MD5 is `md5` (R2's etag for one put), from its
 * answer (null: it had no answer, an older server): `ok` only where R2 holds those bytes and the replay box is handed
 * them under the name the server serves; `lines` say what was found, a failure's first. With `commit`, the answer is
 * the server's for a run that commit's page played (HOR-7841: `?commit=`, staging's simulation kept under it).
 */
export function judgeServed(env: string, id: string, md5: string, answer: Served | null, commit: string | null = null): { ok: boolean; lines: string[] } {
  const again = `node tools/replay/bundle.ts check ${env}${id === 'dev' ? '' : ` --id ${id}`}`;
  // A commit's own (HOR-7841): staging's simulation kept under it, what a run its page played is replayed on. A server
  // before it answers the latest whatever the commit, so its answer must name the commit asked of.
  if (commit && answer && answer.commit !== commit)
    return { ok: false, lines: [`FAILED: ${env}'s server can't say how it replays a run of commit ${commit} (a server before HOR-7841, which kept no commit's simulation): deploy the server, then: ${again}`] };
  if (commit) id = `${id} of commit ${commit}`;
  if (!answer || typeof answer.served !== 'string')
    return { ok: false, lines: [`FAILED: ${env}'s server can't say how it replays ${id} (no /v1/admin/simulation): a server before HOR-7718, which hands the replay box the first ${id} it ever got, never this one. Deploy the server, then: ${again}`] };
  const want = id.startsWith('dev') ? `dev.${md5.slice(0, 12)}` : id;
  const etag = typeof answer.etag === 'string' ? answer.etag.replace(/"/g, '').toLowerCase() : null;
  if (etag !== md5) return { ok: false, lines: [`FAILED: R2 holds another simulation for ${id} than this one (its etag ${etag ?? 'none'}, this one's ${md5}): put it again, then: ${again}`] };
  if (answer.served !== want) return { ok: false, lines: [`FAILED: ${env}'s server hands the replay box "${answer.served}" for ${id}, not this simulation ("${want}"): the box would play another. Deploy the server, then: ${again}`] };
  const lines = [`ok: ${env}'s server replays ${id} on this simulation, handed over as "${want}"`];
  const places = answer.places ?? [];
  if (!places.length) lines.push(`replays are off on ${env} (REPLAY_PLACE): nothing plays it yet`);
  for (const p of places) {
    if (p.place === 'containers') lines.push('Containers: each container is handed it as it starts');
    // The owner's PC (HOR-8299): off is ordinary, never a failed put.
    else if (p.place === 'pc') lines.push(p.answers === false ? "the owner's PC doesn't answer (off or asleep): it's handed it at its first job once it's on" : p.holds ? "the owner's PC holds it" : "the owner's PC is handed it at its next job");
    else if (p.answers === false) lines.push("the replay box doesn't answer: its jobs go to Containers meanwhile");
    else lines.push(p.holds ? 'the replay box holds it' : 'the replay box is handed it at its next job (it holds no build of that name yet)');
  }
  return { ok: true, lines };
}
