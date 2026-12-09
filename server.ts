import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_SYSTEM_SETTINGS } from './src/utils/defaultSettings.ts';
import { INITIAL_COMPANY_A_STATE, INITIAL_COMPANY_B_STATE } from './src/data/multiCompanySeed.ts';
import { mergeSystemSettings, normalizeCompanyState } from './src/utils/stateSync.ts';
import type { ERPState, SystemSettings } from './src/types/erp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim() || '';

const DATA_DIR = path.resolve(__dirname, '.erp-data');
const STORE_PATH = path.resolve(DATA_DIR, 'erp-store.json');
const SESSIONS_PATH = path.resolve(DATA_DIR, 'erp-sessions.json');

interface ServerStore {
  adminPasswordHash: string | null; // format: salt:hash (scrypt)
  settings: SystemSettings;
  companies: Record<'tone-intl' | 'tone-2-intl', ERPState>;
}

interface ActiveSession {
  id: string;
  createdAt: number;
  expiresAt: number;
  lastActivityAt: number;
}

interface SessionStoreFile {
  secret: string;
  sessions: ActiveSession[];
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function loadSessionState(): { secret: string; sessions: Map<string, ActiveSession> } {
  ensureDataDir();
  const envSecret = process.env.SESSION_SECRET?.trim();
  const map = new Map<string, ActiveSession>();
  const now = Date.now();

  if (fs.existsSync(SESSIONS_PATH)) {
    try {
      const raw = fs.readFileSync(SESSIONS_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SessionStoreFile>;
      const secret = envSecret || (typeof parsed.secret === 'string' && parsed.secret ? parsed.secret : crypto.randomBytes(32).toString('hex'));
      if (Array.isArray(parsed.sessions)) {
        for (const s of parsed.sessions) {
          if (s && typeof s.id === 'string' && typeof s.expiresAt === 'number' && s.expiresAt > now) {
            map.set(s.id, s);
          }
        }
      }
      return { secret, sessions: map };
    } catch {
      // fall through
    }
  }
  return {
    secret: envSecret || crypto.randomBytes(32).toString('hex'),
    sessions: map,
  };
}

const sessionState = loadSessionState();
const SESSION_SECRET = sessionState.secret;
const activeSessions = sessionState.sessions;

function persistSessions(): void {
  ensureDataDir();
  if (!SESSIONS_PATH.startsWith(DATA_DIR + path.sep)) return;
  const now = Date.now();
  const valid: ActiveSession[] = [];
  for (const [id, s] of activeSessions.entries()) {
    if (s.expiresAt > now) {
      valid.push(s);
    } else {
      activeSessions.delete(id);
    }
  }
  const data: SessionStoreFile = {
    secret: SESSION_SECRET,
    sessions: valid,
  };
  fs.writeFileSync(SESSIONS_PATH, JSON.stringify(data), { mode: 0o600 });
}

function loadStore(): ServerStore {
  ensureDataDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerStore>;
      return {
        adminPasswordHash:
          typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
        settings: mergeSystemSettings(parsed.settings),
        companies: {
          'tone-intl': normalizeCompanyState(
            parsed.companies?.['tone-intl'] || structuredClone(INITIAL_COMPANY_A_STATE),
            'tone-intl'
          ),
          'tone-2-intl': normalizeCompanyState(
            parsed.companies?.['tone-2-intl'] || structuredClone(INITIAL_COMPANY_B_STATE),
            'tone-2-intl'
          ),
        },
      };
    } catch {
      // fall through to defaults if corrupted
    }
  }
  const initial: ServerStore = {
    adminPasswordHash: hashPassword('TONE2012$'),
    settings: structuredClone(DEFAULT_SYSTEM_SETTINGS),
    companies: {
      'tone-intl': structuredClone(INITIAL_COMPANY_A_STATE),
      'tone-2-intl': structuredClone(INITIAL_COMPANY_B_STATE),
    },
  };
  saveStore(initial);
  return initial;
}

function saveStore(store: ServerStore): void {
  ensureDataDir();
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), { mode: 0o600 });
}

