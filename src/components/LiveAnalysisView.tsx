import React, { useState } from 'react';
import { RotateCcw, AlertCircle } from 'lucide-react';
import {
  AnalyticalModuleOutput,
  FullAnalysisReport,
  Outcome,
  SessionData,
  SignalDirection,
} from '../engine/types';
import { SmartAnalysisPanel } from './SmartAnalysisPanel';

interface LiveAnalysisViewProps {
  session: SessionData;
  analysis: FullAnalysisReport;
  isBusy: boolean;
  onRecordResult: (outcome: Outcome) => Promise<void>;
  onUndoLast: () => Promise<void>;
}

export const LiveAnalysisView: React.FC<LiveAnalysisViewProps> = ({
  session,
  analysis,
  isBusy,
  onRecordResult,
  onUndoLast,
}) => {
  const [filterMode, setFilterMode] = useState<'ALL' | 'DIRECTIONAL' | 'INSUFFICIENT'>('ALL');
  const isPaused = session.status === 'PAUSED';

  const filteredModules = analysis.modules.filter((m) => {
    if (filterMode === 'DIRECTIONAL') {
      return (
        m.signal === 'DRAGON LEAN' ||
        m.signal === 'TIGER LEAN' ||
        m.signal === 'TIE ELEVATED'
      );
    }
    if (filterMode === 'INSUFFICIENT') {
      return m.signal === 'INSUFFICIENT DATA';
    }
    return true;
  });

  const getSignalStyling = (sig: SignalDirection) => {
    switch (sig) {
      case 'DRAGON LEAN':
        return 'text-blue-300 border-blue-500/40 bg-blue-950/30';
      case 'TIGER LEAN':
        return 'text-amber-300 border-amber-500/40 bg-amber-950/30';
      case 'TIE ELEVATED':
        return 'text-emerald-300 border-emerald-500/40 bg-emerald-950/30';
      case 'NEUTRAL / BALANCED':
        return 'text-slate-200 border-slate-700 bg-slate-900/60';
      case 'INSUFFICIENT DATA':
      default:
        return 'text-slate-400 border-slate-800 bg-slate-950/60';
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Top Deck */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display">
            Live Multi-Module Analytical Console
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400 mt-1 font-mono tabular-nums">
            <span>Session: {session.sessionId}</span>
            <span aria-hidden="true">·</span>
            <span>Rounds: {analysis.core.totalRounds}</span>
            <span aria-hidden="true">·</span>
            <span>
              Active Modules:{' '}
              {analysis.modules.filter((m) => m.signal !== 'INSUFFICIENT DATA').length}/10
            </span>
            <span aria-hidden="true">·</span>
            <span>Conflicts: {analysis.contradictions.length}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy || isPaused}
            onClick={() => onRecordResult('DRAGON')}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-blue-500/60 bg-blue-600/25 hover:bg-blue-600/40 disabled:opacity-40 text-xs font-bold text-blue-200 font-display whitespace-nowrap transition-colors"
          >
            + DRAGON
          </button>
          <button
            type="button"
            disabled={isBusy || isPaused}
            onClick={() => onRecordResult('TIGER')}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-amber-500/60 bg-amber-500/25 hover:bg-amber-500/40 disabled:opacity-40 text-xs font-bold text-amber-200 font-display whitespace-nowrap transition-colors"
          >
            + TIGER
          </button>
          <button
            type="button"
            disabled={isBusy || isPaused}
            onClick={() => onRecordResult('TIE')}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-emerald-500/60 bg-emerald-600/25 hover:bg-emerald-600/40 disabled:opacity-40 text-xs font-bold text-emerald-200 font-display whitespace-nowrap transition-colors"
          >
            + TIE
          </button>
          <button
            type="button"
            disabled={isBusy || analysis.core.totalRounds === 0}
            onClick={onUndoLast}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
        </div>
      </div>

      {/* Dedicated Smart Analysis Panel */}
      <SmartAnalysisPanel
        nextRound={analysis.nextRound}
        core={analysis.core}
        roundNumber={analysis.core.totalRounds + 1}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0B1120] border border-slate-800">
          <button
            type="button"
            onClick={() => setFilterMode('ALL')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              filterMode === 'ALL'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All 10 Modules ({analysis.modules.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('DIRECTIONAL')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              filterMode === 'DIRECTIONAL'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Directional Signals (
            {
              analysis.modules.filter(
                (m) =>
                  m.signal === 'DRAGON LEAN' ||
                  m.signal === 'TIGER LEAN' ||
                  m.signal === 'TIE ELEVATED'
              ).length
            }
            )
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('INSUFFICIENT')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              filterMode === 'INSUFFICIENT'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Insufficient Data (
            {analysis.modules.filter((m) => m.signal === 'INSUFFICIENT DATA').length})
          </button>
        </div>

        <p className="text-xs text-slate-400">
          Every module computes independently from user-recorded session data.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {filteredModules.map((mod: AnalyticalModuleOutput) => {
          const isInsufficient = mod.signal === 'INSUFFICIENT DATA';
          return (
            <div
              key={mod.moduleId}
              className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
                  <div>
                    <div className="text-xs text-slate-400 font-medium">
                      {String(mod.moduleNumber).padStart(2, '0')}. {mod.category}
                    </div>
                    <h2 className="text-base font-bold text-white font-display mt-0.5">
                      {mod.title}
                    </h2>
                  </div>

                  <div
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold whitespace-nowrap ${getSignalStyling(
                      mod.signal
                    )}`}
                  >
                    {mod.signal}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400 font-mono tabular-nums">
                  <span>Data Quality: {mod.dataQuality}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sample: {mod.sampleSize.current}/{mod.sampleSize.minimumRequired} min
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Strength: {mod.confidenceLabel}</span>
                </div>

                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {mod.metrics.map((metric, idx) => (
                    <div
                      key={idx}
                      className="border-l-2 border-slate-800 pl-2.5 py-0.5"
                    >
                      <dt className="text-[11px] text-slate-400 truncate">{metric.label}</dt>
                      <dd className="text-xs font-mono tabular-nums font-semibold text-slate-100 mt-0.5 truncate">
                        {metric.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {mod.independentSignals && (
                  <div className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
                      <span className="text-slate-400">Independent Signal Vector:</span>
                      <div className="flex items-center gap-2.5 font-bold tabular-nums">
                        <span className="text-blue-400">D: {mod.independentSignals.dragonPct.toFixed(1)}%</span>
                        <span className="text-emerald-400">Tie: {mod.independentSignals.tiePct.toFixed(1)}%</span>
                        <span className="text-amber-400">T: {mod.independentSignals.tigerPct.toFixed(1)}%</span>
                      </div>
                    </div>
                    <div className="h-2 w-full rounded bg-slate-950 border border-slate-800 flex overflow-hidden">
                      <div
                        style={{ width: `${mod.independentSignals.dragonPct}%` }}
                        className="h-full bg-blue-500 transition-all duration-300"
                        title={`Dragon: ${mod.independentSignals.dragonPct}%`}
                      />
                      <div
                        style={{ width: `${mod.independentSignals.tiePct}%` }}
                        className="h-full bg-emerald-500 transition-all duration-300"
                        title={`Tie: ${mod.independentSignals.tiePct}%`}
                      />
                      <div
                        style={{ width: `${mod.independentSignals.tigerPct}%` }}
                        className="h-full bg-amber-500 transition-all duration-300"
                        title={`Tiger: ${mod.independentSignals.tigerPct}%`}
                      />
                    </div>
                  </div>
                )}

                <div className="pt-2">
                  <div className="text-xs font-semibold text-slate-300 mb-1.5">
                    Supporting Evidence
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    {mod.supportingEvidence.map((ev, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-slate-500 font-mono select-none">•</span>
                        <span>{ev}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/70 text-[11px] text-slate-400 space-y-1">
                <div className="font-semibold text-slate-300">Methodological Limitations:</div>
                {mod.limitations.map((lim, i) => (
                  <p key={i} className="leading-relaxed">
                    {lim}
                  </p>
                ))}
                {isInsufficient && (
                  <div className="flex items-center gap-1.5 text-amber-400/90 pt-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Record {Math.max(1, mod.sampleSize.minimumRequired - mod.sampleSize.current)}{' '}
                      additional round(s) to unlock this module.
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
