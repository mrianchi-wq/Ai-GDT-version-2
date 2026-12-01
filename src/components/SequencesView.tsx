import React from 'react';
import { FullAnalysisReport, Outcome, SessionData } from '../engine/types';

interface SequencesViewProps {
  session: SessionData;
  analysis: FullAnalysisReport;
}

export const SequencesView: React.FC<SequencesViewProps> = ({ session, analysis }) => {
  const { sequences, core } = analysis;
  const lastOutcome: Outcome | null =
    session.rounds.length > 0 ? session.rounds[session.rounds.length - 1].result : null;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6">
        <h1 className="text-xl font-bold text-white font-display">
          Sequence Transitions &amp; N-Gram Structure Analysis
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Evaluates all 9 first-order Markov transition frequencies and recurring N-gram sequence
          lengths across {sequences.totalTransitions} transitions in{' '}
          <span className="font-mono text-slate-200">{session.sessionId}</span>.
        </p>
      </div>

      {/* 9-Cell Transition Frequency Matrix */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              01. Complete 9-State Transition Matrix (From → To)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Displays exact transition counts, conditional row probability P(Next | Current), and
              overall session joint transition share.
            </p>
          </div>
          {lastOutcome && (
            <span className="text-xs font-mono text-amber-400">
              Latest State: {lastOutcome}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {sequences.cells.map((cell) => {
            const isFromLatest = lastOutcome === cell.from;
            const toColor =
              cell.to === 'DRAGON'
                ? 'text-blue-300'
                : cell.to === 'TIGER'
                ? 'text-amber-300'
                : 'text-emerald-300';

            return (
              <div
                key={cell.key}
                className={`rounded-xl border p-4 space-y-2 ${
                  isFromLatest
                    ? 'border-blue-500/50 bg-blue-950/15'
                    : 'border-slate-800 bg-[#070B14]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-bold ${toColor}`}>{cell.label}</span>
                  {isFromLatest && (
                    <span className="text-[11px] font-mono text-blue-300">Active Row</span>
                  )}
                </div>

                <div className="flex items-baseline justify-between font-mono tabular-nums pt-1">
                  <div>
                    <span className="text-[11px] text-slate-400 block">Transition Count</span>
                    <span className="text-lg font-bold text-white">
                      {cell.count} / {cell.fromTotal}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-400 block">Conditional %</span>
                    <span className="text-lg font-bold text-slate-100">
                      {cell.conditionalPct !== null
                        ? `${cell.conditionalPct.toFixed(2)}%`
                        : 'INSUFFICIENT DATA'}
                    </span>
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                  <div
                    style={{ width: `${cell.conditionalPct ?? 0}%` }}
                    className={`h-full ${
                      cell.to === 'DRAGON'
                        ? 'bg-blue-500'
                        : cell.to === 'TIGER'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                </div>

                <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                  Joint Share of All {sequences.totalTransitions} Transitions:{' '}
                  {cell.jointPct !== null ? `${cell.jointPct.toFixed(2)}%` : '0.00%'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Repeated Sequence Lengths & Historical N-Gram Structures */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              02. Repeated Sequence Lengths &amp; Historical N-Gram Structures (Lengths 2 to 5)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Catalogs every multi-round subsequence that has repeated 2 or more times and what
              followed it historically.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Total Rounds: {core.totalRounds}
          </span>
        </div>

        {sequences.repeatedSequences.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
            INSUFFICIENT DATA — Record more rounds to detect repeating 2-to-5 round N-gram subsequences.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Sequence Pattern</th>
                  <th className="py-2.5 px-4 text-right font-medium">Length</th>
                  <th className="py-2.5 px-4 text-right font-medium">Occurrences</th>
                  <th className="py-2.5 px-4 text-right font-medium text-blue-400">
                    Followed by Dragon
                  </th>
                  <th className="py-2.5 px-4 text-right font-medium text-amber-400">
                    Followed by Tiger
                  </th>
                  <th className="py-2.5 px-4 text-right font-medium text-emerald-400">
                    Followed by Tie
                  </th>
                  <th className="py-2.5 pl-4 text-right font-medium">Tail Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {sequences.repeatedSequences.map((seq) => (
                  <tr
                    key={seq.patternKey}
                    className={
                      seq.matchesCurrentTail ? 'bg-blue-950/20' : 'hover:bg-slate-900/40'
                    }
                  >
                    <td className="py-2.5 pr-4 font-semibold text-white">{seq.patternKey}</td>
                    <td className="py-2.5 px-4 text-right text-slate-300">
                      {seq.length} rounds
                    </td>
                    <td className="py-2.5 px-4 text-right text-white font-semibold">
                      {seq.occurrences}x
                    </td>
                    <td className="py-2.5 px-4 text-right text-blue-300">
                      {seq.followedBy.DRAGON}
                    </td>
                    <td className="py-2.5 px-4 text-right text-amber-300">
                      {seq.followedBy.TIGER}
                    </td>
                    <td className="py-2.5 px-4 text-right text-emerald-300">
                      {seq.followedBy.TIE}
                    </td>
                    <td className="py-2.5 pl-4 text-right">
                      {seq.matchesCurrentTail ? (
                        <span className="text-amber-300 font-semibold">
                          Matches Current Tail (R#{seq.lastSeenRound})
                        </span>
                      ) : (
                        <span className="text-slate-400">Last at R#{seq.lastSeenRound}</span>
                      )}
                    </td>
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
