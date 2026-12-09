import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  Language,
  Product,
  RawMaterial,
  SalesBillLineItem,
  SalesBillPrefix,
  StockTransaction,
  UserRole,
} from '../types/erp';
import {
  calculateSalesBillLine,
  calculateSalesBillTotals,
  canPerformRoleAction,
  formatBDT,
  formatDateDDMMYYYY,
  formatNumber,
  generateNextCode,
  getTodayISO,
  isValidSalesBillNumber,
  SALES_BILL_PREFIX_MAP,
} from '../utils/erpCalculations';
import { t } from '../utils/i18n';
import { exportRowsToExcel, exportTableToPDF } from '../services/exportService';
import { evaluateErpDecision, type ErpDecisionResult } from '../services/erpAiService';
import { ConfirmDialog } from './ConfirmDialog';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface LineDraft {
  uid: string;
  isCustom: boolean;
  itemId: string;
  itemName: string;
  category: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  grossAmountOverride: string;
  commissionPercent: string;
}

interface SalesManagerProps {
  transactions: StockTransaction[];
  products: Product[];
  rawMaterials: RawMaterial[];
  warehouses: string[];
  marketingPersonnel: string[];
  companyName: string;
  lang: Language;
  role: UserRole;
  onRecordSale: (tx: StockTransaction) => string | null;
  onUpdateSale: (tx: StockTransaction) => string | null;
  onDeleteSale: (txId: string) => void;
  onSettleSale: (txId: string, addPayment?: { date: string; amount: number; note?: string }) => void;
  onOpenMarketingSettings?: () => void;
}

const PREFIX_OPTIONS: SalesBillPrefix[] = ['C', 'D', 'L', 'H', 'P'];
const COURT_OPTIONS = ['Ceilings', 'Doors', 'Sliding Locks', 'Handles', 'Panel Boards', 'Other'];

