import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Trash2,
  PlusCircle,
  History,
  Upload,
  Download,
  ArrowRight,
} from 'lucide-react';
import { BrandBannerCard } from './BrandMark';
import { NextRoundAnalysisCard } from './NextRoundAnalysisCard';
import { SmartAnalysisPanel } from './SmartAnalysisPanel';
import { FullAnalysisReport, Outcome, SessionData } from '../engine/types';

interface DashboardViewProps {
  session: SessionData;
  sessionsList: SessionData[];
  analysis: FullAnalysisReport;
  isBusy: boolean;
  onRecordResult: (outcome: Outcome) => Promise<void>;
  onStartSession: () => Promise<void>;
  onPauseSession: () => Promise<void>;
  onResumeSession: () => Promise<void>;
  onUndoLast: () => Promise<void>;
  onClearSession: () => Promise<void>;
  onNewSession: () => Promise<void>;
  onSwitchSession: (sessionId: string) => void;
  onNavigateTab: (tab: string) => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  session,
  sessionsList,
  analysis,
  isBusy,
  onRecordResult,
  onStartSession,
  onPauseSession,
  onResumeSession,
  onUndoLast,
  onClearSession,
  onNewSession,
  onSwitchSession,
  onNavigateTab,
  onOpenImport,
  onOpenExport,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const { core, nextRound } = analysis;
  const currentRoundNumber = core.totalRounds + 1;
  const isPaused = session.status === 'PAUSED';

  const recentRounds = [...session.rounds].slice(-18).reverse();

