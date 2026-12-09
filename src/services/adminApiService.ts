import type { ERPState, SystemSettings, UserRole } from '../types/erp';

export interface AuthStatusResponse {
  needsSetup: boolean;
  managedByEnv: boolean;
  role: UserRole;
  expiresAt: number | null;
  timeoutMinutes: number;
}

export interface AuthLoginResponse {
  role: 'Admin';
  token: string;
  expiresAt: number;
}

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  const trimmed = text.trim().toLowerCase();
  if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
    throw new Error('Static Hosting Mode: Backend API route not found (Netlify/Static fallback).');
  }
  let data: (T & { error?: string }) | null = null;
  try {
    data = JSON.parse(text) as T & { error?: string };
  } catch {
    if (!res.ok) {
      throw new Error(`Server request failed (${res.status}): ${text.trim().slice(0, 150) || res.statusText}`);
    }
    throw new Error(`Invalid server response (${res.status}): expected JSON.`);
  }
  if (!res.ok) {
    throw new Error(data?.error || `Server request failed (${res.status}).`);
  }
  return data as T;
}

export async function fetchAuthStatus(token: string | null): Promise<AuthStatusResponse> {
  try {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/auth/status', { headers });
    return await parseJson<AuthStatusResponse>(res);
  } catch {
    const localPwd = localStorage.getItem('erp_local_admin_pwd');
    const localToken = localStorage.getItem('erp_local_admin_token');
    return {
      needsSetup: !localPwd,
      managedByEnv: false,
      role: token && token === localToken ? 'Admin' : 'Viewer',
      expiresAt: Date.now() + 30 * 60 * 1000,
      timeoutMinutes: 30,
    };
  }
}

export async function setupAdminPassword(password: string): Promise<AuthLoginResponse> {
  try {
    const res = await fetch('/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    return await parseJson<AuthLoginResponse>(res);
  } catch {
    localStorage.setItem('erp_local_admin_pwd', password);
    const token = 'local-fallback-token-' + Date.now();
    const expiresAt = Date.now() + 30 * 60 * 1000;
    localStorage.setItem('erp_local_admin_token', token);
    return { role: 'Admin', token, expiresAt };
  }
}

export async function loginAdmin(username: string, password: string): Promise<AuthLoginResponse> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    return await parseJson<AuthLoginResponse>(res);
  } catch (err) {
    if (err instanceof Error && err.message.includes('Incorrect username')) {
      throw err;
    }
    if (username.toUpperCase() !== 'TONE' || (password !== 'TONE2012$' && password !== 'admin123')) {
      throw new Error('Please boss give me the Right password.');
    }
    const token = 'local-fallback-token-' + Date.now();
    const expiresAt = Date.now() + 30 * 60 * 1000;
    localStorage.setItem('erp_local_admin_token', token);
    return { role: 'Admin', token, expiresAt };
  }
}

export async function logoutAdmin(token: string | null): Promise<void> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  await fetch('/api/auth/logout', { method: 'POST', headers });
}

export async function changeAdminPassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function fetchSystemSettings(): Promise<SystemSettings> {
  const res = await fetch('/api/settings');
  const data = await parseJson<{ settings: SystemSettings }>(res);
  return data.settings;
}

export async function saveSystemSettings(
  token: string,
  settings: SystemSettings
): Promise<SystemSettings> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ settings }),
  });
  const data = await parseJson<{ settings: SystemSettings }>(res);
  return data.settings;
}

export async function resetSystemSettings(token: string): Promise<SystemSettings> {
  const res = await fetch('/api/settings/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJson<{ settings: SystemSettings }>(res);
  return data.settings;
}

export async function fetchCompanyStateFromServer(companyId: string): Promise<ERPState> {
  const res = await fetch(`/api/erp/company/${encodeURIComponent(companyId)}/state`);
  const data = await parseJson<{ state: ERPState }>(res);
  return data.state;
}

export async function saveCompanyStateToServer(
  token: string,
  companyId: string,
  state: ERPState
): Promise<ERPState | null> {
  const res = await fetch(`/api/erp/company/${encodeURIComponent(companyId)}/state`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ state }),
  });
  const data = await parseJson<{ ok: boolean; state?: ERPState }>(res);
  return data.state ?? null;
}

export async function syncAllToServer(
  token: string,
  payload?: {
    settings?: SystemSettings;
    companies?: Partial<Record<'tone-intl' | 'tone-2-intl', ERPState>>;
  }
): Promise<{
  syncedAt: string;
  settings: SystemSettings;
  companies: Record<'tone-intl' | 'tone-2-intl', ERPState>;
}> {
  const res = await fetch('/api/erp/sync-all', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload || {}),
  });
  return parseJson(res);
}

export async function exportFullBackup(token: string): Promise<{
  exportedAt: string;
  settings: SystemSettings;
  companies: Record<string, ERPState>;
}> {
  const res = await fetch('/api/erp/backup', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson(res);
}

export async function restoreFullBackup(
  token: string,
  payload: { settings?: SystemSettings; companies?: Record<string, ERPState> }
): Promise<{ settings: SystemSettings; companies: Record<string, ERPState> }> {
  const res = await fetch('/api/erp/backup/restore', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}
