import React, { useState } from 'react';
import { RotateCcw, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import {
  AnalyticalModuleOutput,
  FullAnalysisReport,
  Outcome,
  SessionData,
  SignalDirection,
  UserProfile,
} from '../engine/types';
import { resolveSmartOverlayDecision } from '../engine/smartOverlay';
import { DataQualityBar } from './DataQualityBar';
import { SmartAnalysisPanel } from './SmartAnalysisPanel';
import { StatisticsView } from './StatisticsView';
import { PatternsView } from './PatternsView';
import { SequencesView } from './SequencesView';
import { LearningView } from './LearningView';
import { CompanionAndroidView } from './CompanionAndroidView';

export type AnalysisSubTab =
  | 'MODULES'
  | 'STATISTICS'
  | 'PATTERNS'
  | 'SEQUENCES'
  | 'LEARNING'
  | 'ANDROID';

interface LiveAnalysisViewProps {
  session: SessionData;
  analysis: FullAnalysisReport;
  user: UserProfile;
  isBusy: boolean;
  isOffline?: boolean;
  onRecordResult: (outcome: Outcome) => Promise<void>;
  onUndoLast: () => Promise<void>;
  onOpenImport: () => void;
  onRefreshSession: () => void;
}

export const LiveAnalysisView: React.FC<LiveAnalysisViewProps> = ({
  session,
  analysis,
  user,
  isBusy,
  isOffline = false,
  onRecordResult,
  onUndoLast,
  onOpenImport,
  onRefreshSession,
}) => {
  const [showDetailed, setShowDetailed] = useState(false);
  const [subTab, setSubTab] = useState<AnalysisSubTab>('MODULES');
  const [filterMode, setFilterMode] = useState<'ALL' | 'DIRECTIONAL' | 'INSUFFICIENT'>('ALL');
  const isPaused = session.status === 'PAUSED';
  const isOwner = user.role === 'OWNER_ADMIN';

  const decision = resolveSmartOverlayDecision(analysis.nextRound);
  const { core } = analysis;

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
        return 'text-blue-200 border-blue-400/45 bg-blue-950/40';
      case 'TIGER LEAN':
        return 'text-amber-200 border-amber-400/45 bg-amber-950/40';
      case 'TIE ELEVATED':
        return 'text-emerald-200 border-emerald-400/45 bg-emerald-950/40';
      case 'NEUTRAL / BALANCED':
        return 'text-slate-200 border-white/15 bg-slate-900/70';
      case 'INSUFFICIENT DATA':
      default:
        return 'text-slate-400 border-white/10 bg-slate-950/70';
    }
  };

  const subTabs: Array<{ id: AnalysisSubTab; label: string }> = [
    { id: 'MODULES', label: '10 Modules' },
    { id: 'STATISTICS', label: 'Statistics' },
    { id: 'PATTERNS', label: 'Patterns' },
    { id: 'SEQUENCES', label: 'Sequences' },
    { id: 'LEARNING', label: 'Learning' },
    { id: 'ANDROID', label: 'Companion' },
  ];

  return (
    <div className="space-y-5">
      {/* Simple Default Summary View */}
      <div className="ai-gdt-surface rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h1 className="text-xl font-bold text-white font-display">
              Analysis Summary
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              {core.totalRounds} recorded rounds in {session.name}
            </p>
          </div>

          <div className="px-4 py-2 rounded-xl border border-white/15 bg-slate-950/60 text-xs font-mono font-bold text-cyan-200 self-start sm:self-center">
            {decision.hasPrediction ? decision.compactLabel : 'Insufficient evidence'}
          </div>
        </div>

        {/* Simple D / Tie / T Summary */}
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="ai-gdt-inset rounded-2xl p-3.5">
            <div className="text-xs font-bold text-blue-300 font-display">DRAGON 🐉</div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">
              {core.dragonCount}
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {core.totalRounds > 0 ? `${core.dragonPct.toFixed(1)}%` : '—'}
            </div>
          </div>

          <div className="ai-gdt-inset rounded-2xl p-3.5">
            <div className="text-xs font-bold text-emerald-300 font-display">TIE 🟰</div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">
              {core.tieCount}
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {core.totalRounds > 0 ? `${core.tiePct.toFixed(1)}%` : '—'}
            </div>
          </div>

          <div className="ai-gdt-inset rounded-2xl p-3.5">
            <div className="text-xs font-bold text-amber-300 font-display">TIGER 🐅</div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">
              {core.tigerCount}
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {core.totalRounds > 0 ? `${core.tigerPct.toFixed(1)}%` : '—'}
            </div>
          </div>
        </div>

        {/* Quick Outcome Input & Undo */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy || isPaused}
              onClick={() => onRecordResult('DRAGON')}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-blue-400/50 bg-blue-600/25 hover:bg-blue-600/40 disabled:opacity-40 text-xs font-bold text-blue-200 font-display whitespace-nowrap transition-colors"
            >
              + DRAGON
            </button>
            <button
              type="button"
              disabled={isBusy || isPaused}
              onClick={() => onRecordResult('TIE')}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-emerald-400/50 bg-emerald-600/25 hover:bg-emerald-600/40 disabled:opacity-40 text-xs font-bold text-emerald-200 font-display whitespace-nowrap transition-colors"
            >
              + TIE
            </button>
            <button
              type="button"
              disabled={isBusy || isPaused}
              onClick={() => onRecordResult('TIGER')}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-amber-400/50 bg-amber-500/25 hover:bg-amber-500/40 disabled:opacity-40 text-xs font-bold text-amber-200 font-display whitespace-nowrap transition-colors"
            >
              + TIGER
            </button>
            <button
              type="button"
              disabled={isBusy || core.totalRounds === 0}
              onClick={onUndoLast}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowDetailed(!showDetailed)}
            aria-expanded={showDetailed}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <span>{showDetailed ? 'Hide Detailed Analysis' : 'Show Detailed Analysis'}</span>
            {showDetailed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expanded Detailed Analytics (Hidden by default for ordinary users) */}
      {showDetailed && (
        <div className="space-y-5">
          <DataQualityBar report={analysis.dataQuality} isOfflineFallback={isOffline} />

          <div className="ai-gdt-surface rounded-2xl p-3 sm:p-4 flex flex-wrap items-center gap-1.5">
            {subTabs.map((item) => {
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-blue-600/80 to-indigo-600/80 text-white border border-blue-400/40 shadow-sm'
                      : 'bg-slate-900/70 text-slate-300 border border-white/10 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {subTab === 'MODULES' && (
            <div className="space-y-5">
              <SmartAnalysisPanel
                nextRound={analysis.nextRound}
                core={analysis.core}
                roundNumber={analysis.core.totalRounds + 1}
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="ai-gdt-inset flex items-center gap-1 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setFilterMode('ALL')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      filterMode === 'ALL'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All ({analysis.modules.length})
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
                    Directional (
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
                    Insufficient (
                    {analysis.modules.filter((m) => m.signal === 'INSUFFICIENT DATA').length})
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {filteredModules.map((mod: AnalyticalModuleOutput) => {
                  const isInsufficient = mod.signal === 'INSUFFICIENT DATA';
                  return (
                    <div
                      key={mod.moduleId}
                      className="ai-gdt-surface rounded-2xl p-5 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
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

                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                          {mod.metrics.map((metric, idx) => (
                            <div
                              key={idx}
                              className="ai-gdt-inset rounded-lg px-2.5 py-2"
                            >
                              <dt className="text-[11px] text-slate-400 truncate">{metric.label}</dt>
                              <dd className="text-xs font-mono tabular-nums font-semibold text-slate-100 mt-0.5 truncate">
                                {metric.value}
                              </dd>
                            </div>
                          ))}
                        </dl>

                        <div className="pt-1">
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

                      {isInsufficient && (
                        <div className="flex items-center gap-1.5 text-amber-300 pt-2 border-t border-white/10 text-xs font-medium">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Record {Math.max(1, mod.sampleSize.minimumRequired - mod.sampleSize.current)}{' '}
                            more round(s) to unlock this module.
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {subTab === 'STATISTICS' && (
            <StatisticsView
              session={session}
              analysis={analysis}
              onOpenImport={onOpenImport}
            />
          )}

          {subTab === 'PATTERNS' && (
            <PatternsView session={session} analysis={analysis} />
          )}

          {subTab === 'SEQUENCES' && (
            <SequencesView session={session} analysis={analysis} />
          )}

          {subTab === 'LEARNING' && (
            <LearningView session={session} analysis={analysis} />
          )}

          {subTab === 'ANDROID' && (
            <CompanionAndroidView
              session={session}
              onRefreshSession={onRefreshSession}
              isBusy={isBusy}
              isOwner={isOwner}
            />
          )}
        </div>
      )}
    </div>
  );
};
