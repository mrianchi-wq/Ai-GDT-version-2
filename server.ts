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
const OWNER_EMAILS = new Set<string>([OWNER_EMAIL, 'mrianchi@gmail.com'].filter(Boolean));
const COMPROMISED_OWNER_SESSION_TOKENS = new Set([
  'tok-owner-admin-verified',
  'tok-owner-b60eb3bc4867032643b681de969061ae',
]);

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
    const hash = crypto.createHash('sha256').update(envKey).digest('hex');
    try {
      fs.writeFileSync(ADMIN_KEY_FILE, hash, { mode: 0o600 });
    } catch {
      // ignore
    }
    return { keyHash: hash, requiresSetup: false };
  }

  return { keyHash: '', requiresSetup: true };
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
  if (keyHash.startsWith('scrypt:')) {
    const parts = keyHash.split(':');
    const salt = parts[1] || '';
    const expected = parts[2] || '';
    const actual = crypto.scryptSync(cleanKey, salt, 64).toString('hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    const actualBuffer = Buffer.from(actual, 'hex');
    if (expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
      return { valid: true, reason: 'OK' };
    }
  } else {
    // Legacy SHA-256 hashes remain verifiable during migration.
    const inputHash = crypto.createHash('sha256').update(cleanKey).digest('hex');
    const expectedBuffer = Buffer.from(keyHash, 'hex');
    const actualBuffer = Buffer.from(inputHash, 'hex');
    if (expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
      return { valid: true, reason: 'OK' };
    }
  }
  return { valid: false, reason: 'KEY_INVALID' };
}

