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
} from 'lucide-react';
import { AnalysisConfig, SessionData, UserProfile } from '../engine/types';
import {
  AdminOverviewData,
  AdminBackupStatus,
  authenticateUserAccount,
  checkAdminKeyStatus,
  createBackupDownloadTicket,
  downloadBackupArchive,
  exitOwnerAdminMode,
  fetchAdminOverview,
  fetchAdminBackupStatus,
  purgeEmptySessionsAdmin,
  setupAdminKey,
  updateAdminGlobalConfig,
  requestOwnerPasswordRecovery,
  verifyOwnerPasswordRecovery,
  resetOwnerPassword,
} from '../services/gdtApiService';

// AREA 8: SETTINGS VIEW
interface SettingsViewProps {
  session: SessionData;
  onSaveSettings: (updates: {
    name?: string;
    analysisConfig?: Partial<AnalysisConfig>;
    analystNotes?: string;
  }) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ session, onSaveSettings }) => {
  const [name, setName] = useState(session.name);
  const [alpha, setAlpha] = useState(session.analysisConfig.significanceAlpha);
  const [horizon, setHorizon] = useState(session.analysisConfig.simulationHorizon);
  const [baselineModel, setBaselineModel] = useState(session.analysisConfig.baselineModel);
  const [notes, setNotes] = useState(session.observationState.analystNotes || '');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setName(session.name);
    setAlpha(session.analysisConfig.significanceAlpha);
    setHorizon(session.analysisConfig.simulationHorizon);
    setBaselineModel(session.analysisConfig.baselineModel);
    setNotes(session.observationState.analystNotes || '');
  }, [session]);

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

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6">
        <h1 className="text-xl font-bold text-white font-display">
          Analytical Engine &amp; Session Configuration
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure statistical significance thresholds, scenario simulation horizon, and
          observation notes for session{' '}
          <span className="font-mono text-slate-200">{session.sessionId}</span>.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Session Designation / Label
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Hypothesis Testing Significance Threshold (α)
            </label>
            <select
              value={alpha}
              onChange={(e) => setAlpha(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
            >
              <option value={0.01}>α = 0.01 (99% Strict Confidence)</option>
              <option value={0.05}>α = 0.05 (95% Standard Laboratory Confidence)</option>
              <option value={0.1}>α = 0.10 (90% Exploratory Sensitivity)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Scenario Projection Horizon (Rounds Ahead)
            </label>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
            >
              <option value={3}>+3 Rounds Horizon</option>
              <option value={5}>+5 Rounds Horizon (Default)</option>
              <option value={10}>+10 Rounds Horizon</option>
              <option value={15}>+15 Rounds Horizon</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Theoretical Baseline Reference Model
            </label>
            <select
              value={baselineModel}
              onChange={(e) =>
                setBaselineModel(e.target.value as AnalysisConfig['baselineModel'])
              }
              className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
            >
              <option value="STANDARD_8_DECK">
                8-Deck Shoe Baseline (D: 46.27%, T: 46.27%, Tie: 7.47%)
              </option>
              <option value="LAPLACE_PRIOR">Dirichlet-Laplace Regularized Prior</option>
              <option value="UNIFORM_EMPIRICAL">Pure Empirical Session Frequencies</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Analyst Session Observation Notes
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            placeholder="Record laboratory observations, shoe swap notes, or sampling anomalies..."
            className="w-full rounded-xl border border-slate-800 bg-[#070B14] p-3.5 text-xs text-white focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="text-xs text-emerald-400 font-medium">
            {savedNotice ? 'Configuration persisted to database and applied to engine.' : ''}
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-2 transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>Save &amp; Recalculate</span>
          </button>
        </div>
      </form>
    </div>
  );
};

