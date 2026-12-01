import React, { useState } from 'react';
import { X, Upload, Download, FileSpreadsheet, FileJson, CheckCircle2, AlertTriangle } from 'lucide-react';
import { FullAnalysisReport, Outcome, SessionData } from '../engine/types';
import { validateAndParseImportPayload } from '../engine/gdtEngine';
import { exportSessionAsCsv, exportSessionAsJson } from '../services/gdtApiService';

interface ImportExportModalProps {
  isOpen: boolean;
  initialMode: 'IMPORT' | 'EXPORT';
  session: SessionData;
  analysis: FullAnalysisReport;
  onClose: () => void;
  onImportSubmit: (params: {
    rawData: string;
    format: 'JSON' | 'CSV' | 'AUTO';
    mode: 'APPEND' | 'REPLACE' | 'NEW_SESSION';
    customSessionName?: string;
  }) => Promise<void>;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  isOpen,
  initialMode,
  session,
  analysis,
  onClose,
  onImportSubmit,
}) => {
  const [activeTab, setActiveTab] = useState<'IMPORT' | 'EXPORT'>(initialMode);
  const [rawData, setRawData] = useState('');
  const [format, setFormat] = useState<'AUTO' | 'JSON' | 'CSV'>('AUTO');
  const [importMode, setImportMode] = useState<'APPEND' | 'REPLACE' | 'NEW_SESSION'>('APPEND');
  const [customSessionName, setCustomSessionName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const liveValidation = rawData.trim()
    ? validateAndParseImportPayload(rawData, format)
    : null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result;
      if (typeof content === 'string') {
        setRawData(content);
        if (file.name.toLowerCase().endsWith('.json')) setFormat('JSON');
        else if (file.name.toLowerCase().endsWith('.csv')) setFormat('CSV');
      }
    };
    reader.readAsText(file);
  };

  const loadReferenceDataset = (count: number) => {
    setErrorMsg(null);
    const patternBlock: Outcome[] = [
      'DRAGON', 'DRAGON', 'TIGER', 'DRAGON', 'TIGER', 'TIGER', 'TIGER', 'TIE',
      'DRAGON', 'TIGER', 'DRAGON', 'TIGER', 'DRAGON', 'DRAGON', 'DRAGON', 'DRAGON',
      'TIGER', 'TIGER', 'TIE', 'TIGER', 'DRAGON', 'DRAGON', 'TIGER', 'TIGER', 'DRAGON',
    ];
    const items: Array<{ roundNumber: number; result: Outcome; timestamp: string }> = [];
    const baseTime = Date.now() - count * 35000;
    for (let i = 0; i < count; i++) {
      items.push({
        roundNumber: i + 1,
        result: patternBlock[i % patternBlock.length],
        timestamp: new Date(baseTime + i * 35000).toISOString(),
      });
    }
    setFormat('JSON');
    setRawData(
      JSON.stringify(
        {
          name: `Reference ${count}-Round Shoe Dataset`,
          rounds: items,
        },
        null,
        2
      )
    );
  };

  const handleExecuteImport = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const check = validateAndParseImportPayload(rawData, format);
    if (!check.valid) {
      setErrorMsg(check.error || 'Import validation failed.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onImportSubmit({
        rawData,
        format,
        mode: importMode,
        customSessionName: customSessionName.trim() || undefined,
      });
      setSuccessMsg(`Imported ${check.parsedRounds.length} validated rounds.`);
      setRawData('');
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import dataset.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-[#0B1120] text-slate-100 overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-white font-display">
              Session Data Import &amp; Export
            </h2>
            <p className="text-xs text-slate-400">
              Active Session: <span className="font-mono text-slate-200">{session.sessionId}</span> ·{' '}
              <span className="font-mono">{session.rounds.length} rounds</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4 flex items-center gap-2 border-b border-slate-800/80 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('IMPORT')}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'IMPORT'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Upload className="w-4 h-4" />
            Import &amp; Validate Data
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('EXPORT')}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'EXPORT'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Download className="w-4 h-4" />
            Export Session (JSON / CSV)
          </button>
        </div>

        <div className="p-5 max-h-[75vh] overflow-y-auto space-y-4">
          {activeTab === 'IMPORT' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-300">
                  Paste JSON, CSV rows, or shorthand sequence (e.g.,{' '}
                  <code className="font-mono text-amber-300">D, T, D, D, E, T</code>):
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadReferenceDataset(30)}
                    className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition-colors whitespace-nowrap"
                  >
                    Load 30-Round Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => loadReferenceDataset(100)}
                    className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-amber-300 transition-colors whitespace-nowrap"
                  >
                    Load 100-Round Sample
                  </button>
                  <label className="px-2.5 py-1.5 rounded-md bg-blue-950/80 border border-blue-500/40 hover:bg-blue-900/60 text-xs text-blue-200 cursor-pointer transition-colors whitespace-nowrap">
                    Upload File (.json/.csv)
                    <input
                      type="file"
                      accept=".json,.csv,.txt"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <textarea
                value={rawData}
                onChange={(e) => {
                  setRawData(e.target.value);
                  setErrorMsg(null);
                }}
                rows={6}
                placeholder={'Example shorthand: D, D, T, D, E, T, T\nOr CSV: Round,Result\n1,DRAGON\n2,TIGER'}
                className="w-full rounded-xl border border-slate-800 bg-[#070B14] p-3.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-blue-500"
              />

              {liveValidation && (
                <div
                  className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 ${
                    liveValidation.valid
                      ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                      : 'border-red-500/40 bg-red-950/30 text-red-200'
                  }`}
                >
                  {liveValidation.valid ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    {liveValidation.valid ? (
                      <span>
                        Validated{' '}
                        <strong className="font-mono">
                          {liveValidation.parsedRounds.length}
                        </strong>{' '}
                        rounds ready for import (Dragon:{' '}
                        {liveValidation.parsedRounds.filter((r) => r.result === 'DRAGON').length},
                        Tiger:{' '}
                        {liveValidation.parsedRounds.filter((r) => r.result === 'TIGER').length},
                        Tie:{' '}
                        {liveValidation.parsedRounds.filter((r) => r.result === 'TIE').length}).
                      </span>
                    ) : (
                      <span>{liveValidation.error}</span>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'APPEND', label: 'Append to Current', desc: `Add after round #${session.rounds.length}` },
                    { id: 'REPLACE', label: 'Replace Current', desc: `Overwrite ${session.sessionId}` },
                    { id: 'NEW_SESSION', label: 'Create New Session', desc: 'Initialize separate session' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setImportMode(opt.id)}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      importMode === opt.id
                        ? 'border-blue-500 bg-blue-950/30 text-white'
                        : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>

              {importMode === 'NEW_SESSION' && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Custom Session Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={customSessionName}
                    onChange={(e) => setCustomSessionName(e.target.value)}
                    placeholder="e.g., Shoe Verification Batch #04"
                    className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
                  {successMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || !rawData.trim()}
                  onClick={handleExecuteImport}
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                >
                  {isSubmitting ? 'Validating & Importing...' : 'Validate & Import Rounds'}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-[#070B14] p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-200">
                  Export Summary for {session.name} ({session.sessionId})
                </div>
                <div className="text-xs text-slate-400 flex flex-wrap gap-x-3 gap-y-1 font-mono tabular-nums">
                  <span>Total Rounds: {analysis.core.totalRounds}</span>
                  <span>·</span>
                  <span>Dragon: {analysis.core.dragonCount} ({analysis.core.dragonPct}%)</span>
                  <span>·</span>
                  <span>Tiger: {analysis.core.tigerCount} ({analysis.core.tigerPct}%)</span>
                  <span>·</span>
                  <span>Tie: {analysis.core.tieCount} ({analysis.core.tiePct}%)</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => exportSessionAsJson(session, analysis)}
                  className="min-h-[64px] p-4 rounded-xl border border-blue-500/40 bg-blue-950/20 hover:bg-blue-950/40 flex items-center gap-3.5 text-left transition-colors"
                >
                  <FileJson className="w-7 h-7 text-blue-400 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-white">Export Complete JSON</div>
                    <div className="text-xs text-slate-400">
                      Includes session metadata, all rounds, Next Round Analysis, and full statistical summary
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => exportSessionAsCsv(session)}
                  className="min-h-[64px] p-4 rounded-xl border border-amber-500/40 bg-amber-950/20 hover:bg-amber-950/40 flex items-center gap-3.5 text-left transition-colors"
                >
                  <FileSpreadsheet className="w-7 h-7 text-amber-400 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-white">Export Rounds CSV</div>
                    <div className="text-xs text-slate-400">
                      Spreadsheet-ready table with Session ID, Round, Result, and Timestamp
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
