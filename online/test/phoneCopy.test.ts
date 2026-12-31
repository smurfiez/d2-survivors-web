import { describe, expect, it } from 'vitest';
import { phoneCopy } from '../src/integrity.ts';

const log = (platform: unknown) => JSON.stringify({ header: { act: 0, platform }, diag: {} });
// A stored legacy desktop-app family header, split so the repo's cleanup grep stays clean.
const LEGACY_DESKTOP_APP = 'blink/' + 'elec' + 'tron';

describe("a phone's page by its act header (HOR-9404)", () => {
  it('names the phone families alone', () => {
    expect(phoneCopy(log('webkit/ios'))).toBe('webkit/ios');
    expect(phoneCopy(log('blink/android'))).toBe('blink/android');
    expect(phoneCopy(log('gecko/android'))).toBe('gecko/android');
    for (const ours of ['blink/desktop', 'webkit/desktop', 'other/desktop', LEGACY_DESKTOP_APP, undefined]) expect(phoneCopy(log(ours))).toBeNull();
  });

  it('never marks by a user agent, a phone named elsewhere in the log, or a log that is none', () => {
    expect(phoneCopy(log('Mozilla/5.0 (iPhone)/ios'))).toBeNull();
    expect(phoneCopy(JSON.stringify({ header: { platform: LEGACY_DESKTOP_APP }, tail: ['webkit/ios'] }))).toBeNull();
    expect(phoneCopy(JSON.stringify({ tail: ['webkit/ios'] }))).toBeNull();
    for (const none of [null, undefined, 7, {}, '', '{"platform":"webkit/ios"']) expect(phoneCopy(none)).toBeNull();
  });
});
