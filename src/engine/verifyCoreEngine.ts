/**
 * AI GDT Core Analysis Engine Automated Verification Suite
 *
 * Verifies:
 * 1. Percentage calculations (Dragon, Tiger, Tie sums and individual percentages)
 * 2. Streaks (current streak tracking, longest streaks for each outcome)
 * 3. Markov transitions (9-cell conditional and joint probability matrices)
 * 4. Multi-window rolling statistics (5, 10, 25, 50, 100)
 * 5. Undo operations and recomputation of all dependent stats
 * 6. Session persistence data structures, IDs, and timestamps
 * 7. Empty-data handling and safety boundaries (capping below 100%, no guaranteed claims)
 */

import {
  analyzeSession,
  computeCoreStatistics,
  computeRollingStatistics,
  computeSequenceAnalysis,
  computePatternAnalysis,
  computeMathematicalAnalysis,
  computeAnomalyAnalysis,
  computeScenarioProjections,
  evaluateAndAppendRound,
  recomputeLearningState,
  computeMulticlassBrierScore,
  createInitialLearningState,
  createInitialObservationState,
  validateAndParseImportPayload,
  DEFAULT_ANALYSIS_CONFIG,
} from './gdtEngine';
import { Outcome, RoundRecord, SessionData } from './types';

interface TestResult {
  name: string;
  passed: boolean;
  details?: string;
  error?: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, name: string, details?: string) {
  if (condition) {
    results.push({ name, passed: true, details });
  } else {
    results.push({ name, passed: false, error: `Assertion failed: ${details || 'Condition false'}` });
  }
}

function createMockSession(id = 'TEST-SES-01', outcomes: Outcome[] = []): SessionData {
  const now = new Date().toISOString();
  let session: SessionData = {
    sessionId: id,
    userId: 'usr-test-analyst',
    name: 'Verification Session',
    createdAt: now,
    updatedAt: now,
    status: 'ACTIVE',
    rounds: [],
    analysisConfig: { ...DEFAULT_ANALYSIS_CONFIG },
    observationState: createInitialObservationState(),
    learningState: createInitialLearningState(),
  };

  outcomes.forEach((out, i) => {
    const ts = new Date(Date.now() - (outcomes.length - i) * 10000).toISOString();
    session = evaluateAndAppendRound(session, out, ts);
  });

  return session;
}

console.log('=====================================================');
console.log('AI GDT CORE ANALYSIS ENGINE VERIFICATION SUITE');
console.log('=====================================================\n');

// ---------------------------------------------------------------------------
// TEST 1: EMPTY DATA HANDLING
// ---------------------------------------------------------------------------
console.log('1. Testing Empty Session Handling...');
const emptySession = createMockSession('EMPTY-01', []);
const emptyReport = analyzeSession(emptySession);

assert(emptyReport.core.totalRounds === 0, 'Empty Session total rounds is 0');
assert(emptyReport.core.dragonCount === 0 && emptyReport.core.tigerCount === 0 && emptyReport.core.tieCount === 0, 'Empty Session counts are all 0');
assert(emptyReport.core.dragonPct === 0 && emptyReport.core.tigerPct === 0 && emptyReport.core.tiePct === 0, 'Empty Session percentages are 0%');
assert(emptyReport.core.currentStreak.count === 0, 'Empty Session streak is 0');
assert(emptyReport.nextRound.leadingSignal === 'INSUFFICIENT DATA', 'Empty Session leading signal is INSUFFICIENT DATA');
assert(emptyReport.nextRound.confidenceScore === 0, 'Empty Session confidence score is 0');
assert(emptyReport.nextRound.confidenceScore < 100, 'Confidence score strictly below 100%');
assert(emptyReport.dataQuality.qualityScore === 0, 'Empty Session quality score is 0');

// ---------------------------------------------------------------------------
// TEST 2: SINGLE ROUND HANDLING
// ---------------------------------------------------------------------------
console.log('2. Testing Single Round...');
const singleSession = createMockSession('SINGLE-01', ['DRAGON']);
const singleReport = analyzeSession(singleSession);

