// The plain website names the game it plays from as little as it can (HOR-8842): after the notice of 20 Nov (HOR-8360),
// brand-protection firms find sites by searching for the marks. The wiki and the patch notes are written for the
// desktop app and the game, where "Diablo II" is plain; on the website they say "the original" and "the remaster"
// instead, in English and Korean. Names inside the game stay as they are: the Sorceress's Blizzard, Diablo the boss,
// Baal the Lord of Destruction. The front page's one line that names the game is written in pages.ts, never through this.
// The footer's notice on every page says the project is unofficial without naming anyone.

/** Korean particles after a word ending in a vowel ("디아블로 II", read 투) as they follow one ending in a consonant (원작). */
const KO_PARTICLE: Record<string, string> = { 가: '이', 를: '을', 와: '과', 는: '은', 나: '이나', 로: '으로', 랑: '이랑', 야: '이야' };

/** Words that put "Diablo II" before a noun as an adjective: "a Diablo II hero", "its monster’s Diablo II treasure class". */
const DETERMINER = /(?:\b(?:a|an|A|An|one|One|its|Its|his|His|her|Her|their|Their|own|your|Your|the|The|every|Every|each|Each|classic)|\w['’]s)\s$/;

/** True where a rewrite starts a sentence (or a line of its own), so it takes a capital. */
const atStart = (before: string) => /(?:^|[>.!?:“"]\s*|\n\s*)$/.test(before) && !/\b(?:e\.g|i\.e|vs)\.\s*$/.test(before);

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One text's marks said plainly. Pure: the same text always gives the same words. */
export function quiet(text: string): string {
  let out = text
    // The remaster, by its names (before "Diablo II" alone, which its full name holds).
    .replace(/\b(Battle\.net )?Diablo II: Resurrected install(s?)\b/g, '$1install$2 of the remaster')
    .replace(/\bDiablo II(?:: Resurrected)? or D2R\b/g, 'the original or the remaster')
    .replace(/\bDiablo II and D2R\b/g, 'the original and the remaster')
    .replace(/\bDiablo II(?: and| \+) Lord of Destruction\b/g, 'the original and its expansion')
    .replace(/\bLord of Destruction(['’]s files)/g, 'the expansion$1')
    .replace(/\bDiablo II: Resurrected\b/g, 'the remaster')
    .replace(/\bD2R\b(?! (?:Kodia|Iris))/g, (_m, at: number, all: string) => (/[가-힣]\s?$/.test(all.slice(at - 2, at)) || /^[가-힣]/.test(all.slice(at + 3, at + 4)) ? '리마스터판' : 'the remaster'))
    .replace(/\bResurrected(?=['’]s)/g, 'the remaster')
    .replace(/\ba Diablo III or IV folder\b/g, 'a folder of a later game')
    .replace(/\bBlizzard(?:['’]s)? (files?)\b/g, 'the original’s $1')
    .replace(/\byour own Diablo II files\b/g, 'your own game files')
    .replace(/\bBlizzard['’]s copyright notice for Diablo II, Lord of Destruction and the remaster\b/g, 'the copyright notice for the original, its expansion and the remaster')
    .replace(/\b(as in|the ones) Resurrected\b/g, '$1 the remaster');
  // "Diablo II" (or "Diablo 2") itself: an adjective before a noun, a possessive, or the game.
  out = out.replace(/\bDiablo (?:II|2)\b(['’]s)?/g, (_m, poss: string | undefined, at: number, all: string) => {
    const before = all.slice(Math.max(0, at - 40), at);
    const after = all.slice(at + _m.length, at + _m.length + 2);
    let word: string;
    if (poss) word = 'the original’s';
    else if (DETERMINER.test(before) && /^ [A-Za-z]/.test(after)) word = 'original';
    else word = 'the original';
    return atStart(before) ? cap(word) : word;
  });
  out = out
    .replace(/\b(a|A) (original|install)\b/g, (_m, a: string, w: string) => `${a}n ${w}`)
    .replace(/\b(the|The) the original/g, '$1 original');
  // Korean: 디아블로 II → 원작, D2R and 레저렉션 → 리마스터판 (ending in ㄴ as 레저렉션 does, so its particles hold).
  out = out
    .replace(/디아블로 II: 레저렉션|레저렉션/g, '리마스터판')
    .replace(/디아블로 II(?: \+ |와 )파괴의 군주/g, '원작과 확장팩')
    .replace(/디아블로 III나 IV 폴더/g, '후속작 폴더')
    .replace(/블리자드(의)? 파일/g, '원작$1 파일')
    .replace(/파괴의 군주 파일/g, '확장팩 파일')
    .replace(/디아블로 (?:II|2)(가|를|와|는|나|로|랑|야)?/g, (_m, p: string | undefined) => `원작${p ? KO_PARTICLE[p] : ''}`)
    .replace(/원작, 파괴의 군주, 리마스터판에 대한 Blizzard의 /g, '원작, 확장팩, 리마스터판에 대한 ');
  return out;
}
