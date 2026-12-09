import type { ERPState, SystemSettings } from '../types/erp.ts';
import { DEFAULT_SYSTEM_SETTINGS } from './defaultSettings.ts';

export const SUPABASE_IDEMPOTENT_SQL = `-- Run in Supabase SQL Editor (safe to re-run without policy errors)
CREATE TABLE IF NOT EXISTS public.erp_workspaces (
  company_id TEXT PRIMARY KEY,
  state_data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.erp_workspaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public access to erp_workspaces" ON public.erp_workspaces;

CREATE POLICY "Allow public access to erp_workspaces"
  ON public.erp_workspaces
  FOR ALL
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.erp_workspaces TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';`;

export function mergeSystemSettings(partial?: Partial<SystemSettings> | null): SystemSettings {
  if (!partial || typeof partial !== 'object') {
    return structuredClone(DEFAULT_SYSTEM_SETTINGS);
  }
  const incomingMarketing = partial.general?.marketingPersonnel;
  return {
    general: {
      ...DEFAULT_SYSTEM_SETTINGS.general,
      ...(partial.general || {}),
      marketingPersonnel: Array.isArray(incomingMarketing)
        ? incomingMarketing.map((m) => String(m))
        : [...DEFAULT_SYSTEM_SETTINGS.general.marketingPersonnel],
    },
    appearance: {
      ...DEFAULT_SYSTEM_SETTINGS.appearance,
      ...(partial.appearance || {}),
    },
    navigation: {
      ...DEFAULT_SYSTEM_SETTINGS.navigation,
      ...(partial.navigation || {}),
      visibleModules: {
        ...DEFAULT_SYSTEM_SETTINGS.navigation.visibleModules,
        ...(partial.navigation?.visibleModules || {}),
      },
    },
    dashboard: {
      ...DEFAULT_SYSTEM_SETTINGS.dashboard,
      ...(partial.dashboard || {}),
    },
    dataDisplay: {
      ...DEFAULT_SYSTEM_SETTINGS.dataDisplay,
      ...(partial.dataDisplay || {}),
    },
    notifications: {
      ...DEFAULT_SYSTEM_SETTINGS.notifications,
      ...(partial.notifications || {}),
    },
    permissions: {
      ...DEFAULT_SYSTEM_SETTINGS.permissions,
      ...(partial.permissions || {}),
    },
    ...(typeof partial.updatedAt === 'string' ? { updatedAt: partial.updatedAt } : {}),
  };
}

export function stripSettingsTimestamp(settings: SystemSettings): Omit<SystemSettings, 'updatedAt'> {
  const { updatedAt: _ignored, ...rest } = settings;
  return rest;
}

export function areSettingsEquivalent(a: SystemSettings, b: SystemSettings): boolean {
  return JSON.stringify(stripSettingsTimestamp(a)) === JSON.stringify(stripSettingsTimestamp(b));
}

export function isStateMatchingCompany(
  state: ERPState | null | undefined,
  companyId: string
): boolean {
  if (!state || typeof state !== 'object') return false;
  if (state.companyId && state.companyId !== companyId) return false;
  return Array.isArray(state.rawMaterials) && Array.isArray(state.products);
}

export function normalizeCompanyState(state: ERPState, companyId: string): ERPState {
  return {
    ...state,
    companyId,
    rawMaterials: Array.isArray(state.rawMaterials) ? state.rawMaterials : [],
    products: Array.isArray(state.products) ? state.products : [],
    boms: Array.isArray(state.boms) ? state.boms : [],
    productionOrders: Array.isArray(state.productionOrders) ? state.productionOrders : [],
    transactions: Array.isArray(state.transactions) ? state.transactions : [],
    expenses: Array.isArray(state.expenses) ? state.expenses : [],
    customLowStockAlerts: Array.isArray(state.customLowStockAlerts)
      ? state.customLowStockAlerts
      : [],
    warehouses: Array.isArray(state.warehouses) ? state.warehouses : [],
    rawMaterialCategories: Array.isArray(state.rawMaterialCategories)
      ? state.rawMaterialCategories
      : [],
    productCategories:
      state.productCategories && typeof state.productCategories === 'object'
        ? state.productCategories
        : {},
  };
}

function parseEpochMs(iso?: string): number {
  if (!iso || typeof iso !== 'string') return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function pickFresherCompanyState(
  serverState: ERPState | null,
  remoteState: ERPState | null,
  companyId: string
): ERPState | null {
  const validServer = isStateMatchingCompany(serverState, companyId)
    ? normalizeCompanyState(serverState as ERPState, companyId)
    : null;
  const validRemote = isStateMatchingCompany(remoteState, companyId)
    ? normalizeCompanyState(remoteState as ERPState, companyId)
    : null;

  if (!validServer && !validRemote) return null;
  if (!validRemote) return validServer;
  if (!validServer) return validRemote;

  const serverTime = parseEpochMs(validServer.updatedAt);
  const remoteTime = parseEpochMs(validRemote.updatedAt);
  if (remoteTime > serverTime) {
    return validRemote;
  }
  return validServer;
}

export function pickFresherSettings(
  serverSettings: SystemSettings | null,
  remoteSettings: SystemSettings | null
): SystemSettings {
  if (!serverSettings && !remoteSettings) {
    return structuredClone(DEFAULT_SYSTEM_SETTINGS);
  }
  if (!remoteSettings) return mergeSystemSettings(serverSettings);
  if (!serverSettings) return mergeSystemSettings(remoteSettings);

  const serverTime = parseEpochMs(serverSettings.updatedAt);
  const remoteTime = parseEpochMs(remoteSettings.updatedAt);
  if (remoteTime > serverTime) {
    return mergeSystemSettings(remoteSettings);
  }
  return mergeSystemSettings(serverSettings);
}
