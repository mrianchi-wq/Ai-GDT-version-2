import {
  AnalysisConfig,
  AnalyticalModuleOutput,
  AnomalyAnalysisDetail,
  AnomalyItem,
  ContradictionPair,
  CoreStatistics,
  DataQualityLevel,
  DataQualityReport,
  FullAnalysisReport,
  LearningState,
  MathematicalAnalysisDetail,
  ModulePerformanceRecord,
  ModuleSignals,
  NextRoundAnalysis,
  ObservationState,
  Outcome,
  PatternAnalysisDetail,
  RepeatedSequencePattern,
  RollingWindowStat,
  RoundRecord,
  ScenarioProjection,
  SequenceAnalysisDetail,
  SessionData,
  SignalDirection,
  StreakRun,
  TransitionCell,
} from './types';

// Standard 8-Deck Shoe Theoretical Probabilities for Dragon vs Tiger
// Total non-identical rank pairs + identical rank pairs in 416-card shoe:
// Tie probability in 8-deck Dragon Tiger = 6448 / 86320 ≈ 0.0746988 (7.47%)
// Dragon = Tiger = (1 - 0.0746988) / 2 ≈ 0.4626506 (46.27%)
export const STANDARD_8_DECK_PROBS = {
  DRAGON: 0.4626506,
  TIGER: 0.4626506,
  TIE: 0.0746988,
};

export const DEFAULT_ANALYSIS_CONFIG: AnalysisConfig = {
  significanceAlpha: 0.05,
  baselineModel: 'STANDARD_8_DECK',
  minSampleThreshold: 5,
  rollingWindows: [5, 10, 25, 50, 100],
  enableContradictionAudit: true,
  enableAdaptiveLearning: true,
  simulationHorizon: 5,
};

export const MODULE_DEFINITIONS = [
  { id: 'MOD_01_PROBABILITY', number: 1, title: 'Probability Analysis', category: 'Bayesian & Empirical Posteriors', minSample: 5 },
  { id: 'MOD_02_STATISTICAL', number: 2, title: 'Statistical Analysis', category: 'Hypothesis & Dispersion Testing', minSample: 8 },
  { id: 'MOD_03_MATHEMATICAL', number: 3, title: 'Mathematical Analysis', category: 'Entropy, Divergence & Ratios', minSample: 5 },
  { id: 'MOD_04_PATTERN', number: 4, title: 'Pattern Analysis', category: 'Cadence & Alternation Structure', minSample: 6 },
  { id: 'MOD_05_SEQUENCE', number: 5, title: 'Sequence Analysis', category: 'Markov Transitions & N-Grams', minSample: 8 },
  { id: 'MOD_06_STREAK', number: 6, title: 'Frequency/Streak Analysis', category: 'Run-Length & Survival Distribution', minSample: 6 },
  { id: 'MOD_07_ANOMALY', number: 7, title: 'Randomness/Anomaly Analysis', category: 'Wald-Wolfowitz & Tail Deviation', minSample: 10 },
  { id: 'MOD_08_SIMULATION', number: 8, title: 'Simulation/Scenario Analysis', category: 'Sensitivity & Horizon Envelope', minSample: 5 },
  { id: 'MOD_09_CONTRADICTION', number: 9, title: 'Contradiction Checking', category: 'Cross-Module Consensus Audit', minSample: 8 },
  { id: 'MOD_10_LEARNING', number: 10, title: 'Performance/Learning Analysis', category: 'Empirical Signal Calibration', minSample: 6 },
];

export function createInitialLearningState(): LearningState {
  const modulePerformance: Record<string, ModulePerformanceRecord> = {};
  for (const mod of MODULE_DEFINITIONS) {
    modulePerformance[mod.id] = {
      moduleId: mod.id,
      moduleName: mod.title,
      evaluatedRounds: 0,
      alignedCount: 0,
      contraryCount: 0,
      alignmentRatePct: null,
      brierScore: null,
      brierEvaluatedRounds: 0,
    };
  }
  return {
    totalEvaluatedRounds: 0,
    compositeBrierScore: null,
    compositeBrierEvaluatedRounds: 0,
    modulePerformance,
    evaluationLog: [],
  };
}

export function createInitialObservationState(): ObservationState {
  return {
    lastObservedRound: 0,
    activeRegime: 'INSUFFICIENT_DATA',
    analystNotes: '',
    flaggedAnomaliesCount: 0,
  };
}

// Normal cumulative distribution approximation (Abramowitz & Stegun)
function normalCDF(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014337 * Math.exp((-x * x) / 2);
  const prob =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return x > 0 ? 1 - prob : prob;
}

export function twoTailedNormalPValue(z: number): number {
  const absZ = Math.abs(z);
  const p = 2 * (1 - normalCDF(absZ));
  return Math.max(0, Math.min(1, p));
}

// Chi-Square P-Value for df = 2: P(X >= x) = exp(-x / 2)
export function chiSquareDf2PValue(chiSq: number): number {
  if (chiSq <= 0) return 1;
  return Math.max(0, Math.min(1, Math.exp(-chiSq / 2)));
}

