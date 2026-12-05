// Station Kestrel-14 — the two-pass pipeline: barometer first, then
// per-game forecasts conditioned on it, then regime-aware selection.
import type { Forecast, RegimeInfo, Snapshot, Weights } from "./types.ts";
import { applyRetention, computeFeatures } from "./features.ts";
import { platformBarometer } from "./regime.ts";
import { project } from "./forecast.ts";
import { select, type Selection } from "./select.ts";
import { WEIGHTS } from "./weights.ts";

export interface Solution {
  rankedIds: string[];
  regime: RegimeInfo;
  forecasts: Forecast[];
  selection: Selection;
  eSum: number;
}

export function solve(snapshot: Snapshot, w: Weights = WEIGHTS): Solution {
  const features = snapshot.games.map(computeFeatures);
  applyRetention(features, w);
  const bar = platformBarometer(features, w);

  const forecasts: Forecast[] = [];
  for (const f of features) {
    if (f.eligible) forecasts.push(project(f, bar.gPlat, bar.R, w));
  }

  let eSum = 0;
  let p1 = 0;
  for (const fc of forecasts) {
    eSum += fc.p;
    if (fc.p > p1) p1 = fc.p;
  }

  let regime = bar as RegimeInfo;
  if (
    bar.R >= w.tViral ||
    (bar.gEstMed >= 0.015 && bar.shareEstUp >= 0.65) ||
    eSum >= w.eSumViral
  ) {
    regime = { ...bar, regime: "viral" };
  } else if (bar.R < w.tEmpty || p1 < 0.35) {
    regime = { ...bar, regime: "empty" };
  } else if (bar.R < w.tQuiet) {
    regime = { ...bar, regime: "quiet" };
  } else {
    regime = { ...bar, regime: "normal" };
  }

  const selection = select(forecasts, bar.R, regime.regime, w);
  return { rankedIds: selection.rankedIds, regime, forecasts, selection, eSum };
}
