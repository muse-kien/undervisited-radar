// Station Kestrel-14 — damped 30-day projection and breakout probability.
import type { Forecast, GameFeatures, Weights } from "./types.ts";

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

export function project(f: GameFeatures, gPlat: number, R: number, w: Weights): Forecast {
  const gap = 100000 - f.game.visits;
  if (f.activeSum === 0 || f.vNow <= 0) {
    return { f, v30Hat: 0, mGap: Math.log(1 / gap), p: 0, g0: 0, rho: w.rhoBase };
  }

  // Empirical-Bayes shrinkage of the raw trend toward the platform prior.
  const lambda = f.L / (f.L + w.kAge);
  let gRaw = 0.55 * f.gWls + 0.3 * f.gLate + 0.15 * (f.r3v7 / Math.max(3, f.L - 3));
  // A one-day-old game has no observed slope: use the launch prior, since a
  // strong first day is the only signal the snapshot carries for it. A
  // two-day game blends its single observed step with the same prior.
  if (f.L === 1) gRaw = w.gLaunch;
  else if (f.L === 2) gRaw = 0.5 * gRaw + 0.5 * w.gLaunch;
  const gPrior = gPlat + w.betaRet * f.retentionZ;
  let g0 = lambda * gRaw + (1 - lambda) * gPrior;
  g0 = Math.max(-0.2, Math.min(w.gCap, g0));
  if (f.fadeFlag) g0 = Math.min(g0, Math.min(f.gLate, w.fadeCap));

  // Persistence of the deviation from platform drift.
  let rho = w.rhoBase + w.rhoRet * f.retentionZ + w.rhoR2 * (f.r2Log - 0.5);
  rho = Math.max(0.8, Math.min(0.98, rho));
  if (f.spikeScore > 0.5 && g0 > gPlat) rho = Math.min(rho, 0.83);
  if (f.fadeFlag && g0 < 0) rho = Math.max(rho, 0.93);

  // Damped trajectory: log level on day t is
  //   t * gPlat + (g0 - gPlat) * (1 - rho^t) / (1 - rho)
  // with a hard ceiling so a hot week cannot project absurd totals.
  const ceiling = Math.max(20000, 12 * f.vNow);
  const dev = g0 - gPlat;
  let v30Hat = 0;
  let rhoPow = 1;
  for (let t = 1; t <= 30; t++) {
    rhoPow *= rho;
    const s = t * gPlat + (dev * (1 - rhoPow)) / (1 - rho);
    const v = f.vNow * Math.exp(s);
    v30Hat += v > ceiling ? ceiling : v;
  }

  const mGap = Math.log((v30Hat + 1) / gap);
  const logit =
    w.b0 +
    w.bGap * mGap +
    w.bRet * f.retentionZ +
    w.bPlat * R +
    w.bUp * (f.upFrac - 0.5) +
    w.bR2 * (f.r2Log - 0.5) +
    w.bRec * (f.recencyShare * (f.game.days_since_release >= 10 ? 1 : 0)) -
    w.bSpike * f.spikeScore -
    w.bFade * f.fadeScore -
    w.bYoung * (f.game.days_since_release <= 3 ? 1 : 0);

  let p = sigmoid(logit);
  // A strong spike pattern is a launch event the platform does not sustain:
  // in the practice data such games essentially never convert, whatever the
  // raw projection says, so their probability is scaled down hard.
  if (f.spikeScore >= 0.5) p *= w.spikeKill;

  return { f, v30Hat, mGap, p, g0, rho };
}