  return (
    <div className="space-y-6">
      {/* Official AI GDT Header Banner */}
      <BrandBannerCard />

      {/* PROMINENT NEXT ROUND ANALYSIS SECTION (Upgraded Core Feature) */}
      <NextRoundAnalysisCard
        nextRound={nextRound}
        nextRoundNumber={currentRoundNumber}
      />

      {/* SMART ANALYSIS PANEL (Separate Dragon, Tiger, Tie Estimates with sample size & explanations) */}
      <SmartAnalysisPanel
        nextRound={nextRound}
        core={core}
        roundNumber={currentRoundNumber}
      />

      {/* Session Identity + Primary Entry Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Cols: Result Recording Deck & Controls */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 flex flex-col justify-between space-y-5">
          {/* Session Meta Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                <span>Current Session:</span>
                <strong className="text-slate-100 font-semibold">{session.name}</strong>
                <span aria-hidden="true">·</span>
                <span>Session ID:</span>
                <span className="font-mono text-amber-400">{session.sessionId}</span>
                <span aria-hidden="true">·</span>
                <span>Status:</span>
                <span
                  className={`font-mono font-semibold ${
                    isPaused ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {session.status}
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 font-mono tabular-nums">
                <span>Current Round: #{currentRoundNumber}</span>
                <span aria-hidden="true">·</span>
                <span>Total Recorded Rounds: {core.totalRounds}</span>
              </div>
            </div>

            {sessionsList.length > 1 && (
              <div className="flex items-center gap-2">
                <label htmlFor="session-select" className="text-xs text-slate-400 sr-only">
                  Switch Session
                </label>
                <select
                  id="session-select"
                  value={session.sessionId}
                  onChange={(e) => onSwitchSession(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-slate-800 bg-[#070B14] px-3 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-blue-500"
                >
                  {sessionsList.map((s) => (
                    <option key={s.sessionId} value={s.sessionId}>
                      {s.sessionId} — {s.name} ({s.rounds.length}R)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Main Touch-First Result Buttons */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2.5">
              <span>Record Round #{currentRoundNumber} Result (1 tap = 1 round)</span>
              {isPaused && (
                <span className="text-amber-400 font-medium">
                  Session Paused — Tap Resume to Record
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <button
                type="button"
                disabled={isBusy || isPaused}
                onClick={() => onRecordResult('DRAGON')}
                className="min-h-[72px] sm:min-h-[84px] rounded-xl border-2 border-blue-500/60 bg-gradient-to-b from-blue-600/25 to-blue-950/50 hover:from-blue-600/40 hover:to-blue-900/60 active:scale-[0.98] disabled:opacity-45 transition-all px-4 py-3 flex flex-col items-center justify-center"
              >
                <span className="text-base sm:text-lg font-bold tracking-wider text-blue-300 font-display whitespace-nowrap">
                  [ DRAGON ]
                </span>
                <span className="text-xs font-mono tabular-nums text-blue-200/80 mt-1">
                  {core.dragonCount} ({core.dragonPct.toFixed(1)}%)
                </span>
              </button>

              <button
                type="button"
                disabled={isBusy || isPaused}
                onClick={() => onRecordResult('TIGER')}
                className="min-h-[72px] sm:min-h-[84px] rounded-xl border-2 border-amber-500/60 bg-gradient-to-b from-amber-500/25 to-orange-950/50 hover:from-amber-500/40 hover:to-orange-900/60 active:scale-[0.98] disabled:opacity-45 transition-all px-4 py-3 flex flex-col items-center justify-center"
              >
                <span className="text-base sm:text-lg font-bold tracking-wider text-amber-300 font-display whitespace-nowrap">
                  [ TIGER ]
                </span>
                <span className="text-xs font-mono tabular-nums text-amber-200/80 mt-1">
                  {core.tigerCount} ({core.tigerPct.toFixed(1)}%)
                </span>
              </button>

              <button
                type="button"
                disabled={isBusy || isPaused}
                onClick={() => onRecordResult('TIE')}
                className="min-h-[72px] sm:min-h-[84px] rounded-xl border-2 border-emerald-500/50 bg-gradient-to-b from-emerald-600/20 to-emerald-950/40 hover:from-emerald-600/35 hover:to-emerald-900/50 active:scale-[0.98] disabled:opacity-45 transition-all px-4 py-3 flex flex-col items-center justify-center"
              >
                <span className="text-base sm:text-lg font-bold tracking-wider text-emerald-300 font-display whitespace-nowrap">
                  [ TIE ]
                </span>
                <span className="text-xs font-mono tabular-nums text-emerald-200/80 mt-1">
                  {core.tieCount} ({core.tiePct.toFixed(1)}%)
                </span>
              </button>
            </div>
          </div>

          {/* Session Controls Grid */}
          <div className="pt-2 border-t border-slate-800/80">
            <div className="text-xs text-slate-400 mb-2">Session Controls</div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={onStartSession}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Start Session</span>
              </button>

              <button
                type="button"
                onClick={onPauseSession}
                disabled={isPaused}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Pause className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Pause</span>
              </button>

              <button
                type="button"
                onClick={onResumeSession}
                disabled={!isPaused}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>Resume</span>
              </button>

              <button
                type="button"
                onClick={onUndoLast}
                disabled={core.totalRounds === 0 || isBusy}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>Undo Last</span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  disabled={core.totalRounds === 0}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-red-950/50 hover:border-red-500/40 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span>Clear Session</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(false);
                    onClearSession();
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-red-500 bg-red-600 text-xs font-semibold text-white flex items-center justify-center whitespace-nowrap"
                >
                  Confirm Clear
                </button>
              )}

              <button
                type="button"
                onClick={onNewSession}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>New Session</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('HISTORY')}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <History className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>History</span>
              </button>

              <button
                type="button"
                onClick={onOpenImport}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>Import</span>
              </button>

              <button
                type="button"
                onClick={onOpenExport}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors col-span-1 sm:col-span-2"
              >
                <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Export (JSON / CSV)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Real-Time Session Telemetry Grid */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 mb-4">
              <h2 className="text-base font-bold text-white font-display">
                Session Statistical Ledger
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                ID: {session.sessionId}
              </span>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4 text-xs">
              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Current Session</dt>
                <dd className="font-semibold text-slate-100 truncate mt-0.5" title={session.name}>
                  {session.name}
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Session ID</dt>
                <dd className="font-mono tabular-nums text-amber-400 font-semibold mt-0.5">
                  {session.sessionId}
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Current Round</dt>
                <dd className="font-mono tabular-nums text-white font-semibold mt-0.5">
                  #{currentRoundNumber}
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Total Rounds</dt>
                <dd className="font-mono tabular-nums text-white text-sm font-bold mt-0.5">
                  {core.totalRounds}
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-blue-400">Dragon Count / %</dt>
                <dd className="font-mono tabular-nums text-blue-300 text-sm font-bold mt-0.5">
                  {core.dragonCount} ({core.dragonPct.toFixed(2)}%)
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-amber-400">Tiger Count / %</dt>
                <dd className="font-mono tabular-nums text-amber-300 text-sm font-bold mt-0.5">
                  {core.tigerCount} ({core.tigerPct.toFixed(2)}%)
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-emerald-400">Tie Count / %</dt>
                <dd className="font-mono tabular-nums text-emerald-300 text-sm font-bold mt-0.5">
                  {core.tieCount} ({core.tiePct.toFixed(2)}%)
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Dragon:Tiger Ratio</dt>
                <dd className="font-mono tabular-nums text-slate-100 font-semibold mt-0.5">
                  {core.dragonTigerRatio}
                </dd>
              </div>

              <div className="border-b border-slate-800/60 pb-2.5">
                <dt className="text-slate-400">Current Streak</dt>
                <dd className="font-mono tabular-nums text-white font-semibold mt-0.5">
                  {core.currentStreak.label}
                </dd>
              </div>

              <div>
                <dt className="text-slate-400">Longest Dragon Streak</dt>
                <dd className="font-mono tabular-nums text-blue-300 font-semibold mt-0.5">
                  {core.longestDragonStreak} rounds
                </dd>
              </div>

              <div>
                <dt className="text-slate-400">Longest Tiger Streak</dt>
                <dd className="font-mono tabular-nums text-amber-300 font-semibold mt-0.5">
                  {core.longestTigerStreak} rounds
                </dd>
              </div>

              <div>
                <dt className="text-slate-400">Longest Tie Streak</dt>
                <dd className="font-mono tabular-nums text-emerald-300 font-semibold mt-0.5">
                  {core.longestTieStreak} rounds
                </dd>
              </div>
            </dl>
          </div>

          {/* Proportional Distribution Bar */}
          <div className="mt-5 pt-4 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5 font-mono tabular-nums">
              <span>D: {core.dragonPct.toFixed(1)}%</span>
              <span>Tie: {core.tiePct.toFixed(1)}%</span>
              <span>T: {core.tigerPct.toFixed(1)}%</span>
            </div>
            <div className="w-full h-3 rounded-lg bg-slate-900 overflow-hidden flex">
              {core.totalRounds > 0 ? (
                <>
                  <div
                    style={{ width: `${core.dragonPct}%` }}
                    className="bg-blue-500 h-full transition-opacity"
                    title={`Dragon: ${core.dragonPct}%`}
                  />
                  <div
                    style={{ width: `${core.tiePct}%` }}
                    className="bg-emerald-500 h-full transition-opacity"
                    title={`Tie: ${core.tiePct}%`}
                  />
                  <div
                    style={{ width: `${core.tigerPct}%` }}
                    className="bg-amber-500 h-full transition-opacity"
                    title={`Tiger: ${core.tigerPct}%`}
                  />
                </>
              ) : (
                <div className="w-full h-full bg-slate-800" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Latest Recorded Rounds Tape */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              Chronological Result Log (Recent Rounds)
            </h2>
            <p className="text-xs text-slate-400">
              Every recorded entry stores Session ID, Round Number, Result, and ISO Timestamp
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('LIVE_ANALYSIS')}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-blue-600/20 border border-blue-500/40 hover:bg-blue-600/30 text-xs font-semibold text-blue-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <span>Inspect All 10 Analytical Modules</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {recentRounds.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-800 rounded-xl">
            <p className="text-sm text-slate-300 font-medium">
              No rounds recorded in {session.sessionId} yet.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Tap [ DRAGON ], [ TIGER ], or [ TIE ] above, or use Import to load session data.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Round #</th>
                  <th className="py-2.5 px-4 font-medium">Session ID</th>
                  <th className="py-2.5 px-4 font-medium">Recorded Result</th>
                  <th className="py-2.5 px-4 font-medium">Prior Analytical Signal</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Timestamp (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {recentRounds.slice(0, 8).map((r) => {
                  const resColor =
                    r.result === 'DRAGON'
                      ? 'text-blue-400 font-semibold'
                      : r.result === 'TIGER'
                      ? 'text-amber-400 font-semibold'
                      : 'text-emerald-400 font-semibold';
                  return (
                    <tr key={r.id} className="hover:bg-slate-900/40">
                      <td className="py-2.5 pr-4 text-slate-200">#{r.roundNumber}</td>
                      <td className="py-2.5 px-4 text-slate-400">{r.sessionId}</td>
                      <td className={`py-2.5 px-4 ${resColor}`}>{r.result}</td>
                      <td className="py-2.5 px-4 text-slate-400">
                        {r.observedCompositeSignal || 'INSUFFICIENT DATA'}
                      </td>
                      <td className="py-2.5 pl-4 text-right text-slate-400">
                        {r.timestamp.replace('T', ' ').slice(0, 19)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
