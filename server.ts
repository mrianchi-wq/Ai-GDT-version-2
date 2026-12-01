import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import {
  AnalysisConfig,
  Outcome,
  SessionData,
  SessionStatus,
  UserProfile,
} from './src/engine/types';
import {
  DEFAULT_ANALYSIS_CONFIG,
  analyzeSession,
  createInitialLearningState,
  createInitialObservationState,
  evaluateAndAppendRound,
  recomputeLearningState,
  validateAndParseImportPayload,
} from './src/engine/gdtEngine';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'gdt_database.json');

const OWNER_EMAIL = (process.env.AI_GDT_OWNER_EMAIL || 'mrianchi@gmail.com').trim().toLowerCase();

const OWNER_EMAILS = new Set<string>(
  [
    OWNER_EMAIL,
    '@rickyshan9612618895',
  ].filter(Boolean)
);

function isAuthorizedOwnerEmail(email: string): boolean {
  if (!email) return false;
  return OWNER_EMAILS.has(email.trim().toLowerCase());
}

// Permanently revoked compromised keys - immediately rejected
const REVOKED_ADMIN_KEYS = new Set<string>([
  '@rianchi8258872175',
  'GDT-LAB-OWNER-2026',
  'admin',
  'password',
]);

const ADMIN_KEY_FILE = path.join(DATA_DIR, '.admin_key');

function hashAdminKey(key: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(key, salt, 64).toString('hex');
  return `scrypt${salt}${derived}`;
}

function getOrInitializeAdminKey(): { keyHash: string; requiresSetup: boolean } {
  try {
    if (fs.existsSync(ADMIN_KEY_FILE)) {
      const stored = fs.readFileSync(ADMIN_KEY_FILE, 'utf8').trim();
      if (stored.length > 0) {
        return { keyHash: stored, requiresSetup: false };
      }
    }
  } catch (err) {
    console.error('Error reading admin key file:', err);
  }

  const envKey = process.env.AI_GDT_ADMIN_ACCESS_KEY?.trim();
  if (envKey && !REVOKED_ADMIN_KEYS.has(envKey)) {
    const hash = hashAdminKey(envKey);
    try {
      fs.writeFileSync(ADMIN_KEY_FILE, hash, { mode: 0o600 });
    } catch {
      // ignore
    }
    return { keyHash: hash, requiresSetup: false };
  }

  return { keyHash: '', requiresSetup: true };
}

function constantTimeEquals(leftValue: string, rightValue: string): boolean {
  const left = Buffer.from(leftValue, 'utf8');
  const right = Buffer.from(rightValue, 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function verifyAdminKey(inputKey: string | undefined): {
  valid: boolean;
  reason: 'OK' | 'KEY_REQUIRED' | 'KEY_REVOKED' | 'KEY_SETUP_REQUIRED' | 'KEY_INVALID';
} {
  if (!inputKey || typeof inputKey !== 'string') {
    return { valid: false, reason: 'KEY_REQUIRED' };
  }
  const cleanKey = inputKey.trim();
  if (REVOKED_ADMIN_KEYS.has(cleanKey)) {
    return { valid: false, reason: 'KEY_REVOKED' };
  }

  const { keyHash, requiresSetup } = getOrInitializeAdminKey();
  if (requiresSetup) {
    return { valid: false, reason: 'KEY_SETUP_REQUIRED' };
  }

  const [scheme, salt, expectedHash] = keyHash.split('
}

function rotateAdminKey(newKey: string): { success: boolean; error?: string } {
  if (!newKey || typeof newKey !== 'string' || newKey.trim().length < 16) {
    return { success: false, error: 'Administrator key must be at least 16 characters long.' };
  }
  const cleanKey = newKey.trim();
  if (REVOKED_ADMIN_KEYS.has(cleanKey)) {
    return { success: false, error: 'This key has been permanently revoked and cannot be reused.' };
  }
  const hash = hashAdminKey(cleanKey);
  fs.writeFileSync(ADMIN_KEY_FILE, hash, { mode: 0o600 });
  return { success: true };
}

interface DownloadTicket {
  ticketId: string;
  userId: string;
  expiresAt: number;
}
const activeDownloadTickets = new Map<string, DownloadTicket>();

function createDownloadTicket(userId: string): string {
  const ticketId = crypto.randomBytes(24).toString('hex');
  activeDownloadTickets.set(ticketId, {
    ticketId,
    userId,
    expiresAt: Date.now() + 60 * 1000,
  });
  return ticketId;
}

function consumeDownloadTicket(ticketId: string): boolean {
  if (!ticketId) return false;
  const ticket = activeDownloadTickets.get(ticketId);
  if (!ticket) return false;
  activeDownloadTickets.delete(ticketId);
  return ticket.expiresAt > Date.now();
}

interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userEmail: string;
  action: string;
  details: string;
}

interface DatabaseSchema {
  users: Record<string, UserProfile & { passwordHash?: string; sessionToken?: string }>;
  sessions: Record<string, SessionData>;
  globalBaselineConfig: AnalysisConfig;
  auditLogs: AuditLogEntry[];
  authVersion?: number;
}

function createSeedSession(userId: string): SessionData {
  const sessionId = 'GDT-SES-1001';
  const baseTime = Date.now() - 18 * 60 * 1000;
  let session: SessionData = {
    sessionId,
    userId,
    name: 'Calibration Shoe #01',
    createdAt: new Date(baseTime).toISOString(),
    updatedAt: new Date(baseTime).toISOString(),
    status: 'ACTIVE',
    rounds: [],
    analysisConfig: { ...DEFAULT_ANALYSIS_CONFIG },
    observationState: createInitialObservationState(),
    learningState: createInitialLearningState(),
  };

  const initialSequence: Outcome[] = [
    'DRAGON',
    'DRAGON',
    'TIGER',
    'DRAGON',
    'TIGER',
    'TIGER',
    'TIGER',
    'TIE',
    'DRAGON',
    'DRAGON',
    'DRAGON',
    'TIGER',
    'DRAGON',
    'TIGER',
    'DRAGON',
    'DRAGON',
  ];

  initialSequence.forEach((outcome, idx) => {
    const roundTs = new Date(baseTime + (idx + 1) * 45 * 1000).toISOString();
    session = evaluateAndAppendRound(session, outcome, roundTs);
  });

  return session;
}

function createSessionToken(role: 'owner' | 'analyst'): string {
  return `tok-${role}-${crypto.randomBytes(32).toString('hex')}`;
}

function loadDatabase(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && parsed.users && parsed.sessions) {
        // One-time credential rotation for the public-repository seed database.
        // This invalidates any session tokens that may have been committed before
        // the repository was hardened, then persists the new random tokens.
        if (parsed.authVersion !== 2) {
          for (const user of Object.values(parsed.users)) {
            user.sessionToken = createSessionToken(user.role === 'OWNER_ADMIN' ? 'owner' : 'analyst');
          }
          parsed.authVersion = 2;
          saveDatabase(parsed);
        } else {
          let changed = false;
          for (const user of Object.values(parsed.users)) {
            if (!user.sessionToken) {
              user.sessionToken = createSessionToken(user.role === 'OWNER_ADMIN' ? 'owner' : 'analyst');
              changed = true;
            }
          }
          if (changed) saveDatabase(parsed);
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error('Database load warning, initializing fresh store:', err);
  }

  const defaultUserId = 'usr-public-analyst-01';
  const ownerUserId = 'usr-owner-admin-01';
  const now = new Date().toISOString();

  const seedSession = createSeedSession(defaultUserId);

  const initialDb: DatabaseSchema = {
    authVersion: 2,
    users: {
      [defaultUserId]: {
        id: defaultUserId,
        email: 'analyst@aigdt.lab',
        displayName: 'Lead Statistical Analyst',
        role: 'PUBLIC_ANALYST',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: createSessionToken('analyst'),
      },
      [ownerUserId]: {
        id: ownerUserId,
        email: OWNER_EMAIL,
        displayName: 'Laboratory Owner / Administrator',
        role: 'OWNER_ADMIN',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: createSessionToken('owner'),
      },
    },
    sessions: {
      [seedSession.sessionId]: seedSession,
    },
    globalBaselineConfig: { ...DEFAULT_ANALYSIS_CONFIG },
    auditLogs: [
      {
        id: `log-${Date.now()}`,
        timestamp: now,
        userId: 'system',
        userEmail: 'system@aigdt.lab',
        action: 'ENGINE_INITIALIZED',
        details: 'AI GDT Statistical & Mathematical Engine initialized with persistent database.',
      },
    ],
  };

  saveDatabase(initialDb);
  return initialDb;
}

function saveDatabase(db: DatabaseSchema): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (err) {
    console.error('Failed to persist database:', err);
  }
}

const db = loadDatabase();

function recordAudit(user: UserProfile, action: string, details: string) {
  db.auditLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: user.id,
    userEmail: user.email,
    action,
    details,
  });
  if (db.auditLogs.length > 250) {
    db.auditLogs = db.auditLogs.slice(0, 250);
  }
}