// AREA 9: ACCOUNT VIEW
interface AccountViewProps {
  user: UserProfile;
  sessionsList: SessionData[];
  onUserUpdated: (user: UserProfile) => void;
  onOpenOwnerAccess: () => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  user,
  sessionsList,
  onUserUpdated,
  onOpenOwnerAccess,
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
      <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6">
        <h1 className="text-xl font-bold text-white font-display">
          Analyst Account &amp; Persistence Profile
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Manage your AI GDT analyst identity and session persistence synchronization.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-800/80 pb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-white font-display">
              Current Authenticated Identity
            </h2>
            <span className="font-mono text-xs text-amber-400">{user.role}</span>
          </div>

          <dl className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-2">
              <dt className="text-slate-400">User ID</dt>
              <dd className="font-mono text-white">{user.id}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-2">
              <dt className="text-slate-400">Display Name</dt>
              <dd className="font-semibold text-white">{user.displayName}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-2">
              <dt className="text-slate-400">Email Address</dt>
              <dd className="font-mono text-slate-200">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-2">
              <dt className="text-slate-400">Access Tier</dt>
              <dd className="font-mono text-emerald-400">
                {user.role === 'OWNER_ADMIN'
                  ? 'Protected Owner / Administrator'
                  : 'Standard Public Analyst'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-400">Stored Sessions / Total Rounds</dt>
              <dd className="font-mono tabular-nums text-white">
                {sessionsList.length} sessions · {totalRoundsAll} rounds
              </dd>
            </div>
          </dl>
        </div>

        <form
          onSubmit={handleProfileSwitch}
          className="lg:col-span-6 rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4"
        >
          <div className="border-b border-slate-800/80 pb-3">
            <h2 className="text-base font-bold text-white font-display">
              Update or Switch Public Analyst Profile
            </h2>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Analyst Display Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Analyst Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
            />
          </div>

          {statusMsg && <div className="text-xs text-emerald-400">{statusMsg}</div>}
          {errorMsg && <div className="text-xs text-red-400">{errorMsg}</div>}

          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors"
          >
            Save Analyst Profile
          </button>
        </form>
      </div>

      {user.role !== 'OWNER_ADMIN' && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onOpenOwnerAccess}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-700/70 bg-slate-950/35 text-slate-400 hover:text-slate-200 hover:border-slate-500 text-xs transition-colors"
          >
            Private owner sign-in
          </button>
        </div>
      )}
    </div>
  );
};

// AREA 10: PROTECTED OWNER / ADMIN AREA (Strictly Enforced RBAC)
interface ProtectedAdminViewProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onRefreshWorkspace: () => Promise<void>;
}

