// Every base's inventory size and art against D2 1.14's tables (HOR-692): armor.txt, weapons.txt and misc.txt's
// invwidth × invheight by code, and for a base drawn with another's art until extracted (items.ts Base.art), that the
// two share D2's invfile. Grim Shield was 2×2 (D2's 2×3: a rare one, "Grim Emblem", HOR-660), and Swirling Crystal and
// Dimensional Shard 1×2 (D2's 1×3, HOR-643). A base added without its row here fails until it's written in.
import { describe, expect, test } from 'vitest';
import { artBase, baseList, itemSize, type Item } from '../src/game/items.ts';

// invwidth × invheight → the codes of that size (armor.txt, weapons.txt, misc.txt; LoD 1.14).
const SIZES: Record<string, string> = {
  '2x2':
    'cap skp hlm msk ci0 xlm ci1 uap ci2 ci3 ba1 ba2 ba3 ba4 ba5 ba6 ba7 ba8 ba9 baa bab bac bad bae baf ' +
    'dr1 dr2 dr3 dr4 dr5 dr6 dr7 dr8 dr9 dra drb drc drd dre drf buc sml ne1 ne2 ne3 ne4 ne5 ne6 ne7 ne8 ' +
    'ne9 nea neb ned neg nee nef pa1 pa2 pa5 pa6 pa7 paa pab pac paf lgl vgl tgl mgl lbt vbt mbt xtb tbt ' +
    'xlb xvb xmb ulb uvb umb utb xlg xvg xmg xtg ulg uvg umg utg xap xkp xsk ukp ulm usk xuc xml uuc uml ' +
    'ghm crn xhm xrn uhm urn hgl xhg uhg hbt xhb uhb ' +
    // HOR-866.
    'fhl xhl uhl bhm xh9 uh9',
  '2x3':
    'qui lea chn xea xtp uui sbw hbw cbw sbb swb wsp 9ws 7ws fla whm bsd lsd 7cr axe lax 2ax btx wax gix ' +
    '7wa bal lrg xsh kit 9ax 9la 92a 9bt 9wa 9gi 7la 7ax 72a 7bt 7gi 8sb 8hb 8cb 8s8 8sw 6sb 6hb 6cb 6s7 ' +
    '6sw 9wh 7wh 9fl 7fl bsh xrg xit urg uit ush crs 9cr 9bs 9ls 7bs 7ls 9b8 7b8 xui ltp xhn uhn uea utp ' +
    'lxb 8lx 6lx stu spl fld xtu xpl xld utu upl uld tow xow uow ' +
    // HOR-866.
    'bax 9ba 7ba mpi 9mp 7mp gma 9gm 7gm mxb 8mx 6mx rxb 8rx 6rx hla xla ula rng xng ung scl xcl ucl brs ' +
    'xrs urs plt xlt ult gth xth uth ful xul uul aar xar uar spk xpk upk',
  '1x2':
    'ob1 ob2 ob3 ob4 ob6 ob7 ob8 ob9 obb obc obd obe wnd ywn bwn gwn 9wn 9yw 9bw 9gw 7wn 7yw 7bw 7gw tax ' +
    '9ta 7ta tkf dgr 9dg 9tk 7dg 7tk ' +
    // HOR-866.
    'dir 9di 7di bkf 9bk 7bk ' +
    // HOR-1367: the Large Charm.
    'cm2',
  '1x3':
    'ob5 oba obf sst jav pil am5 ssp ama amf scp gsc 9sc 9qs 7sc 7qs clb mac mst 7mt ssd scm wsd hax ktr ' +
    'wrb axf ces clw btl skr 9ar 9wb 9xf 9cs 9lw 9tw 9qr 7ar 7wb 7xf 7cs 7lw 7tw 7qr 9ha 7ha 9cl 7cl 9ja ' +
    '9pi 9s9 7ja 7pi 7s7 9ma 9mt 7ma 8ss 6ss 9ss 9sm 9wd 7ss 7sm 7wd bld 9bl 7bl ' +
    // HOR-866.
    'spc 9sp 7sp sbr 9sb 7sb flc 9fc 7fc kri 9kr 7kr ' +
    // HOR-1367: the Grand Charm. HOR-715: misc.txt's Arrows and Bolts.
    'cm3 aqv cqv',
  '1x4':
    'lst cst bst glv 2hs clm gis 9gl 7gl 8ls 8cs 8bs 6ls 6cs 6bs 92h 9cm 9gs 72h 7cm 7gs tsp 9ts 7ts ' +
    // HOR-866.
    'bsw 9b9 7b7',
  '2x4':
    'wst lbw am1 am2 am7 lwb am6 amb amc am3 am4 am8 am9 amd ame gsd gax pa3 pa4 pa8 pa9 pad pae 9ga 7ga ' +
    '8lb 8lw 6lb 6lw 8ws 6ws 9gd 7gd hxb 8hx 6hx spr pik 9sr 9p9 7sr 7p7 bar hal 9b7 9h9 7o7 7h7 gts xts ' +
    'uts ' +
    // HOR-866.
    'mau 9m9 7m7 flb 9fb 7fb tri 9tr 7tr brn 9br 7br spt 9st 7st vou 9vo 7vo scy 9s8 7s8 pax 9pa 7pa wsc ' +
    '9wc 7wc lbb 8l8 6l7',
  '2x1': 'lbl tbl ulc zlb ztb utc vbl mbl hbl zvb zmb zhb uvc umc uhc',
  // HOR-1367: the Small Charm beside them.
  // HOR-4663: misc.txt's Jewel, and the Twisted Essence of Suffering Larzuk's Essence is drawn as. HOR-6256: the
  // Burning Essence of Terror.
  // HOR-8111: Tools of the Trade's two essences, misc.txt's ceh and fed.
  '1x1': 'rin amu cm1 jew tes bet ceh fed',
};

