// The claim page as a Vite entry: the shared chrome markers, no inline styles, the claim flow ids and the shim script.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const html = readFileSync('claim/index.html', 'utf8');

const IDS = [
  'claim-banner',
  'claim-auth-signed-out',
  'claim-auth-signed-in',
  'claim-account-name',
  'claim-account-id',
  'btn-signin-google',
  'btn-signin-discord',
  'btn-signin-passkey',
  'btn-signout',
  'claim-existing',
  'claim-existing-name',
  'claim-existing-id',
  'claim-existing-status',
  'claim-existing-count',
  'claim-snapshots-body',
  'btn-resync',
  'claim-flow',
  'claim-lookup-form',
  'claim-lookup-name',
  'claim-lookup-mode',
  'btn-lookup',
  'claim-lookup-results',
  'claim-challenge-box',
  'claim-nonce-code',
  'btn-copy-nonce',
  'claim-nonce-countdown',
  'claim-challenge-target',
  'btn-cancel-challenge',
  'btn-verify-claim',
  'claim-step-status',
];

describe('the claim page', () => {
  test('is a Vite page with the shared chrome markers and no inline styles', () => {
    expect(html).toContain('<!--site:bar-->');
    expect(html).toContain('<!--site:footer-->');
    expect(html).toContain('<!--site:head-->');
    expect(html).toContain('<!--site:seo-->');
    expect(html).toContain('src="/src/landing/claim.ts"');
    expect(html).not.toMatch(/<style[\s>]/i);
    expect(html).not.toMatch(/horchatastudio|https:\/\/d2survivors\.lol/i);
  });

  test('keeps every claim flow id', () => {
    for (const id of IDS) expect(html).toContain(`id="${id}"`);
  });

  test('has the claim flow and theme colour', () => {
    expect(html).toContain('id="claim-flow"');
    expect(html).toContain('name="theme-color" content="#11151b"');
  });
});
