import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Edit2,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import type {
  ExpenseRecord,
  Language,
  Product,
  RawMaterial,
  StockTransaction,
  TransactionType,
  UserRole,
} from '../types/erp';
import {
  canPerformRoleAction,
  formatBDT,
  formatDateDDMMYYYY,
  formatNumber,
  generateNextCode,
  getTodayISO,
  type WarehouseTransferInput,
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

interface TransactionsLedgerProps {
  transactions: StockTransaction[];
  expenses: ExpenseRecord[];
  rawMaterials: RawMaterial[];
  products: Product[];
  warehouses: string[];
  lang: Language;
  role: UserRole;
  onRecordTransaction: (tx: StockTransaction) => string | null | void;
  onUpdateTransaction?: (tx: StockTransaction) => string | null;
  onCreateCustomCatalogItem?: (
    pool: 'raw_material' | 'product',
    draft: CustomCatalogDraft
  ) => string;
  onSettleTransaction: (txId: string) => void;
  onDeleteTransaction?: (txId: string) => void;
  onRecordExpense: (exp: ExpenseRecord) => void;
  onUpdateExpense?: (exp: ExpenseRecord) => string | null;
  onDeleteExpense?: (expId: string) => void;
  onTransferStock?: (input: WarehouseTransferInput) => string | null;
  onAddWarehouse?: (name: string) => void;
}

export const TransactionsLedger: React.FC<TransactionsLedgerProps> = ({
  transactions,
  expenses,
  rawMaterials,
  products,
  warehouses,
  lang,
  role,
  onRecordTransaction,
  onUpdateTransaction,
  onCreateCustomCatalogItem,
  onSettleTransaction,
  onDeleteTransaction,
  onRecordExpense,
  onUpdateExpense,
  onDeleteExpense,
  onTransferStock,
  onAddWarehouse,
}) => {
  const [tab, setTab] = useState<'all' | 'damage' | 'expenses'>('all');
  const [search, setSearch] = useState('');
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<StockTransaction | null>(null);
  const [editingExp, setEditingExp] = useState<ExpenseRecord | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<StockTransaction | null>(null);
  const [deleteExpTarget, setDeleteExpTarget] = useState<ExpenseRecord | null>(null);
  const [formError, setFormError] = useState('');

  // AI Decision Triage state
  const [triageTargetLabel, setTriageTargetLabel] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState('');
  const [triageResult, setTriageResult] = useState<ErpDecisionResult | null>(null);
  const [triageModalOpen, setTriageModalOpen] = useState(false);

  // Transaction form (Stock Movements & Damage/Wastage only)
  const [txType, setTxType] = useState<TransactionType>('Stock In');
  const [itemType, setItemType] = useState<'raw_material' | 'product'>('raw_material');
  const [useCustomItem, setUseCustomItem] = useState(false);
  const [itemId, setItemId] = useState(rawMaterials[0]?.id || '');
  const [customItemName, setCustomItemName] = useState('');
  const [customUnit, setCustomUnit] = useState('PCS');
  const [saveToCatalog, setSaveToCatalog] = useState(false);
  const [quantity, setQuantity] = useState('100');
  const [unitPrice, setUnitPrice] = useState('140');
  const [counterparty, setCounterparty] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [txDate, setTxDate] = useState(getTodayISO());
  const [warehouse, setWarehouse] = useState(warehouses[0] || '');
  const [notes, setNotes] = useState('');

  // Expense form
  const [expCategory, setExpCategory] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState('Bank Transfer');
  const [expDate, setExpDate] = useState(getTodayISO());

  // Transfer form
  const [trItemType, setTrItemType] = useState<'raw_material' | 'product'>('raw_material');
  const [trItemId, setTrItemId] = useState(rawMaterials[0]?.id || '');
  const [trQty, setTrQty] = useState('100');
  const [trDestWh, setTrDestWh] = useState(warehouses[1] || warehouses[0] || '');
  const [trDate, setTrDate] = useState(getTodayISO());
  const [trNotes, setTrNotes] = useState('');

  // New warehouse form
  const [newWhName, setNewWhName] = useState('');

  const canWrite =
    canPerformRoleAction(role, 'edit_inventory') || canPerformRoleAction(role, 'manage_finance');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const resolveDefaultUnitPrice = (
    pool: 'raw_material' | 'product',
    id: string,
    type: TransactionType
  ): string => {
    if (pool === 'raw_material') {
      const rm = rawMaterials.find((r) => r.id === id);
      if (!rm) return '0';
      return String(type === 'Purchase' ? rm.purchasePrice : rm.averageCost);
    }
    const p = products.find((prod) => prod.id === id);
    if (!p) return '0';
    return String(type === 'Sale' ? p.sellingPrice : p.productionCost);
  };

  const resolveCatalogItemName = (pool: 'raw_material' | 'product', id: string): string => {
    if (pool === 'raw_material') {
      return rawMaterials.find((r) => r.id === id)?.name || '';
    }
    return products.find((p) => p.id === id)?.name || '';
  };

  const resolveCatalogItemUnit = (pool: 'raw_material' | 'product', id: string): string => {
    if (pool === 'raw_material') {
      return rawMaterials.find((r) => r.id === id)?.unit || 'KG';
    }
    return products.find((p) => p.id === id)?.unit || 'PCS';
  };

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      // Sales & Purchases live in their own completely separate modules
      if (tx.type === 'Purchase' || tx.type === 'Sale') return false;
      if (tab === 'damage' && tx.type !== 'Damage' && tx.type !== 'Wastage') return false;
      if (!q) return true;
      return (
        tx.refNumber.toLowerCase().includes(q) ||
        tx.itemName.toLowerCase().includes(q) ||
        tx.counterparty.toLowerCase().includes(q) ||
        tx.warehouse.toLowerCase().includes(q) ||
        tx.type.toLowerCase().includes(q)
      );
    });
  }, [transactions, tab, search]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return expenses;
    return expenses.filter(
      (ex) =>
        ex.refNumber.toLowerCase().includes(q) ||
        ex.category.toLowerCase().includes(q) ||
        ex.description.toLowerCase().includes(q) ||
        ex.paymentMethod.toLowerCase().includes(q)
    );
  }, [expenses, search]);

  const openTxModal = (defaultType: TransactionType) => {
    if (!canWrite) return;
    setEditingTx(null);
    setTxType(defaultType);
    const isRaw = rawMaterials.length > 0;
    const nextPool = isRaw ? 'raw_material' : 'product';
    setItemType(nextPool);
    const firstItem = isRaw ? rawMaterials[0] : products[0];
    const nextId = firstItem?.id || '';
    const hasCatalog = Boolean(firstItem);
    setUseCustomItem(!hasCatalog);
    setItemId(nextId);
    setCustomItemName(firstItem?.name || '');
    setCustomUnit(firstItem?.unit || (isRaw ? 'KG' : 'PCS'));
    setSaveToCatalog(false);
    setUnitPrice(hasCatalog ? resolveDefaultUnitPrice(nextPool, nextId, defaultType) : '0');
    setQuantity('50');
    setCounterparty('');
    setPaidAmount('');
    setTxDate(getTodayISO());
    setWarehouse(firstItem?.warehouse || warehouses[0] || '');
    setNotes('');
    setFormError('');
    setTxModalOpen(true);
  };

  const openEditTxModal = (tx: StockTransaction) => {
    if (!canWrite) return;
    setEditingTx(tx);
    setTxType(tx.type);
    setItemType(tx.itemType);
    const matchedInCatalog =
      tx.itemType === 'raw_material'
        ? rawMaterials.some((r) => r.id === tx.itemId)
        : products.some((p) => p.id === tx.itemId);
    setUseCustomItem(!matchedInCatalog || tx.itemId.startsWith('custom-'));
    setItemId(matchedInCatalog ? tx.itemId : '');
    setCustomItemName(tx.itemName);
    setCustomUnit(tx.unit);
    setSaveToCatalog(false);
    setQuantity(String(tx.quantity));
    setUnitPrice(String(tx.unitPrice));
    setCounterparty(tx.counterparty);
    setPaidAmount(String(tx.paidAmount));
    setTxDate(tx.date);
    setWarehouse(tx.warehouse || warehouses[0] || '');
    setNotes(tx.notes);
    setFormError('');
    setTxModalOpen(true);
  };

  const openExpCreateModal = () => {
    if (!canWrite) return;
    setEditingExp(null);
    setExpCategory('');
    setExpDesc('');
    setExpAmount('');
    setExpMethod('Bank Transfer');
    setExpDate(getTodayISO());
    setFormError('');
    setExpModalOpen(true);
  };

  const openExpEditModal = (exp: ExpenseRecord) => {
    if (!canWrite) return;
    setEditingExp(exp);
    setExpCategory(exp.category);
    setExpDesc(exp.description);
    setExpAmount(String(exp.amount));
    setExpMethod(exp.paymentMethod);
    setExpDate(exp.date);
    setFormError('');
    setExpModalOpen(true);
  };

  const openTransferModal = () => {
    if (!canWrite) return;
    const firstRm = rawMaterials[0];
    setTrItemType('raw_material');
    setTrItemId(firstRm?.id || '');
    setTrQty('50');
    const altWh = warehouses.find((w) => w !== firstRm?.warehouse) || warehouses[0] || '';
    setTrDestWh(altWh);
    setTrDate(getTodayISO());
    setTrNotes('');
    setFormError('');
    setTransferModalOpen(true);
  };

  const runDecisionTriage = async (
    kind: 'transaction' | 'expense',
    label: string,
    record: Record<string, unknown>
  ) => {
    setTriageTargetLabel(label);
    setTriageResult(null);
    setTriageError('');
    setTriageLoading(true);
    setTriageModalOpen(true);
    try {
      const result = await evaluateErpDecision(kind, record, {
        totalProducts: products.length,
        totalRawMaterials: rawMaterials.length,
        currency: 'BDT',
      });
      setTriageResult(result);
    } catch (err) {
      setTriageError(err instanceof Error ? err.message : 'Unable to run AI Triage.');
    } finally {
      setTriageLoading(false);
    }
  };

  const handleTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(quantity);
    const price = parseFloat(unitPrice);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Quantity must be greater than zero.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError('Unit price must be non-negative.');
      return;
    }

    let resolvedItemId = itemId;
    let resolvedItemName = customItemName.trim();
    let resolvedUnit = customUnit.trim() || (itemType === 'raw_material' ? 'KG' : 'PCS');

    if (useCustomItem) {
      if (!resolvedItemName) {
        setFormError('Please enter a custom item name.');
        return;
      }
      if (!editingTx && saveToCatalog && onCreateCustomCatalogItem) {
        const isIncrease = txType === 'Purchase' || txType === 'Stock In' || txType === 'Production Output';
        resolvedItemId = onCreateCustomCatalogItem(itemType, {
          name: resolvedItemName,
          unit: resolvedUnit,
          price,
          warehouse,
          initialStock: isIncrease ? 0 : qty,
        });
      } else {
        resolvedItemId = editingTx?.itemId.startsWith('custom-')
          ? editingTx.itemId
          : `custom-${Date.now()}`;
      }
    } else {
      const catalogItem =
        itemType === 'raw_material'
          ? rawMaterials.find((r) => r.id === itemId)
          : products.find((p) => p.id === itemId);
      if (!catalogItem) {
        setFormError('Select a valid inventory item or switch to Custom Item.');
        return;
      }
      resolvedItemId = catalogItem.id;
      resolvedItemName = resolvedItemName || catalogItem.name;
      resolvedUnit = resolvedUnit || catalogItem.unit;

      if (
        !editingTx &&
        (txType === 'Sale' || txType === 'Stock Out' || txType === 'Damage' || txType === 'Wastage') &&
        qty > catalogItem.currentStock
      ) {
        setFormError(`Insufficient stock. Available: ${catalogItem.currentStock} ${catalogItem.unit}`);
        return;
      }
    }

    const total = Math.round(qty * price * 100) / 100;
    const paid = paidAmount === '' ? total : Math.max(0, Math.min(total, parseFloat(paidAmount) || 0));
    const paymentStatus: StockTransaction['paymentStatus'] =
      paid >= total ? 'Paid' : paid > 0 ? 'Partial' : 'Pending';

    if (editingTx && onUpdateTransaction) {
      const err = onUpdateTransaction({
        ...editingTx,
        date: txDate,
        type: txType,
        itemType,
        itemId: resolvedItemId,
        itemName: resolvedItemName,
        quantity: qty,
        unit: resolvedUnit,
        unitPrice: price,
        totalAmount: total,
        counterparty: counterparty.trim() || 'Counterparty',
        paymentStatus,
        paidAmount: paid,
        warehouse,
        notes: notes.trim(),
      });
      if (err) {
        setFormError(err);
        return;
      }
      setTxModalOpen(false);
      return;
    }

    const prefix =
      txType === 'Purchase'
        ? 'PUR-'
        : txType === 'Sale'
        ? 'SAL-'
        : txType === 'Damage'
        ? 'DMG-'
        : txType === 'Wastage'
        ? 'WST-'
        : 'MOV-';

    const newTx: StockTransaction = {
      id: `tx-${Date.now()}`,
      refNumber: generateNextCode(prefix, transactions.map((t) => t.refNumber)),
      date: txDate,
      type: txType,
      itemType,
      itemId: resolvedItemId,
      itemName: resolvedItemName,
      quantity: qty,
      unit: resolvedUnit,
      unitPrice: price,
      totalAmount: total,
      counterparty: counterparty.trim() || 'Counterparty',
      paymentStatus,
      paidAmount: paid,
      warehouse,
      notes: notes.trim(),
    };

    const recErr = onRecordTransaction(newTx);
    if (typeof recErr === 'string' && recErr) {
      setFormError(recErr);
      return;
    }
    setTxModalOpen(false);
  };

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(expAmount);
    if (!expCategory.trim()) {
      setFormError('Expense category is required.');
      return;
    }
    if (!expDesc.trim() || !Number.isFinite(amt) || amt <= 0) {
      setFormError('Description and positive amount are required.');
      return;
    }
    if (editingExp && onUpdateExpense) {
      const err = onUpdateExpense({
        ...editingExp,
        date: expDate,
        category: expCategory.trim(),
        description: expDesc.trim(),
        amount: amt,
        paymentMethod: expMethod,
      });
      if (err) {
        setFormError(err);
        return;
      }
      setExpModalOpen(false);
      return;
    }
    onRecordExpense({
      id: `exp-${Date.now()}`,
      refNumber: generateNextCode('EXP-', expenses.map((ex) => ex.refNumber)),
      date: expDate,
      category: expCategory.trim(),
      description: expDesc.trim(),
      amount: amt,
      paymentMethod: expMethod,
      status: 'Paid',
    });
    setExpCategory('');
    setExpDesc('');
    setExpAmount('');
    setExpModalOpen(false);
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onTransferStock) return;
    const err = onTransferStock({
      itemType: trItemType,
      itemId: trItemId,
      quantity: parseFloat(trQty),
      toWarehouse: trDestWh,
      date: trDate,
      notes: trNotes,
    });
    if (err) {
      setFormError(err);
      return;
    }
    setTransferModalOpen(false);
  };

  const handleExportXLSX = () => {
    if (tab === 'expenses') {
      exportRowsToExcel(
        'Operating_Expenses',
        filteredExpenses.map((ex) => ({
          Ref: ex.refNumber,
          Date: formatDateDDMMYYYY(ex.date),
          Category: ex.category,
          Description: ex.description,
          Method: ex.paymentMethod,
          Amount_BDT: ex.amount,
          Status: ex.status,
        })),
        'Operating_Expenses_Ledger.xlsx'
      );
      return;
    }
    exportRowsToExcel(
      'Transactions_Ledger',
      filteredTx.map((tx) => ({
        Ref: tx.refNumber,
        Date: formatDateDDMMYYYY(tx.date),
        Type: tx.type,
        Item: tx.itemName,
        Warehouse: tx.warehouse,
        Party: tx.counterparty,
        Quantity: tx.quantity,
        Unit: tx.unit,
        Unit_Price_BDT: tx.unitPrice,
        Total_BDT: tx.totalAmount,
        Paid_BDT: tx.paidAmount,
        Status: tx.paymentStatus,
      })),
      'ERP_Transactions_Ledger.xlsx'
    );
  };

  const handleExportPDF = () => {
    if (tab === 'expenses') {
      const totalExp = filteredExpenses.reduce((s, e) => s + e.amount, 0);
      exportTableToPDF(
        'Factory Operating Expenses Ledger',
        `Total Expenses: BDT ${formatNumber(totalExp)}`,
        ['Ref', 'Date', 'Category', 'Description', 'Method', 'Amount (BDT)', 'Status'],
        filteredExpenses.map((ex) => [
          ex.refNumber,
          formatDateDDMMYYYY(ex.date),
          ex.category,
          ex.description,
          ex.paymentMethod,
          formatNumber(ex.amount),
          ex.status,
        ]),
        'Operating_Expenses.pdf'
      );
      return;
    }
    exportTableToPDF(
      'Inventory, Purchase & Sales Ledger',
      `Records: ${filteredTx.length}`,
      ['Ref', 'Date', 'Type', 'Item', 'Qty', 'Total (BDT)', 'Status'],
      filteredTx.map((tx) => [
        tx.refNumber,
        formatDateDDMMYYYY(tx.date),
        tx.type,
        tx.itemName,
        `${tx.quantity} ${tx.unit}`,
        formatNumber(tx.totalAmount),
        tx.paymentStatus,
      ]),
      'ERP_Transactions_Ledger.pdf'
    );
  };

  const previewTotal = (parseFloat(quantity) || 0) * (parseFloat(unitPrice) || 0);
  const selectedTransferSource =
    trItemType === 'raw_material'
      ? rawMaterials.find((r) => r.id === trItemId)
      : products.find((p) => p.id === trItemId);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="liquid-glass-card p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="liquid-glass-subsurface flex items-center gap-1 p-1">
              {(
                [
                  ['all', 'Stock Movements'],
                  ['damage', 'Damage & Wastage'],
                  ['expenses', 'Operating Expenses'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3 ${
                    tab === key ? 'liquid-drop-tab-active shadow-sm' : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full min-w-0 sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ref, item, party..."
                aria-label="Search ledger entries"
                className="liquid-input w-full py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportXLSX}
              className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 inline mr-1" /> XLSX
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5 text-slate-700 dark:text-slate-200 inline mr-1" /> PDF
            </button>
            {canWrite && onAddWarehouse && (
              <button
                type="button"
                onClick={() => {
                  setNewWhName('');
                  setWhModalOpen(true);
                }}
                className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <Warehouse className="h-3.5 w-3.5 inline mr-1" /> Warehouses
              </button>
            )}
            {canWrite && onTransferStock && (
              <button
                type="button"
                onClick={openTransferModal}
                className="liquid-drop-glass px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 inline mr-1" /> {t(lang, 'transferStock')}
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={() => openTxModal('Stock In')}
                className="liquid-drop-glass px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 inline mr-1" /> Stock Movement
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={openExpCreateModal}
                className="liquid-drop-primary px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 inline mr-1" /> {t(lang, 'recordExpense')}
              </button>
            )}
          </div>
        </div>
      </div>

      {tab === 'expenses' ? (
        <div className="liquid-table-wrap overflow-hidden">
          {/* Mobile Expenses Cards */}
          <div className="divide-y divide-sky-900/15 dark:divide-slate-700/60 md:hidden">
            {filteredExpenses.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">No expense records found.</div>
            ) : (
              filteredExpenses.map((ex) => (
                <div key={ex.id} className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">{ex.refNumber}</div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">{ex.category}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">{formatBDT(ex.amount)}</div>
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400">{ex.status}</div>
                    </div>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{ex.description}</div>
                  <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{formatDateDDMMYYYY(ex.date)} · {ex.paymentMethod}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => runDecisionTriage('expense', ex.refNumber, ex as unknown as Record<string, unknown>)}
                        aria-label={`AI Triage ${ex.refNumber}`}
                        className="liquid-drop-glass inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-sky-400"
                      >
                        <Sparkles className="h-3 w-3" /> {t(lang, 'aiTriage')}
                      </button>
                      {canWrite && onUpdateExpense && (
                        <button
                          type="button"
                          onClick={() => openExpEditModal(ex)}
                          aria-label={`Edit expense ${ex.refNumber}`}
                          className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canDelete && onDeleteExpense && (
                        <button
                          type="button"
                          onClick={() => setDeleteExpTarget(ex)}
                          aria-label={`Delete expense ${ex.refNumber}`}
                          className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Expenses Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="liquid-thead text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Ref</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Description</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount (BDT)</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">{t(lang, 'actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
                {filteredExpenses.map((ex) => (
                  <tr key={ex.id} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                    <td className="px-4 py-3 font-mono-num font-semibold text-slate-900 dark:text-slate-100">{ex.refNumber}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600 dark:text-slate-300">{formatDateDDMMYYYY(ex.date)}</td>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100">{ex.category}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{ex.description}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{ex.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatBDT(ex.amount)}
                    </td>
                    <td className="px-4 py-3 font-medium text-emerald-700 dark:text-emerald-400">{ex.status}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => runDecisionTriage('expense', ex.refNumber, ex as unknown as Record<string, unknown>)}
                          aria-label={`AI Triage ${ex.refNumber}`}
                          title={t(lang, 'aiTriage')}
                          className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </button>
                        {canWrite && onUpdateExpense && (
                          <button
                            type="button"
                            onClick={() => openExpEditModal(ex)}
                            aria-label={`Edit expense ${ex.refNumber}`}
                            className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && onDeleteExpense && (
                          <button
                            type="button"
                            onClick={() => setDeleteExpTarget(ex)}
                            aria-label={`Delete expense ${ex.refNumber}`}
                            className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="liquid-table-wrap overflow-hidden">
          {/* Mobile Transactions Cards */}
          <div className="divide-y divide-sky-900/15 dark:divide-slate-700/60 md:hidden">
            {filteredTx.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">No ledger movements found.</div>
            ) : (
              filteredTx.map((tx) => {
                const balance = Math.max(0, tx.totalAmount - tx.paidAmount);
                return (
                  <div key={tx.id} className="space-y-2 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                          {tx.refNumber} · {tx.type}
                        </div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">{tx.itemName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{tx.warehouse}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">{formatBDT(tx.totalAmount)}</div>
                        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                          {formatNumber(tx.quantity, 2)} {tx.unit}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateDDMMYYYY(tx.date)} · {tx.counterparty}
                      </div>
                      <div>
                        {tx.paymentStatus === 'Paid' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num font-medium text-amber-700 dark:text-amber-400">Due {formatBDT(balance)}</span>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => onSettleTransaction(tx.id)}
                                className="liquid-drop-glass px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                              >
                                Mark Paid
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1 border-t border-sky-900/10 pt-2 dark:border-slate-700/60">
                      <button
                        type="button"
                        onClick={() => runDecisionTriage('transaction', tx.refNumber, tx as unknown as Record<string, unknown>)}
                        aria-label={`AI Triage ${tx.refNumber}`}
                        className="liquid-drop-glass inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-sky-400"
                      >
                        <Sparkles className="h-3 w-3" /> {t(lang, 'aiTriage')}
                      </button>
                      {canWrite && onUpdateTransaction && (
                        <button
                          type="button"
                          onClick={() => openEditTxModal(tx)}
                          aria-label={`Edit ${tx.refNumber}`}
                          className="liquid-drop-glass inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                        >
                          <Edit2 className="h-3 w-3" /> {t(lang, 'edit')}
                        </button>
                      )}
                      {canDelete && onDeleteTransaction && (
                        <button
                          type="button"
                          onClick={() => setDeleteTxTarget(tx)}
                          aria-label={`Void ${tx.refNumber}`}
                          className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Transactions Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="liquid-thead text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Ref</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Item</th>
                  <th className="px-4 py-3 font-semibold">Party / Source</th>
                  <th className="px-4 py-3 text-right font-semibold">Qty</th>
                  <th className="px-4 py-3 text-right font-semibold">Total (BDT)</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 text-right font-semibold">{t(lang, 'actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
                {filteredTx.map((tx) => {
                  const balance = Math.max(0, tx.totalAmount - tx.paidAmount);
                  return (
                    <tr key={tx.id} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                      <td className="px-4 py-3 font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {tx.refNumber}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDateDDMMYYYY(tx.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">{tx.type}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{tx.itemName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{tx.warehouse}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{tx.counterparty}</td>
                      <td className="px-4 py-3 text-right font-mono-num text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatNumber(tx.quantity, 2)} {tx.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatBDT(tx.totalAmount)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {tx.paymentStatus === 'Paid' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                          </span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num font-medium text-amber-700 dark:text-amber-400">
                              Due {formatBDT(balance)}
                            </span>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => onSettleTransaction(tx.id)}
                                className="liquid-drop-glass px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                              >
                                Mark Paid
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => runDecisionTriage('transaction', tx.refNumber, tx as unknown as Record<string, unknown>)}
                            aria-label={`AI Triage ${tx.refNumber}`}
                            title={t(lang, 'aiTriage')}
                            className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                          </button>
                          {canWrite && onUpdateTransaction && (
                            <button
                              type="button"
                              onClick={() => openEditTxModal(tx)}
                              aria-label={`Edit ${tx.refNumber}`}
                              title="Edit entry & adjust stock"
                              className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && onDeleteTransaction && (
                            <button
                              type="button"
                              onClick={() => setDeleteTxTarget(tx)}
                              aria-label={`Void ${tx.refNumber}`}
                              title="Void entry & reverse stock"
                              className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Transaction Modal */}
      {canWrite && txModalOpen && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[92vh] w-full max-w-lg overflow-y-auto p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="tx-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingTx
                  ? `${t(lang, 'editTransaction')} (${editingTx.refNumber})`
                  : t(lang, 'recordTransaction')}
              </h3>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                aria-label="Close transaction modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTxSubmit} className="mt-4 space-y-3">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-type" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Transaction Type
                  </label>
                  <select
                    id="tx-type"
                    value={txType}
                    onChange={(e) => {
                      const nextType = e.target.value as TransactionType;
                      setTxType(nextType);
                      if (!useCustomItem) {
                        setUnitPrice(resolveDefaultUnitPrice(itemType, itemId, nextType));
                      }
                    }}
                    className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                  >
                    <option value="Stock In">Manual Stock In</option>
                    <option value="Stock Out">Manual Stock Out</option>
                    <option value="Damage">Stock Damage</option>
                    <option value="Wastage">Wastage</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-item-type" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Inventory Pool
                  </label>
                  <select
                    id="tx-item-type"
                    value={itemType}
                    onChange={(e) => {
                      const next = e.target.value as 'raw_material' | 'product';
                      const nextId = next === 'raw_material' ? rawMaterials[0]?.id || '' : products[0]?.id || '';
                      setItemType(next);
                      setItemId(nextId);
                      if (!useCustomItem && nextId) {
                        setUnitPrice(resolveDefaultUnitPrice(next, nextId, txType));
                        setCustomItemName(resolveCatalogItemName(next, nextId));
                        setCustomUnit(resolveCatalogItemUnit(next, nextId));
                      }
                    }}
                    className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                  >
                    <option value="raw_material">Raw Material</option>
                    <option value="product">Finished Product</option>
                  </select>
                </div>
              </div>

              {/* Catalog Item vs Custom Item Switch */}
              <div className="liquid-glass-subsurface p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Item Selection Mode</span>
                  <div className="liquid-glass-subsurface inline-flex p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUseCustomItem(false);
                        const first = itemType === 'raw_material' ? rawMaterials[0] : products[0];
                        if (first && !itemId) {
                          setItemId(first.id);
                          setCustomItemName(first.name);
                          setCustomUnit(first.unit);
                          setUnitPrice(resolveDefaultUnitPrice(itemType, first.id, txType));
                        }
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                        !useCustomItem ? 'liquid-drop-tab-active' : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t(lang, 'catalogItem')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUseCustomItem(true)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                        useCustomItem ? 'liquid-drop-tab-active' : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t(lang, 'customItem')}
                    </button>
                  </div>
                </div>

                {!useCustomItem && (
                  <div>
                    <label htmlFor="tx-item" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Select Catalog Item *
                    </label>
                    <select
                      id="tx-item"
                      value={itemId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setItemId(nextId);
                        setUnitPrice(resolveDefaultUnitPrice(itemType, nextId, txType));
                        const found =
                          itemType === 'raw_material'
                            ? rawMaterials.find((r) => r.id === nextId)
                            : products.find((p) => p.id === nextId);
                        if (found) {
                          setCustomItemName(found.name);
                          setCustomUnit(found.unit);
                          if (found.warehouse) setWarehouse(found.warehouse);
                        }
                      }}
                      className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                    >
                      {(itemType === 'raw_material' ? rawMaterials : products).map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.code} · {it.name} (Avail: {it.currentStock} {it.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="tx-custom-name" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      {useCustomItem ? 'Custom Item Name *' : 'Customizable Ledger Item Name'}
                    </label>
                    <input
                      id="tx-custom-name"
                      type="text"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      placeholder="Type custom product or material name..."
                      className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="tx-custom-unit" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Unit
                    </label>
                    <input
                      id="tx-custom-unit"
                      type="text"
                      value={customUnit}
                      onChange={(e) => setCustomUnit(e.target.value)}
                      placeholder="PCS / KG / Roll"
                      className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {useCustomItem && !editingTx && onCreateCustomCatalogItem && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={saveToCatalog}
                      onChange={(e) => setSaveToCatalog(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700 dark:border-slate-600"
                    />
                    <span>
                      Also add this custom item to {itemType === 'raw_material' ? 'Raw Material' : 'Product'} Catalog
                    </span>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="tx-qty" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Qty *
                  </label>
                  <input
                    id="tx-qty"
                    type="number"
                    step="0.01"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="liquid-input mt-1 w-full px-2.5 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="tx-price" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Unit Price (BDT)
                  </label>
                  <input
                    id="tx-price"
                    type="number"
                    step="0.01"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    className="liquid-input mt-1 w-full px-2.5 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="tx-paid" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Paid (BDT)
                  </label>
                  <input
                    id="tx-paid"
                    type="number"
                    step="0.01"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="Full"
                    className="liquid-input mt-1 w-full px-2.5 py-2 font-mono-num text-xs"
                  />
                </div>
              </div>

              <div className="liquid-glass-subsurface flex items-center justify-between px-3 py-2 text-xs">
                <span className="text-slate-600 dark:text-slate-300">Calculated Total Amount:</span>
                <strong className="font-mono-num text-slate-900 dark:text-slate-100">{formatBDT(previewTotal)}</strong>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-party" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Department / Source / Reason
                  </label>
                  <input
                    id="tx-party"
                    type="text"
                    value={counterparty}
                    onChange={(e) => setCounterparty(e.target.value)}
                    className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Date
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-wh" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Warehouse
                  </label>
                  <select
                    id="tx-wh"
                    value={warehouse}
                    onChange={(e) => setWarehouse(e.target.value)}
                    className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                  >
                    {warehouses.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Notes
                  </label>
                  <input
                    id="tx-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="liquid-input mt-1 w-full px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-4 py-2 text-xs font-medium text-white"
                >
                  {editingTx ? 'Save Changes' : 'Record Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Warehouse Transfer Modal */}
      {canWrite && transferModalOpen && onTransferStock && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tr-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[92vh] w-full max-w-md overflow-y-auto p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="tr-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Warehouse Stock Transfer
              </h3>
              <button
                type="button"
                onClick={() => setTransferModalOpen(false)}
                aria-label="Close transfer modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTransferSubmit} className="mt-4 space-y-3">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}
              <div>
                <label htmlFor="tr-pool" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Inventory Pool
                </label>
                <select
                  id="tr-pool"
                  value={trItemType}
                  onChange={(e) => {
                    const nextPool = e.target.value as 'raw_material' | 'product';
                    setTrItemType(nextPool);
                    const nextFirst = nextPool === 'raw_material' ? rawMaterials[0] : products[0];
                    setTrItemId(nextFirst?.id || '');
                    const altWh = warehouses.find((w) => w !== nextFirst?.warehouse) || warehouses[0] || '';
                    setTrDestWh(altWh);
                  }}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                >
                  <option value="raw_material">Raw Material</option>
                  <option value="product">Finished Product</option>
                </select>
              </div>
              <div>
                <label htmlFor="tr-item" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Item &amp; Current Location
                </label>
                <select
                  id="tr-item"
                  value={trItemId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setTrItemId(id);
                    const found =
                      trItemType === 'raw_material'
                        ? rawMaterials.find((r) => r.id === id)
                        : products.find((p) => p.id === id);
                    const altWh = warehouses.find((w) => w !== found?.warehouse) || warehouses[0] || '';
                    setTrDestWh(altWh);
                  }}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                >
                  {(trItemType === 'raw_material' ? rawMaterials : products).map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.code} · {it.name} ({it.currentStock} {it.unit} @ {it.warehouse})
                    </option>
                  ))}
                </select>
              </div>
              {warehouses.length < 2 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/85 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
                  Single main warehouse mode is active ({warehouses[0]}). Transfer requires at least two warehouses; use Stock In / Stock Out to adjust stock here.
                </div>
              )}
              {selectedTransferSource && (
                <div className="liquid-glass-subsurface px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  From Warehouse: <strong className="text-slate-900 dark:text-slate-100">{selectedTransferSource.warehouse}</strong> · Available:{' '}
                  <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                    {selectedTransferSource.currentStock} {selectedTransferSource.unit}
                  </strong>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="tr-dest" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Destination Warehouse *
                  </label>
                  <select
                    id="tr-dest"
                    value={trDestWh}
                    onChange={(e) => setTrDestWh(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {warehouses.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tr-qty" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Transfer Qty *
                  </label>
                  <input
                    id="tr-qty"
                    type="number"
                    step="0.01"
                    value={trQty}
                    onChange={(e) => setTrQty(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="tr-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Transfer Date
                  </label>
                  <input
                    id="tr-date"
                    type="date"
                    value={trDate}
                    onChange={(e) => setTrDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="tr-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Transfer Note
                  </label>
                  <input
                    id="tr-notes"
                    type="text"
                    value={trNotes}
                    onChange={(e) => setTrNotes(e.target.value)}
                    placeholder="Vehicle / Challan no."
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-4 py-2 text-xs font-medium text-white"
                >
                  Execute Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Warehouses Manager Modal */}
      {canWrite && whModalOpen && onAddWarehouse && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wh-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-md overflow-y-auto p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="wh-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Factory &amp; Depot Warehouses
              </h3>
              <button
                type="button"
                onClick={() => setWhModalOpen(false)}
                aria-label="Close warehouse modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="liquid-glass-subsurface mt-3 max-h-40 space-y-1 overflow-y-auto p-3 text-xs text-slate-800 dark:text-slate-200">
              {warehouses.map((w) => (
                <div key={w} className="py-0.5">{w}</div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newWhName.trim()) return;
                onAddWarehouse(newWhName.trim());
                setNewWhName('');
                setWhModalOpen(false);
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label htmlFor="new-wh-name" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Add New Warehouse / Depot *
                </label>
                <input
                  id="new-wh-name"
                  type="text"
                  required
                  value={newWhName}
                  onChange={(e) => setNewWhName(e.target.value)}
                  placeholder="e.g., Sylhet Regional Depot"
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-white/60 pt-3 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setWhModalOpen(false)}
                  className="liquid-drop-glass px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-3 py-1.5 text-xs font-medium text-white"
                >
                  Add Warehouse
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Expense Modal */}
      {canWrite && expModalOpen && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exp-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[92vh] w-full max-w-md overflow-y-auto p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="exp-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingExp ? `${t(lang, 'editExpense')} (${editingExp.refNumber})` : t(lang, 'recordExpense')}
              </h3>
              <button
                type="button"
                onClick={() => setExpModalOpen(false)}
                aria-label="Close expense modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleExpenseSubmit} className="mt-4 space-y-3">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}
              <div>
                <label htmlFor="exp-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Expense Category * (Enter Manually or Pick Suggestion)
                </label>
                <input
                  id="exp-cat"
                  type="text"
                  required
                  list="expense-category-presets"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  placeholder="Type custom expense category (e.g. Factory Rent, Tea & Utility...)"
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
                <datalist id="expense-category-presets">
                  <option value="Electricity & Power" />
                  <option value="Labor & Payroll" />
                  <option value="Factory Rent" />
                  <option value="Maintenance" />
                  <option value="Logistics" />
                  <option value="Packaging & Misc" />
                  <option value="Marketing & TA/DA" />
                  <option value="Transport & Fuel" />
                </datalist>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {[
                    'Electricity & Power',
                    'Labor & Payroll',
                    'Factory Rent',
                    'Maintenance',
                    'Logistics',
                    'Packaging & Misc',
                    'Marketing & TA/DA',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExpCategory(preset)}
                      className={`px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        expCategory === preset ? 'liquid-drop-tab-active' : 'liquid-drop-tab'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="exp-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Description *
                </label>
                <input
                  id="exp-desc"
                  type="text"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="exp-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Amount (BDT) *
                  </label>
                  <input
                    id="exp-amt"
                    type="number"
                    step="0.01"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="exp-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Date
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="exp-method" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Payment Method
                </label>
                <select
                  id="exp-method"
                  value={expMethod}
                  onChange={(e) => setExpMethod(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                >
                  <option>Bank Transfer</option>
                  <option>Cheque</option>
                  <option>bKash Corporate</option>
                  <option>Cash</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setExpModalOpen(false)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-4 py-2 text-xs font-medium text-white"
                >
                  {editingExp ? 'Update Expense' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Decisions API Triage Modal */}
      {triageModalOpen && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="triage-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-md overflow-y-auto p-5">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-700 dark:text-sky-400" />
                <h3 id="triage-modal-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  AI Decision Triage · {triageTargetLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTriageModalOpen(false)}
                aria-label="Close AI Triage modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              {triageLoading && (
                <div className="liquid-glass-subsurface p-4 text-center text-slate-600 dark:text-slate-300">
                  Evaluating approval probability, team routing, and operational risk...
                </div>
              )}
              {triageError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 p-3 text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {triageError}
                </div>
              )}
              {triageResult && (
                <div className="space-y-3">
                  {triageResult.approvalRequired && (
                    <div className="liquid-glass-subsurface p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Supervisor Approval Gate
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className={`font-semibold ${triageResult.approvalRequired.recommended ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {triageResult.approvalRequired.recommended ? 'Review Recommended' : 'Routine / Cleared'}
                        </span>
                        <span className="font-mono-num text-slate-700 dark:text-slate-200">
                          P(review): {(triageResult.approvalRequired.probability * 100).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  )}
                  {triageResult.routingPriority && (
                    <div className="liquid-glass-subsurface p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Workflow Routing
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="font-semibold text-blue-700 dark:text-sky-400">
                          {triageResult.routingPriority.choice.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono-num text-slate-700 dark:text-slate-200">
                          Conf: {(triageResult.routingPriority.confidence * 100).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  )}
                  {triageResult.operationalRisk && (
                    <div className="liquid-glass-subsurface p-3">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        <span>Operational Risk Rubric</span>
                        <span className="font-mono-num text-slate-900 dark:text-slate-100">
                          {triageResult.operationalRisk.score.toFixed(2)} / {triageResult.operationalRisk.maxScore}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded bg-slate-200/80 dark:bg-slate-700/80">
                        <div
                          className="h-full bg-blue-700 dark:bg-sky-500"
                          style={{ width: `${Math.min(100, Math.round(triageResult.operationalRisk.normalized * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="flex justify-end border-t border-white/60 pt-3 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setTriageModalOpen(false)}
                  className="liquid-drop-glass px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTxTarget)}
        title="Void Transaction Entry"
        message={`Void transaction "${deleteTxTarget?.refNumber}" (${deleteTxTarget?.itemName}) and reverse its stock adjustment?`}
        confirmLabel="Void & Reverse"
        variant="danger"
        onCancel={() => setDeleteTxTarget(null)}
        onConfirm={() => {
          if (deleteTxTarget && onDeleteTransaction) onDeleteTransaction(deleteTxTarget.id);
          setDeleteTxTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteExpTarget)}
        title="Delete Expense Record"
        message={`Remove expense "${deleteExpTarget?.refNumber}" (${deleteExpTarget?.description})?`}
        confirmLabel="Delete Expense"
        variant="danger"
        onCancel={() => setDeleteExpTarget(null)}
        onConfirm={() => {
          if (deleteExpTarget && onDeleteExpense) onDeleteExpense(deleteExpTarget.id);
          setDeleteExpTarget(null);
        }}
      />
    </div>
  );
};
