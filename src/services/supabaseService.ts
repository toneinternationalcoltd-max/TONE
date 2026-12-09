import { createClient } from '@supabase/supabase-js';
import type { ERPState, SystemSettings } from '../types/erp';
import {
  isStateMatchingCompany,
  mergeSystemSettings,
  normalizeCompanyState,
} from '../utils/stateSync';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://yoovybyergxcgciitrch.supabase.co';
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_ji2bStckZ5H6mT65a2D_IQ_xsVxmGpv';

export const SETTINGS_ROW_KEY = '__system_settings__';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});

export type SupabaseTableStatus = 'unknown' | 'connected' | 'missing_table' | 'error';

let cachedTableStatus: SupabaseTableStatus = 'unknown';
let cachedLastError = '';
let cachedLastSyncedAt = '';

function isMissingTableError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('pgrst205') ||
    lower.includes('could not find the table') ||
    lower.includes('42p01') ||
    lower.includes('does not exist')
  );
}

export function getSupabaseStatus(): {
  status: SupabaseTableStatus;
  error: string;
  lastSyncedAt: string;
} {
  return {
    status: cachedTableStatus,
    error: cachedLastError,
    lastSyncedAt: cachedLastSyncedAt,
  };
}

export async function verifySupabaseConnection(): Promise<{
  connected: boolean;
  status: SupabaseTableStatus;
  error?: string;
}> {
  try {
    const { error } = await supabase
      .from('erp_workspaces')
      .select('company_id')
      .limit(1);

    if (error) {
      if (isMissingTableError(error.message)) {
        cachedTableStatus = 'missing_table';
        cachedLastError = 'Table public.erp_workspaces not created in Supabase SQL Editor yet.';
      } else {
        cachedTableStatus = 'error';
        cachedLastError = error.message;
      }
      return {
        connected: false,
        status: cachedTableStatus,
        error: cachedLastError,
      };
    }

    cachedTableStatus = 'connected';
    cachedLastError = '';
    return { connected: true, status: 'connected' };
  } catch (err) {
    cachedTableStatus = 'error';
    cachedLastError = err instanceof Error ? err.message : 'Unable to reach Supabase.';
    return { connected: false, status: 'error', error: cachedLastError };
  }
}

export async function syncWorkspaceToSupabase(
  companyId: string,
  state: ERPState,
  options?: { forceRetry?: boolean }
): Promise<boolean> {
  if (!isStateMatchingCompany(state, companyId)) {
    return false;
  }
  if (cachedTableStatus === 'missing_table' && !options?.forceRetry) {
    return false;
  }

  try {
    const nowIso = new Date().toISOString();
    const payload = normalizeCompanyState({ ...state, updatedAt: state.updatedAt || nowIso }, companyId);
    const { error } = await supabase.from('erp_workspaces').upsert(
      {
        company_id: companyId,
        state_data: payload,
        updated_at: nowIso,
      },
      { onConflict: 'company_id' }
    );

    if (error) {
      if (isMissingTableError(error.message)) {
        cachedTableStatus = 'missing_table';
        cachedLastError = 'Table public.erp_workspaces not created in Supabase SQL Editor yet.';
      } else {
        cachedTableStatus = 'error';
        cachedLastError = error.message;
      }
      return false;
    }
    cachedTableStatus = 'connected';
    cachedLastError = '';
    cachedLastSyncedAt = nowIso;
    return true;
  } catch (err) {
    cachedTableStatus = 'error';
    cachedLastError = err instanceof Error ? err.message : 'Supabase sync failed.';
    return false;
  }
}

