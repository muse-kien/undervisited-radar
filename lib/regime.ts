// Station Kestrel-14 — the platform barometer.
//
// Established games (visits >= 25,000) can never be picked, but as a
// cohort they measure the week's macro weather: is the whole platform
// drifting up, flat, or sinking? Four scale-invariant signals — the
// cohort's median slope, its aggregate-curve drift, its rising share,
// and the eligible tail's 90th-percentile slope — combine into the
// continuous regime index R and the clipped drift G_plat that every
// per-game trajectory is shrunk toward.

import type { Barometer, GameFeatures, Weights } from "./types.ts";

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function percentile90(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((x, y) => x - y);
  const pos = 0.9 * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(s.length - 1, lo + 1);
  return s[lo] + (pos - lo) * (s[hi] - s[lo]);
}

function clip(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function readBarometer(all: GameFeatures[], W: Weights): Barometer {
  // The established cohort needs a long window and real traffic before
  // its slope means anything; relax the traffic floor if too few qualify.
  let cohort = all.filter((f) => f.visits >= 25000 && f.win >= 10 && f.meanDaily >= 200);
  if (cohort.length < 15) {
    cohort = all.filter((f) => f.visits >= 25000 && f.win >= 10 && f.meanDaily >= 50);
  }

  const estMed = median(cohort.map((f) => f.slopeW));

  let headTotal = 0;
  let tailTotal = 0;
  let rising = 0;
  for (const f of cohort) {
    headTotal += f.headSum;
    tailTotal += f.tailSum;
    if (f.tailMean > f.headMean) rising++;
  }
  // The aggregate curve sums the cohort day by day; its drift compares
  // the last three days with the first seven (centres 8.5 days apart).
  const estAgg =
    cohort.length === 0
      ? 0
      : Math.log((tailTotal / 3 + 10) / (headTotal / 7 + 10)) / 8.5;
  const shareUp = cohort.length === 0 ? 0.5 : rising / cohort.length;

  const tailSlopes = all
    .filter((f) => f.visits < 25000 && f.win >= 7 && f.level >= 150)
    .map((f) => f.slopeW);
  const eligP90 = percentile90(tailSlopes);

  const drift = clip(0.5 * estMed + 0.5 * estAgg, -0.06, 0.06);
  const indexR =
    0.3 * (estMed / W.s1) +
    0.3 * (estAgg / W.s2) +
    0.2 * ((shareUp - 0.5) / W.s3) +
    0.2 * ((eligP90 - W.g90Norm) / W.s4);

  return { drift, estMed, estAgg, shareUp, eligP90, indexR };
}