export const SalesManager: React.FC<SalesManagerProps> = ({
  transactions,
  products,
  rawMaterials,
  warehouses,
  marketingPersonnel,
  companyName,
  lang,
  role,
  onRecordSale,
  onUpdateSale,
  onDeleteSale,
  onSettleSale,
  onOpenMarketingSettings,
}) => {
  const [search, setSearch] = useState('');
  const [prefixFilter, setPrefixFilter] = useState<'ALL' | SalesBillPrefix>('ALL');
  const [marketingFilter, setMarketingFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<StockTransaction | null>(null);
  const [viewBillTx, setViewBillTx] = useState<StockTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockTransaction | null>(null);
  const [paymentModalTx, setPaymentModalTx] = useState<StockTransaction | null>(null);
  const [paymentAddAmount, setPaymentAddAmount] = useState('');
  const [paymentAddDate, setPaymentAddDate] = useState(getTodayISO());
  const [paymentAddNote, setPaymentAddNote] = useState('');
  const [formError, setFormError] = useState('');

  // AI Triage
  const [triageLabel, setTriageLabel] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState('');
  const [triageResult, setTriageResult] = useState<ErpDecisionResult | null>(null);
  const [triageOpen, setTriageOpen] = useState(false);

  // Sales Bill Form State
  const [billPrefix, setBillPrefix] = useState<SalesBillPrefix>('C');
  const [billNumber, setBillNumber] = useState('');
  const [billDate, setBillDate] = useState(getTodayISO());
  const [warehouse, setWarehouse] = useState(warehouses[0] || '');
  const [dealerName, setDealerName] = useState('');
  const [dealerAddress, setDealerAddress] = useState('');
  const [dealerPhone, setDealerPhone] = useState('');
  const [marketingPerson, setMarketingPerson] = useState(marketingPersonnel[0] || '');
  const [dealerDoLimit, setDealerDoLimit] = useState('');
  const [billCommissionPct, setBillCommissionPct] = useState('0');
  const [adjustmentAmount, setAdjustmentAmount] = useState('0');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([]);

  const canWrite =
    canPerformRoleAction(role, 'edit_inventory') || canPerformRoleAction(role, 'manage_finance');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const salesTransactions = useMemo(
    () => transactions.filter((tx) => tx.type === 'Sale'),
    [transactions]
  );

  const knownDealers = useMemo(() => {
    const map = new Map<string, { name: string; address: string; phone: string; marketing: string; doLimit?: number }>();
    for (const tx of salesTransactions) {
      if (!tx.counterparty) continue;
      if (!map.has(tx.counterparty)) {
        map.set(tx.counterparty, {
          name: tx.counterparty,
          address: tx.dealerAddress || '',
          phone: tx.dealerPhone || '',
          marketing: tx.marketingPerson || '',
          doLimit: tx.dealerDoLimit,
        });
      }
    }
    return Array.from(map.values());
  }, [salesTransactions]);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return salesTransactions.filter((tx) => {
      const refUpper = tx.refNumber.trim().toUpperCase();
      if (prefixFilter !== 'ALL' && !refUpper.startsWith(prefixFilter)) return false;
      if (marketingFilter !== 'ALL' && (tx.marketingPerson || '') !== marketingFilter) return false;
      if (!q) return true;
      return (
        tx.refNumber.toLowerCase().includes(q) ||
        tx.counterparty.toLowerCase().includes(q) ||
        (tx.dealerPhone || '').toLowerCase().includes(q) ||
        (tx.dealerAddress || '').toLowerCase().includes(q) ||
        (tx.marketingPerson || '').toLowerCase().includes(q) ||
        tx.itemName.toLowerCase().includes(q) ||
        (tx.itemsList || []).some((it) => it.itemName.toLowerCase().includes(q))
      );
    });
  }, [salesTransactions, search, prefixFilter, marketingFilter]);

  const summary = useMemo(() => {
    let gross = 0;
    let commission = 0;
    let netTotal = 0;
    let collected = 0;
    let due = 0;
    for (const tx of filteredSales) {
      gross += tx.grossAmount ?? tx.totalAmount;
      commission += tx.totalCommissionAmount ?? 0;
      netTotal += tx.totalAmount;
      collected += tx.paidAmount;
      due += Math.max(0, tx.totalAmount - tx.paidAmount);
    }
    return { count: filteredSales.length, gross, commission, netTotal, collected, due };
  }, [filteredSales]);

  const makeDefaultLine = (defaultComm = '0'): LineDraft => {
    const first = products[0];
    const qty = '1';
    const price = first ? String(first.sellingPrice) : '0';
    return {
      uid: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      isCustom: !first,
      itemId: first?.id || '',
      itemName: first?.name || '',
      category: first?.category || SALES_BILL_PREFIX_MAP[billPrefix].courtName,
      quantity: qty,
      unit: first?.unit || 'PCS',
      unitPrice: price,
      grossAmountOverride: price,
      commissionPercent: defaultComm,
    };
  };

  const getNextBillForPrefix = (prefix: SalesBillPrefix) => {
    const existingRefs = salesTransactions.map((t) => t.refNumber);
    return generateNextCode(`${prefix}-`, existingRefs);
  };

  const openCreateSaleModal = () => {
    if (!canWrite) return;
    setEditingTx(null);
    const defaultPrefix: SalesBillPrefix = prefixFilter !== 'ALL' ? prefixFilter : 'C';
    setBillPrefix(defaultPrefix);
    setBillNumber(getNextBillForPrefix(defaultPrefix));
    setBillDate(getTodayISO());
    setWarehouse(warehouses[0] || '');
    setDealerName('');
    setDealerAddress('');
    setDealerPhone('');
    setMarketingPerson(marketingPersonnel[0] || '');
    setDealerDoLimit('');
    setBillCommissionPct('0');
    setAdjustmentAmount('0');
    setAdjustmentReason('');
    setPaidAmount('');
    setNotes('');
    setLines([makeDefaultLine('0')]);
    setFormError('');
    setModalOpen(true);
  };

  const openEditSaleModal = (tx: StockTransaction) => {
    if (!canWrite) return;
    setEditingTx(tx);
    const firstChar = tx.refNumber.trim().toUpperCase().charAt(0);
    const detectedPrefix: SalesBillPrefix =
      tx.billPrefix ||
      (PREFIX_OPTIONS.includes(firstChar as SalesBillPrefix) ? (firstChar as SalesBillPrefix) : 'C');
    setBillPrefix(detectedPrefix);
    setBillNumber(tx.refNumber);
    setBillDate(tx.date || getTodayISO());
    setWarehouse(tx.warehouse || warehouses[0] || '');
    setDealerName(tx.counterparty || '');
    setDealerAddress(tx.dealerAddress || '');
    setDealerPhone(tx.dealerPhone || '');
    setMarketingPerson(tx.marketingPerson || marketingPersonnel[0] || '');
    setDealerDoLimit(tx.dealerDoLimit !== undefined ? String(tx.dealerDoLimit) : '');
    setBillCommissionPct(tx.billCommissionPercent !== undefined ? String(tx.billCommissionPercent) : '0');
    setAdjustmentAmount(tx.adjustmentAmount !== undefined ? String(tx.adjustmentAmount) : '0');
    setAdjustmentReason(tx.adjustmentReason || '');
    setPaidAmount(String(tx.paidAmount));
    setNotes(tx.notes || '');

    if (tx.itemsList && tx.itemsList.length > 0) {
      setLines(
        tx.itemsList.map((it, idx) => ({
          uid: `line-edit-${idx}-${Date.now()}`,
          isCustom: Boolean(it.isCustom) || it.itemId.startsWith('custom-') || !products.some((p) => p.id === it.itemId),
          itemId: it.itemId,
          itemName: it.itemName,
          category: it.category || SALES_BILL_PREFIX_MAP[detectedPrefix].courtName,
          quantity: String(it.quantity),
          unit: it.unit || 'PCS',
          unitPrice: String(it.unitPrice),
          grossAmountOverride: String(it.grossAmount ?? Math.round(it.quantity * it.unitPrice * 100) / 100),
          commissionPercent: String(it.commissionPercent ?? 0),
        }))
      );
    } else {
      const matched = products.some((p) => p.id === tx.itemId);
      setLines([
        {
          uid: `line-edit-single-${Date.now()}`,
          isCustom: !matched || tx.itemId.startsWith('custom-'),
          itemId: matched ? tx.itemId : '',
          itemName: tx.itemName,
          category: SALES_BILL_PREFIX_MAP[detectedPrefix].courtName,
          quantity: String(tx.quantity),
          unit: tx.unit || 'PCS',
          unitPrice: String(tx.unitPrice),
          grossAmountOverride: String(tx.grossAmount ?? Math.round(tx.quantity * tx.unitPrice * 100) / 100),
          commissionPercent: String(tx.billCommissionPercent ?? 0),
        },
      ]);
    }
    setFormError('');
    setModalOpen(true);
  };

  const handlePrefixChange = (nextPrefix: SalesBillPrefix) => {
    setBillPrefix(nextPrefix);
    if (!editingTx) {
      setBillNumber(getNextBillForPrefix(nextPrefix));
    } else {
      const stripped = billNumber.replace(/^[CDLHP]-?/i, '');
      setBillNumber(`${nextPrefix}-${stripped || '0001'}`);
    }
  };

  const handleDealerNameChange = (val: string) => {
    setDealerName(val);
    const match = knownDealers.find((d) => d.name.toLowerCase() === val.trim().toLowerCase());
    if (match) {
      if (!dealerAddress && match.address) setDealerAddress(match.address);
      if (!dealerPhone && match.phone) setDealerPhone(match.phone);
      if (match.marketing && marketingPersonnel.includes(match.marketing)) {
        setMarketingPerson(match.marketing);
      }
      if (!dealerDoLimit && match.doLimit) setDealerDoLimit(String(match.doLimit));
    }
  };

  const applyBillCommissionToAllLines = (pctStr: string) => {
    setBillCommissionPct(pctStr);
    setLines((prev) => prev.map((l) => ({ ...l, commissionPercent: pctStr })));
  };

  const updateLine = (uid: string, patch: Partial<LineDraft>) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.uid !== uid) return l;
        const next = { ...l, ...patch };
        if (patch.quantity !== undefined || patch.unitPrice !== undefined) {
          const q = parseFloat(next.quantity) || 0;
          const up = parseFloat(next.unitPrice) || 0;
          next.grossAmountOverride = String(Math.round(q * up * 100) / 100);
        }
        return next;
      })
    );
  };

  const handleGrossAmountEdit = (uid: string, grossStr: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.uid !== uid) return l;
        const grossVal = parseFloat(grossStr);
        const qtyVal = parseFloat(l.quantity);
        let nextUnitPrice = l.unitPrice;
        if (Number.isFinite(grossVal) && Number.isFinite(qtyVal) && qtyVal > 0) {
          nextUnitPrice = String(Math.round((grossVal / qtyVal) * 10000) / 10000);
        }
        return { ...l, grossAmountOverride: grossStr, unitPrice: nextUnitPrice };
      })
    );
  };

  const liveTotals = useMemo(() => {
    const parsedLines = lines.map((l) => ({
      quantity: parseFloat(l.quantity) || 0,
      unitPrice: parseFloat(l.unitPrice) || 0,
      commissionPercent: parseFloat(l.commissionPercent) || 0,
    }));
    const adj = parseFloat(adjustmentAmount) || 0;
    return calculateSalesBillTotals(parsedLines, adj);
  }, [lines, adjustmentAmount]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const normalizedBillNo = billNumber.trim().toUpperCase();
    if (!isValidSalesBillNumber(normalizedBillNo)) {
      setFormError('Bill Number must start with C (Ceilings), D (Doors), L (Sliding Locks), H (Handles), or P (Panel Boards).');
      return;
    }
    if (!billDate) {
      setFormError('Bill Date is required.');
      return;
    }
    if (!dealerName.trim()) {
      setFormError('Dealer Name is required.');
      return;
    }
    if (!dealerPhone.trim()) {
      setFormError('Dealer Mobile Number is required.');
      return;
    }
    if (!dealerAddress.trim()) {
      setFormError('Dealer Address is required.');
      return;
    }
    if (lines.length === 0) {
      setFormError('At least one product item is required on the bill.');
      return;
    }

    const adjNum = parseFloat(adjustmentAmount) || 0;
    if (adjNum !== 0 && !adjustmentReason.trim()) {
      setFormError('Please enter a reason/note explaining why the amount was adjusted outside percentage.');
      return;
    }

    const builtItems: SalesBillLineItem[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const qty = parseFloat(l.quantity);
      const price = parseFloat(l.unitPrice);
      const commPct = parseFloat(l.commissionPercent) || 0;
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError(`Line ${i + 1}: Quantity must be greater than zero.`);
        return;
      }
      if (!Number.isFinite(price) || price < 0) {
        setFormError(`Line ${i + 1}: Unit rate must be zero or greater.`);
        return;
      }
      if (commPct < 0 || commPct > 100) {
        setFormError(`Line ${i + 1}: Commission percentage must be between 0% and 100%.`);
        return;
      }
      let resolvedId = l.itemId;
      let resolvedName = l.itemName.trim();
      if (!l.isCustom) {
        const prod = products.find((p) => p.id === l.itemId);
        if (!prod) {
          setFormError(`Line ${i + 1}: Select a valid catalog product or switch line to Custom.`);
          return;
        }
        resolvedId = prod.id;
        resolvedName = resolvedName || prod.name;
      } else {
        if (!resolvedName) {
          setFormError(`Line ${i + 1}: Product name is required.`);
          return;
        }
        resolvedId = l.itemId.startsWith('custom-') ? l.itemId : `custom-${Date.now()}-${i}`;
      }

      const calc = calculateSalesBillLine(qty, price, commPct);
      builtItems.push({
        itemId: resolvedId,
        itemName: resolvedName,
        category: l.category.trim() || SALES_BILL_PREFIX_MAP[billPrefix].courtName,
        isCustom: l.isCustom,
        quantity: qty,
        unit: l.unit.trim() || 'PCS',
        unitPrice: price,
        grossAmount: calc.grossAmount,
        commissionPercent: calc.commissionPercent,
        commissionAmount: calc.commissionAmount,
        total: calc.netAmount,
      });
    }

    const totals = calculateSalesBillTotals(builtItems, adjNum);
    const paid =
      paidAmount.trim() === ''
        ? totals.netPayable
        : Math.max(0, Math.min(totals.netPayable, parseFloat(paidAmount) || 0));
    const paymentStatus: StockTransaction['paymentStatus'] =
      paid >= totals.netPayable ? 'Paid' : paid > 0 ? 'Partial' : 'Pending';

    const summaryName =
      builtItems.length === 1
        ? builtItems[0].itemName
        : `${builtItems[0].itemName} (+${builtItems.length - 1} more items)`;

    const paymentHistory =
      editingTx?.paymentHistory && editingTx.paymentHistory.length > 0
        ? editingTx.paymentHistory
        : paid > 0
        ? [{ date: billDate, amount: paid, note: 'Initial bill payment' }]
        : [];

    const payload: StockTransaction = {
      id: editingTx ? editingTx.id : `sale-${Date.now()}`,
      refNumber: normalizedBillNo,
      billPrefix,
      date: billDate,
      type: 'Sale',
      itemType: 'product',
      itemId: builtItems[0].itemId,
      itemName: summaryName,
      quantity: totals.totalQuantity,
      unit: builtItems.length === 1 ? builtItems[0].unit : 'Units',
      unitPrice:
        totals.totalQuantity > 0
          ? Math.round((totals.netPayable / totals.totalQuantity) * 100) / 100
          : 0,
      grossAmount: totals.grossTotal,
      billCommissionPercent: parseFloat(billCommissionPct) || 0,
      totalCommissionAmount: totals.totalCommission,
      adjustmentAmount: totals.adjustmentAmount,
      adjustmentReason: adjustmentReason.trim(),
      totalAmount: totals.netPayable,
      counterparty: dealerName.trim(),
      dealerAddress: dealerAddress.trim(),
      dealerPhone: dealerPhone.trim(),
      marketingPerson: marketingPerson.trim(),
      dealerDoLimit: dealerDoLimit ? parseFloat(dealerDoLimit) || 0 : undefined,
      itemsList: builtItems,
      paymentHistory,
      paymentStatus,
      paidAmount: paid,
      warehouse: warehouse || warehouses[0] || '',
      notes: notes.trim(),
    };

    const err = editingTx ? onUpdateSale(payload) : onRecordSale(payload);
    if (err) {
      setFormError(err);
      return;
    }
    setModalOpen(false);
  };

  const handleAddPartialPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalTx) return;
    const amt = parseFloat(paymentAddAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    onSettleSale(paymentModalTx.id, {
      date: paymentAddDate || getTodayISO(),
      amount: amt,
      note: paymentAddNote.trim() || 'Installment payment',
    });
    setPaymentModalTx(null);
  };

  const handlePrintSingleBillPDF = (tx: StockTransaction) => {
    const doc = new jsPDF({ orientation: 'portrait' });
    doc.setFontSize(14);
    doc.text(companyName.toUpperCase(), 14, 16);
    doc.setFontSize(11);
    doc.text(`SALES BILL / INVOICE: ${tx.refNumber}`, 14, 23);
    doc.setFontSize(9);
    doc.setTextColor(70);
    doc.text(`Date: ${formatDateDDMMYYYY(tx.date)} | Status: ${tx.paymentStatus}`, 14, 29);
    doc.text(`Dealer: ${tx.counterparty} | Mobile: ${tx.dealerPhone || 'N/A'}`, 14, 35);
    doc.text(`Address: ${tx.dealerAddress || 'N/A'}`, 14, 41);
    doc.text(`Area Marketing: ${tx.marketingPerson || 'N/A'}`, 14, 47);

    const rows = (
      tx.itemsList && tx.itemsList.length > 0
        ? tx.itemsList
        : [
            {
              itemName: tx.itemName,
              category: SALES_BILL_PREFIX_MAP[tx.billPrefix || 'C']?.courtName || 'General',
              quantity: tx.quantity,
              unit: tx.unit,
              unitPrice: tx.unitPrice,
              grossAmount: tx.grossAmount ?? tx.totalAmount,
              commissionPercent: tx.billCommissionPercent ?? 0,
              commissionAmount: tx.totalCommissionAmount ?? 0,
              total: tx.totalAmount,
            },
          ]
    ).map((it, idx) => [
      idx + 1,
      it.itemName,
      it.category || '-',
      `${it.quantity} ${it.unit}`,
      formatNumber(it.unitPrice),
      formatNumber(it.grossAmount ?? it.quantity * it.unitPrice),
      `${it.commissionPercent ?? 0}%`,
      formatNumber(it.commissionAmount ?? 0),
      formatNumber(it.total),
    ]);

    autoTable(doc, {
      startY: 53,
      head: [['#', 'Product', 'Court/Cat', 'Qty', 'Rate', 'Gross', 'Comm %', 'Comm Amt', 'Net (BDT)']],
      body: rows,
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    });

    const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 110) + 8;
    doc.setFontSize(9);
    doc.setTextColor(20);
    doc.text(`Gross Billing Total: BDT ${formatNumber(tx.grossAmount ?? tx.totalAmount)}`, 14, finalY);
    doc.text(`Dealer Commission (-): BDT ${formatNumber(tx.totalCommissionAmount ?? 0)}`, 14, finalY + 6);
    if (tx.adjustmentAmount) {
      doc.text(
        `Manual Adjustment: BDT ${formatNumber(tx.adjustmentAmount)} (${tx.adjustmentReason || 'No note'})`,
        14,
        finalY + 12
      );
    }
    doc.setFontSize(10);
    doc.text(`Net Payable Amount: BDT ${formatNumber(tx.totalAmount)}`, 14, finalY + 19);
    doc.text(
      `Paid: BDT ${formatNumber(tx.paidAmount)} | Due: BDT ${formatNumber(Math.max(0, tx.totalAmount - tx.paidAmount))}`,
      14,
      finalY + 25
    );
    doc.save(`Bill_${tx.refNumber}.pdf`);
  };

  const handleExportXLSX = () => {
    exportRowsToExcel(
      'Sales_Bills',
      filteredSales.map((tx) => ({
        Bill_No: tx.refNumber,
        Date: formatDateDDMMYYYY(tx.date),
        Dealer_Name: tx.counterparty,
        Mobile: tx.dealerPhone || '',
        Address: tx.dealerAddress || '',
        Area_Marketing: tx.marketingPerson || '',
        Items_Count: tx.itemsList?.length || 1,
        Products: tx.itemName,
        Total_Qty: tx.quantity,
        Gross_BDT: tx.grossAmount ?? tx.totalAmount,
        Commission_BDT: tx.totalCommissionAmount ?? 0,
        Adjustment_BDT: tx.adjustmentAmount ?? 0,
        Adjustment_Note: tx.adjustmentReason || '',
        Net_Payable_BDT: tx.totalAmount,
        Paid_BDT: tx.paidAmount,
        Due_BDT: Math.max(0, tx.totalAmount - tx.paidAmount),
        Status: tx.paymentStatus,
      })),
      'T_ONE_Sales_Bills.xlsx'
    );
  };

  const handleExportPDF = () => {
    exportTableToPDF(
      `${companyName} — Sales & Dealer Billing Register`,
      `Bills: ${filteredSales.length} | Net Total: BDT ${formatNumber(summary.netTotal)}`,
      ['Bill No', 'Date', 'Dealer', 'Mobile', 'Area Marketing', 'Items', 'Net (BDT)', 'Paid (BDT)', 'Status'],
      filteredSales.map((tx) => [
        tx.refNumber,
        formatDateDDMMYYYY(tx.date),
        tx.counterparty,
        tx.dealerPhone || '-',
        tx.marketingPerson || '-',
        tx.itemsList?.length || 1,
        formatNumber(tx.totalAmount),
        formatNumber(tx.paidAmount),
        tx.paymentStatus,
      ]),
      'T_ONE_Sales_Register.pdf'
    );
  };

  const runDecisionTriage = async (tx: StockTransaction) => {
    setTriageLabel(tx.refNumber);
    setTriageResult(null);
    setTriageError('');
    setTriageLoading(true);
    setTriageOpen(true);
    try {
      const result = await evaluateErpDecision('transaction', tx as unknown as Record<string, unknown>, {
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

  return (
    <div className="space-y-5">
      {/* Dedicated Sales Section Header & KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Sales Bills</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">{summary.count}</div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Gross Billing</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">{formatBDT(summary.gross)}</div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Dealer Commission</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-sky-700 dark:text-sky-400">{formatBDT(summary.commission)}</div>
        </div>
        <div className="liquid-glass-card p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Net Payable Sales</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400">{formatBDT(summary.netTotal)}</div>
        </div>
        <div className="liquid-glass-card col-span-2 p-3.5 sm:col-span-1">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Dealer Due Balance</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-amber-700 dark:text-amber-400">{formatBDT(summary.due)}</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="liquid-glass-card p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="liquid-glass-subsurface flex flex-wrap items-center gap-1 p-1">
              <button
                type="button"
                onClick={() => setPrefixFilter('ALL')}
                className={`rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  prefixFilter === 'ALL' ? 'liquid-drop-tab-active' : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                }`}
              >
                All Bills
              </button>
              {PREFIX_OPTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPrefixFilter(p)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    prefixFilter === p ? 'liquid-drop-tab-active' : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {SALES_BILL_PREFIX_MAP[p].label}
                </button>
              ))}
            </div>

            <div className="relative w-full min-w-0 sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Bill no, dealer, phone, marketing..."
                aria-label="Search sales bills"
                className="liquid-input w-full py-1.5 pl-8 pr-3 text-xs"
              />
            </div>

            <select
              value={marketingFilter}
              onChange={(e) => setMarketingFilter(e.target.value)}
              aria-label="Filter by Area Marketing Person"
              className="liquid-input px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Marketing ({marketingPersonnel.length})</option>
              {marketingPersonnel.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportXLSX}
              className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
            >
              <FileSpreadsheet className="mr-1 inline h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> XLSX
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="liquid-drop-glass px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
            >
              <FileText className="mr-1 inline h-3.5 w-3.5" /> PDF
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={openCreateSaleModal}
                className="liquid-drop-primary px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
              >
                <Plus className="mr-1 inline h-3.5 w-3.5" /> New Sales Bill
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sales Table */}
      <div className="liquid-table-wrap overflow-hidden">
        <div className="divide-y divide-sky-900/15 dark:divide-slate-700/60 md:hidden">
          {filteredSales.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No sales bills recorded yet.
            </div>
          ) : (
            filteredSales.map((tx) => {
              const due = Math.max(0, tx.totalAmount - tx.paidAmount);
              return (
                <div key={tx.id} className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-num font-bold text-sky-700 dark:text-sky-400">{tx.refNumber}</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{tx.counterparty}</div>
                      {tx.dealerPhone && <div className="text-[11px] text-slate-500">{tx.dealerPhone}</div>}
                      {tx.marketingPerson && (
                        <div className="text-[11px] text-indigo-700 dark:text-indigo-300">Mkt: {tx.marketingPerson}</div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100">{formatBDT(tx.totalAmount)}</div>
                      <div className="text-[11px] text-slate-500">{formatDateDDMMYYYY(tx.date)}</div>
                      <div className={`text-[11px] font-semibold ${due > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {due > 0 ? `Due ${formatBDT(due)}` : 'Paid'}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    {tx.itemsList?.length || 1} item(s) · {tx.itemName}
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setViewBillTx(tx)}
                      className="liquid-drop-glass px-2 py-1 text-[11px] font-medium"
                    >
                      <Eye className="mr-1 inline h-3 w-3" /> Bill Details
                    </button>
                    {canWrite && due > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentModalTx(tx);
                          setPaymentAddAmount(String(due));
                          setPaymentAddDate(getTodayISO());
                          setPaymentAddNote('');
                        }}
                        className="liquid-drop-glass px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                      >
                        <Wallet className="mr-1 inline h-3 w-3" /> Pay
                      </button>
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => openEditSaleModal(tx)}
                        aria-label={`Edit bill ${tx.refNumber}`}
                        className="liquid-drop-icon p-1.5"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(tx)}
                        aria-label={`Delete bill ${tx.refNumber}`}
                        className="liquid-drop-icon p-1.5 text-rose-500"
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

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="liquid-thead text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Bill No</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Dealer Details</th>
                <th className="px-4 py-3 font-semibold">Area Marketing</th>
                <th className="px-4 py-3 font-semibold">Products Sold</th>
                <th className="px-4 py-3 text-right font-semibold">Comm / Adj</th>
                <th className="px-4 py-3 text-right font-semibold">Net Total (BDT)</th>
                <th className="px-4 py-3 font-semibold">Payment</th>
                <th className="px-4 py-3 text-right font-semibold">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No sales bills recorded matching the current filter.
                  </td>
                </tr>
              ) : (
                filteredSales.map((tx) => {
                  const due = Math.max(0, tx.totalAmount - tx.paidAmount);
                  return (
                    <tr key={tx.id} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                      <td className="px-4 py-3 font-mono-num font-bold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                        {tx.refNumber}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDateDDMMYYYY(tx.date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{tx.counterparty}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {tx.dealerPhone || 'No mobile'} {tx.dealerAddress ? `· ${tx.dealerAddress}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                        {tx.marketingPerson || <span className="text-slate-400">Unassigned</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{tx.itemName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {tx.itemsList?.length || 1} line(s) · Qty {formatNumber(tx.quantity, 0)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap">
                        <div className="text-[11px] text-sky-700 dark:text-sky-400">
                          -{formatBDT(tx.totalCommissionAmount ?? 0)}
                        </div>
                        {(tx.adjustmentAmount ?? 0) !== 0 && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300" title={tx.adjustmentReason}>
                            Adj {tx.adjustmentAmount! > 0 ? '+' : ''}{formatBDT(tx.adjustmentAmount!)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatBDT(tx.totalAmount)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {tx.paymentStatus === 'Paid' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num font-semibold text-amber-700 dark:text-amber-400">
                              Due {formatBDT(due)}
                            </span>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPaymentModalTx(tx);
                                  setPaymentAddAmount(String(due));
                                  setPaymentAddDate(getTodayISO());
                                  setPaymentAddNote('');
                                }}
                                className="liquid-drop-glass px-2 py-0.5 text-[11px] font-medium"
                              >
                                Collect
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewBillTx(tx)}
                            aria-label={`View bill ${tx.refNumber}`}
                            title="View full bill breakdown"
                            className="liquid-drop-icon p-1.5 text-slate-600 hover:text-sky-700 dark:text-slate-300"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => runDecisionTriage(tx)}
                            aria-label={`AI Triage ${tx.refNumber}`}
                            title={t(lang, 'aiTriage')}
                            className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openEditSaleModal(tx)}
                              aria-label={`Edit bill ${tx.refNumber}`}
                              className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(tx)}
                              aria-label={`Void bill ${tx.refNumber}`}
                              className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-300"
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

      {/* Create / Edit Multi-Item Sales Bill Modal */}
      {canWrite && modalOpen && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sales-bill-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden">
            <div className="flex shrink-0 items-center justify-between border-b border-white/60 px-4 py-3 sm:px-6 dark:border-slate-700/70">
              <div>
                <h3 id="sales-bill-modal-title" className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingTx ? `Edit Sales Bill (${editingTx.refNumber})` : 'New Dealer Sales Bill'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Prefixes: C (Ceilings), D (Doors), L (Sliding Locks), H (Handles), P (Panel Boards)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close sales bill modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}

              {/* Section 1: Bill Prefix, Bill No, Date & Warehouse */}
              <div className="liquid-glass-subsurface space-y-3 p-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Bill Category Prefix:
                  </span>
                  {PREFIX_OPTIONS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handlePrefixChange(p)}
                      className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition-all ${
                        billPrefix === p
                          ? 'liquid-drop-primary text-white'
                          : 'liquid-drop-glass text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {SALES_BILL_PREFIX_MAP[p].label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="sale-bill-no" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Bill Number (Starts with C/D/L/H/P) *
                    </label>
                    <input
                      id="sale-bill-no"
                      type="text"
                      required
                      value={billNumber}
                      onChange={(e) => setBillNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. C-0001"
                      className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs font-bold uppercase"
                    />
                  </div>
                  <div>
                    <label htmlFor="sale-bill-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Bill Date (Default Today) *
                    </label>
                    <input
                      id="sale-bill-date"
                      type="date"
                      required
                      value={billDate}
                      onChange={(e) => setBillDate(e.target.value)}
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="sale-wh" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Dispatch Warehouse
                    </label>
                    <select
                      id="sale-wh"
                      value={warehouse}
                      onChange={(e) => setWarehouse(e.target.value)}
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    >
                      {warehouses.map((w) => (
                        <option key={w} value={w}>{w}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Dealer & Area Marketing Details */}
              <div className="liquid-glass-subsurface space-y-3 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Dealer &amp; Area Marketing Details
                  </span>
                  {onOpenMarketingSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalOpen(false);
                        onOpenMarketingSettings();
                      }}
                      className="text-[11px] font-semibold text-sky-700 hover:underline dark:text-sky-400"
                    >
                      <UserCheck className="mr-1 inline h-3 w-3" />
                      Edit {marketingPersonnel.length} Marketing Names in Settings
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label htmlFor="sale-dealer-name" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Dealer Name *
                    </label>
                    <input
                      id="sale-dealer-name"
                      type="text"
                      required
                      list="known-dealers-list"
                      value={dealerName}
                      onChange={(e) => handleDealerNameChange(e.target.value)}
                      placeholder="Enter dealer / party name"
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    />
                    <datalist id="known-dealers-list">
                      {knownDealers.map((d) => (
                        <option key={d.name} value={d.name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label htmlFor="sale-dealer-mobile" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Dealer Mobile Number *
                    </label>
                    <input
                      id="sale-dealer-mobile"
                      type="tel"
                      required
                      value={dealerPhone}
                      onChange={(e) => setDealerPhone(e.target.value)}
                      placeholder="e.g. 01711-000000"
                      className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="sale-marketing-person" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Name of Dealer Area Marketing *
                    </label>
                    <select
                      id="sale-marketing-person"
                      value={marketingPerson}
                      onChange={(e) => setMarketingPerson(e.target.value)}
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    >
                      <option value="">-- Select Marketing Person --</option>
                      {marketingPersonnel.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="sale-dealer-address" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Dealer Address *
                    </label>
                    <input
                      id="sale-dealer-address"
                      type="text"
                      required
                      value={dealerAddress}
                      onChange={(e) => setDealerAddress(e.target.value)}
                      placeholder="Shop / Bazar / District address"
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="sale-do-limit" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Dealer DO Limit (BDT)
                    </label>
                    <input
                      id="sale-do-limit"
                      type="number"
                      step="0.01"
                      value={dealerDoLimit}
                      onChange={(e) => setDealerDoLimit(e.target.value)}
                      placeholder="Optional credit DO limit"
                      className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Multi-Court / Multi-Product Line Items */}
              <div className="liquid-glass-subsurface space-y-3 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Bill Products (Multi-Court Items, Quantities, Amounts &amp; Item Commission %)
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Add products from any category/court against this bill number.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <span>Bill Default Comm %:</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={billCommissionPct}
                        onChange={(e) => applyBillCommissionToAllLines(e.target.value)}
                        className="liquid-input w-16 px-2 py-1 text-right font-mono-num text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setLines((prev) => [...prev, makeDefaultLine(billCommissionPct)])}
                      className="liquid-drop-glass px-2.5 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300"
                    >
                      <Plus className="mr-1 inline h-3.5 w-3.5" /> Add Product Line
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {lines.map((line, idx) => {
                    const lineCalc = calculateSalesBillLine(
                      parseFloat(line.quantity) || 0,
                      parseFloat(line.unitPrice) || 0,
                      parseFloat(line.commissionPercent) || 0
                    );
                    return (
                      <div
                        key={line.uid}
                        className="rounded-xl border border-slate-200/80 bg-white/70 p-3 dark:border-slate-700/70 dark:bg-slate-900/50"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              Item #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateLine(line.uid, { isCustom: !line.isCustom })}
                              className="rounded-lg border border-slate-300/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200"
                            >
                              {line.isCustom ? 'Switch to Catalog' : 'Switch to Manual Item'}
                            </button>
                          </div>
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setLines((prev) => prev.filter((x) => x.uid !== line.uid))}
                              aria-label={`Remove item ${idx + 1}`}
                              className="text-rose-500 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <div className="sm:col-span-4">
                            <label className="block text-[10px] font-medium text-slate-500">Product</label>
                            {!line.isCustom ? (
                              <select
                                value={line.itemId}
                                onChange={(e) => {
                                  const prod = products.find((p) => p.id === e.target.value);
                                  if (prod) {
                                    updateLine(line.uid, {
                                      itemId: prod.id,
                                      itemName: prod.name,
                                      category: prod.category,
                                      unit: prod.unit,
                                      unitPrice: String(prod.sellingPrice),
                                    });
                                  }
                                }}
                                className="liquid-input mt-0.5 w-full px-2 py-1.5 text-xs"
                              >
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.code} · {p.name} (Stock: {p.currentStock})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={line.itemName}
                                onChange={(e) => updateLine(line.uid, { itemName: e.target.value })}
                                placeholder="Enter product name"
                                className="liquid-input mt-0.5 w-full px-2 py-1.5 text-xs"
                              />
                            )}
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-medium text-slate-500">Court / Category</label>
                            <input
                              type="text"
                              list={`court-opts-${line.uid}`}
                              value={line.category}
                              onChange={(e) => updateLine(line.uid, { category: e.target.value })}
                              className="liquid-input mt-0.5 w-full px-2 py-1.5 text-xs"
                            />
                            <datalist id={`court-opts-${line.uid}`}>
                              {COURT_OPTIONS.map((c) => (
                                <option key={c} value={c} />
                              ))}
                            </datalist>
                          </div>

                          <div className="sm:col-span-1">
                            <label className="block text-[10px] font-medium text-slate-500">Qty</label>
                            <input
                              type="number"
                              step="0.01"
                              value={line.quantity}
                              onChange={(e) => updateLine(line.uid, { quantity: e.target.value })}
                              className="liquid-input mt-0.5 w-full px-2 py-1.5 font-mono-num text-xs"
                            />
                          </div>

                          <div className="sm:col-span-1">
                            <label className="block text-[10px] font-medium text-slate-500">Rate</label>
                            <input
                              type="number"
                              step="0.01"
                              value={line.unitPrice}
                              onChange={(e) => updateLine(line.uid, { unitPrice: e.target.value })}
                              className="liquid-input mt-0.5 w-full px-2 py-1.5 font-mono-num text-xs"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-medium text-slate-500">Bill Amt (Gross)</label>
                            <input
                              type="number"
                              step="0.01"
                              value={line.grossAmountOverride}
                              onChange={(e) => handleGrossAmountEdit(line.uid, e.target.value)}
                              className="liquid-input mt-0.5 w-full px-2 py-1.5 font-mono-num text-xs"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-medium text-slate-500">Item Comm %</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              value={line.commissionPercent}
                              onChange={(e) => updateLine(line.uid, { commissionPercent: e.target.value })}
                              className="liquid-input mt-0.5 w-full px-2 py-1.5 font-mono-num text-xs"
                            />
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-end gap-4 text-[11px] text-slate-600 dark:text-slate-300">
                          <span>Gross: <strong className="font-mono-num">{formatBDT(lineCalc.grossAmount)}</strong></span>
                          <span className="text-sky-700 dark:text-sky-400">
                            Comm ({lineCalc.commissionPercent}%): <strong className="font-mono-num">-{formatBDT(lineCalc.commissionAmount)}</strong>
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Net Line: <strong className="font-mono-num">{formatBDT(lineCalc.netAmount)}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section 4: Manual Adjustment Outside % + Calculation Summary + Payment */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="liquid-glass-subsurface space-y-3 p-3.5">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Manual Amount Adjustment (Outside %) &amp; Payment
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="sale-adj-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Adjustment Amount (+/- BDT)
                      </label>
                      <input
                        id="sale-adj-amt"
                        type="number"
                        step="0.01"
                        value={adjustmentAmount}
                        onChange={(e) => setAdjustmentAmount(e.target.value)}
                        placeholder="-500 or +200"
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="sale-paid-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Paid Amount Now (BDT)
                      </label>
                      <input
                        id="sale-paid-amt"
                        type="number"
                        step="0.01"
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(e.target.value)}
                        placeholder={`Full (${liveTotals.netPayable})`}
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="sale-adj-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Adjustment Reason / Note {parseFloat(adjustmentAmount) ? '(Required for adjustment) *' : '(Optional)'}
                    </label>
                    <input
                      id="sale-adj-reason"
                      type="text"
                      value={adjustmentReason}
                      onChange={(e) => setAdjustmentReason(e.target.value)}
                      placeholder="Explain why amount was adjusted outside percentage..."
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="sale-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      Delivery / Bill Notes
                    </label>
                    <input
                      id="sale-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Transport, challan or dealer remarks..."
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="liquid-glass-subsurface flex flex-col justify-between p-4 text-xs">
                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Live Bill Payable Calculation
                    </div>
                    <div className="flex justify-between">
                      <span>Total Items &amp; Quantity:</span>
                      <strong className="font-mono-num">{lines.length} item(s) · {formatNumber(liveTotals.totalQuantity, 2)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Gross Billing Amount:</span>
                      <strong className="font-mono-num">{formatBDT(liveTotals.grossTotal)}</strong>
                    </div>
                    <div className="flex justify-between text-sky-700 dark:text-sky-400">
                      <span>Dealer Commission (-):</span>
                      <strong className="font-mono-num">-{formatBDT(liveTotals.totalCommission)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Subtotal After Commission:</span>
                      <strong className="font-mono-num">{formatBDT(liveTotals.netBeforeAdjustment)}</strong>
                    </div>
                    <div className="flex justify-between text-amber-700 dark:text-amber-300">
                      <span>Manual Adjustment (+/-):</span>
                      <strong className="font-mono-num">
                        {liveTotals.adjustmentAmount >= 0 ? '+' : ''}
                        {formatBDT(liveTotals.adjustmentAmount)}
                      </strong>
                    </div>
                  </div>
                  <div className="mt-4 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
                    <div className="flex items-center justify-between text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      <span>Total Money to be Paid:</span>
                      <span className="font-mono-num text-lg">{formatBDT(liveTotals.netPayable)}</span>
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Remaining Due Balance:</span>
                      <span className="font-mono-num font-semibold">
                        {formatBDT(
                          Math.max(
                            0,
                            liveTotals.netPayable -
                              (paidAmount.trim() === ''
                                ? liveTotals.netPayable
                                : Math.max(0, parseFloat(paidAmount) || 0))
                          )
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              </div>
              <div className="flex shrink-0 justify-end gap-2 border-t border-white/60 px-4 py-3 sm:px-6 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-medium"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-5 py-2 text-xs font-semibold text-white"
                >
                  {editingTx ? 'Update Sales Bill' : 'Save Sales Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Bill Breakdown Modal */}
      {viewBillTx && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[92vh] w-full max-w-2xl overflow-y-auto p-5">
            <div className="flex items-start justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <div>
                <div className="font-mono-num text-xs font-bold text-sky-700 dark:text-sky-400">
                  BILL NO: {viewBillTx.refNumber}
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {viewBillTx.counterparty}
                </h3>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Date: {formatDateDDMMYYYY(viewBillTx.date)} · Mobile: {viewBillTx.dealerPhone || 'N/A'}
                </div>
                {viewBillTx.dealerAddress && (
                  <div className="text-xs text-slate-500 dark:text-slate-400">Address: {viewBillTx.dealerAddress}</div>
                )}
                {viewBillTx.marketingPerson && (
                  <div className="mt-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                    Area Marketing: {viewBillTx.marketingPerson}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewBillTx(null)}
                aria-label="Close bill breakdown"
                className="liquid-drop-icon p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 font-semibold">Product</th>
                    <th className="py-2 font-semibold">Court</th>
                    <th className="py-2 text-right font-semibold">Qty</th>
                    <th className="py-2 text-right font-semibold">Gross</th>
                    <th className="py-2 text-right font-semibold">Comm %</th>
                    <th className="py-2 text-right font-semibold">Net (BDT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                  {(viewBillTx.itemsList && viewBillTx.itemsList.length > 0
                    ? viewBillTx.itemsList
                    : [
                        {
                          itemId: viewBillTx.itemId,
                          itemName: viewBillTx.itemName,
                          category: '-',
                          quantity: viewBillTx.quantity,
                          unit: viewBillTx.unit,
                          unitPrice: viewBillTx.unitPrice,
                          grossAmount: viewBillTx.grossAmount ?? viewBillTx.totalAmount,
                          commissionPercent: viewBillTx.billCommissionPercent ?? 0,
                          commissionAmount: viewBillTx.totalCommissionAmount ?? 0,
                          total: viewBillTx.totalAmount,
                        },
                      ]
                  ).map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 font-medium">{it.itemName}</td>
                      <td className="py-2 text-slate-500">{it.category || '-'}</td>
                      <td className="py-2 text-right font-mono-num">{it.quantity} {it.unit}</td>
                      <td className="py-2 text-right font-mono-num">{formatBDT(it.grossAmount ?? it.quantity * it.unitPrice)}</td>
                      <td className="py-2 text-right font-mono-num">{it.commissionPercent ?? 0}%</td>
                      <td className="py-2 text-right font-mono-num font-semibold">{formatBDT(it.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="liquid-glass-subsurface mt-4 space-y-1.5 p-3.5 text-xs">
              <div className="flex justify-between">
                <span>Gross Total:</span>
                <strong className="font-mono-num">{formatBDT(viewBillTx.grossAmount ?? viewBillTx.totalAmount)}</strong>
              </div>
              <div className="flex justify-between text-sky-700 dark:text-sky-400">
                <span>Total Dealer Commission (-):</span>
                <strong className="font-mono-num">-{formatBDT(viewBillTx.totalCommissionAmount ?? 0)}</strong>
              </div>
              {(viewBillTx.adjustmentAmount ?? 0) !== 0 && (
                <div className="flex justify-between text-amber-700 dark:text-amber-300">
                  <span>Manual Adjustment ({viewBillTx.adjustmentReason || 'No note'}):</span>
                  <strong className="font-mono-num">
                    {viewBillTx.adjustmentAmount! > 0 ? '+' : ''}
                    {formatBDT(viewBillTx.adjustmentAmount!)}
                  </strong>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200/70 pt-2 text-sm font-bold dark:border-slate-700">
                <span>Net Payable Amount:</span>
                <span className="font-mono-num">{formatBDT(viewBillTx.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Total Paid ({viewBillTx.paymentHistory?.length || (viewBillTx.paidAmount > 0 ? 1 : 0)} payment(s)):</span>
                <strong className="font-mono-num">{formatBDT(viewBillTx.paidAmount)}</strong>
              </div>
              <div className="flex justify-between text-amber-700 dark:text-amber-400">
                <span>Outstanding Due:</span>
                <strong className="font-mono-num">{formatBDT(Math.max(0, viewBillTx.totalAmount - viewBillTx.paidAmount))}</strong>
              </div>
            </div>

            {viewBillTx.paymentHistory && viewBillTx.paymentHistory.length > 0 && (
              <div className="mt-3 text-xs">
                <div className="font-semibold text-slate-700 dark:text-slate-300">Payment History</div>
                <div className="mt-1 space-y-1">
                  {viewBillTx.paymentHistory.map((ph, i) => (
                    <div key={i} className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400">
                      <span>{formatDateDDMMYYYY(ph.date)} · {ph.note || 'Payment'}</span>
                      <span className="font-mono-num font-semibold">{formatBDT(ph.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handlePrintSingleBillPDF(viewBillTx)}
                className="liquid-drop-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Download PDF Bill
              </button>
              <button
                type="button"
                onClick={() => setViewBillTx(null)}
                className="liquid-drop-glass px-4 py-2 text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collect Payment Modal */}
      {canWrite && paymentModalTx && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="liquid-glass-modal w-full max-w-md p-5">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700">
              <h3 className="text-sm font-bold">Collect Dealer Payment ({paymentModalTx.refNumber})</h3>
              <button type="button" onClick={() => setPaymentModalTx(null)} aria-label="Close payment modal" className="liquid-drop-icon p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddPartialPayment} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Payment Amount (BDT)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={paymentAddAmount}
                  onChange={(e) => setPaymentAddAmount(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block font-medium">Payment Date</label>
                <input
                  type="date"
                  required
                  value={paymentAddDate}
                  onChange={(e) => setPaymentAddDate(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium">Payment Note / Method</label>
                <input
                  type="text"
                  value={paymentAddNote}
                  onChange={(e) => setPaymentAddNote(e.target.value)}
                  placeholder="Cash / Bank Deposit / Cheque no."
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPaymentModalTx(null)} className="liquid-drop-glass px-3 py-1.5 font-medium">
                  Cancel
                </button>
                <button type="submit" className="liquid-drop-primary px-4 py-1.5 font-semibold text-white">
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI Triage Modal */}
      {triageOpen && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="liquid-glass-modal w-full max-w-md p-5">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700">
              <h3 className="text-sm font-bold">AI Triage · {triageLabel}</h3>
              <button type="button" onClick={() => setTriageOpen(false)} aria-label="Close triage modal" className="liquid-drop-icon p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 text-xs">
              {triageLoading && <p className="text-slate-500">Analyzing sales bill...</p>}
              {triageError && <p className="text-rose-600">{triageError}</p>}
              {triageResult && (
                <div className="space-y-2">
                  <div>
                    Routing Priority: <strong>{triageResult.routingPriority?.choice || 'Standard'}</strong>
                  </div>
                  <div>
                    Risk Score:{' '}
                    <strong>
                      {triageResult.operationalRisk?.score ?? 0}/{triageResult.operationalRisk?.maxScore ?? 3}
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
        title="Void Sales Bill & Reverse Stock"
        message={
          deleteTarget
            ? `Void sales bill "${deleteTarget.refNumber}" (${deleteTarget.counterparty})? Stock for all sold products on this bill will be restored.`
            : ''
        }
        confirmLabel="Void Bill"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteSale(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