function rotateAdminKey(newKey: string): { success: boolean; error?: string } {
  if (!newKey || typeof newKey !== 'string' || newKey.trim().length < 12 || newKey.length > 256) {
    return { success: false, error: 'Master Owner password must be between 12 and 256 characters.' };
  }
  const cleanKey = newKey.trim();
  if (REVOKED_ADMIN_KEYS.has(cleanKey)) {
    return { success: false, error: 'This password has been permanently revoked and cannot be reused.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(cleanKey, salt, 64).toString('hex');
  const hash = ['scrypt', salt, derived].join(':');
  fs.writeFileSync(ADMIN_KEY_FILE, hash, { mode: 0o600 });
  return { success: true };
}
// Email-only owner recovery. Secrets and challenges remain server-side.
const OWNER_RECOVERY_TTL_MS = 10 * 60 * 1000;
const OWNER_RESET_TTL_MS = 5 * 60 * 1000;
const OWNER_RECOVERY_COOLDOWN_MS = 60 * 1000;
const OWNER_RECOVERY_MAX_ATTEMPTS = 5;
const OWNER_RECOVERY_RATE = new Map<string, { count: number; resetAt: number }>();
const ownerRecoveryChallenges = new Map<string, {
  email: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}>();
const ownerResetTickets = new Map<string, { email: string; expiresAt: number }>();

function allowRecoveryAttempt(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const current = OWNER_RECOVERY_RATE.get(key);
  if (!current || current.resetAt <= now) {
    OWNER_RECOVERY_RATE.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= max) return false;
  current.count += 1;
  return true;
}

function recoveryCodeDigest(challengeId: string, code: string): string {
  const secret = process.env.AI_GDT_RECOVERY_SECRET || '';
  return crypto.createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex');
}

async function sendOwnerRecoveryEmail(email: string, code: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.AI_GDT_FROM_EMAIL?.trim();
  if (!apiKey || !from || (process.env.AI_GDT_RECOVERY_SECRET || '').trim().length < 32) {
    throw new Error('Owner recovery email is not configured.');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'AI GDT Master Owner recovery code',
      text: `Your AI GDT Master Owner recovery code is ${code}. It expires in 10 minutes and can be used once. If you did not request this, ignore this email.`,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('Owner recovery email delivery failed:', response.status, detail.slice(0, 300));
    throw new Error('Recovery email delivery failed.');
  }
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

function loadDatabase(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && parsed.users && parsed.sessions) {
        let migrated = false;
        const owner = parsed.users['usr-owner-admin-01'];
        if (owner) {
          if (!owner.sessionToken || COMPROMISED_OWNER_SESSION_TOKENS.has(owner.sessionToken)) {
            owner.sessionToken = 'tok-owner-' + crypto.randomBytes(32).toString('hex');
            migrated = true;
          }
          if (owner.email !== OWNER_EMAIL) {
            owner.email = OWNER_EMAIL;
            migrated = true;
          }
        }
        if (migrated) saveDatabase(parsed);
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
    users: {
      [defaultUserId]: {
        id: defaultUserId,
        email: 'analyst@aigdt.lab',
        displayName: 'Lead Statistical Analyst',
        role: 'PUBLIC_ANALYST',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: 'tok-public-analyst-default',
      },
      [ownerUserId]: {
        id: ownerUserId,
        email: OWNER_EMAIL,
        displayName: 'Laboratory Owner / Administrator',
        role: 'OWNER_ADMIN',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: 'tok-owner-' + crypto.randomBytes(32).toString('hex'),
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

  // Never trust a client-supplied user ID as proof of identity.
  // Requests without a recognized bearer token receive only the limited public fallback identity.
  const def = db.users['usr-public-analyst-01'];
  return {
    id: def.id,
    email: def.email,
    displayName: def.displayName,
    role: def.role,
    createdAt: def.createdAt,
    lastActiveAt: def.lastActiveAt,
  };
}

function canAccessSession(req: Request, session: SessionData): boolean {
  const user = resolveUserFromRequest(req);
  return user.role === 'OWNER_ADMIN' || session.userId === user.id;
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
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cache-Control', 'no-store');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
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
    const loginIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!allowRecoveryAttempt(`login:${loginIp}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'LOGIN_RATE_LIMITED', message: 'Too many sign-in attempts. Wait 15 minutes and try again.' });
      return;
    }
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

  app.post('/api/auth/owner-recovery/request', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!allowRecoveryAttempt(`ip:${ip}`, 5, 60 * 60 * 1000)) {
      res.status(429).json({ error: 'RECOVERY_RATE_LIMITED', message: 'Too many recovery requests. Try again later.' });
      return;
    }
    // Do not disclose whether an address is registered or authorized.
    const genericMessage = 'If this is the registered Master Owner email, a recovery code will be sent shortly.';
    const configured = Boolean(
      process.env.RESEND_API_KEY?.trim() &&
      process.env.AI_GDT_FROM_EMAIL?.trim() &&
      (process.env.AI_GDT_RECOVERY_SECRET || '').trim().length >= 32
    );
    if (!configured) {
      res.status(503).json({ error: 'RECOVERY_UNAVAILABLE', message: 'Owner email recovery is not configured on the server yet.' });
      return;
    }
    if (!email || !isAuthorizedOwnerEmail(email)) {
      res.json({ success: true, message: genericMessage });
      return;
    }
    const emailKey = `email:${crypto.createHash('sha256').update(email).digest('hex')}`;
    if (!allowRecoveryAttempt(emailKey, 3, 60 * 60 * 1000)) {
      res.json({ success: true, message: genericMessage });
      return;
    }
    const existing = [...ownerRecoveryChallenges.entries()].find(([, challenge]) => challenge.email === email);
    if (existing && existing[1].lastSentAt + OWNER_RECOVERY_COOLDOWN_MS > Date.now()) {
      res.json({ success: true, message: genericMessage });
      return;
    }
    const challengeId = crypto.randomBytes(24).toString('hex');
    const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
    try {
      await sendOwnerRecoveryEmail(email, code);
      for (const [id, challenge] of ownerRecoveryChallenges.entries()) {
        if (challenge.email === email || challenge.expiresAt <= Date.now()) ownerRecoveryChallenges.delete(id);
      }
      ownerRecoveryChallenges.set(challengeId, {
        email,
        codeHash: recoveryCodeDigest(challengeId, code),
        expiresAt: Date.now() + OWNER_RECOVERY_TTL_MS,
        attempts: 0,
        lastSentAt: Date.now(),
      });
      res.json({ success: true, message: genericMessage, challengeId, expiresInSeconds: OWNER_RECOVERY_TTL_MS / 1000 });
    } catch {
      res.status(503).json({ error: 'RECOVERY_DELIVERY_FAILED', message: 'The recovery email could not be delivered. Please try again later.' });
    }
  });

  app.post('/api/auth/owner-recovery/verify', (req, res) => {
    const { challengeId, code } = req.body as { challengeId?: string; code?: string };
    if (!allowRecoveryAttempt(`verify-ip:${req.ip || 'unknown'}`, 12, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'RECOVERY_RATE_LIMITED', message: 'Too many verification attempts. Try again later.' });
      return;
    }
    const challenge = typeof challengeId === 'string' ? ownerRecoveryChallenges.get(challengeId) : undefined;
    if (!challenge || challenge.expiresAt <= Date.now() || challenge.attempts >= OWNER_RECOVERY_MAX_ATTEMPTS) {
      if (challengeId) ownerRecoveryChallenges.delete(challengeId);
      res.status(400).json({ error: 'INVALID_RECOVERY_CODE', message: 'The recovery code is invalid or expired. Request a new code.' });
      return;
    }
    challenge.attempts += 1;
    const candidate = typeof code === 'string' && /^\d{6}$/.test(code) ? recoveryCodeDigest(challengeId!, code) : '';
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(candidate, 'hex');
    const valid = actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    if (!valid) {
      if (challenge.attempts >= OWNER_RECOVERY_MAX_ATTEMPTS) ownerRecoveryChallenges.delete(challengeId!);
      res.status(400).json({ error: 'INVALID_RECOVERY_CODE', message: 'The recovery code is invalid or expired. Request a new code.' });
      return;
    }
    ownerRecoveryChallenges.delete(challengeId!);
    const resetToken = crypto.randomBytes(32).toString('hex');
    ownerResetTickets.set(crypto.createHash('sha256').update(resetToken).digest('hex'), {
      email: challenge.email,
      expiresAt: Date.now() + OWNER_RESET_TTL_MS,
    });
    res.json({ success: true, resetToken, expiresInSeconds: OWNER_RESET_TTL_MS / 1000 });
  });

  app.post('/api/auth/owner-recovery/reset', (req, res) => {
    const { resetToken, newAdminKey } = req.body as { resetToken?: string; newAdminKey?: string };
    if (typeof resetToken !== 'string' || typeof newAdminKey !== 'string' || newAdminKey.length < 12 || newAdminKey.length > 256) {
      res.status(400).json({ error: 'INVALID_RESET', message: 'Choose a new owner password with at least 12 characters.' });
      return;
    }
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    const ticket = ownerResetTickets.get(tokenHash);
    ownerResetTickets.delete(tokenHash);
    if (!ticket || ticket.expiresAt <= Date.now() || !isAuthorizedOwnerEmail(ticket.email)) {
      res.status(400).json({ error: 'INVALID_RESET', message: 'The recovery session is invalid or expired. Start again.' });
      return;
    }
    const rotation = rotateAdminKey(newAdminKey);
    if (!rotation.success) {
      res.status(400).json({ error: 'INVALID_KEY', message: rotation.error || 'Unable to update owner password.' });
      return;
    }
    const ownerUser = db.users['usr-owner-admin-01'];
    ownerUser.sessionToken = `tok-owner-${crypto.randomBytes(32).toString('hex')}`;
    ownerUser.lastActiveAt = new Date().toISOString();
    recordAudit(ownerUser, 'OWNER_PASSWORD_RECOVERED', 'Master Owner password reset after registered email verification; prior owner sessions revoked.');
    saveDatabase(db);
    // Invalidate every outstanding recovery challenge and reset ticket.
    ownerRecoveryChallenges.clear();
    ownerResetTickets.clear();
    res.json({
      success: true,
      message: 'Master Owner password updated. Sign in using your new password.',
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
  });

  app.post('/api/auth/setup-admin-key', (req, res) => {
    const { email, newAdminKey } = req.body as { email?: string; newAdminKey?: string };
    const cleanEmail = email?.trim().toLowerCase() || '';
    const isOwner = isAuthorizedOwnerEmail(cleanEmail);
    const { requiresSetup } = getOrInitializeAdminKey();
    const currentUser = resolveUserFromRequest(req);
    const isAlreadyOwner = currentUser.role === 'OWNER_ADMIN';

    if (!isAlreadyOwner) {
      res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'An authenticated Master Owner session is required. Use registered-email recovery if the owner password is unavailable.',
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
      .filter((s) => s.userId === user.id || user.role === 'OWNER_ADMIN')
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
    if (!canAccessSession(req, session)) {
      res.status(403).json({ error: 'SESSION_ACCESS_DENIED', message: 'You do not have access to this session.' });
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

    if (!canAccessSession(req, session)) {
      res.status(403).json({ error: 'SESSION_ACCESS_DENIED', message: 'You do not have access to this session.' });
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

    if (!canAccessSession(req, session)) {
      res.status(403).json({ error: 'SESSION_ACCESS_DENIED', message: 'You do not have access to this session.' });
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

    if (!canAccessSession(req, session)) {
      res.status(403).json({ error: 'SESSION_ACCESS_DENIED', message: 'You do not have access to this session.' });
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

    if (!canAccessSession(req, session)) {
      res.status(403).json({ error: 'SESSION_ACCESS_DENIED', message: 'You do not have access to this session.' });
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

    if (!canAccessSession(req, db.sessions[sessionId])) {
      res.status(403).json({ error: 'SESSION_ACCESS_DENIED', message: 'You do not have access to this session.' });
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
      if (!canAccessSession(req, db.sessions[targetSessionId])) {
        res.status(403).json({ error: 'SESSION_ACCESS_DENIED', message: 'You do not have access to the target session.' });
        return;
      }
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
)) {
    const [, salt, expected] = keyHash.split('
}

function rotateAdminKey(newKey: string): { success: boolean; error?: string } {
  if (!newKey || typeof newKey !== 'string' || newKey.trim().length < 8) {
    return { success: false, error: 'Administrator key must be at least 8 characters long.' };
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

function loadDatabase(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && parsed.users && parsed.sessions) {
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
    users: {
      [defaultUserId]: {
        id: defaultUserId,
        email: 'analyst@aigdt.lab',
        displayName: 'Lead Statistical Analyst',
        role: 'PUBLIC_ANALYST',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: 'tok-public-analyst-default',
      },
      [ownerUserId]: {
        id: ownerUserId,
        email: OWNER_EMAIL,
        displayName: 'Laboratory Owner / Administrator',
        role: 'OWNER_ADMIN',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: 'tok-owner-admin-verified',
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
  const userIdHeader = req.headers['x-gdt-user-id'] as string | undefined;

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

  if (userIdHeader && db.users[userIdHeader]) {
    const u = db.users[userIdHeader];
    if (u.role === 'OWNER_ADMIN') {
      const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (token !== u.sessionToken) {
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
    }
    return {
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
    };
  }

  const def = db.users['usr-public-analyst-01'];
  return {
    id: def.id,
    email: def.email,
    displayName: def.displayName,
    role: def.role,
    createdAt: def.createdAt,
    lastActiveAt: def.lastActiveAt,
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
    const { email, newAdminKey } = req.body as { email?: string; newAdminKey?: string };
    const cleanEmail = email?.trim().toLowerCase() || '';
    const isOwner = isAuthorizedOwnerEmail(cleanEmail);
    const { requiresSetup } = getOrInitializeAdminKey();
    const currentUser = resolveUserFromRequest(req);
    const isAlreadyOwner = currentUser.role === 'OWNER_ADMIN';

    if (!isAlreadyOwner && (!isOwner || !requiresSetup)) {
      res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'Only the authorized owner can establish or rotate the administrator access key.',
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
);
    const actual = crypto.scryptSync(cleanKey, salt, 64).toString('hex');
    const expectedBuffer = Buffer.from(expected || '', 'hex');
    const actualBuffer = Buffer.from(actual, 'hex');
    if (expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
      return { valid: true, reason: 'OK' };
    }
  } else {
    const expectedBuffer = Buffer.from(keyHash, 'hex');
    const actualBuffer = Buffer.from(inputHash, 'hex');
    if (expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
      return { valid: true, reason: 'OK' };
    }
  }
  return { valid: false, reason: 'KEY_INVALID' };
}

function rotateAdminKey(newKey: string): { success: boolean; error?: string } {
  if (!newKey || typeof newKey !== 'string' || newKey.trim().length < 8) {
    return { success: false, error: 'Administrator key must be at least 8 characters long.' };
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

function loadDatabase(): DatabaseSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && parsed.users && parsed.sessions) {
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
    users: {
      [defaultUserId]: {
        id: defaultUserId,
        email: 'analyst@aigdt.lab',
        displayName: 'Lead Statistical Analyst',
        role: 'PUBLIC_ANALYST',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: 'tok-public-analyst-default',
      },
      [ownerUserId]: {
        id: ownerUserId,
        email: OWNER_EMAIL,
        displayName: 'Laboratory Owner / Administrator',
        role: 'OWNER_ADMIN',
        createdAt: now,
        lastActiveAt: now,
        sessionToken: 'tok-owner-admin-verified',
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
  const userIdHeader = req.headers['x-gdt-user-id'] as string | undefined;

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

  if (userIdHeader && db.users[userIdHeader]) {
    const u = db.users[userIdHeader];
    if (u.role === 'OWNER_ADMIN') {
      const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (token !== u.sessionToken) {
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
    }
    return {
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
    };
  }

  const def = db.users['usr-public-analyst-01'];
  return {
    id: def.id,
    email: def.email,
    displayName: def.displayName,
    role: def.role,
    createdAt: def.createdAt,
    lastActiveAt: def.lastActiveAt,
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
    const { email, newAdminKey } = req.body as { email?: string; newAdminKey?: string };
    const cleanEmail = email?.trim().toLowerCase() || '';
    const isOwner = isAuthorizedOwnerEmail(cleanEmail);
    const { requiresSetup } = getOrInitializeAdminKey();
    const currentUser = resolveUserFromRequest(req);
    const isAlreadyOwner = currentUser.role === 'OWNER_ADMIN';

    if (!isAlreadyOwner && (!isOwner || !requiresSetup)) {
      res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'Only the authorized owner can establish or rotate the administrator access key.',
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
