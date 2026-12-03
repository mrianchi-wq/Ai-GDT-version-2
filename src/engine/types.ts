export type Outcome = 'DRAGON' | 'TIGER' | 'TIE';

export type SessionStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED';

export type SignalDirection =
  | 'DRAGON LEAN'
  | 'TIGER LEAN'
  | 'TIE ELEVATED'
  | 'NEUTRAL / BALANCED'
  | 'INSUFFICIENT DATA';

export type DataQualityLevel = 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT';

export interface RoundRecord {
  id: string;
  sessionId: string;
  roundNumber: number;
  result: Outcome;
  timestamp: string;
  observedCompositeSignal?: SignalDirection;
  moduleSignalsAtEntry?: Record<string, SignalDirection>;
  /** Normalized model allocations captured before this round's result was known. */
  moduleProbabilityAllocationsAtEntry?: Record<string, ModuleSignals>;
  compositeProbabilityAllocationAtEntry?: ModuleSignals;
  source?: 'OBSERVED' | 'MANUAL';
  recognitionStatus?: 'CONFIRMED' | 'INSUFFICIENT_DATA' | 'MANUAL_ENTRY';
  confidenceScore?: number;
  dragonCard?: string;
  tigerCard?: string;
}

export interface AnalysisConfig {
  significanceAlpha: number;
  baselineModel: 'STANDARD_8_DECK' | 'UNIFORM_EMPIRICAL' | 'LAPLACE_PRIOR';
  minSampleThreshold: number;
  rollingWindows: number[];
  enableContradictionAudit: boolean;
  enableAdaptiveLearning: boolean;
  simulationHorizon: number;
}

export interface ObservationState {
  lastObservedRound: number;
  activeRegime:
    | 'INSUFFICIENT_DATA'
    | 'BALANCED_DISPERSION'
    | 'STREAK_CLUSTERING'
    | 'HIGH_ALTERNATION'
    | 'TIE_SURGE';
  analystNotes: string;
  flaggedAnomaliesCount: number;
}

export interface ModulePerformanceRecord {
  moduleId: string;
  moduleName: string;
  evaluatedRounds: number;
  alignedCount: number;
  contraryCount: number;
  alignmentRatePct: number | null;
  brierScore: number | null;
  brierEvaluatedRounds: number;
}

export interface LearningState {
  totalEvaluatedRounds: number;
  compositeBrierScore: number | null;
  compositeBrierEvaluatedRounds: number;
  modulePerformance: Record<string, ModulePerformanceRecord>;
  evaluationLog: Array<{
    roundNumber: number;
    timestamp: string;
    priorSignal: SignalDirection;
    actualOutcome: Outcome;
    wasAligned: boolean | null;
  }>;
}

export interface SessionLearningModeConfig {
  isEnabled: boolean;
  startedAt?: string;
  minimumDurationMinutes: number;
  suppressSuggestions: boolean;
  roundsCollectedDuringLearning: number;
  totalElapsedSeconds: number;
}

export interface SessionData {
  sessionId: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: SessionStatus;
  rounds: RoundRecord[];
  analysisConfig: AnalysisConfig;
  observationState: ObservationState;
  learningState: LearningState;
  learningModeConfig?: SessionLearningModeConfig;
}

export interface CoreStatistics {
  totalRounds: number;
  dragonCount: number;
  tigerCount: number;
  tieCount: number;
  decisiveRounds: number;
  dragonPct: number;
  tigerPct: number;
  tiePct: number;
  dragonDecisivePct: number;
  tigerDecisivePct: number;
  dragonTigerRatio: string;
  dragonTigerRatioNumeric: number | null;
  tieFrequencyDesc: string;
  currentStreak: {
    outcome: Outcome | null;
    count: number;
    label: string;
  };
  longestDragonStreak: number;
  longestTigerStreak: number;
  longestTieStreak: number;
}

export interface RollingWindowStat {
  windowSize: number;
  isSufficient: boolean;
  availableRounds: number;
  dragonCount: number | null;
  tigerCount: number | null;
  tieCount: number | null;
  dragonPct: number | null;
  tigerPct: number | null;
  tiePct: number | null;
  dragonTigerRatio: string | null;
  dominantOutcome: Outcome | 'BALANCED' | null;
  deltaDragonPctVsSession: number | null;
  deltaTigerPctVsSession: number | null;
}

export interface TransitionCell {
  key: string;
  from: Outcome;
  to: Outcome;
  label: string;
  count: number;
  fromTotal: number;
  conditionalPct: number | null;
  jointPct: number | null;
}

export interface RepeatedSequencePattern {
  pattern: Outcome[];
  patternKey: string;
  length: number;
  occurrences: number;
  lastSeenRound: number;
  followedBy: {
    DRAGON: number;
    TIGER: number;
    TIE: number;
  };
  matchesCurrentTail: boolean;
}

export interface SequenceAnalysisDetail {
  totalTransitions: number;
  cells: TransitionCell[];
  matrixByFrom: Record<Outcome, Record<Outcome, TransitionCell>>;
  repeatedSequences: RepeatedSequencePattern[];
  activeTailMatches: RepeatedSequencePattern[];
}

export interface StreakRun {
  runIndex: number;
  outcome: Outcome;
  length: number;
  startRound: number;
  endRound: number;
}

