// Station Kestrel-14 — per-game feature extraction.
//
// Everything is computed from the active window: the trailing days the
// game has actually been alive. Reported daily counts arrive as a fixed
// strip whose pre-release days are zero, so the window is the last
// min(strip length, days_since_release) entries; zeros inside the window
// are genuine zero-visit days and stay.

import type { Game, GameFeatures } from "./types.ts";

const EPS = 10; // log stabiliser for small counts

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Unweighted least-squares slope of ys against t = 0..n-1.
function olsSlope(ys: number[]): number {
  const n = ys.length;
  if (n < 2) return 0;
  const xBar = (n - 1) / 2;
  const yBar = mean(ys);
  let num = 0;
  let den = 0;
  for (let t = 0; t < n; t++) {
    num += (t - xBar) * (ys[t] - yBar);
    den += (t - xBar) * (t - xBar);
  }
  return den > 0 ? num / den : 0;
}

// Recency-weighted least-squares slope (weights 0.85^(n-1-t)) plus the
// weighted R^2 of that fit. Windows of <= 2 points report a neutral R^2
// so a trivial two-point fit never masquerades as a perfect trend.
function wlsFit(ys: number[]): { slope: number; r2: number } {
  const n = ys.length;
  if (n < 2) return { slope: 0, r2: 0.5 };
  let sw = 0;
  let xBar = 0;
  let yBar = 0;
  const w: number[] = new Array(n);
  for (let t = 0; t < n; t++) {
    w[t] = Math.pow(0.85, n - 1 - t);
    sw += w[t];
    xBar += w[t] * t;
    yBar += w[t] * ys[t];
  }
  xBar /= sw;
  yBar /= sw;
  let sxy = 0;
  let sxx = 0;
  for (let t = 0; t < n; t++) {
    sxy += w[t] * (t - xBar) * (ys[t] - yBar);
    sxx += w[t] * (t - xBar) * (t - xBar);
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  if (n <= 2) return { slope, r2: 0.5 };
  const intercept = yBar - slope * xBar;
  let ssRes = 0;
  let ssTot = 0;
  for (let t = 0; t < n; t++) {
    const fit = intercept + slope * t;
    ssRes += w[t] * (ys[t] - fit) * (ys[t] - fit);
    ssTot += w[t] * (ys[t] - yBar) * (ys[t] - yBar);
  }
  if (ssTot <= 1e-12) return { slope, r2: 0.5 };
  const r2 = 1 - ssRes / ssTot;
  return { slope, r2: r2 < 0 ? 0 : r2 > 1 ? 1 : r2 };
}

function clip(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

// Extract the full diagnostic set for one game. The retention z-scores
// need the whole eligible cohort, so they are filled in afterwards by
// applyRetentionZ; retentionZ starts at 0.
export function computeFeatures(game: Game): GameFeatures {
  const strip = game.daily_visits;
  const n = strip.length;
  const days = Math.max(0, Math.floor(game.days_since_release));
  const L = Math.max(1, Math.min(n, Math.max(1, days)));
  const a = strip.slice(n - L);
  const u = a.map((x) => Math.log(x + EPS));

  let winSum = 0;
  for (const x of a) winSum += x;

  // Robust current level: a median-capped blend of the last three days.
  let level: number;
  if (L >= 3) {
    const last3 = a.slice(L - 3);
    const m3 = median(last3);
    level = Math.min(1.25 * m3, 0.55 * m3 + 0.45 * mean(last3));
  } else if (L === 2) {
    level = a[1] >= a[0] ? 0.4 * a[0] + 0.6 * a[1] : a[1];
  } else {
    level = 0.75 * a[0];
  }

  // Slopes on the log series.
  const fit = wlsFit(u);
  let slopeW = fit.slope;
  let fitR2 = fit.r2;
  let slopeLate: number;
  if (L === 1) slopeLate = 0;
  else if (L === 2) slopeLate = u[1] - u[0];
  else slopeLate = olsSlope(u.slice(L - Math.min(L, 5)));
  let slopeEarly = L >= 6 ? olsSlope(u.slice(0, Math.floor(L / 2))) : slopeW;
  let accel = L >= 6 ? slopeLate - slopeEarly : 0;

  // Window ratio: recent three days against the opening stretch.
  let winRatio = 0;
  if (L >= 10) {
    winRatio = Math.log((mean(a.slice(L - 3)) + EPS) / (mean(a.slice(0, 7)) + EPS));
  } else if (L >= 4) {
    winRatio = Math.log((mean(a.slice(L - 3)) + EPS) / (mean(a.slice(0, L - 3)) + EPS));
  }

  let recencyShare =
    a.slice(Math.max(0, L - 3)).reduce((s, x) => s + x, 0) / Math.max(1, game.visits);

  let upFrac = 0.5;
  if (L > 1) {
    let up = 0;
    for (let t = 1; t < L; t++) if (a[t] >= a[t - 1]) up++;
    upFrac = up / (L - 1);
  }

  // End-of-window jump trap. Organic growth in a daily series moves in
  // modest steps; a featured-slot placement instead arrives as a step
  // change — the last two days both tower over the day before them and
  // over the whole earlier window. When that shape appears, the trend,
  // level, window ratio and recency share are all re-read from the
  // pre-jump days, because the jump says where the game was placed, not
  // how it grows.
  let spikeScore = 0;
  let jumped = false;
  if (L >= 5) {
    const medBefore = median(a.slice(0, L - 2));
    const stepBase = Math.max(EPS, a[L - 3]);
    const medBase = Math.max(EPS, medBefore);
    if (a[L - 2] >= 4 * stepBase && a[L - 2] >= 3 * medBase && a[L - 1] >= 3 * medBase) {
      jumped = true;
      const pre = a.slice(0, L - 2);
      const uPre = u.slice(0, L - 2);
      const Lp = pre.length;
      const preFit = wlsFit(uPre);
      slopeW = preFit.slope;
      fitR2 = preFit.r2;
      slopeLate = Lp === 2 ? uPre[1] - uPre[0] : olsSlope(uPre.slice(Lp - Math.min(Lp, 5)));
      slopeEarly = Lp >= 6 ? olsSlope(uPre.slice(0, Math.floor(Lp / 2))) : slopeW;
      accel = Lp >= 6 ? slopeLate - slopeEarly : 0;
      const last3 = pre.slice(Lp - 3);
      const m3 = median(last3);
      level = Math.min(1.25 * m3, 0.55 * m3 + 0.45 * mean(last3));
      if (Lp >= 10) {
        winRatio = Math.log((mean(pre.slice(Lp - 3)) + EPS) / (mean(pre.slice(0, 7)) + EPS));
      } else if (Lp >= 4) {
        winRatio = Math.log((mean(pre.slice(Lp - 3)) + EPS) / (mean(pre.slice(0, Lp - 3)) + EPS));
      } else {
        winRatio = 0;
      }
      recencyShare =
        pre.slice(Math.max(0, Lp - 3)).reduce((s, x) => s + x, 0) / Math.max(1, game.visits);
      spikeScore = Math.max(spikeScore, 1.2);
    }
  }

  // Peak structure and the two spike traps.
  let peakVal = -Infinity;
  let peakIdx = 0;
  for (let t = 0; t < L; t++) {
    if (a[t] >= peakVal) {
      peakVal = a[t];
      peakIdx = t;
    }
  }
  let secondMax = 0;
  if (L >= 2) {
    secondMax = -Infinity;
    for (let t = 0; t < L; t++) {
      if (t !== peakIdx && a[t] > secondMax) secondMax = a[t];
    }
  }
  const medAll = median(a);
  const spikeRatio = L >= 2 ? peakVal / Math.max(EPS, secondMax) : 1;

  if (!jumped && L >= 4 && peakIdx === L - 1 && spikeRatio >= 2.2) {
    // Unconfirmed last-day spike: the trend is re-read without that day
    // and the level is capped near the pre-spike median.
    const ex = wlsFit(u.slice(0, L - 1));
    slopeW = ex.slope;
    slopeLate = ex.slope;
    level = Math.min(level, 1.15 * median(a.slice(L - 4, L - 1)));
    spikeScore = Math.min(2, Math.log(spikeRatio));
  }
  if (!jumped && L >= 4 && peakIdx <= L - 2 && peakVal / Math.max(EPS, medAll) >= 2) {
    // A spike that already faded inside the window.
    const postPeak = mean(a.slice(peakIdx + 1)) / Math.max(EPS, peakVal);
    if (postPeak < 0.55) spikeScore = Math.max(spikeScore, 1.5 * (1 - postPeak));
  }

  let sustainedDays = 0;
  if (L >= 6) {
    const earlyMed = median(a.slice(0, L - 4));
    for (let t = L - 4; t < L; t++) if (a[t] > 1.25 * earlyMed) sustainedDays++;
  }

  // Fade detection: peak left behind, tail falling, or a young launch
  // rolling over three days in a row.
  const fadeRatio = a[L - 1] / Math.max(EPS, peakVal);
  const tailSlope = L >= 3 ? (u[L - 1] - u[L - 3]) / 2 : L === 2 ? u[1] - u[0] : 0;
  const fadeFlag =
    (L >= 4 && peakIdx <= L - 3 && fadeRatio < 0.65 && tailSlope < -0.05) ||
    (days <= 7 && L >= 3 && a[L - 1] < a[L - 2] && a[L - 2] < a[L - 3]) ||
    (L >= 5 && slopeLate < -0.04 && winRatio < 0);
  const fadeScore =
    Math.max(0, -tailSlope / 0.05) * (fadeFlag ? 1 : 0.3) +
    (fadeRatio < 0.65 ? (0.65 - fadeRatio) * 2 : 0);

  // Barometer raw material, taken over the strip as reported.
  const head = strip.slice(0, Math.min(7, n));
  const tail = strip.slice(Math.max(0, n - 3));

  return {
    id: game.id,
    visits: game.visits,
    days,
    win: L,
    winSum,
    level,
    slopeW,
    slopeLate,
    slopeEarly,
    accel,
    winRatio,
    recencyShare,
    upFrac,
    fitR2,
    spikeScore,
    fadeFlag,
    fadeScore,
    sustainedDays,
    lastVsPeak: peakVal > 0 ? a[L - 1] / peakVal : 0,
    favRatio: game.favorites / Math.max(1, game.visits),
    sessionMin: game.avg_session_min,
    headMean: mean(head),
    tailMean: mean(tail),
    headSum: head.reduce((s, x) => s + x, 0),
    tailSum: tail.reduce((s, x) => s + x, 0),
    meanDaily: mean(strip),
    retentionZ: 0,
  };
}

// Snapshot-relative staying power. Robust z-scores (median / MAD) of the
// favorites ratio and the session length across the eligible cohort,
// blended and clipped so one outlier cannot dominate the logistic.
export function applyRetentionZ(eligible: GameFeatures[], wFav: number, wSess: number): void {
  if (eligible.length === 0) return;
  const favs = eligible.map((f) => f.favRatio);
  const sess = eligible.map((f) => f.sessionMin);
  const medFav = median(favs);
  const medSess = median(sess);
  const madFav = median(favs.map((x) => Math.abs(x - medFav)));
  const madSess = median(sess.map((x) => Math.abs(x - medSess)));
  const scaleFav = Math.max(0.01, 1.4826 * madFav);
  const scaleSess = Math.max(0.5, 1.4826 * madSess);
  for (const f of eligible) {
    const zFav = clip((f.favRatio - medFav) / scaleFav, -2.5, 2.5);
    const zSess = clip((f.sessionMin - medSess) / scaleSess, -2.5, 2.5);
    f.retentionZ = wFav * zFav + wSess * zSess;
  }
}
