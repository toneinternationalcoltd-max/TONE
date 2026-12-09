import type {
  BillOfMaterials,
  BOMItem,
  CustomLowStockAlert,
  DashboardMetrics,
  DateFilterPreset,
  ERPState,
  ExpenseRecord,
  MaterialStatus,
  PaymentStepRecord,
  ProductStatus,
  RawMaterial,
  SalesBillLineItem,
  SalesBillPrefix,
  StockTransaction,
  UserRole,
} from '../types/erp';

export const SALES_BILL_PREFIX_MAP: Record<SalesBillPrefix, { code: SalesBillPrefix; label: string; courtName: string }> = {
  C: { code: 'C', label: 'C - Ceilings', courtName: 'Ceilings' },
  D: { code: 'D', label: 'D - Doors', courtName: 'Doors' },
  L: { code: 'L', label: 'L - Sliding Locks', courtName: 'Sliding Locks' },
  H: { code: 'H', label: 'H - Handles', courtName: 'Handles' },
  P: { code: 'P', label: 'P - Panel Boards', courtName: 'Panel Boards' },
};

export function isValidSalesBillNumber(billNumber: string): boolean {
  const trimmed = billNumber.trim().toUpperCase();
  if (trimmed.length < 2) return false;
  return /^[CDLHP]/.test(trimmed);
}

export function calculateSalesBillLine(
  quantity: number,
  unitPrice: number,
  commissionPercent: number
): { grossAmount: number; commissionPercent: number; commissionAmount: number; netAmount: number } {
  const safeQty = Math.max(0, Number.isFinite(quantity) ? quantity : 0);
  const safePrice = Math.max(0, Number.isFinite(unitPrice) ? unitPrice : 0);
  const safePct = Math.max(0, Math.min(100, Number.isFinite(commissionPercent) ? commissionPercent : 0));
  const grossAmount = round2(safeQty * safePrice);
  const commissionAmount = round2(grossAmount * (safePct / 100));
  const netAmount = round2(grossAmount - commissionAmount);
  return {
    grossAmount,
    commissionPercent: round2(safePct),
    commissionAmount,
    netAmount,
  };
}

export function calculateSalesBillTotals(
  lines: Array<{ quantity: number; unitPrice: number; commissionPercent?: number }>,
  adjustmentAmount = 0
): {
  totalQuantity: number;
  grossTotal: number;
  totalCommission: number;
  netBeforeAdjustment: number;
  adjustmentAmount: number;
  netPayable: number;
} {
  let totalQuantity = 0;
  let grossTotal = 0;
  let totalCommission = 0;
  let netBeforeAdjustment = 0;

  for (const line of lines) {
    const calc = calculateSalesBillLine(line.quantity, line.unitPrice, line.commissionPercent || 0);
    totalQuantity += Math.max(0, Number.isFinite(line.quantity) ? line.quantity : 0);
    grossTotal += calc.grossAmount;
    totalCommission += calc.commissionAmount;
    netBeforeAdjustment += calc.netAmount;
  }

  const safeAdj = Number.isFinite(adjustmentAmount) ? round2(adjustmentAmount) : 0;
  const netPayable = round2(Math.max(0, netBeforeAdjustment + safeAdj));

  return {
    totalQuantity: round2(totalQuantity),
    grossTotal: round2(grossTotal),
    totalCommission: round2(totalCommission),
    netBeforeAdjustment: round2(netBeforeAdjustment),
    adjustmentAmount: safeAdj,
    netPayable,
  };
}

export interface PaymentStepDraftInput {
  id?: string;
  date?: string;
  time?: string;
  amount: number | string;
  paymentMethod?: string;
  checkNumber?: string;
  bankName?: string;
  transactionId?: string;
  note?: string;
}