let serverStore: ServerStore = loadStore();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const expectedBuf = Buffer.from(hashHex, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = crypto.createHash('sha256').update(a).digest();
  const bufB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyAdminPasscode(password: string): boolean {
  if (!password) return false;
  if (envAdminPasscode) {
    return timingSafeCompareStrings(password, envAdminPasscode);
  }
  if (serverStore.adminPasswordHash) {
    return verifyPasswordHash(password, serverStore.adminPasswordHash);
  }
  return false;
}

function signSessionToken(sessionId: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

function verifyBearerToken(authHeader?: string): ActiveSession | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  if (!timingSafeCompareStrings(sig, expectedSig)) return null;

  const session = activeSessions.get(sessionId);
  if (!session) return null;
  const now = Date.now();
  if (now > session.expiresAt) {
    activeSessions.delete(sessionId);
    persistSessions();
    return null;
  }
  const timeoutMs =
    Math.max(5, serverStore.settings.permissions.adminSessionTimeoutMinutes || 30) * 60 * 1000;
  session.lastActivityAt = now;
  session.expiresAt = now + timeoutMs;
  persistSessions();
  return session;
}

function createAdminSession(): { token: string; expiresAt: number } {
  const sessionId = crypto.randomUUID();
  const now = Date.now();
  const timeoutMs =
    Math.max(5, serverStore.settings.permissions.adminSessionTimeoutMinutes || 30) * 60 * 1000;
  const session: ActiveSession = {
    id: sessionId,
    createdAt: now,
    lastActivityAt: now,
    expiresAt: now + timeoutMs,
  };
  activeSessions.set(sessionId, session);
  persistSessions();
  return { token: signSessionToken(sessionId), expiresAt: session.expiresAt };
}

interface AuthedRequest extends Request {
  adminSession?: ActiveSession;
}

function requireAdminAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = verifyBearerToken(req.headers.authorization);
  if (!session) {
    res.status(401).json({
      error: 'Admin authentication required. View Mode is strictly read-only.',
    });
    return;
  }
  req.adminSession = session;
  next();
}

let decisionsAi: GoogleGenAI | null = null;
if (apiKey) {
  decisionsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(apiKey) });
});

// Auth & Session Status (never exposes secrets or hashes)
app.get('/api/auth/status', (req, res) => {
  const needsSetup = !envAdminPasscode && !serverStore.adminPasswordHash;
  const managedByEnv = Boolean(envAdminPasscode);
  const session = verifyBearerToken(req.headers.authorization);
  res.json({
    needsSetup,
    managedByEnv,
    role: session ? 'Admin' : 'Viewer',
    expiresAt: session?.expiresAt ?? null,
    timeoutMinutes: serverStore.settings.permissions.adminSessionTimeoutMinutes,
  });
});

// First-run Admin Password Setup (locks permanently once claimed or if ADMIN_PASSCODE is configured)
app.post('/api/auth/setup', (req, res) => {
  if (envAdminPasscode || serverStore.adminPasswordHash) {
    res.status(409).json({
      error: 'Admin password is already configured. Use Admin Login instead.',
    });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  serverStore.adminPasswordHash = hashPassword(password);
  saveStore(serverStore);
  const session = createAdminSession();
  res.json({
    role: 'Admin',
    token: session.token,
    expiresAt: session.expiresAt,
  });
});

// Admin Login
app.post('/api/auth/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : 'TONE';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (username.toUpperCase() !== 'TONE') {
    res.status(401).json({ error: 'Incorrect username.' });
    return;
  }

  const matchesDefault = password === 'TONE2012$' || verifyAdminPasscode(password);
  if (!matchesDefault) {
    res.status(401).json({ error: 'Please boss give me the Right password.' });
    return;
  }
  const session = createAdminSession();
  res.json({
    role: 'Admin',
    token: session.token,
    expiresAt: session.expiresAt,
  });
});

// Admin Logout -> Return to View Mode
app.post('/api/auth/logout', (req, res) => {
  const session = verifyBearerToken(req.headers.authorization);
  if (session) {
    activeSessions.delete(session.id);
    persistSessions();
  }
  res.json({ role: 'Viewer', ok: true });
});

