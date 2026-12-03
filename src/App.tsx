import React, { useCallback, useEffect, useState } from 'react';
import {
  Home,
  Activity,
  History,
  Settings,
  Shield,
  AlertTriangle,
} from 'lucide-react';
import {
  AnalysisConfig,
  FullAnalysisReport,
  Outcome,
  SessionData,
  UserProfile,
} from './engine/types';
import { analyzeSession } from './engine/gdtEngine';
import {
  createNewSession,
  deleteSessionById,
  fetchInitialWorkspace,
  importSessionDataset,
  recordSessionRound,
  setActiveSessionIdPref,
  undoSessionLastRound,
  updateSessionMetadata,
} from './services/gdtApiService';
import { BrandIcon } from './components/BrandMark';
import { ImportExportModal } from './components/ImportExportModal';
import { DashboardView } from './components/DashboardView';
import { FloatingOverlayWidget } from './components/FloatingOverlayWidget';
import { LiveAnalysisView } from './components/LiveAnalysisView';
import { HistoryView } from './components/HistoryView';
import {
  ProtectedAdminView,
  SettingsView,
} from './components/SettingsAccountAdminViews';

export type NavTabId =
  | 'DASHBOARD'
  | 'LIVE_ANALYSIS'
  | 'HISTORY'
  | 'SETTINGS'
  | 'ADMIN';

