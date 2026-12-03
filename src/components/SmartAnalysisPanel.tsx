import React, { useState } from 'react';
import {
  Sparkles,
  AlertCircle,
  AlertTriangle,
  HelpCircle,
  Scale,
  Info,
} from 'lucide-react';
import { NextRoundAnalysis, CoreStatistics } from '../engine/types';
import { resolveSmartOverlayDecision } from '../engine/smartOverlay';

interface SmartAnalysisPanelProps {
  nextRound: NextRoundAnalysis;
  core: CoreStatistics;
  roundNumber: number;
}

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
    roundsAnalyzed,
    isEvidenceLimited,
    evidenceLimitationNote,
    isConflicted,
    mainFactors,
    disclaimer,
  } = nextRound;

  const decision = resolveSmartOverlayDecision(nextRound);
  const hasSupportedForecast = decision.hasPrediction;

  return (
    <div
      aria-label="Smart Analysis Panel"
      className="ai-gdt-surface rounded-2xl border border-white/15 p-5 sm:p-6 space-y-5"
    >
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <div className="text-[11px] font-mono font-bold tracking-wider uppercase text-cyan-300">
            Experimental Statistical Estimates
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white font-display mt-0.5">
            Smart Analysis Panel — Round #{roundNumber}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Sample size: <span className="font-mono text-amber-300 font-semibold">{roundsAnalyzed}</span> recorded round(s)
            {' '}·{' '}
            <span className="text-slate-300 font-mono">
              {hasSupportedForecast ? 'Empirical Modeling Active' : decision.statusLine}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-lg border border-white/15 bg-slate-900/70 text-cyan-200 text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
            <span>{hasSupportedForecast ? decision.compactLabel : 'Waiting for Data'}</span>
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

      {showExplanation && (
        <div className="rounded-xl border border-blue-500/40 bg-blue-950/20 p-4 text-xs text-slate-300 space-y-2">
          <div className="font-semibold text-blue-300 flex items-center gap-1.5">
            <Info className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Calculation Methodology &amp; Mathematical Basis</span>
          </div>
          <p className="leading-relaxed">
            Estimates derive strictly from recorded empirical frequencies, Markov transitions, and rolling window cadence once minimum evidence thresholds are met.
          </p>
          <p className="leading-relaxed text-slate-400">
            <strong className="text-slate-200">Independence Notice:</strong> Past sequences never guarantee subsequent outcomes. When evidence is insufficient or balanced, the engine withholds percentage estimates.
          </p>
        </div>
      )}

      {!hasSupportedForecast ? (
        <div className="ai-gdt-inset rounded-xl p-6 text-center space-y-2">
          <div className="text-base font-bold text-white font-display">
            Insufficient evidence
          </div>
          <div className="text-xs font-mono text-cyan-300">
            WAITING FOR SUFFICIENT DATA
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            {roundsAnalyzed < 5
              ? `At least 5 verified rounds are required before surfacing Smart AI outcome percentages (${roundsAnalyzed}/5 recorded).`
              : 'Signals across Dragon, Tiger, and Tie are balanced or conflicted. Abstaining until clearer evidence emerges.'}
          </p>
        </div>
      ) : (
        <>
          {isEvidenceLimited && (
            <div className="rounded-xl border border-blue-500/40 bg-blue-950/25 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-200">
              <AlertCircle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-semibold text-blue-300">Limited Evidence Notice:</span>
                <p className="text-blue-200/90 leading-relaxed">{evidenceLimitationNote}</p>
              </div>
            </div>
          )}

          {isConflicted && (
            <div className="rounded-xl border border-amber-500/50 bg-amber-950/25 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-semibold text-amber-300">Directional Conflict Detected:</span>
                <p className="text-amber-200/90 leading-relaxed">
                  Macro frequencies and short-term transitions currently diverge. Signal strength has been penalized.
                </p>
              </div>
            </div>
          )}

          {/* 3 Outcome Estimates Cards: Dragon, Tiger, Tie */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-xl border border-blue-500/45 bg-gradient-to-b from-blue-950/40 to-[#070B14] p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-blue-400 font-display">
                  DRAGON 🐉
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
            </div>

            <div className="rounded-xl border border-amber-500/45 bg-gradient-to-b from-amber-950/40 to-[#070B14] p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-amber-400 font-display">
                  TIGER 🐅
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
            </div>

            <div className="rounded-xl border border-emerald-500/45 bg-gradient-to-b from-emerald-950/40 to-[#070B14] p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-emerald-400 font-display">
                  TIE 🟰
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
            </div>
          </div>
        </>
      )}

      {mainFactors.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5 space-y-1.5">
          <div className="text-xs font-semibold text-slate-300 uppercase tracking-wide">
            Key Evidentiary Factors
          </div>
          <ul className="space-y-1 text-xs text-slate-400 list-disc list-inside">
            {mainFactors
              .filter((f) => !f.includes('46.27%'))
              .map((factor, idx) => (
                <li key={idx} className="leading-relaxed">
                  {factor}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 flex items-start gap-2.5 text-[11px] text-slate-400">
        <Scale className="w-4 h-4 text-amber-400/80 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-amber-300">Statistical Disclaimer:</strong> {disclaimer}{' '}
          Statistical estimates are never guaranteed and cannot predict random outcomes with certainty.
        </p>
      </div>
    </div>
  );
};