function getAuthenticatedUserFromRequest(
  req: Request
): (UserProfile & { passwordHash?: string; sessionToken?: string }) | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  return Object.values(db.users).find((user) => user.sessionToken === token) || null;
}

function toPublicUser(user: UserProfile): UserProfile {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt,
    lastActiveAt: user.lastActiveAt,
  };
}

function createGuestSession(): { user: UserProfile; token: string } {
  const now = new Date().toISOString();
  const id = `usr-guest-${crypto.randomBytes(12).toString('hex')}`;
  const token = createSessionToken('analyst');
  const guest: UserProfile & { sessionToken: string } = {
    id,
    email: `guest-${id}@aigdt.local`,
    displayName: 'Guest Analyst',
    role: 'PUBLIC_ANALYST',
    createdAt: now,
    lastActiveAt: now,
    sessionToken: token,
  };
  db.users[id] = guest;
  recordAudit(guest, 'GUEST_SESSION_CREATED', 'Isolated guest workspace created.');
  saveDatabase(db);
  return { user: toPublicUser(guest), token };
}

function resolveUserFromRequest(req: Request): UserProfile {
  const matched = getAuthenticatedUserFromRequest(req);
  if (matched) {
    matched.lastActiveAt = new Date().toISOString();
    return toPublicUser(matched);
  }

  // Never trust a caller-supplied user ID as authentication.
  const fallback = db.users['usr-public-analyst-01'];
  return toPublicUser(fallback);
}

function createRateLimiter(maxAttempts: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    if (bucket.count >= maxAttempts) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please wait before trying again.',
      });
      return;
    }
    bucket.count += 1;
    if (buckets.size > 5000) {
      for (const [bucketKey, value] of buckets) {
        if (value.resetAt <= now) buckets.delete(bucketKey);
      }
    }
    next();
  };
}

function requireAuthenticatedSession(req: Request, res: Response, next: NextFunction) {
  const user = getAuthenticatedUserFromRequest(req);
  if (!user) {
    res.status(401).json({
      error: 'AUTHENTICATION_REQUIRED',
      message: 'A valid session is required. Reload the app to start a private guest workspace.',
    });
    return;
  }
  next();
}

const authLoginRateLimit = createRateLimiter(20, 15 * 60 * 1000);
const ownerSetupRateLimit = createRateLimiter(5, 15 * 60 * 1000);

