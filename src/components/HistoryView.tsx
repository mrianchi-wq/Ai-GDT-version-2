import React, { useState } from 'react';
import { PlusCircle, Trash2, Download, Upload, CheckCircle2 } from 'lucide-react';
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
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | Outcome>('ALL');
  const [newSessionTitle, setNewSessionTitle] = useState('');

  const filteredRounds = [...activeSession.rounds]
    .reverse()
    .filter((r) => (outcomeFilter === 'ALL' ? true : r.result === outcomeFilter));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateNewSession(newSessionTitle.trim() || undefined);
    setNewSessionTitle('');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display">
            Persistent Session Archive &amp; Round History
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Resume any saved session, audit complete round-by-round timestamps, or export JSON and CSV archives.
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newSessionTitle}
            onChange={(e) => setNewSessionTitle(e.target.value)}
            placeholder="New session label..."
            className="min-h-[42px] rounded-lg border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Create Session</span>
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Upload className="w-4 h-4 text-blue-400" />
            <span>Import</span>
          </button>
        </form>
      </div>

      {/* Saved Sessions Directory */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-white font-display">
            Saved Sessions ({sessionsList.length})
          </h2>
          <span className="text-xs text-slate-400">Tap any session to resume</span>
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
                    ? 'border-blue-500/70 bg-blue-950/20'
                    : 'border-slate-800 bg-[#070B14] hover:border-slate-700'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-amber-400">
                      {ses.sessionId}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {ses.status} · {st.totalRounds} Rounds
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
                  <div className="text-[11px] text-slate-500 font-mono">
                    Created: {ses.createdAt.replace('T', ' ').slice(0, 16)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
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
                    <span>{isCurrent ? 'Active Session' : 'Resume Session'}</span>
                  </button>

                  {sessionsList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteSession(ses.sessionId)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:text-red-400 hover:border-red-500/40 transition-colors"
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

      {/* Complete Chronological Round Log */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              Complete Round Log — {activeSession.name} ({activeSession.sessionId})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Showing {filteredRounds.length} of {activeSession.rounds.length} recorded rounds
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070B14] border border-slate-800">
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

            <button
              type="button"
              onClick={() => exportSessionAsJson(activeSession, analysis)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-blue-400" />
              <span>JSON</span>
            </button>

            <button
              type="button"
              onClick={() => exportSessionAsCsv(activeSession)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {filteredRounds.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
            No recorded rounds match the selected filter in this session.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#0B1120] border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Round Number</th>
                  <th className="py-2.5 px-4 font-medium">Session ID</th>
                  <th className="py-2.5 px-4 font-medium">Recorded Result</th>
                  <th className="py-2.5 px-4 font-medium">Observed Prior Signal</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Timestamp (ISO-8601)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {filteredRounds.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-900/40">
                    <td className="py-2.5 pr-4 text-white font-semibold">#{r.roundNumber}</td>
                    <td className="py-2.5 px-4 text-slate-400">{r.sessionId}</td>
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
                    <td className="py-2.5 pl-4 text-right text-slate-400">{r.timestamp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
