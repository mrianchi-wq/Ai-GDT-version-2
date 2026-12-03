import React from 'react';
import { Eye, GraduationCap, Layers, Minimize2, Maximize2, MousePointerClick } from 'lucide-react';
import { FullAnalysisReport, SessionData } from '../engine/types';
import { resolveSmartOverlayDecision } from '../engine/smartOverlay';

interface DashboardViewProps {
  session: SessionData;
  analysis: FullAnalysisReport;
  isBusy: boolean;
  isOverlayEnabled: boolean;
  isOverlayMinimized: boolean;
  isTouchThroughEnabled: boolean;
  onToggleOverlay: (enable: boolean) => void;
  onSetOverlayMinimized: (minimized: boolean) => void;
  onSetTouchThrough: (enabled: boolean) => void;
  onToggleObservation: (enable: boolean) => Promise<void>;
  onToggleLearningMode: (enable: boolean) => Promise<void>;
}

const SwitchPill: React.FC<{
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
  accent?: 'cyan' | 'emerald' | 'violet';
}> = ({ checked, disabled, label, onToggle, accent = 'cyan' }) => {
  const activeTrack =
    accent === 'cyan'
      ? 'bg-cyan-500 border-cyan-300/70'
      : accent === 'emerald'
      ? 'bg-emerald-500 border-emerald-300/70'
      : 'bg-violet-500 border-violet-300/70';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`min-h-[44px] px-3 rounded-full flex items-center gap-2.5 border transition-colors shrink-0 disabled:opacity-50 ${
        checked
          ? `${activeTrack} text-slate-950`
          : 'bg-slate-900/90 border-white/20 text-slate-200 hover:bg-slate-800/90'
      }`}
    >
      <span className="text-xs font-mono font-bold tracking-wider">
        {checked ? 'ON' : 'OFF'}
      </span>
      <span
        aria-hidden="true"
        className={`w-10 h-5 rounded-full p-0.5 flex items-center transition-colors ${
          checked ? 'bg-slate-950/35 justify-end' : 'bg-slate-700/80 justify-start'
        }`}
      >
        <span className="w-4 h-4 rounded-full bg-white shadow" />
      </span>
    </button>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  session,
  analysis,
  isBusy,
  isOverlayEnabled,
  isOverlayMinimized,
  isTouchThroughEnabled,
  onToggleOverlay,
  onSetOverlayMinimized,
  onSetTouchThrough,
  onToggleObservation,
  onToggleLearningMode,
}) => {
  const decision = resolveSmartOverlayDecision(analysis.nextRound);
  const isObserving = session.status === 'ACTIVE';
  const learningCfg = session.learningModeConfig || {
    isEnabled: false,
    minimumDurationMinutes: 30,
    suppressSuggestions: false,
    roundsCollectedDuringLearning: 0,
    totalElapsedSeconds: 0,
  };

  const activeElapsedSec =
    learningCfg.isEnabled && learningCfg.startedAt
      ? Math.max(0, Math.floor((Date.now() - Date.parse(learningCfg.startedAt)) / 1000))
      : 0;
  const totalElapsedMin = Math.floor(((learningCfg.totalElapsedSeconds || 0) + activeElapsedSec) / 60);

  const predictionBorder = !decision.hasPrediction
    ? 'border-white/15'
    : decision.outcome === 'DRAGON'
    ? 'border-blue-400/50'
    : decision.outcome === 'TIGER'
    ? 'border-amber-400/50'
    : 'border-emerald-400/50';

  const predictionTextTone = !decision.hasPrediction
    ? 'text-white'
    : decision.outcome === 'DRAGON'
    ? 'text-blue-200'
    : decision.outcome === 'TIGER'
    ? 'text-amber-200'
    : 'text-emerald-200';

  return (
    <div className="max-w-2xl mx-auto py-3 sm:py-6 space-y-5">
      {/* Minimal Live Smart AI Signal Card (Synced with Floating Overlay) */}
      <section
        aria-label="Smart AI Live Output"
        className={`ai-gdt-surface rounded-3xl p-6 sm:p-7 text-center space-y-2 ${predictionBorder}`}
      >
        <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-cyan-300">
          Smart AI Live · Round #{analysis.core.totalRounds + 1}
        </div>

        {decision.hasPrediction ? (
          <div className={`text-3xl sm:text-4xl font-bold font-display tracking-wide ${predictionTextTone}`}>
            {decision.compactLabel}
          </div>
        ) : (
          <div className="space-y-1">
            <div className="text-2xl sm:text-3xl font-bold font-display text-white">
              Insufficient evidence
            </div>
            <div className="text-xs font-mono text-cyan-300 tracking-wider">
              WAITING FOR SUFFICIENT DATA
            </div>
          </div>
        )}

        <p className="text-xs text-slate-300 pt-1">
          {decision.statusLine}
        </p>
      </section>

      {/* Simple Control Centre — Three Essential ON/OFF Switches */}
      <section aria-label="Control Centre" className="space-y-3.5">
        {/* 1. Primary Control: FLOATING OVERLAY */}
        <div className="ai-gdt-surface-primary rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                <Layers className="w-6 h-6 text-cyan-300" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-white font-display tracking-wide">
                  FLOATING OVERLAY
                </h1>
                <p className="text-xs text-slate-300 mt-0.5">
                  {isOverlayEnabled
                    ? 'Active — synced live with Smart AI engine'
                    : 'Primary Smart AI floating prediction overlay'}
                </p>
              </div>
            </div>

            <SwitchPill
              checked={isOverlayEnabled}
              label="FLOATING OVERLAY"
              accent="cyan"
              onToggle={() => onToggleOverlay(!isOverlayEnabled)}
            />
          </div>

          {isOverlayEnabled && (
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSetTouchThrough(!isTouchThroughEnabled)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors ${
                  isTouchThroughEnabled
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-slate-900/70 text-slate-200 hover:bg-slate-800/80'
                }`}
              >
                <MousePointerClick className="w-4 h-4 shrink-0" />
                <span>Touch-Through: {isTouchThroughEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => onSetOverlayMinimized(!isOverlayMinimized)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/70 hover:bg-slate-800/80 text-xs font-semibold text-slate-200 flex items-center gap-2 transition-colors"
              >
                {isOverlayMinimized ? (
                  <>
                    <Maximize2 className="w-4 h-4 shrink-0 text-cyan-300" />
                    <span>Expand Overlay</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-4 h-4 shrink-0 text-cyan-300" />
                    <span>Minimize Overlay</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* 2. OBSERVATION MODE */}
        <div className="ai-gdt-surface rounded-2xl p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Eye className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white font-display tracking-wide">
                OBSERVATION MODE
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {isObserving
                  ? `Live observation active · ${analysis.core.totalRounds} rounds recorded`
                  : 'Paused — session data preserved'}
              </p>
            </div>
          </div>

          <SwitchPill
            checked={isObserving}
            disabled={isBusy}
            label="OBSERVATION MODE"
            accent="emerald"
            onToggle={() => onToggleObservation(!isObserving)}
          />
        </div>

        {/* 3. LEARNING MODE */}
        <div className="ai-gdt-surface rounded-2xl p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-violet-500/15 border border-violet-400/35 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5 text-violet-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white font-display tracking-wide">
                LEARNING MODE
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {learningCfg.isEnabled
                  ? `Active (${totalElapsedMin}/${learningCfg.minimumDurationMinutes}m minimum)`
                  : 'Off by default — turn on to calibrate'}
              </p>
            </div>
          </div>

          <SwitchPill
            checked={learningCfg.isEnabled}
            disabled={isBusy}
            label="LEARNING MODE"
            accent="violet"
            onToggle={() => onToggleLearningMode(!learningCfg.isEnabled)}
          />
        </div>
      </section>
    </div>
  );
};