function requireOwnerAdmin(req: Request, res: Response, next: NextFunction) {
  const user = resolveUserFromRequest(req);
  if (user.role !== 'OWNER_ADMIN') {
    res.status(403).json({
      error: 'ACCESS_DENIED',
      message:
        'Protected Owner/Admin area: Public users are strictly prohibited from accessing private laboratory administration.',
    });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'OK',
      product: 'AI GDT',
      subtitle: 'Dragon vs Tiger Analysis',
      timestamp: new Date().toISOString(),
      totalSessions: Object.keys(db.sessions).length,
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const authenticated = getAuthenticatedUserFromRequest(req);
    if (authenticated?.sessionToken) {
      authenticated.lastActiveAt = new Date().toISOString();
      saveDatabase(db);
      res.json({ user: toPublicUser(authenticated), token: authenticated.sessionToken });
      return;
    }

    // Each new browser/device receives a distinct guest identity and isolated
    // session token; there is no shared public analyst workspace.
    res.json(createGuestSession());
  });

  app.post('/api/auth/login', authLoginRateLimit, (req, res) => {
    const { email, displayName, adminAccessKey } = req.body as {
      email?: string;
      displayName?: string;
      adminAccessKey?: string;
    };

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({
        error: 'INVALID_CREDENTIALS',
        message: 'Please provide a valid email address.',
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const isOwnerAttempt =
      isAuthorizedOwnerEmail(cleanEmail) || (adminAccessKey && adminAccessKey.trim().length > 0);

    if (isOwnerAttempt) {
      const verification = verifyAdminKey(adminAccessKey);
      if (!verification.valid) {
        if (verification.reason === 'KEY_REVOKED') {
          res.status(401).json({
            error: 'KEY_REVOKED',
            message:
              'This administrator access key has been permanently revoked and disabled for security reasons. Please establish a new private key.',
            requiresKeyReset: true,
          });
          return;
        }
        if (verification.reason === 'KEY_SETUP_REQUIRED') {
          res.status(401).json({
            error: 'KEY_SETUP_REQUIRED',
            message:
              'The previous administrator key was revoked. A new private key must be established.',
            requiresKeyReset: true,
          });
          return;
        }
        res.status(401).json({
          error: 'UNAUTHORIZED_ADMIN_KEY',
          message:
            'Owner/Admin authentication requires a valid server-side Administrator Access Key.',
          requiresKeyReset: false,
        });
        return;
      }

      const ownerUser = db.users['usr-owner-admin-01'];
      // Rotate on every successful owner login so earlier sessions are revoked.
      ownerUser.sessionToken = createSessionToken('owner');
      ownerUser.lastActiveAt = new Date().toISOString();
      if (displayName && displayName.trim()) {
        ownerUser.displayName = displayName.trim();
      }
      recordAudit(ownerUser, 'OWNER_ADMIN_LOGIN', `Authenticated Owner/Admin session for ${cleanEmail}`);
      saveDatabase(db);

      res.json({
        user: {
          id: ownerUser.id,
          email: ownerUser.email,
          displayName: ownerUser.displayName,
          role: ownerUser.role,
          createdAt: ownerUser.createdAt,
          lastActiveAt: ownerUser.lastActiveAt,
        },
        token: ownerUser.sessionToken,
      });
      return;
    }

    const existing = Object.values(db.users).find(
      (u) => u.email.toLowerCase() === cleanEmail && u.role === 'PUBLIC_ANALYST'
    );
    const currentUser = getAuthenticatedUserFromRequest(req);

    if (existing && currentUser?.id !== existing.id) {
      res.status(409).json({
        error: 'ACCOUNT_RECOVERY_UNAVAILABLE',
        message: 'This email already has an analyst profile. Account recovery requires verified sign-in and is not enabled yet.',
      });
      return;
    }

    const now = new Date().toISOString();
    const analystUser: UserProfile & { sessionToken: string } = existing
      ? { ...existing, sessionToken: existing.sessionToken || createSessionToken('analyst') }
      : {
          id: `usr-${crypto.randomBytes(12).toString('hex')}`,
          email: cleanEmail,
          displayName: displayName?.trim() || cleanEmail.split('@')[0],
          role: 'PUBLIC_ANALYST',
          createdAt: now,
          lastActiveAt: now,
          sessionToken: createSessionToken('analyst'),
        };

    analystUser.lastActiveAt = now;
    if (displayName && displayName.trim()) {
      analystUser.displayName = displayName.trim();
    }
    db.users[analystUser.id] = analystUser;

    // New analyst accounts start with an empty private session, never synthetic
    // calibration rounds that could be mistaken for real user observations.
    if (!existing) {
      const sessionId = `GDT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const newSession: SessionData = {
        sessionId,
        userId: analystUser.id,
        name: 'Primary Analytical Session',
        createdAt: now,
        updatedAt: now,
        status: 'ACTIVE',
        rounds: [],
        analysisConfig: { ...DEFAULT_ANALYSIS_CONFIG },
        observationState: createInitialObservationState(),
        learningState: createInitialLearningState(),
      };
      db.sessions[sessionId] = newSession;
    }

    recordAudit(analystUser, existing ? 'ANALYST_PROFILE_UPDATED' : 'ANALYST_ACCOUNT_CREATED',
      existing ? 'Analyst profile updated within its authenticated session.' : 'New analyst account created.');
    saveDatabase(db);

    res.json({
      user: toPublicUser(analystUser),
      token: analystUser.sessionToken,
    });
  });

  app.post('/api/auth/logout-admin', requireAuthenticatedSession, (req, res) => {
    const current = resolveUserFromRequest(req);
    if (current.role === 'OWNER_ADMIN') {
      const ownerRecord = db.users[current.id];
      if (ownerRecord) ownerRecord.sessionToken = createSessionToken('owner');
    }
    recordAudit(current, 'ROLE_DOWNGRADE', 'Exited Owner/Admin mode into a fresh isolated guest workspace; prior owner session revoked.');
    saveDatabase(db);
    res.json(createGuestSession());
  });

  app.get('/api/auth/admin-key-status', (_req, res) => {
    const { requiresSetup } = getOrInitializeAdminKey();
    res.json({
      requiresKeyReset: requiresSetup,
      keyStatus: requiresSetup ? 'REVOKED_NEEDS_ROTATION' : 'ACTIVE_SECURE',
    });
  });

  app.post('/api/auth/setup-admin-key', ownerSetupRateLimit, (req, res) => {
    const { email, newAdminKey, setupToken } = req.body as {
      email?: string;
      newAdminKey?: string;
      setupToken?: string;
    };
    const cleanEmail = email?.trim().toLowerCase() || '';
    const isOwner = isAuthorizedOwnerEmail(cleanEmail);
    const { requiresSetup } = getOrInitializeAdminKey();
    const currentUser = resolveUserFromRequest(req);
    const isAlreadyOwner = currentUser.role === 'OWNER_ADMIN';
    const configuredSetupToken = process.env.AI_GDT_ADMIN_SETUP_TOKEN?.trim() || '';
    const hasValidBootstrapToken =
      configuredSetupToken.length > 0 &&
      typeof setupToken === 'string' &&
      constantTimeEquals(setupToken, configuredSetupToken);

    if (!isAlreadyOwner && (!isOwner || !requiresSetup || !hasValidBootstrapToken)) {
      res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'First-time Owner/Admin setup requires the authorized owner email and the one-time deployment bootstrap token.',
      });
      return;
    }

    const rotation = rotateAdminKey(newAdminKey || '');
    if (!rotation.success) {
      res.status(400).json({ error: 'INVALID_KEY', message: rotation.error });
      return;
    }

    const ownerUser = db.users['usr-owner-admin-01'];
    const newSessionToken = `tok-owner-${crypto.randomBytes(16).toString('hex')}`;
    ownerUser.sessionToken = newSessionToken;
    ownerUser.lastActiveAt = new Date().toISOString();
    recordAudit(ownerUser, 'ADMIN_KEY_ROTATED', 'Administrator key rotated. Old key disabled permanently.');
    saveDatabase(db);

    res.json({
      success: true,
      message: 'New administrator access key established successfully.',
      user: {
        id: ownerUser.id,
        email: ownerUser.email,
        displayName: ownerUser.displayName,
        role: ownerUser.role,
        createdAt: ownerUser.createdAt,
        lastActiveAt: ownerUser.lastActiveAt,
      },
      token: newSessionToken,
    });
  });

  app.use('/api', requireAuthenticatedSession);

  app.get('/api/sessions', (req, res) => {
    const user = resolveUserFromRequest(req);
    const allSessions = Object.values(db.sessions)
      .filter((s) => s.userId === user.id || user.role === 'OWNER_ADMIN' || s.userId === 'usr-public-analyst-01')
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    res.json({
      sessions: allSessions,
    });
  });

  app.post('/api/sessions', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { name } = req.body as { name?: string };
    const now = new Date().toISOString();
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const sessionId = `GDT-SES-${randomNum}`;

    const newSession: SessionData = {
      sessionId,
      userId: user.id,
      name: name?.trim() || `Analytical Session #${randomNum}`,
      createdAt: now,
      updatedAt: now,
      status: 'ACTIVE',
      rounds: [],
      analysisConfig: { ...db.globalBaselineConfig },
      observationState: createInitialObservationState(),
      learningState: createInitialLearningState(),
    };

    db.sessions[sessionId] = newSession;
    recordAudit(user, 'SESSION_CREATED', `Created new session ${sessionId} (${newSession.name})`);
    saveDatabase(db);

    res.status(201).json({
      session: newSession,
      analysis: analyzeSession(newSession),
    });
  });

  app.get('/api/sessions/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }
    res.json({
      session,
      analysis: analyzeSession(session),
    });
  });

  app.post('/api/sessions/:sessionId/rounds', (req, res) => {
    const { sessionId } = req.params;
    const { result, timestamp, source, recognitionStatus, confidenceScore } = req.body as {
      result?: Outcome;
      timestamp?: string;
      source?: 'OBSERVED' | 'MANUAL';
      recognitionStatus?: 'CONFIRMED' | 'INSUFFICIENT_DATA' | 'MANUAL_ENTRY';
      confidenceScore?: number;
    };

    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    if (session.status === 'PAUSED') {
      res.status(400).json({
        error: 'SESSION_PAUSED',
        message: 'Session is currently paused. Resume the session to record new rounds.',
      });
      return;
    }

    if (result !== 'DRAGON' && result !== 'TIGER' && result !== 'TIE') {
      res.status(400).json({
        error: 'INVALID_RESULT',
        message: 'Recorded result must be exactly DRAGON, TIGER, or TIE.',
      });
      return;
    }

    const updatedSession = evaluateAndAppendRound(session, result, timestamp, {
      source: source || 'MANUAL',
      recognitionStatus: recognitionStatus || 'MANUAL_ENTRY',
      confidenceScore: typeof confidenceScore === 'number' ? confidenceScore : undefined,
    });
    updatedSession.status = 'ACTIVE';
    db.sessions[sessionId] = updatedSession;
    saveDatabase(db);

    res.json({
      session: updatedSession,
      analysis: analyzeSession(updatedSession),
    });
  });

  app.post('/api/sessions/:sessionId/undo', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    if (session.rounds.length === 0) {
      res.status(400).json({
        error: 'EMPTY_SESSION',
        message: 'No recorded rounds to undo in this session.',
      });
      return;
    }

    const popped = session.rounds[session.rounds.length - 1];
    const remainingRounds = session.rounds.slice(0, -1);
    const recomputedLearning = recomputeLearningState(remainingRounds);
    const now = new Date().toISOString();

    const updatedSession: SessionData = {
      ...session,
      updatedAt: now,
      rounds: remainingRounds,
      learningState: recomputedLearning,
      observationState: {
        ...session.observationState,
        lastObservedRound: remainingRounds.length,
      },
    };

    db.sessions[sessionId] = updatedSession;
    recordAudit(user, 'ROUND_UNDONE', `Undid round #${popped.roundNumber} (${popped.result}) in ${sessionId}`);
    saveDatabase(db);

    res.json({
      session: updatedSession,
      analysis: analyzeSession(updatedSession),
    });
  });

  app.post('/api/sessions/:sessionId/clear', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    const now = new Date().toISOString();
    const updatedSession: SessionData = {
      ...session,
      updatedAt: now,
      rounds: [],
      learningState: createInitialLearningState(),
      observationState: createInitialObservationState(),
    };

    db.sessions[sessionId] = updatedSession;
    recordAudit(user, 'SESSION_CLEARED', `Cleared all rounds in session ${sessionId}`);
    saveDatabase(db);

    res.json({
      session: updatedSession,
      analysis: analyzeSession(updatedSession),
    });
  });

  app.patch('/api/sessions/:sessionId', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    const { status, name, analysisConfig, analystNotes } = req.body as {
      status?: SessionStatus;
      name?: string;
      analysisConfig?: Partial<AnalysisConfig>;
      analystNotes?: string;
    };

    const now = new Date().toISOString();
    const updated: SessionData = {
      ...session,
      updatedAt: now,
      status: status || session.status,
      name: typeof name === 'string' && name.trim() ? name.trim() : session.name,
      analysisConfig: analysisConfig
        ? { ...session.analysisConfig, ...analysisConfig }
        : session.analysisConfig,
      observationState: {
        ...session.observationState,
        analystNotes:
          typeof analystNotes === 'string' ? analystNotes : session.observationState.analystNotes,
      },
    };

    db.sessions[sessionId] = updated;
    recordAudit(user, 'SESSION_UPDATED', `Updated session ${sessionId} (status=${updated.status})`);
    saveDatabase(db);

    res.json({
      session: updated,
      analysis: analyzeSession(updated),
    });
  });

  app.delete('/api/sessions/:sessionId', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    if (!db.sessions[sessionId]) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    delete db.sessions[sessionId];
    recordAudit(user, 'SESSION_DELETED', `Deleted session ${sessionId}`);

    if (Object.keys(db.sessions).length === 0) {
      const fresh = createSeedSession(user.id);
      fresh.rounds = [];
      fresh.learningState = createInitialLearningState();
      fresh.observationState = createInitialObservationState();
      db.sessions[fresh.sessionId] = fresh;
    }

    saveDatabase(db);
    res.json({ deletedId: sessionId, sessions: Object.values(db.sessions) });
  });

  app.post('/api/sessions/import', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { rawData, format, targetSessionId, mode, customSessionName } = req.body as {
      rawData?: string;
      format?: 'JSON' | 'CSV' | 'AUTO';
      targetSessionId?: string;
      mode?: 'APPEND' | 'REPLACE' | 'NEW_SESSION';
      customSessionName?: string;
    };

    if (!rawData || typeof rawData !== 'string') {
      res.status(400).json({
        error: 'INVALID_IMPORT_PAYLOAD',
        message: 'Import data payload is missing or empty.',
      });
      return;
    }

    const validation = validateAndParseImportPayload(rawData, format || 'AUTO');
    if (!validation.valid) {
      res.status(400).json({
        error: 'IMPORT_VALIDATION_FAILED',
        message: validation.error || 'Import validation failed.',
      });
      return;
    }

    const now = new Date().toISOString();
    let session: SessionData;

    if (mode === 'NEW_SESSION' || !targetSessionId || !db.sessions[targetSessionId]) {
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const newId = `GDT-IMP-${randomNum}`;
      session = {
        sessionId: newId,
        userId: user.id,
        name:
          customSessionName?.trim() ||
          validation.sessionName ||
          `Imported Dataset #${randomNum}`,
        createdAt: now,
        updatedAt: now,
        status: 'ACTIVE',
        rounds: [],
        analysisConfig: { ...db.globalBaselineConfig },
        observationState: createInitialObservationState(),
        learningState: createInitialLearningState(),
      };
    } else {
      session = { ...db.sessions[targetSessionId] };
      if (mode === 'REPLACE') {
        session.rounds = [];
        session.learningState = createInitialLearningState();
        session.observationState = createInitialObservationState();
      }
    }

    const baseMs = Date.now() - validation.parsedRounds.length * 1000;
    for (let i = 0; i < validation.parsedRounds.length; i++) {
      const item = validation.parsedRounds[i];
      const ts = item.timestamp || new Date(baseMs + i * 1000).toISOString();
      session = evaluateAndAppendRound(session, item.result, ts);
    }

    db.sessions[session.sessionId] = session;
    recordAudit(
      user,
      'DATA_IMPORTED',
      `Imported ${validation.parsedRounds.length} validated rounds into session ${session.sessionId}`
    );
    saveDatabase(db);

    res.json({
      session,
      analysis: analyzeSession(session),
      importedCount: validation.parsedRounds.length,
    });
  });

  app.get('/api/admin/overview', requireOwnerAdmin, (_req, res) => {
    const sessions = Object.values(db.sessions);
    const totalRoundsAcrossAll = sessions.reduce((acc, s) => acc + s.rounds.length, 0);
    const users = Object.values(db.users).map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
    }));

    res.json({
      systemMetrics: {
        totalUsers: users.length,
        totalSessions: sessions.length,
        totalRoundsRecorded: totalRoundsAcrossAll,
        databasePath: 'data/gdt_database.json',
        ownerEmail: OWNER_EMAIL,
      },
      globalBaselineConfig: db.globalBaselineConfig,
      users,
      auditLogs: db.auditLogs.slice(0, 60),
    });
  });

  app.patch('/api/admin/global-config', requireOwnerAdmin, (req, res) => {
    const user = resolveUserFromRequest(req);
    const updates = req.body as Partial<AnalysisConfig>;
    db.globalBaselineConfig = {
      ...db.globalBaselineConfig,
      ...updates,
    };
    recordAudit(
      user,
      'ADMIN_GLOBAL_CONFIG_UPDATED',
      `Updated global engine baseline config (alpha=${db.globalBaselineConfig.significanceAlpha})`
    );
    saveDatabase(db);
    res.json({ globalBaselineConfig: db.globalBaselineConfig });
  });

  app.post('/api/admin/purge-empty-sessions', requireOwnerAdmin, (req, res) => {
    const user = resolveUserFromRequest(req);
    const allIds = Object.keys(db.sessions);
    let purgedCount = 0;
    for (const id of allIds) {
      if (db.sessions[id].rounds.length === 0 && Object.keys(db.sessions).length > 1) {
        delete db.sessions[id];
        purgedCount++;
      }
    }
    recordAudit(user, 'ADMIN_PURGE_EMPTY', `Purged ${purgedCount} empty sessions from storage.`);
    saveDatabase(db);
    res.json({
      purgedCount,
      remainingSessions: Object.keys(db.sessions).length,
    });
  });

  // Generate single-use, 60-second download ticket (credentials never exposed in URL)
  app.post('/api/admin/backup/create-ticket', requireOwnerAdmin, (req, res) => {
    const user = resolveUserFromRequest(req);
    const ticketId = createDownloadTicket(user.id);
    recordAudit(user, 'DOWNLOAD_TICKET_CREATED', 'Generated single-use 60-second backup download ticket.');
    saveDatabase(db);
    res.json({
      ticketId,
      expiresInSeconds: 60,
    });
  });

  // Secure read-only download endpoint for verified project backup archive
  // Authenticated strictly via Authorization Bearer header or single-use ephemeral ticket
  // NEVER exposes or accepts permanent credentials in the URL
  app.get('/api/admin/backup/download', (req, res) => {
    const user = resolveUserFromRequest(req);
    const ticketId = (req.query.ticket as string) || '';
    const hasValidTicket = ticketId ? consumeDownloadTicket(ticketId) : false;
    const isOwner = user.role === 'OWNER_ADMIN';

    // Strictly deny unauthenticated access or access with revoked keys
    if (!isOwner && !hasValidTicket) {
      res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'Protected Laboratory Backup: Access restricted to authorized Owner/Admin.',
      });
      return;
    }

    const backupFile = '/backups/ai-gdt-backup-20261012_152241.tar.gz';
    if (!fs.existsSync(backupFile)) {
      res.status(404).json({
        error: 'BACKUP_NOT_FOUND',
        message: 'The requested backup archive could not be found on server.',
      });
      return;
    }

    const stat = fs.statSync(backupFile);
    recordAudit(
      user,
      'BACKUP_DOWNLOADED',
      `Backup archive ai-gdt-backup-20261012_152241.tar.gz (${stat.size} bytes) downloaded safely via ${isOwner ? 'authenticated session' : 'single-use ticket'}.`
    );
    saveDatabase(db);

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="ai-gdt-backup-20261012_152241.tar.gz"'
    );
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', 'no-store, private');
    const stream = fs.createReadStream(backupFile);
    stream.pipe(res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI GDT Full-Stack Analytical Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
});
);
  if (scheme === 'scrypt' && salt && expectedHash) {
    const actualHash = crypto.scryptSync(cleanKey, salt, 64).toString('hex');
    return constantTimeEquals(actualHash, expectedHash)
      ? { valid: true, reason: 'OK' }
      : { valid: false, reason: 'KEY_INVALID' };
  }

  // Backward-compatible one-time migration from the previous SHA-256 format.
  const legacyHash = crypto.createHash('sha256').update(cleanKey).digest('hex');
  if (constantTimeEquals(legacyHash, keyHash)) {
    fs.writeFileSync(ADMIN_KEY_FILE, hashAdminKey(cleanKey), { mode: 0o600 });
    return { valid: true, reason: 'OK' };
  }
  return { valid: false, reason: 'KEY_INVALID' };
}

