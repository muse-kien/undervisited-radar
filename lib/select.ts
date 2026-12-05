// Station Kestrel-14 — regime policy, the empty-list detector, and the
// exact expected-score list cutter.
//
// Picking is where this competition is won or lost: on a week where
// nothing broke out, one wrong pick scores 0 instead of 1; on a quiet
// week, padding the list dilutes every correct pick. So the list length
// K is never a heuristic — it maximises the exact expected value of the
// scoring formula, with the breakout-count distribution computed by a
// Poisson-Binomial dynamic program over the whole eligible field.

import type { Barometer, Forecast, RegimeName, Weights } from "./types.ts";

// W(n) = sum_{j=1..n} 1/log2(j+1): the score denominator for a week with
// max(K, B) effective entries. Precomputed past the largest reachable n.
const W_TABLE: number[] = (() => {
  const table = [0];
  let acc = 0;
  for (let j = 1; j <= 40; j++) {
    acc += 1 / Math.log2(j + 1);
    table.push(acc);
  }
  return table;
})();

function pickWeight(i: number): number {
  return 1 / Math.log2(i + 1);
}

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

function logitOf(p: number): number {
  const c = p < 0.01 ? 0.01 : p > 0.99 ? 0.99 : p;
  return Math.log(c / (1 - c));
}

// Deterministic candidate order: probability, then margin, then
// projected volume, then id in code-point order. No ties survive.
export function rankCandidates(forecasts: Forecast[]): Forecast[] {
  return [...forecasts].sort((x, y) => {
    if (y.p !== x.p) return y.p - x.p;
    if (y.mGap !== x.mGap) return y.mGap - x.mGap;
    if (y.v30Hat !== x.v30Hat) return y.v30Hat - x.v30Hat;
    return x.feat.id < y.feat.id ? -1 : x.feat.id > y.feat.id ? 1 : 0;
  });
}

// The four-way regime read. Viral is checked first because its
// overrides (barometer surge, or a large expected breakout mass) must
// win over the raw index; the empty-candidate tier is a routing label
// for the detector below, not a verdict.
export function classifyRegime(
  baro: Barometer,
  expectedBreakouts: number,
  topP: number,
  W: Weights,
): RegimeName {
  if (
    baro.indexR >= W.tViral ||
    (baro.estMed >= 0.015 && baro.shareUp >= 0.65) ||
    expectedBreakouts >= 8.5
  ) {
    return "viral";
  }
  if (baro.indexR < W.tEmpty || topP < 0.35) return "empty-candidate";
  if (baro.indexR < W.tQuiet) return "quiet";
  return "normal";
}

// Decide whether this week gets the empty list. Three layers, in order:
// a solo-breakout veto that protects quiet weeks with one clear riser,
// a hard floor for weeks with no credible candidate at all, and a joint
// macro+micro gate for the genuinely dead weeks.
export function decideEmpty(ranked: Forecast[], baro: Barometer, W: Weights): boolean {
  if (ranked.length === 0) return true;

  for (const fc of ranked) {
    const f = fc.feat;
    const sustained =
      (f.win >= 6 && f.sustainedDays >= 3) || (f.win >= 3 && f.lastVsPeak >= 0.9);
    if (
      fc.mGap >= W.mSoloVeto &&
      f.spikeScore < 0.5 &&
      !f.fadeFlag &&
      sustained &&
      f.retentionZ >= -0.3
    ) {
      return false; // veto: a clear solo breakout must not be zeroed
    }
  }

  const top = ranked[0];
  let maxMGap = -Infinity;
  let eMass = 0;
  for (let i = 0; i < ranked.length; i++) {
    if (ranked[i].mGap > maxMGap) maxMGap = ranked[i].mGap;
    if (i < 5) eMass += ranked[i].p;
  }

  // Gate A: no candidate anywhere near the gap.
  if (top.p < W.pFloor && maxMGap < -0.55) return true;

  // Gate B: platform and candidates weak together, and the calibrated
  // empty-week probability clears its expected-points threshold.
  const q0 = sigmoid(W.a0 - W.aR * baro.indexR - W.aP1 * logitOf(top.p) - W.aMass * eMass);
  if (
    baro.indexR < W.tREmpty &&
    top.p < W.pSoloVeto &&
    top.mGap < 0.1 &&
    eMass < W.eMassEmpty &&
    q0 >= W.tQ0
  ) {
    return true;
  }
  return false;
}

