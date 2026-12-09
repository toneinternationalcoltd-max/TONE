import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCompleteProduction,
  applyDeleteTransaction,
  applyStartProduction,
  applyUpdateTransaction,
  applyWarehouseTransfer,
  calculateMaterialRequirements,
  computeBOMTotals,
  computeChartSeries,
  computeDashboardMetrics,
  formatBDT,
  formatDateDDMMYYYY,
  generateNextCode,
  isDateInRange,
  parseSpreadsheetId,
  summarizePaymentSteps,
} from './erpCalculations';
import type { ERPState } from '../types/erp';

const mockState: ERPState = {
  rawMaterials: [
    {
      id: 'rm-1',
      code: 'RM-0001',
      name: 'PVC Resin SG-5',
      category: 'Polymers',
      description: 'Suspension grade PVC resin',
      unit: 'KG',
      minStock: 500,
      maxStock: 5000,
      reorderLevel: 800,
      purchasePrice: 142,
      averageCost: 140,
      supplierName: 'Bengal Petrochem Ltd.',
      supplierContact: '+880 1711-000111',
      warehouse: 'Gazipur Plant Store',
      openingStock: 2000,
      currentStock: 2500,
      status: 'Active',
      updatedAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'rm-2',
      code: 'RM-0002',
      name: 'Calcium Carbonate',
      category: 'Fillers',
      description: 'Coated CaCO3 filler',
      unit: 'KG',
      minStock: 1000,
      maxStock: 8000,
      reorderLevel: 1200,
      purchasePrice: 28,
      averageCost: 27.5,
      supplierName: 'Padma Minerals',
      supplierContact: '+880 1812-222333',
      warehouse: 'Gazipur Plant Store',
      openingStock: 1500,
      currentStock: 900,
      status: 'Low Stock',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  ],
  products: [
    {
      id: 'prd-1',
      productId: 'P-1001',
      code: 'PRD-0001',
      name: 'PVC Wall Panel - Warm Oak',
      category: 'Wall Panels',
      subcategory: 'Fluted Panel',
      description: '300mm x 2900mm PVC fluted wall panel',
      unit: 'PCS',
      size: '300mm x 2900mm x 9mm',
      color: 'Warm Oak',
      model: 'WP-FL-300',
      sku: 'SKU-WP-OAK-300',
      barcode: '8901234560011',
      sellingPrice: 850,
      productionCost: 520,
      minStock: 100,
      openingStock: 150,
      currentStock: 200,
      warehouse: 'Dhaka Main Warehouse',
      status: 'Active',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  ],
  boms: [
    {
      id: 'bom-1',
      bomCode: 'BOM-0001',
      productId: 'prd-1',
      productCode: 'PRD-0001',
      productName: 'PVC Wall Panel - Warm Oak',
      version: 'v1.0',
      effectiveDate: '2026-01-10',
      status: 'Approved',
      approvedBy: 'Md. Arifur Rahman',
      overheadCostPerUnit: 45,
      items: [
        {
          id: 'bi-1',
          rawMaterialId: 'rm-1',
          rawMaterialCode: 'RM-0001',
          rawMaterialName: 'PVC Resin SG-5',
          requiredQty: 2,
          unit: 'KG',
          unitCost: 140,
          wastagePercent: 5,
        },
        {
          id: 'bi-2',
          rawMaterialId: 'rm-2',
          rawMaterialCode: 'RM-0002',
          rawMaterialName: 'Calcium Carbonate',
          requiredQty: 1.5,
          unit: 'KG',
          unitCost: 27.5,
          wastagePercent: 2,
        },
      ],
      notes: 'Standard extrusion formula',
    },
  ],
  productionOrders: [
    {
      id: 'po-1',
      orderNumber: 'PRO-2026-0001',
      productionDate: '2026-12-05',
      productId: 'prd-1',
      productName: 'PVC Wall Panel - Warm Oak',
      bomId: 'bom-1',
      bomVersion: 'v1.0',
      plannedQty: 100,
      actualProducedQty: 0,
      wastageQty: 0,
      startDate: '2026-12-05',
      expectedCompletionDate: '2026-12-06',
      supervisor: 'Engr. Kamrul Hasan',
      assignedWorkers: 'Line A Team (6)',
      productionWarehouse: 'Dhaka Main Warehouse',
      rawMaterialWarehouse: 'Gazipur Plant Store',
      status: 'Planned',
      notes: 'Batch run',
    },
  ],
  transactions: [
    {
      id: 'tx-1',
      refNumber: 'SAL-0001',
      date: '2026-12-05',
      type: 'Sale',
      itemType: 'product',
      itemId: 'prd-1',
      itemName: 'PVC Wall Panel - Warm Oak',
      quantity: 50,
      unit: 'PCS',
      unitPrice: 850,
      totalAmount: 42500,
      counterparty: 'Dhaka Interior Studio',
      paymentStatus: 'Partial',
      paidAmount: 20000,
      warehouse: 'Dhaka Main Warehouse',
      notes: 'Order delivery',
    },
  ],
  expenses: [
    {
      id: 'exp-1',
      refNumber: 'EXP-0001',
      date: '2026-12-05',
      category: 'Electricity & Power',
      description: 'Extrusion Line Power',
      amount: 5000,
      paymentMethod: 'Bank Transfer',
      status: 'Paid',
    },
  ],
  productCategories: { 'Wall Panels': ['Fluted Panel'] },
  rawMaterialCategories: ['Polymers', 'Fillers'],
  warehouses: ['Dhaka Main Warehouse', 'Gazipur Plant Store'],
};

test('formatBDT and formatDateDDMMYYYY adhere to Bangladesh ERP standards', () => {
  assert.equal(formatBDT(1245800.5), '৳ 1,245,800.50');
  assert.equal(formatBDT(-500), '-৳ 500.00');
  assert.equal(formatDateDDMMYYYY('2026-12-05'), '05-12-2026');
});

test('generateNextCode increments highest numeric suffix', () => {
  assert.equal(generateNextCode('RM-', ['RM-0001', 'RM-0004', 'RM-0002']), 'RM-0005');
  assert.equal(generateNextCode('PRO-2026-', []), 'PRO-2026-0001');
});

test('computeBOMTotals calculates base, wastage, and unit production cost accurately', () => {
  const summary = computeBOMTotals(mockState.boms[0].items, mockState.boms[0].overheadCostPerUnit);
  // Item 1: 2 * 140 = 280, wastage 5% = 14 -> 294
  // Item 2: 1.5 * 27.5 = 41.25, wastage 2% = 0.825 -> 42.075
  // Base = 321.25, Wastage = 14.83, Material w/ wastage = 336.08, + 45 overhead = 381.08
  assert.equal(summary.materialCostPerUnit, 321.25);
  assert.equal(summary.wastageCostPerUnit, 14.83);
  assert.equal(summary.totalMaterialWithWastage, 336.08);
  assert.equal(summary.estimatedUnitProductionCost, 381.08);
});

test('calculateMaterialRequirements detects shortages and computes batch quantities', () => {
  const reqOk = calculateMaterialRequirements(mockState.boms[0], 100, mockState.rawMaterials);
  assert.equal(reqOk.lines[0].totalRequiredQty, 210); // 200 + 5%
  assert.equal(reqOk.lines[1].totalRequiredQty, 153); // 150 + 2%
  assert.equal(reqOk.hasAnyShortage, false);

  const reqShort = calculateMaterialRequirements(mockState.boms[0], 1000, mockState.rawMaterials);
  assert.equal(reqShort.hasAnyShortage, true);
  assert.equal(reqShort.lines[1].shortageQty, 630); // 1530 needed vs 900 available
});

test('production start deducts raw materials and completion increments finished goods stock', () => {
  const started = applyStartProduction(mockState, 'po-1');
  assert.equal(started.error, undefined);
  assert.equal(started.nextState.rawMaterials[0].currentStock, 2290); // 2500 - 210
  assert.equal(started.nextState.rawMaterials[1].currentStock, 747); // 900 - 153
  assert.equal(started.nextState.productionOrders[0].status, 'In Progress');

  const completed = applyCompleteProduction(started.nextState, 'po-1', 98, 2, '2026-12-05');
  assert.equal(completed.error, undefined);
  assert.equal(completed.nextState.products[0].currentStock, 298); // 200 + 98
  assert.equal(completed.nextState.productionOrders[0].status, 'Completed');
  assert.equal(completed.nextState.productionOrders[0].wastageQty, 2);
});

test('date filtering and dashboard KPI computation work together', () => {
  const ref = new Date('2026-12-05T12:00:00');
  assert.equal(isDateInRange('2026-12-05', 'today', undefined, undefined, ref), true);
  assert.equal(isDateInRange('2026-12-04', 'today', undefined, undefined, ref), false);
  assert.equal(isDateInRange('2026-12-04', 'yesterday', undefined, undefined, ref), true);

  const metrics = computeDashboardMetrics(mockState, 'this_month', undefined, undefined, ref);
  assert.equal(metrics.totalSales, 42500);
  assert.equal(metrics.totalReceivables, 22500); // 42500 - 20000
  assert.equal(metrics.totalExpenses, 5000);
  assert.equal(metrics.lowStockAlerts, 1); // Calcium Carbonate (900 <= 1200)
});

test('parseSpreadsheetId extracts ID from Google Sheets URLs and raw IDs', () => {
  assert.equal(
    parseSpreadsheetId('https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(parseSpreadsheetId('  1AbC_123-xyz  '), '1AbC_123-xyz');
  assert.equal(parseSpreadsheetId(''), '');
});

test('applyWarehouseTransfer splits partial stock cleanly and conserves total inventory', () => {
  const res = applyWarehouseTransfer(mockState, {
    itemType: 'raw_material',
    itemId: 'rm-1',
    quantity: 500,
    toWarehouse: 'Dhaka Main Warehouse',
    date: '2026-12-05',
  });
  assert.equal(res.error, undefined);
  const totalPvc = res.nextState.rawMaterials
    .filter((r) => r.name === 'PVC Resin SG-5')
    .reduce((sum, r) => sum + r.currentStock, 0);
  assert.equal(totalPvc, 2500);
  assert.equal(res.nextState.rawMaterials.length, 3);
  assert.equal(res.nextState.transactions[0].type, 'Stock In');
  assert.equal(res.nextState.transactions[1].type, 'Stock Out');
});

test('applyDeleteTransaction reverses stock mutation and computeChartSeries populates 6 months', () => {
  const afterDelete = applyDeleteTransaction(mockState, 'tx-1');
  assert.equal(afterDelete.transactions.length, 0);
  assert.equal(afterDelete.products[0].currentStock, 250); // 200 + 50 reversed sale

  const series = computeChartSeries(mockState);
  assert.equal(series.monthlyLabels.length, 6);
  assert.equal(series.monthlySales[5], 42500);
});

test('computeDashboardMetrics floors netProfit at 0 when expenses exceed sales margin', () => {
  const ref = new Date('2026-12-05T12:00:00');
  const expenseHeavyState: ERPState = {
    ...mockState,
    transactions: [],
    expenses: [
      {
        id: 'exp-zero-1',
        refNumber: 'EXP-0001',
        date: '2026-12-05',
        category: 'Factory Rent',
        description: 'Monthly operating expenses',
        amount: 332000,
        paymentMethod: 'Bank Transfer',
        status: 'Paid',
      },
    ],
  };

  const metrics = computeDashboardMetrics(expenseHeavyState, 'this_year', undefined, undefined, ref);
  assert.equal(metrics.totalSales, 0);
  assert.equal(metrics.totalExpenses, 332000);
  assert.equal(metrics.netProfit, 0);
  assert.equal(formatBDT(metrics.netProfit), '৳ 0.00');
});

import { t } from './i18n';
import { applyUpdateExpense } from './erpCalculations';

test('i18n supports English, Bangla, and Chinese translations', () => {
  assert.equal(t('en', 'netProfit'), 'Net Profit');
  assert.equal(t('bn', 'netProfit'), 'নিট মুনাফা');
  assert.equal(t('zh', 'netProfit'), '净利润');
  assert.equal(t('zh', 'navDashboard'), '仪表盘');
  assert.equal(t('en', 'customItem'), 'Custom Item');
  assert.equal(t('bn', 'customItem'), 'কাস্টম আইটেম');
  assert.equal(t('zh', 'customItem'), '自定义品名');
});

test('applyUpdateTransaction reverses prior stock mutation, enforces availability, and preserves custom item names', () => {
  // Original tx-1 was Sale of 50 prd-1 (currentStock = 200). Changing qty to 80 should result in 200 + 50 - 80 = 170
  const editedSale = applyUpdateTransaction(mockState, {
    ...mockState.transactions[0],
    quantity: 80,
    unitPrice: 900,
    totalAmount: 72000,
    itemName: 'PVC Wall Panel - Custom Walnut Order',
  });
  assert.equal(editedSale.error, undefined);
  assert.equal(editedSale.nextState.products[0].currentStock, 170);
  assert.equal(editedSale.nextState.transactions[0].totalAmount, 72000);
  assert.equal(editedSale.nextState.transactions[0].itemName, 'PVC Wall Panel - Custom Walnut Order');

  // Trying to sell 500 units (available after reversal is only 250) must return an error without mutating stock
  const overSell = applyUpdateTransaction(mockState, {
    ...mockState.transactions[0],
    quantity: 500,
  });
  assert.ok(overSell.error?.includes('Insufficient stock'));
  assert.equal(overSell.nextState.products[0].currentStock, 200);

  // Updating an expense succeeds cleanly
  const expRes = applyUpdateExpense(mockState, {
    ...mockState.expenses[0],
    description: 'Updated Extrusion Line Power',
    amount: 7250.5,
  });
  assert.equal(expRes.error, undefined);
  assert.equal(expRes.nextState.expenses[0].amount, 7250.5);
});

import { INITIAL_ERP_STATE, MAIN_WAREHOUSE_NAME } from '../data/seedData';
import {
  applyQuickRestockPurchase,
  applyRemoveWarehouse,
  applyRenameWarehouse,
  computeLowStockAlertItems,
} from './erpCalculations';

test('INITIAL_ERP_STATE starts with zero expenses and single main warehouse', () => {
  const ref = new Date('2026-12-05T12:00:00');
  assert.equal(INITIAL_ERP_STATE.expenses.length, 0);
  assert.deepEqual(INITIAL_ERP_STATE.warehouses, [MAIN_WAREHOUSE_NAME]);
  assert.ok(INITIAL_ERP_STATE.rawMaterials.every((rm) => rm.warehouse === MAIN_WAREHOUSE_NAME));
  assert.ok(INITIAL_ERP_STATE.products.every((p) => p.warehouse === MAIN_WAREHOUSE_NAME));
  const metrics = computeDashboardMetrics(INITIAL_ERP_STATE, 'this_year', undefined, undefined, ref);
  assert.equal(metrics.totalExpenses, 0);
  assert.equal(formatBDT(metrics.totalExpenses), '৳ 0.00');
});

test('computeLowStockAlertItems prioritizes product-making raw materials and supports custom alerts & quick restock', () => {
  // Calcium Carbonate in mockState is below reorderLevel and linked via bom-1 to PVC Wall Panel - Warm Oak
  const alerts = computeLowStockAlertItems(mockState);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].name, 'Calcium Carbonate');
  assert.equal(alerts[0].isProductMakingMaterial, true);
  assert.deepEqual(alerts[0].usedInProducts, ['PVC Wall Panel - Warm Oak']);

  // Add a custom manual raw material alert linked to finished product
  const withCustom: ERPState = {
    ...mockState,
    customLowStockAlerts: [
      {
        id: 'alt-1',
        code: 'ALT-0001',
        itemName: 'Titanium Dioxide Pigment',
        category: 'raw_material',
        linkedProducts: 'PVC Wall Panel - Warm Oak',
        currentStock: 15,
        thresholdQty: 50,
        unit: 'KG',
        unitCost: 420,
        warehouse: MAIN_WAREHOUSE_NAME,
        notes: 'Urgent pigment order',
        active: true,
        updatedAt: '2026-12-05T10:00:00Z',
      },
    ],
  };

  const withCustomAlerts = computeLowStockAlertItems(withCustom);
  assert.equal(withCustomAlerts.length, 2);
  assert.ok(withCustomAlerts.some((a) => a.source === 'custom_alert' && a.name === 'Titanium Dioxide Pigment'));

  // Restock Calcium Carbonate via quick purchase and verify alert clears and PUR-xxxx tx is created
  const restocked = applyQuickRestockPurchase(withCustom, {
    alertId: 'rm-2',
    source: 'catalog_raw_material',
    itemId: 'rm-2',
    itemType: 'raw_material',
    itemName: 'Calcium Carbonate',
    quantity: 500,
    unit: 'KG',
    unitPrice: 28,
    counterparty: 'Padma Minerals',
    warehouse: MAIN_WAREHOUSE_NAME,
    paymentStatus: 'Paid',
    paidAmount: 14000,
    date: '2026-12-05',
    notes: 'Restock test',
  });
  assert.equal(restocked.error, undefined);
  assert.equal(restocked.nextState.rawMaterials[1].currentStock, 1400);
  assert.equal(restocked.nextState.transactions[0].type, 'Purchase');
  assert.ok(restocked.nextState.transactions[0].refNumber.startsWith('PUR-'));

  const afterRestockAlerts = computeLowStockAlertItems(restocked.nextState);
  assert.equal(afterRestockAlerts.some((a) => a.itemId === 'rm-2'), false);
});

test('applyRenameWarehouse and applyRemoveWarehouse keep references consistent and enforce at least one warehouse', () => {
  const renamed = applyRenameWarehouse(INITIAL_ERP_STATE, MAIN_WAREHOUSE_NAME, 'Barpa Central Depot');
  assert.equal(renamed.error, undefined);
  assert.deepEqual(renamed.nextState.warehouses, ['Barpa Central Depot']);
  assert.ok(renamed.nextState.rawMaterials.every((rm) => rm.warehouse === 'Barpa Central Depot'));

  const cannotRemoveLast = applyRemoveWarehouse(renamed.nextState, 'Barpa Central Depot');
  assert.ok(cannotRemoveLast.error?.includes('At least one'));
});

import { canPerformRoleAction } from './erpCalculations';

test('strict two-mode role access blocks Viewer writes and allows Admin actions', () => {
  const actions = [
    'edit_inventory',
    'approve_bom',
    'manage_production',
    'manage_finance',
    'delete_records',
  ] as const;

  for (const act of actions) {
    assert.equal(canPerformRoleAction('Viewer', act), false);
    assert.equal(canPerformRoleAction('Admin', act), true);
  }
});

test('formatBDT respects configurable decimal places', () => {
  assert.equal(formatBDT(12500.75, 0), '৳ 12,501');
  assert.equal(formatBDT(12500.75, 2), '৳ 12,500.75');
});

import {
  applyRecordTransaction,
  calculateSalesBillLine,
  calculateSalesBillTotals,
  isValidSalesBillNumber,
} from './erpCalculations';
import { DEFAULT_MARKETING_PERSONNEL } from './defaultSettings';

test('DEFAULT_MARKETING_PERSONNEL ships with 22 marketing team members', () => {
  assert.equal(DEFAULT_MARKETING_PERSONNEL.length, 22);
});

test('Sales bill numbers validate prefixes C, D, L, H, P', () => {
  assert.equal(isValidSalesBillNumber('C-0001'), true);
  assert.equal(isValidSalesBillNumber('D-0012'), true);
  assert.equal(isValidSalesBillNumber('L-0005'), true);
  assert.equal(isValidSalesBillNumber('H-0003'), true);
  assert.equal(isValidSalesBillNumber('P-0099'), true);
  assert.equal(isValidSalesBillNumber('SAL-0001'), false);
  assert.equal(isValidSalesBillNumber('X-0001'), false);
});

test('calculateSalesBillLine and calculateSalesBillTotals compute item commissions and manual adjustment accurately', () => {
  const line1 = calculateSalesBillLine(10, 1000, 5); // gross 10000, comm 500, net 9500
  assert.equal(line1.grossAmount, 10000);
  assert.equal(line1.commissionAmount, 500);
  assert.equal(line1.netAmount, 9500);

  const line2 = calculateSalesBillLine(20, 500, 10); // gross 10000, comm 1000, net 9000
  assert.equal(line2.grossAmount, 10000);
  assert.equal(line2.commissionAmount, 1000);
  assert.equal(line2.netAmount, 9000);

  const billTotals = calculateSalesBillTotals(
    [
      { quantity: 10, unitPrice: 1000, commissionPercent: 5 },
      { quantity: 20, unitPrice: 500, commissionPercent: 10 },
    ],
    -500
  );
  assert.equal(billTotals.totalQuantity, 30);
  assert.equal(billTotals.grossTotal, 20000);
  assert.equal(billTotals.totalCommission, 1500);
  assert.equal(billTotals.netBeforeAdjustment, 18500);
  assert.equal(billTotals.adjustmentAmount, -500);
  assert.equal(billTotals.netPayable, 18000);
});

test('applyRecordTransaction and applyDeleteTransaction handle multi-item sales bill stock deductions and reversals', () => {
  const multiState: ERPState = {
    ...mockState,
    products: [
      ...mockState.products,
      {
        ...mockState.products[0],
        id: 'prd-2',
        productId: 'P-1002',
        code: 'PRD-0002',
        name: 'Door Frame - Classic Oak',
        currentStock: 100,
      },
    ],
  };

  const billTx: ERPState['transactions'][number] = {
    id: 'tx-multi-1',
    refNumber: 'C-0001',
    billPrefix: 'C',
    date: '2026-12-08',
    type: 'Sale',
    itemType: 'product',
    itemId: 'prd-1',
    itemName: 'PVC Wall Panel - Warm Oak (+1 more)',
    quantity: 35,
    unit: 'PCS',
    unitPrice: 850,
    grossAmount: 29750,
    totalCommissionAmount: 1487.5,
    adjustmentAmount: -262.5,
    adjustmentReason: 'Transport rebate',
    totalAmount: 28000,
    counterparty: 'Apex Ceiling Traders',
    dealerAddress: 'Mirpur-10, Dhaka',
    dealerPhone: '01711-223344',
    marketingPerson: DEFAULT_MARKETING_PERSONNEL[0],
    itemsList: [
      {
        itemId: 'prd-1',
        itemName: 'PVC Wall Panel - Warm Oak',
        category: 'Ceilings',
        quantity: 20,
        unit: 'PCS',
        unitPrice: 850,
        grossAmount: 17000,
        commissionPercent: 5,
        commissionAmount: 850,
        total: 16150,
      },
      {
        itemId: 'prd-2',
        itemName: 'Door Frame - Classic Oak',
        category: 'Doors',
        quantity: 15,
        unit: 'PCS',
        unitPrice: 850,
        grossAmount: 12750,
        commissionPercent: 5,
        commissionAmount: 637.5,
        total: 12112.5,
      },
    ],
    paymentStatus: 'Partial',
    paidAmount: 15000,
    warehouse: 'Dhaka Main Warehouse',
    notes: 'Mixed court delivery',
  };

  const recorded = applyRecordTransaction(multiState, billTx);
  assert.equal(recorded.error, undefined);
  assert.equal(recorded.nextState.products[0].currentStock, 180); // 200 - 20
  assert.equal(recorded.nextState.products[1].currentStock, 85); // 100 - 15

  const deleted = applyDeleteTransaction(recorded.nextState, 'tx-multi-1');
  assert.equal(deleted.products[0].currentStock, 200);
  assert.equal(deleted.products[1].currentStock, 100);
});

test('summarizePaymentSteps normalizes multi-step check/bank payments and computes status and due accurately', () => {
  const step1Only = summarizePaymentSteps(
    [
      {
        date: '2026-12-08',
        time: '11:30',
        amount: '10000',
        paymentMethod: 'Check',
        checkNumber: 'CHK-1001',
        bankName: 'Dutch-Bangla Bank',
        transactionId: 'TXN-551',
        note: 'First advance check',
      },
      {
        date: '2026-12-08',
        time: '11:35',
        amount: '',
        paymentMethod: 'Check',
      },
    ],
    25000
  );

  assert.equal(step1Only.normalizedSteps.length, 1);
  assert.equal(step1Only.normalizedSteps[0].stepNumber, 1);
  assert.equal(step1Only.normalizedSteps[0].checkNumber, 'CHK-1001');
  assert.equal(step1Only.normalizedSteps[0].bankName, 'Dutch-Bangla Bank');
  assert.equal(step1Only.normalizedSteps[0].transactionId, 'TXN-551');
  assert.equal(step1Only.normalizedSteps[0].time, '11:30');
  assert.equal(step1Only.paidAmount, 10000);
  assert.equal(step1Only.dueAmount, 15000);
  assert.equal(step1Only.paymentStatus, 'Partial');
  assert.equal(step1Only.overpaid, false);

  const twoStepsPaid = summarizePaymentSteps(
    [
      {
        date: '2026-12-08',
        time: '11:30',
        amount: 10000,
        paymentMethod: 'Check',
        checkNumber: 'CHK-1001',
        bankName: 'Dutch-Bangla Bank',
        transactionId: 'TXN-551',
      },
      {
        date: '2026-12-09',
        time: '16:15',
        amount: 15000,
        paymentMethod: 'Bank Transfer',
        bankName: 'BRAC Bank',
        transactionId: 'BEFTN-882',
        note: 'Final settlement',
      },
    ],
    25000
  );

  assert.equal(twoStepsPaid.normalizedSteps.length, 2);
  assert.equal(twoStepsPaid.normalizedSteps[1].stepNumber, 2);
  assert.equal(twoStepsPaid.paidAmount, 25000);
  assert.equal(twoStepsPaid.dueAmount, 0);
  assert.equal(twoStepsPaid.paymentStatus, 'Paid');
  assert.equal(twoStepsPaid.overpaid, false);

  const overpaidCheck = summarizePaymentSteps(
    [
      { date: '2026-12-08', amount: 20000 },
      { date: '2026-12-09', amount: 10000 },
    ],
    25000
  );
  assert.equal(overpaidCheck.overpaid, true);
  assert.equal(overpaidCheck.rawTotalPaid, 30000);
});

test('applyRecordTransaction and applyUpdateTransaction preserve bagQuantity and multi-step paymentHistory on custom purchases', () => {
  const customPurchase: ERPState['transactions'][number] = {
    id: 'pur-custom-1',
    refNumber: 'PUR-0099',
    date: '2026-12-08',
    type: 'Purchase',
    itemType: 'raw_material',
    itemId: 'custom-resin-bag',
    itemName: 'Imported Virgin PVC Resin Bag',
    quantity: 1250,
    bagQuantity: 50,
    unit: 'KG',
    unitPrice: 120,
    totalAmount: 150000,
    counterparty: 'Meghna Polymer Imports',
    dealerPhone: '01811-009988',
    paymentStatus: 'Partial',
    paidAmount: 50000,
    paymentHistory: [
      {
        id: 'step-1',
        stepNumber: 1,
        date: '2026-12-08',
        time: '10:15',
        amount: 50000,
        paymentMethod: 'Check',
        checkNumber: 'CHK-9012',
        bankName: 'Islami Bank',
        transactionId: 'IBBL-7712',
        note: 'Booking advance',
      },
    ],
    warehouse: 'Dhaka Main Warehouse',
    notes: '50 bags x 25kg',
  };

  const rec = applyRecordTransaction(mockState, customPurchase);
  assert.equal(rec.error, undefined);
  assert.equal(rec.nextState.transactions[0].bagQuantity, 50);
  assert.equal(rec.nextState.transactions[0].paymentHistory?.length, 1);

  const updated = applyUpdateTransaction(rec.nextState, {
    ...customPurchase,
    bagQuantity: 60,
    quantity: 1500,
    totalAmount: 180000,
    paidAmount: 180000,
    paymentStatus: 'Paid',
    paymentHistory: [
      ...(customPurchase.paymentHistory || []),
      {
        id: 'step-2',
        stepNumber: 2,
        date: '2026-12-09',
        time: '15:45',
        amount: 130000,
        paymentMethod: 'Check',
        checkNumber: 'CHK-9055',
        bankName: 'City Bank',
        transactionId: 'CITY-3319',
        note: 'Final balance check cleared',
      },
    ],
  });

  assert.equal(updated.error, undefined);
  assert.equal(updated.nextState.transactions[0].bagQuantity, 60);
  assert.equal(updated.nextState.transactions[0].paymentHistory?.length, 2);
  assert.equal(updated.nextState.transactions[0].paymentHistory?.[1].checkNumber, 'CHK-9055');
  assert.equal(updated.nextState.transactions[0].paymentHistory?.[1].time, '15:45');
});