assert(singleReport.core.totalRounds === 1, 'Single round total is 1');
assert(singleReport.core.dragonCount === 1, 'Dragon count is 1');
assert(singleReport.core.dragonPct === 100, 'Dragon percentage is 100%');
assert(singleReport.core.currentStreak.outcome === 'DRAGON' && singleReport.core.currentStreak.count === 1, 'Current streak is 1 Dragon');
assert(singleReport.core.longestDragonStreak === 1, 'Longest Dragon streak is 1');
assert(singleReport.nextRound.isEvidenceLimited === true, 'Next round correctly flags limited evidence');
assert(singleReport.nextRound.confidenceScore < 100, 'Single round confidence below 100%');

// ---------------------------------------------------------------------------
// TEST 3: PERCENTAGE CALCULATIONS & MATHEMATICAL CONSISTENCY
// ---------------------------------------------------------------------------
console.log('3. Testing Percentages & Mathematical Consistency...');
// 10 rounds: 5 Dragon, 3 Tiger, 2 Tie
const tenRounds: Outcome[] = [
  'DRAGON', 'DRAGON', 'TIGER', 'DRAGON', 'TIE',
  'DRAGON', 'TIGER', 'TIGER', 'TIE', 'DRAGON'
];
const tenSession = createMockSession('TEN-01', tenRounds);
const tenReport = analyzeSession(tenSession);

assert(tenReport.core.totalRounds === 10, 'Total rounds is 10');
assert(tenReport.core.dragonCount === 5, 'Dragon count is 5');
assert(tenReport.core.tigerCount === 3, 'Tiger count is 3');
assert(tenReport.core.tieCount === 2, 'Tie count is 2');
assert(tenReport.core.dragonPct === 50.0, 'Dragon pct is 50.00%');
assert(tenReport.core.tigerPct === 30.0, 'Tiger pct is 30.00%');
assert(tenReport.core.tiePct === 20.0, 'Tie pct is 20.00%');

const pctSum = Number((tenReport.core.dragonPct + tenReport.core.tigerPct + tenReport.core.tiePct).toFixed(2));
assert(pctSum === 100.0, 'Sum of outcome percentages equals exactly 100%');

// Decisive rounds: 5 + 3 = 8. Dragon decisive = 5/8 = 62.5%, Tiger decisive = 3/8 = 37.5%
assert(tenReport.core.decisiveRounds === 8, 'Decisive rounds is 8');
assert(tenReport.core.dragonDecisivePct === 62.5, 'Dragon decisive pct is 62.5%');
assert(tenReport.core.tigerDecisivePct === 37.5, 'Tiger decisive pct is 37.5%');

// D:T ratio: 5 / 3 = 1.67 : 1 (5:3)
assert(tenReport.core.dragonTigerRatio.includes('1.67 : 1'), 'Dragon to Tiger ratio is 1.67:1');

// ---------------------------------------------------------------------------
// TEST 4: STREAK COMPUTATION
// ---------------------------------------------------------------------------
console.log('4. Testing Streaks (Current and Longest)...');
// Sequence with 4 Dragons in a row, then 1 Tiger, then 3 Dragons
const streakRounds: Outcome[] = [
  'DRAGON', 'DRAGON', 'DRAGON', 'DRAGON',
  'TIGER',
  'DRAGON', 'DRAGON', 'DRAGON'
];
const streakSession = createMockSession('STREAK-01', streakRounds);
const streakReport = analyzeSession(streakSession);

assert(streakReport.core.longestDragonStreak === 4, 'Longest Dragon streak is 4');
assert(streakReport.core.longestTigerStreak === 1, 'Longest Tiger streak is 1');
assert(streakReport.core.currentStreak.outcome === 'DRAGON' && streakReport.core.currentStreak.count === 3, 'Current streak is 3 Dragon');

// ---------------------------------------------------------------------------
// TEST 5: MARKOV SEQUENCE TRANSITIONS
// ---------------------------------------------------------------------------
console.log('5. Testing 9-Cell Markov Sequence Transitions...');
// Sequence: D -> T -> D -> T -> E -> D
// Transitions:
// D -> T (1)
// T -> D (1)
// D -> T (2)
// T -> E (1)
// E -> D (1)
// Total transitions: 5
const markovRounds: Outcome[] = ['DRAGON', 'TIGER', 'DRAGON', 'TIGER', 'TIE', 'DRAGON'];
const markovSession = createMockSession('MARKOV-01', markovRounds);
const markovReport = analyzeSession(markovSession);

assert(markovReport.sequences.totalTransitions === 5, 'Total transitions is 5');