// 95% Wilson Score Confidence Interval (returns percentages 0-100)
export function computeWilson95Interval(successes: number, total: number): [number, number] | null {
  if (total <= 0) return null;
  const z = 1.95996;
  const z2 = z * z;
  const p = successes / total;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const halfWidth =
    (z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denom;
  const low = Math.max(0, (center - halfWidth) * 100);
  const high = Math.min(100, (center + halfWidth) * 100);
  return [Number(low.toFixed(2)), Number(high.toFixed(2))];
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatRatio(dragonCount: number, tigerCount: number): {
  formatted: string;
  numeric: number | null;
} {
  if (dragonCount === 0 && tigerCount === 0) {
    return { formatted: '0 : 0', numeric: null };
  }
  if (tigerCount === 0) {
    return { formatted: `${dragonCount} : 0 (Dragon only)`, numeric: null };
  }
  if (dragonCount === 0) {
    return { formatted: `0 : ${tigerCount} (Tiger only)`, numeric: 0 };
  }
  const numeric = Number((dragonCount / tigerCount).toFixed(2));
  const divisor = gcd(dragonCount, tigerCount);
  const simpD = dragonCount / divisor;
  const simpT = tigerCount / divisor;
  return {
    formatted: `${numeric.toFixed(2)} : 1 (${simpD}:${simpT})`,
    numeric,
  };
}

export function computeCoreStatistics(rounds: RoundRecord[]): CoreStatistics {
  const totalRounds = rounds.length;
  let dragonCount = 0;
  let tigerCount = 0;
  let tieCount = 0;

  let longestDragonStreak = 0;
  let longestTigerStreak = 0;
  let longestTieStreak = 0;

  let runningOutcome: Outcome | null = null;
  let runningCount = 0;

  for (const r of rounds) {
    if (r.result === 'DRAGON') dragonCount++;
    else if (r.result === 'TIGER') tigerCount++;
    else if (r.result === 'TIE') tieCount++;

    if (r.result === runningOutcome) {
      runningCount++;
    } else {
      runningOutcome = r.result;
      runningCount = 1;
    }

    if (runningOutcome === 'DRAGON' && runningCount > longestDragonStreak) {
      longestDragonStreak = runningCount;
    } else if (runningOutcome === 'TIGER' && runningCount > longestTigerStreak) {
      longestTigerStreak = runningCount;
    } else if (runningOutcome === 'TIE' && runningCount > longestTieStreak) {
      longestTieStreak = runningCount;
    }
  }

  const decisiveRounds = dragonCount + tigerCount;
  const dragonPct = totalRounds > 0 ? Number(((dragonCount / totalRounds) * 100).toFixed(2)) : 0;
  const tigerPct = totalRounds > 0 ? Number(((tigerCount / totalRounds) * 100).toFixed(2)) : 0;
  const tiePct = totalRounds > 0 ? Number(((tieCount / totalRounds) * 100).toFixed(2)) : 0;

  const dragonDecisivePct =
    decisiveRounds > 0 ? Number(((dragonCount / decisiveRounds) * 100).toFixed(2)) : 0;
  const tigerDecisivePct =
    decisiveRounds > 0 ? Number(((tigerCount / decisiveRounds) * 100).toFixed(2)) : 0;

  const ratioObj = formatRatio(dragonCount, tigerCount);

  let tieFrequencyDesc = '0.00% (No Ties recorded)';
  if (tieCount > 0 && totalRounds > 0) {
    const everyN = (totalRounds / tieCount).toFixed(1);
    tieFrequencyDesc = `${tiePct.toFixed(2)}% (1 per ${everyN} rounds)`;
  }

  const currentStreakLabel =
    runningOutcome && runningCount > 0
      ? `${runningCount} ${runningOutcome}`
      : 'None (0 rounds)';

  return {
    totalRounds,
    dragonCount,
    tigerCount,
    tieCount,
    decisiveRounds,
    dragonPct,
    tigerPct,
    tiePct,
    dragonDecisivePct,
    tigerDecisivePct,
    dragonTigerRatio: ratioObj.formatted,
    dragonTigerRatioNumeric: ratioObj.numeric,
    tieFrequencyDesc,
    currentStreak: {
      outcome: runningOutcome,
      count: runningCount,
      label: currentStreakLabel,
    },
    longestDragonStreak,
    longestTigerStreak,
    longestTieStreak,
  };
}

export function computeRollingStatistics(
  rounds: RoundRecord[],
  core: CoreStatistics,
  windows: number[] = [5, 10, 25, 50, 100]
): RollingWindowStat[] {
  const total = rounds.length;
  return windows.map((windowSize) => {
    if (total < windowSize) {
      return {
        windowSize,
        isSufficient: false,
        availableRounds: total,
        dragonCount: null,
        tigerCount: null,
        tieCount: null,
        dragonPct: null,
        tigerPct: null,
        tiePct: null,
        dragonTigerRatio: null,
        dominantOutcome: null,
        deltaDragonPctVsSession: null,
        deltaTigerPctVsSession: null,
      };
    }

    const slice = rounds.slice(total - windowSize);
    let d = 0;
    let t = 0;
    let e = 0;
    for (const r of slice) {
      if (r.result === 'DRAGON') d++;
      else if (r.result === 'TIGER') t++;
      else if (r.result === 'TIE') e++;
    }

    const dPct = Number(((d / windowSize) * 100).toFixed(2));
    const tPct = Number(((t / windowSize) * 100).toFixed(2));
    const ePct = Number(((e / windowSize) * 100).toFixed(2));
    const ratio = formatRatio(d, t).formatted;

    let dominantOutcome: Outcome | 'BALANCED' = 'BALANCED';
    if (d > t && d >= e) dominantOutcome = 'DRAGON';
    else if (t > d && t >= e) dominantOutcome = 'TIGER';
    else if (e > d && e > t) dominantOutcome = 'TIE';

    return {
      windowSize,
      isSufficient: true,
      availableRounds: total,
      dragonCount: d,
      tigerCount: t,
      tieCount: e,
      dragonPct: dPct,
      tigerPct: tPct,
      tiePct: ePct,
      dragonTigerRatio: ratio,
      dominantOutcome,
      deltaDragonPctVsSession: Number((dPct - core.dragonPct).toFixed(2)),
      deltaTigerPctVsSession: Number((tPct - core.tigerPct).toFixed(2)),
    };
  });
}

export function computeSequenceAnalysis(rounds: RoundRecord[]): SequenceAnalysisDetail {
  const outcomes: Outcome[] = ['DRAGON', 'TIGER', 'TIE'];
  const counts: Record<Outcome, Record<Outcome, number>> = {
    DRAGON: { DRAGON: 0, TIGER: 0, TIE: 0 },
    TIGER: { DRAGON: 0, TIGER: 0, TIE: 0 },
    TIE: { DRAGON: 0, TIGER: 0, TIE: 0 },
  };
  const fromTotals: Record<Outcome, number> = {
    DRAGON: 0,
    TIGER: 0,
    TIE: 0,
  };

  const totalTransitions = Math.max(0, rounds.length - 1);

  for (let i = 0; i < rounds.length - 1; i++) {
    const from = rounds[i].result;
    const to = rounds[i + 1].result;
    counts[from][to]++;
    fromTotals[from]++;
  }

  const cells: TransitionCell[] = [];
  const matrixByFrom = {
    DRAGON: {} as Record<Outcome, TransitionCell>,
    TIGER: {} as Record<Outcome, TransitionCell>,
    TIE: {} as Record<Outcome, TransitionCell>,
  };

  const labelName = (o: Outcome) => (o === 'DRAGON' ? 'Dragon' : o === 'TIGER' ? 'Tiger' : 'Tie');

  for (const from of outcomes) {
    for (const to of outcomes) {
      const count = counts[from][to];
      const fromTotal = fromTotals[from];
      const conditionalPct =
        fromTotal > 0 ? Number(((count / fromTotal) * 100).toFixed(2)) : null;
      const jointPct =
        totalTransitions > 0 ? Number(((count / totalTransitions) * 100).toFixed(2)) : null;

      const cell: TransitionCell = {
        key: `${from}_TO_${to}`,
        from,
        to,
        label: `${labelName(from)} → ${labelName(to)}`,
        count,
        fromTotal,
        conditionalPct,
        jointPct,
      };
      cells.push(cell);
      matrixByFrom[from][to] = cell;
    }
  }

  // N-Gram Repeated Sequence Analysis (lengths 2, 3, 4, 5)
  const sequenceMap = new Map<
    string,
    {
      pattern: Outcome[];
      length: number;
      occurrences: number;
      lastSeenRound: number;
      followedBy: { DRAGON: number; TIGER: number; TIE: number };
    }
  >();

  for (const len of [2, 3, 4, 5]) {
    if (rounds.length < len) continue;
    for (let i = 0; i <= rounds.length - len; i++) {
      const sub = rounds.slice(i, i + len).map((r) => r.result);
      const key = sub.map((s) => (s === 'DRAGON' ? 'D' : s === 'TIGER' ? 'T' : 'E')).join('-');
      const existing = sequenceMap.get(key) || {
        pattern: sub,
        length: len,
        occurrences: 0,
        lastSeenRound: rounds[i + len - 1].roundNumber,
        followedBy: { DRAGON: 0, TIGER: 0, TIE: 0 },
      };
      existing.occurrences++;
      existing.lastSeenRound = rounds[i + len - 1].roundNumber;
      if (i + len < rounds.length) {
        const nextOutcome = rounds[i + len].result;
        existing.followedBy[nextOutcome]++;
      }
      sequenceMap.set(key, existing);
    }
  }

  // Current tail keys for lengths 2..5
  const currentTailKeys = new Set<string>();
  for (const len of [2, 3, 4, 5]) {
    if (rounds.length >= len) {
      const tail = rounds
        .slice(rounds.length - len)
        .map((r) => (r.result === 'DRAGON' ? 'D' : r.result === 'TIGER' ? 'T' : 'E'))
        .join('-');
      currentTailKeys.add(tail);
    }
  }

  const repeatedSequences: RepeatedSequencePattern[] = Array.from(sequenceMap.entries())
    .filter(([, val]) => val.occurrences >= 2)
    .map(([patternKey, val]) => ({
      pattern: val.pattern,
      patternKey,
      length: val.length,
      occurrences: val.occurrences,
      lastSeenRound: val.lastSeenRound,
      followedBy: val.followedBy,
      matchesCurrentTail: currentTailKeys.has(patternKey),
    }))
    .sort((a, b) => {
      if (b.matchesCurrentTail !== a.matchesCurrentTail) {
        return b.matchesCurrentTail ? 1 : -1;
      }
      if (b.length !== a.length) return b.length - a.length;
      return b.occurrences - a.occurrences;
    })
    .slice(0, 24);

  const activeTailMatches = repeatedSequences.filter((seq) => seq.matchesCurrentTail);

  return {
    totalTransitions,
    cells,
    matrixByFrom,
    repeatedSequences,
    activeTailMatches,
  };
}

export function computePatternAnalysis(rounds: RoundRecord[]): PatternAnalysisDetail {
  const runs: StreakRun[] = [];
  for (const r of rounds) {
    const lastRun = runs[runs.length - 1];
    if (lastRun && lastRun.outcome === r.result) {
      lastRun.length++;
      lastRun.endRound = r.roundNumber;
    } else {
      runs.push({
        runIndex: runs.length + 1,
        outcome: r.result,
        length: 1,
        startRound: r.roundNumber,
        endRound: r.roundNumber,
      });
    }
  }

  const decisiveOutcomes = rounds.filter((r) => r.result !== 'TIE');
  let decisiveRunsCount = 0;
  let prevDecisive: Outcome | null = null;
  let decisiveAlternations = 0;
  let decisiveContinuations = 0;

  for (const r of decisiveOutcomes) {
    if (r.result !== prevDecisive) {
      decisiveRunsCount++;
      if (prevDecisive !== null) {
        decisiveAlternations++;
      }
      prevDecisive = r.result;
    } else {
      decisiveContinuations++;
    }
  }

  const totalDecisiveSteps = decisiveAlternations + decisiveContinuations;
  const alternationRatePct =
    totalDecisiveSteps > 0
      ? Number(((decisiveAlternations / totalDecisiveSteps) * 100).toFixed(2))
      : null;
  const clusteringRatePct =
    totalDecisiveSteps > 0
      ? Number(((decisiveContinuations / totalDecisiveSteps) * 100).toFixed(2))
      : null;

  const dragonRuns = runs.filter((r) => r.outcome === 'DRAGON');
  const tigerRuns = runs.filter((r) => r.outcome === 'TIGER');
  const tieRuns = runs.filter((r) => r.outcome === 'TIE');

  const meanLen = (arr: StreakRun[]) =>
    arr.length > 0
      ? Number((arr.reduce((acc, item) => acc + item.length, 0) / arr.length).toFixed(2))
      : null;

  const streakDistribution = [1, 2, 3, 4, 5, 6].map((len) => {
    const matchFn = (r: StreakRun) => (len === 6 ? r.length >= 6 : r.length === len);
    return {
      lengthLabel: len === 6 ? '6+ Rounds' : `${len} ${len === 1 ? 'Round' : 'Rounds'}`,
      lengthValue: len,
      dragonRuns: dragonRuns.filter(matchFn).length,
      tigerRuns: tigerRuns.filter(matchFn).length,
      tieRuns: tieRuns.filter(matchFn).length,
    };
  });

  const detectedStructures: Array<{
    name: string;
    classification: string;
    evidence: string;
    roundSpan: string;
  }> = [];

  let altChainStart = 0;
  let altChainLen = 1;
  for (let i = 1; i < rounds.length; i++) {
    if (
      rounds[i].result !== 'TIE' &&
      rounds[i - 1].result !== 'TIE' &&
      rounds[i].result !== rounds[i - 1].result
    ) {
      altChainLen++;
    } else {
      if (altChainLen >= 4) {
        detectedStructures.push({
          name: 'Single Alternation Cadence (Ping-Pong)',
          classification: 'Alternating Dispersion',
          evidence: `${altChainLen} consecutive alternating Dragon/Tiger outcomes without repetition.`,
          roundSpan: `Rounds ${rounds[altChainStart].roundNumber}–${rounds[i - 1].roundNumber}`,
        });
      }
      altChainStart = i;
      altChainLen = 1;
    }
  }
  if (altChainLen >= 4 && rounds.length > 0) {
    detectedStructures.push({
      name: 'Active Single Alternation Cadence',
      classification: 'Alternating Dispersion',
      evidence: `${altChainLen} consecutive alternating Dragon/Tiger outcomes at session tail.`,
      roundSpan: `Rounds ${rounds[altChainStart].roundNumber}–${rounds[rounds.length - 1].roundNumber}`,
    });
  }

  for (let i = 0; i <= runs.length - 3; i++) {
    const r1 = runs[i];
    const r2 = runs[i + 1];
    const r3 = runs[i + 2];
    if (
      r1.outcome !== 'TIE' &&
      r2.outcome !== 'TIE' &&
      r3.outcome !== 'TIE' &&
      r1.length === 2 &&
      r2.length === 2 &&
      r3.length === 2
    ) {
      detectedStructures.push({
        name: 'Paired Double Clustering (2-2-2)',
        classification: 'Symmetric Run Structure',
        evidence: `Three consecutive runs of exact length 2 (${r1.outcome} → ${r2.outcome} → ${r3.outcome}).`,
        roundSpan: `Rounds ${r1.startRound}–${r3.endRound}`,
      });
    }
  }

  for (const run of runs) {
    if (run.length >= 4) {
      detectedStructures.push({
        name: `Extended ${run.outcome} Run (${run.length}x)`,
        classification: 'Streak Concentration',
        evidence: `Contiguous sequence of ${run.length} identical ${run.outcome} outcomes.`,
        roundSpan: `Rounds ${run.startRound}–${run.endRound}`,
      });
    }
  }

  return {
    runs,
    decisiveRunsCount,
    alternationRatePct,
    clusteringRatePct,
    meanDragonStreak: meanLen(dragonRuns),
    meanTigerStreak: meanLen(tigerRuns),
    meanTieStreak: meanLen(tieRuns),
    streakDistribution,
    detectedStructures: detectedStructures.slice(-12).reverse(),
  };
}

export function computeMathematicalAnalysis(
  rounds: RoundRecord[],
  core: CoreStatistics,
  sequences: SequenceAnalysisDetail,
  patterns: PatternAnalysisDetail
): MathematicalAnalysisDetail {
  const n = core.totalRounds;
  const maxTheoreticalEntropyBits = Number(Math.log2(3).toFixed(4));
  const baselineEntropyBits = Number(
    (
      -(
        STANDARD_8_DECK_PROBS.DRAGON * Math.log2(STANDARD_8_DECK_PROBS.DRAGON) +
        STANDARD_8_DECK_PROBS.TIGER * Math.log2(STANDARD_8_DECK_PROBS.TIGER) +
        STANDARD_8_DECK_PROBS.TIE * Math.log2(STANDARD_8_DECK_PROBS.TIE)
      )
    ).toFixed(4)
  );

  let shannonEntropyBits: number | null = null;
  let klDivergence: number | null = null;
  let chiSquareStat: number | null = null;
  let chiSquarePValue: number | null = null;

  if (n > 0) {
    const probs = [
      { p: core.dragonCount / n, q: STANDARD_8_DECK_PROBS.DRAGON },
      { p: core.tigerCount / n, q: STANDARD_8_DECK_PROBS.TIGER },
      { p: core.tieCount / n, q: STANDARD_8_DECK_PROBS.TIE },
    ];
    let h = 0;
    let kl = 0;
    for (const item of probs) {
      if (item.p > 0) {
        h -= item.p * Math.log2(item.p);
        kl += item.p * Math.log2(item.p / item.q);
      }
    }
    shannonEntropyBits = Number(h.toFixed(4));
    klDivergence = Number(Math.max(0, kl).toFixed(4));

    if (n >= 5) {
      const expD = n * STANDARD_8_DECK_PROBS.DRAGON;
      const expT = n * STANDARD_8_DECK_PROBS.TIGER;
      const expE = n * STANDARD_8_DECK_PROBS.TIE;
      const chi =
        Math.pow(core.dragonCount - expD, 2) / expD +
        Math.pow(core.tigerCount - expT, 2) / expT +
        Math.pow(core.tieCount - expE, 2) / expE;
      chiSquareStat = Number(chi.toFixed(4));
      chiSquarePValue = Number(chiSquareDf2PValue(chi).toFixed(4));
    }
  }

  let binomialZScore: number | null = null;
  let binomialPValue: number | null = null;
  let standardErrorDecisivePct: number | null = null;

  if (core.decisiveRounds >= 4) {
    const nd = core.decisiveRounds;
    const mean = nd * 0.5;
    const sd = Math.sqrt(nd * 0.25);
    const z = (core.dragonCount - mean) / sd;
    binomialZScore = Number(z.toFixed(4));
    binomialPValue = Number(twoTailedNormalPValue(z).toFixed(4));

    const pHat = core.dragonCount / nd;
    const se = Math.sqrt((pHat * (1 - pHat)) / nd) * 100;
    standardErrorDecisivePct = Number(se.toFixed(2));
  }

  let runsTestZScore: number | null = null;
  let runsTestPValue: number | null = null;
  let expectedDecisiveRuns: number | null = null;
  const n1 = core.dragonCount;
  const n2 = core.tigerCount;
  const observedDecisiveRuns = patterns.decisiveRunsCount;

  if (n1 >= 2 && n2 >= 2 && n1 + n2 >= 8) {
    const N = n1 + n2;
    const expR = (2 * n1 * n2) / N + 1;
    const varR = (2 * n1 * n2 * (2 * n1 * n2 - N)) / (N * N * (N - 1));
    expectedDecisiveRuns = Number(expR.toFixed(2));
    if (varR > 0) {
      const zRuns = (observedDecisiveRuns - expR) / Math.sqrt(varR);
      runsTestZScore = Number(zRuns.toFixed(4));
      runsTestPValue = Number(twoTailedNormalPValue(zRuns).toFixed(4));
    }
  }

  const getCond = (from: Outcome) => ({
    dragonPct: sequences.matrixByFrom[from].DRAGON.conditionalPct,
    tigerPct: sequences.matrixByFrom[from].TIGER.conditionalPct,
    tiePct: sequences.matrixByFrom[from].TIE.conditionalPct,
  });

  return {
    baselineDragonProb: Number((STANDARD_8_DECK_PROBS.DRAGON * 100).toFixed(2)),
    baselineTigerProb: Number((STANDARD_8_DECK_PROBS.TIGER * 100).toFixed(2)),
    baselineTieProb: Number((STANDARD_8_DECK_PROBS.TIE * 100).toFixed(2)),
    shannonEntropyBits,
    maxTheoreticalEntropyBits,
    baselineEntropyBits,
    klDivergence,
    binomialZScore,
    binomialPValue,
    chiSquareStat,
    chiSquarePValue,
    standardErrorDecisivePct,
    wilson95DragonPct: computeWilson95Interval(core.dragonCount, n),
    wilson95TigerPct: computeWilson95Interval(core.tigerCount, n),
    wilson95TiePct: computeWilson95Interval(core.tieCount, n),
    runsTestZScore,
    runsTestPValue,
    expectedDecisiveRuns,
    observedDecisiveRuns,
    conditionalGivenPrevDragon: getCond('DRAGON'),
    conditionalGivenPrevTiger: getCond('TIGER'),
    conditionalGivenPrevTie: getCond('TIE'),
  };
}

export function computeAnomalyAnalysis(
  rounds: RoundRecord[],
  core: CoreStatistics,
  sequences: SequenceAnalysisDetail,
  math: MathematicalAnalysisDetail,
  alpha: number
): AnomalyAnalysisDetail {
  if (rounds.length < 10) {
    return {
      statusLabel: 'INSUFFICIENT DATA',
      summaryStatement: `Minimum 10 recorded rounds required for anomaly detection (currently ${rounds.length} rounds).`,
      anomalies: [],
    };
  }

  const anomalies: AnomalyItem[] = [];
  const maxD = core.longestDragonStreak;
  const maxT = core.longestTigerStreak;
  const maxE = core.longestTieStreak;

  if (maxD >= 6) {
    anomalies.push({
      id: 'ANOM_STREAK_D',
      category: 'STREAK',
      severity: maxD >= 8 ? 'HIGH' : 'MODERATE',
      title: `Extended Dragon Run Length (${maxD} rounds)`,
      metric: `L_max(Dragon) = ${maxD}`,
      description: `Observed a contiguous Dragon run of ${maxD} rounds. Baseline single-run tail probability is ${(Math.pow(STANDARD_8_DECK_PROBS.DRAGON, maxD) * 100).toFixed(3)}%.`,
    });
  }

  if (maxT >= 6) {
    anomalies.push({
      id: 'ANOM_STREAK_T',
      category: 'STREAK',
      severity: maxT >= 8 ? 'HIGH' : 'MODERATE',
      title: `Extended Tiger Run Length (${maxT} rounds)`,
      metric: `L_max(Tiger) = ${maxT}`,
      description: `Observed a contiguous Tiger run of ${maxT} rounds. Baseline single-run tail probability is ${(Math.pow(STANDARD_8_DECK_PROBS.TIGER, maxT) * 100).toFixed(3)}%.`,
    });
  }

  if (maxE >= 3) {
    anomalies.push({
      id: 'ANOM_STREAK_E',
      category: 'STREAK',
      severity: maxE >= 4 ? 'HIGH' : 'MODERATE',
      title: `Consecutive Tie Cluster (${maxE} rounds)`,
      metric: `L_max(Tie) = ${maxE}`,
      description: `Observed ${maxE} consecutive Tie results. Baseline conditional probability is ${(Math.pow(STANDARD_8_DECK_PROBS.TIE, maxE) * 100).toFixed(4)}%.`,
    });
  }

  if (math.binomialZScore !== null && math.binomialPValue !== null) {
    if (math.binomialPValue <= alpha) {
      const dominant = core.dragonCount > core.tigerCount ? 'Dragon' : 'Tiger';
      anomalies.push({
        id: 'ANOM_FREQ_SYM',
        category: 'FREQUENCY',
        severity: math.binomialPValue <= 0.01 ? 'HIGH' : 'MODERATE',
        title: `Decisive Frequency Asymmetry (${dominant})`,
        metric: `Z = ${math.binomialZScore.toFixed(2)}, p = ${math.binomialPValue.toFixed(4)}`,
        description: `Decisive Dragon vs Tiger proportion deviates from 50/50 symmetry beyond α = ${alpha}.`,
      });
    }
  }

  if (math.chiSquareStat !== null && math.chiSquarePValue !== null) {
    if (math.chiSquarePValue <= alpha) {
      anomalies.push({
        id: 'ANOM_DIST_CHISQ',
        category: 'DISTRIBUTION',
        severity: math.chiSquarePValue <= 0.01 ? 'HIGH' : 'MODERATE',
        title: 'Trinomial Distribution Divergence',
        metric: `χ² = ${math.chiSquareStat.toFixed(2)}, p = ${math.chiSquarePValue.toFixed(4)}`,
        description: `Overall Dragon/Tiger/Tie distribution diverges from the theoretical 8-deck baseline.`,
      });
    }
  }

  if (math.runsTestZScore !== null && math.runsTestPValue !== null) {
    if (math.runsTestPValue <= alpha) {
      const direction =
        math.runsTestZScore > 0
          ? 'Rapid Alternation (Over-mixing)'
          : 'Streak Clustering (Under-mixing)';
      anomalies.push({
        id: 'ANOM_TRANS_RUNS',
        category: 'TRANSITION',
        severity: math.runsTestPValue <= 0.01 ? 'HIGH' : 'MODERATE',
        title: `Non-Random Run Transition: ${direction}`,
        metric: `Z_runs = ${math.runsTestZScore.toFixed(2)}, p = ${math.runsTestPValue.toFixed(4)}`,
        description: `Observed ${math.observedDecisiveRuns} decisive runs vs ${math.expectedDecisiveRuns} expected under independent trials.`,
      });
    }
  }

  const statusLabel =
    anomalies.length > 0 ? 'Statistical anomaly detected' : 'No significant anomaly detected';

  const summaryStatement =
    anomalies.length > 0
      ? `Statistical anomaly detected across ${anomalies.length} analytical dimension(s) at α = ${alpha}. Neutral statistical observation only.`
      : `No significant anomaly detected across ${rounds.length} rounds at significance threshold α = ${alpha}.`;

  return {
    statusLabel,
    summaryStatement,
    anomalies,
  };
}

export function computeScenarioProjections(
  core: CoreStatistics,
  horizon: number = 5
): ScenarioProjection[] {
  const h = Math.max(1, Math.min(20, horizon));
  const total = core.totalRounds;

  const buildScenario = (
    name: string,
    seq: Outcome[],
    addD: number,
    addT: number,
    addE: number
  ): ScenarioProjection => {
    const newTotal = total + seq.length;
    const d = core.dragonCount + addD;
    const t = core.tigerCount + addT;
    const e = core.tieCount + addE;
    const nd = d + t;
    const z =
      nd >= 4 ? Number(((d - nd * 0.5) / Math.sqrt(nd * 0.25)).toFixed(3)) : null;

    return {
      scenarioName: name,
      hypotheticalSequence: seq,
      projectedTotalRounds: newTotal,
      projectedDragonPct: Number(((d / newTotal) * 100).toFixed(2)),
      projectedTigerPct: Number(((t / newTotal) * 100).toFixed(2)),
      projectedTiePct: Number(((e / newTotal) * 100).toFixed(2)),
      projectedRatio: formatRatio(d, t).formatted,
      projectedZScore: z,
    };
  };

  const dragonRunSeq = Array.from({ length: h }, () => 'DRAGON' as Outcome);
  const tigerRunSeq = Array.from({ length: h }, () => 'TIGER' as Outcome);
  const alternatingSeq = Array.from({ length: h }, (_, i) =>
    i % 2 === 0 ? ('DRAGON' as Outcome) : ('TIGER' as Outcome)
  );
  const altDCount = alternatingSeq.filter((x) => x === 'DRAGON').length;
  const altTCount = alternatingSeq.filter((x) => x === 'TIGER').length;

  return [
    buildScenario('Next Round: Dragon (+1D)', ['DRAGON'], 1, 0, 0),
    buildScenario('Next Round: Tiger (+1T)', ['TIGER'], 0, 1, 0),
    buildScenario('Next Round: Tie (+1E)', ['TIE'], 0, 0, 1),
    buildScenario(`Horizon +${h}: Pure Dragon Run`, dragonRunSeq, h, 0, 0),
    buildScenario(`Horizon +${h}: Pure Tiger Run`, tigerRunSeq, 0, h, 0),
    buildScenario(`Horizon +${h}: Alternating D/T`, alternatingSeq, altDCount, altTCount, 0),
  ];
}

function classifySampleQuality(current: number, minRequired: number): DataQualityLevel {
  if (current < minRequired) return 'INSUFFICIENT';
  if (current < minRequired * 2) return 'LOW';
  if (current < minRequired * 5) return 'MODERATE';
  return 'HIGH';
}

export function computeTenAnalyticalModules(
  rounds: RoundRecord[],
  core: CoreStatistics,
  rolling: RollingWindowStat[],
  sequences: SequenceAnalysisDetail,
  patterns: PatternAnalysisDetail,
  math: MathematicalAnalysisDetail,
  anomalies: AnomalyAnalysisDetail,
  scenarios: ScenarioProjection[],
  learning: LearningState,
  config: AnalysisConfig
): {
  modules: AnalyticalModuleOutput[];
  contradictions: ContradictionPair[];
  dataQuality: DataQualityReport;
} {
  const n = core.totalRounds;
  const modules: AnalyticalModuleOutput[] = [];

  const buildInsufficientModule = (
    modDef: (typeof MODULE_DEFINITIONS)[number],
    reason: string
  ): AnalyticalModuleOutput => ({
    moduleId: modDef.id,
    moduleNumber: modDef.number,
    title: modDef.title,
    category: modDef.category,
    signal: 'INSUFFICIENT DATA',
    independentSignals: {
      dragonPct: Number((STANDARD_8_DECK_PROBS.DRAGON * 100).toFixed(1)),
      tigerPct: Number((STANDARD_8_DECK_PROBS.TIGER * 100).toFixed(1)),
      tiePct: Number((STANDARD_8_DECK_PROBS.TIE * 100).toFixed(1)),
    },
    supportingEvidence: [reason],
    dataQuality: 'INSUFFICIENT',
    sampleSize: {
      current: n,
      minimumRequired: modDef.minSample,
      adequate: false,
      description: `${n} of ${modDef.minSample} minimum rounds recorded`,
    },
    limitations: [
      'Sample size is below the minimum threshold required for mathematical calculation.',
      'No analytical signal is generated when sample thresholds are unmet.',
    ],
    confidenceStrength: null,
    confidenceLabel: 'INSUFFICIENT DATA',
    metrics: [
      { label: 'Recorded Rounds', value: `${n}` },
      { label: 'Required Minimum', value: `${modDef.minSample}` },
      { label: 'Status', value: 'INSUFFICIENT DATA' },
    ],
  });

  // MODULE 1: Probability Analysis
  const mod1Def = MODULE_DEFINITIONS[0];
  if (n < mod1Def.minSample) {
    modules.push(
      buildInsufficientModule(
        mod1Def,
        `Requires at least ${mod1Def.minSample} rounds to compute Bayesian posterior probabilities (currently ${n}).`
      )
    );
  } else {
    const priorWeight = 2;
    const postD =
      (core.dragonCount + priorWeight * STANDARD_8_DECK_PROBS.DRAGON) / (n + priorWeight);
    const postT =
      (core.tigerCount + priorWeight * STANDARD_8_DECK_PROBS.TIGER) / (n + priorWeight);
    const postE =
      (core.tieCount + priorWeight * STANDARD_8_DECK_PROBS.TIE) / (n + priorWeight);

    const diffDT = (postD - postT) * 100;
    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (postE > 0.14 && core.tieCount >= 2) {
      signal = 'TIE ELEVATED';
    } else if (diffDT >= 4.0) {
      signal = 'DRAGON LEAN';
    } else if (diffDT <= -4.0) {
      signal = 'TIGER LEAN';
    }

    const sampleFactor = Math.min(1, n / 50);
    const magnitudeFactor = Math.min(1, Math.abs(diffDT) / 25);
    const strength = Number(((0.35 + 0.65 * sampleFactor * (0.4 + 0.6 * magnitudeFactor)) * 100).toFixed(1));
    const dq = classifySampleQuality(n, mod1Def.minSample);

    const sumPost = postD + postT + postE || 1;
    const m1D = Number(((postD / sumPost) * 100).toFixed(1));
    const m1T = Number(((postT / sumPost) * 100).toFixed(1));
    const m1E = Number((100 - m1D - m1T).toFixed(1));

    modules.push({
      moduleId: mod1Def.id,
      moduleNumber: mod1Def.number,
      title: mod1Def.title,
      category: mod1Def.category,
      signal,
      independentSignals: {
        dragonPct: m1D,
        tigerPct: m1T,
        tiePct: m1E,
      },
      supportingEvidence: [
        `Empirical proportions: Dragon ${core.dragonPct.toFixed(2)}%, Tiger ${core.tigerPct.toFixed(2)}%, Tie ${core.tiePct.toFixed(2)}%.`,
        `Bayesian posterior: P(Dragon) = ${(postD * 100).toFixed(2)}%, P(Tiger) = ${(postT * 100).toFixed(2)}%, P(Tie) = ${(postE * 100).toFixed(2)}%.`,
        `Decisive non-Tie split: Dragon ${core.dragonDecisivePct.toFixed(2)}% vs Tiger ${core.tigerDecisivePct.toFixed(2)}%.`,
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod1Def.minSample,
        adequate: true,
        description: `${n} rounds evaluated (min ${mod1Def.minSample})`,
      },
      limitations: [
        'Posterior probabilities reflect observed historical frequencies regularized by baseline prior.',
        'Independent card deals retain constant theoretical probabilities.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: 'Posterior P(Dragon)', value: `${(postD * 100).toFixed(2)}%` },
        { label: 'Posterior P(Tiger)', value: `${(postT * 100).toFixed(2)}%` },
        { label: 'Posterior P(Tie)', value: `${(postE * 100).toFixed(2)}%` },
        { label: 'Decisive Spread', value: `${diffDT >= 0 ? '+' : ''}${diffDT.toFixed(2)}%` },
      ],
    });
  }

  // MODULE 2: Statistical Analysis
  const mod2Def = MODULE_DEFINITIONS[1];
  if (n < mod2Def.minSample || core.decisiveRounds < 4) {
    modules.push(
      buildInsufficientModule(
        mod2Def,
        `Requires at least ${mod2Def.minSample} total rounds and 4 decisive rounds for Z-score and Wilson interval calculation.`
      )
    );
  } else {
    const z = math.binomialZScore ?? 0;
    const pVal = math.binomialPValue ?? 1;
    const chi = math.chiSquareStat ?? 0;
    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (z >= 0.85) signal = 'DRAGON LEAN';
    else if (z <= -0.85) signal = 'TIGER LEAN';
    else if (core.tiePct >= 14.0) signal = 'TIE ELEVATED';

    const dq = classifySampleQuality(n, mod2Def.minSample);
    const strength = Number(
      Math.min(95, Math.max(25, (1 - pVal * 0.5) * Math.min(1, n / 40) * 100)).toFixed(1)
    );

    const wD = math.wilson95DragonPct;
    const wT = math.wilson95TigerPct;

    const zShift = Math.max(-0.25, Math.min(0.25, z * 0.05));
    let dProb2 = STANDARD_8_DECK_PROBS.DRAGON + zShift;
    let tProb2 = STANDARD_8_DECK_PROBS.TIGER - zShift;
    let eProb2 = STANDARD_8_DECK_PROBS.TIE;
    if (core.tiePct >= 12.0) {
      const tieElev = (core.tiePct / 100 - STANDARD_8_DECK_PROBS.TIE) * 0.5;
      eProb2 += tieElev;
      dProb2 -= tieElev / 2;
      tProb2 -= tieElev / 2;
    }
    const sum2 = dProb2 + tProb2 + eProb2 || 1;
    const m2D = Number(((dProb2 / sum2) * 100).toFixed(1));
    const m2T = Number(((tProb2 / sum2) * 100).toFixed(1));
    const m2E = Number((100 - m2D - m2T).toFixed(1));

    modules.push({
      moduleId: mod2Def.id,
      moduleNumber: mod2Def.number,
      title: mod2Def.title,
      category: mod2Def.category,
      signal,
      independentSignals: {
        dragonPct: m2D,
        tigerPct: m2T,
        tiePct: m2E,
      },
      supportingEvidence: [
        `Binomial symmetry Z-score = ${z.toFixed(3)} (p = ${pVal.toFixed(4)}) across ${core.decisiveRounds} decisive rounds.`,
        `Chi-Square goodness-of-fit χ² = ${chi.toFixed(3)} (p = ${(math.chiSquarePValue ?? 1).toFixed(4)}).`,
        wD && wT
          ? `95% Wilson Confidence Intervals: Dragon [${wD[0]}%, ${wD[1]}%], Tiger [${wT[0]}%, ${wT[1]}%].`
          : 'Confidence intervals calculated.',
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod2Def.minSample,
        adequate: true,
        description: `${n} total (${core.decisiveRounds} decisive) rounds`,
      },
      limitations: [
        'Statistical significance tests measure null symmetry deviations, not deterministic outcomes.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: 'Binomial Z-Score', value: `${z.toFixed(3)}` },
        { label: 'Two-Tailed p-Value', value: `${pVal.toFixed(4)}` },
        { label: 'Chi-Square (χ²)', value: `${chi.toFixed(3)}` },
        { label: 'Standard Error', value: `±${(math.standardErrorDecisivePct ?? 0).toFixed(2)}%` },
      ],
    });
  }

  // MODULE 3: Mathematical Analysis
  const mod3Def = MODULE_DEFINITIONS[2];
  if (n < mod3Def.minSample) {
    modules.push(
      buildInsufficientModule(
        mod3Def,
        `Requires at least ${mod3Def.minSample} rounds for Shannon entropy, KL divergence, and rolling differential calculation.`
      )
    );
  } else {
    const entropy = math.shannonEntropyBits ?? 0;
    const kl = math.klDivergence ?? 0;
    const roll5 = rolling.find((r) => r.windowSize === 5);
    const roll10 = rolling.find((r) => r.windowSize === 10);

    const activeRoll = roll10?.isSufficient ? roll10 : roll5;
    const dDelta = activeRoll?.deltaDragonPctVsSession ?? 0;
    const tDelta = activeRoll?.deltaTigerPctVsSession ?? 0;

    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (dDelta > 6 && (activeRoll?.dragonPct ?? 0) > (activeRoll?.tigerPct ?? 0)) {
      signal = 'DRAGON LEAN';
    } else if (tDelta > 6 && (activeRoll?.tigerPct ?? 0) > (activeRoll?.dragonPct ?? 0)) {
      signal = 'TIGER LEAN';
    } else if (core.dragonCount > core.tigerCount + 2) {
      signal = 'DRAGON LEAN';
    } else if (core.tigerCount > core.dragonCount + 2) {
      signal = 'TIGER LEAN';
    }

    const dq = classifySampleQuality(n, mod3Def.minSample);
    const strength = Number(Math.min(92, 35 + Math.min(55, (n / 35) * 55)).toFixed(1));

    let dScore3 = STANDARD_8_DECK_PROBS.DRAGON * 100 + dDelta * 0.5;
    let tScore3 = STANDARD_8_DECK_PROBS.TIGER * 100 + tDelta * 0.5;
    let eScore3 = STANDARD_8_DECK_PROBS.TIE * 100 + (core.tiePct - 7.47) * 0.3;
    dScore3 = Math.max(15, dScore3);
    tScore3 = Math.max(15, tScore3);
    eScore3 = Math.max(4, eScore3);
    const sum3 = dScore3 + tScore3 + eScore3 || 100;
    const m3D = Number(((dScore3 / sum3) * 100).toFixed(1));
    const m3T = Number(((tScore3 / sum3) * 100).toFixed(1));
    const m3E = Number((100 - m3D - m3T).toFixed(1));

    modules.push({
      moduleId: mod3Def.id,
      moduleNumber: mod3Def.number,
      title: mod3Def.title,
      category: mod3Def.category,
      signal,
      independentSignals: {
        dragonPct: m3D,
        tigerPct: m3T,
        tiePct: m3E,
      },
      supportingEvidence: [
        `Shannon Entropy H(X) = ${entropy.toFixed(4)} bits (8-deck theoretical baseline = ${math.baselineEntropyBits.toFixed(4)} bits).`,
        `Kullback-Leibler Divergence = ${kl.toFixed(4)} bits.`,
        activeRoll && activeRoll.isSufficient
          ? `Rolling ${activeRoll.windowSize}-round delta: Dragon ${dDelta >= 0 ? '+' : ''}${dDelta.toFixed(2)}%, Tiger ${tDelta >= 0 ? '+' : ''}${tDelta.toFixed(2)}%.`
          : `Dragon:Tiger session ratio: ${core.dragonTigerRatio}.`,
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod3Def.minSample,
        adequate: true,
        description: `${n} rounds evaluated (min ${mod3Def.minSample})`,
      },
      limitations: [
        'Entropy and divergence quantify informational dispersion, not future draw order.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: 'Shannon Entropy', value: `${entropy.toFixed(4)} bits` },
        { label: 'KL Divergence', value: `${kl.toFixed(4)} bits` },
        { label: 'D:T Ratio', value: core.dragonTigerRatio.split(' ')[0] + ':1' },
        { label: 'Rolling Delta (D)', value: `${dDelta >= 0 ? '+' : ''}${dDelta.toFixed(2)}%` },
      ],
    });
  }

  // MODULE 4: Pattern Analysis
  const mod4Def = MODULE_DEFINITIONS[3];
  if (n < mod4Def.minSample || patterns.alternationRatePct === null) {
    modules.push(
      buildInsufficientModule(
        mod4Def,
        `Requires at least ${mod4Def.minSample} rounds with decisive transitions to evaluate alternation vs clustering cadence.`
      )
    );
  } else {
    const altRate = patterns.alternationRatePct ?? 50;
    const clustRate = patterns.clusteringRatePct ?? 50;
    const lastOutcome = rounds[rounds.length - 1].result;

    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (lastOutcome === 'DRAGON' || lastOutcome === 'TIGER') {
      if (clustRate >= 58) {
        signal = lastOutcome === 'DRAGON' ? 'DRAGON LEAN' : 'TIGER LEAN';
      } else if (altRate >= 58) {
        signal = lastOutcome === 'DRAGON' ? 'TIGER LEAN' : 'DRAGON LEAN';
      }
    }

    const dq = classifySampleQuality(n, mod4Def.minSample);
    const regimeSpread = Math.abs(clustRate - altRate);
    const strength = Number(
      Math.min(90, 30 + Math.min(35, regimeSpread * 0.7) + Math.min(25, n * 0.5)).toFixed(1)
    );

    let d4 = STANDARD_8_DECK_PROBS.DRAGON;
    let t4 = STANDARD_8_DECK_PROBS.TIGER;
    let e4 = STANDARD_8_DECK_PROBS.TIE;
    if (lastOutcome === 'DRAGON') {
      d4 += ((clustRate - 50) / 100) * 0.18;
      t4 += ((altRate - 50) / 100) * 0.18;
    } else if (lastOutcome === 'TIGER') {
      t4 += ((clustRate - 50) / 100) * 0.18;
      d4 += ((altRate - 50) / 100) * 0.18;
    }
    const sum4 = Math.max(0.12, d4) + Math.max(0.12, t4) + Math.max(0.04, e4);
    const m4D = Number(((Math.max(0.12, d4) / sum4) * 100).toFixed(1));
    const m4T = Number(((Math.max(0.12, t4) / sum4) * 100).toFixed(1));
    const m4E = Number((100 - m4D - m4T).toFixed(1));

    modules.push({
      moduleId: mod4Def.id,
      moduleNumber: mod4Def.number,
      title: mod4Def.title,
      category: mod4Def.category,
      signal,
      independentSignals: {
        dragonPct: m4D,
        tigerPct: m4T,
        tiePct: m4E,
      },
      supportingEvidence: [
        `Decisive Alternation Rate = ${altRate.toFixed(2)}% vs Clustering Rate = ${clustRate.toFixed(2)}%.`,
        `Total distinct runs observed: ${patterns.runs.length} (${patterns.decisiveRunsCount} decisive runs).`,
        patterns.detectedStructures.length > 0
          ? `Latest structural formation: ${patterns.detectedStructures[0].name}.`
          : 'No extended structural anomalies detected.',
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod4Def.minSample,
        adequate: true,
        description: `${n} rounds across ${patterns.runs.length} runs`,
      },
      limitations: [
        'Cadence and streakiness describe past run clustering and can shift abruptly.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: 'Alternation Rate', value: `${altRate.toFixed(2)}%` },
        { label: 'Clustering Rate', value: `${clustRate.toFixed(2)}%` },
        { label: 'Decisive Runs', value: `${patterns.decisiveRunsCount}` },
        { label: 'Detected Motifs', value: `${patterns.detectedStructures.length}` },
      ],
    });
  }

  // MODULE 5: Sequence Analysis
  const mod5Def = MODULE_DEFINITIONS[4];
  if (n < mod5Def.minSample || sequences.totalTransitions < 7) {
    modules.push(
      buildInsufficientModule(
        mod5Def,
        `Requires at least ${mod5Def.minSample} rounds to populate First-Order Markov transition matrix.`
      )
    );
  } else {
    const lastOutcome = rounds[rounds.length - 1].result;
    const row = sequences.matrixByFrom[lastOutcome];
    const dCond = row.DRAGON.conditionalPct ?? 0;
    const tCond = row.TIGER.conditionalPct ?? 0;
    const eCond = row.TIE.conditionalPct ?? 0;

    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (row.DRAGON.fromTotal >= 3) {
      if (dCond - tCond >= 10) signal = 'DRAGON LEAN';
      else if (tCond - dCond >= 10) signal = 'TIGER LEAN';
      else if (eCond >= 20) signal = 'TIE ELEVATED';
    }

    const dq = classifySampleQuality(n, mod5Def.minSample);
    const strength = Number(
      Math.min(91, 32 + Math.min(35, Math.abs(dCond - tCond) * 0.5) + Math.min(24, n * 0.4)).toFixed(1)
    );

    const activeTail = sequences.activeTailMatches[0];

    let tailD5 = dCond, tailT5 = tCond, tailE5 = eCond;
    if (activeTail && activeTail.occurrences > 0) {
      const totFollow5 = activeTail.followedBy.DRAGON + activeTail.followedBy.TIGER + activeTail.followedBy.TIE;
      if (totFollow5 > 0) {
        tailD5 = (activeTail.followedBy.DRAGON / totFollow5) * 100;
        tailT5 = (activeTail.followedBy.TIGER / totFollow5) * 100;
        tailE5 = (activeTail.followedBy.TIE / totFollow5) * 100;
      }
    }
    const blD5 = dCond * 0.7 + tailD5 * 0.3;
    const blT5 = tCond * 0.7 + tailT5 * 0.3;
    const blE5 = eCond * 0.7 + tailE5 * 0.3;
    const sum5 = blD5 + blT5 + blE5 || 100;
    const m5D = Number(((blD5 / sum5) * 100).toFixed(1));
    const m5T = Number(((blT5 / sum5) * 100).toFixed(1));
    const m5E = Number((100 - m5D - m5T).toFixed(1));

    modules.push({
      moduleId: mod5Def.id,
      moduleNumber: mod5Def.number,
      title: mod5Def.title,
      category: mod5Def.category,
      signal,
      independentSignals: {
        dragonPct: m5D,
        tigerPct: m5T,
        tiePct: m5E,
      },
      supportingEvidence: [
        `Given latest outcome (${lastOutcome}), historical transitions (n=${row.DRAGON.fromTotal}): → Dragon ${dCond.toFixed(1)}%, → Tiger ${tCond.toFixed(1)}%, → Tie ${eCond.toFixed(1)}%.`,
        activeTail
          ? `Current ${activeTail.length}-round tail [${activeTail.patternKey}] occurred ${activeTail.occurrences}x historically.`
          : `Evaluated ${sequences.totalTransitions} state transitions.`,
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod5Def.minSample,
        adequate: true,
        description: `${sequences.totalTransitions} transitions evaluated`,
      },
      limitations: [
        'Historical transition probabilities summarize session sequence memory, not causal compulsion.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: `${lastOutcome} → DRAGON`, value: `${dCond.toFixed(1)}%` },
        { label: `${lastOutcome} → TIGER`, value: `${tCond.toFixed(1)}%` },
        { label: `${lastOutcome} → TIE`, value: `${eCond.toFixed(1)}%` },
        { label: 'Repeated N-Grams', value: `${sequences.repeatedSequences.length}` },
      ],
    });
  }

  // MODULE 6: Frequency/Streak Analysis
  const mod6Def = MODULE_DEFINITIONS[5];
  if (n < mod6Def.minSample) {
    modules.push(
      buildInsufficientModule(
        mod6Def,
        `Requires at least ${mod6Def.minSample} rounds to evaluate streak survival and run-length distributions.`
      )
    );
  } else {
    const curr = core.currentStreak;
    const meanD = patterns.meanDragonStreak ?? 0;
    const meanT = patterns.meanTigerStreak ?? 0;

    const sameOutcomeRuns = patterns.runs.filter((r) => r.outcome === curr.outcome);
    const runsAtLeastCurr = sameOutcomeRuns.filter((r) => r.length >= curr.count).length;
    const runsExceedingCurr = sameOutcomeRuns.filter((r) => r.length > curr.count).length;
    const empiricalContinuationPct =
      runsAtLeastCurr > 0
        ? Number(((runsExceedingCurr / runsAtLeastCurr) * 100).toFixed(1))
        : null;

    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (curr.outcome === 'DRAGON') {
      signal = (empiricalContinuationPct ?? 46) >= 50 ? 'DRAGON LEAN' : 'TIGER LEAN';
    } else if (curr.outcome === 'TIGER') {
      signal = (empiricalContinuationPct ?? 46) >= 50 ? 'TIGER LEAN' : 'DRAGON LEAN';
    }

    const dq = classifySampleQuality(n, mod6Def.minSample);
    const strength = Number(Math.min(88, 34 + Math.min(50, n * 0.8)).toFixed(1));

    let d6 = STANDARD_8_DECK_PROBS.DRAGON;
    let t6 = STANDARD_8_DECK_PROBS.TIGER;
    let e6 = STANDARD_8_DECK_PROBS.TIE;
    if (curr.outcome === 'DRAGON') {
      const survProb = empiricalContinuationPct !== null ? empiricalContinuationPct / 100 : 0.46;
      d6 = survProb * 0.85;
      t6 = (1 - survProb) * 0.85;
    } else if (curr.outcome === 'TIGER') {
      const survProb = empiricalContinuationPct !== null ? empiricalContinuationPct / 100 : 0.46;
      t6 = survProb * 0.85;
      d6 = (1 - survProb) * 0.85;
    }
    const sum6 = Math.max(0.12, d6) + Math.max(0.12, t6) + Math.max(0.04, e6);
    const m6D = Number(((Math.max(0.12, d6) / sum6) * 100).toFixed(1));
    const m6T = Number(((Math.max(0.12, t6) / sum6) * 100).toFixed(1));
    const m6E = Number((100 - m6D - m6T).toFixed(1));

    modules.push({
      moduleId: mod6Def.id,
      moduleNumber: mod6Def.number,
      title: mod6Def.title,
      category: mod6Def.category,
      signal,
      independentSignals: {
        dragonPct: m6D,
        tigerPct: m6T,
        tiePct: m6E,
      },
      supportingEvidence: [
        `Active streak: ${curr.label}. Longest streaks: Dragon ${core.longestDragonStreak}, Tiger ${core.longestTigerStreak}, Tie ${core.longestTieStreak}.`,
        `Mean run lengths: Dragon ${meanD.toFixed(2)}, Tiger ${meanT.toFixed(2)}.`,
        empiricalContinuationPct !== null
          ? `Empirical survival rate for streaks of length ${curr.count} is ${empiricalContinuationPct.toFixed(1)}%.`
          : 'Insufficient completed runs of current length for survival ratio.',
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod6Def.minSample,
        adequate: true,
        description: `${patterns.runs.length} streaks analyzed`,
      },
      limitations: [
        'Streak survival rates summarize past run duration, not forced reversals.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: 'Active Streak', value: curr.label },
        { label: 'Mean Dragon Run', value: `${meanD.toFixed(2)}` },
        { label: 'Mean Tiger Run', value: `${meanT.toFixed(2)}` },
        {
          label: 'Run Continuation',
          value: empiricalContinuationPct !== null ? `${empiricalContinuationPct.toFixed(1)}%` : 'N/A',
        },
      ],
    });
  }

  // MODULE 7: Randomness/Anomaly Analysis
  const mod7Def = MODULE_DEFINITIONS[6];
  if (n < mod7Def.minSample) {
    modules.push(
      buildInsufficientModule(
        mod7Def,
        `Requires at least ${mod7Def.minSample} rounds for Wald-Wolfowitz randomness testing.`
      )
    );
  } else {
    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (anomalies.anomalies.length > 0) {
      if (core.dragonPct - core.tigerPct >= 10) signal = 'DRAGON LEAN';
      else if (core.tigerPct - core.dragonPct >= 10) signal = 'TIGER LEAN';
      else if (core.tiePct >= 14) signal = 'TIE ELEVATED';
    }

    const dq = classifySampleQuality(n, mod7Def.minSample);
    const strength = Number(Math.min(94, 40 + Math.min(50, n * 0.7)).toFixed(1));

    let d7 = STANDARD_8_DECK_PROBS.DRAGON;
    let t7 = STANDARD_8_DECK_PROBS.TIGER;
    let e7 = STANDARD_8_DECK_PROBS.TIE;
    if (core.dragonPct > core.tigerPct + 8) {
      d7 += 0.05;
      t7 -= 0.05;
    } else if (core.tigerPct > core.dragonPct + 8) {
      t7 += 0.05;
      d7 -= 0.05;
    }
    if (core.tiePct >= 14) {
      e7 += 0.05;
    }
    const sum7 = Math.max(0.12, d7) + Math.max(0.12, t7) + Math.max(0.04, e7);
    const m7D = Number(((Math.max(0.12, d7) / sum7) * 100).toFixed(1));
    const m7T = Number(((Math.max(0.12, t7) / sum7) * 100).toFixed(1));
    const m7E = Number((100 - m7D - m7T).toFixed(1));

    modules.push({
      moduleId: mod7Def.id,
      moduleNumber: mod7Def.number,
      title: mod7Def.title,
      category: mod7Def.category,
      signal,
      independentSignals: {
        dragonPct: m7D,
        tigerPct: m7T,
        tiePct: m7E,
      },
      supportingEvidence: [
        anomalies.statusLabel,
        anomalies.summaryStatement,
        math.runsTestZScore !== null
          ? `Wald-Wolfowitz Runs Test Z = ${math.runsTestZScore.toFixed(3)} (p = ${(math.runsTestPValue ?? 1).toFixed(4)}).`
          : `Observed ${math.observedDecisiveRuns} decisive runs.`,
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod7Def.minSample,
        adequate: true,
        description: `${n} rounds audited at α = ${config.significanceAlpha}`,
      },
      limitations: [
        'Anomalies reflect low-probability sampling variance under a null model.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: 'Audit Status', value: anomalies.statusLabel },
        { label: 'Runs Test Z', value: math.runsTestZScore !== null ? `${math.runsTestZScore.toFixed(3)}` : 'N/A' },
        { label: 'Runs Test p-Val', value: math.runsTestPValue !== null ? `${math.runsTestPValue.toFixed(4)}` : 'N/A' },
        { label: 'Flagged Items', value: `${anomalies.anomalies.length}` },
      ],
    });
  }

  // MODULE 8: Simulation/Scenario Analysis
  const mod8Def = MODULE_DEFINITIONS[7];
  if (n < mod8Def.minSample) {
    modules.push(
      buildInsufficientModule(
        mod8Def,
        `Requires at least ${mod8Def.minSample} rounds to anchor scenario projections.`
      )
    );
  } else {
    const h = config.simulationHorizon;
    const expAddDragon = Number((h * (core.dragonCount / n)).toFixed(2));
    const expAddTiger = Number((h * (core.tigerCount / n)).toFixed(2));
    const expAddTie = Number((h * (core.tieCount / n)).toFixed(2));

    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (expAddDragon - expAddTiger >= 0.35) signal = 'DRAGON LEAN';
    else if (expAddTiger - expAddDragon >= 0.35) signal = 'TIGER LEAN';

    const dq = classifySampleQuality(n, mod8Def.minSample);
    const strength = Number(Math.min(89, 35 + Math.min(50, n * 0.75)).toFixed(1));

    const avgScenD = scenarios.reduce((acc, s) => acc + s.projectedDragonPct, 0) / (scenarios.length || 1);
    const avgScenT = scenarios.reduce((acc, s) => acc + s.projectedTigerPct, 0) / (scenarios.length || 1);
    const avgScenE = scenarios.reduce((acc, s) => acc + s.projectedTiePct, 0) / (scenarios.length || 1);
    const sum8 = avgScenD + avgScenT + avgScenE || 100;
    const m8D = Number(((avgScenD / sum8) * 100).toFixed(1));
    const m8T = Number(((avgScenT / sum8) * 100).toFixed(1));
    const m8E = Number((100 - m8D - m8T).toFixed(1));

    modules.push({
      moduleId: mod8Def.id,
      moduleNumber: mod8Def.number,
      title: mod8Def.title,
      category: mod8Def.category,
      signal,
      independentSignals: {
        dragonPct: m8D,
        tigerPct: m8T,
        tiePct: m8E,
      },
      supportingEvidence: [
        `Evaluated ${scenarios.length} scenario trajectories across +${h} round horizon.`,
        `Expected +${h} round yield: Dragon +${expAddDragon}, Tiger +${expAddTiger}, Tie +${expAddTie}.`,
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod8Def.minSample,
        adequate: true,
        description: `${n} base rounds + ${h} horizon steps`,
      },
      limitations: [
        'Scenario models test mathematical sensitivity, not deterministic outcomes.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Analytical Strength (${dq} Sample)`,
      metrics: [
        { label: 'Horizon Steps', value: `+${h} Rounds` },
        { label: 'Empirical E[D]', value: `+${expAddDragon}` },
        { label: 'Empirical E[T]', value: `+${expAddTiger}` },
        { label: 'Empirical E[Tie]', value: `+${expAddTie}` },
      ],
    });
  }

  // MODULE 9: Contradiction Checking
  const mod9Def = MODULE_DEFINITIONS[8];
  const contradictions: ContradictionPair[] = [];
  for (let i = 0; i < modules.length; i++) {
    for (let j = i + 1; j < modules.length; j++) {
      const mA = modules[i];
      const mB = modules[j];
      if (
        (mA.signal === 'DRAGON LEAN' && mB.signal === 'TIGER LEAN') ||
        (mA.signal === 'TIGER LEAN' && mB.signal === 'DRAGON LEAN')
      ) {
        contradictions.push({
          moduleA: mA.title,
          signalA: mA.signal,
          moduleB: mB.title,
          signalB: mB.signal,
          explanation: `${mA.title} signals ${mA.signal} while ${mB.title} signals ${mB.signal} due to differing analytical horizons (macro frequency vs local transition cadence).`,
        });
      }
    }
  }

  if (n < mod9Def.minSample) {
    modules.push(
      buildInsufficientModule(
        mod9Def,
        `Requires at least ${mod9Def.minSample} rounds for cross-module contradiction auditing.`
      )
    );
  } else {
    const activeUpstream = modules.filter((m) => m.signal !== 'INSUFFICIENT DATA');
    const dVotes = activeUpstream.filter((m) => m.signal === 'DRAGON LEAN').length;
    const tVotes = activeUpstream.filter((m) => m.signal === 'TIGER LEAN').length;
    const eVotes = activeUpstream.filter((m) => m.signal === 'TIE ELEVATED').length;
    const nVotes = activeUpstream.filter((m) => m.signal === 'NEUTRAL / BALANCED').length;

    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (contradictions.length === 0) {
      if (dVotes > tVotes && dVotes >= 2) signal = 'DRAGON LEAN';
      else if (tVotes > dVotes && tVotes >= 2) signal = 'TIGER LEAN';
    } else if (Math.abs(dVotes - tVotes) >= 3) {
      signal = dVotes > tVotes ? 'DRAGON LEAN' : 'TIGER LEAN';
    }

    const dq = classifySampleQuality(n, mod9Def.minSample);
    const consensusRatio =
      activeUpstream.length > 0
        ? Math.max(dVotes, tVotes, nVotes, eVotes) / activeUpstream.length
        : 0.5;
    const strength = Number((consensusRatio * 100).toFixed(1));

    const activeUpstreamFor9 = modules.filter((m) => m.signal !== 'INSUFFICIENT DATA');
    let sumUpD = 0, sumUpT = 0, sumUpE = 0;
    if (activeUpstreamFor9.length > 0) {
      for (const m of activeUpstreamFor9) {
        sumUpD += m.independentSignals.dragonPct;
        sumUpT += m.independentSignals.tigerPct;
        sumUpE += m.independentSignals.tiePct;
      }
    } else {
      sumUpD = 46.3; sumUpT = 46.3; sumUpE = 7.4;
    }
    const tot9 = sumUpD + sumUpT + sumUpE || 100;
    const m9D = Number(((sumUpD / tot9) * 100).toFixed(1));
    const m9T = Number(((sumUpT / tot9) * 100).toFixed(1));
    const m9E = Number((100 - m9D - m9T).toFixed(1));

    modules.push({
      moduleId: mod9Def.id,
      moduleNumber: mod9Def.number,
      title: mod9Def.title,
      category: mod9Def.category,
      signal,
      independentSignals: {
        dragonPct: m9D,
        tigerPct: m9T,
        tiePct: m9E,
      },
      supportingEvidence: [
        `Cross-audited ${activeUpstream.length} active analytical modules: ${dVotes} Dragon, ${tVotes} Tiger, ${eVotes} Tie, ${nVotes} Neutral.`,
        contradictions.length > 0
          ? `Detected ${contradictions.length} inter-module directional conflict(s). Primary: ${contradictions[0].explanation}`
          : 'Zero directional contradictions detected across active modules.',
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod9Def.minSample,
        adequate: true,
        description: `${activeUpstream.length} modules cross-checked`,
      },
      limitations: [
        'Module consensus reflects mathematical alignment across indicators, not certainty.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Consensus Alignment`,
      metrics: [
        { label: 'Dragon Votes', value: `${dVotes}` },
        { label: 'Tiger Votes', value: `${tVotes}` },
        { label: 'Neutral Votes', value: `${nVotes}` },
        { label: 'Conflicts Found', value: `${contradictions.length}` },
      ],
    });
  }

  // MODULE 10: Performance/Learning Analysis
  const mod10Def = MODULE_DEFINITIONS[9];
  if (n < mod10Def.minSample || learning.totalEvaluatedRounds < 1) {
    modules.push(
      buildInsufficientModule(
        mod10Def,
        `Requires at least ${mod10Def.minSample} rounds and recorded sequential observations to evaluate calibration.`
      )
    );
  } else {
    const perfList = Object.values(learning.modulePerformance).filter(
      (p) => p.evaluatedRounds > 0 && p.alignmentRatePct !== null
    );
    perfList.sort((a, b) => (b.alignmentRatePct ?? 0) - (a.alignmentRatePct ?? 0));

    const bestMod = perfList[0];
    const alignedTotal = learning.evaluationLog.filter((e) => e.wasAligned === true).length;
    const directionalTotal = learning.evaluationLog.filter((e) => e.wasAligned !== null).length;
    const overallHitRate =
      directionalTotal > 0 ? Number(((alignedTotal / directionalTotal) * 100).toFixed(1)) : null;

    let signal: SignalDirection = 'NEUTRAL / BALANCED';
    if (bestMod) {
      const matchingUpstream = modules.find((m) => m.moduleId === bestMod.moduleId);
      if (matchingUpstream && matchingUpstream.signal !== 'INSUFFICIENT DATA') {
        signal = matchingUpstream.signal;
      }
    }

    const dq = classifySampleQuality(n, mod10Def.minSample);
    const strength = overallHitRate ?? 50;

    let m10D = 46.3, m10T = 46.3, m10E = 7.4;
    if (bestMod) {
      const matchMod = modules.find((m) => m.moduleId === bestMod.moduleId);
      if (matchMod) {
        m10D = matchMod.independentSignals.dragonPct;
        m10T = matchMod.independentSignals.tigerPct;
        m10E = matchMod.independentSignals.tiePct;
      }
    } else if (modules.length > 0) {
      const activeUp = modules.filter((m) => m.signal !== 'INSUFFICIENT DATA');
      if (activeUp.length > 0) {
        m10D = Number((activeUp.reduce((a, b) => a + b.independentSignals.dragonPct, 0) / activeUp.length).toFixed(1));
        m10T = Number((activeUp.reduce((a, b) => a + b.independentSignals.tigerPct, 0) / activeUp.length).toFixed(1));
        m10E = Number((100 - m10D - m10T).toFixed(1));
      }
    }

    modules.push({
      moduleId: mod10Def.id,
      moduleNumber: mod10Def.number,
      title: mod10Def.title,
      category: mod10Def.category,
      signal,
      independentSignals: {
        dragonPct: m10D,
        tigerPct: m10T,
        tiePct: m10E,
      },
      supportingEvidence: [
        `Evaluated ${learning.totalEvaluatedRounds} sequential round transitions against prior module signals.`,
        overallHitRate !== null
          ? `Directional alignment rate: ${overallHitRate.toFixed(1)}% (${alignedTotal}/${directionalTotal} calls).`
          : 'Prior observations were in Neutral/Balanced state.',
        bestMod
          ? `Leading calibrated module: ${bestMod.moduleName} (${(bestMod.alignmentRatePct ?? 0).toFixed(1)}%).`
          : 'Calibrating module weights.',
      ],
      dataQuality: dq,
      sampleSize: {
        current: n,
        minimumRequired: mod10Def.minSample,
        adequate: true,
        description: `${learning.totalEvaluatedRounds} learning steps`,
      },
      limitations: [
        'Calibration tracks historical alignment and cannot overcome independent trial variance.',
      ],
      confidenceStrength: strength,
      confidenceLabel: `${strength.toFixed(1)}% Calibration Score`,
      metrics: [
        { label: 'Evaluated Steps', value: `${learning.totalEvaluatedRounds}` },
        {
          label: 'Directional Alignment',
          value: overallHitRate !== null ? `${overallHitRate.toFixed(1)}%` : 'Neutral Only',
        },
        {
          label: 'Lead Module',
          value: bestMod ? bestMod.moduleName.replace(' Analysis', '') : 'Calibrating',
        },
        {
          label: 'Lead Accuracy',
          value: bestMod && bestMod.alignmentRatePct !== null ? `${bestMod.alignmentRatePct.toFixed(1)}%` : 'N/A',
        },
      ],
    });
  }

  // DATA QUALITY REPORT
  let missingSequenceGaps = 0;
  let invalidValuesCount = 0;
  let timestampOutOfOrderCount = 0;

  for (let i = 0; i < rounds.length; i++) {
    const r = rounds[i];
    if (r.result !== 'DRAGON' && r.result !== 'TIGER' && r.result !== 'TIE') {
      invalidValuesCount++;
    }
    if (i > 0) {
      if (r.roundNumber !== rounds[i - 1].roundNumber + 1) {
        missingSequenceGaps++;
      }
      const tPrev = Date.parse(rounds[i - 1].timestamp);
      const tCurr = Date.parse(r.timestamp);
      if (!Number.isNaN(tPrev) && !Number.isNaN(tCurr) && tCurr < tPrev) {
        timestampOutOfOrderCount++;
      }
    }
  }

  let overallQuality: DataQualityLevel = 'INSUFFICIENT';
  if (n >= 50 && invalidValuesCount === 0 && missingSequenceGaps === 0) {
    overallQuality = 'HIGH';
  } else if (n >= 20 && invalidValuesCount === 0) {
    overallQuality = 'MODERATE';
  } else if (n >= 5) {
    overallQuality = 'LOW';
  }

  const rawScore =
    Math.min(70, Math.round((n / 50) * 70)) +
    (invalidValuesCount === 0 ? 15 : 0) +
    (missingSequenceGaps === 0 ? 10 : 0) +
    (contradictions.length <= 2 ? 5 : 0);

  const qualityScore = n === 0 ? 0 : Math.max(10, Math.min(100, rawScore));

  const notes: string[] = [];
  if (n === 0) {
    notes.push('Session contains 0 recorded rounds. Record or import data to initialize calculations.');
  } else if (n < 10) {
    notes.push(`Low sample size (${n} rounds). Higher-order modules require 10+ rounds.`);
  } else if (n < 25) {
    notes.push(`Moderate sample size (${n} rounds). Rolling 25/50/100 windows await further rounds.`);
  } else {
    notes.push(`Strong sample size (${n} rounds) supporting multi-window statistical evaluation.`);
  }

  if (contradictions.length > 0) {
    notes.push(`${contradictions.length} inter-module signal conflict(s) flagged by Contradiction Checking.`);
  }

  const dataQuality: DataQualityReport = {
    overallQuality,
    qualityScore,
    totalRounds: n,
    validRounds: n - invalidValuesCount,
    missingSequenceGaps,
    invalidValuesCount,
    timestampOutOfOrderCount,
    sampleAdequacyLabel:
      n === 0
        ? 'No Data Recorded (0 rounds)'
        : n < 10
        ? `Preliminary Sample (${n} rounds)`
        : n < 25
        ? `Developing Sample (${n} rounds)`
        : n < 50
        ? `Adequate Analytical Sample (${n} rounds)`
        : `High-Confidence Sample (${n} rounds)`,
    conflictingModulesCount: contradictions.length,
    notes,
  };

  return {
    modules,
    contradictions,
    dataQuality,
  };
}

/**
 * COMPUTES NEXT ROUND STATISTICAL ANALYSIS
 * Integrates:
 * - Empirical frequencies
 * - Recent-window statistics (Rolling 5 and 10 rounds)
 * - Transition probabilities (Markov from latest round)
 * - Streak and sequence analysis (empirical continuation rate)
 * - Randomness / anomaly checks (Wald-Wolfowitz and binomial Z-score)
 * - Module agreement / disagreement consensus
 *
 * CRITICAL REQUIREMENTS:
 * - Never claims 100% or absolute certainty
 * - Emits normalized ensemble allocations; these are not calibrated event probabilities
 * - Shows limited evidence notice when sample is small
 * - Details module agreement and conflicts explicitly
 */
export function computeNextRoundAnalysis(
  rounds: RoundRecord[],
  core: CoreStatistics,
  rolling: RollingWindowStat[],
  sequences: SequenceAnalysisDetail,
  patterns: PatternAnalysisDetail,
  math: MathematicalAnalysisDetail,
  anomalies: AnomalyAnalysisDetail,
  modules: AnalyticalModuleOutput[],
  contradictions: ContradictionPair[]
): NextRoundAnalysis {
  const n = core.totalRounds;
  const disclaimer = 'Uncalibrated statistical model allocation only — not a calibrated event probability or guaranteed outcome.';

  // If session is completely empty or has under 3 rounds
  if (n < 3) {
    const defaultSignals = {
      dragonPct: 46.3,
      tigerPct: 46.3,
      tiePct: 7.4,
    };
    return {
      dragonSignalPct: 46.3,
      tigerSignalPct: 46.3,
      tieSignalPct: 7.4,
      leadingSignal: 'INSUFFICIENT DATA',
      leadingSignalColor: 'slate',
      confidenceScore: 0,
      confidenceLabel: 'INSUFFICIENT DATA (Insufficient Evidence)',
      roundsAnalyzed: n,
      isEvidenceLimited: true,
      evidenceLimitationNote:
        n === 0
          ? 'No rounds recorded. Statistical signals require recorded session data to compute.'
          : `Evidence is limited: Only ${n} round(s) recorded. Minimum 3–5 rounds required for preliminary empirical modeling.`,
      isConflicted: false,
      conflictPenaltyApplied: 0,
      mainFactors: [
        'Sample size below minimum calculation threshold.',
        'Defaulting to 8-deck shoe theoretical baseline (Dragon 46.27%, Tiger 46.27%, Tie 7.47%).',
        'Record rounds in session to generate empirical and transition signals.',
      ],
      moduleAgreement: {
        agreeingCount: 0,
        disagreeingCount: 0,
        neutralCount: 0,
        insufficientCount: 10,
        consensusRatePct: 0,
        consensusLevel: 'INSUFFICIENT DATA',
        summary: 'All 10 analytical modules in Insufficient Data state awaiting recorded rounds.',
      },
      moduleSignalsSummary: modules.map((m) => ({
        moduleId: m.moduleId,
        moduleNumber: m.moduleNumber,
        moduleTitle: m.title,
        signal: m.signal,
        signals: m.independentSignals || defaultSignals,
        status: 'INSUFFICIENT' as const,
      })),
      disclaimer,
    };
  }

  // Active modules
  const activeModules = modules.filter((m) => m.signal !== 'INSUFFICIENT DATA');
  const insufficientCount = modules.length - activeModules.length;
  const dVotes = activeModules.filter((m) => m.signal === 'DRAGON LEAN').length;
  const tVotes = activeModules.filter((m) => m.signal === 'TIGER LEAN').length;
  const eVotes = activeModules.filter((m) => m.signal === 'TIE ELEVATED').length;
  const nVotes = activeModules.filter((m) => m.signal === 'NEUTRAL / BALANCED').length;

  // Master Module Weighted Aggregation
  const moduleWeights: Record<string, number> = {
    MOD_01_PROBABILITY: 1.25,
    MOD_02_STATISTICAL: 1.10,
    MOD_03_MATHEMATICAL: 1.05,
    MOD_04_PATTERN: 1.15,
    MOD_05_SEQUENCE: 1.30,
    MOD_06_STREAK: 1.05,
    MOD_07_ANOMALY: 0.95,
    MOD_08_SIMULATION: 0.85,
    MOD_09_CONTRADICTION: 1.00,
    MOD_10_LEARNING: 1.00,
  };

  let weightedD = 0;
  let weightedT = 0;
  let weightedE = 0;
  let totalWeight = 0;

  for (const m of activeModules) {
    const w = moduleWeights[m.moduleId] ?? 1.0;
    weightedD += m.independentSignals.dragonPct * w;
    weightedT += m.independentSignals.tigerPct * w;
    weightedE += m.independentSignals.tiePct * w;
    totalWeight += w;
  }

  // Regularize with 8-deck baseline if active modules are few
  if (totalWeight === 0 || activeModules.length < 3) {
    const regWeight = Math.max(1, 4 - activeModules.length);
    weightedD += STANDARD_8_DECK_PROBS.DRAGON * 100 * regWeight;
    weightedT += STANDARD_8_DECK_PROBS.TIGER * 100 * regWeight;
    weightedE += STANDARD_8_DECK_PROBS.TIE * 100 * regWeight;
    totalWeight += regWeight;
  }

  let rawD = weightedD / totalWeight;
  let rawT = weightedT / totalWeight;
  let rawE = weightedE / totalWeight;

  // Enforce boundary constraints: Never display 100% or absolute certainty
  rawD = Math.max(16.0, Math.min(73.5, rawD));
  rawT = Math.max(16.0, Math.min(73.5, rawT));
  rawE = Math.max(4.5, Math.min(28.0, rawE));

  const totalSum = rawD + rawT + rawE;
  let normD = Number(((rawD / totalSum) * 100).toFixed(1));
  let normT = Number(((rawT / totalSum) * 100).toFixed(1));
  let normE = Number((100 - normD - normT).toFixed(1));

  // Determine Leading Signal
  let leadingSignal: NextRoundAnalysis['leadingSignal'] = 'BALANCED / NEUTRAL';
  let leadingSignalColor: NextRoundAnalysis['leadingSignalColor'] = 'slate';

  const diffDT = normD - normT;
  if (normE >= 16.0 && normE > normD && normE > normT) {
    leadingSignal = 'TIE ELEVATED';
    leadingSignalColor = 'emerald';
  } else if (diffDT >= 3.0) {
    leadingSignal = 'DRAGON LEAN';
    leadingSignalColor = 'blue';
  } else if (diffDT <= -3.0) {
    leadingSignal = 'TIGER LEAN';
    leadingSignalColor = 'amber';
  }

  // Evaluate Inter-Module Agreement and Conflict
  const isDirectOpposed = dVotes >= 1 && tVotes >= 1;
  const isStrongDisagreement =
    (dVotes >= 2 && tVotes >= 2) ||
    (isDirectOpposed && activeModules.length <= 4) ||
    contradictions.length >= 2;

  const isConflicted = isDirectOpposed || contradictions.length > 0;
  let conflictPenaltyApplied = 0;
  if (isStrongDisagreement) {
    conflictPenaltyApplied = 35;
  } else if (isConflicted) {
    conflictPenaltyApplied = 20;
  }

  // Count aligned vs opposing modules
  const agreeingCount =
    leadingSignal === 'DRAGON LEAN'
      ? dVotes
      : leadingSignal === 'TIGER LEAN'
      ? tVotes
      : leadingSignal === 'TIE ELEVATED'
      ? eVotes
      : nVotes;

  const disagreeingCount =
    leadingSignal === 'DRAGON LEAN'
      ? tVotes + eVotes
      : leadingSignal === 'TIGER LEAN'
      ? dVotes + eVotes
      : leadingSignal === 'TIE ELEVATED'
      ? dVotes + tVotes
      : dVotes + tVotes;

  const consensusRatePct =
    activeModules.length > 0 ? Number(((agreeingCount / activeModules.length) * 100).toFixed(1)) : 0;

  let consensusLevel: NextRoundAnalysis['moduleAgreement']['consensusLevel'] = 'MODERATE CONSENSUS';
  if (activeModules.length < 3 || n < 5) {
    consensusLevel = 'INSUFFICIENT DATA';
  } else if (isConflicted) {
    consensusLevel = 'SPLIT / CONFLICTED';
  } else if (consensusRatePct >= 70) {
    consensusLevel = 'HIGH CONSENSUS';
  }

  // Confidence Score calculation
  const isEvidenceLimited = n < 8;
  const sampleAdequacy = Math.min(1, n / 40);
  const marginSpread = Math.min(15, Math.abs(normD - normT) * 0.8);
  const agreementBonus = (consensusRatePct / 100) * 25;

  let baseConf = 20 + sampleAdequacy * 35 + agreementBonus + marginSpread;

  // Limited evidence discount
  if (isEvidenceLimited) {
    baseConf *= 0.65;
    baseConf = Math.min(38, baseConf);
  }

  // Conflict penalty discount
  if (isConflicted && conflictPenaltyApplied > 0) {
    baseConf *= (1 - conflictPenaltyApplied / 100);
  }

  // Hard ceiling: NEVER claim 100% or absolute certainty
  const confidenceScore = Number(Math.min(85.0, Math.max(15.0, baseConf)).toFixed(1));

  let confidenceLabel = `${confidenceScore}% Analytical Strength (not calibrated probability)`;
  if (isEvidenceLimited) {
    confidenceLabel = `${confidenceScore}% Analytical Strength (limited sample; not calibrated probability)`;
  } else if (isConflicted) {
    confidenceLabel = `${confidenceScore}% Analytical Strength (conflicted evidence; not calibrated probability)`;
  }

  const evidenceLimitationNote = isEvidenceLimited
    ? `Evidence is limited: Analysis based on ${n} rounds. Minimum 8–15 rounds recommended for full Markov and runs calibration.`
    : `Robust sample: ${n} rounds analyzed across 10 independent analytical modules.`;

  // Explanatory Factors
  const mainFactors: string[] = [];
  mainFactors.push(
    `Empirical Frequency: Dragon ${core.dragonPct.toFixed(1)}% vs Tiger ${core.tigerPct.toFixed(1)}% across ${n} recorded rounds (Ratio ${core.dragonTigerRatio.split(' ')[0]}:1).`
  );

  const roll5 = rolling.find((r) => r.windowSize === 5);
  if (roll5 && roll5.isSufficient) {
    mainFactors.push(
      `Recent 5-Round Momentum: Dragon ${roll5.dragonPct}%, Tiger ${roll5.tigerPct}%, Tie ${roll5.tiePct}%.`
    );
  }

  const lastOutcome = rounds[rounds.length - 1].result;
  const transRow = sequences.matrixByFrom[lastOutcome];
  if (transRow && transRow.DRAGON.fromTotal > 0) {
    const dCond = transRow.DRAGON.conditionalPct ?? 0;
    const tCond = transRow.TIGER.conditionalPct ?? 0;
    const eCond = transRow.TIE.conditionalPct ?? 0;
    mainFactors.push(
      `Markov Transition: Following latest ${lastOutcome}, historical sequence transitioned to Dragon ${dCond}%, Tiger ${tCond}%, Tie ${eCond}%.`
    );
  }

  if (patterns.alternationRatePct !== null) {
    mainFactors.push(
      `Streak Cadence: Alternation rate ${patterns.alternationRatePct.toFixed(1)}%, current streak: ${core.currentStreak.label}.`
    );
  }

  if (math.runsTestZScore !== null) {
    mainFactors.push(
      `Randomness Audit: Wald-Wolfowitz Runs Z = ${math.runsTestZScore.toFixed(2)} (${anomalies.statusLabel}).`
    );
  }

  if (isConflicted) {
    mainFactors.push(
      `Conflict Audit: Directional divergence detected across modules (${dVotes} Dragon vs ${tVotes} Tiger). Signal strength penalized by ${conflictPenaltyApplied}%.`
    );
  }

  // Summary and conflicting details
  const conflictingDetails: string[] = [];
  if (contradictions.length > 0) {
    contradictions.slice(0, 4).forEach((c) => {
      conflictingDetails.push(`${c.moduleA} (${c.signalA}) vs. ${c.moduleB} (${c.signalB})`);
    });
  } else if (isDirectOpposed) {
    conflictingDetails.push(
      `${dVotes} module(s) lean Dragon while ${tVotes} module(s) lean Tiger.`
    );
  }

  let agreementSummary = `${agreeingCount} of ${activeModules.length} active analytical modules align with ${leadingSignal}.`;
  if (isConflicted) {
    agreementSummary += ` Inter-module conflict detected (${disagreeingCount} divergent).`;
  }

  const moduleSignalsSummary = modules.map((m) => {
    let status: 'AGREE' | 'DISAGREE' | 'NEUTRAL' | 'INSUFFICIENT' = 'NEUTRAL';
    if (m.signal === 'INSUFFICIENT DATA') {
      status = 'INSUFFICIENT';
    } else if (
      (leadingSignal === 'DRAGON LEAN' && m.signal === 'DRAGON LEAN') ||
      (leadingSignal === 'TIGER LEAN' && m.signal === 'TIGER LEAN') ||
      (leadingSignal === 'TIE ELEVATED' && m.signal === 'TIE ELEVATED') ||
      (leadingSignal === 'BALANCED / NEUTRAL' && m.signal === 'NEUTRAL / BALANCED')
    ) {
      status = 'AGREE';
    } else if (
      (leadingSignal === 'DRAGON LEAN' && m.signal === 'TIGER LEAN') ||
      (leadingSignal === 'TIGER LEAN' && m.signal === 'DRAGON LEAN')
    ) {
      status = 'DISAGREE';
    } else {
      status = 'NEUTRAL';
    }
    return {
      moduleId: m.moduleId,
      moduleNumber: m.moduleNumber,
      moduleTitle: m.title,
      signal: m.signal,
      signals: m.independentSignals,
      status,
    };
  });

  return {
    dragonSignalPct: normD,
    tigerSignalPct: normT,
    tieSignalPct: normE,
    leadingSignal,
    leadingSignalColor,
    confidenceScore,
    confidenceLabel,
    roundsAnalyzed: n,
    isEvidenceLimited,
    evidenceLimitationNote,
    isConflicted,
    conflictPenaltyApplied,
    mainFactors,
    moduleAgreement: {
      agreeingCount,
      disagreeingCount,
      neutralCount: nVotes,
      insufficientCount,
      consensusRatePct,
      consensusLevel,
      summary: agreementSummary,
      conflictingDetails: conflictingDetails.length > 0 ? conflictingDetails : undefined,
    },
    moduleSignalsSummary,
    disclaimer,
  };
}

export function analyzeSession(session: SessionData): FullAnalysisReport {
  const rounds = session.rounds || [];
  const config = session.analysisConfig || DEFAULT_ANALYSIS_CONFIG;
  const learning = session.learningState || createInitialLearningState();

  const core = computeCoreStatistics(rounds);
  const rolling = computeRollingStatistics(rounds, core, config.rollingWindows);
  const sequences = computeSequenceAnalysis(rounds);
  const patterns = computePatternAnalysis(rounds);
  const mathematics = computeMathematicalAnalysis(rounds, core, sequences, patterns);
  const anomalies = computeAnomalyAnalysis(
    rounds,
    core,
    sequences,
    mathematics,
    config.significanceAlpha
  );
  const scenarios = computeScenarioProjections(core, config.simulationHorizon);
  const { modules, contradictions, dataQuality } = computeTenAnalyticalModules(
    rounds,
    core,
    rolling,
    sequences,
    patterns,
    mathematics,
    anomalies,
    scenarios,
    learning,
    config
  );

  const nextRound = computeNextRoundAnalysis(
    rounds,
    core,
    rolling,
    sequences,
    patterns,
    mathematics,
    anomalies,
    modules,
    contradictions
  );

  return {
    sessionId: session.sessionId,
    computedAt: new Date().toISOString(),
    core,
    rolling,
    sequences,
    patterns,
    mathematics,
    anomalies,
    scenarios,
    contradictions,
    dataQuality,
    modules,
    nextRound,
  };
}

export function computeMulticlassBrierScore(
  probabilities: ModuleSignals,
  actualOutcome: Outcome
): number | null {
  const values = [probabilities.dragonPct, probabilities.tigerPct, probabilities.tiePct];
  if (values.some((value) => !Number.isFinite(value) || value < 0)) return null;
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(total) || total <= 0) return null;

  const [dragon, tiger, tie] = values.map((value) => value / total);
  const targetDragon = actualOutcome === 'DRAGON' ? 1 : 0;
  const targetTiger = actualOutcome === 'TIGER' ? 1 : 0;
  const targetTie = actualOutcome === 'TIE' ? 1 : 0;
  const score = (
    (dragon - targetDragon) ** 2 +
    (tiger - targetTiger) ** 2 +
    (tie - targetTie) ** 2
  ) / 2;
  return Number(score.toFixed(6));
}

export function evaluateAndAppendRound(
  session: SessionData,
  newOutcome: Outcome,
  customTimestamp?: string,
  meta?: {
    source?: 'OBSERVED' | 'MANUAL';
    recognitionStatus?: 'CONFIRMED' | 'INSUFFICIENT_DATA' | 'MANUAL_ENTRY';
    confidenceScore?: number;
    dragonCard?: string;
    tigerCard?: string;
  }
): SessionData {
  const priorReport = analyzeSession(session);
  const moduleSignalsAtEntry: Record<string, SignalDirection> = {};
  const moduleProbabilityAllocationsAtEntry: Record<string, ModuleSignals> = {};
  for (const m of priorReport.modules) {
    moduleSignalsAtEntry[m.moduleId] = m.signal;
    moduleProbabilityAllocationsAtEntry[m.moduleId] = { ...m.independentSignals };
  }

  const mod9 = priorReport.modules.find((m) => m.moduleNumber === 9);
  const mod1 = priorReport.modules.find((m) => m.moduleNumber === 1);
  const observedCompositeSignal: SignalDirection =
    mod9 && mod9.signal !== 'INSUFFICIENT DATA'
      ? mod9.signal
      : mod1
      ? mod1.signal
      : 'INSUFFICIENT DATA';

  const nextRoundNumber = session.rounds.length + 1;
  const timestamp = customTimestamp || new Date().toISOString();

  const newRound: RoundRecord = {
    id: `${session.sessionId}-R${nextRoundNumber}-${Date.now()}`,
    sessionId: session.sessionId,
    roundNumber: nextRoundNumber,
    result: newOutcome,
    timestamp,
    observedCompositeSignal,
    moduleSignalsAtEntry,
    moduleProbabilityAllocationsAtEntry,
    compositeProbabilityAllocationAtEntry: {
      dragonPct: priorReport.nextRound.dragonSignalPct,
      tigerPct: priorReport.nextRound.tigerSignalPct,
      tiePct: priorReport.nextRound.tieSignalPct,
    },
    source: meta?.source || 'MANUAL',
    recognitionStatus: meta?.recognitionStatus || 'MANUAL_ENTRY',
    confidenceScore: meta?.confidenceScore,
    ...(meta?.dragonCard ? { dragonCard: meta.dragonCard } : {}),
    ...(meta?.tigerCard ? { tigerCard: meta.tigerCard } : {}),
  };

  const updatedRounds = [...session.rounds, newRound];
  const updatedLearning = recomputeLearningState(updatedRounds);
  const postReport = analyzeSession({
    ...session,
    rounds: updatedRounds,
    learningState: updatedLearning,
  });

  let activeRegime: ObservationState['activeRegime'] = 'INSUFFICIENT_DATA';
  if (updatedRounds.length >= 6) {
    if (postReport.core.tiePct >= 15) {
      activeRegime = 'TIE_SURGE';
    } else if ((postReport.patterns.clusteringRatePct ?? 50) >= 58) {
      activeRegime = 'STREAK_CLUSTERING';
    } else if ((postReport.patterns.alternationRatePct ?? 50) >= 58) {
      activeRegime = 'HIGH_ALTERNATION';
    } else {
      activeRegime = 'BALANCED_DISPERSION';
    }
  }

  const updatedObservation: ObservationState = {
    ...session.observationState,
    lastObservedRound: nextRoundNumber,
    activeRegime,
    flaggedAnomaliesCount: postReport.anomalies.anomalies.length,
  };

  return {
    ...session,
    updatedAt: timestamp,
    rounds: updatedRounds,
    learningState: updatedLearning,
    observationState: updatedObservation,
  };
}

export function recomputeLearningState(rounds: RoundRecord[]): LearningState {
  const state = createInitialLearningState();

  for (const r of rounds) {
    if (
      !r.moduleSignalsAtEntry &&
      !r.moduleProbabilityAllocationsAtEntry &&
      !r.compositeProbabilityAllocationAtEntry
    ) continue;

    let anyEvaluatedInRound = false;
    const compositeBrier = r.compositeProbabilityAllocationAtEntry
      ? computeMulticlassBrierScore(r.compositeProbabilityAllocationAtEntry, r.result)
      : null;
    if (compositeBrier !== null) {
      state.compositeBrierEvaluatedRounds++;
      const previous = state.compositeBrierScore ?? 0;
      state.compositeBrierScore = Number(
        ((previous * (state.compositeBrierEvaluatedRounds - 1) + compositeBrier) /
          state.compositeBrierEvaluatedRounds).toFixed(6)
      );
      anyEvaluatedInRound = true;
    }

    for (const modDef of MODULE_DEFINITIONS) {
      const rec = state.modulePerformance[modDef.id];
      const sig = r.moduleSignalsAtEntry?.[modDef.id];
      const allocation = r.moduleProbabilityAllocationsAtEntry?.[modDef.id];
      // An insufficient module has not issued an allocation and must not be
      // scored against a placeholder baseline.
      const brier = sig && sig !== 'INSUFFICIENT DATA' && allocation
        ? computeMulticlassBrierScore(allocation, r.result)
        : null;
      if (brier !== null) {
        rec.brierEvaluatedRounds++;
        const previousBrier = rec.brierScore ?? 0;
        rec.brierScore = Number(
          ((previousBrier * (rec.brierEvaluatedRounds - 1) + brier) /
            rec.brierEvaluatedRounds).toFixed(6)
        );
        anyEvaluatedInRound = true;
      }

      if (!sig || sig === 'INSUFFICIENT DATA' || sig === 'NEUTRAL / BALANCED') {
        continue;
      }
      anyEvaluatedInRound = true;
      rec.evaluatedRounds++;

      const isAligned =
        (sig === 'DRAGON LEAN' && r.result === 'DRAGON') ||
        (sig === 'TIGER LEAN' && r.result === 'TIGER') ||
        (sig === 'TIE ELEVATED' && r.result === 'TIE');

      if (isAligned) {
        rec.alignedCount++;
      } else {
        rec.contraryCount++;
      }
      rec.alignmentRatePct = Number(((rec.alignedCount / rec.evaluatedRounds) * 100).toFixed(1));
    }

    if (r.observedCompositeSignal && r.observedCompositeSignal !== 'INSUFFICIENT DATA') {
      anyEvaluatedInRound = true;
      let wasAligned: boolean | null = null;
      if (r.observedCompositeSignal === 'DRAGON LEAN') {
        wasAligned = r.result === 'DRAGON';
      } else if (r.observedCompositeSignal === 'TIGER LEAN') {
        wasAligned = r.result === 'TIGER';
      } else if (r.observedCompositeSignal === 'TIE ELEVATED') {
        wasAligned = r.result === 'TIE';
      }
      state.evaluationLog.push({
        roundNumber: r.roundNumber,
        timestamp: r.timestamp,
        priorSignal: r.observedCompositeSignal,
        actualOutcome: r.result,
        wasAligned,
      });
    }

    if (anyEvaluatedInRound) {
      state.totalEvaluatedRounds++;
    }
  }

  return state;
}

export function validateAndParseImportPayload(
  rawText: string,
  format: 'JSON' | 'CSV' | 'AUTO'
): {
  valid: boolean;
  error?: string;
  parsedRounds: Array<{ result: Outcome; timestamp?: string }>;
  sessionName?: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { valid: false, error: 'Import payload is empty.', parsedRounds: [] };
  }

  const normalizeToken = (val: unknown): Outcome | null => {
    if (typeof val !== 'string') return null;
    const upper = val.trim().toUpperCase();
    if (upper === 'DRAGON' || upper === 'D') return 'DRAGON';
    if (upper === 'TIGER' || upper === 'T') return 'TIGER';
    if (upper === 'TIE' || upper === 'E' || upper === 'DRAW') return 'TIE';
    return null;
  };

  const isJsonLike =
    format === 'JSON' || (format === 'AUTO' && (trimmed.startsWith('{') || trimmed.startsWith('[')));

  if (isJsonLike) {
    try {
      const obj = JSON.parse(trimmed);
      const rawArray = Array.isArray(obj) ? obj : Array.isArray(obj.rounds) ? obj.rounds : null;
      if (!rawArray) {
        return {
          valid: false,
          error: 'JSON structure must be an array of rounds or a session object containing a "rounds" array.',
          parsedRounds: [],
        };
      }
      if (rawArray.length === 0) {
        return {
          valid: false,
          error: 'Imported JSON contains 0 rounds.',
          parsedRounds: [],
        };
      }
      const parsedRounds: Array<{ result: Outcome; timestamp?: string }> = [];
      for (let i = 0; i < rawArray.length; i++) {
        const item = rawArray[i];
        if (typeof item === 'string') {
          const out = normalizeToken(item);
          if (!out) {
            return {
              valid: false,
              error: `Invalid result value "${item}" at index ${i + 1}. Allowed values: DRAGON, TIGER, TIE.`,
              parsedRounds: [],
            };
          }
          parsedRounds.push({ result: out });
        } else if (item && typeof item === 'object') {
          const out = normalizeToken((item as Record<string, unknown>).result ?? (item as Record<string, unknown>).outcome);
          if (!out) {
            return {
              valid: false,
              error: `Invalid or missing "result" at round index ${i + 1}. Allowed values: DRAGON, TIGER, TIE.`,
              parsedRounds: [],
            };
          }
          const ts =
            typeof (item as Record<string, unknown>).timestamp === 'string'
              ? ((item as Record<string, unknown>).timestamp as string)
              : undefined;
          parsedRounds.push({ result: out, timestamp: ts });
        } else {
          return {
            valid: false,
            error: `Malformed entry at index ${i + 1}.`,
            parsedRounds: [],
          };
        }
      }
      return {
        valid: true,
        parsedRounds,
        sessionName: typeof obj.name === 'string' ? obj.name : undefined,
      };
    } catch (err) {
      return {
        valid: false,
        error: `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}.`,
        parsedRounds: [],
      };
    }
  }

  // CSV or Shorthand Sequence Parser
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 1 && !lines[0].toLowerCase().includes('round')) {
    const tokens = lines[0].split(/[\s,;]+/).filter(Boolean);
    const parsedRounds: Array<{ result: Outcome; timestamp?: string }> = [];
    for (let i = 0; i < tokens.length; i++) {
      const out = normalizeToken(tokens[i]);
      if (!out) {
        return {
          valid: false,
          error: `Unrecognized outcome token "${tokens[i]}" at position ${i + 1}. Use DRAGON (D), TIGER (T), or TIE (E).`,
          parsedRounds: [],
        };
      }
      parsedRounds.push({ result: out });
    }
    return { valid: true, parsedRounds };
  }

  const parsedRounds: Array<{ result: Outcome; timestamp?: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (
      i === 0 &&
      cols.some((c) =>
        ['round', 'result', 'outcome', 'session', 'timestamp'].includes(c.toLowerCase())
      )
    ) {
      continue;
    }

    let foundOutcome: Outcome | null = null;
    let foundTimestamp: string | undefined;

    for (const col of cols) {
      if (!foundOutcome) {
        const candidate = normalizeToken(col);
        if (candidate) {
          foundOutcome = candidate;
          continue;
        }
      }
      if (!foundTimestamp && col.includes('T') && col.includes(':') && !Number.isNaN(Date.parse(col))) {
        foundTimestamp = col;
      }
    }

    if (!foundOutcome) {
      return {
        valid: false,
        error: `CSV row ${i + 1} ("${lines[i]}") does not contain a valid outcome (DRAGON, TIGER, or TIE).`,
        parsedRounds: [],
      };
    }

    parsedRounds.push({ result: foundOutcome, timestamp: foundTimestamp });
  }

  if (parsedRounds.length === 0) {
    return {
      valid: false,
      error: 'No valid rounds found in CSV input.',
      parsedRounds: [],
    };
  }

  return { valid: true, parsedRounds };
}