export async function loadWorkspaceFromSupabase(
  companyId: string,
  options?: { forceRetry?: boolean }
): Promise<ERPState | null> {
  if (cachedTableStatus === 'missing_table' && !options?.forceRetry) {
    return null;
  }
  try {
    const { data, error } = await supabase
      .from('erp_workspaces')
      .select('state_data, updated_at')
      .eq('company_id', companyId)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error.message)) {
        cachedTableStatus = 'missing_table';
        cachedLastError = 'Table public.erp_workspaces not created in Supabase SQL Editor yet.';
      } else {
        cachedTableStatus = 'error';
        cachedLastError = error.message;
      }
      return null;
    }

    cachedTableStatus = 'connected';
    cachedLastError = '';
    if (!data?.state_data) return null;

    const loaded = data.state_data as ERPState;
    if (!isStateMatchingCompany(loaded, companyId)) return null;
    return normalizeCompanyState(
      {
        ...loaded,
        updatedAt:
          loaded.updatedAt || (typeof data.updated_at === 'string' ? data.updated_at : undefined),
      },
      companyId
    );
  } catch {
    return null;
  }
}

export async function syncSettingsToSupabase(
  settings: SystemSettings,
  options?: { forceRetry?: boolean }
): Promise<boolean> {
  if (cachedTableStatus === 'missing_table' && !options?.forceRetry) {
    return false;
  }
  try {
    const nowIso = new Date().toISOString();
    const normalized = mergeSystemSettings({
      ...settings,
      updatedAt: settings.updatedAt || nowIso,
    });
    const { error } = await supabase.from('erp_workspaces').upsert(
      {
        company_id: SETTINGS_ROW_KEY,
        state_data: normalized,
        updated_at: nowIso,
      },
      { onConflict: 'company_id' }
    );

    if (error) {
      if (isMissingTableError(error.message)) {
        cachedTableStatus = 'missing_table';
        cachedLastError = 'Table public.erp_workspaces not created in Supabase SQL Editor yet.';
      } else {
        cachedTableStatus = 'error';
        cachedLastError = error.message;
      }
      return false;
    }
    cachedTableStatus = 'connected';
    cachedLastError = '';
    cachedLastSyncedAt = nowIso;
    return true;
  } catch (err) {
    cachedTableStatus = 'error';
    cachedLastError = err instanceof Error ? err.message : 'Supabase settings sync failed.';
    return false;
  }
}

export async function loadSettingsFromSupabase(
  options?: { forceRetry?: boolean }
): Promise<SystemSettings | null> {
  if (cachedTableStatus === 'missing_table' && !options?.forceRetry) {
    return null;
  }
  try {
    const { data, error } = await supabase
      .from('erp_workspaces')
      .select('state_data, updated_at')
      .eq('company_id', SETTINGS_ROW_KEY)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error.message)) {
        cachedTableStatus = 'missing_table';
        cachedLastError = 'Table public.erp_workspaces not created in Supabase SQL Editor yet.';
      } else {
        cachedTableStatus = 'error';
        cachedLastError = error.message;
      }
      return null;
    }

    cachedTableStatus = 'connected';
    cachedLastError = '';
    if (!data?.state_data || typeof data.state_data !== 'object') return null;

    const rawSettings = data.state_data as Partial<SystemSettings>;
    return mergeSystemSettings({
      ...rawSettings,
      updatedAt:
        rawSettings.updatedAt ||
        (typeof data.updated_at === 'string' ? data.updated_at : undefined),
    });
  } catch {
    return null;
  }
}

export async function syncAllToSupabase(
  settings: SystemSettings,
  companies: Record<string, ERPState>
): Promise<{
  connected: boolean;
  status: SupabaseTableStatus;
  syncedRows: number;
  error?: string;
}> {
  const check = await verifySupabaseConnection();
  if (!check.connected) {
    return {
      connected: false,
      status: check.status,
      syncedRows: 0,
      error: check.error,
    };
  }

  let syncedRows = 0;
  if (await syncSettingsToSupabase(settings, { forceRetry: true })) {
    syncedRows += 1;
  }
  for (const companyId of ['tone-intl', 'tone-2-intl'] as const) {
    const compState = companies[companyId];
    if (compState && (await syncWorkspaceToSupabase(companyId, compState, { forceRetry: true }))) {
      syncedRows += 1;
    }
  }
  return {
    connected: true,
    status: 'connected',
    syncedRows,
  };
}