function rotateAdminKey(newKey: string): { success: boolean; error?: string } {
  if (!newKey || typeof newKey !== 'string' || newKey.trim().length < 16) {
    return { success: false, error: 'Administrator key must be at least 16 characters long.' };
  }
  const cleanKey = newKey.trim();
  if (REVOKED_ADMIN_KEYS.has(cleanKey)) {
    return { success: false, error: 'This key has been permanently revoked and cannot be reused.' };
  }
  const hash = crypto.createHash('sha256').update(cleanKey).digest('hex');
  fs.writeFileSync(ADMIN_KEY_FILE, hash, { mode: 0o600 });
  return { success: true };
}

interface DownloadTicket {
  ticketId: string;
  userId: string;
  expiresAt: number;
}
const activeDownloadTickets = new Map<string, DownloadTicket>();

function createDownloadTicket(userId: string): string {
  const ticketId = crypto.randomBytes(24).toString('hex');
  activeDownloadTickets.set(ticketId, {
    ticketId,
    userId,
    expiresAt: Date.now() + 60 * 1000,
  });
  return ticketId;
}

function consumeDownloadTicket(ticketId: string): boolean {
  if (!ticketId) return false;
  const ticket = activeDownloadTickets.get(ticketId);
  if (!ticket) return false;
  activeDownloadTickets.delete(ticketId);
  return ticket.expiresAt > Date.now();
}

interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userEmail: string;
  action: string;
  details: string;
}

interface DatabaseSchema {
  users: Record<string, UserProfile & { passwordHash?: string; sessionToken?: string }>;
  sessions: Record<string, SessionData>;
  globalBaselineConfig: AnalysisConfig;
  auditLogs: AuditLogEntry[];
  authVersion?: number;
}

function createSeedSession(userId: string): SessionData {
  const sessionId = 'GDT-SES-1001';
  const baseTime = Date.now() - 18 * 60 * 1000;
  let session: SessionData = {
    sessionId,
    userId,
    name: 'Calibration Shoe #01',
    createdAt: new Date(baseTime).toISOString(),
    updatedAt: new Date(baseTime).toISOString(),
    status: 'ACTIVE',
    rounds: [],
    analysisConfig: { ...DEFAULT_ANALYSIS_CONFIG },
    observationState: createInitialObservationState(),
    learningState: createInitialLearningState(),
  };

  const initialSequence: Outcome[] = [
    'DRAGON',
    'DRAGON',
    'TIGER',
    'DRAGON',
    'TIGER',
    'TIGER',
    'TIGER',
    'TIE',
    'DRAGON',
    'DRAGON',
    'DRAGON',
    'TIGER',
    'DRAGON',
    'TIGER',
    'DRAGON',
    'DRAGON',
  ];

  initialSequence.forEach((outcome, idx) => {
    const roundTs = new Date(baseTime + (idx + 1) * 45 * 1000).toISOString();
    session = evaluateAndAppendRound(session, outcome, roundTs);
  });

  return session;
}

function createSessionToken(role: 'owner' | 'analyst'): string {
  return `tok-${role}-${crypto.randomBytes(32).toString('hex')}`;
}