export interface PatternAnalysisDetail {
  runs: StreakRun[];
  decisiveRunsCount: number;
  alternationRatePct: number | null;
  clusteringRatePct: number | null;
  meanDragonStreak: number | null;
  meanTigerStreak: number | null;
  meanTieStreak: number | null;
  streakDistribution: Array<{
    lengthLabel: string;
    lengthValue: number;
    dragonRuns: number;
    tigerRuns: number;
    tieRuns: number;
  }>;
  detectedStructures: Array<{
    name: string;
    classification: string;
    evidence: string;
    roundSpan: string;
  }>;
}

export interface MathematicalAnalysisDetail {
  baselineDragonProb: number;
  baselineTigerProb: number;
  baselineTieProb: number;
  shannonEntropyBits: number | null;
  maxTheoreticalEntropyBits: number;
  baselineEntropyBits: number;
  klDivergence: number | null;
  binomialZScore: number | null;
  binomialPValue: number | null;
  chiSquareStat: number | null;
  chiSquarePValue: number | null;
  standardErrorDecisivePct: number | null;
  wilson95DragonPct: [number, number] | null;
  wilson95TigerPct: [number, number] | null;
  wilson95TiePct: [number, number] | null;
  runsTestZScore: number | null;
  runsTestPValue: number | null;
  expectedDecisiveRuns: number | null;
  observedDecisiveRuns: number;
  conditionalGivenPrevDragon: { dragonPct: number | null; tigerPct: number | null; tiePct: number | null };
  conditionalGivenPrevTiger: { dragonPct: number | null; tigerPct: number | null; tiePct: number | null };
  conditionalGivenPrevTie: { dragonPct: number | null; tigerPct: number | null; tiePct: number | null };
}

export interface AnomalyItem {
  id: string;
  category: 'STREAK' | 'FREQUENCY' | 'TRANSITION' | 'DISTRIBUTION' | 'DATA_QUALITY';
  severity: 'LOW' | 'MODERATE' | 'HIGH';
  title: string;
  metric: string;
  description: string;
}

export interface AnomalyAnalysisDetail {
  statusLabel: 'Statistical anomaly detected' | 'No significant anomaly detected' | 'INSUFFICIENT DATA';
  summaryStatement: string;
  anomalies: AnomalyItem[];
}

export interface ScenarioProjection {
  scenarioName: string;
  hypotheticalSequence: Outcome[];
  projectedTotalRounds: number;
  projectedDragonPct: number;
  projectedTigerPct: number;
  projectedTiePct: number;
  projectedRatio: string;
  projectedZScore: number | null;
}

export interface ContradictionPair {
  moduleA: string;
  signalA: SignalDirection;
  moduleB: string;
  signalB: SignalDirection;
  explanation: string;
}

export interface DataQualityReport {
  overallQuality: DataQualityLevel;
  qualityScore: number;
  totalRounds: number;
  validRounds: number;
  missingSequenceGaps: number;
  invalidValuesCount: number;
  timestampOutOfOrderCount: number;
  sampleAdequacyLabel: string;
  conflictingModulesCount: number;
  notes: string[];
}

export interface ModuleSignals {
  dragonPct: number;
  tigerPct: number;
  tiePct: number;
}

export interface AnalyticalModuleOutput {
  moduleId: string;
  moduleNumber: number;
  title: string;
  category: string;
  signal: SignalDirection;
  independentSignals: ModuleSignals;
  supportingEvidence: string[];
  dataQuality: DataQualityLevel;
  sampleSize: {
    current: number;
    minimumRequired: number;
    adequate: boolean;
    description: string;
  };
  limitations: string[];
  confidenceStrength: number | null;
  confidenceLabel: string;
  metrics: Array<{ label: string; value: string }>;
}

export interface NextRoundAnalysis {
  dragonSignalPct: number;
  tigerSignalPct: number;
  tieSignalPct: number;
  leadingSignal: 'DRAGON LEAN' | 'TIGER LEAN' | 'TIE ELEVATED' | 'BALANCED / NEUTRAL' | 'INSUFFICIENT DATA';
  leadingSignalColor: 'blue' | 'amber' | 'emerald' | 'slate';
  confidenceScore: number;
  confidenceLabel: string;
  roundsAnalyzed: number;
  isEvidenceLimited: boolean;
  evidenceLimitationNote: string;
  isConflicted: boolean;
  conflictPenaltyApplied: number;
  mainFactors: string[];
  moduleAgreement: {
    agreeingCount: number;
    disagreeingCount: number;
    neutralCount: number;
    insufficientCount: number;
    consensusRatePct: number;
    consensusLevel: 'HIGH CONSENSUS' | 'MODERATE CONSENSUS' | 'SPLIT / CONFLICTED' | 'INSUFFICIENT DATA';
    summary: string;
    conflictingDetails?: string[];
  };
  moduleSignalsSummary: Array<{
    moduleId: string;
    moduleNumber: number;
    moduleTitle: string;
    signal: SignalDirection;
    signals: ModuleSignals;
    status: 'AGREE' | 'DISAGREE' | 'NEUTRAL' | 'INSUFFICIENT';
  }>;
  disclaimer: string;
}

export interface FullAnalysisReport {
  sessionId: string;
  computedAt: string;
  core: CoreStatistics;
  rolling: RollingWindowStat[];
  sequences: SequenceAnalysisDetail;
  patterns: PatternAnalysisDetail;
  mathematics: MathematicalAnalysisDetail;
  anomalies: AnomalyAnalysisDetail;
  scenarios: ScenarioProjection[];
  contradictions: ContradictionPair[];
  dataQuality: DataQualityReport;
  modules: AnalyticalModuleOutput[];
  nextRound: NextRoundAnalysis;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: 'PUBLIC_ANALYST' | 'OWNER_ADMIN';
  createdAt: string;
  lastActiveAt: string;
}
