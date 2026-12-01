import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Activity,
  BarChart3,
  Grid,
  GitCommitHorizontal,
  History,
  BrainCircuit,
  Settings,
  User,
  Shield,
  Smartphone,
  Menu,
  X,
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
  clearSessionRounds,
  createNewSession,
  deleteSessionById,
  fetchInitialWorkspace,
  importSessionDataset,
  recordSessionRound,
  setActiveSessionIdPref,
  undoSessionLastRound,
  updateSessionMetadata,
} from './services/gdtApiService';
import { DataQualityBar } from './components/DataQualityBar';
import { RotatingBackground } from './components/RotatingBackground';
import { ImportExportModal } from './components/ImportExportModal';
import { DashboardView } from './components/DashboardView';
import { LiveAnalysisView } from './components/LiveAnalysisView';
import { StatisticsView } from './components/StatisticsView';
import { PatternsView } from './components/PatternsView';
import { SequencesView } from './components/SequencesView';
import { HistoryView } from './components/HistoryView';
import { LearningView } from './components/LearningView';
import { CompanionAndroidView } from './components/CompanionAndroidView';
import {
  AccountView,
  ProtectedAdminView,
  SettingsView,
} from './components/SettingsAccountAdminViews';

export type NavTabId =
  | 'DASHBOARD'
  | 'LIVE_ANALYSIS'
  | 'STATISTICS'
  | 'PATTERNS'
  | 'SEQUENCES'
  | 'HISTORY'
  | 'LEARNING'
  | 'ANDROID_COMPANION'
  | 'SETTINGS'
  | 'ACCOUNT'
  | 'ADMIN';

