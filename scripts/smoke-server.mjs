import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { gunzipSync } from 'node:zlib';

const port = 3187;
const baseUrl = `http://127.0.0.1:${port}`;
const ciAdminKey = 'CI-Only-Temporary-Owner-Key-32Chars!';
const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-gdt-security-smoke-'));
const legacyOwnerToken = 'legacy-owner-token-for-migration-test';
const legacyAnalystToken = 'legacy-analyst-token-for-migration-test';
fs.writeFileSync(path.join(testDataDir, 'gdt_database.json'), JSON.stringify({
  users: {
    'usr-public-analyst-01': {
      id: 'usr-public-analyst-01',
      email: 'analyst@aigdt.lab',
      displayName: 'Legacy Analyst',
      role: 'PUBLIC_ANALYST',
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      sessionToken: legacyAnalystToken
    },
    'usr-owner-admin-01': {
      id: 'usr-owner-admin-01',
      email: 'owner@aigdt.test',
      displayName: 'Legacy Owner',
      role: 'OWNER_ADMIN',
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      sessionToken: legacyOwnerToken
    }
  },
  sessions: {},
  globalBaselineConfig: {},
  auditLogs: []
}), { mode: 0o600 });
const child = spawn(
  process.execPath,
  ['node_modules/tsx/dist/cli.mjs', 'server.ts'],
  {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      AI_GDT_OWNER_EMAIL: 'owner@aigdt.test',
      AI_GDT_ADMIN_ACCESS_KEY: ciAdminKey,
      AI_GDT_ADMIN_SETUP_TOKEN: '',
      AI_GDT_DATA_DIR: testDataDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }
);

