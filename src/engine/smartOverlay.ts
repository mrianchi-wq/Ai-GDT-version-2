import { NextRoundAnalysis, Outcome } from './types';

export const MIN_ROUNDS_FOR_SMART_SIGNAL = 5;
export const MAX_SMART_EVIDENCE_PCT = 85;

export interface SmartOverlayDecisionView {
  hasPrediction: boolean;
  isWaiting: boolean;
  outcome: Outcome | null;
  evidencePct: number | null;
  emoji: string;
  title: string;
  compactLabel: string;
  statusLine: string;
  roundsAnalyzed: number;
}

/**
 * Resolves an honest Smart AI live suggestion from engine analysis.
 * Strictly abstains whenever recorded evidence is below threshold or balanced,
 * never presenting 8-deck theoretical baseline shares (46.27% / 46.27% / 7.47%)
 * as AI-generated predictions.
 */
export function resolveSmartOverlayDecision(
  nextRound: NextRoundAnalysis
): SmartOverlayDecisionView {
  const n = nextRound.roundsAnalyzed;

  if (n < MIN_ROUNDS_FOR_SMART_SIGNAL || nextRound.leadingSignal === 'INSUFFICIENT DATA') {
    return {
      hasPrediction: false,
      isWaiting: true,
      outcome: null,
      evidencePct: null,
      emoji: '',
      title: 'Insufficient evidence',
      compactLabel: 'WAITING FOR SUFFICIENT DATA',
      statusLine: n === 0
        ? 'Waiting for verified rounds (0/5)'
        : `Insufficient evidence (${n}/${MIN_ROUNDS_FOR_SMART_SIGNAL} rounds)`,
      roundsAnalyzed: n,
    };
  }

  let outcome: Outcome | null = null;
  let rawShare = 0;

  if (nextRound.leadingSignal === 'DRAGON LEAN') {
    outcome = 'DRAGON';
    rawShare = nextRound.dragonSignalPct;
  } else if (nextRound.leadingSignal === 'TIGER LEAN') {
    outcome = 'TIGER';
    rawShare = nextRound.tigerSignalPct;
  } else if (nextRound.leadingSignal === 'TIE ELEVATED') {
    outcome = 'TIE';
    rawShare = nextRound.tieSignalPct;
  }

  if (!outcome || (nextRound.isConflicted && nextRound.confidenceScore < 18)) {
    return {
      hasPrediction: false,
      isWaiting: true,
      outcome: null,
      evidencePct: null,
      emoji: '',
      title: 'Insufficient evidence',
      compactLabel: 'WAITING FOR SUFFICIENT DATA',
      statusLine: nextRound.isConflicted
        ? 'Signals conflicted — waiting for clearer edge'
        : 'Balanced signals — abstaining',
      roundsAnalyzed: n,
    };
  }

  const pct = Math.min(MAX_SMART_EVIDENCE_PCT, Math.max(1, Math.round(rawShare)));
  const emoji = outcome === 'DRAGON' ? '🐉' : outcome === 'TIGER' ? '🐅' : '🟰';
  const label = outcome === 'DRAGON' ? 'Dragon' : outcome === 'TIGER' ? 'Tiger' : 'Tie';

  return {
    hasPrediction: true,
    isWaiting: false,
    outcome,
    evidencePct: pct,
    emoji,
    title: `${label} ${emoji}`,
    compactLabel: `${emoji} ${label.toUpperCase()} · ${pct}%`,
    statusLine: `Based on ${n} observed rounds · Statistical estimate`,
    roundsAnalyzed: n,
  };
}