const NAV_ITEMS: Array<{
  id: NavTabId;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'DASHBOARD', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'LIVE_ANALYSIS', label: 'Live Analysis', shortLabel: 'Analysis', icon: Activity },
  { id: 'STATISTICS', label: 'Statistics', shortLabel: 'Stats', icon: BarChart3 },
  { id: 'PATTERNS', label: 'Patterns', shortLabel: 'Patterns', icon: Grid },
  { id: 'SEQUENCES', label: 'Sequences', shortLabel: 'Sequences', icon: GitCommitHorizontal },
  { id: 'HISTORY', label: 'History', shortLabel: 'History', icon: History },
  { id: 'LEARNING', label: 'Learning', shortLabel: 'Learning', icon: BrainCircuit },
  { id: 'SETTINGS', label: 'Settings', shortLabel: 'Settings', icon: Settings },
  { id: 'ACCOUNT', label: 'Account', shortLabel: 'Account', icon: User },
  { id: 'ANDROID_COMPANION', label: 'Overlay & Modes', shortLabel: 'Overlay', icon: Smartphone },
  { id: 'ADMIN', label: 'Owner/Admin', shortLabel: 'Admin', icon: Shield },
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
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    mode: 'IMPORT' | 'EXPORT';
  }>({ isOpen: false, mode: 'IMPORT' });
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => item.id !== 'ADMIN' || user?.role === 'OWNER_ADMIN'
  );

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
          : 'Failed to initialize analytical workspace. Local recovery mode enabled.'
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

  const handleClearSession = async () => {
    if (!activeSession || isBusy) return;
    setErrorBanner(null);
    setIsBusy(true);
    try {
      const res = await clearSessionRounds(activeSession);
      syncSessionToList(res.session, res.analysis);
      setIsOffline(!res.syncedToServer);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to clear session.');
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
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update session status.');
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
      <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-[#0B1120] p-6 space-y-4">
          <div className="text-lg font-bold font-display text-white">AI GDT</div>
          <div className="text-xs text-slate-400">
            Initializing Dragon vs Tiger Statistical &amp; Mathematical Engine...
          </div>
          <div className="space-y-2">
            <div className="h-3 bg-slate-800 rounded animate-pulse w-3/4" />
            <div className="h-3 bg-slate-800 rounded animate-pulse w-1/2" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative isolate min-h-screen bg-transparent text-slate-100 flex flex-col pb-20 md:pb-10">
      <RotatingBackground />
      {/* Top Bar Contract: 3 Zones (Brand Wordmark — Primary Nav Links — Primary Action) */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-800/90 bg-[#070B14]/55 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between">
        <a
          href="#dashboard"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('DASHBOARD');
          }}
          className="text-lg font-bold tracking-wider text-white font-display whitespace-nowrap"
        >
          AI GDT
        </a>

        <nav className="hidden md:flex items-center gap-5 text-xs font-medium text-slate-300">
          {visibleNavItems.slice(0, 5).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 transition-colors whitespace-nowrap ${
                activeTab === item.id
                  ? 'text-amber-400 underline underline-offset-8 decoration-2'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setModalState({ isOpen: true, mode: 'IMPORT' })}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
          >
            Import / Export
          </button>
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Desktop Secondary Workspace Switcher (Areas 1–10) */}
      <div className="hidden md:block border-b border-slate-800/60 bg-[#0B1120]/45 px-6 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between text-xs">
          <div className="flex items-center gap-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isAct = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    isAct
                      ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="text-slate-400 font-mono tabular-nums whitespace-nowrap pl-4">
            {activeSession.sessionId} · {analysis.core.totalRounds}R
          </div>
        </div>
      </div>

      {/* Main Content Viewport */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {errorBanner && (
          <div className="rounded-xl border border-amber-500/50 bg-amber-950/30 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-200">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activeSession.status === 'PAUSED' && (
                <button
                  type="button"
                  onClick={() => handleSetSessionStatus('ACTIVE')}
                  className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-semibold"
                >
                  Resume Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-slate-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <DataQualityBar report={analysis.dataQuality} isOfflineFallback={isOffline} />

        {activeTab === 'DASHBOARD' && (
          <DashboardView
            session={activeSession}
            sessionsList={sessionsList}
            analysis={analysis}
            isBusy={isBusy}
            onRecordResult={handleRecordResult}
            onStartSession={() => handleSetSessionStatus('ACTIVE')}
            onPauseSession={() => handleSetSessionStatus('PAUSED')}
            onResumeSession={() => handleSetSessionStatus('ACTIVE')}
            onUndoLast={handleUndoLast}
            onClearSession={handleClearSession}
            onNewSession={() => handleCreateNewSession()}
            onSwitchSession={handleSwitchSession}
            onNavigateTab={(t) => setActiveTab(t as NavTabId)}
            onOpenImport={() => setModalState({ isOpen: true, mode: 'IMPORT' })}
            onOpenExport={() => setModalState({ isOpen: true, mode: 'EXPORT' })}
          />
        )}

        {activeTab === 'LIVE_ANALYSIS' && (
          <LiveAnalysisView
            session={activeSession}
            analysis={analysis}
            isBusy={isBusy}
            onRecordResult={handleRecordResult}
            onUndoLast={handleUndoLast}
          />
        )}

        {activeTab === 'STATISTICS' && (
          <StatisticsView
            session={activeSession}
            analysis={analysis}
            onOpenImport={() => setModalState({ isOpen: true, mode: 'IMPORT' })}
          />
        )}

        {activeTab === 'PATTERNS' && (
          <PatternsView session={activeSession} analysis={analysis} />
        )}

        {activeTab === 'SEQUENCES' && (
          <SequencesView session={activeSession} analysis={analysis} />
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

        {activeTab === 'LEARNING' && (
          <LearningView session={activeSession} analysis={analysis} />
        )}

        {activeTab === 'ANDROID_COMPANION' && (
          <CompanionAndroidView
            session={activeSession}
            onRefreshSession={loadWorkspace}
            isBusy={isBusy}
          />
        )}

        {activeTab === 'SETTINGS' && (
          <SettingsView session={activeSession} onSaveSettings={handleSaveSettings} />
        )}

        {activeTab === 'ACCOUNT' && (
          <AccountView
            user={user}
            sessionsList={sessionsList}
            onUserUpdated={(u) => setUser(u)}
            onOpenOwnerAccess={() => setActiveTab('ADMIN')}
          />
        )}

        {activeTab === 'ADMIN' && (
          <ProtectedAdminView
            user={user}
            onUserUpdated={(u) => setUser(u)}
            onRefreshWorkspace={loadWorkspace}
          />
        )}
      </main>

      {/* Laboratory Footer */}
      <footer className="border-t border-slate-800/80 py-5 px-4 sm:px-6 text-center text-xs text-slate-500">
        AI GDT — Dragon vs Tiger Analysis · Independent Statistical &amp; Mathematical Laboratory ·
        Analyzes user-provided session data only; statistical signals never guarantee future outcomes.
      </footer>

      {/* Mobile Fixed Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#070B14]/65 backdrop-blur-md border-t border-slate-800 grid grid-cols-5 items-center">
        {visibleNavItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const isAct = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileSheetOpen(false);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center ${
                isAct ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight mt-0.5 whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            visibleNavItems.slice(4).some((i) => i.id === activeTab)
              ? 'text-amber-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight mt-0.5">All Areas</span>
        </button>
      </nav>

      {/* Mobile Bottom Sheet Drawer */}
      {mobileSheetOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex flex-col justify-end md:hidden">
          <div className="rounded-t-3xl border-t border-slate-800 bg-[#0B1120]/90 backdrop-blur-xl p-5 space-y-4">
            <div className="w-10 h-1.5 bg-slate-700 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white font-display">
                AI GDT Workspace Areas
              </span>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isAct = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileSheetOpen(false);
                    }}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 ${
                      isAct
                        ? 'border-blue-500 bg-blue-600/20 text-white'
                        : 'border-slate-800 bg-[#070B14] text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-xs font-semibold truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
