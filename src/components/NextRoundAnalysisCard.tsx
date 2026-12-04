import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Scale,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { NextRoundAnalysis } from '../engine/types';

interface NextRoundAnalysisCardProps {
  nextRound: NextRoundAnalysis;
  nextRoundNumber: number;
}

export const NextRoundAnalysisCard: React.FC<NextRoundAnalysisCardProps> = ({
  nextRound,
  nextRoundNumber,
}) => {
  const [showModuleBreakdown, setShowModuleBreakdown] = useState(false);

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
    conflictPenaltyApplied,
    mainFactors,
    moduleAgreement,
    moduleSignalsSummary,
    disclaimer,
  } = nextRound;

  const badgeStyle = {
    blue: 'border-blue-500/60 bg-blue-950/40 text-blue-300 ring-1 ring-blue-500/30',
    amber: 'border-amber-500/60 bg-amber-950/40 text-amber-300 ring-1 ring-amber-500/30',
    emerald: 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300 ring-1 ring-emerald-500/30',
    slate: 'border-slate-700 bg-slate-900/60 text-slate-300',
  }[leadingSignalColor];

  const consensusBadgeStyle = {
    'HIGH CONSENSUS': 'bg-emerald-950/50 border-emerald-500/50 text-emerald-300',
    'MODERATE CONSENSUS': 'bg-blue-950/50 border-blue-500/50 text-blue-300',
    'SPLIT / CONFLICTED': 'bg-amber-950/50 border-amber-500/50 text-amber-300 animate-pulse',
    'INSUFFICIENT DATA': 'bg-slate-900/50 border-slate-700 text-slate-400',
  }[moduleAgreement.consensusLevel || 'INSUFFICIENT DATA'];

  return (
    <section
      aria-labelledby="next-round-heading"
      className="rounded-2xl border-2 border-amber-500/40 bg-gradient-to-b from-[#0F172A] via-[#0B1120] to-[#070B14] p-5 sm:p-6 shadow-xl shadow-black/50 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-amber-400">
              Master Statistical Decision Engine
            </span>
          </div>
          <h2 id="next-round-heading" className="text-lg sm:text-xl font-bold text-white font-display mt-0.5">
            NEXT ROUND ANALYSIS — Round #{nextRoundNumber}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            <span>Rounds Analyzed: {roundsAnalyzed}</span>
            <span aria-hidden="true">·</span>
            <span>Strength: {confidenceLabel}</span>
          </div>
        </div>

        {/* Current Leading Signal Badge & Consensus */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <span
            className={`px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold uppercase tracking-wider ${consensusBadgeStyle}`}
          >
            {moduleAgreement.consensusLevel}
          </span>
          <div
            className={`px-4 py-2 rounded-xl border text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 ${badgeStyle}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Leading Signal: {leadingSignal}</span>
          </div>
        </div>
      </div>

      {/* Conflicting Evidence Notice (When modules disagree) */}
      {isConflicted && (
        <div className="rounded-xl border border-amber-500/60 bg-amber-950/30 p-3.5 flex items-start gap-3 text-xs text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-amber-300 uppercase tracking-wide flex items-center gap-2">
              <span>Conflicting Analytical Evidence Detected</span>
              {conflictPenaltyApplied > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-900/60 text-[10px] text-amber-300 font-mono">
                  Signal Strength Reduced -{conflictPenaltyApplied}%
                </span>
              )}
            </div>
            <p className="text-amber-200/90 leading-relaxed">
              Analytical modules disagree on directional leaning. When macro session frequency and short-term transition cadence diverge, the Master Decision layer penalizes confidence to reflect real-world uncertainty.
            </p>
          </div>
        </div>
      )}

      {/* Limited Evidence Notice */}
      {isEvidenceLimited && (
        <div className="rounded-xl border border-blue-500/40 bg-blue-950/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-blue-200">
          <AlertCircle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-blue-300">Limited Evidence Warning:</span>{' '}
            {evidenceLimitationNote} Signals are regularized against the 8-deck theoretical baseline and do not represent strong certainty.
          </div>
        </div>
      )}

      {/* 3-Way Statistical Signal Gauge (Dragon, Tiger, Tie) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-300 font-mono tabular-nums">
          <span className="text-blue-400 font-bold">DRAGON MODEL SHARE: {dragonSignalPct.toFixed(1)}%</span>
          <span className="text-emerald-400 font-bold">TIE MODEL SHARE: {tieSignalPct.toFixed(1)}%</span>
          <span className="text-amber-400 font-bold">TIGER MODEL SHARE: {tigerSignalPct.toFixed(1)}%</span>
        </div>

        {/* Proportional Signal Bar */}
        <div className="h-5 w-full rounded-xl bg-slate-950 border border-slate-800 p-0.5 flex overflow-hidden">
          <div
            style={{ width: `${dragonSignalPct}%` }}
            className="h-full bg-gradient-to-r from-blue-600 to-blue-500 rounded-l-lg transition-all duration-300"
            title={`Dragon Signal: ${dragonSignalPct}%`}
          />
          <div
            style={{ width: `${tieSignalPct}%` }}
            className="h-full bg-gradient-to-r from-emerald-600 to-emerald-500 transition-all duration-300"
            title={`Tie Signal: ${tieSignalPct}%`}
          />
          <div
            style={{ width: `${tigerSignalPct}%` }}
            className="h-full bg-gradient-to-r from-amber-600 to-amber-500 rounded-r-lg transition-all duration-300"
            title={`Tiger Signal: ${tigerSignalPct}%`}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span>Weighted ensemble of analytical modules</span>
          <span>Normalized model allocation: 100.0%</span>
        </div>
      </div>

      {/* 3 Metric Cards for Dragon, Tiger, and Tie Signals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Dragon Card */}
        <div className="rounded-xl border border-blue-500/30 bg-blue-950/20 p-3.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-300 font-display">DRAGON SIGNAL</span>
            <span className="text-[10px] font-mono text-blue-400">MODEL SHARE</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-200">
            {dragonSignalPct.toFixed(1)}%
          </div>
          <p className="text-[11px] text-slate-400 leading-tight">
            Weighted model allocation using historical frequencies, transitions, and run cadence; not a calibrated probability.
          </p>
        </div>

        {/* Tiger Card */}
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-300 font-display">TIGER SIGNAL</span>
            <span className="text-[10px] font-mono text-amber-400">MODEL SHARE</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-200">
            {tigerSignalPct.toFixed(1)}%
          </div>
          <p className="text-[11px] text-slate-400 leading-tight">
            Weighted model allocation using statistical tests, streak history, and scenario projections; not a calibrated probability.
          </p>
        </div>

        {/* Tie Card */}
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-300 font-display">TIE SIGNAL</span>
            <span className="text-[10px] font-mono text-emerald-400">MODEL SHARE</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-200">
            {tieSignalPct.toFixed(1)}%
          </div>
          <p className="text-[11px] text-slate-400 leading-tight">
            Theoretical baseline reference with historical tie-frequency adjustments; not a calibrated probability.
          </p>
        </div>
      </div>

      {/* Main Analytical Factors & Module Agreement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
        {/* Left 7 Cols: Main Factors */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#070B14]/80 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200 font-display">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
            <span>Main Mathematical &amp; Sequence Factors</span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {mainFactors.map((factor, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-amber-400 font-mono select-none">•</span>
                <span className="leading-relaxed">{factor}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Right 5 Cols: Module Agreement / Disagreement Audit */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#070B14]/80 p-4 space-y-2 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-200 font-display">
              <Scale className="w-3.5 h-3.5 text-blue-400" />
              <span>Module Consensus &amp; Disagreement Audit</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {moduleAgreement.summary}
            </p>
            {moduleAgreement.conflictingDetails && moduleAgreement.conflictingDetails.length > 0 && (
              <div className="rounded-lg border border-amber-900/50 bg-amber-950/30 p-2.5 text-[11px] text-slate-300 space-y-1">
                <div className="font-semibold text-amber-400 flex items-center gap-1.5">
                  <AlertCircle className="w-3 h-3 text-amber-400" />
                  <span>Directional Conflict Breakdown:</span>
                </div>
                {moduleAgreement.conflictingDetails.map((conf, i) => (
                  <div key={i} className="text-amber-200/90 flex items-start gap-1.5 font-mono text-[10px]">
                    <span>–</span>
                    <span>{conf}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 flex items-center justify-between">
            <span className="text-emerald-400 font-medium">Aligned: {moduleAgreement.agreeingCount}</span>
            <span className="text-amber-400 font-medium">Divergent: {moduleAgreement.disagreeingCount}</span>
            <span>Neutral: {moduleAgreement.neutralCount}</span>
          </div>
        </div>
      </div>

      {/* Collapsible 10-Module Independent Signals Audit Table */}
      <div className="rounded-xl border border-slate-800 bg-[#070B14]/90 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowModuleBreakdown(!showModuleBreakdown)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-slate-900/50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-amber-400" />
            <span>Independent Signals from All 10 Analytical Modules</span>
            <span className="text-[11px] text-slate-400 font-mono">
              ({moduleSignalsSummary?.length || 10} modules evaluated)
            </span>
          </div>
          <div className="flex items-center gap-1 text-slate-400 text-xs">
            <span>{showModuleBreakdown ? 'Hide Breakdown' : 'View Independent Signals'}</span>
            {showModuleBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </div>
        </button>

        {showModuleBreakdown && moduleSignalsSummary && (
          <div className="border-t border-slate-800/80 p-3 sm:p-4 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                  <th className="pb-2 font-normal">#</th>
                  <th className="pb-2 font-normal">Analytical Module</th>
                  <th className="pb-2 font-normal">Independent Lean</th>
                  <th className="pb-2 font-normal text-right">Dragon %</th>
                  <th className="pb-2 font-normal text-right">Tiger %</th>
                  <th className="pb-2 font-normal text-right">Tie %</th>
                  <th className="pb-2 font-normal text-center">Consensus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono text-xs">
                {moduleSignalsSummary.map((mod) => {
                  const statusBadge = {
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

                  return (
                    <tr key={mod.moduleId} className="hover:bg-slate-900/40">
                      <td className="py-2.5 text-slate-500">{String(mod.moduleNumber).padStart(2, '0')}</td>
                      <td className="py-2.5 font-sans font-medium text-slate-200">
                        {mod.moduleTitle}
                      </td>
                      <td className={`py-2.5 font-bold ${leanColor}`}>{mod.signal}</td>
                      <td className="py-2.5 text-right text-blue-400 tabular-nums">
                        {mod.signals.dragonPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right text-amber-400 tabular-nums">
                        {mod.signals.tigerPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right text-emerald-400 tabular-nums">
                        {mod.signals.tiePct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold tracking-wide ${statusBadge}`}
                        >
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

      {/* Mandatory Disclaimer Footer */}
      <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between flex-wrap gap-2 text-xs">
        <div className="flex items-center gap-2 text-amber-300/90 font-medium">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{disclaimer}</span>
        </div>
        <div className="text-[11px] text-slate-500 font-mono">
          Confidence ceiling: 85.0% max (absolute certainty mathematically impossible)
        </div>
      </div>
    </section>
  );
};
