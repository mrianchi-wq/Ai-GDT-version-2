import {
  AnalysisConfig,
  FullAnalysisReport,
  Outcome,
  SessionData,
  SessionLearningModeConfig,
  SessionStatus,
  UserProfile,
} from '../engine/types';
import {
  DEFAULT_ANALYSIS_CONFIG,
  analyzeSession,
  createInitialLearningState,
  createInitialObservationState,
  evaluateAndAppendRound,
  recomputeLearningState,
  validateAndParseImportPayload,
} from '../engine/gdtEngine';

const STORAGE_KEYS = {
  SESSIONS: 'AI_GDT_SESSIONS_CACHE_V1',
  ACTIVE_ID: 'AI_GDT_ACTIVE_SESSION_ID_V1',
  USER: 'AI_GDT_AUTH_USER_V1',
  TOKEN: 'AI_GDT_AUTH_TOKEN_V1',
};

export interface AdminSessionSummary {
  sessionId: string;
  name: string;
  userId: string;
  status: SessionStatus;
  roundCount: number;
  observedCount: number;
  manualCount: number;
  updatedAt: string;
}

export interface AdminOverviewData {
  systemMetrics: {
    totalUsers: number;
    totalSessions: number;
    totalRoundsRecorded: number;
    databasePath: string;
    ownerEmail: string;
  };
  globalBaselineConfig: AnalysisConfig;
  users: UserProfile[];
  sessionsSummary: AdminSessionSummary[];
  backupSummary: {
    snapshotFormat: string;
    totalSessions: number;
    totalRounds: number;
    totalProfiles: number;
  };
  auditLogs: Array<{
    id: string;
    timestamp: string;
    userId: string;
    userEmail: string;
    action: string;
    details: string;
  }>;
}

export function getStoredToken(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.TOKEN) || '';
  } catch {
    return '';
  }
}

export function getStoredUser(): UserProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER);
    if (raw) {
      return JSON.parse(raw) as UserProfile;
    }
  } catch {
    // ignore
  }
  const now = new Date().toISOString();
  return {
    id: 'usr-public-analyst-01',
    email: 'analyst@aigdt.lab',
    displayName: 'Lead Statistical Analyst',
    role: 'PUBLIC_ANALYST',
    createdAt: now,
    lastActiveAt: now,
  };
}

export function saveStoredAuth(user: UserProfile, token: string): void {
  try {
    const previousUser = getStoredUser();
    if (previousUser.id && previousUser.id !== user.id) {
      // Never carry one account's offline cache into another account's workspace.
      localStorage.removeItem(STORAGE_KEYS.SESSIONS);
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_ID);
    }
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  } catch {
    // ignore
  }
}

export function getCachedSessions(): SessionData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SESSIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveCachedSessions(sessions: SessionData[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessions));
  } catch {
    // ignore
  }
}

export function getActiveSessionIdPref(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.ACTIVE_ID);
  } catch {
    return null;
  }
}

export function setActiveSessionIdPref(sessionId: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, sessionId);
  } catch {
    // ignore
  }
}

function upsertCachedSession(updated: SessionData): SessionData[] {
  const list = getCachedSessions();
  const idx = list.findIndex((s) => s.sessionId === updated.sessionId);
  if (idx >= 0) {
    list[idx] = updated;
  } else {
    list.unshift(updated);
  }
  saveCachedSessions(list);
  return list;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    ...((options.headers as Record<string, string>) || {}),
  };

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `Server responded with status ${response.status}`);
  }
  return data as T;
}

