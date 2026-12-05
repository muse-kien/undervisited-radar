// Station Kestrel-14 — fitted parameters.
//
// Plain rounded constants only: no training records, no lookup tables, no
// game ids. Fitted on the public practice snapshots in three stages:
// the trajectory constants by Huber loss against the true 30-day visit
// gains, the logistic coefficients by ridge-regularised cross-entropy
// against the true breakout labels, and the regime / empty-list
// thresholds by maximum-margin midpoints between the practice regime
// clusters, with a final coordinate polish on the checker objective.

import type { Weights } from "./types.ts";

export const WEIGHTS: Weights = {
  // trajectory projection
  kAge: 1.0,
  betaRet: 0.1621,
  rhoBase: 0.8826,
  rhoRet: 0.0054,
  rhoR2: 0.15,
  gCap: 0.1634,
  // retention blend
  wFav: 0.55,
  wSess: 0.45,
  // breakout logistic
  b0: -1.2273,
  bGap: 1.519,
  bRet: 0.4695,
  bPlat: 0.4758,
  bUp: -0.1016,
  bR2: 0.4853,
  bRec: 0.8685,
  bSpike: 1.3316,
  bFade: 0.1605,
  bYoung: 0.3623,
  // regime index normalisation and tier thresholds
  s1: 0.015,
  s2: 0.015,
  s3: 0.15,
  s4: 0.05,
  g90Norm: 0.15,
  tViral: 1.0,
  tQuiet: -0.2,
  tEmpty: -0.97,
  // empty-list detector
  pFloor: 0.22,
  mSoloVeto: 0.2,
  pSoloVeto: 0.55,
  tREmpty: -0.97,
  eMassEmpty: 1.05,
  tQ0: 0.45,
  a0: 0.0,
  aR: 1.0,
  aP1: 1.0,
  aMass: 1.0,
  // invisible late-riser PMFs, indexed by breakout count 0..3
  invViral: [0, 0.15, 0.5, 0.35],
  invNormal: [0.4, 0.45, 0.15, 0],
  invQuiet: [0.7, 0.3, 0, 0],
};
