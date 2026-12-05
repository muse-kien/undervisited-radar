// Station Kestrel-14 — ranking, the empty-list detector, and exact
// expected-NDCG list cutting via a Poisson-Binomial dynamic program.
import type { Forecast, RegimeName, Weights } from "./types.ts";

// Rank weights w_i = 1 / log2(i + 1) and their cumulative sums W(n).
const WMAX = 40;
const wRank: number[] = [0];
const WCum: number[] = [0];
for (let i = 1; i <= WMAX; i++) {
  wRank.push(1 / Math.log2(i + 1));
  WCum.push(WCum[i - 1] + wRank[i]);
}

export function compareForecasts(a: Forecast, b: Forecast): number {
  if (b.p !== a.p) return b.p - a.p;
  if (b.mGap !== a.mGap) return b.mGap - a.mGap;
  if (b.v30Hat !== a.v30Hat) return b.v30Hat - a.v30Hat;
  return a.f.game.id < b.f.game.id ? -1 : a.f.game.id > b.f.game.id ? 1 : 0;
}

function logit(x: number): number {
  const c = Math.max(0.01, Math.min(0.99, x));
  return Math.log(c / (1 - c));
}

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

// True when some eligible game is a clear solo breakout: the empty list is
// vetoed no matter how weak the week looks in aggregate.
export function soloBreakoutVeto(forecasts: Forecast[], w: Weights): boolean {
  for (const fc of forecasts) {
    const f = fc.f;
    if (fc.mGap < w.mSoloVeto) continue;
    if (f.spikeScore >= 0.5 || f.fadeFlag) continue;
    const sustained =
      (f.L >= 6 && f.sustainedDays >= 3) || (f.L >= 3 && f.lastVal >= 0.9 * f.peakVal);
    if (!sustained) continue;
    if (f.retentionZ < -0.3) continue;
    return true;
  }
  return false;
}

// Distribution of the breakout count among all eligible games other than
// `self`, convolved with the regime's invisible late-riser PMF.
// States are counts 0..30. The pool is the top 40 eligible games by
// probability (floor 0.015), per the exact expected-score derivation.
function breakoutDist(field: Forecast[], self: Forecast, bInv: number[]): number[] {
  const CAP = 30;
  let dp = new Array<number>(CAP + 1).fill(0);
  dp[0] = 1;
  let used = 0;
  for (const fc of field) {
    if (used >= 40) break;
    if (fc.p < 0.015) break;
    used++;
    if (fc === self) continue;
    const p = fc.p;
    for (let m = CAP; m >= 1; m--) dp[m] = dp[m] * (1 - p) + dp[m - 1] * p;
    dp[0] *= 1 - p;
  }
  const out = new Array<number>(CAP + 1).fill(0);
  for (let m = 0; m <= CAP; m++) {
    if (dp[m] === 0) continue;
    for (let j = 0; j < bInv.length; j++) {
      if (bInv[j] === 0) continue;
      out[Math.min(CAP, m + j)] += dp[m] * bInv[j];
    }
  }
  return out;
}

// Expected score of cutting the candidate list at every length K = 1..M:
//   E[Score(K)] = sum_{i<=K} w_i * p_i * E_m[ 1 / W(max(K, 1 + m)) ]
// where m counts breakouts among all games other than candidate i.
function expectedScores(field: Forecast[], candidates: Forecast[], bInv: number[]): number[] {
  const M = candidates.length;
  const dists = candidates.map((c) => breakoutDist(field, c, bInv));
  const scores: number[] = [];
  for (let K = 1; K <= M; K++) {
    let total = 0;
    for (let i = 0; i < K; i++) {
      let expect = 0;
      const dist = dists[i];
      for (let m = 0; m < dist.length; m++) {
        if (dist[m] === 0) continue;
        expect += dist[m] / WCum[Math.min(WMAX, Math.max(K, 1 + m))];
      }
      total += wRank[i + 1] * candidates[i].p * expect;
    }
    scores.push(total);
  }
  return scores;
}

export interface Selection {
  rankedIds: string[];
  regime: RegimeName;
  kStar: number;
  expected: number[];
  emptyReason: string | null;
}

// Decide the final list. `forecasts` is every eligible game's forecast and
// `regime` the classified week type; "empty" means the detector must rule
// before any picking happens.
export function select(
  forecasts: Forecast[],
  R: number,
  regime: RegimeName,
  w: Weights,
): Selection {
  const ranked = [...forecasts].sort(compareForecasts);
  const candidates = ranked.slice(0, 10);
  const M = candidates.length;
  const p1 = M > 0 ? ranked[0].p : 0;
  const maxMGap = forecasts.reduce((s, fc) => Math.max(s, fc.mGap), -Infinity);
  const eMass = ranked.slice(0, 5).reduce((s, fc) => s + fc.p, 0);

  const vetoed = soloBreakoutVeto(forecasts, w);

  if (!vetoed) {
    // Gate A: hard zero-candidate floor, any regime.
    if (M === 0 || (p1 < w.pFloor && maxMGap < -0.55)) {
      return { rankedIds: [], regime, kStar: 0, expected: [], emptyReason: "gateA" };
    }
    // Gate B: joint macro + micro empty-week rule, quiet/empty weeks only.
    if (regime === "quiet" || regime === "empty") {
      const q0 = sigmoid(w.a0 - w.aR * R - w.aP1 * logit(p1) - w.aMass * eMass);
      const mGap1 = M > 0 ? ranked[0].mGap : -Infinity;
      if (
        R < w.tREmpty &&
        p1 < w.pSoloVeto &&
        mGap1 < 0.1 &&
        eMass < w.eMassEmpty &&
        q0 >= w.tQ0
      ) {
        return { rankedIds: [], regime, kStar: 0, expected: [], emptyReason: "gateB" };
      }
    }
  }

  const policy: RegimeName = regime === "empty" ? "quiet" : regime;
  const bInv =
    policy === "viral" ? w.bInvViral : policy === "normal" ? w.bInvNormal : w.bInvQuiet;
  const expected = expectedScores(ranked, candidates, bInv);
  let kStar = 1;
  let best = -Infinity;
  for (let K = 1; K <= M; K++) {
    if (expected[K - 1] > best) {
      best = expected[K - 1];
      kStar = K;
    }
  }

  // Regime guardrails on the cut.
  if (policy === "viral") {
    const strong = candidates.filter((fc) => fc.p >= w.floorViral).length;
    kStar = Math.max(kStar, Math.min(M, strong));
  } else {
    const floor = policy === "normal" ? w.floorNormal : w.floorQuiet;
    while (kStar > 1 && candidates[kStar - 1].p < floor) kStar--;
  }
  if (M >= 1 && kStar < 1) kStar = 1;

  return {
    rankedIds: candidates.slice(0, kStar).map((fc) => fc.f.game.id),
    regime,
    kStar,
    expected,
    emptyReason: null,
  };
}
