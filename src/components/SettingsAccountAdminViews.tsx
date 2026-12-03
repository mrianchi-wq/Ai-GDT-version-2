import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Save,
  Lock,
  LogOut,
  RefreshCw,
  Trash2,
  Download,
  Key,
  CheckCircle2,
  AlertTriangle,
  FileArchive,
  Sliders,
  Users,
  Database,
  UserCheck,
  ChevronRight,
} from 'lucide-react';
import { AnalysisConfig, FullAnalysisReport, SessionData, UserProfile } from '../engine/types';
import { DataQualityBar } from './DataQualityBar';
import {
  AdminOverviewData,
  authenticateUserAccount,
  checkAdminKeyStatus,
  clearSessionAdmin,
  createBackupDownloadTicket,
  deleteSessionAdmin,
  downloadBackupArchive,
  exitOwnerAdminMode,
  fetchAdminOverview,
  purgeEmptySessionsAdmin,
  setupAdminKey,
  updateAdminGlobalConfig,
} from '../services/gdtApiService';

// UNIFIED SETTINGS VIEW (Session Calibration + Analyst Profile + Discreet Master Owner Sign-In)
interface SettingsViewProps {
  session: SessionData;
  sessionsList: SessionData[];
  user: UserProfile;
  onSaveSettings: (updates: {
    name?: string;
    analysisConfig?: Partial<AnalysisConfig>;
    analystNotes?: string;
  }) => Promise<void>;
  onUserUpdated: (user: UserProfile) => void;
  onOpenOwnerConsole: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  session,
  sessionsList,
  user,
  onSaveSettings,
  onUserUpdated,
  onOpenOwnerConsole,
}) => {
  const [name, setName] = useState(session.name);
  const [alpha, setAlpha] = useState(session.analysisConfig.significanceAlpha);
  const [horizon, setHorizon] = useState(session.analysisConfig.simulationHorizon);
  const [baselineModel, setBaselineModel] = useState(session.analysisConfig.baselineModel);
  const [notes, setNotes] = useState(session.observationState.analystNotes || '');
  const [savedNotice, setSavedNotice] = useState(false);

  // Analyst Profile fields
  const [email, setEmail] = useState(user.email);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Discreet Master Owner sign-in toggle & advanced statistical parameters drawer
  const [showOwnerAccessDrawer, setShowOwnerAccessDrawer] = useState(false);
  const [showAdvancedParams, setShowAdvancedParams] = useState(false);

  useEffect(() => {
    setName(session.name);
    setAlpha(session.analysisConfig.significanceAlpha);
    setHorizon(session.analysisConfig.simulationHorizon);
    setBaselineModel(session.analysisConfig.baselineModel);
    setNotes(session.observationState.analystNotes || '');
  }, [session]);

  useEffect(() => {
    setEmail(user.email);
    setDisplayName(user.displayName);
  }, [user]);

  const totalRoundsAll = sessionsList.reduce((acc, s) => acc + s.rounds.length, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      name,
      analysisConfig: {
        significanceAlpha: alpha,
        simulationHorizon: horizon,
        baselineModel,
      },
      analystNotes: notes,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileStatus(null);
    setProfileError(null);
    try {
      const res = await authenticateUserAccount({ email, displayName });
      onUserUpdated(res.user);
      setProfileStatus(`Saved analyst profile: ${res.user.email}`);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Profile update failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="ai-gdt-surface rounded-2xl p-5 sm:p-6">
        <h1 className="text-xl font-bold text-white font-display">
          Settings &amp; Workspace Preferences
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure statistical options for <span className="font-mono text-slate-200">{session.sessionId}</span> and manage your analyst profile.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="ai-gdt-surface rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="border-b border-white/10 pb-3">
          <h2 className="text-base font-bold text-white font-display">
            Session Engine Parameters
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Session Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Session Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional session remarks..."
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-400"
            />
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowAdvancedParams(!showAdvancedParams)}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
          >
            {showAdvancedParams ? 'Hide Advanced Statistical Parameters' : 'Show Advanced Statistical Parameters'}
          </button>

          {showAdvancedParams && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-3 pt-3 border-t border-white/10">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Significance Threshold (α)
                </label>
                <select
                  value={alpha}
                  onChange={(e) => setAlpha(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-400"
                >
                  <option value={0.01}>α = 0.01 (99% Strict)</option>
                  <option value={0.05}>α = 0.05 (95% Standard)</option>
                  <option value={0.1}>α = 0.10 (90% Exploratory)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Scenario Horizon
                </label>
                <select
                  value={horizon}
                  onChange={(e) => setHorizon(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-400"
                >
                  <option value={3}>+3 Rounds</option>
                  <option value={5}>+5 Rounds (Default)</option>
                  <option value={10}>+10 Rounds</option>
                  <option value={15}>+15 Rounds</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Baseline Reference Model
                </label>
                <select
                  value={baselineModel}
                  onChange={(e) =>
                    setBaselineModel(e.target.value as AnalysisConfig['baselineModel'])
                  }
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-400"
                >
                  <option value="STANDARD_8_DECK">8-Deck Shoe Baseline</option>
                  <option value="LAPLACE_PRIOR">Dirichlet-Laplace Prior</option>
                  <option value="UNIFORM_EMPIRICAL">Pure Empirical Frequencies</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
          <div className="text-xs text-emerald-300 font-medium">
            {savedNotice ? 'Settings saved and recalculated.' : ''}
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>Save Preferences</span>
          </button>
        </div>
      </form>

      {/* Analyst Profile Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 ai-gdt-surface rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-300" />
              <h2 className="text-base font-bold text-white font-display">Workspace Identity</h2>
            </div>
            <span className="font-mono text-[11px] text-amber-300">
              {user.role === 'OWNER_ADMIN' ? 'MASTER OWNER' : 'ANALYST'}
            </span>
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <dt className="text-slate-400">Display Name</dt>
              <dd className="font-semibold text-white">{user.displayName}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <dt className="text-slate-400">Email</dt>
              <dd className="font-mono text-slate-200">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Saved Data</dt>
              <dd className="font-mono tabular-nums text-white">
                {sessionsList.length} sessions · {totalRoundsAll} rounds
              </dd>
            </div>
          </dl>
        </div>

        <form
          onSubmit={handleProfileSave}
          className="lg:col-span-7 ai-gdt-surface rounded-2xl p-5 space-y-3.5"
        >
          <div className="border-b border-white/10 pb-3">
            <h2 className="text-base font-bold text-white font-display">Update Profile</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-400"
              />
            </div>
          </div>

          {profileStatus && <div className="text-xs text-emerald-300">{profileStatus}</div>}
          {profileError && <div className="text-xs text-red-300">{profileError}</div>}

          <button
            type="submit"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-semibold text-white transition-colors"
          >
            Save Profile
          </button>
        </form>
      </div>

      {/* Discreet Master Owner Sign-In / Launch */}
      <div className="pt-2">
        {user.role === 'OWNER_ADMIN' ? (
          <div className="ai-gdt-surface rounded-2xl border border-emerald-500/35 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="text-xs">
                <div className="font-semibold text-white">Master Owner Session Active</div>
                <div className="text-slate-400 font-mono">{user.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenOwnerConsole}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600/25 border border-emerald-400/40 hover:bg-emerald-600/35 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Open Master Owner Dashboard</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowOwnerAccessDrawer(!showOwnerAccessDrawer)}
                className="text-[11px] text-slate-500 hover:text-slate-300 font-mono transition-colors flex items-center gap-1.5"
              >
                <Lock className="w-3 h-3" />
                <span>{showOwnerAccessDrawer ? 'Hide Owner Access' : 'Owner Access'}</span>
              </button>
            </div>

            {showOwnerAccessDrawer && (
              <ProtectedAdminView
                user={user}
                onUserUpdated={(u) => {
                  onUserUpdated(u);
                  if (u.role === 'OWNER_ADMIN') {
                    setShowOwnerAccessDrawer(false);
                    onOpenOwnerConsole();
                  }
                }}
                onRefreshWorkspace={async () => {}}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// AREA 9: LEGACY EXPORT COMPATIBILITY (AccountView)
interface AccountViewProps {
  user: UserProfile;
  sessionsList: SessionData[];
  onUserUpdated: (user: UserProfile) => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  user,
  sessionsList,
  onUserUpdated,
}) => {
  const [email, setEmail] = useState(user.email);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const totalRoundsAll = sessionsList.reduce((acc, s) => acc + s.rounds.length, 0);

  const handleProfileSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await authenticateUserAccount({ email, displayName });
      onUserUpdated(res.user);
      setStatusMsg(`Authenticated analyst profile: ${res.user.email}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="ai-gdt-surface rounded-2xl p-5 sm:p-6">
        <h1 className="text-xl font-bold text-white font-display">Analyst Account</h1>
        <p className="text-xs text-slate-400 mt-1">
          {sessionsList.length} sessions · {totalRoundsAll} rounds stored
        </p>
      </div>
      <form onSubmit={handleProfileSwitch} className="ai-gdt-surface rounded-2xl p-5 space-y-4">
        <input
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className="w-full min-h-[42px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full min-h-[42px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono"
        />
        {statusMsg && <div className="text-xs text-emerald-300">{statusMsg}</div>}
        {errorMsg && <div className="text-xs text-red-300">{errorMsg}</div>}
        <button type="submit" className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white">
          Save Profile
        </button>
      </form>
    </div>
  );
};

// PROTECTED MASTER OWNER DASHBOARD (Strictly Enforced Server-Side + UI RBAC)
interface ProtectedAdminViewProps {
  user: UserProfile;
  analysis?: FullAnalysisReport | null;
  isOffline?: boolean;
  onUserUpdated: (user: UserProfile) => void;
  onRefreshWorkspace: () => Promise<void>;
  onSelectSession?: (sessionId: string) => void;
  onLockExit?: () => void;
}

type OwnerConsoleTab = 'OVERVIEW' | 'ENGINE' | 'SECURITY' | 'BACKUPS';

export const ProtectedAdminView: React.FC<ProtectedAdminViewProps> = ({
  user,
  analysis,
  isOffline = false,
  onUserUpdated,
  onRefreshWorkspace,
  onSelectSession,
  onLockExit,
}) => {
  const [ownerEmailInput, setOwnerEmailInput] = useState('mrianchi@gmail.com');
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [newKeyInput, setNewKeyInput] = useState('');
  const [confirmKeyInput, setConfirmKeyInput] = useState('');
  const [setupTokenInput, setSetupTokenInput] = useState('');
  const [needsKeyReset, setNeedsKeyReset] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [consoleTab, setConsoleTab] = useState<OwnerConsoleTab>('OVERVIEW');
  const [adminData, setAdminData] = useState<AdminOverviewData | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  // Global Config Editor state
  const [globalAlpha, setGlobalAlpha] = useState<number>(0.05);
  const [globalMinSample, setGlobalMinSample] = useState<number>(5);
  const [globalHorizon, setGlobalHorizon] = useState<number>(5);
  const [globalBaseline, setGlobalBaseline] = useState<AnalysisConfig['baselineModel']>('STANDARD_8_DECK');
  const [globalContradictionAudit, setGlobalContradictionAudit] = useState<boolean>(true);
  const [globalAdaptiveLearning, setGlobalAdaptiveLearning] = useState<boolean>(true);

  // Backup download & Key rotation states
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [backupDownloadNotice, setBackupDownloadNotice] = useState<string | null>(null);
  const [backupDownloadError, setBackupDownloadError] = useState<string | null>(null);
  const [generatedTicket, setGeneratedTicket] = useState<string | null>(null);
  const [rotatingNewKey, setRotatingNewKey] = useState('');
  const [rotatingConfirmKey, setRotatingConfirmKey] = useState('');

  const isOwner = user.role === 'OWNER_ADMIN';

  useEffect(() => {
    checkAdminKeyStatus()
      .then((status) => {
        if (status.requiresKeyReset) {
          setNeedsKeyReset(true);
        }
      })
      .catch(() => {});
  }, []);

  const loadAdminOverview = async () => {
    setLoadingAdmin(true);
    setAuthError(null);
    try {
      const data = await fetchAdminOverview();
      setAdminData(data);
      setGlobalAlpha(data.globalBaselineConfig.significanceAlpha);
      setGlobalMinSample(data.globalBaselineConfig.minSampleThreshold);
      setGlobalHorizon(data.globalBaselineConfig.simulationHorizon);
      setGlobalBaseline(data.globalBaselineConfig.baselineModel);
      setGlobalContradictionAudit(data.globalBaselineConfig.enableContradictionAudit);
      setGlobalAdaptiveLearning(data.globalBaselineConfig.enableAdaptiveLearning);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to load Master Owner console.');
    } finally {
      setLoadingAdmin(false);
    }
  };

  useEffect(() => {
    if (isOwner) {
      loadAdminOverview();
    } else {
      setAdminData(null);
    }
  }, [isOwner]);

  const handleElevateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await authenticateUserAccount({
        email: ownerEmailInput,
        displayName: 'AI GDT Master Owner',
        adminAccessKey: accessKeyInput,
      });
      onUserUpdated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Access denied.';
      setAuthError(msg);
      if (msg.includes('revoked') || msg.includes('KEY_REVOKED') || msg.includes('KEY_SETUP_REQUIRED')) {
        setNeedsKeyReset(true);
      }
    }
  };

  const handleEstablishNewKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!newKeyInput || newKeyInput.length < 16) {
      setAuthError('New Administrator Key must be at least 16 characters long.');
      return;
    }
    if (newKeyInput !== confirmKeyInput) {
      setAuthError('New keys do not match. Please re-enter.');
      return;
    }
    try {
      const res = await setupAdminKey(ownerEmailInput, newKeyInput, setupTokenInput);
      onUserUpdated(res.user);
      setNeedsKeyReset(false);
      setNewKeyInput('');
      setConfirmKeyInput('');
      setSetupTokenInput('');
      setAdminNotice('New Administrator Access Key established successfully.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to establish administrator key.');
    }
  };

  const handleRotateKeyAuthenticated = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAdminNotice(null);
    if (!rotatingNewKey || rotatingNewKey.length < 16) {
      setAuthError('New Administrator Key must be at least 16 characters long.');
      return;
    }
    if (rotatingNewKey !== rotatingConfirmKey) {
      setAuthError('New keys do not match.');
      return;
    }
    try {
      const res = await setupAdminKey(user.email, rotatingNewKey, '');
      onUserUpdated(res.user);
      setRotatingNewKey('');
      setRotatingConfirmKey('');
      setAdminNotice('Master Owner Administrator Access Key rotated cleanly.');
      await loadAdminOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Key rotation failed.');
    }
  };

  const handleSaveGlobalEngine = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await updateAdminGlobalConfig({
        significanceAlpha: globalAlpha,
        minSampleThreshold: globalMinSample,
        simulationHorizon: globalHorizon,
        baselineModel: globalBaseline,
        enableContradictionAudit: globalContradictionAudit,
        enableAdaptiveLearning: globalAdaptiveLearning,
      });
      setAdminNotice('Global engine defaults updated for all newly initialized sessions.');
      await loadAdminOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to update global engine settings.');
    }
  };

  const handlePurgeEmpty = async () => {
    try {
      const res = await purgeEmptySessionsAdmin();
      setAdminNotice(
        `Purged ${res.purgedCount} empty session(s). ${res.remainingSessions} active session(s) remain.`
      );
      await loadAdminOverview();
      await onRefreshWorkspace();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to purge empty sessions.');
    }
  };

  const handleAdminClearSession = async (sessionId: string) => {
    try {
      await clearSessionAdmin(sessionId);
      setAdminNotice(`Cleared all rounds in session ${sessionId}.`);
      await loadAdminOverview();
      await onRefreshWorkspace();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to clear session.');
    }
  };

  const handleAdminDeleteSession = async (sessionId: string) => {
    try {
      await deleteSessionAdmin(sessionId);
      setAdminNotice(`Deleted session ${sessionId}.`);
      await loadAdminOverview();
      await onRefreshWorkspace();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to delete session.');
    }
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    setBackupDownloadError(null);
    setBackupDownloadNotice(null);
    try {
      await downloadBackupArchive();
      setBackupDownloadNotice(
        'Compressed database snapshot (credentials excluded) downloaded successfully.'
      );
    } catch (err) {
      setBackupDownloadError(
        err instanceof Error ? err.message : 'Failed to download backup archive.'
      );
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleGenerateTicket = async () => {
    try {
      const ticketId = await createBackupDownloadTicket();
      setGeneratedTicket(ticketId);
      setBackupDownloadNotice(
        'Generated single-use 60-second download ticket (no credentials included).'
      );
    } catch (err) {
      setBackupDownloadError(
        err instanceof Error ? err.message : 'Failed to generate download ticket.'
      );
    }
  };

  const handleExitAdmin = async () => {
    const res = await exitOwnerAdminMode();
    onUserUpdated(res.user);
    setAdminData(null);
    await onRefreshWorkspace();
    onLockExit?.();
  };

  if (!isOwner) {
    return (
      <div className="max-w-xl mx-auto ai-gdt-surface rounded-2xl border border-amber-500/40 p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white font-display">
              Master Owner Sign-In
            </h2>
            <p className="text-xs text-slate-400">
              Restricted to verified Master Owner credentials.
            </p>
          </div>
        </div>

        {needsKeyReset ? (
          <form onSubmit={handleEstablishNewKey} className="space-y-4">
            <div className="rounded-xl border border-amber-500/45 bg-amber-950/25 p-4 text-xs text-amber-200 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Administrator Key Setup Required</div>
                <div className="mt-1 text-slate-300 leading-relaxed">
                  Establish a private Administrator Access Key with your deployment bootstrap token.
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Owner Email</label>
              <input
                type="email"
                value={ownerEmailInput}
                onChange={(e) => setOwnerEmailInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Bootstrap Token</label>
              <input
                type="password"
                value={setupTokenInput}
                onChange={(e) => setSetupTokenInput(e.target.value)}
                placeholder="One-time setup token..."
                autoComplete="off"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                New Private Key (min 16 chars)
              </label>
              <input
                type="password"
                value={newKeyInput}
                onChange={(e) => setNewKeyInput(e.target.value)}
                placeholder="Choose private secret key..."
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Confirm Private Key
              </label>
              <input
                type="password"
                value={confirmKeyInput}
                onChange={(e) => setConfirmKeyInput(e.target.value)}
                placeholder="Confirm secret key..."
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/35 p-3 text-xs text-red-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
            >
              <Key className="w-4 h-4" />
              <span>Set Key &amp; Unlock Owner Console</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleElevateOwner} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Owner Email</label>
              <input
                type="email"
                value={ownerEmailInput}
                onChange={(e) => setOwnerEmailInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Administrator Access Key
              </label>
              <input
                type="password"
                value={accessKeyInput}
                onChange={(e) => setAccessKeyInput(e.target.value)}
                placeholder="Enter server-side owner access key..."
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/35 p-3 text-xs text-red-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
            >
              <Lock className="w-4 h-4" />
              <span>Authenticate Master Owner</span>
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setNeedsKeyReset(true)}
                className="text-[11px] text-slate-400 hover:text-amber-300 underline transition-colors"
              >
                Bootstrap or rotate administrator key
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  const ownerTabs: Array<{ id: OwnerConsoleTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'OVERVIEW', label: 'Overview & Sessions', icon: Database },
    { id: 'ENGINE', label: 'Engine Calibration', icon: Sliders },
    { id: 'SECURITY', label: 'Users, Keys & Audit', icon: Users },
    { id: 'BACKUPS', label: 'Backups & Snapshot', icon: FileArchive },
  ];

  return (
    <div className="space-y-5">
      {analysis && (
        <DataQualityBar report={analysis.dataQuality} isOfflineFallback={isOffline} />
      )}
      {/* Master Owner Header */}
      <div className="ai-gdt-surface rounded-2xl border border-amber-500/35 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white font-display">
              Master Owner Control Dashboard
            </h1>
            <p className="text-xs text-slate-300 font-mono">
              {user.email} · Complete Administrative Control
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadAdminOverview}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExitAdmin}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-950/40 hover:bg-amber-900/50 text-xs font-semibold text-amber-300 flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Lock Owner Console</span>
          </button>
        </div>
      </div>

      {/* Console Sub-Tabs */}
      <div className="ai-gdt-surface rounded-2xl p-3 flex flex-wrap items-center gap-1.5">
        {ownerTabs.map((t) => {
          const Icon = t.icon;
          const active = consoleTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setConsoleTab(t.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors ${
                active
                  ? 'bg-gradient-to-r from-amber-500/80 to-orange-600/80 text-slate-950'
                  : 'bg-slate-900/70 text-slate-300 border border-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {adminNotice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 p-3.5 text-xs text-emerald-200">
          {adminNotice}
        </div>
      )}

      {authError && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/35 p-3.5 text-xs text-red-200">
          {authError}
        </div>
      )}

      {loadingAdmin || !adminData ? (
        <div className="ai-gdt-surface rounded-2xl p-8 text-center text-xs text-slate-400">
          Loading Master Owner telemetry...
        </div>
      ) : (
        <>
          {consoleTab === 'OVERVIEW' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="ai-gdt-surface rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Registered Profiles</div>
                  <div className="text-2xl font-mono tabular-nums font-bold text-white mt-1">
                    {adminData.systemMetrics.totalUsers}
                  </div>
                </div>
                <div className="ai-gdt-surface rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Persistent Sessions</div>
                  <div className="text-2xl font-mono tabular-nums font-bold text-amber-300 mt-1">
                    {adminData.systemMetrics.totalSessions}
                  </div>
                </div>
                <div className="ai-gdt-surface rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Total Rounds Stored</div>
                  <div className="text-2xl font-mono tabular-nums font-bold text-blue-300 mt-1">
                    {adminData.systemMetrics.totalRoundsRecorded}
                  </div>
                </div>
                <div className="ai-gdt-surface rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Global Default α</div>
                  <div className="text-2xl font-mono tabular-nums font-bold text-emerald-300 mt-1">
                    {adminData.globalBaselineConfig.significanceAlpha}
                  </div>
                </div>
              </div>

              {/* System Session Directory */}
              <div className="ai-gdt-surface rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white font-display">
                      All System Sessions ({adminData.sessionsSummary?.length || 0})
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Inspect, switch to, clear, or remove sessions across the database.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handlePurgeEmpty}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-red-500/40 bg-red-950/35 hover:bg-red-900/50 text-xs font-semibold text-red-200 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Purge Empty Sessions</span>
                  </button>
                </div>

                <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-950/90 border-b border-white/10 text-slate-400">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Session</th>
                        <th className="py-2 px-4 font-medium">Owner / User</th>
                        <th className="py-2 px-4 text-right font-medium">Rounds (Obs / Man)</th>
                        <th className="py-2 px-4 font-medium">Status</th>
                        <th className="py-2 pl-4 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                      {(adminData.sessionsSummary || []).map((ses) => (
                        <tr key={ses.sessionId} className="hover:bg-white/5">
                          <td className="py-2.5 pr-4">
                            <div className="text-amber-300 font-semibold">{ses.sessionId}</div>
                            <div className="font-sans text-slate-300 text-[11px]">{ses.name}</div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-400">{ses.userId}</td>
                          <td className="py-2.5 px-4 text-right text-slate-200">
                            {ses.roundCount} ({ses.observedCount} / {ses.manualCount})
                          </td>
                          <td className="py-2.5 px-4 text-slate-300">{ses.status}</td>
                          <td className="py-2.5 pl-4 text-right space-x-2 whitespace-nowrap">
                            {onSelectSession && (
                              <button
                                type="button"
                                onClick={() => onSelectSession(ses.sessionId)}
                                className="px-2.5 py-1 rounded-lg bg-blue-600/25 border border-blue-400/40 text-blue-200 hover:bg-blue-600/40 font-sans text-[11px]"
                              >
                                Inspect
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAdminClearSession(ses.sessionId)}
                              disabled={ses.roundCount === 0}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 border border-white/15 text-slate-300 hover:text-amber-300 disabled:opacity-40 font-sans text-[11px]"
                            >
                              Clear
                            </button>
                            {(adminData.sessionsSummary?.length || 0) > 1 && (
                              <button
                                type="button"
                                onClick={() => handleAdminDeleteSession(ses.sessionId)}
                                className="px-2.5 py-1 rounded-lg bg-red-950/40 border border-red-500/35 text-red-300 hover:bg-red-900/50 font-sans text-[11px]"
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {consoleTab === 'ENGINE' && (
            <form onSubmit={handleSaveGlobalEngine} className="ai-gdt-surface rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="border-b border-white/10 pb-3">
                <h2 className="text-base font-bold text-white font-display">
                  Global Engine Defaults &amp; Calibration Rules
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure baseline modeling defaults applied to all new workspace sessions.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Default Significance Threshold (α)
                  </label>
                  <select
                    value={globalAlpha}
                    onChange={(e) => setGlobalAlpha(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono"
                  >
                    <option value={0.01}>α = 0.01</option>
                    <option value={0.05}>α = 0.05</option>
                    <option value={0.1}>α = 0.10</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Baseline Probability Model
                  </label>
                  <select
                    value={globalBaseline}
                    onChange={(e) => setGlobalBaseline(e.target.value as AnalysisConfig['baselineModel'])}
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono"
                  >
                    <option value="STANDARD_8_DECK">STANDARD_8_DECK</option>
                    <option value="LAPLACE_PRIOR">LAPLACE_PRIOR</option>
                    <option value="UNIFORM_EMPIRICAL">UNIFORM_EMPIRICAL</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Minimum Sample Threshold (Rounds)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={globalMinSample}
                    onChange={(e) => setGlobalMinSample(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Scenario Horizon (Rounds Ahead)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={globalHorizon}
                    onChange={(e) => setGlobalHorizon(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <label className="ai-gdt-inset rounded-xl p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-white">Inter-Module Contradiction Audit</div>
                    <div className="text-[11px] text-slate-400">Apply directional conflict penalty when modules disagree</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={globalContradictionAudit}
                    onChange={(e) => setGlobalContradictionAudit(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                </label>

                <label className="ai-gdt-inset rounded-xl p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-white">Adaptive Calibration Tracking</div>
                    <div className="text-[11px] text-slate-400">Score sequential signal alignment and Brier calibration</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={globalAdaptiveLearning}
                    onChange={(e) => setGlobalAdaptiveLearning(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                </label>
              </div>

              <div className="flex justify-end pt-2 border-t border-white/10">
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Global Calibration</span>
                </button>
              </div>
            </form>
          )}

          {consoleTab === 'SECURITY' && (
            <div className="space-y-5">
              {/* Registered Users & Key Rotation */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 ai-gdt-surface rounded-2xl p-5 space-y-3">
                  <div className="border-b border-white/10 pb-3">
                    <h2 className="text-base font-bold text-white font-display">
                      Registered Workspace Profiles ({adminData.users.length})
                    </h2>
                  </div>
                  <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="border-b border-white/10 text-slate-400">
                        <tr>
                          <th className="py-2 pr-3 font-medium">User</th>
                          <th className="py-2 px-3 font-medium">Role</th>
                          <th className="py-2 pl-3 text-right font-medium">Last Active</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono">
                        {adminData.users.map((u) => (
                          <tr key={u.id} className="hover:bg-white/5">
                            <td className="py-2 pr-3">
                              <div className="font-sans text-white font-medium">{u.displayName}</div>
                              <div className="text-[11px] text-slate-400">{u.email}</div>
                            </td>
                            <td className="py-2 px-3">
                              <span className={u.role === 'OWNER_ADMIN' ? 'text-amber-300 font-bold' : 'text-slate-300'}>
                                {u.role}
                              </span>
                            </td>
                            <td className="py-2 pl-3 text-right text-slate-400">
                              {u.lastActiveAt.replace('T', ' ').slice(0, 16)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <form
                  onSubmit={handleRotateKeyAuthenticated}
                  className="lg:col-span-5 ai-gdt-surface rounded-2xl p-5 space-y-3.5"
                >
                  <div className="border-b border-white/10 pb-3 flex items-center gap-2">
                    <Key className="w-4 h-4 text-amber-400" />
                    <h2 className="text-base font-bold text-white font-display">
                      Rotate Owner Access Key
                    </h2>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      New Private Key (min 16 chars)
                    </label>
                    <input
                      type="password"
                      value={rotatingNewKey}
                      onChange={(e) => setRotatingNewKey(e.target.value)}
                      placeholder="Enter new private key..."
                      className="w-full min-h-[42px] rounded-xl border border-white/15 bg-slate-950/80 px-3 py-2 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Confirm New Key</label>
                    <input
                      type="password"
                      value={rotatingConfirmKey}
                      onChange={(e) => setRotatingConfirmKey(e.target.value)}
                      placeholder="Confirm new key..."
                      className="w-full min-h-[42px] rounded-xl border border-white/15 bg-slate-950/80 px-3 py-2 text-xs text-white font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors"
                  >
                    Rotate Key &amp; Refresh Owner Token
                  </button>
                </form>
              </div>

              {/* Security Audit Log */}
              <div className="ai-gdt-surface rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="border-b border-white/10 pb-3">
                  <h2 className="text-base font-bold text-white font-display">
                    Server-Side Security &amp; Analytical Audit Log
                  </h2>
                </div>

                <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-950/90 border-b border-white/10 text-slate-400">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Timestamp</th>
                        <th className="py-2 px-4 font-medium">Actor</th>
                        <th className="py-2 px-4 font-medium">Event</th>
                        <th className="py-2 pl-4 font-medium">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                      {adminData.auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-white/5">
                          <td className="py-2 pr-4 text-slate-400 whitespace-nowrap">
                            {log.timestamp.replace('T', ' ').slice(0, 19)}
                          </td>
                          <td className="py-2 px-4 text-slate-300">{log.userEmail}</td>
                          <td className="py-2 px-4 text-amber-300 font-semibold">{log.action}</td>
                          <td className="py-2 pl-4 font-sans text-slate-300">{log.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {consoleTab === 'BACKUPS' && (
            <div className="ai-gdt-surface rounded-2xl border border-blue-400/30 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-400/35 flex items-center justify-center shrink-0">
                    <FileArchive className="w-5 h-5 text-blue-300" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-white font-display">
                      Live Database Snapshot Export
                    </h2>
                    <p className="text-xs text-slate-400">
                      Generates a compressed snapshot on demand with session tokens and key hashes stripped.
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-950/45 border border-emerald-500/40 text-[11px] font-mono text-emerald-300 self-start sm:self-auto">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Credentials Excluded</span>
                </div>
              </div>

              <div className="ai-gdt-inset rounded-xl p-4 text-xs space-y-2 text-slate-300">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Snapshot Format</span>
                  <span className="font-mono text-white">
                    {adminData.backupSummary?.snapshotFormat || 'gzip-json (credentials excluded)'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Included Payload</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {adminData.systemMetrics.totalSessions} sessions · {adminData.systemMetrics.totalRoundsRecorded} rounds · {adminData.systemMetrics.totalUsers} profiles
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Authorization Method</span>
                  <span className="text-emerald-300 font-semibold">Protected Owner Bearer Header</span>
                </div>
              </div>

              {backupDownloadNotice && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 p-3 text-xs text-emerald-200">
                  {backupDownloadNotice}
                </div>
              )}

              {backupDownloadError && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/35 p-3 text-xs text-red-200">
                  {backupDownloadError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={downloadingBackup}
                  onClick={handleDownloadBackup}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-2 transition-all"
                >
                  <Download className="w-4 h-4" />
                  <span>{downloadingBackup ? 'Downloading Snapshot...' : 'Download Snapshot (.json.gz)'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleGenerateTicket}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-white/15 bg-slate-900/75 hover:bg-slate-800 text-xs font-medium text-slate-300 flex items-center gap-2 transition-colors"
                >
                  <Key className="w-4 h-4 text-amber-400" />
                  <span>Create 60s Single-Use Ticket</span>
                </button>
              </div>

              {generatedTicket && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3.5 text-xs text-slate-300 space-y-1.5">
                  <div className="text-amber-300 font-semibold">Single-Use Ticket Active (60s TTL)</div>
                  <div className="font-mono text-slate-200 break-all select-all bg-black/45 p-2 rounded-lg border border-white/10">
                    /api/admin/backup/download?ticket={generatedTicket}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
