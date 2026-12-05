// Station Kestrel-14 — shared data contracts.
//
// A snapshot is the JSON document the harness leaves at /input/<id>.in.
// Only the fields read here ever influence the forecast; name, creator and
// snapshot_date are carried by the format but deliberately unused.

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
// Everything downstream (barometer, trajectory, logistic) reads only this.
export interface GameFeatures {
  id: string;
  visits: number;
  days: number; // days_since_release, as reported
  win: number; // active window length L actually used
  winSum: number; // sum of daily counts inside the active window
  level: number; // robust current daily level v_now
  slopeW: number; // recency-weighted log slope g_wls (spike-adjusted)
  slopeLate: number; // late-window log slope g_late (spike-adjusted)
  slopeEarly: number; // early-window log slope g_early
  accel: number; // g_late - g_early when the window supports it, else 0
  winRatio: number; // last-3 vs first-7 log ratio r_3_vs_7
  recencyShare: number; // share of lifetime visits in the last <=3 days
  upFrac: number; // fraction of non-decreasing day transitions
  fitR2: number; // weighted R^2 of the g_wls fit, in [0, 1]
  spikeScore: number; // 0 when no spike trap fired
  fadeFlag: boolean;
  fadeScore: number;
  sustainedDays: number; // days of the last 4 clearly above the early median
  lastVsPeak: number; // final active day as a fraction of the window peak
  favRatio: number; // favorites / visits
  sessionMin: number; // avg_session_min, raw
  headMean: number; // mean of the first <=7 reported daily counts
  tailMean: number; // mean of the last <=3 reported daily counts
  headSum: number; // sum of the first <=7 reported daily counts
  tailSum: number; // sum of the last <=3 reported daily counts
  meanDaily: number; // mean of all reported daily counts
  retentionZ: number; // snapshot-relative staying power, set in pass 2
}

// Macro readings taken from the established cohort (visits >= 25,000),
// which is never ranked but steers every forecast in the snapshot.
export interface Barometer {
  drift: number; // G_plat: clipped platform drift fed into trajectories
  estMed: number; // median weighted slope of the established cohort
  estAgg: number; // drift of the established aggregate curve
  shareUp: number; // fraction of established games rising into the tail
  eligP90: number; // 90th percentile slope among strong eligible games
  indexR: number; // continuous regime index R
}

export type RegimeName = "viral" | "normal" | "quiet" | "empty-candidate";

// One eligible game's forecast: projected 30-day visits, the log-gap
// margin against the visits still needed, and the calibrated probability.
export interface Forecast {
  feat: GameFeatures;
  v30Hat: number;
  mGap: number;
  p: number;
}

// Every tunable number of the model, grouped by the stage that consumes
// it. Fitted offline against the public practice snapshots; the shipped
// values live in lib/weights.ts and nothing else is learned at runtime.
export interface Weights {
  // trajectory projection
  kAge: number;
  betaRet: number;
  rhoBase: number;
  rhoRet: number;
  rhoR2: number;
  gCap: number;
  // retention blend
  wFav: number;
  wSess: number;
  // breakout logistic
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
  // regime index normalisation and tier thresholds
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
  // invisible late-riser PMFs, indexed by breakout count 0..3
  invViral: number[];
  invNormal: number[];
  invQuiet: number[];
}
