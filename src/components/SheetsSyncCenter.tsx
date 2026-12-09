import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Warehouse,
} from 'lucide-react';
import type { ERPState, UserRole } from '../types/erp';
import type { SpreadsheetSummary } from '../services/googleSheetsService';
import { GOOGLE_APPS_SCRIPT_CODE } from '../services/appsScriptTemplate';
import { parseSpreadsheetId } from '../utils/erpCalculations';
import { ConfirmDialog } from './ConfirmDialog';

interface SheetsSyncCenterProps {
  user: User | null;
  accessToken: string | null;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheets: SpreadsheetSummary[];
  isBusy: boolean;
  syncMessage: string;
  syncError: string;
  role: UserRole;
  state: ERPState;
  onGoogleLogin: () => void;
  onGoogleLogout: () => void;
  onRefreshSpreadsheets: () => void;
  onCreateSpreadsheet: (title: string) => Promise<void>;
  onSelectSpreadsheet: (id: string) => Promise<void>;
  onPushToSheets: () => Promise<void>;
  onPullFromSheets: () => Promise<void>;
  onSyncCloud?: () => Promise<void>;
  onAddWarehouse?: (name: string) => void;
  onRenameWarehouse?: (oldName: string, newName: string) => void;
  onRemoveWarehouse?: (name: string) => void;
  onResetWorkspace?: () => void;
  onClearWorkspace?: () => void;
}

