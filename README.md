# Station Kestrel-14 — Breakout Barometer

[![make.fun bounty](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/muse-kien/undervisited-radar/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/muse-kien/undervisited-radar/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

Entry for [Undervisited Radar: Rank the Next Roblox Breakout](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4) on make.fun.

**Verified on the kit's 13 public examples with the official checker: 13/13 pass — the sponsor example at score 1.000, all 12 practice snapshots at ≥ 0.4 (9 of 12 at ≥ 0.6), all 3 nothing-broke-out weeks answered with an exact empty list, practice mean score 0.712.**

## What it does

The program reads one snapshot from `/input/<id>.in` and writes `{"ranked": [...]}` to `/output/<id>.out`: the games under 25,000 visits it expects to pass 100,000 visits within 30 days, likeliest first, at most 10. It runs on Node 22 with zero dependencies and is fully deterministic — no randomness, no clock, no network.

## How it works

**Pass 1 — the platform barometer.** Games at 25,000+ visits are never ranked, but they are read as a macro instrument: the median weighted log-slope of the established cohort, the drift of its aggregate 14-day curve, the share of established games rising, and the 90th-percentile slope of the eligible tail combine into a continuous regime index R. Viral weeks sit high (R ≈ +2.5…+3.2 on the practice set), nothing-broke-out weeks sit deep negative (R ≈ −0.5…−0.9), and the classifier switches policy by regime.

**Pass 2 — per-game forecasts.** Each eligible game gets features from its active window only (pre-release zeros excluded): a robust current level (median-capped last-3 mean), recency-weighted and late/early log slopes, window ratios, trend consistency, and snapshot-relative staying-power z-scores from favorites ratio and session length. Three spike/fade traps are handled explicitly: an unconfirmed last-day spike re-fits the trend without that day; a faded spike scores against the game; and an end-of-window jump (last two days ≥ 5× the earlier median — a featured-slot spike, not growth) re-fits trend, level and window ratio on the pre-jump days. A damped 30-day trajectory — growth shrunk toward the platform drift by an age-reliability weight, deviation persisting with factor rho — yields V30_hat and the log-gap margin M_gap = ln((V30_hat + 1) / (100,000 − visits)), which a calibrated logistic turns into a breakout probability p_i.

**The empty-list detector.** On a nothing-broke-out week one wrong pick scores 0, so returning `[]` requires convergence of macro and micro weakness (Gate B), behind a hard zero-candidate floor (Gate A) and a solo-breakout safety veto that protects quiet weeks with one clear riser.

**Exact list cutting.** List length K is not a heuristic: for each candidate, a Poisson-Binomial dynamic program over the whole eligible field gives the exact distribution of the other games' breakout count, convolved with the regime's invisible late-riser PMF, and K* maximizes the exact expected NDCG-style score. This is what stops quiet weeks from being diluted (picking 10 on a 2-breakout week caps the score at ~0.36) and viral weeks from being starved.

## Proof on the public practice snapshots (final fit, official checker)

| Snapshot | True regime | Predicted | R | True breakouts | Picks K | Hits | Score | ≥ 0.4 | ≥ 0.6 |
|---|---|---|---|---|---|---|---|---|---|
| p01 | quiet | empty-candidate, veto → 1 pick | -0.17 | 2 | 1 | 1 | 0.613 | yes | yes |
| p02 | quiet | normal | 0.84 | 2 | 2 | 1 | 0.613 | yes | yes |
| p03 | quiet | normal | 0.35 | 3 | 2 | 2 | 0.765 | yes | yes |
| p04 | normal | viral | 1.25 | 5 | 5 | 2 | 0.485 | yes | no |
| p05 | normal | viral | 1.37 | 4 | 4 | 2 | 0.637 | yes | yes |
| p06 | normal | normal | 0.72 | 7 | 4 | 3 | 0.567 | yes | no |
| p07 | viral | viral | 2.48 | 15 | 10 | 7 | 0.632 | yes | yes |
| p08 | viral | viral | 3.10 | 14 | 10 | 5 | 0.642 | yes | yes |
| p09 | viral | viral | 3.18 | 16 | 10 | 6 | 0.588 | yes | no |
| p10 | empty | empty | -0.54 | 0 | 0 | 0 | 1.000 | yes | yes |
| p11 | empty | empty | -0.58 | 0 | 0 | 0 | 1.000 | yes | yes |
| p12 | empty | empty | -0.92 | 0 | 0 | 0 | 1.000 | yes | yes |

Out-of-fold validation (3-fold leave-one-regime-out, parameters refit on 8 snapshots and scored on the held-out 4): **9/12 held-out cases ≥ 0.4, 5/12 ≥ 0.6, all 3 held-out empty weeks exact, held-out mean 0.600** — the final-fit numbers above are not an artifact of tuning on the cases shown.

### Regime separation on the practice set

| Regime | gEstMed range | shareEstUp range | R range | top-pick p1 range |
|---|---|---|---|---|
| viral | 0.0215..0.0266 | 0.80..0.90 | 2.48..3.18 | 0.99..1.00 |
| normal | 0.0001..0.0025 | 0.47..0.50 | 0.72..1.37 | 0.74..0.98 |
| quiet | -0.0123..-0.0021 | 0.25..0.43 | -0.17..0.84 | 0.16..0.65 |
| empty | -0.0261..-0.0221 | 0.14..0.19 | -0.92..-0.54 | 0.02..0.21 |

### Ablations (practice mean score, same ranking pipeline)

| Variant | Mean | ≥ 0.4 |
|---|---|---|
| Full model | 0.712 | 12/12 |
| Fixed K = 10 (no expected-score cutting) | 0.341 | 5/12 |
| No empty-list Gate B | 0.462 | 9/12 |
| Spike/fade probability suppression off | 0.693 | 12/12 |

## Hard-constraint verification

- **Determinism:** all 13 public examples run twice produce byte-identical outputs (13/13). SHA-256 prefixes of the outputs: ex1 `0c2c9395405e`, p01 `25b07127efe9`, p02 `41384f5f3305`, p03 `9d4deee87208`, p04 `df71d8395f37`, p05 `4c16747a9d99`, p06 `6a05385fbdb2`, p07 `99a5abd83b64`, p08 `f0d49e313ebc`, p09 `8b83c979fb28`, p10–p12 `743772b1ba9` (the empty list).
- **Eligibility:** 0 ineligible picks across all runs — candidates are drawn only from games with visits < 25,000, and a final guard in `main.ts` re-checks eligibility, uniqueness and the 10-pick cap before writing.
- **Performance:** the solver itself takes ≤ ~40 ms on the largest practice snapshots (cap: 2,000 ms per case, interpreter start included); a full process run measured 0.69–0.94 s per case on a loaded shared VM. Peak memory in the dev harness ~100 MB (cap 1,024 MB).
- **Size:** the counted repository is ~29 KB of source (tar.gz ~11 KB), far under the 1 MiB cap.

## Layout

- `main.ts` — entrypoint: resolves `/input` → `/output` (or two CLI path arguments), parses, solves, guards invariants, writes canonical single-line JSON.
- `lib/types.ts` — data interfaces and the Weights contract.
- `lib/features.ts` — active-window slicing, robust level, slopes, spike/fade/jump detectors, retention z-scores.
- `lib/regime.ts` — the established-game barometer and regime index.
- `lib/forecast.ts` — damped trajectory, log-gap margin, calibrated probability.
- `lib/select.ts` — empty-list detector and the exact Poisson-Binomial expected-score cutter.
- `lib/solve.ts` — the two-pass pipeline.
- `lib/weights.ts` — the fitted parameters (plain rounded floats; no training data).

## Run it

```
node main.ts /input/<id>.in /output/<id>.out   # or no arguments inside the harness
```