const cellDT = markovReport.sequences.cells.find(c => c.from === 'DRAGON' && c.to === 'TIGER');
assert(cellDT?.count === 2, 'DRAGON -> TIGER count is 2');
assert(cellDT?.fromTotal === 2, 'DRAGON fromTotal is 2');
assert(cellDT?.conditionalPct === 100.0, 'DRAGON -> TIGER conditional probability is 100%');

const cellTE = markovReport.sequences.cells.find(c => c.from === 'TIGER' && c.to === 'TIE');
assert(cellTE?.count === 1, 'TIGER -> TIE count is 1');
assert(cellTE?.fromTotal === 2, 'TIGER fromTotal is 2');
assert(cellTE?.conditionalPct === 50.0, 'TIGER -> TIE conditional probability is 50%');

// ---------------------------------------------------------------------------
// TEST 6: MULTI-WINDOW ROLLING STATISTICS
// ---------------------------------------------------------------------------
console.log('6. Testing Multi-Window Rolling Statistics...');
// 12 rounds: enough for Window 5 and Window 10, but not 25, 50, 100
const twelveRounds: Outcome[] = [
  'DRAGON', 'DRAGON', 'DRAGON', 'TIGER', 'TIGER',
  'DRAGON', 'TIGER', 'DRAGON', 'TIGER', 'TIE',
  'DRAGON', 'DRAGON'
];
const twelveSession = createMockSession('ROLLING-01', twelveRounds);
const twelveReport = analyzeSession(twelveSession);

const win5 = twelveReport.rolling.find(r => r.windowSize === 5);
const win10 = twelveReport.rolling.find(r => r.windowSize === 10);
const win25 = twelveReport.rolling.find(r => r.windowSize === 25);
const win50 = twelveReport.rolling.find(r => r.windowSize === 50);
const win100 = twelveReport.rolling.find(r => r.windowSize === 100);

assert(win5?.isSufficient === true, 'Window 5 is sufficient');
assert(win10?.isSufficient === true, 'Window 10 is sufficient');
assert(win25?.isSufficient === false, 'Window 25 is insufficient');
assert(win50?.isSufficient === false, 'Window 50 is insufficient');
assert(win100?.isSufficient === false, 'Window 100 is insufficient');

// Last 5 of 12: indices 7..11: DRAGON, TIGER, TIE, DRAGON, DRAGON -> 3 D, 1 T, 1 E
assert(win5?.dragonCount === 3, 'Window 5 Dragon count is 3');
assert(win5?.tigerCount === 1, 'Window 5 Tiger count is 1');
assert(win5?.tieCount === 1, 'Window 5 Tie count is 1');
assert(win5?.dragonPct === 60.0, 'Window 5 Dragon pct is 60.0%');

// ---------------------------------------------------------------------------
// TEST 7: UNDO OPERATION & IMMEDIATE RECALCULATION
// ---------------------------------------------------------------------------
console.log('7. Testing Undo Operation & Dependent Stats Recalculation...');
let dynamicSession = createMockSession('UNDO-01', ['DRAGON', 'DRAGON', 'TIGER']);
assert(dynamicSession.rounds.length === 3, 'Initial rounds count is 3');

// Append a TIE
dynamicSession = evaluateAndAppendRound(dynamicSession, 'TIE');
assert(dynamicSession.rounds.length === 4, 'After append, rounds count is 4');
let repAfterAppend = analyzeSession(dynamicSession);
assert(repAfterAppend.core.tieCount === 1, 'Tie count is 1 after adding TIE');
assert(repAfterAppend.core.currentStreak.outcome === 'TIE', 'Current streak is TIE');

// Now perform Undo
const remaining = dynamicSession.rounds.slice(0, -1);
dynamicSession = {
  ...dynamicSession,
  rounds: remaining,
  learningState: recomputeLearningState(remaining),
  observationState: {
    ...dynamicSession.observationState,
    lastObservedRound: remaining.length,
  },
};
assert(dynamicSession.rounds.length === 3, 'After undo, rounds count is 3');
let repAfterUndo = analyzeSession(dynamicSession);
assert(repAfterUndo.core.tieCount === 0, 'Tie count immediately recalculates to 0 after undo');
assert(repAfterUndo.core.currentStreak.outcome === 'TIGER', 'Current streak immediately reverts to TIGER');
assert(repAfterUndo.core.currentStreak.count === 1, 'Current streak count is 1');