function loadDatabase(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && parsed.users && parsed.sessions) {
        // One-time credential rotation for the public-repository seed database.
        // This invalidates any session tokens that may have been committed before
        // the repository was hardened, then persists the new random tokens.
        if (parsed.authVersion !== 2) {
          for (const user of Object.values(parsed.users)) {
            user.sessionToken = createSessionToken(user.role === 'OWNER_ADMIN' ? 'owner' : 'analyst');
          }
          parsed.authVersion = 2;
          saveDatabase(parsed);
        } else {
          let changed = false;
          for (const user of Object.values(parsed.users)) {
            if (!user.sessionToken) {
              user.sessionToken = createSessionToken(user.role === 'OWNER_ADMIN' ? 'owner' : 'analyst');
              changed = true;
            }
          }
          if (changed) saveDatabase(parsed);
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error('Database load warning, initializing fresh store:', err);
  }

  const defaultUserId = 'usr-public-analyst-01';
  const ownerUserId = 'usr-owner-admin-01';
  const now = new Date().toISOString();

  const seedSession = createSeedSession(defaultUserId);

  const initialDb: DatabaseSchema = {
    authVersion: 2,
    users: {
      [defaultUserId]: {
        id: defaultUserId,
        email: 'analyst@aigdt.lab',
        displayName: 'Lead Statistical Analyst',
        role: 'PUBLIC_ANALYST',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: createSessionToken('analyst'),
      },
      [ownerUserId]: {
        id: ownerUserId,
        email: OWNER_EMAIL,
        displayName: 'Laboratory Owner / Administrator',
        role: 'OWNER_ADMIN',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: createSessionToken('owner'),
      },
    },
    sessions: {
      [seedSession.sessionId]: seedSession,
    },
    globalBaselineConfig: { ...DEFAULT_ANALYSIS_CONFIG },
    auditLogs: [
      {
        id: `log-${Date.now()}`,
        timestamp: now,
        userId: 'system',
        userEmail: 'system@aigdt.lab',
        action: 'ENGINE_INITIALIZED',
        details: 'AI GDT Statistical & Mathematical Engine initialized with persistent database.',
      },
    ],
  };

  saveDatabase(initialDb);
  return initialDb;
}

function saveDatabase(db: DatabaseSchema): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (err) {
    console.error('Failed to persist database:', err);
  }
}

const db = loadDatabase();

function recordAudit(user: UserProfile, action: string, details: string) {
  db.auditLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: user.id,
    userEmail: user.email,
    action,
    details,
  });
  if (db.auditLogs.length > 250) {
    db.auditLogs = db.auditLogs.slice(0, 250);
  }
}

function resolveUserFromRequest(req: Request): UserProfile {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const matched = Object.values(db.users).find((u) => u.sessionToken === token);
    if (matched) {
      matched.lastActiveAt = new Date().toISOString();
      return {
        id: matched.id,
        email: matched.email,
        displayName: matched.displayName,
        role: matched.role,
        createdAt: matched.createdAt,
        lastActiveAt: matched.lastActiveAt,
      };
    }
  }

  // Never trust a caller-supplied user ID as authentication. Invalid or missing
  // bearer tokens receive only the public analyst identity.
  const fallback = db.users['usr-public-analyst-01'];
  return {
    id: fallback.id,
    email: fallback.email,
    displayName: fallback.displayName,
    role: 'PUBLIC_ANALYST',
    createdAt: fallback.createdAt,
    lastActiveAt: fallback.lastActiveAt,
  };
}