export async function fetchInitialWorkspace(): Promise<{
  user: UserProfile;
  sessions: SessionData[];
  activeSession: SessionData;
  analysis: FullAnalysisReport;
  isOfflineFallback: boolean;
}> {
  try {
    // Establish or refresh the private guest/account session first. The
    // returned bearer token is required for all subsequent workspace requests.
    const existingToken = getStoredToken();
    const authRes = await apiRequest<{ user: UserProfile; token?: string }>('/api/auth/me');
    // A valid session is no longer echoed by the server; reuse the bearer token
    // already held by this browser. A new/expired session receives a fresh token.
    const activeToken = authRes.token || existingToken;
    if (!activeToken) {
      throw new Error('The server did not provide an authenticated session token.');
    }
    saveStoredAuth(authRes.user, activeToken);

    const sessionsRes = await apiRequest<{ sessions: SessionData[] }>('/api/sessions');
    let sessions = sessionsRes.sessions;
    if (!sessions || sessions.length === 0) {
      const created = await apiRequest<{ session: SessionData }>('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({ name: 'Primary Analytical Session' }),
      });
      sessions = [created.session];
    }

    saveCachedSessions(sessions);

    const prefId = getActiveSessionIdPref();
    const activeSession =
      (prefId && sessions.find((s) => s.sessionId === prefId)) || sessions[0];
    setActiveSessionIdPref(activeSession.sessionId);

    return {
      user: authRes.user,
      sessions,
      activeSession,
      analysis: analyzeSession(activeSession),
      isOfflineFallback: false,
    };
  } catch {
    const user = getStoredUser();
    let sessions = getCachedSessions();
    if (sessions.length === 0) {
      const now = new Date().toISOString();
      const fallbackSession: SessionData = {
        sessionId: 'GDT-LOCAL-1001',
        userId: user.id,
        name: 'Offline Analytical Session #1001',
        createdAt: now,
        updatedAt: now,
        status: 'ACTIVE',
        rounds: [],
        analysisConfig: { ...DEFAULT_ANALYSIS_CONFIG },
        observationState: createInitialObservationState(),
        learningState: createInitialLearningState(),
      };
      sessions = [fallbackSession];
      saveCachedSessions(sessions);
    }

    const prefId = getActiveSessionIdPref();
    const activeSession =
      (prefId && sessions.find((s) => s.sessionId === prefId)) || sessions[0];
    setActiveSessionIdPref(activeSession.sessionId);

    return {
      user,
      sessions,
      activeSession,
      analysis: analyzeSession(activeSession),
      isOfflineFallback: true,
    };
  }
}

export async function recordSessionRound(
  session: SessionData,
  result: Outcome,
  meta?: {
    source?: 'OBSERVED' | 'MANUAL';
    recognitionStatus?: 'CONFIRMED' | 'INSUFFICIENT_DATA' | 'MANUAL_ENTRY';
    confidenceScore?: number;
    timestamp?: string;
  }
): Promise<{
  session: SessionData;
  analysis: FullAnalysisReport;
  syncedToServer: boolean;
}> {
  try {
    const res = await apiRequest<{ session: SessionData; analysis: FullAnalysisReport }>(
      `/api/sessions/${encodeURIComponent(session.sessionId)}/rounds`,
      {
        method: 'POST',
        body: JSON.stringify({
          result,
          timestamp: meta?.timestamp,
          source: meta?.source,
          recognitionStatus: meta?.recognitionStatus,
          confidenceScore: meta?.confidenceScore,
        }),
      }
    );
    upsertCachedSession(res.session);
    return {
      session: res.session,
      analysis: res.analysis,
      syncedToServer: true,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('paused')) {
      throw err;
    }
    const updated = evaluateAndAppendRound(session, result, meta?.timestamp, meta);
    updated.status = 'ACTIVE';
    upsertCachedSession(updated);
    return {
      session: updated,
      analysis: analyzeSession(updated),
      syncedToServer: false,
    };
  }
}

export async function undoSessionLastRound(session: SessionData): Promise<{
  session: SessionData;
  analysis: FullAnalysisReport;
  syncedToServer: boolean;
}> {
  if (session.rounds.length === 0) {
    throw new Error('No recorded rounds to undo in the active session.');
  }
  try {
    const res = await apiRequest<{ session: SessionData; analysis: FullAnalysisReport }>(
      `/api/sessions/${encodeURIComponent(session.sessionId)}/undo`,
      { method: 'POST' }
    );
    upsertCachedSession(res.session);
    return { session: res.session, analysis: res.analysis, syncedToServer: true };
  } catch {
    const remaining = session.rounds.slice(0, -1);
    const updated: SessionData = {
      ...session,
      updatedAt: new Date().toISOString(),
      rounds: remaining,
      learningState: recomputeLearningState(remaining),
      observationState: {
        ...session.observationState,
        lastObservedRound: remaining.length,
      },
    };
    upsertCachedSession(updated);
    return { session: updated, analysis: analyzeSession(updated), syncedToServer: false };
  }
}

export async function clearSessionRounds(session: SessionData): Promise<{
  session: SessionData;
  analysis: FullAnalysisReport;
  syncedToServer: boolean;
}> {
  try {
    const res = await apiRequest<{ session: SessionData; analysis: FullAnalysisReport }>(
      `/api/sessions/${encodeURIComponent(session.sessionId)}/clear`,
      { method: 'POST' }
    );
    upsertCachedSession(res.session);
    return { session: res.session, analysis: res.analysis, syncedToServer: true };
  } catch {
    const updated: SessionData = {
      ...session,
      updatedAt: new Date().toISOString(),
      rounds: [],
      learningState: createInitialLearningState(),
      observationState: createInitialObservationState(),
    };
    upsertCachedSession(updated);
    return { session: updated, analysis: analyzeSession(updated), syncedToServer: false };
  }
}