// ---------------------------------------------------------------------------
// TEST 8: SESSION PERSISTENCE & DATA STRUCTURE VALIDATION
// ---------------------------------------------------------------------------
console.log('8. Testing Session Persistence Structure...');
for (const r of dynamicSession.rounds) {
  assert(typeof r.roundNumber === 'number' && r.roundNumber > 0, `Round ${r.roundNumber} has valid roundNumber`);
  assert(r.sessionId === dynamicSession.sessionId, `Round ${r.roundNumber} has correct sessionId`);
  assert(typeof r.timestamp === 'string' && !isNaN(Date.parse(r.timestamp)), `Round ${r.roundNumber} has valid ISO timestamp`);
  assert(['DRAGON', 'TIGER', 'TIE'].includes(r.result), `Round ${r.roundNumber} has valid outcome result`);
}

// ---------------------------------------------------------------------------
// TEST 9: IMPORT/EXPORT PAYLOAD VALIDATION & SAFETY
// ---------------------------------------------------------------------------
console.log('9. Testing Import/Export Payload Validation...');
const validJsonPayload = JSON.stringify({
  name: 'Test Import Shoe',
  rounds: [
    { roundNumber: 1, result: 'DRAGON', timestamp: new Date().toISOString() },
    { roundNumber: 2, result: 'TIGER', timestamp: new Date().toISOString() },
    { roundNumber: 3, result: 'TIE', timestamp: new Date().toISOString() },
  ],
});
const checkValid = validateAndParseImportPayload(validJsonPayload, 'JSON');
assert(checkValid.valid === true, 'Valid JSON payload parses correctly');
assert(checkValid.parsedRounds.length === 3, 'Parsed 3 rounds from JSON');

const invalidJsonPayload = JSON.stringify({
  rounds: [{ result: 'BANANA' }],
});
const checkInvalid = validateAndParseImportPayload(invalidJsonPayload, 'JSON');
assert(checkInvalid.valid === false, 'Invalid outcome token rejects gracefully');

const validCsvPayload = 'Round,Result,Timestamp\n1,DRAGON,2026-10-09T00:00:00Z\n2,TIGER,2026-10-09T00:01:00Z\n3,TIE,2026-10-09T00:02:00Z';
const checkCsv = validateAndParseImportPayload(validCsvPayload, 'CSV');
assert(checkCsv.valid === true, 'Valid CSV payload parses correctly');
assert(checkCsv.parsedRounds.length === 3, 'Parsed 3 rounds from CSV');

// ---------------------------------------------------------------------------
// TEST 10: BOUNDARY & PROBABILITY CEILING AUDIT
// ---------------------------------------------------------------------------
console.log('10. Testing Boundary & Probability Ceiling Audit...');
// 100 consecutive Dragons to test extreme skew handling
const extremeRounds: Outcome[] = Array(100).fill('DRAGON');
const extremeSession = createMockSession('EXTREME-01', extremeRounds);
const extremeReport = analyzeSession(extremeSession);

assert(extremeReport.nextRound.dragonSignalPct < 100.0, 'Dragon signal never reaches 100% even with 100 Dragons');
assert(extremeReport.nextRound.tigerSignalPct > 0.0, 'Tiger signal remains above 0%');
assert(extremeReport.nextRound.tieSignalPct > 0.0, 'Tie signal remains above 0%');
assert(extremeReport.nextRound.confidenceScore < 100.0, 'Confidence score strictly below 100%');
assert(extremeReport.nextRound.disclaimer.length > 0, 'Mandatory statistical disclaimer is present');

// ---------------------------------------------------------------------------
// TEST 11: PROPER MULTICLASS BRIER SCORING
// ---------------------------------------------------------------------------
console.log('11. Testing True Multiclass Brier Scoring...');
const perfectBrier = computeMulticlassBrierScore(
  { dragonPct: 100, tigerPct: 0, tiePct: 0 },
  'DRAGON'
);
const wrongBrier = computeMulticlassBrierScore(
  { dragonPct: 0, tigerPct: 100, tiePct: 0 },
  'DRAGON'
);
const normalizedBrier = computeMulticlassBrierScore(
  { dragonPct: 20, tigerPct: 30, tiePct: 50 },
  'TIE'
);
assert(perfectBrier === 0, 'Perfect one-hot forecast has zero Brier score');
assert(wrongBrier === 1, 'Completely wrong one-hot forecast has normalized Brier score 1');
assert(normalizedBrier === 0.19, 'Brier score normalizes probability allocations before scoring');
assert(
  computeMulticlassBrierScore({ dragonPct: Number.NaN, tigerPct: 50, tiePct: 50 }, 'DRAGON') === null,
  'Invalid probability values are rejected'
);

