// Station Kestrel-14 — the two-pass pipeline.
//
// Pass 1 reads the whole snapshot: features for every game, the
// established-cohort barometer, and cohort-relative retention scores.
// Pass 2 forecasts each eligible game, routes the week through the
// empty-list detector, classifies the regime, and cuts the final list
// at the exact expected-score optimum.

import { applyRetentionZ, computeFeatures } from "./features.ts";
import { forecastGame } from "./forecast.ts";
import { readBarometer } from "./regime.ts";
import { classifyRegime, cutList, decideEmpty, rankCandidates } from "./select.ts";
import type { Barometer, Forecast, RegimeName, Snapshot, Weights } from "./types.ts";
import { WEIGHTS } from "./weights.ts";

export interface Solution {
  rankedIds: string[];
  baro: Barometer;
  regime: RegimeName;
  forecasts: Forecast[]; // eligible games only, in candidate order
  empty: boolean;
}

export function solveDetailed(snapshot: Snapshot, W: Weights = WEIGHTS): Solution {
  const feats = snapshot.games.map(computeFeatures);
  const baro = readBarometer(feats, W);

  const eligible = feats.filter((f) => f.visits < 25000);
  applyRetentionZ(eligible, W.wFav, W.wSess);

  const forecasts = eligible.map((f) => forecastGame(f, baro, W));
  const ranked = rankCandidates(forecasts);

  const empty = decideEmpty(ranked, baro, W);
  let expectedBreakouts = 0;
  for (const fc of forecasts) expectedBreakouts += fc.p;
  const regime = classifyRegime(baro, expectedBreakouts, ranked.length ? ranked[0].p : 0, W);

  const rankedIds = empty ? [] : cutList(ranked, regime, W);
  return { rankedIds, baro, regime, forecasts: ranked, empty };
}

export function solve(snapshot: Snapshot, W: Weights = WEIGHTS): { rankedIds: string[] } {
  return { rankedIds: solveDetailed(snapshot, W).rankedIds };
}
