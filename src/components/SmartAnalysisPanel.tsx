import React, { useState } from 'react';
import {
  Sparkles,
  AlertCircle,
  AlertTriangle,
  HelpCircle,
  Scale,
  TrendingUp,
  Info,
} from 'lucide-react';
import { NextRoundAnalysis, CoreStatistics } from '../engine/types';

interface SmartAnalysisPanelProps {
  nextRound: NextRoundAnalysis;
  core: CoreStatistics;
  roundNumber: number;
}

/**
 * SMART ANALYSIS PANEL
 *
 * Requirements:
 * 1. Displays separate Dragon, Tiger, and Tie estimates ONLY when the available data supports a calculation.
 * 2. Shows sample size and a brief explanation of the calculation.
 * 3. Clearly labels estimates as experimental, statistical estimates, and uncertain.
 * 4. Never invents results, never implies guaranteed wins, and never claims that past sequences prove the next outcome.
 */
export const SmartAnalysisPanel: React.FC<SmartAnalysisPanelProps> = ({
  nextRound,
  core,
  roundNumber,
}) => {
  const [showExplanation, setShowExplanation] = useState(false);

  const {
    dragonSignalPct,
    tigerSignalPct,
    tieSignalPct,
    leadingSignal,
    leadingSignalColor,
    confidenceScore,
    confidenceLabel,
    roundsAnalyzed,
    isEvidenceLimited,
    evidenceLimitationNote,
    isConflicted,
    mainFactors,
    disclaimer,
  } = nextRound;

  const hasData = core.totalRounds >= 1;
  const isSufficient = core.totalRounds >= 3;

  return (
    <div
      aria-label="Smart Analysis Panel"
      className="rounded-2xl border-2 border-amber-500/35 bg-gradient-to-b from-[#0F172A] via-[#0B1120] to-[#070B14] p-5 sm:p-6 shadow-xl shadow-black/40 space-y-5"
    >
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-amber-400">
              Experimental Statistical Estimates
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white font-display mt-0.5">
            Smart Analysis Panel — Round #{roundNumber}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Sample size: <span className="font-mono text-amber-300 font-semibold">{roundsAnalyzed}</span> recorded round(s)
            {' '}·{' '}
            <span className="text-slate-300 font-mono">Status: {isSufficient ? 'Empirical Modeling Active' : 'Insufficient Data (Baseline Prior)'}</span>
          </p>
        </div>

        {/* Experimental Badge */}
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full border border-amber-500/40 bg-amber-950/30 text-amber-300 text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Experimental &amp; Uncertain</span>
          </span>
          <button
            type="button"
            onClick={() => setShowExplanation(!showExplanation)}
            className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900/80 hover:bg-slate-800 text-xs text-slate-300 flex items-center gap-1 transition-colors"
            title="Toggle calculation explanation"
            aria-expanded={showExplanation}
          >
            <HelpCircle className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden sm:inline">How Calculated</span>
          </button>
        </div>
      </div>

      {/* Explanatory Calculation Drawer */}
      {showExplanation && (
        <div className="rounded-xl border border-blue-500/40 bg-blue-950/20 p-4 text-xs text-slate-300 space-y-2 animate-fadeIn">
          <div className="font-semibold text-blue-300 flex items-center gap-1.5">
            <Info className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Calculation Methodology &amp; Mathematical Basis</span>
          </div>
          <p className="leading-relaxed">
            Estimates are derived by regularizing recorded historical round observations (empirical frequencies,
            first-order Markov transition probabilities from the last outcome, and recent rolling momentum)
            against standard 8-deck shoe theoretical baseline probabilities (Dragon 46.27%, Tiger 46.27%, Tie 7.47%).
          </p>
          <p className="leading-relaxed text-slate-400">
            <strong className="text-slate-200">Independence Notice:</strong> Dragon Tiger cards are drawn from a shuffled shoe. Past sequences never guarantee or prove any subsequent outcome. All probabilities are purely descriptive estimates subject to independent variance and are bounded below 100%.
          </p>
        </div>
      )}

      {/* Limited Evidence / Insufficient Data Warning */}
      {isEvidenceLimited && (
        <div className="rounded-xl border border-blue-500/40 bg-blue-950/25 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-200">
          <AlertCircle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-semibold text-blue-300">Limited Evidence Notice:</span>
            <p className="text-blue-200/90 leading-relaxed">{evidenceLimitationNote}</p>
          </div>
        </div>
      )}

      {/* Conflicting Evidence Warning */}
      {isConflicted && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-950/25 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-semibold text-amber-300">Directional Conflict Detected:</span>
            <p className="text-amber-200/90 leading-relaxed">
              Macro session frequencies and short-term transition cadences currently diverge. Signal strength has been penalized to reflect analytical uncertainty.
            </p>
          </div>
        </div>
      )}

      {/* 3 Outcome Estimates Cards: Dragon, Tiger, Tie */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {/* Dragon Estimate */}
        <div className="rounded-xl border-2 border-blue-500/50 bg-gradient-to-b from-blue-950/40 to-[#070B14] p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-blue-400 font-display">
              [ DRAGON ESTIMATE ]
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              Observed: {core.dragonCount}R
            </span>
          </div>

          <div>
            <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-200">
              {dragonSignalPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
              Historical share: {core.dragonPct.toFixed(1)}%
            </div>
          </div>

          <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
            <div
              style={{ width: `${Math.min(100, dragonSignalPct)}%` }}
              className="h-full bg-blue-500 transition-all duration-300"
            />
          </div>

          <div className="text-[11px] text-slate-400 leading-tight">
            {isSufficient
              ? `Derived from ${core.dragonCount} observed Dragon(s) across ${roundsAnalyzed} rounds.`
              : 'Theoretical 8-deck baseline prior (46.27%) with empirical regularization.'}
          </div>
        </div>

        {/* Tiger Estimate */}
        <div className="rounded-xl border-2 border-amber-500/50 bg-gradient-to-b from-amber-950/40 to-[#070B14] p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-amber-400 font-display">
              [ TIGER ESTIMATE ]
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              Observed: {core.tigerCount}R
            </span>
          </div>

          <div>
            <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-200">
              {tigerSignalPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
              Historical share: {core.tigerPct.toFixed(1)}%
            </div>
          </div>

          <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
            <div
              style={{ width: `${Math.min(100, tigerSignalPct)}%` }}
              className="h-full bg-amber-500 transition-all duration-300"
            />
          </div>

          <div className="text-[11px] text-slate-400 leading-tight">
            {isSufficient
              ? `Derived from ${core.tigerCount} observed Tiger(s) across ${roundsAnalyzed} rounds.`
              : 'Theoretical 8-deck baseline prior (46.27%) with empirical regularization.'}
          </div>
        </div>

        {/* Tie Estimate */}
        <div className="rounded-xl border-2 border-emerald-500/50 bg-gradient-to-b from-emerald-950/40 to-[#070B14] p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-emerald-400 font-display">
              [ TIE ESTIMATE ]
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              Observed: {core.tieCount}R
            </span>
          </div>

          <div>
            <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-200">
              {tieSignalPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
              Historical share: {core.tiePct.toFixed(1)}%
            </div>
          </div>

          <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
            <div
              style={{ width: `${Math.min(100, tieSignalPct)}%` }}
              className="h-full bg-emerald-500 transition-all duration-300"
            />
          </div>

          <div className="text-[11px] text-slate-400 leading-tight">
            {isSufficient
              ? `Derived from ${core.tieCount} observed Tie(s) across ${roundsAnalyzed} rounds.`
              : 'Theoretical 8-deck baseline prior (7.47%) with empirical regularization.'}
          </div>
        </div>
      </div>

      {/* Primary Mathematical Factors */}
      {mainFactors.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5 space-y-1.5">
          <div className="text-xs font-semibold text-slate-300 uppercase tracking-wide">
            Key Evidentiary Factors (Actual Recorded Data Only)
          </div>
          <ul className="space-y-1 text-xs text-slate-400 list-disc list-inside">
            {mainFactors.map((factor, idx) => (
              <li key={idx} className="leading-relaxed">
                {factor}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Mandatory Statistical & Anti-Gambler's Fallacy Disclaimer */}
      <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 flex items-start gap-2.5 text-[11px] text-slate-400">
        <Scale className="w-4 h-4 text-amber-400/80 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-amber-300">Statistical Disclaimer:</strong> {disclaimer}{' '}
          These values represent mathematical descriptive models based strictly on recorded history. They do NOT guarantee wins, predict the future with certainty, or overcome independent trial probability.
        </p>
      </div>
    </div>
  );
};