export const SheetsSyncCenter: React.FC<SheetsSyncCenterProps> = ({
  user,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  spreadsheets,
  isBusy,
  syncMessage,
  syncError,
  role,
  state,
  onGoogleLogin,
  onGoogleLogout,
  onRefreshSpreadsheets,
  onCreateSpreadsheet,
  onSelectSpreadsheet,
  onPushToSheets,
  onPullFromSheets,
  onSyncCloud,
  onAddWarehouse,
  onRenameWarehouse,
  onRemoveWarehouse,
  onResetWorkspace,
  onClearWorkspace,
}) => {
  const [newSheetName, setNewSheetName] = useState('Inventory & Manufacturing ERP DB');
  const [manualId, setManualId] = useState(spreadsheetId);
  const [pastedUrlOrId, setPastedUrlOrId] = useState('');
  const [newWhName, setNewWhName] = useState('');
  const [editingWh, setEditingWh] = useState<string | null>(null);
  const [editWhValue, setEditWhValue] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    null | { type: 'create' | 'push' | 'pull' | 'reset' | 'clear'; title: string; message: string }
  >(null);

  const isAdmin = role === 'Admin';

  const handleCopyScript = async () => {
    await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleDownloadScript = () => {
    const blob = new Blob([GOOGLE_APPS_SCRIPT_CODE], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Google Sheets Live Database Connection Card */}
      <section className="liquid-glass-card p-6">
        <div className="flex flex-col gap-4 border-b border-white/60 pb-5 dark:border-slate-700/70 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50/80 text-emerald-700 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-300">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Google Sheets Primary Database Sync
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Connect your Google account to create or link a live Google Sheets ERP workbook (7 structured tabs).
              </p>
            </div>
          </div>

          {!isAdmin ? (
            <span className="inline-flex items-center rounded-xl border border-amber-300/70 bg-amber-50/80 px-3 py-1.5 text-xs font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
              View Only Mode · Admin Mode Required for Cloud Sync
            </span>
          ) : !accessToken ? (
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={isBusy}
              className="gsi-material-button shrink-0"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">Sign in with Google</span>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <div className="text-right text-xs">
                <div className="font-medium text-slate-900 dark:text-slate-100">{user?.displayName || user?.email}</div>
                <div className="text-emerald-700 dark:text-emerald-400">Connected to Google Workspace</div>
              </div>
              <button
                type="button"
                onClick={onGoogleLogout}
                className="liquid-drop-glass px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>

        {syncError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-700 shadow-sm dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
            {syncError}
          </div>
        )}
        {syncMessage && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-800 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{syncMessage}</span>
          </div>
        )}

        {isAdmin && accessToken ? (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Create / Select Workbook */}
            <div className="space-y-4 min-w-0">
              <div>
                <label htmlFor="new-sheet-title" className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Create New ERP Google Spreadsheet
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="new-sheet-title"
                    type="text"
                    value={newSheetName}
                    onChange={(e) => setNewSheetName(e.target.value)}
                    className="liquid-input min-w-0 flex-1 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      setConfirmAction({
                        type: 'create',
                        title: 'Create New ERP Google Sheet?',
                        message: `This will create a new spreadsheet titled "${newSheetName}" in your Google Drive and populate all 7 ERP database tabs.`,
                      })
                    }
                    className="liquid-drop-primary px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap"
                  >
                    Create &amp; Initialize
                  </button>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="existing-sheet-select" className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Or Connect Existing Workbook
                  </label>
                  <button
                    type="button"
                    onClick={onRefreshSpreadsheets}
                    className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline dark:text-sky-400"
                  >
                    <RefreshCw className="h-3 w-3" /> Refresh List
                  </button>
                </div>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  <select
                    id="existing-sheet-select"
                    value={manualId}
                    onChange={(e) => setManualId(e.target.value)}
                    className="liquid-input min-w-0 flex-1 px-3 py-2 text-xs"
                  >
                    <option value="">-- Select from Drive --</option>
                    {spreadsheets.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isBusy || !manualId}
                    onClick={() => onSelectSpreadsheet(manualId)}
                    className="liquid-drop-glass px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap"
                  >
                    Connect
                  </button>
                </div>

                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={pastedUrlOrId}
                    onChange={(e) => setPastedUrlOrId(e.target.value)}
                    placeholder="Or paste Google Sheet URL or Spreadsheet ID..."
                    aria-label="Paste Google Sheet URL or ID"
                    className="liquid-input min-w-0 flex-1 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={isBusy || !parseSpreadsheetId(pastedUrlOrId)}
                    onClick={() => {
                      const parsed = parseSpreadsheetId(pastedUrlOrId);
                      if (parsed) {
                        setManualId(parsed);
                        onSelectSpreadsheet(parsed);
                      }
                    }}
                    className="liquid-drop-glass px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap"
                  >
                    Link ID
                  </button>
                </div>
              </div>
            </div>

            {/* Active Sync Controls */}
            <div className="liquid-glass-subsurface p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Linked Spreadsheet</div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {spreadsheetId ? spreadsheetTitle || spreadsheetId : 'Not linked yet'}
                  </div>
                </div>
                {spreadsheetId && (
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${spreadsheetId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-sky-400"
                  >
                    Open Sheet <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isBusy || !spreadsheetId}
                  onClick={() =>
                    setConfirmAction({
                      type: 'push',
                      title: 'Overwrite Google Sheet Data?',
                      message: `Update all 7 ERP tabs in "${spreadsheetTitle || spreadsheetId}" with your current workspace records? Existing rows in those tabs will be replaced.`,
                    })
                  }
                  className="liquid-drop-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> Push Workspace to Google Sheets
                </button>
                <button
                  type="button"
                  disabled={isBusy || !spreadsheetId}
                  onClick={() =>
                    setConfirmAction({
                      type: 'pull',
                      title: 'Load Data from Google Sheets?',
                      message: `Replace current local workspace data with the records stored in "${spreadsheetTitle || spreadsheetId}"?`,
                    })
                  }
                  className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
                >
                  <Cloud className="h-3.5 w-3.5" /> Pull from Google Sheets
                </button>
                {onSyncCloud && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      void onSyncCloud();
                    }}
                    className="liquid-drop-glass inline-flex items-center gap-1.5 border-sky-300 bg-sky-50/80 px-3.5 py-2 text-xs font-medium text-blue-700 dark:border-sky-500/40 dark:bg-sky-950/50 dark:text-sky-300 disabled:opacity-50"
                  >
                    <Cloud className="h-3.5 w-3.5" /> Save to Cloud Database
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 liquid-glass-subsurface p-4 text-xs text-slate-600 dark:text-slate-300">
            {isAdmin
              ? 'Sign in with your Google account above to provision a live Google Sheets ERP database, or continue operating in the local workspace and export XLSX / PDF reports anytime.'
              : 'View Only Mode is active. Switch to Admin Mode with your administrator password to connect Google Sheets, sync cloud data, modify warehouses, or reset workspace records.'}
          </div>
        )}
      </section>

      {/* Two-Mode Access Control Summary */}
      <section className="liquid-glass-card p-6">
        <div className="flex items-center gap-2 border-b border-white/60 pb-3 dark:border-slate-700/70">
          <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-sky-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Access Control Modes (Current Mode: {isAdmin ? 'Admin Mode' : 'View Mode'})
          </h3>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="liquid-thead text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2 font-semibold">Access Mode</th>
                <th className="px-3 py-2 font-semibold">Inventory CRUD</th>
                <th className="px-3 py-2 font-semibold">BOM Approval</th>
                <th className="px-3 py-2 font-semibold">Production Execution</th>
                <th className="px-3 py-2 font-semibold">Financial Ledger</th>
                <th className="px-3 py-2 font-semibold">Admin Panel &amp; Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
              <tr className={`transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45 ${!isAdmin ? 'bg-sky-50/70 dark:bg-sky-950/35' : ''}`}>
                <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">View Mode (Public)</td>
                <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">Read Only</td>
                <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">Read Only</td>
                <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">Read Only</td>
                <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">Read Only</td>
                <td className="px-3 py-2.5 text-rose-600 dark:text-rose-400">Restricted</td>
              </tr>
              <tr className={`transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45 ${isAdmin ? 'bg-emerald-50/60 dark:bg-emerald-950/30' : ''}`}>
                <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">Admin Mode (Password Protected)</td>
                <td className="px-3 py-2.5 text-emerald-700 dark:text-emerald-400">Allowed</td>
                <td className="px-3 py-2.5 text-emerald-700 dark:text-emerald-400">Allowed</td>
                <td className="px-3 py-2.5 text-emerald-700 dark:text-emerald-400">Allowed</td>
                <td className="px-3 py-2.5 text-emerald-700 dark:text-emerald-400">Allowed</td>
                <td className="px-3 py-2.5 text-emerald-700 dark:text-emerald-400">Allowed</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Google Apps Script Code.gs Export */}
      <section className="liquid-glass-card p-6">
        <div className="flex flex-col gap-3 border-b border-white/60 pb-4 dark:border-slate-700/70 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-slate-700 dark:text-slate-200" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Google Apps Script (V8) Backend Source (`Code.gs`)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Deploy directly inside your Google Sheet via Extensions &rarr; Apps Script if hosting as a standalone Apps Script Web App.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyScript}
              className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <Copy className="h-3.5 w-3.5" /> {copiedCode ? 'Copied' : 'Copy Code.gs'}
            </button>
            <button
              type="button"
              onClick={handleDownloadScript}
              className="liquid-drop-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white"
            >
              <Download className="h-3.5 w-3.5" /> Download Code.gs
            </button>
          </div>
        </div>
        <pre className="mt-4 max-h-72 overflow-auto rounded-2xl border border-slate-700 bg-slate-950 p-4 font-mono-num text-[11px] leading-relaxed text-slate-200 shadow-inner">
          {GOOGLE_APPS_SCRIPT_CODE}
        </pre>
      </section>

      {/* Workspace Administration: Warehouses & Data Reset */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="liquid-glass-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/60 pb-3 dark:border-slate-700/70">
            <div className="flex items-center gap-2">
              <Warehouse className="h-4 w-4 text-slate-700 dark:text-slate-200" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Active Warehouses &amp; Factory Stores</h3>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {state.warehouses.length === 1 ? 'Single Main Warehouse Mode' : `${state.warehouses.length} Active`}
            </span>
          </div>
          <ul className="mt-3 divide-y divide-sky-900/10 text-xs text-slate-700 dark:divide-slate-700/60 dark:text-slate-200">
            {state.warehouses.map((w) => (
              <li key={w} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                {isAdmin && editingWh === w ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (onRenameWarehouse && editWhValue.trim()) {
                        onRenameWarehouse(w, editWhValue.trim());
                      }
                      setEditingWh(null);
                    }}
                    className="flex w-full flex-col gap-2 sm:flex-row"
                  >
                    <input
                      type="text"
                      value={editWhValue}
                      onChange={(e) => setEditWhValue(e.target.value)}
                      aria-label="Edit warehouse name"
                      className="liquid-input min-w-0 flex-1 px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="submit"
                        className="liquid-drop-primary px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingWh(null)}
                        className="liquid-drop-glass px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 font-medium text-slate-800 dark:text-slate-100 break-words">{w}</span>
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        {onRenameWarehouse && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWh(w);
                              setEditWhValue(w);
                            }}
                            aria-label={`Edit warehouse ${w}`}
                            className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {onRemoveWarehouse && state.warehouses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onRemoveWarehouse(w)}
                            aria-label={`Remove warehouse ${w}`}
                            className="liquid-drop-icon p-1.5 text-slate-500 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {isAdmin && onAddWarehouse && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newWhName.trim()) return;
                onAddWarehouse(newWhName.trim());
                setNewWhName('');
              }}
              className="mt-4 flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={newWhName}
                onChange={(e) => setNewWhName(e.target.value)}
                placeholder="Optional additional warehouse / depot name..."
                aria-label="New warehouse name"
                className="liquid-input min-w-0 flex-1 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="liquid-drop-primary px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap"
              >
                Add
              </button>
            </form>
          )}
        </div>

        <div className="liquid-glass-card p-6">
          <div className="flex items-center gap-2 border-b border-white/60 pb-3 dark:border-slate-700/70">
            <RotateCcw className="h-4 w-4 text-slate-700 dark:text-slate-200" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Workspace Maintenance</h3>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            All local changes auto-save in your browser and can be pushed to Google Sheets anytime. If you need a clean baseline for testing or training, restore the default PVC Wall Panel manufacturing dataset below.
          </p>
          {isAdmin && (onResetWorkspace || onClearWorkspace) ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {onResetWorkspace && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmAction({
                      type: 'reset',
                      title: 'Reset Workspace to Demo Data?',
                      message:
                        'This will restore all raw materials, products, BOMs, production orders, and ledger entries back to the initial factory demo dataset.',
                    })
                  }
                  className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore Factory Demo Dataset (Admin)
                </button>
              )}
              {onClearWorkspace && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmAction({
                      type: 'clear',
                      title: 'Start Blank Workspace (All ৳ 0.00)?',
                      message:
                        'This will clear all transactions, expenses, production orders, BOMs, and reset stock quantities so every dashboard total starts at ৳ 0.00.',
                    })
                  }
                  className="liquid-drop-danger inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white"
                >
                  Start Blank (Zero All Data)
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-100/70 px-3 py-2 text-xs text-slate-600 dark:border-slate-700/70 dark:bg-slate-800/60 dark:text-slate-300">
              Admin authentication is required to reset or wipe workspace records.
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={isAdmin && Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Proceed"
        variant={confirmAction?.type === 'reset' || confirmAction?.type === 'clear' ? 'danger' : 'primary'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!isAdmin) return;
          const act = confirmAction;
          setConfirmAction(null);
          if (!act) return;
          if (act.type === 'create') await onCreateSpreadsheet(newSheetName);
          if (act.type === 'push') await onPushToSheets();
          if (act.type === 'pull') await onPullFromSheets();
          if (act.type === 'reset' && onResetWorkspace) onResetWorkspace();
          if (act.type === 'clear' && onClearWorkspace) onClearWorkspace();
        }}
      />
    </div>
  );
};