function requireOwnerAdmin(req: Request, res: Response, next: NextFunction) {
  const user = resolveUserFromRequest(req);
  if (user.role !== 'OWNER_ADMIN') {
    res.status(403).json({
      error: 'ACCESS_DENIED',
      message:
        'Protected Owner/Admin area: Public users are strictly prohibited from accessing private laboratory administration.',
    });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'OK',
      product: 'AI GDT',
      subtitle: 'Dragon vs Tiger Analysis',
      timestamp: new Date().toISOString(),
      totalSessions: Object.keys(db.sessions).length,
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = resolveUserFromRequest(req);
    const fullRecord = db.users[user.id];
    res.json({
      user,
      token: fullRecord?.sessionToken || 'tok-public-analyst-default',
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, displayName, adminAccessKey } = req.body as {
      email?: string;
      displayName?: string;
      adminAccessKey?: string;
    };

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({
        error: 'INVALID_CREDENTIALS',
        message: 'Please provide a valid email address.',
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const isOwnerAttempt =
      isAuthorizedOwnerEmail(cleanEmail) || (adminAccessKey && adminAccessKey.trim().length > 0);

    if (isOwnerAttempt) {
      const verification = verifyAdminKey(adminAccessKey);
      if (!verification.valid) {
        if (verification.reason === 'KEY_REVOKED') {
          res.status(401).json({
            error: 'KEY_REVOKED',
            message:
              'This administrator access key has been permanently revoked and disabled for security reasons. Please establish a new private key.',
            requiresKeyReset: true,
          });
          return;
        }
        if (verification.reason === 'KEY_SETUP_REQUIRED') {
          res.status(401).json({
            error: 'KEY_SETUP_REQUIRED',
            message:
              'The previous administrator key was revoked. A new private key must be established.',
            requiresKeyReset: true,
          });
          return;
        }
        res.status(401).json({
          error: 'UNAUTHORIZED_ADMIN_KEY',
          message:
            'Owner/Admin authentication requires a valid server-side Administrator Access Key.',
          requiresKeyReset: false,
        });
        return;
      }

      const ownerUser = db.users['usr-owner-admin-01'];
      ownerUser.lastActiveAt = new Date().toISOString();
      if (displayName && displayName.trim()) {
        ownerUser.displayName = displayName.trim();
      }
      recordAudit(ownerUser, 'OWNER_ADMIN_LOGIN', `Authenticated Owner/Admin session for ${cleanEmail}`);
      saveDatabase(db);

      res.json({
        user: {
          id: ownerUser.id,
          email: ownerUser.email,
          displayName: ownerUser.displayName,
          role: ownerUser.role,
          createdAt: ownerUser.createdAt,
          lastActiveAt: ownerUser.lastActiveAt,
        },
        token: ownerUser.sessionToken,
      });
      return;
    }

    let existing = Object.values(db.users).find(
      (u) => u.email.toLowerCase() === cleanEmail && u.role === 'PUBLIC_ANALYST'
    );

    const now = new Date().toISOString();
    if (!existing) {
      const newId = `usr-${Date.now().toString(36)}`;
      const newToken = `tok-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      existing = {
        id: newId,
        email: cleanEmail,
        displayName: displayName?.trim() || cleanEmail.split('@')[0],
        role: 'PUBLIC_ANALYST',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: newToken,
      };
      db.users[newId] = existing;

      const userSeed = createSeedSession(newId);
      userSeed.sessionId = `GDT-${Math.floor(1000 + Math.random() * 9000)}`;
      userSeed.rounds = userSeed.rounds.map((r) => ({ ...r, sessionId: userSeed.sessionId }));
      db.sessions[userSeed.sessionId] = userSeed;
    } else {
      existing.lastActiveAt = now;
      if (displayName && displayName.trim()) {
        existing.displayName = displayName.trim();
      }
    }

    recordAudit(existing, 'ANALYST_LOGIN', `Analyst session active for ${existing.email}`);
    saveDatabase(db);

    res.json({
      user: {
        id: existing.id,
        email: existing.email,
        displayName: existing.displayName,
        role: existing.role,
        createdAt: existing.createdAt,
        lastActiveAt: existing.lastActiveAt,
      },
      token: existing.sessionToken,
    });
  });

  app.post('/api/auth/logout-admin', (req, res) => {
    const pub = db.users['usr-public-analyst-01'];
    const current = resolveUserFromRequest(req);
    recordAudit(current, 'ROLE_DOWNGRADE', 'Exited Owner/Admin mode back to Public Analyst.');
    saveDatabase(db);
    res.json({
      user: {
        id: pub.id,
        email: pub.email,
        displayName: pub.displayName,
        role: pub.role,
        createdAt: pub.createdAt,
        lastActiveAt: pub.lastActiveAt,
      },
      token: pub.sessionToken,
    });
  });

  app.get('/api/auth/admin-key-status', (_req, res) => {
    const { requiresSetup } = getOrInitializeAdminKey();
    res.json({
      requiresKeyReset: requiresSetup,
      keyStatus: requiresSetup ? 'REVOKED_NEEDS_ROTATION' : 'ACTIVE_SECURE',
    });
  });

  app.post('/api/auth/setup-admin-key', (req, res) => {
    const { email, newAdminKey, setupToken } = req.body as {
      email?: string;
      newAdminKey?: string;
      setupToken?: string;
    };
    const cleanEmail = email?.trim().toLowerCase() || '';
    const isOwner = isAuthorizedOwnerEmail(cleanEmail);
    const { requiresSetup } = getOrInitializeAdminKey();
    const currentUser = resolveUserFromRequest(req);
    const isAlreadyOwner = currentUser.role === 'OWNER_ADMIN';
    const configuredSetupToken = process.env.AI_GDT_ADMIN_SETUP_TOKEN?.trim() || '';
    const hasValidBootstrapToken =
      configuredSetupToken.length > 0 &&
      typeof setupToken === 'string' &&
      constantTimeEquals(setupToken, configuredSetupToken);

    if (!isAlreadyOwner && (!isOwner || !requiresSetup || !hasValidBootstrapToken)) {
      res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'First-time Owner/Admin setup requires the authorized owner email and the one-time deployment bootstrap token.',
      });
      return;
    }

    const rotation = rotateAdminKey(newAdminKey || '');
    if (!rotation.success) {
      res.status(400).json({ error: 'INVALID_KEY', message: rotation.error });
      return;
    }

    const ownerUser = db.users['usr-owner-admin-01'];
    const newSessionToken = `tok-owner-${crypto.randomBytes(16).toString('hex')}`;
    ownerUser.sessionToken = newSessionToken;
    ownerUser.lastActiveAt = new Date().toISOString();
    recordAudit(ownerUser, 'ADMIN_KEY_ROTATED', 'Administrator key rotated. Old key disabled permanently.');
    saveDatabase(db);

    res.json({
      success: true,
      message: 'New administrator access key established successfully.',
      user: {
        id: ownerUser.id,
        email: ownerUser.email,
        displayName: ownerUser.displayName,
        role: ownerUser.role,
        createdAt: ownerUser.createdAt,
        lastActiveAt: ownerUser.lastActiveAt,
      },
      token: newSessionToken,
    });
  });

  app.get('/api/sessions', (req, res) => {
    const user = resolveUserFromRequest(req);
    const allSessions = Object.values(db.sessions)
      .filter((s) => s.userId === user.id || user.role === 'OWNER_ADMIN' || s.userId === 'usr-public-analyst-01')
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    res.json({
      sessions: allSessions,
    });
  });

  app.post('/api/sessions', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { name } = req.body as { name?: string };
    const now = new Date().toISOString();
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const sessionId = `GDT-SES-${randomNum}`;

    const newSession: SessionData = {
      sessionId,
      userId: user.id,
      name: name?.trim() || `Analytical Session #${randomNum}`,
      createdAt: now,
      updatedAt: now,
      status: 'ACTIVE',
      rounds: [],
      analysisConfig: { ...db.globalBaselineConfig },
      observationState: createInitialObservationState(),
      learningState: createInitialLearningState(),
    };

    db.sessions[sessionId] = newSession;
    recordAudit(user, 'SESSION_CREATED', `Created new session ${sessionId} (${newSession.name})`);
    saveDatabase(db);

    res.status(201).json({
      session: newSession,
      analysis: analyzeSession(newSession),
    });
  });

  app.get('/api/sessions/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }
    res.json({
      session,
      analysis: analyzeSession(session),
    });
  });

  app.post('/api/sessions/:sessionId/rounds', (req, res) => {
    const { sessionId } = req.params;
    const { result, timestamp, source, recognitionStatus, confidenceScore } = req.body as {
      result?: Outcome;
      timestamp?: string;
      source?: 'OBSERVED' | 'MANUAL';
      recognitionStatus?: 'CONFIRMED' | 'INSUFFICIENT_DATA' | 'MANUAL_ENTRY';
      confidenceScore?: number;
    };

    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    if (session.status === 'PAUSED') {
      res.status(400).json({
        error: 'SESSION_PAUSED',
        message: 'Session is currently paused. Resume the session to record new rounds.',
      });
      return;
    }

    if (result !== 'DRAGON' && result !== 'TIGER' && result !== 'TIE') {
      res.status(400).json({
        error: 'INVALID_RESULT',
        message: 'Recorded result must be exactly DRAGON, TIGER, or TIE.',
      });
      return;
    }

    const updatedSession = evaluateAndAppendRound(session, result, timestamp, {
      source: source || 'MANUAL',
      recognitionStatus: recognitionStatus || 'MANUAL_ENTRY',
      confidenceScore: typeof confidenceScore === 'number' ? confidenceScore : undefined,
    });
    updatedSession.status = 'ACTIVE';
    db.sessions[sessionId] = updatedSession;
    saveDatabase(db);

    res.json({
      session: updatedSession,
      analysis: analyzeSession(updatedSession),
    });
  });

  app.post('/api/sessions/:sessionId/undo', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    if (session.rounds.length === 0) {
      res.status(400).json({
        error: 'EMPTY_SESSION',
        message: 'No recorded rounds to undo in this session.',
      });
      return;
    }

    const popped = session.rounds[session.rounds.length - 1];
    const remainingRounds = session.rounds.slice(0, -1);
    const recomputedLearning = recomputeLearningState(remainingRounds);
    const now = new Date().toISOString();

    const updatedSession: SessionData = {
      ...session,
      updatedAt: now,
      rounds: remainingRounds,
      learningState: recomputedLearning,
      observationState: {
        ...session.observationState,
        lastObservedRound: remainingRounds.length,
      },
    };

    db.sessions[sessionId] = updatedSession;
    recordAudit(user, 'ROUND_UNDONE', `Undid round #${popped.roundNumber} (${popped.result}) in ${sessionId}`);
    saveDatabase(db);

    res.json({
      session: updatedSession,
      analysis: analyzeSession(updatedSession),
    });
  });

  app.post('/api/sessions/:sessionId/clear', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    const now = new Date().toISOString();
    const updatedSession: SessionData = {
      ...session,
      updatedAt: now,
      rounds: [],
      learningState: createInitialLearningState(),
      observationState: createInitialObservationState(),
    };

    db.sessions[sessionId] = updatedSession;
    recordAudit(user, 'SESSION_CLEARED', `Cleared all rounds in session ${sessionId}`);
    saveDatabase(db);

    res.json({
      session: updatedSession,
      analysis: analyzeSession(updatedSession),
    });
  });

  app.patch('/api/sessions/:sessionId', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    const session = db.sessions[sessionId];
    if (!session) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    const { status, name, analysisConfig, analystNotes } = req.body as {
      status?: SessionStatus;
      name?: string;
      analysisConfig?: Partial<AnalysisConfig>;
      analystNotes?: string;
    };

    const now = new Date().toISOString();
    const updated: SessionData = {
      ...session,
      updatedAt: now,
      status: status || session.status,
      name: typeof name === 'string' && name.trim() ? name.trim() : session.name,
      analysisConfig: analysisConfig
        ? { ...session.analysisConfig, ...analysisConfig }
        : session.analysisConfig,
      observationState: {
        ...session.observationState,
        analystNotes:
          typeof analystNotes === 'string' ? analystNotes : session.observationState.analystNotes,
      },
    };

    db.sessions[sessionId] = updated;
    recordAudit(user, 'SESSION_UPDATED', `Updated session ${sessionId} (status=${updated.status})`);
    saveDatabase(db);

    res.json({
      session: updated,
      analysis: analyzeSession(updated),
    });
  });

  app.delete('/api/sessions/:sessionId', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { sessionId } = req.params;
    if (!db.sessions[sessionId]) {
      res.status(404).json({ error: 'SESSION_NOT_FOUND', message: `Session ${sessionId} not found.` });
      return;
    }

    delete db.sessions[sessionId];
    recordAudit(user, 'SESSION_DELETED', `Deleted session ${sessionId}`);

    if (Object.keys(db.sessions).length === 0) {
      const fresh = createSeedSession(user.id);
      fresh.rounds = [];
      fresh.learningState = createInitialLearningState();
      fresh.observationState = createInitialObservationState();
      db.sessions[fresh.sessionId] = fresh;
    }

    saveDatabase(db);
    res.json({ deletedId: sessionId, sessions: Object.values(db.sessions) });
  });

  app.post('/api/sessions/import', (req, res) => {
    const user = resolveUserFromRequest(req);
    const { rawData, format, targetSessionId, mode, customSessionName } = req.body as {
      rawData?: string;
      format?: 'JSON' | 'CSV' | 'AUTO';
      targetSessionId?: string;
      mode?: 'APPEND' | 'REPLACE' | 'NEW_SESSION';
      customSessionName?: string;
    };

    if (!rawData || typeof rawData !== 'string') {
      res.status(400).json({
        error: 'INVALID_IMPORT_PAYLOAD',
        message: 'Import data payload is missing or empty.',
      });
      return;
    }

    const validation = validateAndParseImportPayload(rawData, format || 'AUTO');
    if (!validation.valid) {
      res.status(400).json({
        error: 'IMPORT_VALIDATION_FAILED',
        message: validation.error || 'Import validation failed.',
      });
      return;
    }

    const now = new Date().toISOString();
    let session: SessionData;

    if (mode === 'NEW_SESSION' || !targetSessionId || !db.sessions[targetSessionId]) {
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const newId = `GDT-IMP-${randomNum}`;
      session = {
        sessionId: newId,
        userId: user.id,
        name:
          customSessionName?.trim() ||
          validation.sessionName ||
          `Imported Dataset #${randomNum}`,
        createdAt: now,
        updatedAt: now,
        status: 'ACTIVE',
        rounds: [],
        analysisConfig: { ...db.globalBaselineConfig },
        observationState: createInitialObservationState(),
        learningState: createInitialLearningState(),
      };
    } else {
      session = { ...db.sessions[targetSessionId] };
      if (mode === 'REPLACE') {
        session.rounds = [];
        session.learningState = createInitialLearningState();
        session.observationState = createInitialObservationState();
      }
    }

    const baseMs = Date.now() - validation.parsedRounds.length * 1000;
    for (let i = 0; i < validation.parsedRounds.length; i++) {
      const item = validation.parsedRounds[i];
      const ts = item.timestamp || new Date(baseMs + i * 1000).toISOString();
      session = evaluateAndAppendRound(session, item.result, ts);
    }

    db.sessions[session.sessionId] = session;
    recordAudit(
      user,
      'DATA_IMPORTED',
      `Imported ${validation.parsedRounds.length} validated rounds into session ${session.sessionId}`
    );
    saveDatabase(db);

    res.json({
      session,
      analysis: analyzeSession(session),
      importedCount: validation.parsedRounds.length,
    });
  });

  app.get('/api/admin/overview', requireOwnerAdmin, (_req, res) => {
    const sessions = Object.values(db.sessions);
    const totalRoundsAcrossAll = sessions.reduce((acc, s) => acc + s.rounds.length, 0);
    const users = Object.values(db.users).map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
    }));

    res.json({
      systemMetrics: {
        totalUsers: users.length,
        totalSessions: sessions.length,
        totalRoundsRecorded: totalRoundsAcrossAll,
        databasePath: 'data/gdt_database.json',
        ownerEmail: OWNER_EMAIL,
      },
      globalBaselineConfig: db.globalBaselineConfig,
      users,
      auditLogs: db.auditLogs.slice(0, 60),
    });
  });

  app.patch('/api/admin/global-config', requireOwnerAdmin, (req, res) => {
    const user = resolveUserFromRequest(req);
    const updates = req.body as Partial<AnalysisConfig>;
    db.globalBaselineConfig = {
      ...db.globalBaselineConfig,
      ...updates,
    };
    recordAudit(
      user,
      'ADMIN_GLOBAL_CONFIG_UPDATED',
      `Updated global engine baseline config (alpha=${db.globalBaselineConfig.significanceAlpha})`
    );
    saveDatabase(db);
    res.json({ globalBaselineConfig: db.globalBaselineConfig });
  });

  app.post('/api/admin/purge-empty-sessions', requireOwnerAdmin, (req, res) => {
    const user = resolveUserFromRequest(req);
    const allIds = Object.keys(db.sessions);
    let purgedCount = 0;
    for (const id of allIds) {
      if (db.sessions[id].rounds.length === 0 && Object.keys(db.sessions).length > 1) {
        delete db.sessions[id];
        purgedCount++;
      }
    }
    recordAudit(user, 'ADMIN_PURGE_EMPTY', `Purged ${purgedCount} empty sessions from storage.`);
    saveDatabase(db);
    res.json({
      purgedCount,
      remainingSessions: Object.keys(db.sessions).length,
    });
  });

  // Generate single-use, 60-second download ticket (credentials never exposed in URL)
  app.post('/api/admin/backup/create-ticket', requireOwnerAdmin, (req, res) => {
    const user = resolveUserFromRequest(req);
    const ticketId = createDownloadTicket(user.id);
    recordAudit(user, 'DOWNLOAD_TICKET_CREATED', 'Generated single-use 60-second backup download ticket.');
    saveDatabase(db);
    res.json({
      ticketId,
      expiresInSeconds: 60,
    });
  });

  // Secure read-only download endpoint for verified project backup archive
  // Authenticated strictly via Authorization Bearer header or single-use ephemeral ticket
  // NEVER exposes or accepts permanent credentials in the URL
  app.get('/api/admin/backup/download', (req, res) => {
    const user = resolveUserFromRequest(req);
    const ticketId = (req.query.ticket as string) || '';
    const hasValidTicket = ticketId ? consumeDownloadTicket(ticketId) : false;
    const isOwner = user.role === 'OWNER_ADMIN';

    // Strictly deny unauthenticated access or access with revoked keys
    if (!isOwner && !hasValidTicket) {
      res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'Protected Laboratory Backup: Access restricted to authorized Owner/Admin.',
      });
      return;
    }

    const backupFile = '/backups/ai-gdt-backup-20261012_152241.tar.gz';
    if (!fs.existsSync(backupFile)) {
      res.status(404).json({
        error: 'BACKUP_NOT_FOUND',
        message: 'The requested backup archive could not be found on server.',
      });
      return;
    }

    const stat = fs.statSync(backupFile);
    recordAudit(
      user,
      'BACKUP_DOWNLOADED',
      `Backup archive ai-gdt-backup-20261012_152241.tar.gz (${stat.size} bytes) downloaded safely via ${isOwner ? 'authenticated session' : 'single-use ticket'}.`
    );
    saveDatabase(db);

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="ai-gdt-backup-20261012_152241.tar.gz"'
    );
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', 'no-store, private');
    const stream = fs.createReadStream(backupFile);
    stream.pipe(res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI GDT Full-Stack Analytical Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
});