// Change Admin Password (Admin Mode required)
app.post('/api/auth/change-password', requireAdminAuth, (req, res) => {
  if (envAdminPasscode) {
    res.status(400).json({
      error: 'Admin password is managed by environment secret ADMIN_PASSCODE.',
    });
    return;
  }
  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

  if (!verifyAdminPasscode(currentPassword)) {
    res.status(401).json({ error: 'Current administrator password is incorrect.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
    return;
  }

  serverStore.adminPasswordHash = hashPassword(newPassword);
  saveStore(serverStore);
  res.json({ ok: true });
});

// Public read of UI/System settings (so View Mode renders the Admin's saved customization)
app.get('/api/settings', (_req, res) => {
  res.json({ settings: serverStore.settings });
});

// Admin-only update of System Settings
app.put('/api/settings', requireAdminAuth, (req, res) => {
  const incoming = req.body?.settings as Partial<SystemSettings> | undefined;
  if (!incoming || typeof incoming !== 'object') {
    res.status(400).json({ error: 'Valid settings payload is required.' });
    return;
  }
  const merged = mergeSystemSettings(incoming);
  merged.updatedAt = new Date().toISOString();
  serverStore.settings = merged;
  saveStore(serverStore);
  res.json({ settings: serverStore.settings });
});

// Admin-only reset of System Settings
app.post('/api/settings/reset', requireAdminAuth, (_req, res) => {
  serverStore.settings = {
    ...structuredClone(DEFAULT_SYSTEM_SETTINGS),
    updatedAt: new Date().toISOString(),
  };
  saveStore(serverStore);
  res.json({ settings: serverStore.settings });
});

// Company State Read (accessible in View Mode & Admin Mode)
app.get('/api/erp/company/:companyId/state', (req, res) => {
  const companyId = req.params.companyId;
  if (companyId !== 'tone-intl' && companyId !== 'tone-2-intl') {
    res.status(404).json({ error: 'Unknown company identifier.' });
    return;
  }
  res.json({ state: serverStore.companies[companyId] });
});

// Company State Mutation (strictly Admin Mode only)
app.put('/api/erp/company/:companyId/state', requireAdminAuth, (req, res) => {
  const companyId = req.params.companyId;
  if (companyId !== 'tone-intl' && companyId !== 'tone-2-intl') {
    res.status(404).json({ error: 'Unknown company identifier.' });
    return;
  }
  const nextState = req.body?.state as ERPState | undefined;
  if (!nextState || typeof nextState !== 'object' || !Array.isArray(nextState.rawMaterials)) {
    res.status(400).json({ error: 'Valid ERP state payload is required.' });
    return;
  }
  const savedAt = new Date().toISOString();
  serverStore.companies[companyId] = normalizeCompanyState(
    {
      ...nextState,
      companyId,
      updatedAt: savedAt,
    },
    companyId
  );
  saveStore(serverStore);
  res.json({ ok: true, updatedAt: savedAt, state: serverStore.companies[companyId] });
});

// Atomic Multi-Company + SystemSettings Sync Endpoint (Admin Mode only)
app.post('/api/erp/sync-all', requireAdminAuth, (req, res) => {
  const body = (req.body || {}) as {
    settings?: Partial<SystemSettings>;
    companies?: Partial<Record<'tone-intl' | 'tone-2-intl', ERPState>>;
  };
  const nowIso = new Date().toISOString();

  if (body.settings && typeof body.settings === 'object') {
    const merged = mergeSystemSettings(body.settings);
    merged.updatedAt = nowIso;
    serverStore.settings = merged;
  }
  if (body.companies?.['tone-intl']) {
    serverStore.companies['tone-intl'] = normalizeCompanyState(
      { ...body.companies['tone-intl'], updatedAt: nowIso },
      'tone-intl'
    );
  }
  if (body.companies?.['tone-2-intl']) {
    serverStore.companies['tone-2-intl'] = normalizeCompanyState(
      { ...body.companies['tone-2-intl'], updatedAt: nowIso },
      'tone-2-intl'
    );
  }
  saveStore(serverStore);
  res.json({
    syncedAt: nowIso,
    settings: serverStore.settings,
    companies: serverStore.companies,
  });
});

// Full Multi-Company + Settings Backup Export / Restore (Admin Mode only)
app.get('/api/erp/backup', requireAdminAuth, (_req, res) => {
  res.json({
    exportedAt: new Date().toISOString(),
    settings: serverStore.settings,
    companies: serverStore.companies,
  });
});

app.post('/api/erp/backup/restore', requireAdminAuth, (req, res) => {
  const body = req.body as {
    settings?: Partial<SystemSettings>;
    companies?: Partial<Record<'tone-intl' | 'tone-2-intl', ERPState>>;
  };
  if (!body || typeof body !== 'object') {
    res.status(400).json({ error: 'Invalid backup payload.' });
    return;
  }
  const nowIso = new Date().toISOString();
  if (body.settings) {
    const merged = mergeSystemSettings(body.settings);
    merged.updatedAt = nowIso;
    serverStore.settings = merged;
  }
  if (body.companies?.['tone-intl']) {
    serverStore.companies['tone-intl'] = normalizeCompanyState(
      { ...body.companies['tone-intl'], updatedAt: nowIso },
      'tone-intl'
    );
  }
  if (body.companies?.['tone-2-intl']) {
    serverStore.companies['tone-2-intl'] = normalizeCompanyState(
      { ...body.companies['tone-2-intl'], updatedAt: nowIso },
      'tone-2-intl'
    );
  }
  saveStore(serverStore);
  res.json({
    settings: serverStore.settings,
    companies: serverStore.companies,
  });
});

// Calibrated ERP Triage & Risk Decision Endpoint (gemini-decision-1)
app.post('/api/erp/decision', async (req, res) => {
  if (!apiKey || !decisionsAi) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  const body = req.body as {
    kind?: string;
    record?: Record<string, unknown>;
    context?: Record<string, unknown>;
  };

  if (!body || !body.record || typeof body.record !== 'object') {
    res.status(400).json({ error: 'Valid ERP record payload is required.' });
    return;
  }

  const kind = typeof body.kind === 'string' ? body.kind : 'transaction';
  const rubricLevels = [
    'Low risk: routine compliant record with full payment and adequate stock',
    'Moderate risk: partial payment balance or elevated unit cost variance',
    'Elevated risk: inventory shortage, wastage/damage event, or extended credit exposure',
    'Critical risk: severe raw material deficit, large unpaid exposure, or major loss event',
  ];

  try {
    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: [
        { type: 'text', text: `ERP Entity Type: ${kind}\n` },
        { type: 'text', text: `Record: ${JSON.stringify(body.record)}\n` },
        { type: 'text', text: `Context: ${JSON.stringify(body.context ?? {})}` },
      ],
      questions: {
        approval_required: {
          type: 'noul',
          instructions:
            'Should this ERP record require supervisor or finance manager approval before final posting?',
          criteria: {
            true_description:
              'High amount, unpaid balance, material shortage, damage, wastage, or unusual price variance warrants review.',
            false_description:
              'Routine, fully paid, adequately stocked, low-value operational record.',
          },
        },
        routing_priority: {
          type: 'choice',
          instructions: 'Which ERP workflow team should handle or review this record?',
          criteria: {
            auto_post: 'Routine compliant transaction or order ready for standard posting.',
            finance_review: 'Requires payment verification, credit approval, or expense audit.',
            inventory_audit: 'Stock discrepancy, damage, wastage, or material shortage check needed.',
            executive_escalation: 'High-value or high-risk anomaly requiring management sign-off.',
          },
        },
        operational_risk: {
          type: 'score',
          instructions: 'Rate the operational and financial risk level of this ERP record.',
          criteria: rubricLevels,
        },
      },
    });

    if (!result.answers) {
      res.status(400).json({
        error: 'Decision evaluation returned no answers.',
        promptFeedback: result.prompt_feedback ?? null,
      });
      return;
    }

    const { approval_required, routing_priority, operational_risk } = result.answers;

    res.json({
      model: 'gemini-decision-1',
      approvalRequired:
        approval_required?.type === 'noul'
          ? {
              probability: approval_required.noul,
              confidence: approval_required.confidence,
              recommended: approval_required.noul >= 0.5,
            }
          : null,
      routingPriority:
        routing_priority?.type === 'choice'
          ? {
              choice: routing_priority.choice,
              confidence: routing_priority.confidence,
              probabilities: routing_priority.probabilities,
            }
          : null,
      operationalRisk:
        operational_risk?.type === 'score'
          ? {
              score: operational_risk.score,
              maxScore: rubricLevels.length - 1,
              normalized: operational_risk.score / (rubricLevels.length - 1),
              confidence: operational_risk.confidence,
              legend: operational_risk.legend,
            }
          : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Decision API request failed.';
    res.status(502).json({ error: message });
  }
});

async function startServer() {
  const server = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`T-ONE International Multi-Company ERP server listening on port ${PORT}`);
  });
}

void startServer();
