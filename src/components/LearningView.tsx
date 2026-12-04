import React from 'react';
import { FullAnalysisReport, SessionData } from '../engine/types';

interface LearningViewProps {
  session: SessionData;
  analysis: FullAnalysisReport;
}

export const LearningView: React.FC<LearningViewProps> = ({ session, analysis }) => {
  const { learningState, observationState } = session;
  const modulePerfList = Object.values(learningState.modulePerformance);
  const evalLog = [...learningState.evaluationLog].reverse();

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6">
        <h1 className="text-xl font-bold text-white font-display">
          Performance &amp; Empirical Learning Calibration
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Audits how each independent analytical module aligned with subsequent recorded outcomes in{' '}
          <span className="font-mono text-slate-200">{session.sessionId}</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
          <div className="text-xs text-slate-400">Active Session Regime</div>
          <div className="text-base font-mono font-bold text-amber-300 mt-1">
            {observationState.activeRegime.replace(/_/g, ' ')}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono">
            Last Observed: Round #{observationState.lastObservedRound}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
          <div className="text-xs text-slate-400">Evaluated Sequential Steps</div>
          <div className="text-xl font-mono tabular-nums font-bold text-white mt-1">
            {learningState.totalEvaluatedRounds}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Rounds with active prior analytical signals
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            Master ensemble Brier: {learningState.compositeBrierScore != null
              ? learningState.compositeBrierScore.toFixed(4)
              : 'N/A'} · n={learningState.compositeBrierEvaluatedRounds ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
          <div className="text-xs text-slate-400">Inter-Module Contradictions</div>
          <div className="text-xl font-mono tabular-nums font-bold text-white mt-1">
            {analysis.contradictions.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Current directional module disagreements
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
          <div className="text-xs text-slate-400">Flagged Statistical Anomalies</div>
          <div className="text-xl font-mono tabular-nums font-bold text-white mt-1">
            {observationState.flaggedAnomaliesCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            At threshold α = {session.analysisConfig.significanceAlpha}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3">
          <h2 className="text-base font-bold text-white font-display">
            01. Independent Module Empirical Calibration Matrix
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Scores each module's saved three-way allocation from before a round against its actual outcome.
          </p>
        </div>
        <p className="text-[11px] text-slate-400">
          Normalized multiclass allocation Brier score: 0 is perfect and 1 is worst; lower is better. Module and master-ensemble scores use the three-way allocations saved before each outcome. Insufficient modules and older rounds without saved allocations are excluded.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Analytical Module</th>
                <th className="py-2.5 px-4 text-right font-medium">Directional Rounds</th>
                <th className="py-2.5 px-4 text-right font-medium text-emerald-400">
                  Aligned Outcomes
                </th>
                <th className="py-2.5 px-4 text-right font-medium text-amber-400">
                  Contrary Outcomes
                </th>
                <th className="py-2.5 px-4 text-right font-medium">Empirical Alignment %</th>
                <th className="py-2.5 pl-4 text-right font-medium">Brier Score (0 best)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {modulePerfList.map((m) => (
                <tr key={m.moduleId} className="hover:bg-slate-900/40">
                  <td className="py-2.5 pr-4 font-sans font-semibold text-white">
                    {m.moduleName}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-300">{m.evaluatedRounds}</td>
                  <td className="py-2.5 px-4 text-right text-emerald-300">{m.alignedCount}</td>
                  <td className="py-2.5 px-4 text-right text-amber-300">{m.contraryCount}</td>
                  <td className="py-2.5 px-4 text-right text-white font-semibold">
                    {m.alignmentRatePct !== null
                      ? `${m.alignmentRatePct.toFixed(1)}%`
                      : 'INSUFFICIENT DATA'}
                  </td>
                  <td className="py-2.5 pl-4 text-right text-slate-300">
                    {m.brierScore !== null ? (
                      <>
                        <span>{m.brierScore.toFixed(4)}</span>
                        <span className="block text-[10px] text-slate-500">n={m.brierEvaluatedRounds ?? 0}</span>
                      </>
                    ) : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3">
          <h2 className="text-base font-bold text-white font-display">
            02. Sequential Signal vs. Actual Outcome Verification Log
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Chronological audit of the composite signal observed before each round was entered.
          </p>
        </div>

        {evalLog.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
            INSUFFICIENT DATA — Record sequential rounds once modules reach minimum sample size to
            populate the learning verification log.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#0B1120] border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Round #</th>
                  <th className="py-2.5 px-4 font-medium">Prior Composite Signal</th>
                  <th className="py-2.5 px-4 font-medium">Actual Recorded Outcome</th>
                  <th className="py-2.5 px-4 font-medium">Verification Result</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {evalLog.map((entry) => (
                  <tr key={entry.roundNumber} className="hover:bg-slate-900/40">
                    <td className="py-2.5 pr-4 text-white font-semibold">#{entry.roundNumber}</td>
                    <td className="py-2.5 px-4 text-slate-300">{entry.priorSignal}</td>
                    <td
                      className={`py-2.5 px-4 font-semibold ${
                        entry.actualOutcome === 'DRAGON'
                          ? 'text-blue-400'
                          : entry.actualOutcome === 'TIGER'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {entry.actualOutcome}
                    </td>
                    <td className="py-2.5 px-4">
                      {entry.wasAligned === null ? (
                        <span className="text-slate-400">Neutral (Non-Directional)</span>
                      ) : entry.wasAligned ? (
                        <span className="text-emerald-400 font-semibold">Aligned</span>
                      ) : (
                        <span className="text-amber-400">Diverged</span>
                      )}
                    </td>
                    <td className="py-2.5 pl-4 text-right text-slate-400">
                      {entry.timestamp.replace('T', ' ').slice(0, 19)}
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
