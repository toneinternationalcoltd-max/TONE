import React, { useState } from 'react';
import {
  Bell,
  Check,
  CloudUpload,
  Copy,
  DatabaseBackup,
  Download,
  Eye,
  LayoutGrid,
  Lock,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  ColorPaletteId,
  ERPState,
  FontFamilyPreset,
  FontSizePreset,
  IconStyleMode,
  Language,
  NavigationTab,
  NavLayoutMode,
  SidebarStyleMode,
  SystemSettings,
} from '../types/erp';
import {
  COLOR_PALETTES,
  DEFAULT_MARKETING_PERSONNEL,
  DEFAULT_SYSTEM_SETTINGS,
  FONT_PRESETS,
} from '../utils/defaultSettings';
import { areSettingsEquivalent, SUPABASE_IDEMPOTENT_SQL } from '../utils/stateSync';
import {
  changeAdminPassword,
  exportFullBackup,
  restoreFullBackup,
} from '../services/adminApiService';
import { verifySupabaseConnection } from '../services/supabaseService';
import { ConfirmDialog } from './ConfirmDialog';

type AdminSection =
  | 'general'
  | 'marketing'
  | 'theme'
  | 'glass'
  | 'navigation'
  | 'dashboard'
  | 'display'
  | 'security'
  | 'backup';

export interface SyncAllResult {
  syncedAt: string;
  supabaseConnected: boolean;
  supabaseStatus: string;
  supabaseError?: string;
  firestoreSynced: boolean;
}

interface AdminPanelProps {
  savedSettings: SystemSettings;
  draftSettings: SystemSettings;
  isPreviewActive: boolean;
  isAutoSaving?: boolean;
  adminToken: string | null;
  managedByEnv: boolean;
  sessionExpiresAt: number | null;
  activeCompanyName: string;
  googleUserEmail?: string | null;
  onDraftChange: (next: SystemSettings) => void;
  onTogglePreview: (active: boolean) => void;
  onSave: (next: SystemSettings) => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onCancelDraft: () => void;
  onLogout: () => void;
  onSyncAllDatabases?: () => Promise<SyncAllResult>;
  onRestoreBackupData: (companies: Record<string, ERPState>, settings?: SystemSettings) => void;
  onResetActiveCompany: () => void;
  onClearActiveCompany: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  initialSection?: AdminSection;
}

const SECTIONS: Array<{ id: AdminSection; label: string; icon: React.ReactNode }> = [
  { id: 'general', label: 'General & Language', icon: <Settings className="h-4 w-4" /> },
  { id: 'marketing', label: 'Marketing Team', icon: <Users className="h-4 w-4" /> },
  { id: 'theme', label: 'Theme & Palette', icon: <Palette className="h-4 w-4" /> },
  { id: 'glass', label: 'Watercolor & Glass', icon: <Sparkles className="h-4 w-4" /> },
  { id: 'navigation', label: 'Sidebar, Icons & Type', icon: <Type className="h-4 w-4" /> },
  { id: 'dashboard', label: 'Modules & Dashboard', icon: <LayoutGrid className="h-4 w-4" /> },
  { id: 'display', label: 'Data & Notifications', icon: <Bell className="h-4 w-4" /> },
  { id: 'security', label: 'Roles & Security', icon: <Shield className="h-4 w-4" /> },
  { id: 'backup', label: 'Database Sync & Backup', icon: <DatabaseBackup className="h-4 w-4" /> },
];

