// Station Kestrel-14 — shared data types for the breakout forecaster.

export interface Game {
  id: string;
  name?: string;
  creator?: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
}

export interface Snapshot {
  snapshot_date?: string;
  games: Game[];
}

// Per-game diagnostics extracted from the active window of daily counts.
export interface GameFeatures {
  game: Game;
  eligible: boolean;
  L: number; // active window length (days of history actually observed)
  activeSum: number;
  vNow: number; // robust current daily level
  gWls: number; // recency-weighted log slope
  gLate: number; // slope over the last up-to-5 days
  gEarly: number; // slope over the first half of the window
  accel: number; // gLate - gEarly (0 when the window is short)
  r3v7: number; // log ratio of last-3 mean to first-7 mean
  recencyShare: number; // share of lifetime visits in the last 3 days
  upFrac: number; // fraction of day-to-day transitions that are non-decreasing
  r2Log: number; // weighted R^2 of the log-linear fit, in [0, 1]
  spikeScore: number; // 0 when no spike pattern is present
  spikeRatio: number;
  fadeFlag: boolean;
  fadeScore: number;
  sustainedDays: number; // days of the last 4 clearly above the earlier median
  peakVal: number;
  lastVal: number;
  favRatio: number;
  retentionZ: number; // filled in by the snapshot-level retention pass
}

export interface RegimeInfo {
  gPlat: number; // platform drift fed into projections
  R: number; // continuous regime index (viral high, empty deeply negative)
  gEstMed: number;
  gEstAgg: number;
  shareEstUp: number;
  gEligP90: number;
  regime: RegimeName;
}

export type RegimeName = "viral" | "normal" | "quiet" | "empty";

export interface Forecast {
  f: GameFeatures;
  v30Hat: number; // projected visits over the next 30 days
  mGap: number; // ln((v30Hat + 1) / (100000 - visits))
  p: number; // calibrated breakout probability
  g0: number; // shrunk initial growth rate actually used
  rho: number; // persistence of the growth deviation
}

export interface Weights {
  // trajectory fit
  kAge: number;
  betaRet: number;
  rhoBase: number;
  rhoRet: number;
  rhoR2: number;
  gCap: number;
  gLaunch: number; // assumed growth for a one-day-old game (no slope observed)
  fadeCap: number; // hard cap on g0 for fade-flagged games
  spikeKill: number; // probability multiplier for strong spike patterns
  rP90: number; // weight of the eligible-tail term in the regime index
  eSumViral: number; // expected-breakout mass that alone marks a viral week
  // retention blend
  wFav: number;
  wSess: number;
  // logistic coefficients
  b0: number;
  bGap: number;
  bRet: number;
  bPlat: number;
  bUp: number;
  bR2: number;
  bRec: number;
  bSpike: number;
  bFade: number;
  bYoung: number;
  // regime normalization
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  g90Norm: number;
  tViral: number;
  tQuiet: number;
  tEmpty: number;
  // empty-list detector
  pFloor: number;
  mSoloVeto: number;
  pSoloVeto: number;
  tREmpty: number;
  eMassEmpty: number;
  tQ0: number;
  a0: number;
  aR: number;
  aP1: number;
  aMass: number;
  // selection floors
  floorViral: number;
  floorNormal: number;
  floorQuiet: number;
  // invisible late-riser PMFs, indexed by regime (probabilities of 0,1,2,3 extra breakouts)
  bInvViral: number[];
  bInvNormal: number[];
  bInvQuiet: number[];
}
