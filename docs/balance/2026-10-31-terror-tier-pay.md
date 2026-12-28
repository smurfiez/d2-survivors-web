# Terror's pay by tier (HOR-5245), 31 Oct

**The owner's call:** each Terror tier pays more, so pushing pays better than farming a low tier. Spread the ramp past tier 12 and keep climbing after it. The mid-tier nerf is accepted.

## Before and after

Before, a tier's pay came from its affixes: +25% Magic Find, +10% experience and +25% gold each. A tier has 5 affixes by tier 12, so the pay stopped growing there. Items came at 40% of Hell's chances at every tier (HOR-972).

After, the pay goes by the tier's number (`terrorAffixes.ts` `tierPay`):

- **Magic Find and gold:** +3% a tier up to tier 40, then +2% a tier with no cap.
- **Experience:** +1% a tier.
- **Items:** +2% a tier, applied to the 40% share (`combat.ts` `terrorShare`).
- **Gold piles:** the affixes still give more of them, through D2's NoDrop (HOR-549).

| Tier | MF before → after | Uniques per item | Rares per item | Items per kill | Uniques per kill |
|---|---|---|---|---|---|
| 1 | +25% → +3% | ×0.97 | ×0.96 | ×1.02 | ×0.99 |
| 5 | +75% → +15% | ×0.93 | ×0.90 | ×1.10 | ×1.02 |
| 12 | +125% → +36% | ×0.91 | ×0.87 | ×1.24 | ×1.13 |
| 30 | +125% → +90% | ×0.97 | ×0.95 | ×1.60 | ×1.55 |
| 40 | +125% → +120% | ×1.00 | ×0.99 | ×1.80 | ×1.80 |
| 72 | +125% → +184% | ×1.05 | ×1.08 | ×2.44 | ×2.56 |
| 100 | +125% → +240% | ×1.09 | ×1.14 | ×3.00 | ×3.27 |

The unique and rare columns use D2's diminishing Magic Find (`items.ts` `MF_FACTOR`: 250 for uniques, 600 for rares) for a hero with 300 MF from her gear. Each item rolls slightly worse at tiers 1–30, but the extra items more than make up for it from tier 5 on. Only gold is a plain loss below tier 40: +125% before, +36% at tier 12 now.

## Items a minute, worked out from HOR-4071's measure

HOR-4071's triage (28 Oct) measured, in the Node harness, a level-92 Sorceress and a level-91 Barbarian in god mode, 12 runs an arm:

| | Items/min before | Items per 1k kills before | After (×items) |
|---|---|---|---|
| Terror 1 | 6.24 | 12.5 | 6.4 / 12.8 |
| Terror 10 | 3.63 | 9.6 | 4.4 / 11.5 |
| Terror 30 | 1.34 | 6.2 | 2.1 / 9.9 |

**Not played:** the "after" column multiplies the measured numbers by the tier's item share. The change is a plain multiplier on the champion, unique and horde item chances, and it doesn't change how fast a hero clears a tier. The act boss's two items don't change, so the real numbers come out slightly lower. On 31 Oct another session's harness (HOR-4942) was using the Mac, so no before/after runs were played. The balance check before the release plays the tiers on the new code.

Items a minute still fall from tier 1 to tier 30 for these bots, because they clear deep tiers slowly. Live heroes at those tiers are far stronger, and a kill at tier 30 now drops 1.6 times what it did.
