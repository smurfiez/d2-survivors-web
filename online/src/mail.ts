// The sign-in code's email (HOR-7087). Sent through Resend first where its key is set (HOR-7610: Cloudflare Email
// Service's quota was 200 emails a day, which an opening's sign-ups would spend in an hour), and through Email Service's
// send_email binding where Resend can't send it or isn't set. The one function that sends.

import { ApiError } from './http.ts';

export const FROM = 'sign-in@d2survivors.example';
/** Resend's sender where RESEND_FROM is unset: its own subdomain, verified at Resend, apart from Email Service's records. */
export const RESEND_FROM = 'sign-in@mail.d2survivors.example';
/** Resend's API (https://resend.com/docs/api-reference/emails/send-email). */
export const RESEND_URL = 'https://api.resend.com/emails';
/** How long Resend's answer is waited for before Email Service is tried. */
export const RESEND_TIMEOUT_MS = 8_000;

export type Lang = 'en' | 'ko';

/** What sending needs from the Worker's environment. */
export interface MailEnv {
  EMAIL: SendEmail;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
}

/** The email's subject and body in the player's language. */
export function codeMail(code: string, lang: Lang) {
  if (lang === 'ko') {
    return {
      subject: `D2 Survivors 로그인 코드: ${code}`,
      text: `D2 Survivors 로그인 코드는 ${code}입니다.\n10분 동안 사용할 수 있습니다.\n\n요청하지 않았다면 이 메일을 무시하세요. 코드 없이는 아무 일도 일어나지 않습니다.\n`,
      lines: [`D2 Survivors 로그인 코드:`, '10분 동안 사용할 수 있습니다.', '요청하지 않았다면 이 메일을 무시하세요. 코드 없이는 아무 일도 일어나지 않습니다.'],
    };
  }
  return {
    subject: `Your D2 Survivors code: ${code}`,
    text: `Your code to sign in to D2 Survivors is ${code}.\nIt works for 10 minutes.\n\nIf you didn't ask for it, ignore this email: nothing happens without the code.\n`,
    lines: ['Your code to sign in to D2 Survivors:', 'It works for 10 minutes.', "If you didn't ask for it, ignore this email: nothing happens without the code."],
  };
}

/** Why Resend didn't send: the address itself refused (no other sender would do better), or Resend's own trouble. */
export type ResendOutcome = { sent: string } | { refused: true } | { failed: string };

/**
 * One try through Resend. A 422 on the recipient is the address's; any other failure is Resend's, for Email Service to
 * try. The alerts (alerts.ts, HOR-7874) send through it too where Email Service didn't: their own sender's name, text
 * alone (`html` null), and the tests' fetch.
 */
export async function viaResend(
  key: string,
  from: string,
  to: string,
  mail: { subject: string; text: string },
  html: string | null,
  name = 'D2 Survivors',
  fetcher: typeof fetch = fetch,
): Promise<ResendOutcome> {
  try {
    const answer = await fetcher(RESEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `${name} <${from}>`, to: [to], subject: mail.subject, text: mail.text, ...(html !== null && { html }) }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    const body = (await answer.json().catch(() => ({}))) as { id?: string; name?: string; message?: string };
    if (answer.ok && body.id) return { sent: body.id };
    // An invalid recipient is the address's fault: Email Service would refuse it too.
    if (answer.status === 422 && /`to`|\bto field|recipient/i.test(body.message ?? '')) return { refused: true };
    return { failed: `${answer.status} ${body.name ?? ''} ${body.message ?? ''}`.trim() };
  } catch (error) {
    return { failed: (error as Error).message };
  }
}

/**
 * Sends `code` to `to`: through Resend where its key is set, then Email Service where Resend failed or isn't set. A
 * refusal becomes the API's error: try later for Email Service's limits, the address refused, else a 502.
 */
export async function sendCode(env: MailEnv, to: string, code: string, lang: Lang): Promise<string> {
  const mail = codeMail(code, lang);
  const [intro, valid, ignore] = mail.lines;
  const html =
    `<div style="font-family:Georgia,serif;color:#222;max-width:480px">` +
    `<p>${intro}</p><p style="font-size:32px;letter-spacing:6px;font-weight:bold">${code}</p>` +
    `<p>${valid}</p><p style="color:#777">${ignore}</p></div>`;
  if (env.RESEND_API_KEY) {
    const resend = await viaResend(env.RESEND_API_KEY, env.RESEND_FROM || RESEND_FROM, to, mail, html);
    if ('sent' in resend) return resend.sent;
    if ('refused' in resend) throw new ApiError(400, 'address_refused', "Email can't be sent to this address.");
    console.error('resend failed, trying Email Service', resend.failed);
  }
  try {
    const sent = await env.EMAIL.send({ to, from: { email: FROM, name: 'D2 Survivors' }, subject: mail.subject, text: mail.text, html });
    return sent.messageId;
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    console.error('email send failed', code, (error as Error).message);
    if (code === 'E_RATE_LIMIT_EXCEEDED' || code === 'E_DAILY_LIMIT_EXCEEDED') {
      throw new ApiError(503, 'email_busy', "Sign-in emails can't go out right now. Try again later.", { retryAfter: 600 });
    }
    if (code === 'E_RECIPIENT_SUPPRESSED') throw new ApiError(400, 'address_refused', "Email can't be sent to this address.");
    throw new ApiError(502, 'email_failed', "The email couldn't be sent. Try again in a minute.");
  }
}