// invfile → the codes drawn with it, for the bases that share art and the bases whose art they borrow.
const INVFILES = [
  'inv2ax: 2ax 72a 92a', 'inv2hs: 2hs 72h 92h', 'invaxe: 7ax 9ax axe', 'invbal: 7b8 9b8 bal', 'invbsd: 7bs 9bs bsd',
  'invbsh: bsh ush xsh', 'invbst: 6bs 8bs bst', 'invbtx: 7bt 9bt btx', 'invbuc: buc uuc xuc', 'invcap: cap xap',
  'invcbw: 6cb 8cb cbw', 'invchn: chn uhn xhn', 'invclb: 7cl 9cl clb', 'invclm: 7cm 9cm clm', 'invcrs: 7cr 9cr crs',
  'invcst: 6cs 8cs cst', 'invfla: 7fl 9fl fla', 'invgax: 7ga 9ga gax', 'invgis: 7gs 9gs gis', 'invgix: 7gi 9gi gix',
  'invglv: 7gl 9gl glv', 'invgsd: 7gd 9gd gsd', 'invhax: 7ha 9ha hax', 'invhbw: 6hb 8hb hbw', 'invhlm: hlm ulm',
  'invjav: 7ja 9ja jav', 'invkit: kit uit xit', 'invlax: 7la 9la lax', 'invlbl: lbl zlb', 'invlbt: lbt ulb xlb',
  'invlbw: 6lb 8lb lbw', 'invlea: lea uea', 'invlgl: lgl ulg xlg', 'invlrg: lrg urg xrg', 'invlsd: 7ls 9ls lsd',
  'invlst: 6ls 8ls lst', 'invltp: ltp utp xtp', 'invlwb: 6lw 8lw lwb', 'invmac: 7ma 9ma mac', 'invmbt: mbt umb xmb',
  'invmgl: mgl umg xmg', 'invmsk: msk usk xsk', 'invmst: 9mt mst', 'invpil: 7pi 9pi pil', 'invqlt: qui xui',
  'invsbb: 6s7 8s8 sbb', 'invsbw: 6sb 8sb sbw', 'invscm: 7sm 9sm scm', 'invskp: skp ukp xkp', 'invsml: sml uml xml',
  'invssd: 7ss 9ss ssd', 'invssp: 7s7 9s9 ssp', 'invsst: 6ss 8ss sst', 'invswb: 6sw 8sw swb', 'invtax: 7ta tax',
  'invtbl: tbl utc ztb', 'invtbt: tbt utb xtb', 'invtgl: tgl utg xtg', 'invvbt: uvb vbt xvb', 'invvgl: uvg vgl xvg',
  'invwax: 9wa wax', 'invwhm: 7wh 9wh whm', 'invwsd: 7wd 9wd wsd', 'invwst: 6ws 8ws wst',
];

const sizeOf = new Map<string, string>();
for (const [size, codes] of Object.entries(SIZES)) for (const code of codes.split(' ')) sizeOf.set(code, size);
const invfileOf = new Map<string, string>();
for (const row of INVFILES) {
  const [file, codes] = row.split(': ');
  for (const code of codes.split(' ')) invfileOf.set(code, file);
}
const BASES = baseList();
const codeOf = new Map(BASES.map((b) => [b.name, b.code]));

describe("every base against D2's tables", () => {
  test('takes the cells D2 gives it', () => {
    const wrong = BASES.flatMap((b) => {
      const d2 = sizeOf.get(b.code);
      const [w, h] = itemSize({ base: b.name } as Item);
      return d2 === `${w}x${h}` ? [] : [`${b.name} (${b.code}): ${w}x${h}, D2's ${d2 ?? 'not written here'}`];
    });
    expect(wrong).toEqual([]);
  });

  test('a base drawn with another base\'s art shares its invfile', () => {
    const wrong = BASES.flatMap((b) => {
      const art = artBase(b.name);
      if (art === b.name) return [];
      const own = invfileOf.get(b.code);
      const borrowed = invfileOf.get(codeOf.get(art)!);
      return own && own === borrowed ? [] : [`${b.name} (${own ?? '?'}) drawn as ${art} (${borrowed ?? '?'})`];
    });
    expect(wrong).toEqual([]);
  });

  test('the table lists the game\'s bases and no others', () => {
    expect([...sizeOf.keys()].sort()).toEqual(BASES.map((b) => b.code).sort());
  });
});
