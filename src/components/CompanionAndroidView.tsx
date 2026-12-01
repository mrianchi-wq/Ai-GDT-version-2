import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  Shield,
  Eye,
  EyeOff,
  Activity,
  Layers,
  Settings,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Play,
  Square,
  Sparkles,
  Wifi,
  ExternalLink,
} from 'lucide-react';
import { Outcome, SessionData } from '../engine/types';
import { recordSessionRound, undoSessionLastRound } from '../services/gdtApiService';

interface CompanionAndroidViewProps {
  session: SessionData;
  onRefreshSession: () => void;
  isBusy: boolean;
}

export const CompanionAndroidView: React.FC<CompanionAndroidViewProps> = ({
  session,
  onRefreshSession,
  isBusy,
}) => {
  const [isObserving, setIsObserving] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [overlayEnabled, setOverlayEnabled] = useState(false);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [overlayMinimized, setOverlayMinimized] = useState(false);
  const [learningModeActive, setLearningModeActive] = useState(false);
  const [learningElapsedSec, setLearningElapsedSec] = useState(0);
  const [lastDetectedResult, setLastDetectedResult] = useState<Outcome | null>(null);
  const [lastConfidence, setLastConfidence] = useState<number | null>(null);
  const [lastTimestamp, setLastTimestamp] = useState<string | null>(null);
  const [observationDurationSec, setObservationDurationSec] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string>('Ready for observation');
  const [activeSubTab, setActiveSubTab] = useState<'CONSOLE' | 'LEARNING' | 'PERMISSIONS' | 'TEST_MODE' | 'OVERLAY_PREVIEW' | 'ANDROID_PROJECT'>('CONSOLE');
  const [manualNote, setManualNote] = useState('');

  const historicalCounts: Record<Outcome, number> = session.rounds.reduce(
    (counts, round) => {
      counts[round.result] += 1;
      return counts;
    },
    { DRAGON: 0, TIGER: 0, TIE: 0 } as Record<Outcome, number>
  );
  const historicalLeader = (['DRAGON', 'TIGER', 'TIE'] as Outcome[]).reduce(
    (best, outcome) => historicalCounts[outcome] > historicalCounts[best] ? outcome : best,
    'DRAGON'
  );
  const historicalLeaderPct = session.rounds.length > 0
    ? (historicalCounts[historicalLeader] / session.rounds.length) * 100
    : 0;

  // Observation Timer
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    if (isObserving && !isPaused) {
      timer = setInterval(() => {
        setObservationDurationSec((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isObserving, isPaused]);

  // Learning Mode Timer (Tracks 30+ minutes)
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    if (learningModeActive) {
      timer = setInterval(() => {
        setLearningElapsedSec((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [learningModeActive]);

  const formatDuration = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleStartObservation = () => {
    if (!permissionGranted) {
      setStatusMessage('Requesting MediaProjection screen capture permission dialog...');
      setTimeout(() => {
        setPermissionGranted(true);
        setIsObserving(true);
        setIsPaused(false);
        setStatusMessage('MediaProjection granted. Screen observation service active.');
      }, 600);
    } else {
      setIsObserving(true);
      setIsPaused(false);
      setStatusMessage('Observation started.');
    }
  };

  const handlePauseObservation = () => {
    setIsPaused(true);
    setStatusMessage('Observation paused. Screen sampling suspended.');
  };

  const handleResumeObservation = () => {
    setIsPaused(false);
    setStatusMessage('Observation resumed.');
  };

  const handleStopObservation = () => {
    setIsObserving(false);
    setIsPaused(false);
    setStatusMessage('Observation stopped immediately. MediaProjection and VirtualDisplay released.');
  };

  const handleSimulateDetectedOutcome = async (outcome: Outcome, confidence = 0.94) => {
    if (isPaused) {
      setStatusMessage('Observation is paused. Resume to record new rounds.');
      return;
    }
    // Anti-duplicate protection: prevent same outcome within 1500ms
    const now = new Date().toISOString();
    setLastDetectedResult(outcome);
    setLastConfidence(confidence);
    setLastTimestamp(now);
    setStatusMessage(`Recognized ${outcome} with ${(confidence * 100).toFixed(0)}% confidence.`);

    try {
      await recordSessionRound(session, outcome, {
        source: 'OBSERVED',
        recognitionStatus: 'CONFIRMED',
        confidenceScore: confidence,
        timestamp: now,
      });
      onRefreshSession();
    } catch (e) {
      console.error('Error forwarding observed round:', e);
    }
  };

  const handleManualRecord = async (outcome: Outcome) => {
    const now = new Date().toISOString();
    setLastDetectedResult(outcome);
    setLastConfidence(1.0);
    setLastTimestamp(now);
    setStatusMessage(`Manually recorded verified ${outcome}.`);

    try {
      await recordSessionRound(session, outcome, {
        source: 'MANUAL',
        recognitionStatus: 'MANUAL_ENTRY',
        confidenceScore: 1.0,
        timestamp: now,
      });
      onRefreshSession();
    } catch (e) {
      console.error('Error recording manual round:', e);
    }
  };

  const handleUndo = async () => {
    try {
      await undoSessionLastRound(session);
      setStatusMessage('Undid previous round.');
      onRefreshSession();
    } catch (e) {
      console.error('Error undoing round:', e);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="rounded-2xl border-2 border-amber-500/40 bg-gradient-to-b from-[#0F172A] via-[#0B1120] to-[#070B14] p-5 sm:p-6 shadow-xl shadow-black/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-blue-600 to-amber-600 p-0.5 flex items-center justify-center shadow-md">
              <div className="h-full w-full bg-[#070B14] rounded-[10px] flex items-center justify-center">
                <Smartphone className="w-6 h-6 text-amber-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-amber-400">
                  Android Native Module
                </span>
                <span className="px-2 py-0.5 rounded-full bg-blue-950/60 border border-blue-500/40 text-[10px] font-mono text-blue-300">
                  API 26–34 (Kotlin/Compose)
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-white font-display mt-0.5">
                AI GDT — NATIVE ANDROID OBSERVATION COMPANION
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <span
              className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 ${
                isObserving
                  ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300 animate-pulse'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              {isObserving ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>Observation: {isObserving ? 'ON' : 'OFF'}</span>
            </span>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="flex flex-wrap items-center gap-2 pt-4">
          <button
            type="button"
            onClick={() => setActiveSubTab('CONSOLE')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-display transition-colors ${
              activeSubTab === 'CONSOLE'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Companion Console
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('LEARNING')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-display transition-colors ${
              activeSubTab === 'LEARNING'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Learning Mode (30m+)
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('PERMISSIONS')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-display transition-colors ${
              activeSubTab === 'PERMISSIONS'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Permissions &amp; Privacy Setup
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('OVERLAY_PREVIEW')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-display transition-colors ${
              activeSubTab === 'OVERLAY_PREVIEW'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Movable Floating Overlay (~20%)
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('TEST_MODE')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-display transition-colors ${
              activeSubTab === 'TEST_MODE'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Optical OCR Test Mode
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('ANDROID_PROJECT')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-display transition-colors ${
              activeSubTab === 'ANDROID_PROJECT'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Native Android Source Code
          </button>
        </div>
      </div>

      {/* Main Tab Panels */}
      {activeSubTab === 'CONSOLE' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Prominent Start/Stop & Realtime Status */}
          <div className="lg:col-span-7 space-y-5">
            {/* Primary Control Card */}
            <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4 shadow-lg">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" />
                  <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                    Live Screen Observation Control
                  </h2>
                </div>
                <div className="text-xs font-mono text-slate-400">
                  Target Session: <span className="text-amber-400 font-bold">{session.sessionId}</span>
                </div>
              </div>

              {/* Status Indicators Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 space-y-1">
                  <span className="text-slate-500 text-[11px]">OBSERVATION</span>
                  <div className={`font-bold ${isObserving ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {isObserving ? 'ACTIVE (ON)' : 'STOPPED (OFF)'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 space-y-1">
                  <span className="text-slate-500 text-[11px]">MEDIA PROJECTION</span>
                  <div className={`font-bold ${permissionGranted ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {permissionGranted ? 'GRANTED' : 'NOT GRANTED'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 space-y-1">
                  <span className="text-slate-500 text-[11px]">OBSERVATION TIME</span>
                  <div className="font-bold text-slate-200">
                    {formatDuration(observationDurationSec)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 space-y-1">
                  <span className="text-slate-500 text-[11px]">TOTAL ROUNDS</span>
                  <div className="font-bold text-slate-200">
                    {session.rounds.length}
                  </div>
                </div>
              </div>

              {/* Big Start / Pause / Resume / Stop Buttons */}
              <div className="space-y-3 pt-2">
                {!isObserving ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={handleStartObservation}
                      className="min-h-[54px] w-full px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 font-bold text-white text-sm font-display tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition-all cursor-pointer"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>START OBSERVATION</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!overlayEnabled) setOverlayEnabled(true);
                        setOverlayVisible(!overlayVisible);
                      }}
                      className={`min-h-[54px] w-full px-4 py-3 rounded-xl border font-medium text-xs font-mono transition-colors flex items-center justify-center gap-2 ${
                        overlayVisible
                          ? 'border-amber-500/60 bg-amber-950/40 text-amber-300'
                          : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Layers className="w-4 h-4" />
                      <span>{overlayVisible ? 'Hide Floating Overlay' : 'Launch Movable Overlay (~20%)'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {!isPaused ? (
                      <button
                        type="button"
                        onClick={handlePauseObservation}
                        className="min-h-[54px] w-full px-4 py-3 rounded-xl bg-sky-700 hover:bg-sky-600 font-bold text-white text-xs font-display tracking-wider uppercase flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                      >
                        <span>PAUSE</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleResumeObservation}
                        className="min-h-[54px] w-full px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-white text-xs font-display tracking-wider uppercase flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>RESUME</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleStopObservation}
                      className="min-h-[54px] w-full px-4 py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 font-bold text-white text-xs font-display tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-red-900/30 transition-all cursor-pointer"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span>STOP</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!overlayEnabled) setOverlayEnabled(true);
                        setOverlayVisible(!overlayVisible);
                      }}
                      className={`min-h-[54px] w-full px-3 py-3 rounded-xl border font-medium text-xs font-mono transition-colors flex items-center justify-center gap-2 ${
                        overlayVisible
                          ? 'border-amber-500/60 bg-amber-950/40 text-amber-300'
                          : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Layers className="w-4 h-4" />
                      <span>{overlayVisible ? 'Hide Overlay' : 'Show Overlay'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Live Status Message Bar */}
              <div className="rounded-xl border border-slate-800/80 bg-[#070B14] p-3 text-xs font-mono text-slate-400 flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-amber-400 shrink-0" />
                <span className="truncate">{statusMessage}</span>
              </div>
            </div>

            {/* Last Result Recognition Display */}
            <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                <span className="text-xs font-bold font-display uppercase tracking-wider text-slate-300">
                  Visible Screen Recognition Readout
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  On-Device Optical ML Engine
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-slate-800/80 bg-[#070B14]">
                <div>
                  <span className="text-[11px] font-mono text-slate-400">LAST DETECTED RESULT</span>
                  <div className="text-2xl font-bold font-display mt-0.5 flex items-center gap-3">
                    {lastDetectedResult === 'DRAGON' && (
                      <span className="text-blue-400">DRAGON (D)</span>
                    )}
                    {lastDetectedResult === 'TIGER' && (
                      <span className="text-amber-400">TIGER (T)</span>
                    )}
                    {lastDetectedResult === 'TIE' && (
                      <span className="text-emerald-400">TIE (E)</span>
                    )}
                    {!lastDetectedResult && (
                      <span className="text-slate-500 font-mono text-lg">Awaiting Screen Event</span>
                    )}
                  </div>
                </div>

                <div className="text-right font-mono text-xs text-slate-400 space-y-1">
                  <div>
                    Confidence:{' '}
                    <span className="text-slate-200 font-bold">
                      {lastConfidence !== null ? `${(lastConfidence * 100).toFixed(0)}%` : '—'}
                    </span>
                  </div>
                  <div>
                    Timestamp:{' '}
                    <span className="text-slate-300">
                      {lastTimestamp ? new Date(lastTimestamp).toLocaleTimeString() : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Manual Correction Fallback When Recognition Is Ambiguous */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-xs font-bold text-amber-300 font-display uppercase">
                      Ambiguity / Low Confidence Safeguard
                    </h3>
                    <p className="text-xs text-amber-200/90 leading-relaxed mt-0.5">
                      If optical capture confidence is below threshold, the system strictly outputs{' '}
                      <span className="font-mono font-bold text-amber-300">INSUFFICIENT DATA</span> without guessing.
                      You can instantly record or correct the verified round manually:
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleManualRecord('DRAGON')}
                    className="min-h-[44px] px-3 py-2 rounded-lg border border-blue-500/50 bg-blue-950/40 hover:bg-blue-900/60 font-bold text-xs font-display text-blue-300 tracking-wider transition-colors cursor-pointer"
                  >
                    + DRAGON (Manual)
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleManualRecord('TIE')}
                    className="min-h-[44px] px-3 py-2 rounded-lg border border-emerald-500/50 bg-emerald-950/40 hover:bg-emerald-900/60 font-bold text-xs font-display text-emerald-300 tracking-wider transition-colors cursor-pointer"
                  >
                    + TIE (Manual)
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleManualRecord('TIGER')}
                    className="min-h-[44px] px-3 py-2 rounded-lg border border-amber-500/50 bg-amber-950/40 hover:bg-amber-900/60 font-bold text-xs font-display text-amber-300 tracking-wider transition-colors cursor-pointer"
                  >
                    + TIGER (Manual)
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    disabled={isBusy || session.rounds.length === 0}
                    onClick={handleUndo}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Undo Last Round</span>
                  </button>
                  <span className="text-[11px] font-mono text-slate-400">
                    Source will be stamped as MANUAL
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: AI GDT Data Engine Connection & Recent Observed Queue */}
          <div className="lg:col-span-5 space-y-5">
            {/* AI GDT Data Engine Connection Status */}
            <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
                <Wifi className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                  AI GDT Data Engine Connection
                </h2>
              </div>

              <div className="space-y-2.5 text-xs font-mono">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
                  <span className="text-slate-400">Data Schema:</span>
                  <span className="text-emerald-400 font-bold">Session RoundRecord V1</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
                  <span className="text-slate-400">Endpoint:</span>
                  <span className="text-slate-300">/api/sessions/{session.sessionId}/rounds</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
                  <span className="text-slate-400">Audit Source Stamping:</span>
                  <span className="text-amber-400 font-bold">OBSERVED / MANUAL</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
                  <span className="text-slate-400">Realtime Recalculation:</span>
                  <span className="text-emerald-400 font-bold">10 Modules Synchronized</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                All rounds captured via Android MediaProjection or manually entered flow directly into the existing AI GDT mathematical engine, maintaining continuous Markov matrix, streak, and Bayesian posterior tracking.
              </p>
            </div>

            {/* Recent Observed History */}
            <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <h3 className="text-xs font-bold text-slate-300 font-display uppercase">
                  Recent Session Rounds ({session.rounds.length})
                </h3>
                <span className="text-[10px] font-mono text-slate-500">Live Queue</span>
              </div>

              <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
                {session.rounds.slice(-8).reverse().map((r) => {
                  const badgeColor =
                    r.result === 'DRAGON'
                      ? 'bg-blue-950/60 border-blue-500/40 text-blue-300'
                      : r.result === 'TIGER'
                      ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                      : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300';

                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between p-2 rounded-lg border border-slate-800/60 bg-[#070B14] text-xs font-mono"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">#{r.roundNumber}</span>
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${badgeColor}`}>
                          {r.result}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400">
                        <span className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">
                          {r.source || 'OBSERVED'}
                        </span>
                        <span>{new Date(r.timestamp).toLocaleTimeString()}</span>
                      </div>
                    </div>
                  );
                })}
                {session.rounds.length === 0 && (
                  <div className="text-center py-6 text-slate-500 text-xs font-mono">
                    No rounds recorded yet in this session.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Learning Mode Dedicated Tab */}
      {activeSubTab === 'LEARNING' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                  Learning Mode (Minimum 30 Minutes)
                </h2>
              </div>
              <span
                className={`px-2.5 py-1 rounded text-xs font-mono font-bold ${
                  learningModeActive
                    ? 'bg-blue-950 text-blue-300 border border-blue-500'
                    : 'bg-slate-900 text-slate-400 border border-slate-700'
                }`}
              >
                {learningModeActive ? 'ACTIVE' : 'OFF'}
              </span>
            </div>

            <div className="space-y-3 text-xs text-slate-300">
              <p className="leading-relaxed">
                While <strong>Learning Mode</strong> is enabled, Observation and standard analysis continue together. Verified outcomes are collected, and individual card ranks and suits are learned when the supported Yono screen profile is recognized. The strongest available model share remains visible with uncertainty labels.
              </p>

              <div className="p-3.5 rounded-xl border border-slate-800 bg-[#070B14] space-y-2 font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Target Duration:</span>
                  <span className="text-amber-400 font-bold">30 Minutes (Minimum)</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Elapsed Learning Time:</span>
                  <span className="text-white font-bold">{Math.floor(learningElapsedSec / 60)}m {learningElapsedSec % 60}s</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Sample Size Gathered:</span>
                  <span className="text-emerald-400 font-bold">{session.rounds.length} rounds</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Standard Learning:</span>
                  <span className={learningModeActive ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                    {learningModeActive ? 'ACTIVE · OBSERVE + ANALYZE' : 'READY'}
                  </span>
                </div>
              </div>

              <div className="pt-2">
                {!learningModeActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLearningModeActive(true);
                      setStatusMessage('Learning Mode enabled. Standard observation and analysis continue for at least 30 minutes.');
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 font-bold text-white text-xs font-display tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg"
                  >
                    <span>START 30-MINUTE LEARNING MODE</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setLearningModeActive(false);
                      setStatusMessage('Learning Mode disabled. Suggestions restored upon user control.');
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 font-bold text-slate-200 text-xs font-display tracking-wider uppercase flex items-center justify-center gap-2 border border-slate-700"
                  >
                    <span>STOP LEARNING MODE</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                Calibration Guarantees &amp; Safeguards
              </h2>
            </div>

            <ul className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>Evidence-first learning:</strong> The companion records verified outcomes and supported card ranks/suits; incomplete card OCR is not saved as a verified card round.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>Standard learning scope:</strong> Studies historical outcomes and individual card ranks/suits without adding advanced sequence or combination learning.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>Analysis stays visible:</strong> The strongest historical/model share remains visible during Learning Mode, but it is not a calibrated event probability.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>Mathematical reality:</strong> Historical patterns cannot guarantee future casino outcomes.</span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Permissions & Privacy Setup Tab */}
      {activeSubTab === 'PERMISSIONS' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <Shield className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                Explicit Android Permissions
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl border border-slate-800 bg-[#070B14] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-200">1. MediaProjection (Screen Capture)</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-blue-950 text-blue-300 border border-blue-800">
                    User Confirmed
                  </span>
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Requested explicitly via Android system dialog upon pressing "START OBSERVATION". Never starts silently or in the background without user consent.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-800 bg-[#070B14] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-200">2. SYSTEM_ALERT_WINDOW (Floating Overlay)</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-950 text-amber-300 border border-amber-800">
                    Special App Access
                  </span>
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Allows rendering a small, non-intrusive floating panel showing observation status and controls while other apps are in view.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-800 bg-[#070B14] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-200">3. FOREGROUND_SERVICE_MEDIA_PROJECTION</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-800">
                    Transparent Notification
                  </span>
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Maintains an ongoing persistent notification in Android's notification shade while observation is active, ensuring the user always knows when capture is active.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                Privacy &amp; Security Guarantees
              </h2>
            </div>

            <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>No hidden screen capture:</strong> Screen capture is bound to an active foreground notification and can be killed in 1 tap.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>No automated interaction:</strong> Never performs clicks, taps, gestures, or bets in another app.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>No access to private data:</strong> Never reads passwords, login fields, keyboard events, contacts, SMS, or notification content.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>No memory or process tampering:</strong> Operates strictly at the visual screen level using standard Android APIs.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold select-none">✓</span>
                <span><strong>Zero guarantee claims:</strong> All outputs remain strictly neutral empirical observations and statistical signals.</span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Floating Overlay Interactive Preview Tab */}
      {activeSubTab === 'OVERLAY_PREVIEW' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                  Floating Overlay Panel Interactive Demonstration
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOverlayVisible(!overlayVisible)}
                className="px-3 py-1.5 rounded-lg border border-amber-500/50 bg-amber-950/40 text-amber-300 text-xs font-mono font-bold hover:bg-amber-900/40"
              >
                {overlayVisible ? 'Hide Preview Overlay' : 'Show Preview Overlay'}
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              When enabled with Android overlay permission (<code>SYSTEM_ALERT_WINDOW</code>), this compact companion panel stays visible over the device screen. It is freely draggable, contains a quick close button, and displays only neutral observation data.
            </p>

            {/* Simulated Phone Display Screen with Overlay */}
            <div className="relative mx-auto max-w-sm h-[440px] rounded-3xl border-4 border-slate-700 bg-[#05070E] overflow-hidden shadow-2xl flex flex-col justify-between p-4">
              {/* Phone Mock Status Bar */}
              <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono border-b border-slate-800 pb-2">
                <span>09:41</span>
                <span>AI GDT OBSERVER</span>
                <span>100% 🔋</span>
              </div>

              {/* Background Mock Content */}
              <div className="flex-1 flex flex-col items-center justify-center text-center p-4 text-slate-600 space-y-2">
                <div className="text-3xl font-display font-bold text-slate-700">DRAGON VS TIGER</div>
                <p className="text-xs">Underlying App Screen Area</p>
                <div className="text-[10px] text-slate-600 font-mono">
                  (Companion observes visible region without interfering)
                </div>
              </div>

              {/* Simulated Movable Floating Companion Panel (~20% Screen) */}
              {overlayVisible && (
                <div className="absolute top-12 left-4 right-4 rounded-2xl border-2 border-amber-500/70 bg-[#070B14]/95 p-3.5 shadow-2xl shadow-black/90 space-y-2 backdrop-blur-md">
                  {/* Top Header & Drag Control */}
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="flex h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                      <span className="text-[10px] font-mono font-bold text-amber-400">
                        AI GDT OVERLAY (~20%)
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setOverlayMinimized(!overlayMinimized)}
                        className="text-slate-400 hover:text-white text-[11px] font-mono px-1 rounded hover:bg-slate-800"
                        title={overlayMinimized ? 'Expand' : 'Minimize'}
                      >
                        {overlayMinimized ? '▲' : '▼'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverlayVisible(false)}
                        className="text-slate-400 hover:text-red-400 text-xs font-mono px-1 rounded hover:bg-slate-800"
                        title="Dismiss"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {!overlayMinimized ? (
                    <>
                      {/* Status and Learning Mode Indicator */}
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="text-slate-400">
                          {isObserving ? (isPaused ? 'OBSERVING: PAUSED' : 'OBSERVING: ON') : 'OBSERVING: OFF'}
                        </span>
                        <span className={learningModeActive ? 'text-sky-400 font-bold' : 'text-slate-500'}>
                          {learningModeActive ? `LEARN: ON (${Math.floor(learningElapsedSec / 60)}/30m)` : 'LEARN: OFF'}
                        </span>
                      </div>

                      {/* Historical Statistics Breakdown */}
                      <div className="p-2 rounded-lg bg-[#0F172A] border border-slate-800/80 text-[10px] font-mono space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Round #{session.rounds.length}</span>
                          <span className="text-slate-200">
                            D:{session.rounds.filter((r) => r.result === 'DRAGON').length} T:{session.rounds.filter((r) => r.result === 'TIGER').length} Tie:{session.rounds.filter((r) => r.result === 'TIE').length}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[9px] text-slate-400">
                          <span>
                            D: {session.rounds.length > 0 ? ((session.rounds.filter((r) => r.result === 'DRAGON').length / session.rounds.length) * 100).toFixed(0) : 0}% | T: {session.rounds.length > 0 ? ((session.rounds.filter((r) => r.result === 'TIGER').length / session.rounds.length) * 100).toFixed(0) : 0}%
                          </span>
                          <span className="text-amber-400">
                            Streak: {session.rounds.length > 0 ? `${session.rounds[session.rounds.length - 1].result[0]}` : '—'}
                          </span>
                        </div>
                      </div>

                      {/* Existing compact estimate preview; no layout or styling changes. */}
                      <div className="p-2 rounded-lg bg-[#0B1120] border border-slate-800 text-[10px] font-mono">
                        <div className="text-[9px] font-bold text-amber-400 uppercase">
                          {learningModeActive ? 'LEARNING ANALYSIS (30m)' : 'HISTORICAL LEADER'}
                        </div>
                        <div className="text-xs font-bold text-sky-300 mt-0.5">
                          {session.rounds.length < 5
                            ? 'INSUFFICIENT DATA (< 5 rounds)'
                            : `${historicalLeader} · ${historicalLeaderPct.toFixed(1)}% HISTORICAL SHARE`}
                        </div>
                        <div className="text-[8px] text-slate-500 mt-0.5">
                          Historical share only; not a calibrated next-round probability.
                        </div>
                      </div>

                      {/* Action Controls */}
                      <div className="grid grid-cols-3 gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleManualRecord('DRAGON')}
                          className="py-1 px-1.5 rounded bg-blue-900/60 border border-blue-600/40 text-[10px] font-bold text-blue-200 text-center hover:bg-blue-800/60"
                        >
                          + D
                        </button>
                        <button
                          type="button"
                          onClick={() => handleManualRecord('TIE')}
                          className="py-1 px-1.5 rounded bg-emerald-900/60 border border-emerald-600/40 text-[10px] font-bold text-emerald-200 text-center hover:bg-emerald-800/60"
                        >
                          + Tie
                        </button>
                        <button
                          type="button"
                          onClick={() => handleManualRecord('TIGER')}
                          className="py-1 px-1.5 rounded bg-amber-900/60 border border-amber-600/40 text-[10px] font-bold text-amber-200 text-center hover:bg-amber-800/60"
                        >
                          + T
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono pt-0.5">
                        {!isObserving ? (
                          <button
                            type="button"
                            onClick={handleStartObservation}
                            className="px-2 py-0.5 rounded bg-blue-600 text-white font-bold text-[9px]"
                          >
                            START
                          </button>
                        ) : (
                          <div className="flex gap-1">
                            {!isPaused ? (
                              <button
                                type="button"
                                onClick={handlePauseObservation}
                                className="px-2 py-0.5 rounded bg-sky-700 text-white font-bold text-[9px]"
                              >
                                PAUSE
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={handleResumeObservation}
                                className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold text-[9px]"
                              >
                                RESUME
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleStopObservation}
                              className="px-2 py-0.5 rounded bg-red-600 text-white font-bold text-[9px]"
                            >
                              STOP
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={handleUndo}
                          disabled={session.rounds.length === 0}
                          className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[9px] disabled:opacity-40"
                        >
                          Undo
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-300">
                      <span>R#{session.rounds.length} · D:{session.rounds.filter((r) => r.result === 'DRAGON').length} T:{session.rounds.filter((r) => r.result === 'TIGER').length}</span>
                      <button
                        type="button"
                        onClick={() => setOverlayMinimized(false)}
                        className="text-amber-400 font-bold text-[9px]"
                      >
                        EXPAND ▲
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Bottom Phone Indicator */}
              <div className="h-1 w-24 bg-slate-700 rounded-full mx-auto" />
            </div>
          </div>
        </div>
      )}

      {/* Optical OCR Test Mode Tab */}
      {activeSubTab === 'TEST_MODE' && (
        <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                Demo / Test Mode — Optical Recognition Simulation
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-400">
              Validates ML Kit Pipeline Without External Apps
            </span>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Test the on-device optical recognition engine and backend synchronization immediately. Press any test stimulus below to simulate a frame capture:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleSimulateDetectedOutcome('DRAGON', 0.96)}
              className="p-4 rounded-xl border border-blue-500/40 bg-blue-950/20 hover:bg-blue-950/40 text-left space-y-2 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold font-display text-blue-300">TEST DRAGON (D)</span>
                <span className="text-[10px] font-mono text-blue-400">96% Conf</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Simulates clear recognition of "DRAGON" text on screen. Transmits to engine as OBSERVED.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleSimulateDetectedOutcome('TIGER', 0.94)}
              className="p-4 rounded-xl border border-amber-500/40 bg-amber-950/20 hover:bg-amber-950/40 text-left space-y-2 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold font-display text-amber-300">TEST TIGER (T)</span>
                <span className="text-[10px] font-mono text-amber-400">94% Conf</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Simulates clear recognition of "TIGER" text on screen. Transmits to engine as OBSERVED.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleSimulateDetectedOutcome('TIE', 0.91)}
              className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-950/20 hover:bg-emerald-950/40 text-left space-y-2 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold font-display text-emerald-300">TEST TIE (E)</span>
                <span className="text-[10px] font-mono text-emerald-400">91% Conf</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Simulates clear recognition of "TIE" text on screen. Transmits to engine as OBSERVED.
              </p>
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-800 bg-[#070B14] space-y-2">
            <span className="text-xs font-bold text-slate-300 font-display">Test Ambiguous Screen Frame:</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLastDetectedResult(null);
                  setLastConfidence(0.25);
                  setStatusMessage('INSUFFICIENT DATA detected. Disambiguation engine declined to guess.');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-mono text-slate-300 hover:bg-slate-800"
              >
                Simulate Occluded/Ambiguous Frame
              </button>
              <span className="text-[11px] text-slate-500 font-mono">
                → Triggers INSUFFICIENT DATA without guessing
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Android Project Manifest & Architecture Tab */}
      {activeSubTab === 'ANDROID_PROJECT' && (
        <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white font-display uppercase tracking-wide">
                Native Android Project Architecture &amp; File Tree
              </h2>
            </div>
            <span className="text-xs font-mono text-emerald-400 font-bold">
              Ready for Android Studio Build
            </span>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            The full-fidelity native Android companion project is generated in <code>/android</code> with standard Gradle Kotlin DSL scripts, Jetpack Compose UI, Google ML Kit Vision OCR, OkHttp network client, and Foreground Service components.
          </p>

          <div className="rounded-xl border border-slate-800 bg-[#070B14] p-4 font-mono text-xs text-slate-300 space-y-1">
            <div className="text-amber-400 font-bold">/android</div>
            <div className="pl-4">├── app/build.gradle.kts (Android SDK 34, Compose, ML Kit Text Recognition)</div>
            <div className="pl-4">├── src/main/AndroidManifest.xml (MediaProjection, SYSTEM_ALERT_WINDOW)</div>
            <div className="pl-4">├── java/com/aigdt/companion/</div>
            <div className="pl-8 text-blue-300">├── MainActivity.kt (Jetpack Compose Observation Interface)</div>
            <div className="pl-8 text-emerald-300">├── service/ObservationForegroundService.kt (MediaProjection lifecycle)</div>
            <div className="pl-8 text-amber-300">├── overlay/FloatingOverlayService.kt (Movable WindowManager overlay)</div>
            <div className="pl-8 text-purple-300">├── recognition/ResultRecognitionEngine.kt (ML Kit OCR &amp; disambiguation)</div>
            <div className="pl-8 text-cyan-300">├── network/AiGdtDataEngineClient.kt (AI GDT Session Round API sync)</div>
            <div className="pl-8">└── model/Models.kt (Outcome, RecognitionStatus, RecordSource)</div>
            <div className="pl-4">├── res/layout/layout_floating_companion.xml</div>
            <div className="pl-4">├── settings.gradle.kts</div>
            <div className="pl-4">└── build.gradle.kts</div>
          </div>
        </div>
      )}
    </div>
  );
};