export const AdminPanel: React.FC<AdminPanelProps> = ({
  savedSettings,
  draftSettings,
  isPreviewActive,
  isAutoSaving = false,
  adminToken,
  managedByEnv,
  sessionExpiresAt,
  activeCompanyName,
  googleUserEmail,
  onDraftChange,
  onTogglePreview,
  onSave,
  onResetDefaults,
  onCancelDraft,
  onLogout,
  onSyncAllDatabases,
  onRestoreBackupData,
  onResetActiveCompany,
  onClearActiveCompany,
  onNotify,
  initialSection,
}) => {
  const [section, setSection] = useState<AdminSection>(initialSection || 'general');
  const [saving, setSaving] = useState(false);
  const [confirmResetModal, setConfirmResetModal] = useState(false);
  const [confirmCompanyReset, setConfirmCompanyReset] = useState<'reset' | 'clear' | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [showSupabaseSql, setShowSupabaseSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Password change state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Marketing team management state
  const [newMarketingName, setNewMarketingName] = useState('');
  const marketingPersonnelList =
    draftSettings.general.marketingPersonnel || DEFAULT_MARKETING_PERSONNEL;

  const hasUnsavedChanges = !areSettingsEquivalent(draftSettings, savedSettings);

  const handleSaveClick = async () => {
    setSaving(true);
    try {
      await onSave(draftSettings);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncAllClick = async (verifySupabaseFirst = false) => {
    setSyncBusy(true);
    setSyncFeedback(null);
    try {
      if (verifySupabaseFirst) {
        const check = await verifySupabaseConnection();
        if (!check.connected && !onSyncAllDatabases) {
          const msg = check.error || 'Supabase table public.erp_workspaces is not ready.';
          setSyncFeedback({ kind: 'error', text: msg });
          onNotify(msg, 'error');
          return;
        }
      }
      if (!onSyncAllDatabases) return;
      const result = await onSyncAllDatabases();
      if (result.supabaseConnected) {
        const msg = `All companies & settings saved across Backend DB, Supabase${
          result.firestoreSynced ? ', and Firestore' : ''
        }.`;
        setSyncFeedback({ kind: 'success', text: msg });
        onNotify(msg, 'success');
      } else {
        const detail =
          result.supabaseStatus === 'missing_table'
            ? 'Backend database saved. Run the Supabase SQL setup below in Supabase SQL Editor, then click Verify Supabase & Sync All.'
            : `Backend database saved. Supabase note: ${result.supabaseError || 'not connected'}`;
        setSyncFeedback({ kind: 'error', text: detail });
        onNotify('Saved to Backend database. Check Supabase setup note.', 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Database synchronization failed.';
      setSyncFeedback({ kind: 'error', text: msg });
      onNotify(msg, 'error');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_IDEMPOTENT_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
      onNotify('Copied idempotent Supabase SQL script to clipboard.', 'success');
    } catch {
      onNotify('Select the SQL block and copy manually.', 'error');
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    if (newPw.trim().length < 6) {
      onNotify('New password must be at least 6 characters.', 'error');
      return;
    }
    if (newPw !== confirmPw) {
      onNotify('New password and confirmation do not match.', 'error');
      return;
    }
    setPwBusy(true);
    try {
      await changeAdminPassword(adminToken, currentPw, newPw.trim());
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      onNotify('Administrator password updated securely.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to change password.', 'error');
    } finally {
      setPwBusy(false);
    }
  };

  const handleExportBackup = async () => {
    if (!adminToken) return;
    try {
      const data = await exportFullBackup(adminToken);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TONE_ERP_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Multi-company ERP backup downloaded.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup export failed.', 'error');
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        settings?: SystemSettings;
        companies?: Record<string, ERPState>;
      };
      const restored = await restoreFullBackup(adminToken, parsed);
      onRestoreBackupData(restored.companies, restored.settings);
      onNotify('Full ERP backup restored and saved to server.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid backup JSON file.', 'error');
    }
  };

  const applyPalette = (paletteId: ColorPaletteId) => {
    const preset = COLOR_PALETTES[paletteId];
    onDraftChange({
      ...draftSettings,
      appearance: {
        ...draftSettings.appearance,
        paletteId,
        primaryColor: preset.primary,
        secondaryColor: preset.secondary,
        accentGradient: preset.gradient,
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Admin Control Header Bar */}
      <div className="liquid-glass-card flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>System Administration</span>
            <span aria-hidden="true">·</span>
            <span>Authenticated Session</span>
            {sessionExpiresAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  Auto-lock in {Math.max(1, Math.round((sessionExpiresAt - Date.now()) / 60000))}m
                </span>
              </>
            )}
          </div>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Centralized Admin Customization &amp; Security Panel
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onTogglePreview(!isPreviewActive)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
              isPreviewActive ? 'liquid-drop-primary' : 'liquid-drop-glass'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {isPreviewActive ? 'Live Preview Active' : 'Preview Changes'}
          </button>

          <button
            type="button"
            onClick={onCancelDraft}
            disabled={!hasUnsavedChanges}
            className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" /> Cancel
          </button>

          <button
            type="button"
            onClick={() => setConfirmResetModal(true)}
            className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset to Default
          </button>

          <button
            type="button"
            onClick={handleSaveClick}
            disabled={saving || isAutoSaving}
            className="liquid-drop-emerald inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            {saving || isAutoSaving
              ? 'Saving & Syncing...'
              : hasUnsavedChanges
              ? 'Save & Sync Changes'
              : 'Saved to Database'}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="liquid-drop-danger inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Lock className="h-3.5 w-3.5" /> Lock to View Mode
          </button>
        </div>
      </div>

      {/* Main Layout: Section Rail + Configuration Form */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[240px_1fr]">
        <aside className="liquid-glass-card h-fit p-2.5">
          <nav aria-label="Admin configuration sections" className="flex gap-1 overflow-x-auto lg:flex-col">
            {SECTIONS.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`liquid-drop-nav flex items-center gap-2.5 px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap shrink-0 ${
                    active
                      ? 'liquid-drop-primary text-white'
                      : 'text-slate-700 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <section className="liquid-glass-card p-6">
          {/* 1. General & Language */}
          {section === 'general' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  General System &amp; Language Settings
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Configure workspace titles, multi-company display names, localization, and regional formatting.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    System Full Title
                  </label>
                  <input
                    type="text"
                    value={draftSettings.general.systemTitle}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        general: { ...draftSettings.general, systemTitle: e.target.value },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Short Header Brand
                  </label>
                  <input
                    type="text"
                    value={draftSettings.general.shortBrand}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        general: { ...draftSettings.general, shortBrand: e.target.value },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Company A Name
                  </label>
                  <input
                    type="text"
                    value={draftSettings.general.companyAName}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        general: { ...draftSettings.general, companyAName: e.target.value },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Company B Name
                  </label>
                  <input
                    type="text"
                    value={draftSettings.general.companyBName}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        general: { ...draftSettings.general, companyBName: e.target.value },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Default Interface Language
                  </label>
                  <select
                    value={draftSettings.general.defaultLanguage}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        general: { ...draftSettings.general, defaultLanguage: e.target.value as Language },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="en">English (EN)</option>
                    <option value="bn">Bangla (বাংলা)</option>
                    <option value="zh">Chinese (中文)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Display Date Format &amp; Timezone
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <select
                      value={draftSettings.general.dateFormat}
                      onChange={(e) =>
                        onDraftChange({
                          ...draftSettings,
                          general: {
                            ...draftSettings.general,
                            dateFormat: e.target.value as 'DD-MM-YYYY' | 'YYYY-MM-DD',
                          },
                        })
                      }
                      className="liquid-input px-2.5 py-2 text-xs"
                    >
                      <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                    <input
                      type="text"
                      value={draftSettings.general.timezone}
                      onChange={(e) =>
                        onDraftChange({
                          ...draftSettings,
                          general: { ...draftSettings.general, timezone: e.target.value },
                        })
                      }
                      className="liquid-input px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 1B. Marketing Team Personnel (Configurable Names for Sales Bills) */}
          {section === 'marketing' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Area Marketing Personnel ({marketingPersonnelList.length} Members)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Manage the marketing officer list used in the Dealer Area Marketing dropdown inside Sales &amp; Billing. Add, rename, or remove officers as needed, then click Save Changes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onDraftChange({
                      ...draftSettings,
                      general: {
                        ...draftSettings.general,
                        marketingPersonnel: [...DEFAULT_MARKETING_PERSONNEL],
                      },
                    })
                  }
                  className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset 22 Defaults
                </button>
              </div>

              <div className="liquid-glass-subsurface flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  aria-label="New marketing person name"
                  value={newMarketingName}
                  onChange={(e) => setNewMarketingName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const trimmed = newMarketingName.trim();
                      if (!trimmed) return;
                      onDraftChange({
                        ...draftSettings,
                        general: {
                          ...draftSettings.general,
                          marketingPersonnel: [...marketingPersonnelList, trimmed],
                        },
                      });
                      setNewMarketingName('');
                    }
                  }}
                  placeholder="Type new marketing officer name to add..."
                  className="liquid-input flex-1 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = newMarketingName.trim();
                    if (!trimmed) {
                      onNotify('Enter a marketing person name first.', 'error');
                      return;
                    }
                    onDraftChange({
                      ...draftSettings,
                      general: {
                        ...draftSettings.general,
                        marketingPersonnel: [...marketingPersonnelList, trimmed],
                      },
                    });
                    setNewMarketingName('');
                  }}
                  className="liquid-drop-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Officer
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {marketingPersonnelList.map((personName, idx) => (
                  <div
                    key={`mkt-${idx}`}
                    className="liquid-glass-subsurface flex items-center gap-2 px-3 py-2"
                  >
                    <span className="font-mono-num w-6 shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      aria-label={`Marketing person ${idx + 1} name`}
                      value={personName}
                      onChange={(e) => {
                        const updated = [...marketingPersonnelList];
                        updated[idx] = e.target.value;
                        onDraftChange({
                          ...draftSettings,
                          general: {
                            ...draftSettings.general,
                            marketingPersonnel: updated,
                          },
                        });
                      }}
                      className="liquid-input min-w-0 flex-1 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const updated = marketingPersonnelList.filter((_, i) => i !== idx);
                        onDraftChange({
                          ...draftSettings,
                          general: {
                            ...draftSettings.general,
                            marketingPersonnel: updated,
                          },
                        });
                      }}
                      aria-label={`Remove marketing person ${idx + 1}`}
                      title="Remove marketing officer"
                      className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. Theme & Color Palette */}
          {section === 'theme' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Theme Mode &amp; Color Palette
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Switch between luminous Watercolor Light Mode and deep Midnight Glass Dark Mode.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    onDraftChange({
                      ...draftSettings,
                      appearance: { ...draftSettings.appearance, themeMode: 'light' },
                    })
                  }
                  className={`flex items-center justify-between rounded-2xl border p-4 text-left transition-all ${
                    draftSettings.appearance.themeMode === 'light'
                      ? 'border-sky-500 bg-sky-50/70 shadow-md dark:bg-sky-900/25'
                      : 'border-slate-200/80 bg-white/50 dark:border-slate-700 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Sun className="h-5 w-5 text-amber-500" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Light Watercolor</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Bright crystal glass &amp; soft aqua</div>
                    </div>
                  </div>
                  {draftSettings.appearance.themeMode === 'light' && (
                    <Check className="h-4 w-4 text-sky-600" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onDraftChange({
                      ...draftSettings,
                      appearance: { ...draftSettings.appearance, themeMode: 'dark' },
                    })
                  }
                  className={`flex items-center justify-between rounded-2xl border p-4 text-left transition-all ${
                    draftSettings.appearance.themeMode === 'dark'
                      ? 'border-sky-500 bg-sky-50/70 shadow-md dark:bg-sky-900/35'
                      : 'border-slate-200/80 bg-white/50 dark:border-slate-700 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Moon className="h-5 w-5 text-sky-400" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Advanced Dark Mode</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Deep charcoal midnight frosted glass</div>
                    </div>
                  </div>
                  {draftSettings.appearance.themeMode === 'dark' && (
                    <Check className="h-4 w-4 text-sky-400" />
                  )}
                </button>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Accent Gradient Palettes
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {(Object.keys(COLOR_PALETTES) as ColorPaletteId[]).map((pid) => {
                    const p = COLOR_PALETTES[pid];
                    const selected = draftSettings.appearance.paletteId === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => applyPalette(pid)}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                          selected
                            ? 'border-sky-500 bg-white/90 shadow-sm dark:bg-slate-800/90'
                            : 'border-slate-200/70 bg-white/40 hover:bg-white/70 dark:border-slate-700 dark:bg-slate-900/40'
                        }`}
                      >
                        <span
                          className="h-7 w-7 shrink-0 rounded-lg border border-white/60 shadow-sm"
                          style={{ background: p.gradient }}
                        />
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Custom Primary Color
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={draftSettings.appearance.primaryColor}
                      onChange={(e) => {
                        const primaryColor = e.target.value;
                        const secondary = draftSettings.appearance.secondaryColor;
                        onDraftChange({
                          ...draftSettings,
                          appearance: {
                            ...draftSettings.appearance,
                            primaryColor,
                            accentGradient: `linear-gradient(135deg, ${primaryColor} 0%, ${secondary} 100%)`,
                          },
                        });
                      }}
                      className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 bg-transparent p-0.5 dark:border-slate-600"
                    />
                    <input
                      type="text"
                      value={draftSettings.appearance.primaryColor}
                      onChange={(e) =>
                        onDraftChange({
                          ...draftSettings,
                          appearance: { ...draftSettings.appearance, primaryColor: e.target.value },
                        })
                      }
                      className="liquid-input flex-1 px-3 py-2 font-mono-num text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Custom Secondary Color
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={draftSettings.appearance.secondaryColor}
                      onChange={(e) => {
                        const secondaryColor = e.target.value;
                        const primary = draftSettings.appearance.primaryColor;
                        onDraftChange({
                          ...draftSettings,
                          appearance: {
                            ...draftSettings.appearance,
                            secondaryColor,
                            accentGradient: `linear-gradient(135deg, ${primary} 0%, ${secondaryColor} 100%)`,
                          },
                        });
                      }}
                      className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 bg-transparent p-0.5 dark:border-slate-600"
                    />
                    <input
                      type="text"
                      value={draftSettings.appearance.secondaryColor}
                      onChange={(e) =>
                        onDraftChange({
                          ...draftSettings,
                          appearance: { ...draftSettings.appearance, secondaryColor: e.target.value },
                        })
                      }
                      className="liquid-input flex-1 px-3 py-2 font-mono-num text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. Watercolor & Liquid Glass Effects */}
          {section === 'glass' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Watercolor &amp; Liquid Glass Controls
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Tune frosted blur, glass transparency, card opacity, border radius, and water-drop depth.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    ['watercolorEffects', 'Watercolor Ambient Blobs'],
                    ['liquidGlassEffects', 'Liquid Frosted Backdrop'],
                    ['waterDropButtons', 'Water-Drop Button Shapes'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="liquid-glass-subsurface flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.appearance[key]}
                      onChange={(e) =>
                        onDraftChange({
                          ...draftSettings,
                          appearance: { ...draftSettings.appearance, [key]: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-sky-600"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Glass Transparency</span>
                    <span className="font-mono-num">{draftSettings.appearance.glassTransparency}%</span>
                  </div>
                  <input
                    type="range"
                    min={45}
                    max={95}
                    value={draftSettings.appearance.glassTransparency}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: { ...draftSettings.appearance, glassTransparency: Number(e.target.value) },
                      })
                    }
                    className="mt-2 w-full accent-sky-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Card Opacity</span>
                    <span className="font-mono-num">{draftSettings.appearance.cardOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={96}
                    value={draftSettings.appearance.cardOpacity}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: { ...draftSettings.appearance, cardOpacity: Number(e.target.value) },
                      })
                    }
                    className="mt-2 w-full accent-sky-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Blur Intensity</span>
                    <span className="font-mono-num">{draftSettings.appearance.blurIntensity}px</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={34}
                    value={draftSettings.appearance.blurIntensity}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: { ...draftSettings.appearance, blurIntensity: Number(e.target.value) },
                      })
                    }
                    className="mt-2 w-full accent-sky-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Card Border Radius</span>
                    <span className="font-mono-num">{draftSettings.appearance.borderRadius}px</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={26}
                    value={draftSettings.appearance.borderRadius}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: { ...draftSettings.appearance, borderRadius: Number(e.target.value) },
                      })
                    }
                    className="mt-2 w-full accent-sky-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Shadow Depth Intensity
                  </label>
                  <select
                    value={draftSettings.appearance.shadowIntensity}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: {
                          ...draftSettings.appearance,
                          shadowIntensity: e.target.value as 'subtle' | 'medium' | 'deep',
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="subtle">Subtle (Minimal Flat)</option>
                    <option value="medium">Medium (Balanced Depth)</option>
                    <option value="deep">Deep (Elevated 3D Glass)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* 4. Sidebar, Icons & Typography */}
          {section === 'navigation' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Sidebar, Icons &amp; Typography Settings
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Customize navigation layout, icon container treatments, font family, and text scale.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Icon System Treatment
                  </label>
                  <select
                    value={draftSettings.appearance.iconStyle}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: {
                          ...draftSettings.appearance,
                          iconStyle: e.target.value as IconStyleMode,
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="glass-container">Transparent Glass Containers</option>
                    <option value="soft-gradient">Watercolor Soft Gradient</option>
                    <option value="minimal">Minimalist Clean Stroke</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Font Family Pairing
                  </label>
                  <select
                    value={draftSettings.appearance.fontFamily}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: {
                          ...draftSettings.appearance,
                          fontFamily: e.target.value as FontFamilyPreset,
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {(Object.keys(FONT_PRESETS) as FontFamilyPreset[]).map((fk) => (
                      <option key={fk} value={fk}>
                        {FONT_PRESETS[fk].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Typography Size Scale
                  </label>
                  <select
                    value={draftSettings.appearance.fontSize}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        appearance: {
                          ...draftSettings.appearance,
                          fontSize: e.target.value as FontSizePreset,
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="compact">Compact (94%)</option>
                    <option value="standard">Standard (100%)</option>
                    <option value="comfortable">Comfortable (106%)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Sidebar Appearance
                  </label>
                  <select
                    value={draftSettings.navigation.sidebarStyle}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        navigation: {
                          ...draftSettings.navigation,
                          sidebarStyle: e.target.value as SidebarStyleMode,
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="frosted-glass">Frosted Liquid Glass</option>
                    <option value="elevated-solid">Elevated Solid Surface</option>
                    <option value="compact-rail">Compact Icon Rail</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Navigation Layout Mode
                  </label>
                  <select
                    value={draftSettings.navigation.layout}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        navigation: {
                          ...draftSettings.navigation,
                          layout: e.target.value as NavLayoutMode,
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="sidebar">Left Sidebar + Top Bar</option>
                    <option value="top-tabs">Top Navigation Bar Only</option>
                  </select>
                </div>

                <label className="liquid-glass-subsurface flex cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                  <span>Show Company Switcher in Top Bar</span>
                  <input
                    type="checkbox"
                    checked={draftSettings.navigation.showCompanyBadge}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        navigation: { ...draftSettings.navigation, showCompanyBadge: e.target.checked },
                      })
                    }
                    className="h-4 w-4 accent-sky-600"
                  />
                </label>
              </div>
            </div>
          )}

          {/* 5. Modules & Dashboard */}
          {section === 'dashboard' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Module Visibility &amp; Dashboard Customization
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Control which ERP modules and dashboard analytics panels are visible across the workspace.
                </p>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Module Visibility Controls
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      ['dashboard', 'Executive Dashboard'],
                      ['sales', 'Sales & Dealer Billing'],
                      ['purchases', 'Purchases & Buying'],
                      ['raw_materials', 'Raw Materials Inventory'],
                      ['products', 'Finished Product Master'],
                      ['bom', 'Bill of Materials (BOM)'],
                      ['production', 'Production Orders'],
                      ['transactions', 'Stock Movements & Expenses'],
                      ['sheets_sync', 'Google Sheets & Cloud Sync'],
                    ] as Array<[Exclude<NavigationTab, 'admin_panel'>, string]>
                  ).map(([modKey, label]) => (
                    <label
                      key={modKey}
                      className="liquid-glass-subsurface flex cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={draftSettings.navigation.visibleModules[modKey]}
                        disabled={modKey === 'dashboard'}
                        onChange={(e) =>
                          onDraftChange({
                            ...draftSettings,
                            navigation: {
                              ...draftSettings.navigation,
                              visibleModules: {
                                ...draftSettings.navigation.visibleModules,
                                [modKey]: e.target.checked,
                              },
                            },
                          })
                        }
                        className="h-4 w-4 accent-sky-600"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Dashboard Sections
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      ['showKpiCards', 'Financial & Inventory KPI Cards'],
                      ['showCharts', 'Analytics & Trend Charts'],
                      ['showLowStockAlerts', 'Low Stock Alerts Panel'],
                      ['showWarehousePanel', 'Active Warehouse Panel'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="liquid-glass-subsurface flex cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={draftSettings.dashboard[key]}
                        onChange={(e) =>
                          onDraftChange({
                            ...draftSettings,
                            dashboard: { ...draftSettings.dashboard, [key]: e.target.checked },
                          })
                        }
                        className="h-4 w-4 accent-sky-600"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 6. Data Display & Notifications */}
          {section === 'display' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Data Display &amp; Notification Preferences
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Configure financial precision, table density, toast alerts, and audio chimes.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Currency Decimal Places
                  </label>
                  <select
                    value={draftSettings.dataDisplay.decimalPlaces}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        dataDisplay: {
                          ...draftSettings.dataDisplay,
                          decimalPlaces: Number(e.target.value) as 0 | 2,
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value={2}>2 Decimal Places (৳ 1,250.00)</option>
                    <option value={0}>Whole Numbers (৳ 1,250)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Table Row Density
                  </label>
                  <select
                    value={draftSettings.dataDisplay.tableDensity}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        dataDisplay: {
                          ...draftSettings.dataDisplay,
                          tableDensity: e.target.value as 'compact' | 'normal',
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="normal">Standard Enterprise Rows</option>
                    <option value="compact">Compact High-Density Rows</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ['enableLowStockBadge', 'Show Low Stock Alert Counts'],
                    ['enableActionToasts', 'Show Save / Action Toast Notifications'],
                    ['enableSoundChime', 'Play Subtle Chime on Admin Save'],
                    ['confirmDestructiveActions', 'Require Confirmation Before Deleting'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="liquid-glass-subsurface flex cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.notifications[key]}
                      onChange={(e) =>
                        onDraftChange({
                          ...draftSettings,
                          notifications: { ...draftSettings.notifications, [key]: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-sky-600"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* 7. Role & Permission Management + Security */}
          {section === 'security' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Role Access Scope &amp; Security Settings
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  View Mode is strictly read-only at both UI and backend API levels. Configure viewing scopes and Admin session security.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ['viewModeCanSeeFinancials', 'View Mode: Display Profit & Financial KPIs'],
                    ['viewModeCanExport', 'View Mode: Allow Read-Only XLSX / PDF Export'],
                    ['viewModeCanAccessSheetsView', 'View Mode: Allow Viewing Sync Status Tab'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="liquid-glass-subsurface flex cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.permissions[key]}
                      onChange={(e) =>
                        onDraftChange({
                          ...draftSettings,
                          permissions: { ...draftSettings.permissions, [key]: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-sky-600"
                    />
                  </label>
                ))}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Admin Session Inactivity Timeout
                  </label>
                  <select
                    value={draftSettings.permissions.adminSessionTimeoutMinutes}
                    onChange={(e) =>
                      onDraftChange({
                        ...draftSettings,
                        permissions: {
                          ...draftSettings.permissions,
                          adminSessionTimeoutMinutes: Number(e.target.value),
                        },
                      })
                    }
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value={15}>15 Minutes</option>
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes</option>
                    <option value={120}>2 Hours</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-200/70 pt-5 dark:border-slate-700/70">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Update Administrator Password
                </h4>
                {managedByEnv ? (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Password is managed via the server environment secret <code className="font-mono">ADMIN_PASSCODE</code>.
                  </p>
                ) : (
                  <form onSubmit={handlePasswordChange} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="password"
                      value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)}
                      placeholder="Current password"
                      required
                      className="liquid-input px-3 py-2 text-xs"
                    />
                    <input
                      type="password"
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      placeholder="New password (min 6 chars)"
                      required
                      className="liquid-input px-3 py-2 text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={confirmPw}
                        onChange={(e) => setConfirmPw(e.target.value)}
                        placeholder="Confirm password"
                        required
                        className="liquid-input min-w-0 flex-1 px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={pwBusy}
                        className="liquid-drop-primary px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        {pwBusy ? 'Updating...' : 'Update'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* 8. Database Sync, Backup & Restore */}
          {section === 'backup' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Database Sync, Backup &amp; Data Reset
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Every customization and company task auto-saves as you work. Use these tools to run a full multi-company sync, verify Supabase setup, or export a JSON backup.
                </p>
              </div>

              {/* Multi-Database Synchronization & Supabase Connector */}
              <div className="liquid-glass-subsurface space-y-4 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Multi-Database Synchronization (Backend + Supabase{googleUserEmail ? ` + Firestore (${googleUserEmail})` : ''})
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Synchronizes both T-ONE International Company Limited and T-ONE 2 International Company Limited along with all Admin customization settings.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => void handleSyncAllClick(false)}
                      className="liquid-drop-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      {syncBusy ? 'Syncing All...' : 'Sync All Companies & Settings Now'}
                    </button>
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => void handleSyncAllClick(true)}
                      className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Verify Supabase &amp; Sync All
                    </button>
                  </div>
                </div>

                {syncFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                      syncFeedback.kind === 'error'
                        ? 'border-amber-300 bg-amber-50/90 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200'
                        : 'border-emerald-300 bg-emerald-50/90 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200'
                    }`}
                  >
                    {syncFeedback.text}
                  </div>
                )}

                <div className="border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={showSupabaseSql}
                      onClick={() => setShowSupabaseSql((prev) => !prev)}
                      className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      {showSupabaseSql
                        ? 'Hide Supabase SQL Setup (erp_workspaces)'
                        : 'Show Idempotent Supabase SQL (Fixes Policy 42710)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopySql()}
                      className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      {copiedSql ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedSql ? 'Copied SQL' : 'Copy Idempotent SQL'}
                    </button>
                  </div>

                  {showSupabaseSql && (
                    <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200/80 bg-slate-950/95 p-3 font-mono text-[11px] leading-relaxed text-sky-100 dark:border-slate-700">
                      {SUPABASE_IDEMPOTENT_SQL}
                    </pre>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="liquid-glass-subsurface space-y-3 p-4">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Full System &amp; Multi-Company Backup
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Downloads a complete JSON snapshot of both T-ONE companies and all theme/customization settings.
                  </p>
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="liquid-drop-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" /> Export Backup JSON
                  </button>
                </div>

                <div className="liquid-glass-subsurface space-y-3 p-4">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Restore From Backup File
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upload a previously exported backup JSON to restore companies and system settings.
                  </p>
                  <label className="liquid-drop-glass inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap">
                    <Upload className="h-3.5 w-3.5" /> Import Backup JSON
                    <input type="file" accept=".json,application/json" onChange={handleImportBackup} className="sr-only" />
                  </label>
                </div>
              </div>

              <div className="border-t border-slate-200/70 pt-5 dark:border-slate-700/70">
                <div className="mb-3 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Active Company Data Controls ({activeCompanyName})
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmCompanyReset('reset')}
                    className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restore Factory Demo Dataset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCompanyReset('clear')}
                    className="liquid-drop-danger inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    <Sliders className="h-3.5 w-3.5" /> Clear Company to ৳ 0.00
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmResetModal}
        title="Reset Customization Settings"
        message={`Reset all UI themes, colors, layout, and preferences back to factory defaults (${DEFAULT_SYSTEM_SETTINGS.general.systemTitle})?`}
        confirmLabel="Reset Defaults"
        variant="danger"
        onCancel={() => setConfirmResetModal(false)}
        onConfirm={() => {
          setConfirmResetModal(false);
          void onResetDefaults();
        }}
      />

      <ConfirmDialog
        open={confirmCompanyReset !== null}
        title={confirmCompanyReset === 'clear' ? 'Clear Company Workspace' : 'Restore Company Demo Data'}
        message={
          confirmCompanyReset === 'clear'
            ? `This will clear all raw materials, products, BOMs, production orders, transactions, and expenses for ${activeCompanyName} back to ৳ 0.00.`
            : `Restore initial factory seed records for ${activeCompanyName}?`
        }
        confirmLabel={confirmCompanyReset === 'clear' ? 'Clear Everything' : 'Restore Demo'}
        variant={confirmCompanyReset === 'clear' ? 'danger' : 'primary'}
        onCancel={() => setConfirmCompanyReset(null)}
        onConfirm={() => {
          if (confirmCompanyReset === 'clear') {
            onClearActiveCompany();
          } else if (confirmCompanyReset === 'reset') {
            onResetActiveCompany();
          }
          setConfirmCompanyReset(null);
        }}
      />
    </div>
  );
};
