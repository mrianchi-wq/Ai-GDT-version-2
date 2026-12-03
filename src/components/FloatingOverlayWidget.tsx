import React, { useEffect, useRef, useState } from 'react';
import { Move, Minimize2, Maximize2, X, Unlock, RotateCcw } from 'lucide-react';
import { FullAnalysisReport, Outcome, SessionData } from '../engine/types';
import { resolveSmartOverlayDecision } from '../engine/smartOverlay';

interface FloatingOverlayWidgetProps {
  isOpen: boolean;
  isMinimized: boolean;
  isTouchThrough: boolean;
  session: SessionData;
  analysis: FullAnalysisReport;
  isBusy: boolean;
  onSetMinimized: (minimized: boolean) => void;
  onSetTouchThrough: (enabled: boolean) => void;
  onClose: () => void;
  onRecordResult: (outcome: Outcome) => Promise<void>;
  onUndoLast: () => Promise<void>;
}

export const FloatingOverlayWidget: React.FC<FloatingOverlayWidgetProps> = ({
  isOpen,
  isMinimized,
  isTouchThrough,
  session,
  analysis,
  isBusy,
  onSetMinimized,
  onSetTouchThrough,
  onClose,
  onRecordResult,
  onUndoLast,
}) => {
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 92 };
    return {
      x: Math.max(16, window.innerWidth - 284),
      y: 88,
    };
  });

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const clampToViewport = () => {
      if (typeof window === 'undefined') return;
      const w = panelRef.current?.offsetWidth || 256;
      const h = panelRef.current?.offsetHeight || 220;
      const maxX = Math.max(12, window.innerWidth - w - 12);
      const maxY = Math.max(12, window.innerHeight - h - 12);
      setPos((prev) => ({
        x: Math.min(Math.max(12, prev.x), maxX),
        y: Math.min(Math.max(12, prev.y), maxY),
      }));
    };

    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, []);

  if (!isOpen) return null;

  const decision = resolveSmartOverlayDecision(analysis.nextRound);
  const isObserving = session.status === 'ACTIVE';
  const isLearning = session.learningModeConfig?.isEnabled === true;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isTouchThrough) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const w = panelRef.current?.offsetWidth || 256;
    const h = panelRef.current?.offsetHeight || 220;
    const maxX = Math.max(12, window.innerWidth - w - 12);
    const maxY = Math.max(12, window.innerHeight - h - 12);
    setPos({
      x: Math.min(Math.max(12, dragRef.current.origX + dx), maxX),
      y: Math.min(Math.max(12, dragRef.current.origY + dy), maxY),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const outcomeTone = !decision.hasPrediction
    ? 'border-white/15 bg-slate-950/75 text-slate-200'
    : decision.outcome === 'DRAGON'
    ? 'border-blue-400/55 bg-blue-950/55 text-blue-100'
    : decision.outcome === 'TIGER'
    ? 'border-amber-400/55 bg-amber-950/55 text-amber-100'
    : 'border-emerald-400/55 bg-emerald-950/55 text-emerald-100';

  return (
    <div
      className="fixed z-50 select-none"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        pointerEvents: isTouchThrough ? 'none' : 'auto',
      }}
      aria-label="Floating Smart AI Overlay"
    >
      {/* Touch-Through Unlock Pill (remains touchable while main panel lets touches pass through) */}
      {isTouchThrough && (
        <div className="mb-2 flex justify-start" style={{ pointerEvents: 'auto' }}>
          <button
            type="button"
            onClick={() => onSetTouchThrough(false)}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-amber-400/60 bg-slate-950/90 text-amber-300 text-[11px] font-mono font-bold shadow-lg flex items-center gap-1.5 hover:bg-slate-900 transition-colors"
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>TOUCH-THROUGH · UNLOCK</span>
          </button>
        </div>
      )}

      <div
        ref={panelRef}
        className={`w-[258px] rounded-2xl border border-cyan-400/40 bg-slate-950/88 backdrop-blur-xl shadow-2xl p-3 space-y-2.5 transition-opacity ${
          isTouchThrough ? 'opacity-72' : 'opacity-100'
        }`}
      >
        {/* Drag Header */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Move className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="text-[11px] font-mono font-bold tracking-wider text-white truncate">
              SMART AI OVERLAY
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSetTouchThrough(true)}
              title="Enable Touch-Through Mode"
              className="px-2 py-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-[10px] font-mono font-bold text-amber-300 border border-white/10"
            >
              PASS
            </button>
            <button
              type="button"
              onClick={() => onSetMinimized(!isMinimized)}
              title={isMinimized ? 'Expand overlay' : 'Minimize overlay'}
              className="p-1.5 rounded-md hover:bg-white/10 text-slate-300"
              aria-label={isMinimized ? 'Expand overlay' : 'Minimize overlay'}
            >
              {isMinimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Turn Floating Overlay OFF"
              className="p-1.5 rounded-md hover:bg-red-500/20 text-red-300"
              aria-label="Turn Floating Overlay OFF"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isMinimized ? (
          <div className={`rounded-xl border px-3 py-2 text-xs font-mono font-bold flex items-center justify-between ${outcomeTone}`}>
            <span className="truncate">
              {decision.hasPrediction ? decision.compactLabel : 'INSUFFICIENT EVIDENCE'}
            </span>
            <span className="text-[10px] text-slate-400 ml-2 shrink-0">
              R#{decision.roundsAnalyzed + 1}
            </span>
          </div>
        ) : (
          <>
            {/* Compact Status Strip */}
            <div className="flex items-center justify-between text-[10px] font-mono px-1">
              <span className={isObserving ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                {isObserving ? 'OBSERVING: ON' : 'OBSERVING: PAUSED'}
              </span>
              <span className={isLearning ? 'text-cyan-300 font-semibold' : 'text-slate-400'}>
                {isLearning ? 'LEARN: ON' : 'LEARN: OFF'}
              </span>
            </div>

            {/* Essential Smart AI Prediction Box ONLY */}
            <div className={`rounded-xl border p-3 text-center space-y-1 ${outcomeTone}`}>
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-300">
                Next Round · R#{decision.roundsAnalyzed + 1}
              </div>

              {decision.hasPrediction ? (
                <div className="text-lg font-bold tracking-wide font-display">
                  {decision.compactLabel}
                </div>
              ) : (
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-white">Insufficient evidence</div>
                  <div className="text-[10px] font-mono text-cyan-300">
                    WAITING FOR SUFFICIENT DATA
                  </div>
                </div>
              )}
            </div>

            {/* Quick Session Action Controls synced with engine */}
            <div className="grid grid-cols-4 gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={isBusy || !isObserving}
                onClick={() => onRecordResult('DRAGON')}
                className="min-h-[34px] rounded-lg border border-blue-400/40 bg-blue-900/45 hover:bg-blue-800/60 disabled:opacity-40 text-[11px] font-bold text-blue-100"
              >
                +D
              </button>
              <button
                type="button"
                disabled={isBusy || !isObserving}
                onClick={() => onRecordResult('TIE')}
                className="min-h-[34px] rounded-lg border border-emerald-400/40 bg-emerald-900/45 hover:bg-emerald-800/60 disabled:opacity-40 text-[11px] font-bold text-emerald-100"
              >
                +Tie
              </button>
              <button
                type="button"
                disabled={isBusy || !isObserving}
                onClick={() => onRecordResult('TIGER')}
                className="min-h-[34px] rounded-lg border border-amber-400/40 bg-amber-900/45 hover:bg-amber-800/60 disabled:opacity-40 text-[11px] font-bold text-amber-100"
              >
                +T
              </button>
              <button
                type="button"
                disabled={isBusy || session.rounds.length === 0}
                onClick={onUndoLast}
                title="Undo last round"
                className="min-h-[34px] rounded-lg border border-white/15 bg-slate-900/80 hover:bg-slate-800 disabled:opacity-40 text-slate-300 flex items-center justify-center"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