// Distribution of the breakout count among all eligible games other
// than `excludeId`, over the strongest part of the field, convolved with
// the regime's invisible late-riser PMF. States saturate at 30.
function otherBreakoutDist(
  ranked: Forecast[],
  excludeId: string,
  invPmf: number[],
): number[] {
  const MAXM = 30;
  const field = ranked.filter((fc) => fc.feat.id !== excludeId && fc.p >= 0.015).slice(0, 40);
  let dp: number[] = new Array(MAXM + 1).fill(0);
  dp[0] = 1;
  for (const fc of field) {
    const p = fc.p;
    const next: number[] = new Array(MAXM + 1).fill(0);
    for (let m = 0; m <= MAXM; m++) {
      if (dp[m] === 0) continue;
      next[m] += dp[m] * (1 - p);
      next[Math.min(MAXM, m + 1)] += dp[m] * p;
    }
    dp = next;
  }
  const out: number[] = new Array(MAXM + 1).fill(0);
  for (let m = 0; m <= MAXM; m++) {
    if (dp[m] === 0) continue;
    for (let k = 0; k < invPmf.length; k++) {
      if (invPmf[k] === 0) continue;
      out[Math.min(MAXM, m + k)] += dp[m] * invPmf[k];
    }
  }
  return out;
}

// Choose K* maximising the exact expected score, then apply the regime
// guardrails: viral weeks never under-pick, normal and quiet weeks
// never carry a pick below their probability floor.
export function cutList(
  ranked: Forecast[],
  regime: RegimeName,
  W: Weights,
): string[] {
  const pool = ranked.slice(0, 10);
  const M = pool.length;
  if (M === 0) return [];

  const invPmf =
    regime === "viral" ? W.invViral : regime === "normal" ? W.invNormal : W.invQuiet;

  // For each pool position, the expected reciprocal denominator given
  // that this pick breaks out: A_i(K) = sum_m P(B_-i = m) / W(max(K, 1+m)).
  const dists = pool.map((fc) => otherBreakoutDist(ranked, fc.feat.id, invPmf));
  const aVal: number[][] = pool.map((fc, i) => {
    const row: number[] = new Array(M + 1).fill(0);
    for (let K = 1; K <= M; K++) {
      let acc = 0;
      for (let m = 0; m < dists[i].length; m++) {
        if (dists[i][m] === 0) continue;
        acc += dists[i][m] / W_TABLE[Math.max(K, 1 + m)];
      }
      row[K] = acc;
    }
    return row;
  });

  let bestK = 1;
  let bestScore = -Infinity;
  for (let K = 1; K <= M; K++) {
    let expected = 0;
    for (let i = 0; i < K; i++) expected += pickWeight(i + 1) * pool[i].p * aVal[i][K];
    if (expected > bestScore) {
      bestScore = expected;
      bestK = K;
    }
  }

  let k = bestK;
  if (regime === "viral") {
    let strong = 0;
    for (const fc of pool) if (fc.p >= 0.06) strong++;
    k = Math.max(k, Math.min(M, strong));
  } else if (regime === "normal") {
    while (k > 1 && pool[k - 1].p < 0.14) k--;
  } else if (regime === "quiet" || regime === "empty-candidate") {
    while (k > 1 && pool[k - 1].p < 0.2) k--;
  }

  return pool.slice(0, k).map((fc) => fc.feat.id);
}
