import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Edit2,
  FileSpreadsheet,
  FileText,
  Landmark,
  Package,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Language,
  PaymentStepRecord,
  Product,
  RawMaterial,
  StockTransaction,
  UserRole,
} from '../types/erp';
import {
  canPerformRoleAction,
  formatBDT,
  formatDateDDMMYYYY,
  formatNumber,
  generateNextCode,
  getTodayISO,
  summarizePaymentSteps,
} from '../utils/erpCalculations';
import { t } from '../utils/i18n';
import { exportRowsToExcel, exportTableToPDF } from '../services/exportService';
import { evaluateErpDecision, type ErpDecisionResult } from '../services/erpAiService';
import { ConfirmDialog } from './ConfirmDialog';

interface CustomCatalogDraft {
  name: string;
  unit: string;
  price: number;
  warehouse: string;
  initialStock: number;
}

interface PaymentStepFormDraft {
  uid: string;
  amount: string;
  date: string;
  time: string;
  paymentMethod: string;
  checkNumber: string;
  bankName: string;
  transactionId: string;
  note: string;
}

interface PurchaseManagerProps {
  transactions: StockTransaction[];
  rawMaterials: RawMaterial[];
  products: Product[];
  warehouses: string[];
  companyName: string;
  lang: Language;
  role: UserRole;
  onRecordPurchase: (tx: StockTransaction) => string | null;
  onUpdatePurchase: (tx: StockTransaction) => string | null;
  onCreateCustomCatalogItem?: (
    pool: 'raw_material' | 'product',
    draft: CustomCatalogDraft
  ) => string;
  onSettlePurchase?: (txId: string) => void;
  onDeletePurchase: (txId: string) => void;
}

const PAYMENT_METHOD_OPTIONS = [
  'Check',
  'Bank Transfer',
  'Cash',
  'Mobile Banking',
  'Other',
] as const;

function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function makeBlankPaymentStep(defaultDate?: string): PaymentStepFormDraft {
  return {
    uid: `pstep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    amount: '',
    date: defaultDate || getTodayISO(),
    time: getCurrentTimeHHMM(),
    paymentMethod: 'Check',
    checkNumber: '',
    bankName: '',
    transactionId: '',
    note: '',
  };
}

function mapRecordedStepToDraft(step: PaymentStepRecord, idx: number): PaymentStepFormDraft {
  return {
    uid: step.id || `pstep-existing-${idx}-${Date.now()}`,
    amount: step.amount > 0 ? String(step.amount) : '',
    date: step.date || getTodayISO(),
    time: step.time || '12:00',
    paymentMethod: step.paymentMethod || 'Check',
    checkNumber: step.checkNumber || '',
    bankName: step.bankName || '',
    transactionId: step.transactionId || '',
    note: step.note || '',
  };
}

function formatPaymentStepsSummaryText(tx: StockTransaction): string {
  if (!tx.paymentHistory || tx.paymentHistory.length === 0) {
    return tx.paidAmount > 0 ? `${formatBDT(tx.paidAmount)} (${tx.paymentStatus})` : 'Unpaid';
  }
  return tx.paymentHistory
    .map((s, idx) => {
      const parts = [`#${idx + 1}: ${formatNumber(s.amount)} BDT`];
      if (s.paymentMethod) parts.push(s.paymentMethod);
      if (s.checkNumber) parts.push(`Chk ${s.checkNumber}`);
      if (s.bankName) parts.push(s.bankName);
      if (s.transactionId) parts.push(`TxID ${s.transactionId}`);
      if (s.date) parts.push(`${formatDateDDMMYYYY(s.date)}${s.time ? ` ${s.time}` : ''}`);
      return parts.join(' · ');
    })
    .join(' | ');
}