export function summarizePaymentSteps(
  steps: PaymentStepDraftInput[],
  totalAmount: number
): {
  normalizedSteps: PaymentStepRecord[];
  rawTotalPaid: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: StockTransaction['paymentStatus'];
  overpaid: boolean;
} {
  const safeTotal = round2(Math.max(0, Number.isFinite(totalAmount) ? totalAmount : 0));
  const normalizedSteps: PaymentStepRecord[] = [];
  let rawTotalPaid = 0;

  for (const step of steps) {
    const parsedAmount =
      typeof step.amount === 'number' ? step.amount : parseFloat(String(step.amount || '0'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) continue;
    const cleanAmount = round2(parsedAmount);
    rawTotalPaid = round2(rawTotalPaid + cleanAmount);
    normalizedSteps.push({
      id: step.id || `pay-step-${normalizedSteps.length + 1}`,
      stepNumber: normalizedSteps.length + 1,
      date: (step.date || '').trim() || getTodayISO(),
      time: (step.time || '').trim() || undefined,
      amount: cleanAmount,
      paymentMethod: (step.paymentMethod || 'Check').trim() || 'Check',
      checkNumber: (step.checkNumber || '').trim() || undefined,
      bankName: (step.bankName || '').trim() || undefined,
      transactionId: (step.transactionId || '').trim() || undefined,
      note: (step.note || '').trim() || undefined,
    });
  }

  const overpaid = safeTotal > 0 ? rawTotalPaid > round2(safeTotal + 0.01) : rawTotalPaid > 0.01;
  const paidAmount = round2(Math.min(safeTotal, rawTotalPaid));
  const dueAmount = round2(Math.max(0, safeTotal - paidAmount));
  const paymentStatus: StockTransaction['paymentStatus'] =
    safeTotal === 0
      ? 'Paid'
      : paidAmount >= safeTotal
      ? 'Paid'
      : paidAmount > 0
      ? 'Partial'
      : 'Pending';

  return {
    normalizedSteps,
    rawTotalPaid,
    paidAmount,
    dueAmount,
    paymentStatus,
    overpaid,
  };
}

export function formatNumber(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatBDT(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}৳ ${formatNumber(Math.abs(safe), decimals)}`;
}

export function formatDateDDMMYYYY(dateInput: string): string {
  if (!dateInput) return '-';
  const datePart = dateInput.split('T')[0];
  const parts = datePart.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateInput;
}

export function generateNextCode(prefix: string, existingCodes: string[], pad = 4): string {
  let maxNum = 0;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escaped}(\\d+)$`);
  for (const code of existingCodes) {
    const match = code.trim().match(regex);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(pad, '0')}`;
}

export function computeMaterialStatus(
  currentStock: number,
  reorderLevel: number,
  minStock: number,
  explicitStatus?: MaterialStatus
): MaterialStatus {
  if (explicitStatus === 'Inactive') return 'Inactive';
  if (currentStock <= 0) return 'Out of Stock';
  if (currentStock <= Math.max(reorderLevel, minStock)) return 'Low Stock';
  return 'Active';
}

export function computeProductStatus(
  currentStock: number,
  minStock: number,
  explicitStatus?: ProductStatus
): ProductStatus {
  if (explicitStatus === 'Discontinued') return 'Discontinued';
  if (currentStock <= 0) return 'Out of Stock';
  if (currentStock <= minStock) return 'Low Stock';
  return 'Active';
}

export interface BOMCostSummary {
  materialCostPerUnit: number;
  wastageCostPerUnit: number;
  totalMaterialWithWastage: number;
  estimatedUnitProductionCost: number;
}

export function computeBOMTotals(items: BOMItem[], overheadCostPerUnit: number): BOMCostSummary {
  let materialCostPerUnit = 0;
  let wastageCostPerUnit = 0;

  for (const item of items) {
    const base = item.requiredQty * item.unitCost;
    const wastage = base * (item.wastagePercent / 100);
    materialCostPerUnit += base;
    wastageCostPerUnit += wastage;
  }

  const totalMaterialWithWastage = materialCostPerUnit + wastageCostPerUnit;
  const estimatedUnitProductionCost = totalMaterialWithWastage + Math.max(0, overheadCostPerUnit);

  return {
    materialCostPerUnit: round2(materialCostPerUnit),
    wastageCostPerUnit: round2(wastageCostPerUnit),
    totalMaterialWithWastage: round2(totalMaterialWithWastage),
    estimatedUnitProductionCost: round2(estimatedUnitProductionCost),
  };
}

export interface MaterialRequirementLine {
  rawMaterialId: string;
  rawMaterialCode: string;
  rawMaterialName: string;
  unit: string;
  baseRequiredQty: number;
  wastageQty: number;
  totalRequiredQty: number;
  availableStock: number;
  shortageQty: number;
  lineCost: number;
  isShortage: boolean;
}

export function calculateMaterialRequirements(
  bom: BillOfMaterials,
  plannedQty: number,
  rawMaterials: RawMaterial[]
): { lines: MaterialRequirementLine[]; totalBatchCost: number; hasAnyShortage: boolean } {
  const safeQty = Math.max(0, plannedQty);
  const materialMap = new Map(rawMaterials.map((rm) => [rm.id, rm]));
  let totalBatchCost = 0;
  let hasAnyShortage = false;

  const lines: MaterialRequirementLine[] = bom.items.map((item) => {
    const rm = materialMap.get(item.rawMaterialId);
    const availableStock = rm ? rm.currentStock : 0;
    const baseRequiredQty = round2(item.requiredQty * safeQty);
    const wastageQty = round2(baseRequiredQty * (item.wastagePercent / 100));
    const totalRequiredQty = round2(baseRequiredQty + wastageQty);
    const shortageQty = round2(Math.max(0, totalRequiredQty - availableStock));
    const lineCost = round2(totalRequiredQty * item.unitCost);
    const isShortage = shortageQty > 0;
    if (isShortage) hasAnyShortage = true;
    totalBatchCost += lineCost;

    return {
      rawMaterialId: item.rawMaterialId,
      rawMaterialCode: item.rawMaterialCode,
      rawMaterialName: item.rawMaterialName,
      unit: item.unit,
      baseRequiredQty,
      wastageQty,
      totalRequiredQty,
      availableStock,
      shortageQty,
      lineCost,
      isShortage,
    };
  });

  const overheadTotal = round2((bom.overheadCostPerUnit || 0) * safeQty);

  return {
    lines,
    totalBatchCost: round2(totalBatchCost + overheadTotal),
    hasAnyShortage,
  };
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isDateInRange(
  dateStr: string,
  preset: DateFilterPreset,
  customStart?: string,
  customEnd?: string,
  referenceDate: Date = new Date()
): boolean {
  if (!dateStr) return false;
  const target = dateStr.split('T')[0];
  const ref = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const todayStr = toYMD(ref);

  if (preset === 'today') {
    return target === todayStr;
  }
  if (preset === 'yesterday') {
    const yest = new Date(ref);
    yest.setDate(yest.getDate() - 1);
    return target === toYMD(yest);
  }
  if (preset === 'this_week') {
    const dayOfWeek = ref.getDay();
    const startOfWeek = new Date(ref);
    startOfWeek.setDate(ref.getDate() - dayOfWeek);
    return target >= toYMD(startOfWeek) && target <= todayStr;
  }
  if (preset === 'this_month') {
    const startOfMonth = toYMD(new Date(ref.getFullYear(), ref.getMonth(), 1));
    return target >= startOfMonth && target <= todayStr;
  }
  if (preset === 'prev_month') {
    const startPrev = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
    const endPrev = new Date(ref.getFullYear(), ref.getMonth(), 0);
    return target >= toYMD(startPrev) && target <= toYMD(endPrev);
  }
  if (preset === 'this_year') {
    const startOfYear = `${ref.getFullYear()}-01-01`;
    return target >= startOfYear && target <= `${ref.getFullYear()}-12-31`;
  }
  if (preset === 'custom') {
    if (customStart && target < customStart) return false;
    if (customEnd && target > customEnd) return false;
    return true;
  }
  return true;
}

export function computeDashboardMetrics(
  state: ERPState,
  preset: DateFilterPreset,
  customStart?: string,
  customEnd?: string,
  referenceDate: Date = new Date()
): DashboardMetrics {
  const totalProducts = state.products.length;
  const totalRawMaterials = state.rawMaterials.length;
  const totalFinishedGoodsQty = state.products.reduce((acc, p) => acc + p.currentStock, 0);

  const rawStockValue = state.rawMaterials.reduce(
    (acc, rm) => acc + rm.currentStock * rm.averageCost,
    0
  );
  const finishedStockValue = state.products.reduce(
    (acc, p) => acc + p.currentStock * p.productionCost,
    0
  );
  const totalStockValue = round2(rawStockValue + finishedStockValue);

  const filteredTx = state.transactions.filter((tx) =>
    isDateInRange(tx.date, preset, customStart, customEnd, referenceDate)
  );
  const filteredOrders = state.productionOrders.filter((o) =>
    isDateInRange(o.productionDate, preset, customStart, customEnd, referenceDate)
  );
  const filteredExpenses = state.expenses.filter((e) =>
    isDateInRange(e.date, preset, customStart, customEnd, referenceDate)
  );

  const totalPurchase = round2(
    filteredTx.filter((t) => t.type === 'Purchase').reduce((s, t) => s + t.totalAmount, 0)
  );
  const totalSales = round2(
    filteredTx.filter((t) => t.type === 'Sale').reduce((s, t) => s + t.totalAmount, 0)
  );

  const totalProductionQty = round2(
    filteredOrders
      .filter((o) => o.status === 'Completed')
      .reduce((s, o) => s + o.actualProducedQty, 0)
  );
  const productionPendingCount = filteredOrders.filter(
    (o) => o.status === 'Planned' || o.status === 'In Progress'
  ).length;
  const productionCompletedCount = filteredOrders.filter((o) => o.status === 'Completed').length;

  const totalStockInQty = round2(
    filteredTx
      .filter((t) => t.type === 'Purchase' || t.type === 'Stock In' || t.type === 'Production Output')
      .reduce((s, t) => s + t.quantity, 0)
  );
  const totalStockOutQty = round2(
    filteredTx
      .filter((t) => t.type === 'Sale' || t.type === 'Stock Out' || t.type === 'Production Issue')
      .reduce((s, t) => s + t.quantity, 0)
  );
  const totalStockDamageQty = round2(
    filteredTx.filter((t) => t.type === 'Damage').reduce((s, t) => s + t.quantity, 0)
  );
  const totalWastageQty = round2(
    filteredTx.filter((t) => t.type === 'Wastage').reduce((s, t) => s + t.quantity, 0)
  );

  // Receivables & Payables are outstanding open balances across all transactions
  const totalReceivables = round2(
    state.transactions
      .filter((t) => t.type === 'Sale' && t.paymentStatus !== 'Paid')
      .reduce((s, t) => s + Math.max(0, t.totalAmount - t.paidAmount), 0)
  );
  const totalPayables = round2(
    state.transactions
      .filter((t) => t.type === 'Purchase' && t.paymentStatus !== 'Paid')
      .reduce((s, t) => s + Math.max(0, t.totalAmount - t.paidAmount), 0)
  );

  const totalExpenses = round2(filteredExpenses.reduce((s, e) => s + e.amount, 0));

  // Net Profit = Sales Revenue - COGS (Purchase / Production Issue cost + Damage/Wastage) - Operating Expenses
  const productMap = new Map(state.products.map((p) => [p.id, p]));
  const estimatedCogs = filteredTx
    .filter((t) => t.type === 'Sale')
    .reduce((s, t) => {
      if (t.itemsList && t.itemsList.length > 0) {
        return (
          s +
          t.itemsList.reduce((ls, li) => {
            const prod = productMap.get(li.itemId);
            return ls + (prod ? prod.productionCost * li.quantity : li.total * 0.68);
          }, 0)
        );
      }
      const prod = productMap.get(t.itemId);
      return s + (prod ? prod.productionCost * t.quantity : t.totalAmount * 0.68);
    }, 0);
  const damageWastageLoss = filteredTx
    .filter((t) => t.type === 'Damage' || t.type === 'Wastage')
    .reduce((s, t) => s + t.totalAmount, 0);

  const netProfit = Math.max(0, round2(totalSales - estimatedCogs - damageWastageLoss - totalExpenses));

  const lowStockAlerts = computeLowStockAlertItems(state).filter((a) => a.triggered).length;

  const pendingPurchaseOrders = state.transactions.filter(
    (t) => t.type === 'Purchase' && t.paymentStatus !== 'Paid'
  ).length;
  const pendingProductionOrders = state.productionOrders.filter(
    (o) => o.status === 'Planned' || o.status === 'In Progress'
  ).length;

  return {
    totalProducts,
    totalRawMaterials,
    totalFinishedGoodsQty: round2(totalFinishedGoodsQty),
    totalStockValue,
    totalPurchase,
    totalSales,
    totalProductionQty,
    productionPendingCount,
    productionCompletedCount,
    totalStockInQty,
    totalStockOutQty,
    totalStockDamageQty,
    totalWastageQty,
    totalReceivables,
    totalPayables,
    totalExpenses,
    netProfit,
    lowStockAlerts,
    pendingPurchaseOrders,
    pendingProductionOrders,
  };
}

export function applyStartProduction(state: ERPState, orderId: string): { nextState: ERPState; error?: string } {
  const order = state.productionOrders.find((o) => o.id === orderId);
  if (!order) return { nextState: state, error: 'Production order not found.' };
  if (order.status !== 'Planned') {
    return { nextState: state, error: 'Only Planned orders can be started.' };
  }
  const bom = state.boms.find((b) => b.id === order.bomId);
  if (!bom) return { nextState: state, error: 'Linked BOM not found.' };

  const req = calculateMaterialRequirements(bom, order.plannedQty, state.rawMaterials);
  if (req.hasAnyShortage) {
    const shortNames = req.lines
      .filter((l) => l.isShortage)
      .map((l) => `${l.rawMaterialName} (short ${l.shortageQty} ${l.unit})`)
      .join(', ');
    return { nextState: state, error: `Insufficient raw material stock: ${shortNames}` };
  }

  const reqById = new Map(req.lines.map((l) => [l.rawMaterialId, l]));
  const nowDate = order.startDate || new Date().toISOString().split('T')[0];

  const updatedRawMaterials = state.rawMaterials.map((rm) => {
    const line = reqById.get(rm.id);
    if (!line) return rm;
    const nextStock = round2(Math.max(0, rm.currentStock - line.totalRequiredQty));
    return {
      ...rm,
      currentStock: nextStock,
      status: computeMaterialStatus(nextStock, rm.reorderLevel, rm.minStock, rm.status),
      updatedAt: new Date().toISOString(),
    };
  });

  const newTransactions = req.lines.map((line, idx) => ({
    id: `tx-issue-${order.id}-${idx}-${Date.now()}`,
    refNumber: generateNextCode(
      'ISS-',
      state.transactions.map((t) => t.refNumber)
    ),
    date: nowDate,
    type: 'Production Issue' as const,
    itemType: 'raw_material' as const,
    itemId: line.rawMaterialId,
    itemName: line.rawMaterialName,
    quantity: line.totalRequiredQty,
    unit: line.unit,
    unitPrice: line.totalRequiredQty > 0 ? round2(line.lineCost / line.totalRequiredQty) : 0,
    totalAmount: line.lineCost,
    counterparty: `Floor · ${order.orderNumber}`,
    paymentStatus: 'Paid' as const,
    paidAmount: line.lineCost,
    warehouse: order.rawMaterialWarehouse,
    notes: `Material issued for ${order.orderNumber} (${order.productName})`,
  }));

  const updatedOrders = state.productionOrders.map((o) =>
    o.id === orderId ? { ...o, status: 'In Progress' as const } : o
  );

  return {
    nextState: {
      ...state,
      rawMaterials: updatedRawMaterials,
      productionOrders: updatedOrders,
      transactions: [...newTransactions, ...state.transactions],
    },
  };
}

export function applyCompleteProduction(
  state: ERPState,
  orderId: string,
  actualProducedQty: number,
  wastageQty: number,
  completedDate: string
): { nextState: ERPState; error?: string } {
  const order = state.productionOrders.find((o) => o.id === orderId);
  if (!order) return { nextState: state, error: 'Production order not found.' };
  if (order.status !== 'In Progress' && order.status !== 'Planned') {
    return { nextState: state, error: 'Order is already completed or cancelled.' };
  }
  if (actualProducedQty <= 0) {
    return { nextState: state, error: 'Actual produced quantity must be greater than zero.' };
  }

  let workingState = state;
  if (order.status === 'Planned') {
    const started = applyStartProduction(state, orderId);
    if (started.error) return started;
    workingState = started.nextState;
  }

  const product = workingState.products.find((p) => p.id === order.productId);
  if (!product) return { nextState: state, error: 'Finished product not found.' };

  const updatedProducts = workingState.products.map((p) => {
    if (p.id !== order.productId) return p;
    const nextStock = round2(p.currentStock + actualProducedQty);
    return {
      ...p,
      currentStock: nextStock,
      status: computeProductStatus(nextStock, p.minStock, p.status),
      updatedAt: new Date().toISOString(),
    };
  });

  const existingRefs = workingState.transactions.map((t) => t.refNumber);
  const outputRef = generateNextCode('PRD-IN-', existingRefs);
  const addedTx: StockTransaction[] = [
    {
      id: `tx-out-${order.id}-${Date.now()}`,
      refNumber: outputRef,
      date: completedDate,
      type: 'Production Output' as const,
      itemType: 'product' as const,
      itemId: product.id,
      itemName: product.name,
      quantity: actualProducedQty,
      unit: product.unit,
      unitPrice: product.productionCost,
      totalAmount: round2(actualProducedQty * product.productionCost),
      counterparty: `Line · ${order.supervisor}`,
      paymentStatus: 'Paid' as const,
      paidAmount: round2(actualProducedQty * product.productionCost),
      warehouse: order.productionWarehouse,
      notes: `Finished goods received from ${order.orderNumber}`,
    },
  ];

  if (wastageQty > 0) {
    addedTx.push({
      id: `tx-wst-${order.id}-${Date.now()}`,
      refNumber: generateNextCode('WST-', [...existingRefs, outputRef]),
      date: completedDate,
      type: 'Wastage' as const,
      itemType: 'product' as const,
      itemId: product.id,
      itemName: product.name,
      quantity: wastageQty,
      unit: product.unit,
      unitPrice: product.productionCost,
      totalAmount: round2(wastageQty * product.productionCost),
      counterparty: `Line · ${order.supervisor}`,
      paymentStatus: 'Paid' as const,
      paidAmount: round2(wastageQty * product.productionCost),
      warehouse: order.productionWarehouse,
      notes: `Production line wastage recorded for ${order.orderNumber}`,
    });
  }

  const updatedOrders = workingState.productionOrders.map((o) =>
    o.id === orderId
      ? {
          ...o,
          actualProducedQty,
          wastageQty,
          completedDate,
          status: 'Completed' as const,
        }
      : o
  );

  return {
    nextState: {
      ...workingState,
      products: updatedProducts,
      productionOrders: updatedOrders,
      transactions: [...addedTx, ...workingState.transactions],
    },
  };
}

export function canPerformRoleAction(
  role: UserRole,
  _action: 'edit_inventory' | 'delete_records' | 'approve_bom' | 'manage_production' | 'manage_finance' | 'sync_sheets' | 'manage_settings'
): boolean {
  return role === 'Admin';
}

export interface ChartSeriesData {
  monthlyLabels: string[];
  monthlyRangeLabel: string;
  monthlySales: number[];
  monthlyPurchases: number[];
  monthlyExpenses: number[];
  productionStatusCounts: { completed: number; inProgress: number; planned: number };
  rawConsumptionLabels: string[];
  rawConsumptionValues: number[];
  finishedStockLabels: string[];
  finishedStockValues: number[];
  warehouseLabels: string[];
  warehouseValues: number[];
}

export function parseSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch) return urlMatch[1];
  return trimmed;
}

export interface WarehouseTransferInput {
  itemType: 'raw_material' | 'product';
  itemId: string;
  quantity: number;
  toWarehouse: string;
  date: string;
  notes?: string;
}

export function applyWarehouseTransfer(
  state: ERPState,
  input: WarehouseTransferInput
): { nextState: ERPState; error?: string } {
  const qty = round2(input.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    return { nextState: state, error: 'Transfer quantity must be greater than zero.' };
  }
  const dest = input.toWarehouse.trim();
  if (!dest) {
    return { nextState: state, error: 'Destination warehouse is required.' };
  }

  const nowIso = new Date().toISOString();
  const existingRefs = state.transactions.map((t) => t.refNumber);
  const outRef = generateNextCode('TR-OUT-', existingRefs);
  const inRef = generateNextCode('TR-IN-', [...existingRefs, outRef]);

  if (input.itemType === 'raw_material') {
    const src = state.rawMaterials.find((r) => r.id === input.itemId);
    if (!src) return { nextState: state, error: 'Raw material not found.' };
    if (src.warehouse === dest) {
      return { nextState: state, error: 'Destination warehouse must differ from current warehouse.' };
    }
    if (qty > src.currentStock) {
      return { nextState: state, error: `Insufficient stock in ${src.warehouse}. Available: ${src.currentStock} ${src.unit}` };
    }

    let nextRaw = [...state.rawMaterials];
    const remaining = round2(src.currentStock - qty);

    if (remaining === 0) {
      // Check if destination already has same material name
      const destExisting = nextRaw.find((r) => r.id !== src.id && r.name === src.name && r.warehouse === dest);
      if (destExisting) {
        const mergedStock = round2(destExisting.currentStock + qty);
        nextRaw = nextRaw
          .filter((r) => r.id !== src.id)
          .map((r) =>
            r.id === destExisting.id
              ? {
                  ...r,
                  currentStock: mergedStock,
                  status: computeMaterialStatus(mergedStock, r.reorderLevel, r.minStock, r.status),
                  updatedAt: nowIso,
                }
              : r
          );
      } else {
        nextRaw = nextRaw.map((r) =>
          r.id === src.id ? { ...r, warehouse: dest, updatedAt: nowIso } : r
        );
      }
    } else {
      const destExisting = nextRaw.find((r) => r.id !== src.id && r.name === src.name && r.warehouse === dest);
      nextRaw = nextRaw.map((r) =>
        r.id === src.id
          ? {
              ...r,
              currentStock: remaining,
              status: computeMaterialStatus(remaining, r.reorderLevel, r.minStock, r.status),
              updatedAt: nowIso,
            }
          : r
      );
      if (destExisting) {
        const mergedStock = round2(destExisting.currentStock + qty);
        nextRaw = nextRaw.map((r) =>
          r.id === destExisting.id
            ? {
                ...r,
                currentStock: mergedStock,
                status: computeMaterialStatus(mergedStock, r.reorderLevel, r.minStock, r.status),
                updatedAt: nowIso,
              }
            : r
        );
      } else {
        const splitCode = generateNextCode('RM-', nextRaw.map((r) => r.code));
        nextRaw.unshift({
          ...src,
          id: `rm-${Date.now()}`,
          code: splitCode,
          warehouse: dest,
          openingStock: qty,
          currentStock: qty,
          status: computeMaterialStatus(qty, src.reorderLevel, src.minStock),
          updatedAt: nowIso,
        });
      }
    }

    const totalVal = round2(qty * src.averageCost);
    const transferTxs: StockTransaction[] = [
      {
        id: `tx-trin-${Date.now()}`,
        refNumber: inRef,
        date: input.date,
        type: 'Stock In',
        itemType: 'raw_material',
        itemId: src.id,
        itemName: src.name,
        quantity: qty,
        unit: src.unit,
        unitPrice: src.averageCost,
        totalAmount: totalVal,
        counterparty: `Transfer from ${src.warehouse}`,
        paymentStatus: 'Paid',
        paidAmount: totalVal,
        warehouse: dest,
        notes: input.notes?.trim() || `Warehouse transfer: ${src.warehouse} -> ${dest}`,
      },
      {
        id: `tx-trout-${Date.now() + 1}`,
        refNumber: outRef,
        date: input.date,
        type: 'Stock Out',
        itemType: 'raw_material',
        itemId: src.id,
        itemName: src.name,
        quantity: qty,
        unit: src.unit,
        unitPrice: src.averageCost,
        totalAmount: totalVal,
        counterparty: `Transfer to ${dest}`,
        paymentStatus: 'Paid',
        paidAmount: totalVal,
        warehouse: src.warehouse,
        notes: input.notes?.trim() || `Warehouse transfer: ${src.warehouse} -> ${dest}`,
      },
    ];

    return {
      nextState: {
        ...state,
        rawMaterials: nextRaw,
        transactions: [...transferTxs, ...state.transactions],
      },
    };
  }

  // Finished product transfer
  const src = state.products.find((p) => p.id === input.itemId);
  if (!src) return { nextState: state, error: 'Product not found.' };
  if (src.warehouse === dest) {
    return { nextState: state, error: 'Destination warehouse must differ from current warehouse.' };
  }
  if (qty > src.currentStock) {
    return { nextState: state, error: `Insufficient stock in ${src.warehouse}. Available: ${src.currentStock} ${src.unit}` };
  }

  let nextProds = [...state.products];
  const remaining = round2(src.currentStock - qty);

  if (remaining === 0) {
    const destExisting = nextProds.find((p) => p.id !== src.id && p.name === src.name && p.warehouse === dest);
    if (destExisting) {
      const mergedStock = round2(destExisting.currentStock + qty);
      nextProds = nextProds
        .filter((p) => p.id !== src.id)
        .map((p) =>
          p.id === destExisting.id
            ? {
                ...p,
                currentStock: mergedStock,
                status: computeProductStatus(mergedStock, p.minStock, p.status),
                updatedAt: nowIso,
              }
            : p
        );
    } else {
      nextProds = nextProds.map((p) =>
        p.id === src.id ? { ...p, warehouse: dest, updatedAt: nowIso } : p
      );
    }
  } else {
    const destExisting = nextProds.find((p) => p.id !== src.id && p.name === src.name && p.warehouse === dest);
    nextProds = nextProds.map((p) =>
      p.id === src.id
        ? {
            ...p,
            currentStock: remaining,
            status: computeProductStatus(remaining, p.minStock, p.status),
            updatedAt: nowIso,
          }
        : p
    );
    if (destExisting) {
      const mergedStock = round2(destExisting.currentStock + qty);
      nextProds = nextProds.map((p) =>
        p.id === destExisting.id
          ? {
              ...p,
              currentStock: mergedStock,
              status: computeProductStatus(mergedStock, p.minStock, p.status),
              updatedAt: nowIso,
            }
          : p
      );
    } else {
      const nextCode = generateNextCode('PRD-', nextProds.map((p) => p.code));
      const nextPid = generateNextCode('P-', nextProds.map((p) => p.productId));
      nextProds.unshift({
        ...src,
        id: `prd-${Date.now()}`,
        productId: nextPid,
        code: nextCode,
        sku: `${src.sku}-TR`,
        warehouse: dest,
        openingStock: qty,
        currentStock: qty,
        status: computeProductStatus(qty, src.minStock),
        updatedAt: nowIso,
      });
    }
  }

  const totalVal = round2(qty * src.productionCost);
  const transferTxs: StockTransaction[] = [
    {
      id: `tx-trin-${Date.now()}`,
      refNumber: inRef,
      date: input.date,
      type: 'Stock In',
      itemType: 'product',
      itemId: src.id,
      itemName: src.name,
      quantity: qty,
      unit: src.unit,
      unitPrice: src.productionCost,
      totalAmount: totalVal,
      counterparty: `Transfer from ${src.warehouse}`,
      paymentStatus: 'Paid',
      paidAmount: totalVal,
      warehouse: dest,
      notes: input.notes?.trim() || `Warehouse transfer: ${src.warehouse} -> ${dest}`,
    },
    {
      id: `tx-trout-${Date.now() + 1}`,
      refNumber: outRef,
      date: input.date,
      type: 'Stock Out',
      itemType: 'product',
      itemId: src.id,
      itemName: src.name,
      quantity: qty,
      unit: src.unit,
      unitPrice: src.productionCost,
      totalAmount: totalVal,
      counterparty: `Transfer to ${dest}`,
      paymentStatus: 'Paid',
      paidAmount: totalVal,
      warehouse: src.warehouse,
      notes: input.notes?.trim() || `Warehouse transfer: ${src.warehouse} -> ${dest}`,
    },
  ];

  return {
    nextState: {
      ...state,
      products: nextProds,
      transactions: [...transferTxs, ...state.transactions],
    },
  };
}

function getTxStockEntries(tx: StockTransaction): Array<{ itemId: string; quantity: number; unitPrice: number }> {
  if (tx.itemsList && tx.itemsList.length > 0) {
    return tx.itemsList
      .filter((item) => item.itemId && !item.isCustom && !item.itemId.startsWith('custom-'))
      .map((item) => ({
        itemId: item.itemId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      }));
  }
  if (!tx.itemId || tx.itemId.startsWith('custom-')) return [];
  return [{ itemId: tx.itemId, quantity: tx.quantity, unitPrice: tx.unitPrice }];
}

export function applyRecordTransaction(
  state: ERPState,
  tx: StockTransaction
): { nextState: ERPState; error?: string } {
  const isIncrease = isStockIncreaseType(tx.type);
  const entries = getTxStockEntries(tx);
  const nowIso = new Date().toISOString();

  // Aggregate total delta per itemId in case the same catalog product appears on two lines
  const qtyByItem = new Map<string, { qty: number; unitPrice: number }>();
  for (const e of entries) {
    const prev = qtyByItem.get(e.itemId) || { qty: 0, unitPrice: e.unitPrice };
    qtyByItem.set(e.itemId, { qty: round2(prev.qty + e.quantity), unitPrice: e.unitPrice });
  }

  if (!isIncrease) {
    if (tx.itemType === 'raw_material') {
      for (const [id, info] of qtyByItem.entries()) {
        const rm = state.rawMaterials.find((r) => r.id === id);
        if (rm && info.qty > rm.currentStock) {
          return {
            nextState: state,
            error: `Insufficient stock for ${rm.name}. Available: ${rm.currentStock} ${rm.unit}`,
          };
        }
      }
    } else {
      for (const [id, info] of qtyByItem.entries()) {
        const prod = state.products.find((p) => p.id === id);
        if (prod && info.qty > prod.currentStock) {
          return {
            nextState: state,
            error: `Insufficient stock for ${prod.name}. Available: ${prod.currentStock} ${prod.unit}`,
          };
        }
      }
    }
  }

  const updatedRaw =
    tx.itemType === 'raw_material'
      ? state.rawMaterials.map((rm) => {
          const info = qtyByItem.get(rm.id);
          if (!info) return rm;
          const delta = isIncrease ? info.qty : -info.qty;
          const nextStock = Math.max(0, round2(rm.currentStock + delta));
          return {
            ...rm,
            currentStock: nextStock,
            purchasePrice: tx.type === 'Purchase' ? info.unitPrice : rm.purchasePrice,
            status: computeMaterialStatus(nextStock, rm.reorderLevel, rm.minStock, rm.status),
            updatedAt: nowIso,
          };
        })
      : state.rawMaterials;

  const updatedProducts =
    tx.itemType === 'product'
      ? state.products.map((p) => {
          const info = qtyByItem.get(p.id);
          if (!info) return p;
          const delta = isIncrease ? info.qty : -info.qty;
          const nextStock = Math.max(0, round2(p.currentStock + delta));
          return {
            ...p,
            currentStock: nextStock,
            status: computeProductStatus(nextStock, p.minStock, p.status),
            updatedAt: nowIso,
          };
        })
      : state.products;

  const normalizedBagQty =
    tx.bagQuantity !== undefined && Number.isFinite(tx.bagQuantity) && tx.bagQuantity > 0
      ? round2(tx.bagQuantity)
      : undefined;

  const cleanTx: StockTransaction = {
    ...tx,
    bagQuantity: normalizedBagQty,
  };

  return {
    nextState: {
      ...state,
      rawMaterials: updatedRaw,
      products: updatedProducts,
      transactions: [cleanTx, ...state.transactions],
    },
  };
}

export function applyDeleteTransaction(state: ERPState, txId: string): ERPState {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return state;

  const wasIncrease = isStockIncreaseType(tx.type);
  const nowIso = new Date().toISOString();
  const entries = getTxStockEntries(tx);
  const qtyByItem = new Map<string, number>();
  for (const e of entries) {
    qtyByItem.set(e.itemId, round2((qtyByItem.get(e.itemId) || 0) + e.quantity));
  }

  const updatedRaw =
    tx.itemType === 'raw_material'
      ? state.rawMaterials.map((rm) => {
          const qty = qtyByItem.get(rm.id);
          if (!qty) return rm;
          const reverseDelta = wasIncrease ? -qty : qty;
          const nextStock = Math.max(0, round2(rm.currentStock + reverseDelta));
          return {
            ...rm,
            currentStock: nextStock,
            status: computeMaterialStatus(nextStock, rm.reorderLevel, rm.minStock, rm.status),
            updatedAt: nowIso,
          };
        })
      : state.rawMaterials;

  const updatedProducts =
    tx.itemType === 'product'
      ? state.products.map((p) => {
          const qty = qtyByItem.get(p.id);
          if (!qty) return p;
          const reverseDelta = wasIncrease ? -qty : qty;
          const nextStock = Math.max(0, round2(p.currentStock + reverseDelta));
          return {
            ...p,
            currentStock: nextStock,
            status: computeProductStatus(nextStock, p.minStock, p.status),
            updatedAt: nowIso,
          };
        })
      : state.products;

  return {
    ...state,
    rawMaterials: updatedRaw,
    products: updatedProducts,
    transactions: state.transactions.filter((t) => t.id !== txId),
  };
}

function isStockIncreaseType(type: StockTransaction['type']): boolean {
  return type === 'Purchase' || type === 'Stock In' || type === 'Production Output';
}

export function applyUpdateTransaction(
  state: ERPState,
  updatedTx: StockTransaction
): { nextState: ERPState; error?: string } {
  const existingTx = state.transactions.find((t) => t.id === updatedTx.id);
  if (!existingTx) {
    return { nextState: state, error: 'Transaction record not found.' };
  }
  if (!updatedTx.itemName.trim()) {
    return { nextState: state, error: 'Item name is required.' };
  }
  if (!Number.isFinite(updatedTx.quantity) || updatedTx.quantity <= 0) {
    return { nextState: state, error: 'Quantity must be greater than zero.' };
  }
  if (!Number.isFinite(updatedTx.unitPrice) || updatedTx.unitPrice < 0) {
    return { nextState: state, error: 'Unit price must be non-negative.' };
  }

  const nowIso = new Date().toISOString();
  const oldIncrease = isStockIncreaseType(existingTx.type);
  const oldQtyByItem = new Map<string, number>();
  for (const e of getTxStockEntries(existingTx)) {
    oldQtyByItem.set(e.itemId, round2((oldQtyByItem.get(e.itemId) || 0) + e.quantity));
  }

  // Step 1: Reverse previous stock impact in working copies
  let nextRaw = state.rawMaterials.map((rm) => {
    const oldQty = existingTx.itemType === 'raw_material' ? oldQtyByItem.get(rm.id) : undefined;
    if (!oldQty) return rm;
    const oldReverseDelta = oldIncrease ? -oldQty : oldQty;
    const restored = Math.max(0, round2(rm.currentStock + oldReverseDelta));
    return {
      ...rm,
      currentStock: restored,
      status: computeMaterialStatus(restored, rm.reorderLevel, rm.minStock, rm.status),
      updatedAt: nowIso,
    };
  });

  let nextProducts = state.products.map((p) => {
    const oldQty = existingTx.itemType === 'product' ? oldQtyByItem.get(p.id) : undefined;
    if (!oldQty) return p;
    const oldReverseDelta = oldIncrease ? -oldQty : oldQty;
    const restored = Math.max(0, round2(p.currentStock + oldReverseDelta));
    return {
      ...p,
      currentStock: restored,
      status: computeProductStatus(restored, p.minStock, p.status),
      updatedAt: nowIso,
    };
  });

  // Step 2: Validate new stock impact if targeting existing catalog items
  const newIncrease = isStockIncreaseType(updatedTx.type);
  const newQtyByItem = new Map<string, { qty: number; unitPrice: number }>();
  for (const e of getTxStockEntries(updatedTx)) {
    const prev = newQtyByItem.get(e.itemId) || { qty: 0, unitPrice: e.unitPrice };
    newQtyByItem.set(e.itemId, { qty: round2(prev.qty + e.quantity), unitPrice: e.unitPrice });
  }

  if (!newIncrease) {
    if (updatedTx.itemType === 'raw_material') {
      for (const [id, info] of newQtyByItem.entries()) {
        const targetRm = nextRaw.find((rm) => rm.id === id);
        if (targetRm && info.qty > targetRm.currentStock) {
          return {
            nextState: state,
            error: `Insufficient stock for ${targetRm.name}. Available after reversal: ${targetRm.currentStock} ${targetRm.unit}`,
          };
        }
      }
    } else {
      for (const [id, info] of newQtyByItem.entries()) {
        const targetProd = nextProducts.find((p) => p.id === id);
        if (targetProd && info.qty > targetProd.currentStock) {
          return {
            nextState: state,
            error: `Insufficient stock for ${targetProd.name}. Available after reversal: ${targetProd.currentStock} ${targetProd.unit}`,
          };
        }
      }
    }
  }

  // Step 3: Apply new stock delta
  nextRaw = nextRaw.map((rm) => {
    const info = updatedTx.itemType === 'raw_material' ? newQtyByItem.get(rm.id) : undefined;
    if (!info) return rm;
    const newDelta = newIncrease ? info.qty : -info.qty;
    const nextStock = Math.max(0, round2(rm.currentStock + newDelta));
    return {
      ...rm,
      currentStock: nextStock,
      purchasePrice: updatedTx.type === 'Purchase' ? info.unitPrice : rm.purchasePrice,
      status: computeMaterialStatus(nextStock, rm.reorderLevel, rm.minStock, rm.status),
      updatedAt: nowIso,
    };
  });

  nextProducts = nextProducts.map((p) => {
    const info = updatedTx.itemType === 'product' ? newQtyByItem.get(p.id) : undefined;
    if (!info) return p;
    const newDelta = newIncrease ? info.qty : -info.qty;
    const nextStock = Math.max(0, round2(p.currentStock + newDelta));
    return {
      ...p,
      currentStock: nextStock,
      status: computeProductStatus(nextStock, p.minStock, p.status),
      updatedAt: nowIso,
    };
  });

  const computedTotalAmount =
    updatedTx.itemsList && updatedTx.itemsList.length > 0
      ? calculateSalesBillTotals(updatedTx.itemsList, updatedTx.adjustmentAmount || 0).netPayable
      : Number.isFinite(updatedTx.totalAmount)
      ? round2(updatedTx.totalAmount)
      : round2(updatedTx.quantity * updatedTx.unitPrice);

  const normalizedBagQty =
    updatedTx.bagQuantity !== undefined && Number.isFinite(updatedTx.bagQuantity) && updatedTx.bagQuantity > 0
      ? round2(updatedTx.bagQuantity)
      : undefined;

  const normalizedTx: StockTransaction = {
    ...updatedTx,
    itemName: updatedTx.itemName.trim(),
    unit: updatedTx.unit.trim() || 'PCS',
    bagQuantity: normalizedBagQty,
    totalAmount: computedTotalAmount,
  };

  return {
    nextState: {
      ...state,
      rawMaterials: nextRaw,
      products: nextProducts,
      transactions: state.transactions.map((t) => (t.id === updatedTx.id ? normalizedTx : t)),
    },
  };
}

export function applyUpdateExpense(
  state: ERPState,
  updatedExpense: ExpenseRecord
): { nextState: ERPState; error?: string } {
  if (!updatedExpense.description.trim()) {
    return { nextState: state, error: 'Expense description is required.' };
  }
  if (!Number.isFinite(updatedExpense.amount) || updatedExpense.amount <= 0) {
    return { nextState: state, error: 'Expense amount must be positive.' };
  }
  return {
    nextState: {
      ...state,
      expenses: state.expenses.map((ex) =>
        ex.id === updatedExpense.id
          ? { ...updatedExpense, description: updatedExpense.description.trim(), amount: round2(updatedExpense.amount) }
          : ex
      ),
    },
  };
}

export function computeChartSeries(state: ERPState): ChartSeriesData {
  // Determine latest YYYY-MM from transactions/expenses or fallback to 2026-12
  const allMonthKeys: string[] = [];
  for (const tx of state.transactions) {
    if (tx.date && tx.date.length >= 7) allMonthKeys.push(tx.date.slice(0, 7));
  }
  for (const ex of state.expenses) {
    if (ex.date && ex.date.length >= 7) allMonthKeys.push(ex.date.slice(0, 7));
  }
  allMonthKeys.sort();
  const latestKey = allMonthKeys.length > 0 ? allMonthKeys[allMonthKeys.length - 1] : '2026-12';
  const [endYearStr, endMonthStr] = latestKey.split('-');
  const endYear = parseInt(endYearStr, 10) || 2026;
  const endMonth = (parseInt(endMonthStr, 10) || 12) - 1;

  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthKeys: string[] = [];
  const monthNames: string[] = [];

  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(endYear, endMonth - offset, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    monthKeys.push(`${y}-${m}`);
    monthNames.push(`${shortMonths[d.getMonth()]} '${String(y).slice(-2)}`);
  }

  const monthlyRangeLabel = `${monthNames[0]} – ${monthNames[monthNames.length - 1]}`;

  const monthlySales = monthKeys.map((k) =>
    round2(
      state.transactions
        .filter((t) => t.type === 'Sale' && t.date.startsWith(k))
        .reduce((s, t) => s + t.totalAmount, 0)
    )
  );
  const monthlyPurchases = monthKeys.map((k) =>
    round2(
      state.transactions
        .filter((t) => t.type === 'Purchase' && t.date.startsWith(k))
        .reduce((s, t) => s + t.totalAmount, 0)
    )
  );
  const monthlyExpenses = monthKeys.map((k) =>
    round2(
      state.expenses.filter((e) => e.date.startsWith(k)).reduce((s, e) => s + e.amount, 0)
    )
  );

  const productionStatusCounts = {
    completed: state.productionOrders.filter((o) => o.status === 'Completed').length,
    inProgress: state.productionOrders.filter((o) => o.status === 'In Progress').length,
    planned: state.productionOrders.filter((o) => o.status === 'Planned').length,
  };

  // Raw Material Consumption aggregated from Production Issue + Stock Out
  const consumptionMap = new Map<string, number>();
  for (const tx of state.transactions) {
    if (tx.itemType === 'raw_material' && (tx.type === 'Production Issue' || tx.type === 'Stock Out')) {
      consumptionMap.set(tx.itemName, (consumptionMap.get(tx.itemName) || 0) + tx.quantity);
    }
  }
  const sortedConsump = Array.from(consumptionMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const finishedTop = [...state.products].sort((a, b) => b.currentStock - a.currentStock).slice(0, 6);

  const whMap = new Map<string, number>();
  for (const wh of state.warehouses) whMap.set(wh, 0);
  for (const rm of state.rawMaterials) {
    whMap.set(rm.warehouse, (whMap.get(rm.warehouse) || 0) + rm.currentStock * rm.averageCost);
  }
  for (const p of state.products) {
    whMap.set(p.warehouse, (whMap.get(p.warehouse) || 0) + p.currentStock * p.productionCost);
  }

  return {
    monthlyLabels: monthNames,
    monthlyRangeLabel,
    monthlySales,
    monthlyPurchases,
    monthlyExpenses,
    productionStatusCounts,
    rawConsumptionLabels: sortedConsump.map((c) => c[0]),
    rawConsumptionValues: sortedConsump.map((c) => round2(c[1])),
    finishedStockLabels: finishedTop.map((p) => p.name),
    finishedStockValues: finishedTop.map((p) => p.currentStock),
    warehouseLabels: Array.from(whMap.keys()),
    warehouseValues: Array.from(whMap.values()).map((v) => round2(v)),
  };
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface ComputedLowStockAlert {
  id: string;
  source: 'catalog_raw_material' | 'catalog_product' | 'custom_alert';
  itemId: string;
  code: string;
  name: string;
  category: 'raw_material' | 'product';
  kindLabel: string;
  usedInProducts: string[];
  isProductMakingMaterial: boolean;
  stock: number;
  threshold: number;
  deficit: number;
  unit: string;
  unitCost: number;
  warehouse: string;
  notes: string;
  active: boolean;
  triggered: boolean;
  targetTab: 'raw_materials' | 'products';
  customAlertRef?: CustomLowStockAlert;
}

export function computeLowStockAlertItems(
  state: ERPState,
  includeAllCustom = false
): ComputedLowStockAlert[] {
  const bomProductMap = new Map<string, string[]>();
  for (const bom of state.boms) {
    if (bom.status === 'Archived') continue;
    for (const item of bom.items) {
      const existing = bomProductMap.get(item.rawMaterialId) || [];
      if (!existing.includes(bom.productName)) {
        bomProductMap.set(item.rawMaterialId, [...existing, bom.productName]);
      }
    }
  }

  const customList = state.customLowStockAlerts || [];
  const overriddenRawIds = new Set(
    customList.filter((a) => a.active && a.rawMaterialId).map((a) => a.rawMaterialId as string)
  );
  const overriddenProdIds = new Set(
    customList.filter((a) => a.active && a.productId).map((a) => a.productId as string)
  );

  const rawById = new Map(state.rawMaterials.map((r) => [r.id, r]));
  const prodById = new Map(state.products.map((p) => [p.id, p]));
  const alerts: ComputedLowStockAlert[] = [];

  for (const rm of state.rawMaterials) {
    if (overriddenRawIds.has(rm.id)) continue;
    const threshold = Math.max(rm.reorderLevel, rm.minStock);
    if (rm.currentStock <= threshold) {
      const usedInProducts = bomProductMap.get(rm.id) || [];
      alerts.push({
        id: rm.id,
        source: 'catalog_raw_material',
        itemId: rm.id,
        code: rm.code,
        name: rm.name,
        category: 'raw_material',
        kindLabel: usedInProducts.length > 0 ? 'Product-Making Raw Material' : 'Raw Material',
        usedInProducts,
        isProductMakingMaterial: true,
        stock: rm.currentStock,
        threshold,
        deficit: Math.max(0, round2(threshold - rm.currentStock)),
        unit: rm.unit,
        unitCost: rm.purchasePrice || rm.averageCost,
        warehouse: rm.warehouse,
        notes: rm.supplierName ? `Supplier: ${rm.supplierName}` : '',
        active: true,
        triggered: true,
        targetTab: 'raw_materials',
      });
    }
  }

  for (const al of customList) {
    const linkedRm = al.rawMaterialId ? rawById.get(al.rawMaterialId) : undefined;
    const linkedProd = al.productId ? prodById.get(al.productId) : undefined;
    const stock = linkedRm ? linkedRm.currentStock : linkedProd ? linkedProd.currentStock : al.currentStock;
    const unit = linkedRm ? linkedRm.unit : linkedProd ? linkedProd.unit : al.unit;
    const unitCost = linkedRm
      ? linkedRm.purchasePrice || linkedRm.averageCost
      : linkedProd
      ? linkedProd.productionCost
      : al.unitCost;
    const warehouse = linkedRm
      ? linkedRm.warehouse
      : linkedProd
      ? linkedProd.warehouse
      : al.warehouse || state.warehouses[0] || '';
    const bomLinked = al.rawMaterialId ? bomProductMap.get(al.rawMaterialId) || [] : [];
    const customLinked = al.linkedProducts
      ? al.linkedProducts
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const usedInProducts = Array.from(new Set([...bomLinked, ...customLinked]));
    const triggered = al.active && stock <= al.thresholdQty;

    if (triggered || includeAllCustom) {
      alerts.push({
        id: al.id,
        source: 'custom_alert',
        itemId: linkedRm?.id || linkedProd?.id || al.id,
        code: al.code,
        name: al.itemName,
        category: al.category,
        kindLabel:
          al.category === 'raw_material'
            ? 'Custom Alert · Raw Material'
            : 'Custom Alert · Finished Product',
        usedInProducts,
        isProductMakingMaterial: al.category === 'raw_material',
        stock,
        threshold: al.thresholdQty,
        deficit: Math.max(0, round2(al.thresholdQty - stock)),
        unit,
        unitCost,
        warehouse,
        notes: al.notes,
        active: al.active,
        triggered,
        targetTab: al.category === 'raw_material' ? 'raw_materials' : 'products',
        customAlertRef: al,
      });
    }
  }

  for (const p of state.products) {
    if (overriddenProdIds.has(p.id)) continue;
    if (p.currentStock <= p.minStock) {
      alerts.push({
        id: p.id,
        source: 'catalog_product',
        itemId: p.id,
        code: p.code,
        name: p.name,
        category: 'product',
        kindLabel: 'Finished Product',
        usedInProducts: [],
        isProductMakingMaterial: false,
        stock: p.currentStock,
        threshold: p.minStock,
        deficit: Math.max(0, round2(p.minStock - p.currentStock)),
        unit: p.unit,
        unitCost: p.productionCost,
        warehouse: p.warehouse,
        notes: '',
        active: true,
        triggered: true,
        targetTab: 'products',
      });
    }
  }

  // Prioritize product-making raw materials first, then custom alerts, then finished goods
  return alerts.sort((a, b) => {
    if (a.isProductMakingMaterial !== b.isProductMakingMaterial) {
      return a.isProductMakingMaterial ? -1 : 1;
    }
    if (a.usedInProducts.length !== b.usedInProducts.length) {
      return b.usedInProducts.length - a.usedInProducts.length;
    }
    return b.deficit - a.deficit;
  });
}

export interface QuickRestockInput {
  alertId: string;
  source: ComputedLowStockAlert['source'];
  itemId: string;
  itemType: 'raw_material' | 'product';
  itemName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  counterparty: string;
  warehouse: string;
  paymentStatus: 'Paid' | 'Partial' | 'Pending';
  paidAmount: number;
  date: string;
  notes: string;
}

export function applyQuickRestockPurchase(
  state: ERPState,
  input: QuickRestockInput
): { nextState: ERPState; transaction?: StockTransaction; error?: string } {
  const qty = round2(input.quantity);
  const price = round2(input.unitPrice);
  if (!Number.isFinite(qty) || qty <= 0) {
    return { nextState: state, error: 'Restock quantity must be greater than zero.' };
  }
  if (!Number.isFinite(price) || price < 0) {
    return { nextState: state, error: 'Unit cost must be non-negative.' };
  }
  const totalAmount = round2(qty * price);
  const paidAmount =
    input.paymentStatus === 'Paid'
      ? totalAmount
      : input.paymentStatus === 'Pending'
      ? 0
      : Math.min(totalAmount, Math.max(0, round2(input.paidAmount)));

  const refNumber = generateNextCode(
    'PUR-',
    state.transactions.map((t) => t.refNumber)
  );
  const nowIso = new Date().toISOString();
  const tx: StockTransaction = {
    id: `tx-restock-${Date.now()}`,
    refNumber,
    date: input.date || getTodayISO(),
    type: 'Purchase',
    itemType: input.itemType,
    itemId: input.itemId,
    itemName: input.itemName.trim(),
    quantity: qty,
    unit: input.unit.trim() || 'PCS',
    unitPrice: price,
    totalAmount,
    counterparty: input.counterparty.trim() || 'Supplier Restock',
    paymentStatus: input.paymentStatus,
    paidAmount,
    warehouse: input.warehouse || state.warehouses[0] || '',
    notes: input.notes.trim() || 'Restocked from Low Stock Alerts',
  };

  const nextRaw = state.rawMaterials.map((rm) => {
    if (input.itemType !== 'raw_material' || rm.id !== input.itemId) return rm;
    const nextStock = round2(rm.currentStock + qty);
    return {
      ...rm,
      currentStock: nextStock,
      purchasePrice: price > 0 ? price : rm.purchasePrice,
      status: computeMaterialStatus(nextStock, rm.reorderLevel, rm.minStock, rm.status),
      updatedAt: nowIso,
    };
  });

  const nextProducts = state.products.map((p) => {
    if (input.itemType !== 'product' || p.id !== input.itemId) return p;
    const nextStock = round2(p.currentStock + qty);
    return {
      ...p,
      currentStock: nextStock,
      status: computeProductStatus(nextStock, p.minStock, p.status),
      updatedAt: nowIso,
    };
  });

  const nextCustomAlerts = (state.customLowStockAlerts || []).map((al) => {
    if (
      al.id === input.alertId ||
      (al.rawMaterialId && al.rawMaterialId === input.itemId) ||
      (al.productId && al.productId === input.itemId)
    ) {
      const nextStock = round2(al.currentStock + qty);
      return {
        ...al,
        currentStock: nextStock,
        unitCost: price > 0 ? price : al.unitCost,
        updatedAt: nowIso,
      };
    }
    return al;
  });

  return {
    nextState: {
      ...state,
      rawMaterials: nextRaw,
      products: nextProducts,
      customLowStockAlerts: nextCustomAlerts,
      transactions: [tx, ...state.transactions],
    },
    transaction: tx,
  };
}

export function applyRenameWarehouse(
  state: ERPState,
  oldName: string,
  newName: string
): { nextState: ERPState; error?: string } {
  const trimmedNew = newName.trim();
  if (!trimmedNew) {
    return { nextState: state, error: 'Warehouse name is required.' };
  }
  const warehouses = Array.from(
    new Set(state.warehouses.map((w) => (w === oldName ? trimmedNew : w)))
  );
  return {
    nextState: {
      ...state,
      warehouses: warehouses.length ? warehouses : [trimmedNew],
      rawMaterials: state.rawMaterials.map((rm) =>
        rm.warehouse === oldName ? { ...rm, warehouse: trimmedNew } : rm
      ),
      products: state.products.map((p) =>
        p.warehouse === oldName ? { ...p, warehouse: trimmedNew } : p
      ),
      productionOrders: state.productionOrders.map((o) => ({
        ...o,
        productionWarehouse: o.productionWarehouse === oldName ? trimmedNew : o.productionWarehouse,
        rawMaterialWarehouse: o.rawMaterialWarehouse === oldName ? trimmedNew : o.rawMaterialWarehouse,
      })),
      transactions: state.transactions.map((t) =>
        t.warehouse === oldName ? { ...t, warehouse: trimmedNew } : t
      ),
      customLowStockAlerts: (state.customLowStockAlerts || []).map((al) =>
        al.warehouse === oldName ? { ...al, warehouse: trimmedNew } : al
      ),
    },
  };
}

export function applyRemoveWarehouse(
  state: ERPState,
  targetName: string
): { nextState: ERPState; error?: string } {
  const remaining = state.warehouses.filter((w) => w !== targetName);
  if (remaining.length === 0) {
    return { nextState: state, error: 'At least one active main warehouse is required.' };
  }
  const fallback = remaining[0];
  return {
    nextState: {
      ...state,
      warehouses: remaining,
      rawMaterials: state.rawMaterials.map((rm) =>
        rm.warehouse === targetName ? { ...rm, warehouse: fallback } : rm
      ),
      products: state.products.map((p) =>
        p.warehouse === targetName ? { ...p, warehouse: fallback } : p
      ),
      productionOrders: state.productionOrders.map((o) => ({
        ...o,
        productionWarehouse: o.productionWarehouse === targetName ? fallback : o.productionWarehouse,
        rawMaterialWarehouse: o.rawMaterialWarehouse === targetName ? fallback : o.rawMaterialWarehouse,
      })),
      transactions: state.transactions.map((t) =>
        t.warehouse === targetName ? { ...t, warehouse: fallback } : t
      ),
      customLowStockAlerts: (state.customLowStockAlerts || []).map((al) =>
        al.warehouse === targetName ? { ...al, warehouse: fallback } : al
      ),
    },
  };
}