const ORDINARY_NAV_ITEMS: Array<{
  id: NavTabId;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'DASHBOARD', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'LIVE_ANALYSIS', label: 'Analysis', shortLabel: 'Analysis', icon: Activity },
  { id: 'HISTORY', label: 'History', shortLabel: 'History', icon: History },
  { id: 'SETTINGS', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('DASHBOARD');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessionsList, setSessionsList] = useState<SessionData[]>([]);
  const [activeSession, setActiveSession] = useState<SessionData | null>(null);
  const [analysis, setAnalysis] = useState<FullAnalysisReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Floating Smart AI Overlay state (controlled by primary switch on Home)
  const [isOverlayEnabled, setIsOverlayEnabled] = useState(false);
  const [isOverlayMinimized, setIsOverlayMinimized] = useState(false);
  const [isTouchThroughEnabled, setIsTouchThroughEnabled] = useState(false);

  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    mode: 'IMPORT' | 'EXPORT';
  }>({ isOpen: false, mode: 'IMPORT' });

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchInitialWorkspace();
      setUser(data.user);
      setSessionsList(data.sessions);
      setActiveSession(data.activeSession);
      setAnalysis(data.analysis);
      setIsOffline(data.isOfflineFallback);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Failed to initialize workspace. Local recovery mode enabled.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadWorkspace]);

  // Never keep a non-owner on the protected ADMIN tab
  useEffect(() => {
    if (activeTab === 'ADMIN' && user && user.role !== 'OWNER_ADMIN') {
      setActiveTab('DASHBOARD');
    }
  }, [activeTab, user]);

  const syncSessionToList = (updated: SessionData, updatedAnalysis: FullAnalysisReport) => {
    setActiveSession(updated);
    setAnalysis(updatedAnalysis);
    setSessionsList((prev) => {
      const idx = prev.findIndex((s) => s.sessionId === updated.sessionId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      }
      return [updated, ...prev];
    });
  };

  const handleRecordResult = async (outcome: Outcome) => {
    if (!activeSession || isBusy) return;
    setErrorBanner(null);
    setIsBusy(true);
    try {
      const res = await recordSessionRound(activeSession, outcome);
      syncSessionToList(res.session, res.analysis);
      setIsOffline(!res.syncedToServer);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to record result in current session.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleUndoLast = async () => {
    if (!activeSession || isBusy) return;
    setErrorBanner(null);
    setIsBusy(true);
    try {
      const res = await undoSessionLastRound(activeSession);
      syncSessionToList(res.session, res.analysis);
      setIsOffline(!res.syncedToServer);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to undo last round.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateNewSession = async (name?: string) => {
    if (isBusy) return;
    setErrorBanner(null);
    setIsBusy(true);
    try {
      const res = await createNewSession(name);
      syncSessionToList(res.session, res.analysis);
      setIsOffline(!res.syncedToServer);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to create new session.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSwitchSession = (sessionId: string) => {
    const found = sessionsList.find((s) => s.sessionId === sessionId);
    if (!found) return;
    setErrorBanner(null);
    setActiveSessionIdPref(found.sessionId);
    setActiveSession(found);
    setAnalysis(analyzeSession(found));
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (sessionsList.length <= 1) return;
    setErrorBanner(null);
    try {
      const remaining = await deleteSessionById(sessionId);
      setSessionsList(remaining);
      if (activeSession?.sessionId === sessionId && remaining.length > 0) {
        setActiveSession(remaining[0]);
        setAnalysis(analyzeSession(remaining[0]));
        setActiveSessionIdPref(remaining[0].sessionId);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete session.');
    }
  };

  const handleSetSessionStatus = async (status: 'ACTIVE' | 'PAUSED') => {
    if (!activeSession) return;
    setErrorBanner(null);
    try {
      const res = await updateSessionMetadata(activeSession, { status });
      syncSessionToList(res.session, res.analysis);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update observation state.');
    }
  };

  const handleSaveSettings = async (updates: {
    name?: string;
    analysisConfig?: Partial<AnalysisConfig>;
    analystNotes?: string;
  }) => {
    if (!activeSession) return;
    setErrorBanner(null);
    const res = await updateSessionMetadata(activeSession, updates);
    syncSessionToList(res.session, res.analysis);
  };

  const handleToggleLearningMode = async (enable: boolean) => {
    if (!activeSession || isBusy) return;
    setErrorBanner(null);
    const current = activeSession.learningModeConfig || {
      isEnabled: false,
      minimumDurationMinutes: 30,
      suppressSuggestions: false,
      roundsCollectedDuringLearning: 0,
      totalElapsedSeconds: 0,
    };

    if (enable) {
      const res = await updateSessionMetadata(activeSession, {
        learningModeConfig: {
          ...current,
          isEnabled: true,
          startedAt: new Date().toISOString(),
          minimumDurationMinutes: 30,
          suppressSuggestions: false,
        },
      });
      syncSessionToList(res.session, res.analysis);
      return;
    }

    const startedMs = current.startedAt ? Date.parse(current.startedAt) : Date.now();
    const activeSec = Number.isFinite(startedMs)
      ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000))
      : 0;
    const totalSec = (current.totalElapsedSeconds || 0) + activeSec;
    const minSec = Math.max(30, current.minimumDurationMinutes || 30) * 60;

    if (totalSec < minSec) {
      const remainingMins = Math.ceil((minSec - totalSec) / 60);
      setErrorBanner(
        `Learning Mode requires a minimum 30-minute run (${remainingMins}m remaining before turning OFF).`
      );
      return;
    }

    const res = await updateSessionMetadata(activeSession, {
      learningModeConfig: {
        ...current,
        isEnabled: false,
        totalElapsedSeconds: totalSec,
      },
    });
    syncSessionToList(res.session, res.analysis);
  };

  const handleToggleOverlay = (enable: boolean) => {
    setIsOverlayEnabled(enable);
    if (!enable) {
      setIsTouchThroughEnabled(false);
    }
  };

  const handleImportSubmit = async (params: {
    rawData: string;
    format: 'JSON' | 'CSV' | 'AUTO';
    mode: 'APPEND' | 'REPLACE' | 'NEW_SESSION';
    customSessionName?: string;
  }) => {
    if (!activeSession) return;
    const res = await importSessionDataset({
      ...params,
      targetSessionId: activeSession.sessionId,
    });
    syncSessionToList(res.session, res.analysis);
  };

  if (isLoading || !activeSession || !analysis || !user) {
    return (
      <div className="min-h-screen ai-gdt-backdrop text-slate-100 flex items-center justify-center p-6">
        <div className="ai-gdt-surface max-w-md w-full rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <BrandIcon size="sm" />
            <div className="text-lg font-bold font-display text-white">AI GDT</div>
          </div>
          <div className="text-xs text-slate-300">
            Initializing Smart AI Engine...
          </div>
          <div className="space-y-2">
            <div className="h-3 bg-white/10 rounded w-3/4" />
            <div className="h-3 bg-white/10 rounded w-1/2" />
          </div>
        </div>
      </div>
    );
  }

  const isOwner = user.role === 'OWNER_ADMIN';
  const visibleNavItems = isOwner
    ? [
        ...ORDINARY_NAV_ITEMS,
        { id: 'ADMIN' as NavTabId, label: 'Master Owner', shortLabel: 'Owner', icon: Shield },
      ]
    : ORDINARY_NAV_ITEMS;

  return (
    <div className="min-h-screen ai-gdt-backdrop text-slate-100 flex flex-col pb-20 md:pb-10">
      {/* Clean Top Header across all pages */}
      <header className="sticky top-0 z-30 h-16 border-b border-white/10 bg-slate-950/65 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-4">
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('DASHBOARD');
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <BrandIcon size="sm" />
          <div className="text-base font-bold tracking-wider text-white font-display leading-none">
            AI GDT
          </div>
        </a>

        <nav className="hidden md:flex items-center gap-2" aria-label="Main Navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isAct = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  isAct
                    ? item.id === 'ADMIN'
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                      : 'bg-cyan-500/20 text-white border border-cyan-400/45'
                    : 'text-slate-300 hover:text-white hover:bg-white/10 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="text-xs font-mono text-slate-300 shrink-0 hidden sm:block">
          {activeSession.name}
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {errorBanner && (
          <div className="rounded-2xl border border-amber-500/50 bg-amber-950/55 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-100">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-slate-200 hover:text-white px-2 py-1"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'DASHBOARD' && (
          <DashboardView
            session={activeSession}
            analysis={analysis}
            isBusy={isBusy}
            isOverlayEnabled={isOverlayEnabled}
            isOverlayMinimized={isOverlayMinimized}
            isTouchThroughEnabled={isTouchThroughEnabled}
            onToggleOverlay={handleToggleOverlay}
            onSetOverlayMinimized={setIsOverlayMinimized}
            onSetTouchThrough={setIsTouchThroughEnabled}
            onToggleObservation={async (enable) =>
              handleSetSessionStatus(enable ? 'ACTIVE' : 'PAUSED')
            }
            onToggleLearningMode={handleToggleLearningMode}
          />
        )}

        {activeTab === 'LIVE_ANALYSIS' && (
          <LiveAnalysisView
            session={activeSession}
            analysis={analysis}
            user={user}
            isBusy={isBusy}
            isOffline={isOffline}
            onRecordResult={handleRecordResult}
            onUndoLast={handleUndoLast}
            onOpenImport={() => setModalState({ isOpen: true, mode: 'IMPORT' })}
            onRefreshSession={loadWorkspace}
          />
        )}

        {activeTab === 'HISTORY' && (
          <HistoryView
            activeSession={activeSession}
            sessionsList={sessionsList}
            analysis={analysis}
            onSelectSession={handleSwitchSession}
            onCreateNewSession={handleCreateNewSession}
            onDeleteSession={handleDeleteSession}
            onOpenImport={() => setModalState({ isOpen: true, mode: 'IMPORT' })}
          />
        )}

        {activeTab === 'SETTINGS' && (
          <SettingsView
            session={activeSession}
            sessionsList={sessionsList}
            user={user}
            onSaveSettings={handleSaveSettings}
            onUserUpdated={(u) => setUser(u)}
            onOpenOwnerConsole={() => setActiveTab('ADMIN')}
          />
        )}

        {activeTab === 'ADMIN' && isOwner && (
          <ProtectedAdminView
            user={user}
            analysis={analysis}
            isOffline={isOffline}
            onUserUpdated={(u) => setUser(u)}
            onRefreshWorkspace={loadWorkspace}
            onSelectSession={(sessionId) => {
              handleSwitchSession(sessionId);
              setActiveTab('DASHBOARD');
            }}
            onLockExit={() => setActiveTab('DASHBOARD')}
          />
        )}
      </main>

      {/* Interactive Floating Smart AI Overlay (synced with Home primary switch across all tabs) */}
      <FloatingOverlayWidget
        isOpen={isOverlayEnabled}
        isMinimized={isOverlayMinimized}
        isTouchThrough={isTouchThroughEnabled}
        session={activeSession}
        analysis={analysis}
        isBusy={isBusy}
        onSetMinimized={setIsOverlayMinimized}
        onSetTouchThrough={setIsTouchThroughEnabled}
        onClose={() => handleToggleOverlay(false)}
        onRecordResult={handleRecordResult}
        onUndoLast={handleUndoLast}
      />

      {/* Mobile Bottom Tab Bar (Only 4 ordinary sections, or 5 when authenticated as Master Owner) */}
      <nav
        aria-label="Mobile Navigation"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-slate-950/85 backdrop-blur-xl border-t border-white/10 grid items-center ${
          isOwner ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isAct = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center ${
                isAct
                  ? item.id === 'ADMIN'
                    ? 'text-amber-300'
                    : 'text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight mt-0.5 whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Import / Export Modal */}
      <ImportExportModal
        isOpen={modalState.isOpen}
        initialMode={modalState.mode}
        session={activeSession}
        analysis={analysis}
        onClose={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        onImportSubmit={handleImportSubmit}
      />
    </div>
  );
}