export async function createNewSession(name?: string): Promise<{
  session: SessionData;
  analysis: FullAnalysisReport;
  syncedToServer: boolean;
}> {
  try {
    const res = await apiRequest<{ session: SessionData; analysis: FullAnalysisReport }>(
      '/api/sessions',
      {
        method: 'POST',
        body: JSON.stringify({ name }),
      }
    );
    upsertCachedSession(res.session);
    setActiveSessionIdPref(res.session.sessionId);
    return { session: res.session, analysis: res.analysis, syncedToServer: true };
  } catch {
    const user = getStoredUser();
    const now = new Date().toISOString();
    const rand = Math.floor(1000 + Math.random() * 9000);
    const fallback: SessionData = {
      sessionId: `GDT-SES-${rand}`,
      userId: user.id,
      name: name?.trim() || `Analytical Session #${rand}`,
      createdAt: now,
      updatedAt: now,
      status: 'ACTIVE',
      rounds: [],
      analysisConfig: { ...DEFAULT_ANALYSIS_CONFIG },
      observationState: createInitialObservationState(),
      learningState: createInitialLearningState(),
    };
    upsertCachedSession(fallback);
    setActiveSessionIdPref(fallback.sessionId);
    return { session: fallback, analysis: analyzeSession(fallback), syncedToServer: false };
  }
}

export async function updateSessionMetadata(
  session: SessionData,
  updates: {
    status?: SessionStatus;
    name?: string;
    analysisConfig?: Partial<AnalysisConfig>;
    analystNotes?: string;
    learningModeConfig?: Partial<SessionLearningModeConfig>;
  }
): Promise<{
  session: SessionData;
  analysis: FullAnalysisReport;
  syncedToServer: boolean;
}> {
  try {
    const res = await apiRequest<{ session: SessionData; analysis: FullAnalysisReport }>(
      `/api/sessions/${encodeURIComponent(session.sessionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      }
    );
    upsertCachedSession(res.session);
    return { session: res.session, analysis: res.analysis, syncedToServer: true };
  } catch {
    const existingLearning = session.learningModeConfig || {
      isEnabled: false,
      minimumDurationMinutes: 30,
      suppressSuggestions: false,
      roundsCollectedDuringLearning: 0,
      totalElapsedSeconds: 0,
    };
    const updated: SessionData = {
      ...session,
      updatedAt: new Date().toISOString(),
      status: updates.status || session.status,
      name: updates.name?.trim() || session.name,
      analysisConfig: updates.analysisConfig
        ? { ...session.analysisConfig, ...updates.analysisConfig }
        : session.analysisConfig,
      observationState: {
        ...session.observationState,
        analystNotes:
          typeof updates.analystNotes === 'string'
            ? updates.analystNotes
            : session.observationState.analystNotes,
      },
      learningModeConfig: updates.learningModeConfig
        ? { ...existingLearning, ...updates.learningModeConfig }
        : session.learningModeConfig,
    };
    upsertCachedSession(updated);
    return { session: updated, analysis: analyzeSession(updated), syncedToServer: false };
  }
}

export async function deleteSessionById(sessionId: string): Promise<SessionData[]> {
  try {
    const res = await apiRequest<{ deletedId: string; sessions: SessionData[] }>(
      `/api/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' }
    );
    saveCachedSessions(res.sessions);
    return res.sessions;
  } catch {
    const remaining = getCachedSessions().filter((s) => s.sessionId !== sessionId);
    saveCachedSessions(remaining);
    return remaining;
  }
}

export async function importSessionDataset(params: {
  rawData: string;
  format: 'JSON' | 'CSV' | 'AUTO';
  targetSessionId: string;
  mode: 'APPEND' | 'REPLACE' | 'NEW_SESSION';
  customSessionName?: string;
}): Promise<{
  session: SessionData;
  analysis: FullAnalysisReport;
  importedCount: number;
}> {
  const localValidation = validateAndParseImportPayload(params.rawData, params.format);
  if (!localValidation.valid) {
    throw new Error(localValidation.error || 'Import validation failed.');
  }

  try {
    const res = await apiRequest<{
      session: SessionData;
      analysis: FullAnalysisReport;
      importedCount: number;
    }>('/api/sessions/import', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    upsertCachedSession(res.session);
    setActiveSessionIdPref(res.session.sessionId);
    return res;
  } catch (err) {
    if (err instanceof Error && err.message.includes('validation')) {
      throw err;
    }
    const user = getStoredUser();
    const now = new Date().toISOString();
    const rand = Math.floor(1000 + Math.random() * 9000);
    let session: SessionData = {
      sessionId: `GDT-IMP-${rand}`,
      userId: user.id,
      name:
        params.customSessionName?.trim() ||
        localValidation.sessionName ||
        `Imported Dataset #${rand}`,
      createdAt: now,
      updatedAt: now,
      status: 'ACTIVE',
      rounds: [],
      analysisConfig: { ...DEFAULT_ANALYSIS_CONFIG },
      observationState: createInitialObservationState(),
      learningState: createInitialLearningState(),
    };
    for (const item of localValidation.parsedRounds) {
      session = evaluateAndAppendRound(session, item.result, item.timestamp);
    }
    upsertCachedSession(session);
    setActiveSessionIdPref(session.sessionId);
    return {
      session,
      analysis: analyzeSession(session),
      importedCount: localValidation.parsedRounds.length,
    };
  }
}

export async function authenticateUserAccount(params: {
  email: string;
  displayName?: string;
  adminAccessKey?: string;
}): Promise<{ user: UserProfile; token: string }> {
  const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  saveStoredAuth(res.user, res.token);
  return res;
}

export async function exitOwnerAdminMode(): Promise<{ user: UserProfile; token: string }> {
  const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/logout-admin', {
    method: 'POST',
  });
  saveStoredAuth(res.user, res.token);
  return res;
}

