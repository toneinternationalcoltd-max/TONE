import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AdvanceRecord,
  AdvanceTransactionStep,
  Language,
  UserRole,
} from '../types/erp';
import {
  canPerformRoleAction,
  formatBDT,
  formatDateDDMMYYYY,
  formatNumber,
  generateNextCode,
  getTodayISO,
} from '../utils/erpCalculations';
import { t } from '../utils/i18n';
import { exportRowsToExcel, exportTableToPDF } from '../services/exportService';
import { ConfirmDialog } from './ConfirmDialog';

interface AdvanceManagerProps {
  advances: AdvanceRecord[];
  companyName: string;
  lang: Language;
  role: UserRole;
  onRecordAdvance: (record: AdvanceRecord) => void;
  onUpdateAdvance: (record: AdvanceRecord) => void;
  onDeleteAdvance: (id: string) => void;
}

export const AdvanceManager: React.FC<AdvanceManagerProps> = ({
  advances,
  companyName,
  lang,
  role,
  onRecordAdvance,
  onUpdateAdvance,
  onDeleteAdvance,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Partially Refunded' | 'Settled'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [stepModalOpen, setStepModalOpen] = useState(false);
  const [selectedAdvance, setSelectedAdvance] = useState<AdvanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdvanceRecord | null>(null);
  const [formError, setFormError] = useState('');

  // New Advance Form State
  const [partyName, setPartyName] = useState('');
  const [partyType, setPartyType] = useState<'Factory' | 'Supplier' | 'Staff' | 'Marketing'>('Factory');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [advanceDate, setAdvanceDate] = useState(getTodayISO());
  const [notes, setNotes] = useState('');

  // Step (Refund / Additional Advance) Form State
  const [stepType, setStepType] = useState<'Withdrawal / Refund' | 'Additional Advance'>('Additional Advance');
  const [stepAmount, setStepAmount] = useState('');
  const [stepMethod, setStepMethod] = useState('Bank Transfer');
  const [stepDate, setStepDate] = useState(getTodayISO());
  const [stepNote, setStepNote] = useState('');

  const canWrite =
    canPerformRoleAction(role, 'edit_inventory') || canPerformRoleAction(role, 'manage_finance');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const filteredAdvances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return advances.filter((adv) => {
      if (statusFilter !== 'ALL' && adv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        adv.refNumber.toLowerCase().includes(q) ||
        adv.partyName.toLowerCase().includes(q) ||
        adv.partyType.toLowerCase().includes(q) ||
        adv.notes.toLowerCase().includes(q)
      );
    });
  }, [advances, search, statusFilter]);

  const summary = useMemo(() => {
    let totalAdvanced = 0;
    let totalReturned = 0;
    let netBalance = 0;
    for (const adv of advances) {
      totalAdvanced += adv.totalAdvanced;
      totalReturned += adv.totalWithdrawnOrRefunded;
      netBalance += adv.netAdvanceBalance;
    }
    return {
      count: advances.length,
      totalAdvanced,
      totalReturned,
      netBalance,
    };
  }, [advances]);

  const openCreateModal = () => {
    if (!canWrite) return;
    setSelectedAdvance(null);
    setPartyName('');
    setPartyType('Factory');
    setAmount('');
    setPaymentMethod('Bank Transfer');
    setAdvanceDate(getTodayISO());
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  const openStepModal = (adv: AdvanceRecord) => {
    if (!canWrite) return;
    setSelectedAdvance(adv);
    setStepType('Additional Advance');
    setStepAmount('');
    setStepMethod('Bank Transfer');
    setStepDate(getTodayISO());
    setStepNote('');
    setFormError('');
    setStepModalOpen(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const amt = parseFloat(amount);
    if (!partyName.trim()) {
      setFormError('Party / Factory name is required.');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Advance amount must be greater than zero.');
      return;
    }

    const initialStep: AdvanceTransactionStep = {
      id: `step-${Date.now()}`,
      date: advanceDate || getTodayISO(),
      type: 'Advance Given',
      amount: Math.round(amt * 100) / 100,
      paymentMethod,
      note: notes.trim() || 'Initial purchase advance given',
    };

    const record: AdvanceRecord = {
      id: `adv-${Date.now()}`,
      refNumber: generateNextCode('ADV-', advances.map((a) => a.refNumber)),
      date: advanceDate || getTodayISO(),
      partyName: partyName.trim(),
      partyType,
      totalAdvanced: Math.round(amt * 100) / 100,
      totalWithdrawnOrRefunded: 0,
      netAdvanceBalance: Math.round(amt * 100) / 100,
      status: 'Active',
      history: [initialStep],
      notes: notes.trim(),
    };

    onRecordAdvance(record);
    setModalOpen(false);
  };

  const handleStepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdvance) return;
    setFormError('');
    const amt = parseFloat(stepAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Amount must be greater than zero.');
      return;
    }

    const cleanAmt = Math.round(amt * 100) / 100;
    const newStep: AdvanceTransactionStep = {
      id: `step-${Date.now()}`,
      date: stepDate || getTodayISO(),
      type: stepType,
      amount: cleanAmt,
      paymentMethod: stepMethod,
      note: stepNote.trim(),
    };

    let nextTotalAdvanced = selectedAdvance.totalAdvanced;
    let nextTotalReturned = selectedAdvance.totalWithdrawnOrRefunded;

    if (stepType === 'Additional Advance') {
      nextTotalAdvanced = Math.round((nextTotalAdvanced + cleanAmt) * 100) / 100;
    } else {
      nextTotalReturned = Math.round((nextTotalReturned + cleanAmt) * 100) / 100;
    }

    const netBalance = Math.round(Math.max(0, nextTotalAdvanced - nextTotalReturned) * 100) / 100;
    const status: AdvanceRecord['status'] =
      netBalance <= 0
        ? 'Settled'
        : nextTotalReturned > 0
        ? 'Partially Refunded'
        : 'Active';

    const updated: AdvanceRecord = {
      ...selectedAdvance,
      totalAdvanced: nextTotalAdvanced,
      totalWithdrawnOrRefunded: nextTotalReturned,
      netAdvanceBalance: netBalance,
      status,
      history: [newStep, ...selectedAdvance.history],
    };

    onUpdateAdvance(updated);
    setStepModalOpen(false);
    setSelectedAdvance(null);
  };

  const handleExportXLSX = () => {
    exportRowsToExcel(
      'Purchase_Advances_Ledger',
      filteredAdvances.map((adv) => ({
        Ref: adv.refNumber,
        Date: formatDateDDMMYYYY(adv.date),
        Party_Name: adv.partyName,
        Party_Type: adv.partyType,
        Total_Advanced_BDT: adv.totalAdvanced,
        Total_Returned_BDT: adv.totalWithdrawnOrRefunded,
        Net_Balance_BDT: adv.netAdvanceBalance,
        Status: adv.status,
        Notes: adv.notes,
      })),
      'T_ONE_Purchase_Advances_Ledger.xlsx'
    );
  };

  const handleExportPDF = () => {
    exportTableToPDF(
      `${companyName} — Purchase Advances & Factory Deposits Ledger`,
      `Records: ${filteredAdvances.length} | Net Outstanding Advances: BDT ${formatNumber(summary.netBalance)}`,
      ['Ref', 'Date', 'Party Name', 'Type', 'Advanced (BDT)', 'Returned (BDT)', 'Net Balance (BDT)', 'Status'],
      filteredAdvances.map((adv) => [
        adv.refNumber,
        formatDateDDMMYYYY(adv.date),
        adv.partyName,
        adv.partyType,
        formatNumber(adv.totalAdvanced),
        formatNumber(adv.totalWithdrawnOrRefunded),
        formatNumber(adv.netAdvanceBalance),
        adv.status,
      ]),
      'T_ONE_Purchase_Advances.pdf'
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Advance Records</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">{summary.count}</div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Advanced Given</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-indigo-700 dark:text-indigo-300">{formatBDT(summary.totalAdvanced)}</div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Returned / Withdrawn</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400">{formatBDT(summary.totalReturned)}</div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Net Outstanding Advances</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-amber-700 dark:text-amber-400">{formatBDT(summary.netBalance)}</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="liquid-glass-card p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="liquid-glass-subsurface flex items-center gap-1 p-1">
              {(['ALL', 'Active', 'Partially Refunded', 'Settled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    statusFilter === st ? 'liquid-drop-tab-active' : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st === 'ALL' ? 'All Advances' : st}
                </button>
              ))}
            </div>

            <div className="relative w-full min-w-0 sm:w-60">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party name, ref, notes..."
                className="liquid-input w-full py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleExportXLSX} className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium">
              <FileSpreadsheet className="mr-1 inline h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> XLSX
            </button>
            <button type="button" onClick={handleExportPDF} className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium">
              <FileText className="mr-1 inline h-3.5 w-3.5" /> PDF
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={openCreateModal}
                className="liquid-drop-primary px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="mr-1 inline h-3.5 w-3.5" /> Give Purchase Advance
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Advances Table */}
      <div className="liquid-table-wrap overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="liquid-thead text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Advance Ref</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Party Name</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 text-right font-semibold">Advanced (BDT)</th>
                <th className="px-4 py-3 text-right font-semibold">Returned / Withdrawn</th>
                <th className="px-4 py-3 text-right font-semibold">Net Balance</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
              {filteredAdvances.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-xs text-slate-500">
                    No advance purchase or factory deposit records found.
                  </td>
                </tr>
              ) : (
                filteredAdvances.map((adv) => (
                  <tr key={adv.id} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                    <td className="px-4 py-3 font-mono-num font-bold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                      {adv.refNumber}
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDateDDMMYYYY(adv.date)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      <div>{adv.partyName}</div>
                      {adv.notes && <div className="text-[11px] text-slate-500 font-normal">{adv.notes}</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      <span className="rounded bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-700 dark:text-sky-300 text-[10px]">
                        {adv.partyType}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap">
                      {formatBDT(adv.totalAdvanced)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatBDT(adv.totalWithdrawnOrRefunded)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      {formatBDT(adv.netAdvanceBalance)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          adv.status === 'Settled'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {adv.status === 'Settled' && <CheckCircle2 className="h-3.5 w-3.5" />}
                        {adv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canWrite && adv.netAdvanceBalance > 0 && (
                          <button
                            type="button"
                            onClick={() => openStepModal(adv)}
                            className="liquid-drop-glass px-2.5 py-1 text-[11px] font-medium"
                          >
                            + Refund / Add
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(adv)}
                            aria-label={`Delete ${adv.refNumber}`}
                            className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Give Advance Modal */}
      {canWrite && modalOpen && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true">
          <div className="liquid-glass-modal liquid-modal-enter w-full max-w-lg p-5">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 className="text-base font-semibold">Give Advance Money to Purchase</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="liquid-drop-icon p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-3">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">Party / Factory Name *</label>
                  <input
                    type="text"
                    required
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="e.g. Factory Store / Supplier"
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Party Category</label>
                  <select
                    value={partyType}
                    onChange={(e) => setPartyType(e.target.value as any)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="Factory">Factory</option>
                    <option value="Supplier">Supplier</option>
                    <option value="Staff">Staff</option>
                    <option value="Marketing">Marketing Officer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Advance Amount (BDT) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option>Bank Transfer</option>
                    <option>Check</option>
                    <option>Cash</option>
                    <option>Mobile Banking</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Date</label>
                  <input
                    type="date"
                    value={advanceDate}
                    onChange={(e) => setAdvanceDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Notes / Purpose</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Advance for raw material purchase..."
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-white/60 pt-3 dark:border-slate-700/70">
                <button type="button" onClick={() => setModalOpen(false)} className="liquid-drop-glass px-4 py-2 text-xs font-medium">
                  Cancel
                </button>
                <button type="submit" className="liquid-drop-primary px-4 py-2 text-xs font-semibold text-white">
                  Save Advance Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund / Additional Advance Step Modal */}
      {canWrite && stepModalOpen && selectedAdvance && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true">
          <div className="liquid-glass-modal liquid-modal-enter w-full max-w-md p-5">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <div>
                <h3 className="text-sm font-bold">Manage Advance · {selectedAdvance.refNumber}</h3>
                <p className="text-[11px] text-slate-500">{selectedAdvance.partyName} (Balance: {formatBDT(selectedAdvance.netAdvanceBalance)})</p>
              </div>
              <button type="button" onClick={() => setStepModalOpen(false)} aria-label="Close modal" className="liquid-drop-icon p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleStepSubmit} className="mt-4 space-y-3">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium">Transaction Action</label>
                <select
                  value={stepType}
                  onChange={(e) => setStepType(e.target.value as any)}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                >
                  <option value="Withdrawal / Refund">Withdrawal / Refund (Money Returned)</option>
                  <option value="Additional Advance">Additional Advance (More Money Needed)</option>
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">Amount (BDT) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={stepAmount}
                    onChange={(e) => setStepAmount(e.target.value)}
                    placeholder="0.00"
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Method / Mode</label>
                  <select
                    value={stepMethod}
                    onChange={(e) => setStepMethod(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option>Bank Transfer</option>
                    <option>Cash</option>
                    <option>Check</option>
                    <option>Mobile Banking</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Date</label>
                  <input
                    type="date"
                    value={stepDate}
                    onChange={(e) => setStepDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Remarks / Details</label>
                  <input
                    type="text"
                    value={stepNote}
                    onChange={(e) => setStepNote(e.target.value)}
                    placeholder="Reason for return/additional..."
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-white/60 pt-3 dark:border-slate-700/70">
                <button type="button" onClick={() => setStepModalOpen(false)} className="liquid-drop-glass px-4 py-2 text-xs font-medium">
                  Cancel
                </button>
                <button type="submit" className="liquid-drop-primary px-4 py-2 text-xs font-semibold text-white">
                  Post Transaction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Advance Record"
        message={deleteTarget ? `Remove advance record "${deleteTarget.refNumber}" (${deleteTarget.partyName})?` : ''}
        confirmLabel="Delete"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteAdvance(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
