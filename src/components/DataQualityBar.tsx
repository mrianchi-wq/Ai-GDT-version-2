import React from 'react';
import { DataQualityReport } from '../engine/types';

interface DataQualityBarProps {
  report: DataQualityReport;
  isOfflineFallback: boolean;
}

export const DataQualityBar: React.FC<DataQualityBarProps> = ({ report, isOfflineFallback }) => {
  const qualityColor = {
    HIGH: 'text-emerald-400',
    MODERATE: 'text-amber-400',
    LOW: 'text-orange-400',
    INSUFFICIENT: 'text-slate-400',
  }[report.overallQuality];

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0B1120] px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-300">
        <span className="font-semibold text-slate-200">Data Quality Indicator:</span>
        <span className={`font-mono font-semibold ${qualityColor}`}>
          {report.overallQuality} ({report.qualityScore}/100)
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="font-mono tabular-nums">{report.sampleAdequacyLabel}</span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="font-mono tabular-nums">
          Valid: {report.validRounds}/{report.totalRounds}
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="font-mono tabular-nums">
          Missing/Invalid: {report.missingSequenceGaps + report.invalidValuesCount}
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="font-mono tabular-nums">
          Module Conflicts: {report.conflictingModulesCount}
        </span>
      </div>

      <div className="flex items-center gap-2 text-slate-400 shrink-0">
        <span>
          {isOfflineFallback
            ? 'Persistence: Local Engine Cache Active'
            : 'Persistence: Server + Local Synced'}
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="text-slate-400">Statistical signals only (non-guaranteed)</span>
      </div>
    </div>
  );
};