export const ProtectedAdminView: React.FC<ProtectedAdminViewProps> = ({
  user,
  onUserUpdated,
  onRefreshWorkspace,
}) => {
  const [ownerEmailInput, setOwnerEmailInput] = useState('mrianchi@gmail.com');
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [newKeyInput, setNewKeyInput] = useState('');
  const [confirmKeyInput, setConfirmKeyInput] = useState('');
  const [needsKeyReset, setNeedsKeyReset] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [adminData, setAdminData] = useState<AdminOverviewData | null>(null);
  const [backupStatus, setBackupStatus] = useState<AdminBackupStatus | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  // Backup download states
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [backupDownloadNotice, setBackupDownloadNotice] = useState<string | null>(null);
  const [backupDownloadError, setBackupDownloadError] = useState<string | null>(null);
  const [generatedTicket, setGeneratedTicket] = useState<string | null>(null);
  const [showKeyRotation, setShowKeyRotation] = useState(false);
  const [recoveryStep, setRecoveryStep] = useState<'idle' | 'code' | 'reset'>('idle');
  const [recoveryChallengeId, setRecoveryChallengeId] = useState('');
  const [recoveryResetToken, setRecoveryResetToken] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);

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
    try {
      const data = await fetchAdminOverview();
      setAdminData(data);
      try {
        setBackupStatus(await fetchAdminBackupStatus());
      } catch {
        setBackupStatus({ available: false, fileName: 'Not configured', sizeBytes: null, lastModifiedAt: null });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to load admin overview.');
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
        displayName: 'AI GDT Owner / Administrator',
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

  const handleRequestOwnerRecovery = async () => {
    setAuthError(null);
    setRecoveryBusy(true);
    try {
      const result = await requestOwnerPasswordRecovery(ownerEmailInput);
      if (result.challengeId) {
        setRecoveryChallengeId(result.challengeId);
        setRecoveryStep('code');
      }
      setAdminNotice(result.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to request owner recovery.');
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleVerifyOwnerRecoveryCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setRecoveryBusy(true);
    try {
      const result = await verifyOwnerPasswordRecovery(recoveryChallengeId, recoveryCode);
      setRecoveryResetToken(result.resetToken);
      setRecoveryStep('reset');
      setRecoveryCode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'The verification code could not be verified.');
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleResetOwnerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (newKeyInput.length < 12) {
      setAuthError('Choose a password with at least 12 characters.');
      return;
    }
    if (newKeyInput !== confirmKeyInput) {
      setAuthError('The new passwords do not match.');
      return;
    }
    setRecoveryBusy(true);
    try {
      const result = await resetOwnerPassword(recoveryResetToken, newKeyInput);
      onUserUpdated(result.user);
      setRecoveryStep('idle');
      setRecoveryChallengeId('');
      setRecoveryResetToken('');
      setNewKeyInput('');
      setConfirmKeyInput('');
      setNeedsKeyReset(false);
      setAdminNotice('Master Owner password updated. You are now signed in.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reset Master Owner password.');
    } finally {
      setRecoveryBusy(false);
    }
  };

  const cancelOwnerRecovery = () => {
    setRecoveryStep('idle');
    setRecoveryChallengeId('');
    setRecoveryResetToken('');
    setRecoveryCode('');
    setNewKeyInput('');
    setConfirmKeyInput('');
    setAuthError(null);
  };

  const handleDownloadBackup = async () => {
    if (!backupStatus?.available) {
      setBackupDownloadError('No backup archive is configured on the server. Configure AI_GDT_BACKUP_FILE before downloading.');
      return;
    }
    setDownloadingBackup(true);
    setBackupDownloadError(null);
    setBackupDownloadNotice(null);
    try {
      await downloadBackupArchive();
      setBackupDownloadNotice('Server backup archive downloaded successfully to your device.');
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
        'Generated single-use 60-second download ticket. Ephemeral ticket expires in 60s and contains no credentials.'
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

  const handleUpdateGlobalAlpha = async (newAlpha: number) => {
    try {
      await updateAdminGlobalConfig({ significanceAlpha: newAlpha });
      setAdminNotice(`Updated global significance threshold to α = ${newAlpha}.`);
      await loadAdminOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to update global config.');
    }
  };

  if (!isOwner) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl border border-amber-500/40 bg-[#0B1120] p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6 text-amber-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white font-display">
              Protected Owner / Admin Area
            </h1>
            <p className="text-xs text-slate-400">
              Strict Role-Based Access Control (RBAC) — Public Analyst accounts cannot access
              private laboratory administration.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-4 text-xs text-slate-300 space-y-1.5">
          <div>
            Current Active Role: <span className="font-mono text-amber-300">{user.role}</span> (
            {user.email})
          </div>
          <p className="text-slate-400 leading-relaxed">
            To unlock verified project backups, system-wide audit logs, global analytical defaults, and
            maintenance controls, authenticate your Owner/Admin credentials below.
          </p>
        </div>

        {recoveryStep === 'idle' ? (
          <div className="space-y-4">
            {needsKeyReset && (
              <div className="rounded-xl border border-amber-500/50 bg-amber-950/20 p-4 text-xs text-amber-200">
                The Master Owner key is not active. Verify your registered email to establish a new password.
              </div>
            )}
            <form onSubmit={handleElevateOwner} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Registered Master Owner Email</label>
                <input
                  type="email"
                  autoComplete="username"
                  value={ownerEmailInput}
                  onChange={(e) => setOwnerEmailInput(e.target.value)}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Master Owner Password</label>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value)}
                  placeholder="Enter your private owner password"
                  className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
              {authError && <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{authError}</div>}
              <button type="submit" className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors">
                <Lock className="w-4 h-4" /><span>Sign in to Master Owner Console</span>
              </button>
            </form>
            <div className="text-center">
              <button
                type="button"
                disabled={recoveryBusy}
                onClick={handleRequestOwnerRecovery}
                className="text-[11px] text-slate-400 hover:text-amber-400 underline disabled:opacity-50"
              >
                {recoveryBusy ? 'Requesting verification code…' : 'Forgot Master Owner password? Send email code'}
              </button>
            </div>
          </div>
        ) : recoveryStep === 'code' ? (
          <form onSubmit={handleVerifyOwnerRecoveryCode} className="space-y-4">
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 text-xs text-slate-300">
              Enter the six-digit code sent to the registered Master Owner email. The code expires after 10 minutes and can be used once.
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Email verification code</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]{6}"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value.replace(/\\D/g, '').slice(0, 6))}
                className="w-full min-h-[48px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-center text-lg tracking-[0.5em] text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
            {authError && <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{authError}</div>}
            <button type="submit" disabled={recoveryBusy || recoveryCode.length !== 6} className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50">
              {recoveryBusy ? 'Verifying…' : 'Verify email code'}
            </button>
            <button type="button" onClick={cancelOwnerRecovery} className="w-full text-xs text-slate-400 underline">Cancel</button>
          </form>
        ) : (
          <form onSubmit={handleResetOwnerPassword} className="space-y-4">
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4 text-xs text-slate-300">
              Email verified. Choose your new Master Owner password. Use at least 12 characters and do not share it in chat.
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">New Master Owner password</label>
              <input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={newKeyInput} onChange={(e) => setNewKeyInput(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Confirm new password</label>
              <input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={confirmKeyInput} onChange={(e) => setConfirmKeyInput(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-[#070B14] px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500" />
            </div>
            {authError && <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{authError}</div>}
            <button type="submit" disabled={recoveryBusy} className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50">
              {recoveryBusy ? 'Updating password…' : 'Set new password & sign in'}
            </button>
            <button type="button" onClick={cancelOwnerRecovery} className="w-full text-xs text-slate-400 underline">Cancel</button>
          </form>
        )}

      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-500/40 bg-[#0B1120] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white font-display">
              Protected Owner / Administrator Console
            </h1>
            <p className="text-xs text-slate-400 font-mono">
              Verified Owner: {user.email} · Role: {user.role}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAdminOverview}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Telemetry</span>
          </button>
          <button
            type="button"
            onClick={handleExitAdmin}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-amber-500/40 bg-amber-950/30 hover:bg-amber-900/40 text-xs font-semibold text-amber-300 flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Lock Admin Area</span>
          </button>
        </div>
      </div>

      {adminNotice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-3.5 text-xs text-emerald-200">
          {adminNotice}
        </div>
      )}

      {loadingAdmin || !adminData ? (
        <div className="rounded-2xl border border-slate-800 bg-[#0B1120] p-8 text-center text-xs text-slate-400">
          Loading protected system administration overview...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
              <div className="text-xs text-slate-400">Registered Profiles</div>
              <div className="text-2xl font-mono tabular-nums font-bold text-white mt-1">
                {adminData.systemMetrics.totalUsers}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
              <div className="text-xs text-slate-400">Persistent Sessions</div>
              <div className="text-2xl font-mono tabular-nums font-bold text-amber-300 mt-1">
                {adminData.systemMetrics.totalSessions}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
              <div className="text-xs text-slate-400">Total Rounds Stored</div>
              <div className="text-2xl font-mono tabular-nums font-bold text-blue-300 mt-1">
                {adminData.systemMetrics.totalRoundsRecorded}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-4">
              <div className="text-xs text-slate-400">Global Default Alpha (α)</div>
              <div className="text-2xl font-mono tabular-nums font-bold text-emerald-300 mt-1">
                {adminData.globalBaselineConfig.significanceAlpha}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Global Engine Calibration &amp; Storage Maintenance
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Modify default parameters for newly created sessions or purge empty test sessions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[0.01, 0.05, 0.1].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleUpdateGlobalAlpha(val)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                    adminData.globalBaselineConfig.significanceAlpha === val
                      ? 'border-blue-500 bg-blue-600/30 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  Set Global α = {val}
                </button>
              ))}
              <button
                type="button"
                onClick={handlePurgeEmpty}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-red-500/40 bg-red-950/30 hover:bg-red-900/40 text-xs font-semibold text-red-200 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Purge Empty Sessions</span>
              </button>
            </div>
          </div>

          {/* SECURE PROJECT BACKUP & ARCHIVE MANAGEMENT */}
          <div className="rounded-2xl border border-blue-500/30 bg-[#0B1120] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
                  <FileArchive className="w-5 h-5 text-blue-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white font-display">
                    Verified Project Backup Archive
                  </h2>
                  <p className="text-xs text-slate-400">
                    Optional server-side backup archive. Configure AI_GDT_BACKUP_FILE to enable downloads.
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/40 border border-emerald-500/40 text-[11px] font-mono text-emerald-300 self-start sm:self-auto">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{backupStatus?.available ? 'Archive available' : 'Archive not configured'}</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#070B14] p-4 text-xs space-y-2 text-slate-300">
              <div className="flex items-center justify-between text-slate-400">
                <span>Archive Filename:</span>
                <span className="font-mono text-white">{backupStatus?.fileName || 'Checking server…'}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Authentication Method:</span>
                <span className="text-slate-300 font-semibold">Owner session or short-lived single-use ticket</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Direct Mobile Download:</span>
                <span className="text-slate-300">Supported on Android Chrome, Samsung Internet &amp; desktop</span>
              </div>
            </div>

            {backupDownloadNotice && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
                {backupDownloadNotice}
              </div>
            )}

            {backupDownloadError && (
              <div className="rounded-xl border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
                {backupDownloadError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={downloadingBackup || !backupStatus?.available}
                onClick={handleDownloadBackup}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-2 shadow-lg shadow-blue-900/20 transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{downloadingBackup ? 'Downloading Backup...' : 'Download Verified Backup (.tar.gz)'}</span>
              </button>

              <button
                type="button"
                disabled={!backupStatus?.available}
                onClick={handleGenerateTicket}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-300 disabled:opacity-40 flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Key className="w-4 h-4 text-amber-400" />
                <span>Create 60s Single-Use Ticket</span>
              </button>
            </div>

            {generatedTicket && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3.5 text-xs text-slate-300 space-y-1.5">
                <div className="text-amber-300 font-semibold">Single-Use Ticket Active (Expires in 60 seconds):</div>
                <div className="font-mono text-slate-200 break-all select-all bg-black/40 p-2 rounded-lg border border-slate-800">
                  /api/admin/backup/download?ticket={generatedTicket}
                </div>
                <p className="text-[11px] text-slate-400">
                  This ephemeral ticket contains zero secrets or passwords, is single-use only, and is immediately destroyed upon consumption.
                </p>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800/90 bg-[#0B1120] p-5 sm:p-6 space-y-4">
            <div className="border-b border-slate-800/80 pb-3">
              <h2 className="text-base font-bold text-white font-display">
                Server-Side Security &amp; Analytical Audit Log
              </h2>
            </div>

            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#0B1120] border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Timestamp</th>
                    <th className="py-2 px-4 font-medium">Actor</th>
                    <th className="py-2 px-4 font-medium">Action Event</th>
                    <th className="py-2 pl-4 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {adminData.auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-900/40">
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
        </>
      )}
    </div>
  );
};
