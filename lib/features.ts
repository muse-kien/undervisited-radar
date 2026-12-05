// Station Kestrel-14 — per-game feature extraction from the 14 daily counts.
import type { Game, GameFeatures, Weights } from "./types.ts";

export const EPS = 10; // log-stabilization constant for visit counts

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let t = 0;
  for (const x of xs) t += x;
  return t / xs.length;
}

function quantile(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  const pos = q * (sortedAsc.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}

export function percentile(xs: number[], q: number): number {
  return quantile([...xs].sort((a, b) => a - b), q);
}

// Weighted least-squares fit of u on t with recency weights 0.85^(n-1-t).
// Returns the slope and the weighted R^2 of the fit.
function wlsFit(u: number[]): { slope: number; r2: number } {
  const n = u.length;
  if (n <= 1) return { slope: 0, r2: 0.5 };
  let sw = 0;
  let st = 0;
  let su = 0;
  for (let t = 0; t < n; t++) {
    const w = Math.pow(0.85, n - 1 - t);
    sw += w;
    st += w * t;
    su += w * u[t];
  }
  const mt = st / sw;
  const mu = su / sw;
  let num = 0;
  let den = 0;
  let ssTot = 0;
  for (let t = 0; t < n; t++) {
    const w = Math.pow(0.85, n - 1 - t);
    num += w * (t - mt) * (u[t] - mu);
    den += w * (t - mt) * (t - mt);
    ssTot += w * (u[t] - mu) * (u[t] - mu);
  }
  const slope = den > 0 ? num / den : 0;
  let ssRes = 0;
  for (let t = 0; t < n; t++) {
    const w = Math.pow(0.85, n - 1 - t);
    const fit = mu + slope * (t - mt);
    ssRes += w * (u[t] - fit) * (u[t] - fit);
  }
  let r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0.5;
  if (r2 < 0) r2 = 0;
  if (r2 > 1) r2 = 1;
  return { slope, r2 };
}

// Plain OLS slope of u on t.
function olsSlope(u: number[]): number {
  const n = u.length;
  if (n <= 1) return 0;
  if (n === 2) return u[1] - u[0];
  const mt = (n - 1) / 2;
  const mu = mean(u);
  let num = 0;
  let den = 0;
  for (let t = 0; t < n; t++) {
    num += (t - mt) * (u[t] - mu);
    den += (t - mt) * (t - mt);
  }
  return den > 0 ? num / den : 0;
}

// The active window: the last L entries of daily_visits, where L is bounded
// by the array length and the days since release (pre-release days are zeros
// the brief pads in front, and the brief's own example ships only 7 counts).
export function activeSeries(g: Game): number[] {
  const d = g.daily_visits;
  const n = d.length;
  const L = Math.min(n, Math.max(1, Math.min(14, g.days_since_release)));
  return d.slice(n - L);
}

export function computeFeatures(g: Game): GameFeatures {
  const a = activeSeries(g);
  const L = a.length;
  const dsr = g.days_since_release;
  let activeSum = 0;
  for (const x of a) activeSum += x;
  const u = a.map((x) => Math.log(x + EPS));

  // Robust current level.
  let vNow: number;
  if (L >= 3) {
    const last3 = [a[L - 3], a[L - 2], a[L - 1]];
    const m3 = median(last3);
    const mean3 = mean(last3);
    vNow = Math.min(1.25 * m3, 0.55 * m3 + 0.45 * mean3);
  } else if (L === 2) {
    vNow = a[1] >= a[0] ? 0.4 * a[0] + 0.6 * a[1] : a[1];
  } else {
    vNow = 0.75 * a[0];
  }

  // Growth rates.
  const fit = wlsFit(u);
  let gWls = fit.slope;
  let r2Log = L <= 2 ? 0.5 : fit.r2;
  let gLate: number;
  if (L === 1) gLate = 0;
  else if (L === 2) gLate = u[1] - u[0];
  else gLate = olsSlope(u.slice(L - Math.min(L, 5)));
  let gEarly: number;
  if (L >= 6) gEarly = olsSlope(u.slice(0, Math.floor(L / 2)));
  else gEarly = gWls;

  // Last-3 vs first-7 log ratio.
  let r3v7 = 0;
  if (L >= 10) {
    r3v7 = Math.log((mean(a.slice(L - 3)) + EPS) / (mean(a.slice(0, 7)) + EPS));
  } else if (L >= 4) {
    r3v7 = Math.log((mean(a.slice(L - 3)) + EPS) / (mean(a.slice(0, L - 3)) + EPS));
  }

  // Recency share of lifetime visits.
  const last3Sum = a.slice(Math.max(0, L - 3)).reduce((s, x) => s + x, 0);
  const recencyShare = last3Sum / Math.max(1, g.visits);

  // Trend consistency.
  let upFrac = 0.5;
  if (L > 1) {
    let up = 0;
    for (let t = 1; t < L; t++) if (a[t] >= a[t - 1]) up++;
    upFrac = up / (L - 1);
  }

  // Peak structure.
  let peakVal = 0;
  let peakIdx = 0;
  for (let t = 0; t < L; t++) {
    if (a[t] >= peakVal) {
      peakVal = a[t];
      peakIdx = t;
    }
  }
  let secondMax = 0;
  for (let t = 0; t < L; t++) {
    if (t !== peakIdx && a[t] > secondMax) secondMax = a[t];
  }
  const medAll = median(a);
  const spikeRatio = L >= 2 ? peakVal / Math.max(EPS, secondMax) : 1;

  // Spike handling: an unconfirmed last-day spike re-fits the trend without
  // that day and caps the level; a faded spike scores against the game.
  let spikeScore = 0;
  if (L >= 4 && peakIdx === L - 1 && spikeRatio >= 2.2) {
    const fitEx = wlsFit(u.slice(0, L - 1));
    gWls = fitEx.slope;
    gLate = fitEx.slope;
    r2Log = fitEx.r2;
    const capBase = median(a.slice(L - 4, L - 1));
    vNow = Math.min(vNow, 1.15 * capBase);
    spikeScore = Math.min(2, Math.log(spikeRatio));
  } else if (L >= 4 && peakIdx <= L - 2 && peakVal / Math.max(EPS, medAll) >= 2) {
    const postPeak = mean(a.slice(peakIdx + 1));
    const postPeakRatio = postPeak / Math.max(EPS, peakVal);
    if (postPeakRatio < 0.55) {
      spikeScore = Math.max(spikeScore, 1.5 * (1 - postPeakRatio));
    }
  }

  // End-of-window jump: the last two days tower over everything before them
  // (a featured-slot or raid spike, not organic growth — organic exponential
  // growth keeps the last-two mean within ~3x of the earlier median). Refit
  // the trend and the level on the pre-jump days only.
  if (L >= 5) {
    const preMed = median(a.slice(0, L - 2));
    const last2Mean = (a[L - 2] + a[L - 1]) / 2;
    const jumpRatio = last2Mean / Math.max(EPS, preMed);
    if (jumpRatio >= 5) {
      const fitPre = wlsFit(u.slice(0, L - 2));
      gWls = fitPre.slope;
      gLate = fitPre.slope;
      r2Log = fitPre.r2;
      const preLevel = median(a.slice(L - 5, L - 2));
      vNow = Math.min(vNow, 1.3 * preLevel);
      spikeScore = Math.max(spikeScore, Math.min(2, 0.8 * Math.log(jumpRatio)));
      // The window ratio must not keep the jump days either.
      const b = a.slice(0, L - 2);
      const Lb = b.length;
      if (Lb >= 10) {
        r3v7 = Math.log((mean(b.slice(Lb - 3)) + EPS) / (mean(b.slice(0, 7)) + EPS));
      } else if (Lb >= 4) {
        r3v7 = Math.log((mean(b.slice(Lb - 3)) + EPS) / (mean(b.slice(0, Lb - 3)) + EPS));
      } else {
        r3v7 = 0;
      }
    }
  }

  const accel = L >= 6 ? gLate - gEarly : 0;

  // Sustained-days count over the last four days.
  let sustainedDays = 0;
  if (L >= 6) {
    const base = median(a.slice(0, L - 4));
    for (let t = L - 4; t < L; t++) if (a[t] > 1.25 * base) sustainedDays++;
  }

  // Fade detection.
  const fadeRatio = a[L - 1] / Math.max(EPS, peakVal);
  let tailSlope = 0;
  if (L >= 3) tailSlope = (u[L - 1] - u[L - 3]) / 2;
  else if (L === 2) tailSlope = u[1] - u[0];
  let fadeFlag = false;
  if (L >= 4 && peakIdx <= L - 3 && fadeRatio < 0.65 && tailSlope < -0.05) fadeFlag = true;
  if (dsr <= 7 && L >= 3 && a[L - 1] < a[L - 2] && a[L - 2] < a[L - 3]) fadeFlag = true;
  if (L >= 5 && gLate < -0.04 && r3v7 < 0) fadeFlag = true;
  let fadeScore = Math.max(0, -tailSlope / 0.05) * (fadeFlag ? 1 : 0.3);
  if (fadeRatio < 0.65) fadeScore += (0.65 - fadeRatio) * 2;

  return {
    game: g,
    eligible: g.visits < 25000,
    L,
    activeSum,
    vNow,
    gWls,
    gLate,
    gEarly,
    accel,
    r3v7,
    recencyShare,
    upFrac,
    r2Log,
    spikeScore,
    spikeRatio,
    fadeFlag,
    fadeScore,
    sustainedDays,
    peakVal,
    lastVal: a[L - 1],
    favRatio: g.favorites / Math.max(1, g.visits),
    retentionZ: 0,
  };
}

// Snapshot-relative staying-power z-scores across the eligible set.
export function applyRetention(features: GameFeatures[], w: Weights): void {
  const elig = features.filter((f) => f.eligible);
  if (elig.length === 0) return;
  const favs = elig.map((f) => f.favRatio);
  const sess = elig.map((f) => f.game.avg_session_min);
  const medFav = median(favs);
  const medSess = median(sess);
  const madFav = median(favs.map((x) => Math.abs(x - medFav)));
  const madSess = median(sess.map((x) => Math.abs(x - medSess)));
  const scaleFav = Math.max(0.01, 1.4826 * madFav);
  const scaleSess = Math.max(0.5, 1.4826 * madSess);
  const clip = (x: number) => Math.max(-2.5, Math.min(2.5, x));
  for (const f of elig) {
    const zFav = clip((f.favRatio - medFav) / scaleFav);
    const zSess = clip((f.game.avg_session_min - medSess) / scaleSess);
    f.retentionZ = w.wFav * zFav + w.wSess * zSess;
  }
}
