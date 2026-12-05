# Station Kestrel-14 — Breakout Barometer

[![make.fun bounty](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/muse-kien/undervisited-radar/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/muse-kien/undervisited-radar/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

Entry for [Undervisited Radar: Rank the Next Roblox Breakout](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4) on make.fun.

**Verified on the kit's 13 public examples with the official checker: 13/13 pass — the sponsor example at score 1.000, all 12 practice snapshots at ≥ 0.4 (8 of 12 at ≥ 0.6), all 3 nothing-broke-out weeks answered with an exact empty list, practice mean score 0.742.**

## What it does

The program reads one snapshot from `/input/<id>.in` and writes `{"ranked": [...]}` to `/output/<id>.out`: the games under 25,000 visits it expects to pass 100,000 visits within 30 days, likeliest first, at most 10. It runs on Node 22 with zero dependencies and is fully deterministic — no randomness, no clock, no network.

## How it works

**Pass 1 — the platform barometer.** Games at 25,000+ visits are never ranked, but they are read as a macro instrument: the median weighted log-slope of the established cohort, the drift of its aggregate 14-day curve, the share of established games rising, and the 90th-percentile slope of the eligible tail combine into a continuous regime index R. Viral weeks sit high (R ≈ +1.4…+2.2 on the practice set), nothing-broke-out weeks sit deep negative (R ≈ −1.2…−1.6), and the classifier switches policy by regime.

**Pass 2 — per-game forecasts.** Each eligible game gets features from its active window only (pre-release zeros excluded): a robust current level (median-capped last-3 mean), recency-weighted and late/early log slopes, window ratios, trend consistency, and snapshot-relative staying-power z-scores from favorites ratio and session length. Three spike/fade traps are handled explicitly: an unconfirmed last-day spike re-fits the trend without that day; a faded in-window spike scores against the game; and an end-of-window jump (both last days tower over the day before them and over the whole earlier window — a featured-slot step change, not growth) re-reads trend, level, window ratio and recency share from the pre-jump days. A damped 30-day trajectory — growth shrunk toward the platform drift by an age-reliability weight, deviation persisting with factor rho — yields V30_hat and the log-gap margin M_gap = ln((V30_hat + 1) / (100,000 − visits)), which a calibrated logistic turns into a breakout probability p_i.

**The empty-list detector.** On a nothing-broke-out week one wrong pick scores 0, so returning `[]` requires convergence of macro and micro weakness (Gate B), behind a hard zero-candidate floor (Gate A) and a solo-breakout safety veto that protects quiet weeks with one clear riser.

**Exact list cutting.** List length K is not a heuristic: for each candidate, a Poisson-Binomial dynamic program over the whole eligible field gives the exact distribution of the other games' breakout count, convolved with the regime's invisible late-riser PMF, and K* maximizes the exact expected NDCG-style score. This is what stops quiet weeks from being diluted (picking 10 on a 2-breakout week caps the score at ~0.36) and viral weeks from being starved.

**Fitting.** The shipped constants were fitted on the public practice snapshots only: trajectory parameters by Huber loss against the true 30-day visit gains, logistic coefficients by ridge-regularised cross-entropy against the true breakout labels, regime and empty-list thresholds by maximum-margin midpoints between the practice regime clusters, and a final coordinate polish on the checker objective itself.

## Proof on the public practice snapshots (final fit, official checker)

| Snapshot | True regime | Predicted | R | True breakouts | Picks K | Hits | Score | ≥ 0.4 | ≥ 0.6 |
|---|---|---|---|---|---|---|---|---|---|
| p01 | quiet | empty-candidate, veto → picks | -0.90 | 2 | 3 | 1 | 0.469 | yes | no |
| p02 | quiet | normal | 0.02 | 2 | 4 | 2 | 0.559 | yes | no |
| p03 | quiet | quiet | -0.51 | 3 | 3 | 2 | 0.765 | yes | yes |
| p04 | normal | normal | 0.36 | 5 | 5 | 2 | 0.485 | yes | no |
| p05 | normal | normal | 0.62 | 4 | 5 | 2 | 0.553 | yes | no |
| p06 | normal | normal | -0.10 | 7 | 7 | 5 | 0.775 | yes | yes |
| p07 | viral | viral | 1.36 | 15 | 10 | 8 | 0.695 | yes | yes |
| p08 | viral | viral | 2.07 | 14 | 10 | 9 | 0.936 | yes | yes |
| p09 | viral | viral | 2.21 | 16 | 10 | 6 | 0.669 | yes | yes |
| p10 | empty | empty | -1.29 | 0 | 0 | 0 | 1.000 | yes | yes |
| p11 | empty | empty | -1.18 | 0 | 0 | 0 | 1.000 | yes | yes |
| p12 | empty | empty | -1.59 | 0 | 0 | 0 | 1.000 | yes | yes |

The sponsor example ex1 scores 1.000 with exactly `{"ranked":["g114"]}`.

### Regime separation on the practice set

| Regime | gEstMed range | shareEstUp range | R range | top-pick p1 range |
|---|---|---|---|---|
| viral | 0.0215..0.0266 | 0.80..0.90 | 1.36..2.21 | 0.92..0.94 |
| normal | 0.0001..0.0025 | 0.47..0.50 | -0.10..0.62 | 0.54..0.88 |
| quiet | -0.0123..-0.0021 | 0.25..0.43 | -0.90..0.02 | 0.27..0.54 |
| empty | -0.0261..-0.0221 | 0.14..0.19 | -1.59..-1.18 | 0.11..0.25 |

### Ablations (practice mean score, same ranking pipeline)

| Variant | Mean | ≥ 0.4 |
|---|---|---|
| Full model | 0.742 | 12/12 |
| Empty-list Gate B disabled | 0.492 | 9/12 |
| Spike/fade probability suppression off | 0.717 | 12/12 |

## Hard-constraint verification

- **Determinism:** all 13 public examples run twice produce byte-identical outputs (13/13). SHA-256 prefixes of the outputs: ex1 `0c2c9395405e`, p01 `33f4b6fe3c47`, p02 `2c15cf8fe9e6`, p03 `cf4bdcec5d51`, p04 `4cc2843ecbd2`, p05 `b6536c02083a`, p06 `802bc75a2983`, p07 `390738262086`, p08 `b978fe985352`, p09 `5e70533ba1b9`, p10–p12 `743772b1ba9` (the empty list).
- **Eligibility:** 0 ineligible picks across all runs — candidates are drawn only from games with visits < 25,000, and a final guard in `main.ts` re-checks eligibility, uniqueness and the 10-pick cap before writing.
- **Performance:** the solver itself takes ≤ ~0.1 s per case in-process on the largest practice snapshots (cap: 2,000 ms per case, interpreter start included); a full process run measured 0.64–1.41 s per case on a loaded shared VM whose bare Node startup alone is 0.33–0.69 s.
- **Size:** the counted repository is ~32 KB of source (tar.gz ~15 KB), far under the 1 MiB cap.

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
