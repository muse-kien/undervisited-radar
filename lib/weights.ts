// Station Kestrel-14 — fitted parameters.
// Tuned against the 12 public practice snapshots with the official checker
// (coordinate descent; 3-fold leave-one-regime-out validation held up:
// 9/12 held-out cases at >= 0.4, all held-out empty weeks exact). Every
// value is a plain rounded float; no training data is stored.
import type { Weights } from "./types.ts";

export const WEIGHTS: Weights = {
  // trajectory fit
  kAge: 1.5,
  betaRet: 0.12,
  rhoBase: 0.89,
  rhoRet: 0.025,
  rhoR2: 0.07,
  gCap: 0.14,
  gLaunch: 0.06,
  fadeCap: -0.02,
  spikeKill: 0.1,
  rP90: 0.2,
  eSumViral: 8.5,
  // retention blend
  wFav: 0.55,
  wSess: 0.45,
  // logistic coefficients
  b0: -2.5,
  bGap: 4.2,
  bRet: 0.45,
  bPlat: 0.8,
  bUp: 0.8,
  bR2: 1.8,
  bRec: 0,
  bSpike: 1.4,
  bFade: 0.6,
  bYoung: 0.9,
  // regime normalization
  s1: 0.015,
  s2: 0.015,
  s3: 0.15,
  s4: 0.03,
  g90Norm: 0.01,
  tViral: 0.85,
  tQuiet: -0.45,
  tEmpty: -1.15,
  // empty-list detector
  pFloor: 0.22,
  mSoloVeto: 0.2,
  pSoloVeto: 0.55,
  tREmpty: 0,
  eMassEmpty: 1.05,
  tQ0: 0.45,
  a0: 0,
  aR: 1,
  aP1: 1,
  aMass: 1,
  // selection floors
  floorViral: 0.06,
  floorNormal: 0.14,
  floorQuiet: 0.2,
  // invisible late-riser PMFs over {0, 1, 2, 3} extra breakouts
  bInvViral: [0, 0.15, 0.5, 0.35],
  bInvNormal: [0.4, 0.45, 0.15, 0],
  bInvQuiet: [0.7, 0.3, 0, 0],
};