export async function fetchAdminOverview(): Promise<AdminOverviewData> {
  return apiRequest<AdminOverviewData>('/api/admin/overview');
}

export async function updateAdminGlobalConfig(
  updates: Partial<AnalysisConfig>
): Promise<AnalysisConfig> {
  const res = await apiRequest<{ globalBaselineConfig: AnalysisConfig }>(
    '/api/admin/global-config',
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
  return res.globalBaselineConfig;
}

export async function purgeEmptySessionsAdmin(): Promise<{
  purgedCount: number;
  remainingSessions: number;
}> {
  return apiRequest<{ purgedCount: number; remainingSessions: number }>(
    '/api/admin/purge-empty-sessions',
    { method: 'POST' }
  );
}

export async function checkAdminKeyStatus(): Promise<{
  requiresKeyReset: boolean;
  keyStatus: string;
}> {
  return apiRequest<{ requiresKeyReset: boolean; keyStatus: string }>(
    '/api/auth/admin-key-status'
  );
}

export async function setupAdminKey(
  email: string,
  newAdminKey: string,
  setupToken: string
): Promise<{ user: UserProfile; token: string }> {
  const res = await apiRequest<{ user: UserProfile; token: string }>(
    '/api/auth/setup-admin-key',
    {
      method: 'POST',
      body: JSON.stringify({ email, newAdminKey, setupToken }),
    }
  );
  saveStoredAuth(res.user, res.token);
  return res;
}

export async function createBackupDownloadTicket(): Promise<string> {
  const res = await apiRequest<{ ticketId: string; expiresInSeconds: number }>(
    '/api/admin/backup/create-ticket',
    { method: 'POST' }
  );
  return res.ticketId;
}

export async function clearSessionAdmin(sessionId: string): Promise<void> {
  await apiRequest<{ clearedSessionId: string }>(
    `/api/admin/sessions/${encodeURIComponent(sessionId)}/clear`,
    { method: 'POST' }
  );
}

export async function deleteSessionAdmin(sessionId: string): Promise<void> {
  await apiRequest<{ deletedSessionId: string }>(
    `/api/admin/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' }
  );
}

export async function downloadBackupArchive(): Promise<void> {
  const token = getStoredToken();

  const response = await fetch('/api/admin/backup/download', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || `Download failed with HTTP ${response.status}`);
  }

  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ai-gdt-backup.json.gz';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

export function exportSessionAsJson(session: SessionData, analysis: FullAnalysisReport): void {
  const payload = {
    product: 'AI GDT',
    subtitle: 'Dragon vs Tiger Analysis',
    exportedAt: new Date().toISOString(),
    session: {
      sessionId: session.sessionId,
      userId: session.userId,
      name: session.name,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      status: session.status,
      analysisConfig: session.analysisConfig,
      observationState: session.observationState,
      learningState: session.learningState,
      rounds: session.rounds.map((r) => ({
        sessionId: r.sessionId,
        roundNumber: r.roundNumber,
        result: r.result,
        timestamp: r.timestamp,
        observedCompositeSignal: r.observedCompositeSignal,
      })),
    },
    statisticalSummary: analysis.core,
    nextRoundAnalysis: analysis.nextRound,
    dataQuality: analysis.dataQuality,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${session.sessionId}_AI_GDT_Export.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportSessionAsCsv(session: SessionData): void {
  const headers = ['Session ID', 'Round Number', 'Result', 'Timestamp', 'Prior Composite Signal'];
  const rows = session.rounds.map((r) => [
    `"${r.sessionId}"`,
    `${r.roundNumber}`,
    `"${r.result}"`,
    `"${r.timestamp}"`,
    `"${r.observedCompositeSignal || 'N/A'}"`,
  ]);

  const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${session.sessionId}_AI_GDT_Rounds.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