export const PurchaseManager: React.FC<PurchaseManagerProps> = ({
  transactions,
  rawMaterials,
  products,
  warehouses,
  companyName,
  lang,
  role,
  onRecordPurchase,
  onUpdatePurchase,
  onCreateCustomCatalogItem,
  onDeletePurchase,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Paid' | 'Partial' | 'Pending'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<StockTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockTransaction | null>(null);
  const [formError, setFormError] = useState('');

  // Form state
  const [itemType, setItemType] = useState<'raw_material' | 'product'>('raw_material');
  const [useCustomItem, setUseCustomItem] = useState(false);
  const [itemId, setItemId] = useState(rawMaterials[0]?.id || '');
  const [customItemName, setCustomItemName] = useState('');
  const [customUnit, setCustomUnit] = useState('KG');
  const [saveToCatalog, setSaveToCatalog] = useState(false);
  const [quantity, setQuantity] = useState('100');
  const [bagQuantity, setBagQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('140');
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayISO());
  const [warehouse, setWarehouse] = useState(warehouses[0] || '');
  const [notes, setNotes] = useState('');
  const [paymentSteps, setPaymentSteps] = useState<PaymentStepFormDraft[]>([
    makeBlankPaymentStep(),
  ]);

  const paymentSectionRef = useRef<HTMLDivElement | null>(null);

  // AI Triage
  const [triageLabel, setTriageLabel] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState('');
  const [triageResult, setTriageResult] = useState<ErpDecisionResult | null>(null);
  const [triageOpen, setTriageOpen] = useState(false);

  const canWrite =
    canPerformRoleAction(role, 'edit_inventory') || canPerformRoleAction(role, 'manage_finance');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const purchaseTransactions = useMemo(
    () => transactions.filter((tx) => tx.type === 'Purchase'),
    [transactions]
  );

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchaseTransactions.filter((tx) => {
      if (statusFilter !== 'ALL' && tx.paymentStatus !== statusFilter) return false;
      if (!q) return true;
      const stepSearch = (tx.paymentHistory || [])
        .map((s) => `${s.checkNumber || ''} ${s.bankName || ''} ${s.transactionId || ''} ${s.note || ''}`)
        .join(' ')
        .toLowerCase();
      return (
        tx.refNumber.toLowerCase().includes(q) ||
        tx.itemName.toLowerCase().includes(q) ||
        tx.counterparty.toLowerCase().includes(q) ||
        tx.warehouse.toLowerCase().includes(q) ||
        stepSearch.includes(q)
      );
    });
  }, [purchaseTransactions, search, statusFilter]);

  const summary = useMemo(() => {
    let total = 0;
    let paid = 0;
    let due = 0;
    let bags = 0;
    for (const tx of filteredPurchases) {
      total += tx.totalAmount;
      paid += tx.paidAmount;
      due += Math.max(0, tx.totalAmount - tx.paidAmount);
      bags += tx.bagQuantity || 0;
    }
    return { count: filteredPurchases.length, total, paid, due, bags };
  }, [filteredPurchases]);

  const previewTotal = useMemo(() => {
    const q = parseFloat(quantity);
    const p = parseFloat(unitPrice);
    if (!Number.isFinite(q) || !Number.isFinite(p)) return 0;
    return Math.round(Math.max(0, q) * Math.max(0, p) * 100) / 100;
  }, [quantity, unitPrice]);

  const paymentSummary = useMemo(
    () => summarizePaymentSteps(paymentSteps, previewTotal),
    [paymentSteps, previewTotal]
  );

  const openCreateModal = () => {
    if (!canWrite) return;
    const today = getTodayISO();
    setEditingTx(null);
    setItemType('raw_material');
    const firstRm = rawMaterials[0];
    setUseCustomItem(!firstRm);
    setItemId(firstRm?.id || '');
    setCustomItemName(firstRm?.name || '');
    setCustomUnit(firstRm?.unit || 'KG');
    setSaveToCatalog(false);
    setQuantity('100');
    setBagQuantity('');
    setUnitPrice(firstRm ? String(firstRm.purchasePrice) : '0');
    setSupplierName(firstRm?.supplierName || '');
    setSupplierPhone(firstRm?.supplierContact || '');
    setPurchaseDate(today);
    setWarehouse(firstRm?.warehouse || warehouses[0] || '');
    setNotes('');
    setPaymentSteps([makeBlankPaymentStep(today)]);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (tx: StockTransaction, focusPayments = false) => {
    if (!canWrite) return;
    setEditingTx(tx);
    setItemType(tx.itemType);
    const matched =
      tx.itemType === 'raw_material'
        ? rawMaterials.some((r) => r.id === tx.itemId)
        : products.some((p) => p.id === tx.itemId);
    setUseCustomItem(!matched || tx.itemId.startsWith('custom-'));
    setItemId(matched ? tx.itemId : '');
    setCustomItemName(tx.itemName);
    setCustomUnit(tx.unit);
    setSaveToCatalog(false);
    setQuantity(String(tx.quantity));
    setBagQuantity(tx.bagQuantity && tx.bagQuantity > 0 ? String(tx.bagQuantity) : '');
    setUnitPrice(String(tx.unitPrice));
    setSupplierName(tx.counterparty);
    setSupplierPhone(tx.dealerPhone || '');
    setPurchaseDate(tx.date);
    setWarehouse(tx.warehouse || warehouses[0] || '');
    setNotes(tx.notes);

    const existingSteps: PaymentStepFormDraft[] =
      tx.paymentHistory && tx.paymentHistory.length > 0
        ? tx.paymentHistory.map((step, idx) => mapRecordedStepToDraft(step, idx))
        : tx.paidAmount > 0
        ? [
            {
              uid: `pstep-legacy-${Date.now()}`,
              amount: String(tx.paidAmount),
              date: tx.date || getTodayISO(),
              time: '12:00',
              paymentMethod: 'Cash',
              checkNumber: '',
              bankName: '',
              transactionId: '',
              note: 'Previously recorded payment',
            },
          ]
        : [];

    const hasRemainingDue = tx.totalAmount - tx.paidAmount > 0.01;
    if (existingSteps.length === 0) {
      setPaymentSteps([makeBlankPaymentStep(getTodayISO())]);
    } else if (hasRemainingDue) {
      // Automatically open next column so the next installment can be entered immediately
      setPaymentSteps([...existingSteps, makeBlankPaymentStep(getTodayISO())]);
    } else {
      setPaymentSteps(existingSteps);
    }

    setFormError('');
    setModalOpen(true);
    if (focusPayments) {
      window.setTimeout(() => {
        paymentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  };

  const switchToCustomOption = () => {
    setUseCustomItem(true);
    // When switching to Create New Custom Option from catalog during Edit or Create,
    // allow immediate entry without losing the ability to type a brand-new custom name.
    if (!editingTx && !itemId) return;
  };

  const updatePaymentStepField = (
    uid: string,
    field: keyof Omit<PaymentStepFormDraft, 'uid'>,
    value: string
  ) => {
    setPaymentSteps((prev) => {
      const updated = prev.map((step, idx) => {
        if (step.uid !== uid) return step;
        const nextStep = { ...step, [field]: value };
        // If changing amount on the last slot to a positive value, check if next column should open
        return nextStep;
      });

      if (field === 'amount') {
        const lastIdx = updated.length - 1;
        const lastStep = updated[lastIdx];
        if (lastStep && lastStep.uid === uid) {
          const enteredAmt = parseFloat(value);
          const totalEntered = updated.reduce((sum, s) => {
            const v = parseFloat(s.amount);
            return sum + (Number.isFinite(v) && v > 0 ? v : 0);
          }, 0);
          const hasAnotherOpenBlank = updated.slice(0, -1).some((s) => !(parseFloat(s.amount) > 0));
          // Open next column automatically after entering an amount in the current payment step
          if (
            Number.isFinite(enteredAmt) &&
            enteredAmt > 0 &&
            !hasAnotherOpenBlank &&
            (previewTotal <= 0 || totalEntered < previewTotal - 0.01)
          ) {
            return [...updated, makeBlankPaymentStep(purchaseDate || getTodayISO())];
          }
        }
      }
      return updated;
    });
  };

  const addPaymentStepColumn = () => {
    setPaymentSteps((prev) => [...prev, makeBlankPaymentStep(purchaseDate || getTodayISO())]);
  };

  const removePaymentStepColumn = (uid: string) => {
    setPaymentSteps((prev) => {
      const filtered = prev.filter((s) => s.uid !== uid);
      return filtered.length > 0 ? filtered : [makeBlankPaymentStep(purchaseDate || getTodayISO())];
    });
  };

  const fillRemainingIntoStep = (uid: string) => {
    const otherPaid = paymentSteps.reduce((sum, s) => {
      if (s.uid === uid) return sum;
      const v = parseFloat(s.amount);
      return sum + (Number.isFinite(v) && v > 0 ? v : 0);
    }, 0);
    const remaining = Math.max(0, Math.round((previewTotal - otherPaid) * 100) / 100);
    if (remaining <= 0) return;
    setPaymentSteps((prev) =>
      prev.map((s) => (s.uid === uid ? { ...s, amount: String(remaining) } : s))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const qty = parseFloat(quantity);
    const price = parseFloat(unitPrice);
    const bags = bagQuantity.trim() === '' ? 0 : parseFloat(bagQuantity);

    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Quantity must be greater than zero.');
      return;
    }
    if (bagQuantity.trim() !== '' && (!Number.isFinite(bags) || bags < 0)) {
      setFormError('Bag quantity must be zero or positive.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError('Unit price must be non-negative.');
      return;
    }

    for (let i = 0; i < paymentSteps.length; i += 1) {
      const raw = paymentSteps[i].amount.trim();
      if (raw !== '') {
        const val = parseFloat(raw);
        if (!Number.isFinite(val) || val < 0) {
          setFormError(`Payment Step #${i + 1} amount must be zero or positive.`);
          return;
        }
      }
    }

    const total = Math.round(qty * price * 100) / 100;
    const stepCalc = summarizePaymentSteps(paymentSteps, total);
    if (stepCalc.overpaid) {
      setFormError(
        `Total across payment steps (${formatBDT(stepCalc.rawTotalPaid)}) exceeds Purchase Total (${formatBDT(total)}).`
      );
      return;
    }

    let resolvedId = itemId;
    let resolvedName = customItemName.trim();
    let resolvedUnit = customUnit.trim() || (itemType === 'raw_material' ? 'KG' : 'PCS');

    if (useCustomItem) {
      if (!resolvedName) {
        setFormError('Please enter custom item name.');
        return;
      }
      if (saveToCatalog && onCreateCustomCatalogItem) {
        resolvedId = onCreateCustomCatalogItem(itemType, {
          name: resolvedName,
          unit: resolvedUnit,
          price,
          warehouse,
          initialStock: 0,
        });
      } else {
        resolvedId = editingTx?.itemId.startsWith('custom-')
          ? editingTx.itemId
          : `custom-${Date.now()}`;
      }
    } else {
      const cat =
        itemType === 'raw_material'
          ? rawMaterials.find((r) => r.id === itemId)
          : products.find((p) => p.id === itemId);
      if (!cat) {
        setFormError('Select a valid catalog item or switch to Create New Custom Option.');
        return;
      }
      resolvedId = cat.id;
      resolvedName = resolvedName || cat.name;
      resolvedUnit = resolvedUnit || cat.unit;
    }

    const payload: StockTransaction = {
      id: editingTx ? editingTx.id : `pur-${Date.now()}`,
      refNumber: editingTx
        ? editingTx.refNumber
        : generateNextCode('PUR-', transactions.map((t) => t.refNumber)),
      date: purchaseDate || getTodayISO(),
      type: 'Purchase',
      itemType,
      itemId: resolvedId,
      itemName: resolvedName,
      quantity: qty,
      bagQuantity: bags > 0 ? Math.round(bags * 100) / 100 : undefined,
      unit: resolvedUnit,
      unitPrice: price,
      totalAmount: total,
      counterparty: supplierName.trim() || 'Supplier',
      dealerPhone: supplierPhone.trim(),
      paymentStatus: stepCalc.paymentStatus,
      paidAmount: stepCalc.paidAmount,
      paymentHistory: stepCalc.normalizedSteps,
      warehouse: warehouse || warehouses[0] || '',
      notes: notes.trim(),
    };

    const err = editingTx ? onUpdatePurchase(payload) : onRecordPurchase(payload);
    if (err) {
      setFormError(err);
      return;
    }
    setModalOpen(false);
  };

  const handleExportXLSX = () => {
    exportRowsToExcel(
      'Purchases_Register',
      filteredPurchases.map((tx) => ({
        Ref: tx.refNumber,
        Date: formatDateDDMMYYYY(tx.date),
        Pool: tx.itemType === 'raw_material' ? 'Raw Material' : 'Product',
        Item: tx.itemName,
        Supplier: tx.counterparty,
        Quantity: tx.quantity,
        Unit: tx.unit,
        Bags: tx.bagQuantity || 0,
        Unit_Cost_BDT: tx.unitPrice,
        Total_BDT: tx.totalAmount,
        Paid_BDT: tx.paidAmount,
        Payable_Due_BDT: Math.max(0, tx.totalAmount - tx.paidAmount),
        Status: tx.paymentStatus,
        Payment_Steps_Details: formatPaymentStepsSummaryText(tx),
      })),
      'T_ONE_Purchases_Register.xlsx'
    );
  };

  const handleExportPDF = () => {
    exportTableToPDF(
      `${companyName} — Purchases & Supplier Buying Register`,
      `Orders: ${filteredPurchases.length} | Total Value: BDT ${formatNumber(summary.total)} | Total Bags: ${formatNumber(summary.bags, 0)}`,
      ['Ref', 'Date', 'Item', 'Supplier', 'Qty / Bags', 'Total (BDT)', 'Paid / Steps', 'Status'],
      filteredPurchases.map((tx) => [
        tx.refNumber,
        formatDateDDMMYYYY(tx.date),
        tx.itemName,
        tx.counterparty,
        `${tx.quantity} ${tx.unit}${tx.bagQuantity ? ` (${tx.bagQuantity} Bags)` : ''}`,
        formatNumber(tx.totalAmount),
        `${formatNumber(tx.paidAmount)} (${tx.paymentHistory?.length || (tx.paidAmount > 0 ? 1 : 0)} steps)`,
        tx.paymentStatus,
      ]),
      'T_ONE_Purchases_Register.pdf'
    );
  };

  const runDecisionTriage = async (tx: StockTransaction) => {
    setTriageLabel(tx.refNumber);
    setTriageResult(null);
    setTriageError('');
    setTriageLoading(true);
    setTriageOpen(true);
    try {
      const result = await evaluateErpDecision(
        'transaction',
        tx as unknown as Record<string, unknown>,
        {
          totalProducts: products.length,
          totalRawMaterials: rawMaterials.length,
          currency: 'BDT',
        }
      );
      setTriageResult(result);
    } catch (err) {
      setTriageError(err instanceof Error ? err.message : 'Unable to run AI Triage.');
    } finally {
      setTriageLoading(false);
    }
  };

  const bagQtyNum = parseFloat(bagQuantity);
  const perBagCost =
    Number.isFinite(bagQtyNum) && bagQtyNum > 0 && previewTotal > 0
      ? previewTotal / bagQtyNum
      : 0;

  return (
    <div className="space-y-5">
      {/* Dedicated Purchases KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Purchase Entries
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
              {summary.count}
            </span>
            {summary.bags > 0 && (
              <span className="font-mono-num text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                {formatNumber(summary.bags, 0)} Bags
              </span>
            )}
          </div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Purchased
          </div>
          <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
            {formatBDT(summary.total)}
          </div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Paid to Suppliers
          </div>
          <div className="mt-1 font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {formatBDT(summary.paid)}
          </div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Supplier Payable Due
          </div>
          <div className="mt-1 font-mono-num text-lg font-bold text-amber-700 dark:text-amber-400">
            {formatBDT(summary.due)}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="liquid-glass-card p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="liquid-glass-subsurface flex items-center gap-1 p-1">
              {(['ALL', 'Paid', 'Partial', 'Pending'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    statusFilter === st
                      ? 'liquid-drop-tab-active'
                      : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st === 'ALL' ? 'All Purchases' : st}
                </button>
              ))}
            </div>

            <div className="relative w-full min-w-0 sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ref, item, check, bank, TxID..."
                aria-label="Search purchase orders"
                className="liquid-input w-full py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportXLSX}
              className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium"
            >
              <FileSpreadsheet className="mr-1 inline h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />{' '}
              XLSX
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium"
            >
              <FileText className="mr-1 inline h-3.5 w-3.5" /> PDF
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={openCreateModal}
                className="liquid-drop-primary px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="mr-1 inline h-3.5 w-3.5" /> New Purchase Entry
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Purchases Table */}
      <div className="liquid-table-wrap overflow-hidden">
        {/* Mobile Cards */}
        <div className="divide-y divide-sky-900/15 dark:divide-slate-700/60 md:hidden">
          {filteredPurchases.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No purchase entries found.
            </div>
          ) : (
            filteredPurchases.map((tx) => {
              const due = Math.max(0, tx.totalAmount - tx.paidAmount);
              const stepsCount = tx.paymentHistory?.length || (tx.paidAmount > 0 ? 1 : 0);
              const latestStep = tx.paymentHistory?.[tx.paymentHistory.length - 1];
              return (
                <div key={tx.id} className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num font-bold text-indigo-700 dark:text-indigo-300">
                          {tx.refNumber}
                        </span>
                        {tx.itemId.startsWith('custom-') && (
                          <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                            Custom
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {tx.itemName}
                      </div>
                      <div className="text-[11px] text-slate-500">Supplier: {tx.counterparty}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num font-bold">{formatBDT(tx.totalAmount)}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateDDMMYYYY(tx.date)}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div>
                      <span className="font-mono-num font-medium">
                        {formatNumber(tx.quantity, 2)} {tx.unit}
                      </span>
                      {tx.bagQuantity && tx.bagQuantity > 0 ? (
                        <span className="ml-1.5 rounded bg-sky-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                          {formatNumber(tx.bagQuantity, 0)} Bags
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {due > 0 ? (
                        <button
                          type="button"
                          onClick={() => openEditModal(tx, true)}
                          className="liquid-drop-glass px-2 py-0.5 text-[11px] font-medium"
                        >
                          + Pay Step (Due {formatBDT(due)})
                        </button>
                      ) : (
                        <span className="font-semibold text-emerald-600">
                          Paid ({stepsCount} {stepsCount === 1 ? 'step' : 'steps'})
                        </span>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openEditModal(tx)}
                          aria-label={`Edit ${tx.refNumber}`}
                          className="liquid-drop-icon p-1.5"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          aria-label={`Delete ${tx.refNumber}`}
                          className="liquid-drop-icon p-1.5 text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {latestStep && (
                    <div className="rounded-lg bg-white/40 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
                      Latest: {latestStep.paymentMethod || 'Payment'}{' '}
                      {latestStep.checkNumber ? `· Chk #${latestStep.checkNumber}` : ''}{' '}
                      {latestStep.bankName ? `· ${latestStep.bankName}` : ''}{' '}
                      {latestStep.transactionId ? `· TxID: ${latestStep.transactionId}` : ''}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="liquid-thead text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-2.5 py-3 font-semibold whitespace-nowrap">Ref</th>
                <th className="px-2.5 py-3 font-semibold whitespace-nowrap">Date</th>
                <th className="px-2.5 py-3 font-semibold">Item</th>
                <th className="px-2.5 py-3 font-semibold">Supplier</th>
                <th className="px-2.5 py-3 text-right font-semibold whitespace-nowrap">Qty / Bags</th>
                <th className="px-2.5 py-3 text-right font-semibold whitespace-nowrap">Unit Cost</th>
                <th className="px-2.5 py-3 text-right font-semibold whitespace-nowrap">Total (BDT)</th>
                <th className="px-2.5 py-3 font-semibold">Payment Steps</th>
                <th className="px-2.5 py-3 text-right font-semibold whitespace-nowrap">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-xs text-slate-500">
                    No purchase entries recorded yet.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((tx) => {
                  const due = Math.max(0, tx.totalAmount - tx.paidAmount);
                  const steps = tx.paymentHistory || [];
                  const effectiveStepCount = steps.length > 0 ? steps.length : tx.paidAmount > 0 ? 1 : 0;
                  const latest = steps[steps.length - 1];
                  return (
                    <tr
                      key={tx.id}
                      className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45"
                    >
                      <td className="px-2.5 py-3 font-mono-num font-bold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                        {tx.refNumber}
                      </td>
                      <td className="px-2.5 py-3 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDateDDMMYYYY(tx.date)}
                      </td>
                      <td className="max-w-[165px] px-2.5 py-3">
                        <div className="flex flex-wrap items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                          <span className="truncate">{tx.itemName}</span>
                          {tx.itemId.startsWith('custom-') && (
                            <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-slate-500" title={tx.warehouse}>
                          {tx.warehouse}
                        </div>
                      </td>
                      <td className="max-w-[130px] px-2.5 py-3 text-slate-700 dark:text-slate-200">
                        <div className="truncate font-medium" title={tx.counterparty}>
                          {tx.counterparty}
                        </div>
                        {tx.dealerPhone && (
                          <div className="truncate text-[11px] text-slate-500">{tx.dealerPhone}</div>
                        )}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono-num whitespace-nowrap">
                        <div>
                          {formatNumber(tx.quantity, 2)} {tx.unit}
                        </div>
                        {tx.bagQuantity && tx.bagQuantity > 0 ? (
                          <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                            {formatNumber(tx.bagQuantity, 0)} Bags
                          </div>
                        ) : null}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono-num whitespace-nowrap">
                        {formatBDT(tx.unitPrice)}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono-num font-bold whitespace-nowrap">
                        {formatBDT(tx.totalAmount)}
                      </td>
                      <td className="max-w-[195px] px-2.5 py-3">
                        {tx.paymentStatus === 'Paid' ? (
                          <div>
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                              {effectiveStepCount > 0 && (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  ({effectiveStepCount} {effectiveStepCount === 1 ? 'step' : 'steps'})
                                </span>
                              )}
                            </span>
                            {latest && (
                              <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400" title={formatPaymentStepsSummaryText(tx)}>
                                {latest.paymentMethod || 'Cash'}
                                {latest.checkNumber ? ` · Chk ${latest.checkNumber}` : ''}
                                {latest.bankName ? ` · ${latest.bankName}` : ''}
                                {latest.transactionId ? ` · ${latest.transactionId}` : ''}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
                              <span className="font-mono-num font-medium text-amber-700 dark:text-amber-400">
                                Due {formatBDT(due)}
                              </span>
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(tx, true)}
                                  className="liquid-drop-glass px-2 py-0.5 text-[11px] font-medium"
                                >
                                  + Pay Step
                                </button>
                              )}
                            </div>
                            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400" title={formatPaymentStepsSummaryText(tx)}>
                              Paid {formatBDT(tx.paidAmount)} · {effectiveStepCount}{' '}
                              {effectiveStepCount === 1 ? 'step' : 'steps'}
                              {latest?.checkNumber ? ` · Chk ${latest.checkNumber}` : ''}
                              {latest?.bankName ? ` · ${latest.bankName}` : ''}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => runDecisionTriage(tx)}
                            aria-label={`AI Triage ${tx.refNumber}`}
                            className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openEditModal(tx)}
                              aria-label={`Edit ${tx.refNumber}`}
                              className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(tx)}
                              aria-label={`Void ${tx.refNumber}`}
                              className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Purchase Modal */}
      {canWrite && modalOpen && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden">
            <div className="flex shrink-0 items-center justify-between border-b border-white/60 px-4 py-3 sm:px-6 dark:border-slate-700/70">
              <div>
                <h3 id="purchase-modal-title" className="text-base font-semibold">
                  {editingTx ? `Edit Purchase (${editingTx.refNumber})` : 'Record New Purchase'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Select catalog or create custom option, set bag quantity, and log multi-step bank/check payments
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close purchase modal"
                className="liquid-drop-icon p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                {formError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200">
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pur-pool" className="block text-xs font-medium">
                      Inventory Pool
                    </label>
                    <select
                      id="pur-pool"
                      value={itemType}
                      onChange={(e) => {
                        const next = e.target.value as 'raw_material' | 'product';
                        setItemType(next);
                        const first = next === 'raw_material' ? rawMaterials[0] : products[0];
                        setItemId(first?.id || '');
                        if (first && !useCustomItem) {
                          setCustomItemName(first.name);
                          setCustomUnit(first.unit);
                          setUnitPrice(
                            String(
                              next === 'raw_material'
                                ? (first as RawMaterial).purchasePrice
                                : (first as Product).productionCost
                            )
                          );
                        }
                      }}
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    >
                      <option value="raw_material">Raw Material</option>
                      <option value="product">Finished Product</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="pur-warehouse" className="block text-xs font-medium">
                      Receiving Warehouse
                    </label>
                    <select
                      id="pur-warehouse"
                      value={warehouse}
                      onChange={(e) => setWarehouse(e.target.value)}
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    >
                      {warehouses.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Item Selection + Create New Custom Option */}
                <div className="liquid-glass-subsurface space-y-2.5 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Item Selection</span>
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setUseCustomItem(false);
                          if (!itemId) {
                            const first =
                              itemType === 'raw_material' ? rawMaterials[0] : products[0];
                            if (first) {
                              setItemId(first.id);
                              setCustomItemName(first.name);
                              setCustomUnit(first.unit);
                              setUnitPrice(
                                String(
                                  itemType === 'raw_material'
                                    ? (first as RawMaterial).purchasePrice
                                    : (first as Product).productionCost
                                )
                              );
                            }
                          }
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                          !useCustomItem ? 'liquid-drop-tab-active' : 'liquid-drop-tab'
                        }`}
                      >
                        Catalog Item
                      </button>
                      <button
                        type="button"
                        onClick={switchToCustomOption}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                          useCustomItem ? 'liquid-drop-tab-active' : 'liquid-drop-tab'
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                        Create New Custom Option
                      </button>
                    </div>
                  </div>

                  {!useCustomItem && (
                    <select
                      aria-label="Select catalog item"
                      value={itemId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setItemId(nextId);
                        const found =
                          itemType === 'raw_material'
                            ? rawMaterials.find((r) => r.id === nextId)
                            : products.find((p) => p.id === nextId);
                        if (found) {
                          setCustomItemName(found.name);
                          setCustomUnit(found.unit);
                          setUnitPrice(
                            String(
                              itemType === 'raw_material'
                                ? (found as RawMaterial).purchasePrice
                                : (found as Product).productionCost
                            )
                          );
                          if (found.warehouse) setWarehouse(found.warehouse);
                        }
                      }}
                      className="liquid-input w-full px-2.5 py-2 text-xs"
                    >
                      {(itemType === 'raw_material' ? rawMaterials : products).map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.code} · {it.name} (Stock: {it.currentStock} {it.unit})
                        </option>
                      ))}
                    </select>
                  )}

                  {useCustomItem && (
                    <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-3 py-1.5 text-[11px] font-medium text-indigo-800 dark:text-indigo-200">
                      Custom Option Active: Enter any new custom purchase item name and unit below.
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label htmlFor="pur-item-name" className="sr-only">
                        Item Name
                      </label>
                      <input
                        id="pur-item-name"
                        type="text"
                        value={customItemName}
                        onChange={(e) => setCustomItemName(e.target.value)}
                        placeholder={
                          useCustomItem ? 'Enter new custom item name *' : 'Item name *'
                        }
                        className="liquid-input w-full px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="pur-item-unit" className="sr-only">
                        Unit
                      </label>
                      <input
                        id="pur-item-unit"
                        type="text"
                        value={customUnit}
                        onChange={(e) => setCustomUnit(e.target.value)}
                        placeholder="Unit (KG, PCS, Bag)"
                        className="liquid-input w-full px-2.5 py-2 text-xs"
                      />
                    </div>
                  </div>

                  {useCustomItem && onCreateCustomCatalogItem && (
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={saveToCatalog}
                        onChange={(e) => setSaveToCatalog(e.target.checked)}
                      />
                      <span>Save this new custom item to catalog</span>
                    </label>
                  )}
                </div>

                {/* Quantity, Bag Quantity & Unit Cost */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="pur-qty" className="block text-xs font-medium">
                      Qty ({customUnit || 'Units'}) *
                    </label>
                    <input
                      id="pur-qty"
                      type="number"
                      step="0.01"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="liquid-input mt-1 w-full px-2.5 py-2 font-mono-num text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pur-bag-qty"
                      className="flex items-center gap-1 text-xs font-medium"
                    >
                      <Package className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Bag Quantity (Bags)</span>
                    </label>
                    <input
                      id="pur-bag-qty"
                      type="number"
                      step="0.01"
                      min="0"
                      value={bagQuantity}
                      onChange={(e) => setBagQuantity(e.target.value)}
                      placeholder="e.g. 25"
                      className="liquid-input mt-1 w-full px-2.5 py-2 font-mono-num text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="pur-unit-cost" className="block text-xs font-medium">
                      Unit Cost (BDT)
                    </label>
                    <input
                      id="pur-unit-cost"
                      type="number"
                      step="0.01"
                      value={unitPrice}
                      onChange={(e) => setUnitPrice(e.target.value)}
                      className="liquid-input mt-1 w-full px-2.5 py-2 font-mono-num text-xs"
                    />
                  </div>
                </div>

                <div className="liquid-glass-subsurface flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      Calculated Purchase Total:{' '}
                      <strong className="font-mono-num text-sm">{formatBDT(previewTotal)}</strong>
                    </span>
                    {Number.isFinite(bagQtyNum) && bagQtyNum > 0 && (
                      <span className="rounded-lg bg-sky-500/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        {formatNumber(bagQtyNum, 0)} Bags · {formatBDT(perBagCost)} / Bag
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                    Paid: <strong className="text-emerald-700 dark:text-emerald-400">{formatBDT(paymentSummary.paidAmount)}</strong> ·
                    Due: <strong className="text-amber-700 dark:text-amber-400">{formatBDT(paymentSummary.dueAmount)}</strong>
                  </span>
                </div>

                {/* Supplier & Date Details */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label htmlFor="pur-supplier" className="block text-xs font-medium">
                      Supplier Name *
                    </label>
                    <input
                      id="pur-supplier"
                      type="text"
                      required
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="pur-supplier-phone" className="block text-xs font-medium">
                      Supplier Contact
                    </label>
                    <input
                      id="pur-supplier-phone"
                      type="text"
                      value={supplierPhone}
                      onChange={(e) => setSupplierPhone(e.target.value)}
                      placeholder="Mobile / Phone"
                      className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="pur-date" className="block text-xs font-medium">
                      Purchase Date
                    </label>
                    <input
                      id="pur-date"
                      type="date"
                      value={purchaseDate}
                      onChange={(e) => setPurchaseDate(e.target.value)}
                      className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="pur-notes" className="block text-xs font-medium">
                      Order Notes / Lot Ref
                    </label>
                    <input
                      id="pur-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Challan, freight, remarks"
                      className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Progressive Multi-Step Payments Section */}
                <div
                  ref={paymentSectionRef}
                  className="liquid-glass-subsurface space-y-3 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <CreditCard className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>Multi-Step Payments & Check / Bank Details</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Enter a payment amount in Step 1 to automatically open the next payment step column. Record Date, Time, Check No, Bank Name, Transaction ID & Details.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                          paymentSummary.paymentStatus === 'Paid'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : paymentSummary.paymentStatus === 'Partial'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-slate-500/15 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Status: {paymentSummary.paymentStatus}
                      </span>
                      <button
                        type="button"
                        onClick={addPaymentStepColumn}
                        className="liquid-drop-glass inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <Plus className="h-3 w-3" /> Add Payment Step
                      </button>
                    </div>
                  </div>

                  {/* Responsive Multi-Column Payment Steps Grid */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {paymentSteps.map((step, index) => {
                      const stepAmt = parseFloat(step.amount);
                      const hasValue = Number.isFinite(stepAmt) && stepAmt > 0;
                      return (
                        <div
                          key={step.uid}
                          data-testid={`payment-step-col-${index + 1}`}
                          className="rounded-2xl border border-white/60 bg-white/45 p-3 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/45"
                        >
                          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2 dark:border-slate-700/70">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-indigo-600 px-1.5 font-mono-num text-[11px] font-bold text-white">
                                #{index + 1}
                              </span>
                              <span className="text-xs font-semibold">
                                Payment Step {index + 1}
                              </span>
                              {hasValue && (
                                <span className="font-mono-num text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  ({formatBDT(stepAmt)})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {!hasValue && paymentSummary.dueAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => fillRemainingIntoStep(step.uid)}
                                  className="liquid-drop-glass px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300"
                                >
                                  Fill Due ({formatNumber(paymentSummary.dueAmount, 0)})
                                </button>
                              )}
                              {paymentSteps.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removePaymentStepColumn(step.uid)}
                                  aria-label={`Remove payment step ${index + 1}`}
                                  className="liquid-drop-icon p-1 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div>
                              <label
                                htmlFor={`pstep-amt-${step.uid}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                Amount (BDT)
                              </label>
                              <input
                                id={`pstep-amt-${step.uid}`}
                                type="number"
                                step="0.01"
                                min="0"
                                value={step.amount}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'amount', e.target.value)
                                }
                                placeholder="0.00"
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 font-mono-num text-xs"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`pstep-method-${step.uid}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                Payment On (Method)
                              </label>
                              <select
                                id={`pstep-method-${step.uid}`}
                                value={step.paymentMethod}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'paymentMethod', e.target.value)
                                }
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 text-xs"
                              >
                                {PAYMENT_METHOD_OPTIONS.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label
                                htmlFor={`pstep-date-${step.uid}`}
                                className="flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                <CalendarClock className="h-3 w-3" />
                                <span>Payment Date</span>
                              </label>
                              <input
                                id={`pstep-date-${step.uid}`}
                                type="date"
                                value={step.date}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'date', e.target.value)
                                }
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`pstep-time-${step.uid}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                Payment Time
                              </label>
                              <input
                                id={`pstep-time-${step.uid}`}
                                type="time"
                                value={step.time}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'time', e.target.value)
                                }
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 font-mono-num text-xs"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`pstep-chk-${step.uid}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                Check Number
                              </label>
                              <input
                                id={`pstep-chk-${step.uid}`}
                                type="text"
                                value={step.checkNumber}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'checkNumber', e.target.value)
                                }
                                placeholder="e.g. CHK-449012"
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`pstep-bank-${step.uid}`}
                                className="flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                <Landmark className="h-3 w-3" />
                                <span>Bank Name</span>
                              </label>
                              <input
                                id={`pstep-bank-${step.uid}`}
                                type="text"
                                value={step.bankName}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'bankName', e.target.value)
                                }
                                placeholder="e.g. Dutch-Bangla Bank"
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 text-xs"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`pstep-txid-${step.uid}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                Transaction ID / Ref
                              </label>
                              <input
                                id={`pstep-txid-${step.uid}`}
                                type="text"
                                value={step.transactionId}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'transactionId', e.target.value)
                                }
                                placeholder="e.g. TXN-882104"
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 font-mono-num text-xs"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`pstep-note-${step.uid}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                              >
                                Details / Check & Payee Remarks
                              </label>
                              <input
                                id={`pstep-note-${step.uid}`}
                                type="text"
                                value={step.note}
                                onChange={(e) =>
                                  updatePaymentStepField(step.uid, 'note', e.target.value)
                                }
                                placeholder="Branch, bearer, clearance details..."
                                className="liquid-input mt-0.5 w-full px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/60 px-4 py-3 sm:px-6 dark:border-slate-700/70">
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Recorded Steps: <strong>{paymentSummary.normalizedSteps.length}</strong> · Paid:{' '}
                  <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                    {formatBDT(paymentSummary.paidAmount)}
                  </strong>{' '}
                  · Remaining Due:{' '}
                  <strong className="font-mono-num text-amber-700 dark:text-amber-400">
                    {formatBDT(paymentSummary.dueAmount)}
                  </strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="liquid-drop-glass px-4 py-2 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="liquid-drop-primary px-4 py-2 text-xs font-semibold text-white"
                  >
                    {editingTx ? 'Save Changes' : 'Record Purchase'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {triageOpen && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="liquid-glass-modal w-full max-w-md p-5">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700">
              <h3 className="text-sm font-bold">AI Triage · {triageLabel}</h3>
              <button
                type="button"
                onClick={() => setTriageOpen(false)}
                aria-label="Close triage modal"
                className="liquid-drop-icon p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 text-xs">
              {triageLoading && <p className="text-slate-500">Analyzing purchase entry...</p>}
              {triageError && <p className="text-rose-600">{triageError}</p>}
              {triageResult && (
                <div className="space-y-2">
                  <div>
                    Routing Priority:{' '}
                    <strong>{triageResult.routingPriority?.choice || 'Standard'}</strong>
                  </div>
                  <div>
                    Risk Score:{' '}
                    <strong>
                      {triageResult.operationalRisk?.score ?? 0}/
                      {triageResult.operationalRisk?.maxScore ?? 3}
                    </strong>
                  </div>
                  <div>
                    Approval Needed:{' '}
                    <strong>{triageResult.approvalRequired?.recommended ? 'Yes' : 'No'}</strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Void Purchase Entry & Reverse Stock"
        message={
          deleteTarget
            ? `Void purchase "${deleteTarget.refNumber}" (${deleteTarget.itemName})? Added stock will be reversed.`
            : ''
        }
        confirmLabel="Void Purchase"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeletePurchase(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
