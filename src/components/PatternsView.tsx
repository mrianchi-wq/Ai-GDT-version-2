import React from 'react';
import { FullAnalysisReport, SessionData } from '../engine/types';

interface PatternsViewProps {
  session: SessionData;
  analysis: FullAnalysisReport;
}

export const PatternsView: React.FC<PatternsViewProps> = ({ session, analysis }) => {
  const { patterns, core } = analysis;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6">
        <h1 className="text-xl font-bold text-white font-display">
          Pattern &amp; Streak Structure Laboratory
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Analyzes contiguous run-length columns, decisive alternation vs. clustering cadence, and
          empirical streak survival across {core.totalRounds} rounds in{' '}
          <span className="font-mono text-slate-200">{session.sessionId}</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5">
          <div className="text-xs text-slate-400">Decisive Alternation (Chop) vs Clustering</div>
          <div className="mt-2 flex items-baseline justify-between font-mono tabular-nums">
            <div>
              <span className="text-xs text-slate-400 block">Alternation</span>
              <span className="text-xl font-bold text-white">
                {patterns.alternationRatePct !== null
                  ? `${patterns.alternationRatePct.toFixed(1)}%`
                  : 'N/A'}
              </span>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-400 block">Clustering</span>
              <span className="text-xl font-bold text-amber-300">
                {patterns.clusteringRatePct !== null
                  ? `${patterns.clusteringRatePct.toFixed(1)}%`
                  : 'N/A'}
              </span>
            </div>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden flex mt-3">
            <div
              style={{ width: `${patterns.alternationRatePct ?? 50}%` }}
              className="bg-blue-500 h-full"
            />
            <div
              style={{ width: `${patterns.clusteringRatePct ?? 50}%` }}
              className="bg-amber-500 h-full"
            />
          </div>
          <p className="text-[11px] text-slate-400 mt-2">
            Evaluated across {patterns.decisiveRunsCount} decisive runs.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5">
          <div className="text-xs text-slate-400">Mean Streak Length by Outcome</div>
          <dl className="grid grid-cols-3 gap-2 mt-3 font-mono tabular-nums">
            <div>
              <dt className="text-xs text-blue-400">Dragon</dt>
              <dd className="text-lg font-bold text-white mt-0.5">
                {patterns.meanDragonStreak !== null ? patterns.meanDragonStreak.toFixed(2) : '0.00'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-amber-400">Tiger</dt>
              <dd className="text-lg font-bold text-white mt-0.5">
                {patterns.meanTigerStreak !== null ? patterns.meanTigerStreak.toFixed(2) : '0.00'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-emerald-400">Tie</dt>
              <dd className="text-lg font-bold text-white mt-0.5">
                {patterns.meanTieStreak !== null ? patterns.meanTieStreak.toFixed(2) : '0.00'}
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-slate-400 mt-2">
            Average number of consecutive identical outcomes per run.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5">
          <div className="text-xs text-slate-400">Maximum Recorded Streak Lengths</div>
          <dl className="grid grid-cols-3 gap-2 mt-3 font-mono tabular-nums">
            <div>
              <dt className="text-xs text-blue-400">Max Dragon</dt>
              <dd className="text-lg font-bold text-blue-300 mt-0.5">
                {core.longestDragonStreak}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-amber-400">Max Tiger</dt>
              <dd className="text-lg font-bold text-amber-300 mt-0.5">
                {core.longestTigerStreak}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-emerald-400">Max Tie</dt>
              <dd className="text-lg font-bold text-emerald-300 mt-0.5">
                {core.longestTieStreak}
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-slate-400 mt-2">
            Current active streak: <span className="font-mono text-white">{core.currentStreak.label}</span>
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              Contiguous Run-Column Matrix (Chronological Streaks)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Each vertical column represents one contiguous streak of identical outcomes from left to right.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Total Runs: {patterns.runs.length}
          </span>
        </div>

        {patterns.runs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
            INSUFFICIENT DATA — Record rounds on the Dashboard to populate the run-column matrix.
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="inline-flex items-start gap-2 min-w-full">
              {patterns.runs.slice(-28).map((run) => {
                const cellStyle =
                  run.outcome === 'DRAGON'
                    ? 'border-blue-500/60 bg-blue-600/25 text-blue-200'
                    : run.outcome === 'TIGER'
                    ? 'border-amber-500/60 bg-amber-500/25 text-amber-200'
                    : 'border-emerald-500/60 bg-emerald-600/25 text-emerald-200';
                const short = run.outcome === 'DRAGON' ? 'D' : run.outcome === 'TIGER' ? 'T' : 'E';

                return (
                  <div
                    key={run.runIndex}
                    className="flex flex-col items-center gap-1.5 shrink-0"
                    title={`Run #${run.runIndex}: ${run.length}x ${run.outcome} (Rounds ${run.startRound}–${run.endRound})`}
                  >
                    <span className="text-[10px] font-mono text-slate-500">#{run.runIndex}</span>
                    {Array.from({ length: run.length }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-mono font-bold ${cellStyle}`}
                      >
                        {short}
                      </div>
                    ))}
                    <span className="text-[10px] font-mono text-slate-400">{run.length}x</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-800/80 pb-3">
            <h2 className="text-base font-bold text-white font-display">
              Streak Length Distribution Table
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Frequency of streak lengths (1 round to 6+ rounds) observed by outcome.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Run Length</th>
                  <th className="py-2 px-4 text-right font-medium text-blue-400">Dragon Runs</th>
                  <th className="py-2 px-4 text-right font-medium text-amber-400">Tiger Runs</th>
                  <th className="py-2 px-4 text-right font-medium text-emerald-400">Tie Runs</th>
                  <th className="py-2 pl-4 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {patterns.streakDistribution.map((row) => (
                  <tr key={row.lengthValue} className="hover:bg-slate-900/40">
                    <td className="py-2.5 pr-4 font-sans font-medium text-slate-200">
                      {row.lengthLabel}
                    </td>
                    <td className="py-2.5 px-4 text-right text-blue-300">{row.dragonRuns}</td>
                    <td className="py-2.5 px-4 text-right text-amber-300">{row.tigerRuns}</td>
                    <td className="py-2.5 px-4 text-right text-emerald-300">{row.tieRuns}</td>
                    <td className="py-2.5 pl-4 text-right text-white font-semibold">
                      {row.dragonRuns + row.tigerRuns + row.tieRuns}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-800/80 pb-3">
            <h2 className="text-base font-bold text-white font-display">
              Detected Historical Formations
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Identifies structural formations (Ping-Pong chains, paired 2-2 clusters, and 4+ extended streaks).
            </p>
          </div>

          {patterns.detectedStructures.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
              No extended multi-round structural motifs detected yet in this session.
            </div>
          ) : (
            <div className="space-y-3">
              {patterns.detectedStructures.map((st, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">{st.name}</span>
                    <span className="font-mono text-amber-400">{st.roundSpan}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{st.classification}</div>
                  <p className="text-xs text-slate-300">{st.evidence}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
