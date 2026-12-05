// Station Kestrel-14 — the platform barometer: established games (25,000+
// visits) are never ranked, but their drift says what kind of week this is.
import type { GameFeatures, RegimeInfo, Weights } from "./types.ts";
import { EPS, mean, median, percentile } from "./features.ts";

export function platformBarometer(features: GameFeatures[], w: Weights): Omit<RegimeInfo, "regime"> {
  // Established cohort: long history and real traffic.
  let cohort = features.filter(
    (f) => !f.eligible && f.L >= 10 && mean(f.game.daily_visits) >= 200,
  );
  if (cohort.length < 15) {
    cohort = features.filter(
      (f) => !f.eligible && f.L >= 10 && mean(f.game.daily_visits) >= 50,
    );
  }
  if (cohort.length === 0) {
    return { gPlat: 0, R: 0, gEstMed: 0, gEstAgg: 0, shareEstUp: 0.5, gEligP90: 0 };
  }

  const gEstMed = median(cohort.map((f) => f.gWls));

  // Aggregate 14-day curve of the whole cohort, aligned on the array each
  // game ships (hidden snapshots always ship 14 counts).
  const width = Math.max(...cohort.map((f) => f.game.daily_visits.length));
  const curve = new Array<number>(width).fill(0);
  for (const f of cohort) {
    const d = f.game.daily_visits;
    for (let t = 0; t < d.length; t++) curve[t] += d[t];
  }
  const head = mean(curve.slice(0, 7));
  const tail = mean(curve.slice(width - 3));
  const gEstAgg = Math.log((tail + EPS) / (head + EPS)) / 8.5;

  let up = 0;
  for (const f of cohort) {
    const d = f.game.daily_visits;
    if (mean(d.slice(d.length - 3)) > mean(d.slice(0, 7))) up++;
  }
  const shareEstUp = up / cohort.length;

  const fastEligible = features
    .filter((f) => f.eligible && f.L >= 7 && f.vNow >= 150)
    .map((f) => f.gWls);
  const gEligP90 = fastEligible.length > 0 ? percentile(fastEligible, 0.9) : 0;

  const gPlat = Math.max(-0.06, Math.min(0.06, 0.5 * gEstMed + 0.5 * gEstAgg));
  const R =
    0.3 * (gEstMed / w.s1) +
    0.3 * (gEstAgg / w.s2) +
    0.2 * ((shareEstUp - 0.5) / w.s3) +
    w.rP90 * ((gEligP90 - w.g90Norm) / w.s4);

  return { gPlat, R, gEstMed, gEstAgg, shareEstUp, gEligP90 };
}
