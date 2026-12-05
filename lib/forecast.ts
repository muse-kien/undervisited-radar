// Station Kestrel-14 — per-game 30-day forecast.
//
// Each eligible game is projected forward 30 days with a damped
// trajectory: its own trend, shrunk toward the platform drift by an
// age-reliability weight, with the deviation from drift decaying by a
// persistence factor rho. The projected total becomes the log-gap
// margin M_gap against the visits the game still needs, and a logistic
// over the margin plus reliability features gives the probability p.

import type { Barometer, Forecast, GameFeatures, Weights } from "./types.ts";

function clip(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

export function forecastGame(f: GameFeatures, baro: Barometer, W: Weights): Forecast {
  const gap = 100000 - f.visits; // in (75,000, 100,000] for eligible games

  // A game with no visits in its whole active window has no signal at
  // all: no projection, no probability.
  if (f.winSum === 0) {
    return { feat: f, v30Hat: 0, mGap: Math.log(1 / gap), p: 0 };
  }

  // Empirical-Bayes shrinkage of the raw trend toward the platform
  // prior; young games lean on the prior, old windows speak for
  // themselves.
  const lambda = f.win / (f.win + W.kAge);
  const gRaw = 0.55 * f.slopeW + 0.3 * f.slopeLate + 0.15 * (f.winRatio / Math.max(3, f.win - 3));
  const gPrior = baro.drift + W.betaRet * f.retentionZ;
  let g0 = clip(lambda * gRaw + (1 - lambda) * gPrior, -0.2, W.gCap);
  if (f.fadeFlag) g0 = Math.min(g0, Math.min(f.slopeLate, -0.02));

  // Persistence of the deviation from drift: sticky for proven retentive
  // games and for confirmed fades, short-lived for spike-driven runs.
  let rho = clip(
    W.rhoBase + W.rhoRet * f.retentionZ + W.rhoR2 * (f.fitR2 - 0.5),
    0.78,
    0.96,
  );
  if (f.spikeScore > 0.5 && g0 > baro.drift) rho = Math.min(rho, 0.83);
  if (f.fadeFlag && g0 < 0) rho = Math.max(rho, 0.93);

  // Closed-form damped compounding, summed day by day with the level
  // cap (a game cannot be projected past 12x its current level per day,
  // and never below the 20,000/day sanity floor of the cap itself).
  const cap = Math.max(20000, 12 * f.level);
  const dev = g0 - baro.drift;
  let v30Hat = 0;
  for (let t = 1; t <= 30; t++) {
    const s = t * baro.drift + (dev * (1 - Math.pow(rho, t))) / (1 - rho);
    const v = f.level * Math.exp(s);
    v30Hat += v > cap ? cap : v;
  }

  const mGap = Math.log((v30Hat + 1) / gap);

  const logit =
    W.b0 +
    W.bGap * mGap +
    W.bRet * f.retentionZ +
    W.bPlat * baro.indexR +
    W.bUp * (f.upFrac - 0.5) +
    W.bR2 * (f.fitR2 - 0.5) +
    W.bRec * (f.recencyShare * (f.days >= 10 ? 1 : 0)) -
    W.bSpike * f.spikeScore -
    W.bFade * f.fadeScore -
    W.bYoung * (f.days <= 3 ? 1 : 0);

  return { feat: f, v30Hat, mGap, p: sigmoid(logit) };
}
