import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Scale,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { CoreStatistics, NextRoundAnalysis } from '../engine/types';
import { resolveSmartOverlayDecision } from '../engine/smartOverlay';

interface NextRoundAnalysisCardProps {
  nextRound: NextRoundAnalysis;
  nextRoundNumber: number;
  core?: CoreStatistics;
}

export const NextRoundAnalysisCard: React.FC<NextRoundAnalysisCardProps> = ({
  nextRound,
  nextRoundNumber,
  core,
}) => {
  const [showModuleBreakdown, setShowModuleBreakdown] = useState(false);
  const [showMethodology, setShowMethodology] = useState(false);

  const {
    dragonSignalPct,
    tigerSignalPct,
    tieSignalPct,
    leadingSignal,
    leadingSignalColor,
    confidenceLabel,
    roundsAnalyzed,
    isEvidenceLimited,
    evidenceLimitationNote,
    isConflicted,
    conflictPenaltyApplied,
    mainFactors,
    moduleAgreement,
    moduleSignalsSummary,
    disclaimer,
  } = nextRound;

  const decision = resolveSmartOverlayDecision(nextRound);
  const hasSupportedForecast = decision.hasPrediction;

  const signalHeaderTone = hasSupportedForecast
    ? {
        blue: 'border-blue-400/50 bg-blue-950/50 text-blue-200',
        amber: 'border-amber-400/50 bg-amber-950/50 text-amber-200',
        emerald: 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200',
        slate: 'border-white/15 bg-slate-900/70 text-slate-200',
      }[leadingSignalColor]
    : 'border-white/15 bg-slate-900/70 text-slate-300';

  const consensusTextTone = {
    'HIGH CONSENSUS': 'text-emerald-300',
    'MODERATE CONSENSUS': 'text-blue-300',
    'SPLIT / CONFLICTED': 'text-amber-300',
    'INSUFFICIENT DATA': 'text-slate-400',
  }[moduleAgreement.consensusLevel || 'INSUFFICIENT DATA'];

  return (
    <section
      aria-labelledby="next-round-heading"
      className="ai-gdt-surface rounded-2xl border border-white/15 p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <div className="text-[11px] font-mono font-bold tracking-wider uppercase text-cyan-300">
            Next Round Statistical Forecast
          </div>
          <h2 id="next-round-heading" className="text-lg sm:text-xl font-bold text-white font-display mt-0.5">
            Round #{nextRoundNumber} Signal Summary
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-300 mt-1 font-mono tabular-nums">
            <span>Sample: {roundsAnalyzed} round(s)</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>{hasSupportedForecast ? `Strength: ${confidenceLabel}` : decision.statusLine}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className={consensusTextTone}>{moduleAgreement.consensusLevel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <div
            className={`px-4 py-2 rounded-xl border text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 ${signalHeaderTone}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{hasSupportedForecast ? `Signal: ${decision.compactLabel}` : decision.compactLabel}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowMethodology(!showMethodology)}
            aria-expanded={showMethodology}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-white/15 bg-slate-900/70 hover:bg-slate-800/80 text-xs text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5 text-cyan-300" />
            <span>Method</span>
          </button>
        </div>
      </div>

      {showMethodology && (
        <div className="ai-gdt-inset rounded-xl p-4 text-xs text-slate-300 space-y-2 border-cyan-400/25">
          <div className="font-semibold text-cyan-300">
            Empirical Regularization &amp; Honest Abstention
          </div>
          <p className="leading-relaxed">
            Forecasts combine recorded session frequencies, first-order Markov transitions, and recent rolling momentum only once sufficient evidence is observed.
          </p>
          <p className="text-slate-400 leading-relaxed">
            When sample size is inadequate or signals remain balanced, the engine withholds directional percentages and displays Insufficient evidence rather than surfacing theoretical prior percentages as predictions.
          </p>
        </div>
      )}

      {isConflicted && hasSupportedForecast && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-950/35 p-3.5 flex items-start gap-3 text-xs text-amber-100">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold text-amber-300">
              Conflicting Analytical Evidence {conflictPenaltyApplied > 0 ? `(-${conflictPenaltyApplied}% Signal Penalty)` : ''}
            </div>
            <p className="text-amber-100/85 leading-relaxed">
              Long-horizon frequency and short-term transition signals diverge; confidence has been reduced to reflect uncertainty.
            </p>
          </div>
        </div>
      )}

      {!hasSupportedForecast ? (
        <div className="ai-gdt-inset rounded-xl p-5 text-center space-y-2">
          <div className="text-sm font-bold text-white font-display">
            Insufficient evidence
          </div>
          <div className="text-xs font-mono text-cyan-300">
            WAITING FOR SUFFICIENT DATA
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            {roundsAnalyzed < 5
              ? `${roundsAnalyzed} of 5 verified rounds recorded. Directional estimates remain withheld until enough empirical data is collected.`
              : 'Signals are currently balanced or conflicted with no reliable edge. Abstaining rather than inventing a prediction.'}
          </p>
        </div>
      ) : (
        <>
          {isEvidenceLimited && (
            <div className="rounded-xl border border-blue-400/35 bg-blue-950/30 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-blue-100">
              <AlertCircle className="w-4 h-4 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-blue-200">Limited Evidence:</span>{' '}
                {evidenceLimitationNote}
              </div>
            </div>
          )}

          {/* Three-Way Model Allocation Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-blue-300 font-bold">DRAGON {dragonSignalPct.toFixed(1)}%</span>
              <span className="text-emerald-300 font-bold">TIE {tieSignalPct.toFixed(1)}%</span>
              <span className="text-amber-300 font-bold">TIGER {tigerSignalPct.toFixed(1)}%</span>
            </div>
            <div className="h-3.5 w-full rounded-lg bg-slate-950/90 border border-white/10 p-0.5 flex overflow-hidden">
              <div
                style={{ width: `${dragonSignalPct}%` }}
                className="h-full bg-gradient-to-r from-blue-600 to-blue-400 rounded-l transition-all duration-300"
                title={`Dragon Signal: ${dragonSignalPct}%`}
              />
              <div
                style={{ width: `${tieSignalPct}%` }}
                className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
                title={`Tie Signal: ${tieSignalPct}%`}
              />
              <div
                style={{ width: `${tigerSignalPct}%` }}
                className="h-full bg-gradient-to-r from-amber-600 to-amber-400 rounded-r transition-all duration-300"
                title={`Tiger Signal: ${tigerSignalPct}%`}
              />
            </div>
          </div>

          {/* 3 Compact Outcome Estimate Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-blue-500/35 bg-gradient-to-b from-blue-950/45 to-slate-950/80 p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-300 font-display">DRAGON 🐉</span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {core ? `${core.dragonCount}R (${core.dragonPct.toFixed(1)}%)` : 'Model Share'}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-100">
                {dragonSignalPct.toFixed(1)}%
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/35 bg-gradient-to-b from-emerald-950/45 to-slate-950/80 p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-300 font-display">TIE 🟰</span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {core ? `${core.tieCount}R (${core.tiePct.toFixed(1)}%)` : 'Model Share'}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-100">
                {tieSignalPct.toFixed(1)}%
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/35 bg-gradient-to-b from-amber-950/45 to-slate-950/80 p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-300 font-display">TIGER 🐅</span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {core ? `${core.tigerCount}R (${core.tigerPct.toFixed(1)}%)` : 'Model Share'}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-100">
                {tigerSignalPct.toFixed(1)}%
              </div>
            </div>
          </div>
        </>
      )}

      {/* Main Factors & Module Consensus */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 ai-gdt-inset rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200 font-display">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
            <span>Key Evidentiary Factors</span>
          </div>
          <ul className="space-y-1 text-xs text-slate-300">
            {mainFactors
              .filter((f) => !f.includes('46.27%'))
              .map((factor, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-amber-400 font-mono select-none">•</span>
                  <span className="leading-relaxed">{factor}</span>
                </li>
              ))}
          </ul>
        </div>

        <div className="lg:col-span-5 ai-gdt-inset rounded-xl p-4 space-y-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-200 font-display">
              <Scale className="w-3.5 h-3.5 text-blue-400" />
              <span>Consensus Audit</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{moduleAgreement.summary}</p>
          </div>

          <div className="pt-2 border-t border-white/10 text-[11px] font-mono text-slate-400 flex items-center justify-between">
            <span className="text-emerald-300 font-medium">Aligned: {moduleAgreement.agreeingCount}</span>
            <span className="text-amber-300 font-medium">Divergent: {moduleAgreement.disagreeingCount}</span>
            <span>Neutral: {moduleAgreement.neutralCount}</span>
          </div>
        </div>
      </div>

      {/* Collapsible 10-Module Breakdown */}
      <div className="ai-gdt-inset rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowModuleBreakdown(!showModuleBreakdown)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-white/5 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-amber-400" />
            <span>10-Module Breakdown ({moduleSignalsSummary?.length || 10} Modules)</span>
          </div>
          <div className="flex items-center gap-1 text-slate-400 text-xs">
            <span>{showModuleBreakdown ? 'Hide' : 'Expand'}</span>
            {showModuleBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </div>
        </button>

        {showModuleBreakdown && moduleSignalsSummary && (
          <div className="border-t border-white/10 p-3 sm:p-4 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-mono text-slate-400">
                  <th className="pb-2 font-normal">#</th>
                  <th className="pb-2 font-normal">Module</th>
                  <th className="pb-2 font-normal">Signal</th>
                  <th className="pb-2 font-normal text-right">Dragon %</th>
                  <th className="pb-2 font-normal text-right">Tiger %</th>
                  <th className="pb-2 font-normal text-right">Tie %</th>
                  <th className="pb-2 font-normal text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono text-xs">
                {moduleSignalsSummary.map((mod) => {
                  const statusTone = {
                    AGREE: 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40',
                    DISAGREE: 'bg-amber-950/60 text-amber-300 border-amber-500/40',
                    NEUTRAL: 'bg-slate-900 text-slate-400 border-slate-700',
                    INSUFFICIENT: 'bg-slate-950 text-slate-500 border-slate-800',
                  }[mod.status];

                  const leanColor =
                    mod.signal === 'DRAGON LEAN'
                      ? 'text-blue-300'
                      : mod.signal === 'TIGER LEAN'
                      ? 'text-amber-300'
                      : mod.signal === 'TIE ELEVATED'
                      ? 'text-emerald-300'
                      : 'text-slate-400';

                  const hideBaseline = mod.signal === 'INSUFFICIENT DATA';

                  return (
                    <tr key={mod.moduleId} className="hover:bg-white/5">
                      <td className="py-2.5 text-slate-500">{String(mod.moduleNumber).padStart(2, '0')}</td>
                      <td className="py-2.5 font-sans font-medium text-slate-200">{mod.moduleTitle}</td>
                      <td className={`py-2.5 font-bold ${leanColor}`}>{mod.signal}</td>
                      <td className="py-2.5 text-right text-blue-300 tabular-nums">
                        {hideBaseline ? '—' : `${mod.signals.dragonPct.toFixed(1)}%`}
                      </td>
                      <td className="py-2.5 text-right text-amber-300 tabular-nums">
                        {hideBaseline ? '—' : `${mod.signals.tigerPct.toFixed(1)}%`}
                      </td>
                      <td className="py-2.5 text-right text-emerald-300 tabular-nums">
                        {hideBaseline ? '—' : `${mod.signals.tiePct.toFixed(1)}%`}
                      </td>
                      <td className="py-2.5 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${statusTone}`}>
                          {mod.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-white/10 flex items-center justify-between flex-wrap gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2 text-amber-300/90">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{disclaimer}</span>
        </div>
        <span className="text-[11px] font-mono">Confidence cap: 85.0%</span>
      </div>
    </section>
  );
};
