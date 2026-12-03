import React, { useState } from 'react';
import {
  PlusCircle,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { FullAnalysisReport, Outcome, SessionData } from '../engine/types';
import { computeCoreStatistics } from '../engine/gdtEngine';
import { exportSessionAsCsv, exportSessionAsJson } from '../services/gdtApiService';

interface HistoryViewProps {
  activeSession: SessionData;
  sessionsList: SessionData[];
  analysis: FullAnalysisReport;
  onSelectSession: (sessionId: string) => void;
  onCreateNewSession: (name?: string) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onOpenImport: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  activeSession,
  sessionsList,
  analysis,
  onSelectSession,
  onCreateNewSession,
  onDeleteSession,
  onOpenImport,
}) => {
  const [showFullArchive, setShowFullArchive] = useState(false);
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | Outcome>('ALL');
  const [newSessionTitle, setNewSessionTitle] = useState('');

  const recentCompact = [...activeSession.rounds].slice(-8).reverse();
  const filteredRounds = [...activeSession.rounds]
    .reverse()
    .filter((r) => (outcomeFilter === 'ALL' ? true : r.result === outcomeFilter));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateNewSession(newSessionTitle.trim() || undefined);
    setNewSessionTitle('');
  };

  return (
    <div className="space-y-5">
      {/* Simple Session History Summary (Default View) */}
      <div className="ai-gdt-surface rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h1 className="text-xl font-bold text-white font-display">
              Session History
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              {activeSession.name} · {analysis.core.totalRounds} recorded rounds
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCreateNewSession()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-600/80 hover:bg-cyan-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>New Session</span>
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Upload className="w-4 h-4 text-cyan-300" />
              <span>Import</span>
            </button>
          </div>
        </div>

        {/* Simple Totals & Recent Results */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="ai-gdt-inset rounded-2xl p-4 flex items-center justify-around text-center">
            <div>
              <div className="text-xs text-blue-300 font-bold">Dragon 🐉</div>
              <div className="text-lg font-mono font-bold text-white mt-0.5">
                {analysis.core.dragonCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-emerald-300 font-bold">Tie 🟰</div>
              <div className="text-lg font-mono font-bold text-white mt-0.5">
                {analysis.core.tieCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-amber-300 font-bold">Tiger 🐅</div>
              <div className="text-lg font-mono font-bold text-white mt-0.5">
                {analysis.core.tigerCount}
              </div>
            </div>
          </div>

          <div className="ai-gdt-inset rounded-2xl p-4 space-y-2">
            <div className="text-xs text-slate-300 font-medium">Latest Recorded Rounds</div>
            {recentCompact.length === 0 ? (
              <div className="text-xs text-slate-400">No rounds recorded yet.</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {recentCompact.map((r) => {
                  const tone =
                    r.result === 'DRAGON'
                      ? 'bg-blue-950/60 border-blue-400/45 text-blue-200'
                      : r.result === 'TIGER'
                      ? 'bg-amber-950/60 border-amber-400/45 text-amber-200'
                      : 'bg-emerald-950/60 border-emerald-400/45 text-emerald-200';
                  const shortChar = r.result === 'DRAGON' ? 'D' : r.result === 'TIGER' ? 'T' : 'Tie';
                  return (
                    <span
                      key={r.id}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold ${tone}`}
                    >
                      #{r.roundNumber} {shortChar}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportSessionAsJson(activeSession, analysis)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-cyan-300" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => exportSessionAsCsv(activeSession)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-amber-300" />
              <span>Export CSV</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowFullArchive(!showFullArchive)}
            aria-expanded={showFullArchive}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <span>{showFullArchive ? 'Hide Full History & Sessions' : 'Show Full History & Sessions'}</span>
            {showFullArchive ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expanded Multi-Session Directory & Complete Timestamped Round Log */}
      {showFullArchive && (
        <div className="space-y-5">
          <div className="ai-gdt-surface rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white font-display">
                  Saved Sessions ({sessionsList.length})
                </h2>
                <span className="text-xs text-slate-400">Select any saved session to resume</span>
              </div>

              <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newSessionTitle}
                  onChange={(e) => setNewSessionTitle(e.target.value)}
                  placeholder="New session label..."
                  className="min-h-[40px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap"
                >
                  Create
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {sessionsList.map((ses) => {
                const isCurrent = ses.sessionId === activeSession.sessionId;
                const st = computeCoreStatistics(ses.rounds);
                return (
                  <div
                    key={ses.sessionId}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                      isCurrent
                        ? 'border-cyan-400/70 bg-cyan-950/20'
                        : 'border-white/10 bg-slate-950/60 hover:border-white/25'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-amber-400">
                          {ses.sessionId}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {st.totalRounds} Rounds
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-white truncate" title={ses.name}>
                        {ses.name}
                      </h3>
                      <div className="text-xs font-mono tabular-nums text-slate-400 flex flex-wrap gap-x-2">
                        <span className="text-blue-300">D: {st.dragonCount}</span>
                        <span>·</span>
                        <span className="text-amber-300">T: {st.tigerCount}</span>
                        <span>·</span>
                        <span className="text-emerald-300">Tie: {st.tieCount}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => onSelectSession(ses.sessionId)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                          isCurrent
                            ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-800 hover:bg-slate-700 text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isCurrent ? 'Active' : 'Resume'}</span>
                      </button>

                      {sessionsList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteSession(ses.sessionId)}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-red-400 hover:border-red-500/40 transition-colors"
                          title="Delete session"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ai-gdt-surface rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-base font-bold text-white font-display">
                  Complete Round Log ({filteredRounds.length})
                </h2>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950/80 border border-white/10">
                {(['ALL', 'DRAGON', 'TIGER', 'TIE'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setOutcomeFilter(f)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      outcomeFilter === f
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {filteredRounds.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-white/15 rounded-xl">
                No recorded rounds match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-950/90 border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-4 font-medium">Round</th>
                      <th className="py-2.5 px-4 font-medium">Result</th>
                      <th className="py-2.5 px-4 font-medium">Prior Signal</th>
                      <th className="py-2.5 pl-4 text-right font-medium">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                    {filteredRounds.map((r) => (
                      <tr key={r.id} className="hover:bg-white/5">
                        <td className="py-2.5 pr-4 text-white font-semibold">#{r.roundNumber}</td>
                        <td
                          className={`py-2.5 px-4 font-semibold ${
                            r.result === 'DRAGON'
                              ? 'text-blue-400'
                              : r.result === 'TIGER'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {r.result}
                        </td>
                        <td className="py-2.5 px-4 text-slate-300">
                          {r.observedCompositeSignal || 'INSUFFICIENT DATA'}
                        </td>
                        <td className="py-2.5 pl-4 text-right text-slate-400">
                          {r.timestamp.replace('T', ' ').slice(0, 19)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
