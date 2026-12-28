// Turnstile on the code request (HOR-7087): the token the website's widget gave, checked with Cloudflare's siteverify.

export const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Whether Turnstile vouches for `token`, from the caller at `ip`. */
export async function passesTurnstile(secret: string, token: unknown, ip: string | null): Promise<boolean> {
  if (!secret) throw new Error('TURNSTILE_SECRET is missing: see deploy/online.md.');
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set('remoteip', ip);
  const answer = await fetch(SITEVERIFY, { method: 'POST', body: form });
  if (!answer.ok) return false;
  const result = (await answer.json()) as { success?: unknown };
  return result.success === true;
}