const legacyRound: RoundRecord = {
  id: 'LEGACY-ROUND-1',
  sessionId: 'LEGACY-SESSION',
  roundNumber: 1,
  result: 'DRAGON',
  timestamp: new Date().toISOString(),
  moduleSignalsAtEntry: { MOD_01_PROBABILITY: 'DRAGON LEAN' },
};
const legacyLearning = recomputeLearningState([legacyRound]);
assert(
  legacyLearning.modulePerformance.MOD_01_PROBABILITY.brierScore === null,
  'Legacy categorical signals are not assigned fabricated Brier scores'
);
assert(
  legacyLearning.modulePerformance.MOD_01_PROBABILITY.brierEvaluatedRounds === 0,
  'Legacy records without saved probability allocations are excluded from Brier sample count'
);

const forecastSession = createMockSession('FORECAST-01', ['DRAGON', 'TIGER', 'TIE', 'DRAGON']);
assert(
  forecastSession.rounds.every((round) => !!round.moduleProbabilityAllocationsAtEntry),
  'Each new round stores module allocations from before its outcome was recorded'
);
assert(
  forecastSession.rounds.every((round) => !!round.compositeProbabilityAllocationAtEntry),
  'Each new round stores the master ensemble allocation from before its outcome'
);
assert(
  forecastSession.learningState.compositeBrierEvaluatedRounds === forecastSession.rounds.length,
  'Master ensemble Brier score evaluates every saved pre-result forecast'
);
assert(
  forecastSession.learningState.totalEvaluatedRounds === forecastSession.rounds.length,
  'Master ensemble forecasts are included in the overall evaluated-round count'
);
const eligibleModuleForecast: RoundRecord = {
  id: 'ELIGIBLE-MODULE-FORECAST',
  sessionId: 'ELIGIBLE-MODULE-SESSION',
  roundNumber: 1,
  result: 'DRAGON',
  timestamp: new Date().toISOString(),
  moduleSignalsAtEntry: { MOD_01_PROBABILITY: 'DRAGON LEAN' },
  moduleProbabilityAllocationsAtEntry: {
    MOD_01_PROBABILITY: { dragonPct: 60, tigerPct: 30, tiePct: 10 },
  },
};
const eligibleModuleLearning = recomputeLearningState([eligibleModuleForecast]);
assert(
  eligibleModuleLearning.modulePerformance.MOD_01_PROBABILITY.brierEvaluatedRounds === 1 &&
    eligibleModuleLearning.modulePerformance.MOD_01_PROBABILITY.brierScore !== null,
  'Eligible module Brier evaluation uses its saved pre-result allocation'
);

const insufficientForecast: RoundRecord = {
  id: 'INSUFFICIENT-FORECAST',
  sessionId: 'INSUFFICIENT-SESSION',
  roundNumber: 1,
  result: 'TIGER',
  timestamp: new Date().toISOString(),
  moduleSignalsAtEntry: { MOD_01_PROBABILITY: 'INSUFFICIENT DATA' },
  moduleProbabilityAllocationsAtEntry: {
    MOD_01_PROBABILITY: { dragonPct: 46.3, tigerPct: 46.3, tiePct: 7.4 },
  },
};
const insufficientLearning = recomputeLearningState([insufficientForecast]);
assert(
  insufficientLearning.modulePerformance.MOD_01_PROBABILITY.brierScore === null,
  'Insufficient modules are not scored using placeholder baseline allocations'
);

// ---------------------------------------------------------------------------
// REPORT TEST SUMMARY
// ---------------------------------------------------------------------------
console.log('\n=====================================================');
console.log('TEST EXECUTION SUMMARY');
console.log('=====================================================');

const passedCount = results.filter(r => r.passed).length;
const failedCount = results.filter(r => !r.passed).length;

results.forEach((r, idx) => {
  if (r.passed) {
    console.log(`  [PASS] #${idx + 1}: ${r.name}`);
  } else {
    console.error(`  [FAIL] #${idx + 1}: ${r.name} - ${r.error}`);
  }
});

console.log(`\nTOTAL: ${results.length} | PASSED: ${passedCount} | FAILED: ${failedCount}`);

if (failedCount > 0) {
  process.exit(1);
} else {
  console.log('ALL TESTS PASSED SUCCESSFULLY.');
}