let output = '';
child.stdout.on('data', (chunk) => { output += chunk.toString(); });
child.stderr.on('data', (chunk) => { output += chunk.toString(); });

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited before becoming healthy:\n${output}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Server did not become healthy in 30 seconds:\n${output}`);
}

async function jsonRequest(path, { token, method = 'GET', body, headers = {} } = {}) {
  const requestHeaders = { ...headers };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

try {
  await waitForServer();

  const healthSecurityResponse = await jsonRequest('/api/health');
  assert.equal(healthSecurityResponse.status, 200);
  assert.equal(healthSecurityResponse.headers.get('x-powered-by'), null);
  assert.equal(healthSecurityResponse.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthSecurityResponse.headers.get('x-frame-options'), 'DENY');
  assert.equal(healthSecurityResponse.headers.get('referrer-policy'), 'no-referrer');
  assert.match(healthSecurityResponse.headers.get('cache-control') || '', /no-store/);

  // The first startup must invalidate bearer tokens from the legacy committed database.
  const legacyAnalystAccess = await jsonRequest('/api/sessions', { token: legacyAnalystToken });
  assert.equal(legacyAnalystAccess.status, 401);
  const legacyOwnerAccess = await jsonRequest('/api/admin/overview', { token: legacyOwnerToken });
  assert.equal(legacyOwnerAccess.status, 401);

  const migratedDatabase = JSON.parse(fs.readFileSync(path.join(testDataDir, 'gdt_database.json'), 'utf8'));
  assert.equal(migratedDatabase.authVersion, 4);
  assert.ok(Object.values(migratedDatabase.users).every((user) =>
    !('sessionToken' in user) &&
    typeof user.sessionTokenHash === 'string' &&
    user.sessionTokenHash.length === 64 &&
    Number.isFinite(user.sessionTokenIssuedAt)
  ));

  const firstGuestResponse = await jsonRequest('/api/auth/me');
  assert.equal(firstGuestResponse.status, 200);
  assert.match(firstGuestResponse.headers.get('cache-control') || '', /no-store/);
  const firstGuest = await firstGuestResponse.json();
  assert.ok(firstGuest.token);
  assert.ok(firstGuest.user.id);

  const guestRecord = JSON.parse(fs.readFileSync(path.join(testDataDir, 'gdt_database.json'), 'utf8'))
    .users[firstGuest.user.id];
  assert.equal(guestRecord.sessionToken, undefined);
  assert.equal(
    guestRecord.sessionTokenHash,
    crypto.createHash('sha256').update(firstGuest.token, 'utf8').digest('hex')
  );

  const authenticatedMeResponse = await jsonRequest('/api/auth/me', { token: firstGuest.token });
  assert.equal(authenticatedMeResponse.status, 200);
  const authenticatedMe = await authenticatedMeResponse.json();
  assert.equal(authenticatedMe.token, undefined);
  assert.equal(authenticatedMe.user.id, firstGuest.user.id);

  const createResponse = await jsonRequest('/api/sessions', {
    token: firstGuest.token,
    method: 'POST',
    body: { name: 'Security Smoke Test Session' },
  });
  assert.equal(createResponse.status, 201);
  const created = await createResponse.json();
  const sessionId = created.session.sessionId;
  assert.ok(sessionId);

  const ownSessionResponse = await jsonRequest(`/api/sessions/${sessionId}`, {
    token: firstGuest.token,
  });
  assert.equal(ownSessionResponse.status, 200);

  const learningPatchRes = await jsonRequest(`/api/sessions/${sessionId}`, {
    token: firstGuest.token,
    method: 'PATCH',
    body: {
      learningModeConfig: {
        isEnabled: true,
        minimumDurationMinutes: 5, // Must clamp to 30m minimum
        suppressSuggestions: false,
      },
    },
  });
  assert.equal(learningPatchRes.status, 200);
  const patchedSession = (await learningPatchRes.json()).session;
  assert.equal(patchedSession.learningModeConfig.isEnabled, true);
  assert.equal(patchedSession.learningModeConfig.minimumDurationMinutes, 30);

  const secondGuestResponse = await jsonRequest('/api/auth/me');
  assert.equal(secondGuestResponse.status, 200);
  const secondGuest = await secondGuestResponse.json();
  assert.notEqual(firstGuest.user.id, secondGuest.user.id);

  const crossAccountRead = await jsonRequest(`/api/sessions/${sessionId}`, {
    token: secondGuest.token,
  });
  assert.equal(crossAccountRead.status, 404);

  const spoofedIdentityRead = await jsonRequest(`/api/sessions/${sessionId}`, {
    token: secondGuest.token,
    headers: { 'x-gdt-user-id': firstGuest.user.id },
  });
  assert.equal(spoofedIdentityRead.status, 404);

  const crossAccountWrite = await jsonRequest(`/api/sessions/${sessionId}/rounds`, {
    token: secondGuest.token,
    method: 'POST',
    body: { result: 'DRAGON' },
  });
  assert.equal(crossAccountWrite.status, 404);

  const unauthenticatedWorkspace = await jsonRequest('/api/sessions');
  assert.equal(unauthenticatedWorkspace.status, 401);

  const firstOwnerSetupWithoutBootstrap = await jsonRequest('/api/auth/setup-admin-key', {
    method: 'POST',
    body: {
      email: process.env.AI_GDT_OWNER_EMAIL || 'mrianchi@gmail.com',
      newAdminKey: 'ThisIsOnlyATestKeyAndMustNotBeSaved',
    },
  });
  assert.equal(firstOwnerSetupWithoutBootstrap.status, 403);

  const guestAdminDenied = await jsonRequest('/api/admin/overview', { token: firstGuest.token });
  assert.equal(guestAdminDenied.status, 403);

  const guestConfigDenied = await jsonRequest('/api/admin/global-config', {
    token: firstGuest.token,
    method: 'PATCH',
    body: { simulationHorizon: 12 },
  });
  assert.equal(guestConfigDenied.status, 403);

  const guestClearDenied = await jsonRequest(`/api/admin/sessions/${sessionId}/clear`, {
    token: firstGuest.token,
    method: 'POST',
    body: {},
  });
  assert.equal(guestClearDenied.status, 403);

  const guestDeleteDenied = await jsonRequest(`/api/admin/sessions/${sessionId}`, {
    token: firstGuest.token,
    method: 'DELETE',
  });
  assert.equal(guestDeleteDenied.status, 403);

  const ownerLoginResponse = await jsonRequest('/api/auth/login', {
    method: 'POST',
    body: {
      email: 'owner@aigdt.test',
      displayName: 'CI Owner',
      adminAccessKey: ciAdminKey,
    },
  });
  assert.equal(ownerLoginResponse.status, 200);
  const ownerLogin = await ownerLoginResponse.json();
  assert.equal(ownerLogin.user.role, 'OWNER_ADMIN');

  const adminOverview = await jsonRequest('/api/admin/overview', { token: ownerLogin.token });
  assert.equal(adminOverview.status, 200);
  const overviewPayload = await adminOverview.json();
  assert.ok(Array.isArray(overviewPayload.sessionsSummary));
  assert.ok(overviewPayload.backupSummary && typeof overviewPayload.backupSummary.totalSessions === 'number');

  const configUpdate = await jsonRequest('/api/admin/global-config', {
    token: ownerLogin.token,
    method: 'PATCH',
    body: { simulationHorizon: 12, enableAdaptiveLearning: false },
  });
  assert.equal(configUpdate.status, 200);
  const updatedConfig = await configUpdate.json();
  assert.equal(updatedConfig.globalBaselineConfig.simulationHorizon, 12);

  const adminClearSession = await jsonRequest(`/api/admin/sessions/${sessionId}/clear`, {
    token: ownerLogin.token,
    method: 'POST',
    body: {},
  });
  assert.equal(adminClearSession.status, 200);

  const extraSessionRes = await jsonRequest('/api/sessions', {
    token: ownerLogin.token,
    method: 'POST',
    body: { name: 'CI Temp Admin Session' },
  });
  assert.equal(extraSessionRes.status, 201);
  const extraSessionId = (await extraSessionRes.json()).session.sessionId;

  const adminDeleteSession = await jsonRequest(`/api/admin/sessions/${extraSessionId}`, {
    token: ownerLogin.token,
    method: 'DELETE',
  });
  assert.equal(adminDeleteSession.status, 200);

  const ticketResponse = await jsonRequest('/api/admin/backup/create-ticket', {
    token: ownerLogin.token,
    method: 'POST',
    body: {},
  });
  assert.equal(ticketResponse.status, 200);
  const ticket = await ticketResponse.json();

  const backupResponse = await jsonRequest(
    `/api/admin/backup/download?ticket=${encodeURIComponent(ticket.ticketId)}`,
    { token: ownerLogin.token }
  );
  assert.equal(backupResponse.status, 200);
  assert.match(backupResponse.headers.get('content-disposition') || '', /ai-gdt-backup-.*\x2ejson\x2egz/);
  const compressed = Buffer.from(await backupResponse.arrayBuffer());
  const backupText = gunzipSync(compressed).toString('utf8');
  const backup = JSON.parse(backupText);
  assert.ok(Object.values(backup.database.users).every((user) =>
    !('sessionToken' in user) && !('sessionTokenHash' in user) &&
    !('sessionTokenIssuedAt' in user) && !('passwordHash' in user)
  ));
  assert.equal(backupText.includes(ciAdminKey), false);

  process.stdout.write('AI GDT server smoke tests passed: guest isolation, session ownership, authentication, owner RBAC, and credential-free backup.\n');
} catch (error) {
  process.stderr.write(`AI GDT server smoke tests failed: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.stderr.write(output);
  process.exitCode = 1;
} finally {
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once('exit', resolve);
    setTimeout(resolve, 3000);
  });
  fs.rmSync(testDataDir, { recursive: true, force: true });
}
