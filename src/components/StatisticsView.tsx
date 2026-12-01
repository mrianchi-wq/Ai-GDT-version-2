import React from 'react';
import { FullAnalysisReport, SessionData } from '../engine/types';

interface StatisticsViewProps {
  session: SessionData;
  analysis: FullAnalysisReport;
  onOpenImport: () => void;
}

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  session,
  analysis,
  onOpenImport,
}) => {
  const { core, rolling, mathematics, anomalies, scenarios } = analysis;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display">
            Statistical, Mathematical &amp; Anomaly Laboratory
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Transparent mathematical calculations across {core.totalRounds} recorded rounds in{' '}
            <span className="font-mono text-slate-200">{session.sessionId}</span>. Statistical
            metrics describe historical dispersion and never reveal hidden future outcomes.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenImport}
          className="min-h-[40px] px-4 py-2 rounded-lg border border-blue-500/40 bg-blue-950/30 hover:bg-blue-900/40 text-xs font-semibold text-blue-200 whitespace-nowrap transition-colors self-start sm:self-auto"
        >
          Import 100-Round Dataset
        </button>
      </div>

      {/* Multi-Window Rolling Statistics */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              01. Multi-Window Rolling Statistics (5 / 10 / 25 / 50 / 100 Rounds)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Rolling metrics are strictly computed only when the session has reached the full
              window length. Missing data is never extrapolated.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Session Total: {core.totalRounds} Rounds
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Window Horizon</th>
                <th className="py-2.5 px-4 font-medium">Sample Status</th>
                <th className="py-2.5 px-4 text-right font-medium text-blue-400">Dragon (Count / %)</th>
                <th className="py-2.5 px-4 text-right font-medium text-amber-400">Tiger (Count / %)</th>
                <th className="py-2.5 px-4 text-right font-medium text-emerald-400">Tie (Count / %)</th>
                <th className="py-2.5 px-4 text-right font-medium">Window D:T Ratio</th>
                <th className="py-2.5 pl-4 text-right font-medium">Delta vs Session Mean</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {rolling.map((win) => (
                <tr key={win.windowSize} className="hover:bg-slate-900/40">
                  <td className="py-3 pr-4 font-semibold text-white">
                    Last {win.windowSize} Rounds
                  </td>
                  {!win.isSufficient ? (
                    <td colSpan={6} className="py-3 px-4 text-slate-400">
                      INSUFFICIENT DATA — Requires {win.windowSize} rounds (currently{' '}
                      {win.availableRounds}/{win.windowSize} recorded; need{' '}
                      {win.windowSize - win.availableRounds} more)
                    </td>
                  ) : (
                    <>
                      <td className="py-3 px-4 text-emerald-400">
                        ACTIVE ({win.windowSize}/{win.windowSize})
                      </td>
                      <td className="py-3 px-4 text-right text-blue-300">
                        {win.dragonCount} ({win.dragonPct?.toFixed(2)}%)
                      </td>
                      <td className="py-3 px-4 text-right text-amber-300">
                        {win.tigerCount} ({win.tigerPct?.toFixed(2)}%)
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-300">
                        {win.tieCount} ({win.tiePct?.toFixed(2)}%)
                      </td>
                      <td className="py-3 px-4 text-right text-slate-200">
                        {win.dragonTigerRatio}
                      </td>
                      <td className="py-3 pl-4 text-right text-slate-300">
                        D: {(win.deltaDragonPctVsSession ?? 0) >= 0 ? '+' : ''}
                        {win.deltaDragonPctVsSession?.toFixed(2)}% / T:{' '}
                        {(win.deltaTigerPctVsSession ?? 0) >= 0 ? '+' : ''}
                        {win.deltaTigerPctVsSession?.toFixed(2)}%
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Transparent Mathematical Analysis */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-5">
        <div className="border-b border-slate-800/80 pb-3">
          <h2 className="text-base font-bold text-white font-display">
            02. Transparent Mathematical &amp; Distributional Analysis
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Information-theoretic entropy, hypothesis tests against 8-deck baseline (Dragon 46.27%, Tiger 46.27%, Tie 7.47%), and 95% Wilson intervals.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 text-xs">
          <div className="border-l-2 border-blue-500/60 pl-4 space-y-1.5">
            <div className="text-slate-400 font-medium">Shannon Information Entropy H(X)</div>
            <div className="text-lg font-mono tabular-nums font-bold text-white">
              {mathematics.shannonEntropyBits !== null
                ? `${mathematics.shannonEntropyBits.toFixed(4)} bits`
                : 'INSUFFICIENT DATA'}
            </div>
            <p className="text-slate-400 leading-relaxed">
              Measures outcome uncertainty using{' '}
              <span className="font-mono">H(X) = -Σ p(x) log₂ p(x)</span>. Theoretical baseline is{' '}
              <span className="font-mono">{mathematics.baselineEntropyBits}</span> bits.
            </p>
          </div>

          <div className="border-l-2 border-amber-500/60 pl-4 space-y-1.5">
            <div className="text-slate-400 font-medium">
              Kullback-Leibler Divergence D_KL(P || Q)
            </div>
            <div className="text-lg font-mono tabular-nums font-bold text-white">
              {mathematics.klDivergence !== null
                ? `${mathematics.klDivergence.toFixed(4)} bits`
                : 'INSUFFICIENT DATA'}
            </div>
            <p className="text-slate-400 leading-relaxed">
              Quantifies relative entropy distance between empirical distribution P and baseline Q.
            </p>
          </div>

          <div className="border-l-2 border-emerald-500/60 pl-4 space-y-1.5">
            <div className="text-slate-400 font-medium">
              Decisive Binomial Symmetry Test (Z-Score)
            </div>
            <div className="text-lg font-mono tabular-nums font-bold text-white">
              {mathematics.binomialZScore !== null
                ? `Z = ${mathematics.binomialZScore.toFixed(4)} (p = ${mathematics.binomialPValue?.toFixed(4)})`
                : 'INSUFFICIENT DATA (Need 4+ decisive)'}
            </div>
            <p className="text-slate-400 leading-relaxed">
              Tests whether decisive non-Tie outcomes deviate from 50/50 Dragon vs Tiger symmetry.
            </p>
          </div>

          <div className="border-l-2 border-blue-500/60 pl-4 space-y-1.5">
            <div className="text-slate-400 font-medium">
              Chi-Square Goodness-of-Fit (χ², df = 2)
            </div>
            <div className="text-lg font-mono tabular-nums font-bold text-white">
              {mathematics.chiSquareStat !== null
                ? `χ² = ${mathematics.chiSquareStat.toFixed(4)} (p = ${mathematics.chiSquarePValue?.toFixed(4)})`
                : 'INSUFFICIENT DATA (Need 5+ rounds)'}
            </div>
            <p className="text-slate-400 leading-relaxed">
              Evaluates joint deviation of Dragon, Tiger, and Tie counts from expected counts.
            </p>
          </div>

          <div className="border-l-2 border-amber-500/60 pl-4 space-y-1.5">
            <div className="text-slate-400 font-medium">
              Wald-Wolfowitz Runs Test for Randomness
            </div>
            <div className="text-lg font-mono tabular-nums font-bold text-white">
              {mathematics.runsTestZScore !== null
                ? `Z_runs = ${mathematics.runsTestZScore.toFixed(4)} (p = ${mathematics.runsTestPValue?.toFixed(4)})`
                : 'INSUFFICIENT DATA (Need 8+ decisive)'}
            </div>
            <p className="text-slate-400 leading-relaxed">
              Compares observed decisive runs ({mathematics.observedDecisiveRuns}) against expected independent runs ({mathematics.expectedDecisiveRuns ?? 'N/A'}).
            </p>
          </div>

          <div className="border-l-2 border-emerald-500/60 pl-4 space-y-1.5">
            <div className="text-slate-400 font-medium">
              95% Wilson Score Uncertainty Intervals
            </div>
            <div className="text-xs font-mono tabular-nums font-semibold text-white space-y-1">
              <div>
                Dragon 95% CI:{' '}
                {mathematics.wilson95DragonPct
                  ? `[${mathematics.wilson95DragonPct[0]}%, ${mathematics.wilson95DragonPct[1]}%]`
                  : 'INSUFFICIENT DATA'}
              </div>
              <div>
                Tiger 95% CI:{' '}
                {mathematics.wilson95TigerPct
                  ? `[${mathematics.wilson95TigerPct[0]}%, ${mathematics.wilson95TigerPct[1]}%]`
                  : 'INSUFFICIENT DATA'}
              </div>
              <div>
                Tie 95% CI:{' '}
                {mathematics.wilson95TiePct
                  ? `[${mathematics.wilson95TiePct[0]}%, ${mathematics.wilson95TiePct[1]}%]`
                  : 'INSUFFICIENT DATA'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Randomness / Anomaly Analysis */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              03. Randomness &amp; Anomaly Analysis
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Audits streak lengths, frequency symmetry, transition clustering, and data integrity.
            </p>
          </div>

          <div
            className={`px-3.5 py-1.5 rounded-lg border text-xs font-mono font-bold ${
              anomalies.statusLabel === 'Statistical anomaly detected'
                ? 'border-amber-500/50 bg-amber-950/30 text-amber-300'
                : anomalies.statusLabel === 'No significant anomaly detected'
                ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {anomalies.statusLabel}
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">{anomalies.summaryStatement}</p>

        {anomalies.anomalies.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
            {anomalies.anomalies.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800 bg-[#070B14] p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">{item.title}</span>
                  <span className="font-mono text-amber-400">{item.metric}</span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono">
                  Category: {item.category} · Severity: {item.severity}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Scenario Sensitivity Projections */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-800/80 pb-3">
          <h2 className="text-base font-bold text-white font-display">
            04. Deterministic Scenario &amp; Horizon Sensitivity
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Shows how session ratios and Z-scores shift under hypothetical future sequences (+1 round and +{session.analysisConfig.simulationHorizon} round horizon).
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Hypothetical Scenario</th>
                <th className="py-2.5 px-4 text-right font-medium">Projected Total</th>
                <th className="py-2.5 px-4 text-right font-medium text-blue-400">Projected Dragon %</th>
                <th className="py-2.5 px-4 text-right font-medium text-amber-400">Projected Tiger %</th>
                <th className="py-2.5 px-4 text-right font-medium text-emerald-400">Projected Tie %</th>
                <th className="py-2.5 px-4 text-right font-medium">Projected D:T Ratio</th>
                <th className="py-2.5 pl-4 text-right font-medium">Projected Z-Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {scenarios.map((sc, i) => (
                <tr key={i} className="hover:bg-slate-900/40">
                  <td className="py-2.5 pr-4 font-sans font-medium text-slate-200">
                    {sc.scenarioName}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-300">
                    {sc.projectedTotalRounds}
                  </td>
                  <td className="py-2.5 px-4 text-right text-blue-300">
                    {sc.projectedDragonPct.toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-4 text-right text-amber-300">
                    {sc.projectedTigerPct.toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-4 text-right text-emerald-300">
                    {sc.projectedTiePct.toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-200">{sc.projectedRatio}</td>
                  <td className="py-2.5 pl-4 text-right text-slate-300">
                    {sc.projectedZScore !== null ? sc.projectedZScore.toFixed(3) : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
