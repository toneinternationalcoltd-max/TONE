import React, { useMemo, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Wallet,
  Warehouse,
  X,
} from 'lucide-react';
import type {
  CustomLowStockAlert,
  DateFilterPreset,
  ERPState,
  Language,
  NavigationTab,
  Product,
  RawMaterial,
  SystemSettings,
  UserRole,
} from '../types/erp';
import {
  canPerformRoleAction,
  computeChartSeries,
  computeDashboardMetrics,
  computeLowStockAlertItems,
  computeMaterialStatus,
  computeProductStatus,
  type ComputedLowStockAlert,
  formatBDT,
  formatNumber,
  generateNextCode,
  getTodayISO,
  type QuickRestockInput,
} from '../utils/erpCalculations';
import { DEFAULT_SYSTEM_SETTINGS } from '../utils/defaultSettings';
import { MAIN_WAREHOUSE_NAME } from '../data/seedData';
import { t } from '../utils/i18n';
import { exportFullERPToExcel, exportTableToPDF } from '../services/exportService';
import { ModernIcon } from './ModernIcon';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler
);

interface DashboardViewProps {
  state: ERPState;
  lang: Language;
  role?: UserRole;
  settings?: SystemSettings;
  datePreset: DateFilterPreset;
  customStart: string;
  customEnd: string;
  onDatePresetChange: (preset: DateFilterPreset) => void;
  onCustomRangeChange: (start: string, end: string) => void;
  onNavigate: (tab: NavigationTab) => void;
  onUpdateRawMaterial?: (rm: RawMaterial) => void;
  onUpdateProduct?: (prod: Product) => void;
  onAddCustomAlert?: (al: CustomLowStockAlert) => void;
  onUpdateCustomAlert?: (al: CustomLowStockAlert) => void;
  onDeleteCustomAlert?: (id: string) => void;
  onQuickRestockPurchase?: (input: QuickRestockInput) => string | null;
}

type AlertFilter = 'all' | 'product_making' | 'finished_products' | 'custom_rules';

const PRESETS: DateFilterPreset[] = [
  'today',
  'yesterday',
  'this_week',
  'this_month',
  'prev_month',
  'this_year',
  'custom',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  lang,
  role = 'Viewer',
  settings = DEFAULT_SYSTEM_SETTINGS,
  datePreset,
  customStart,
  customEnd,
  onDatePresetChange,
  onCustomRangeChange,
  onNavigate,
  onUpdateRawMaterial,
  onUpdateProduct,
  onAddCustomAlert,
  onUpdateCustomAlert,
  onDeleteCustomAlert,
  onQuickRestockPurchase,
}) => {
  const canEdit = canPerformRoleAction(role, 'edit_inventory');
  const isDark = settings.appearance.themeMode === 'dark';
  const decimals = settings.dataDisplay.decimalPlaces;
  const canSeeFinancials = canEdit || settings.permissions.viewModeCanSeeFinancials;
  const canExport = canEdit || settings.permissions.viewModeCanExport;
  const showKpiCards = settings.dashboard.showKpiCards;
  const showCharts = settings.dashboard.showCharts;
  const showLowStockAlerts = settings.dashboard.showLowStockAlerts;
  const showWarehousePanel = settings.dashboard.showWarehousePanel;
  const isCompact = settings.dashboard.cardDensity === 'compact';
  const iconStyle = settings.appearance.iconStyle;
  const fmtMoney = (val: number) => (canSeeFinancials ? formatBDT(val, decimals) : 'Restricted');
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('all');
  const [alertBanner, setAlertBanner] = useState<string>('');

  // Alert Create / Customize Modal State
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertModalMode, setAlertModalMode] = useState<'manual' | 'catalog_rm' | 'catalog_prod'>('manual');
  const [editingCustomAlert, setEditingCustomAlert] = useState<CustomLowStockAlert | null>(null);
  const [editingCatalogId, setEditingCatalogId] = useState<string>('');
  const [alertCode, setAlertCode] = useState('');
  const [alertItemName, setAlertItemName] = useState('');
  const [alertCategory, setAlertCategory] = useState<'raw_material' | 'product'>('raw_material');
  const [alertLinkedProducts, setAlertLinkedProducts] = useState('');
  const [alertCurrentStock, setAlertCurrentStock] = useState('0');
  const [alertThresholdQty, setAlertThresholdQty] = useState('100');
  const [alertReorderQty, setAlertReorderQty] = useState('150');
  const [alertUnit, setAlertUnit] = useState('KG');
  const [alertUnitCost, setAlertUnitCost] = useState('0');
  const [alertWarehouse, setAlertWarehouse] = useState(state.warehouses[0] || MAIN_WAREHOUSE_NAME);
  const [alertNotes, setAlertNotes] = useState('');
  const [alertActive, setAlertActive] = useState(true);
  const [alertFormError, setAlertFormError] = useState('');

  // Quick Restock Modal State
  const [restockTarget, setRestockTarget] = useState<ComputedLowStockAlert | null>(null);
  const [restockQty, setRestockQty] = useState('');
  const [restockUnitPrice, setRestockUnitPrice] = useState('');
  const [restockCounterparty, setRestockCounterparty] = useState('');
  const [restockWarehouse, setRestockWarehouse] = useState('');
  const [restockPaymentStatus, setRestockPaymentStatus] = useState<'Paid' | 'Partial' | 'Pending'>('Paid');
  const [restockPaidAmount, setRestockPaidAmount] = useState('');
  const [restockDate, setRestockDate] = useState(getTodayISO());
  const [restockNotes, setRestockNotes] = useState('');
  const [restockError, setRestockError] = useState('');

  const metrics = useMemo(
    () => computeDashboardMetrics(state, datePreset, customStart, customEnd),
    [state, datePreset, customStart, customEnd]
  );

  const charts = useMemo(() => computeChartSeries(state), [state]);

  const allAlerts = useMemo(
    () => computeLowStockAlertItems(state, alertFilter === 'custom_rules'),
    [state, alertFilter]
  );

  const displayedAlerts = useMemo(() => {
    if (alertFilter === 'product_making') {
      return allAlerts.filter((a) => a.isProductMakingMaterial);
    }
    if (alertFilter === 'finished_products') {
      return allAlerts.filter((a) => !a.isProductMakingMaterial);
    }
    if (alertFilter === 'custom_rules') {
      return allAlerts.filter((a) => a.source === 'custom_alert');
    }
    return allAlerts;
  }, [allAlerts, alertFilter]);

  const openAddCustomAlertModal = () => {
    if (!canEdit) return;
    setEditingCustomAlert(null);
    setAlertModalMode('manual');
    setEditingCatalogId(state.rawMaterials[0]?.id || '');
    const existingCodes = (state.customLowStockAlerts || []).map((a) => a.code);
    setAlertCode(generateNextCode('ALT-', existingCodes));
    setAlertItemName('');
    setAlertCategory('raw_material');
    setAlertLinkedProducts(state.products[0]?.name || '');
    setAlertCurrentStock('0');
    setAlertThresholdQty('100');
    setAlertReorderQty('150');
    setAlertUnit('KG');
    setAlertUnitCost('0');
    setAlertWarehouse(state.warehouses[0] || MAIN_WAREHOUSE_NAME);
    setAlertNotes('');
    setAlertActive(true);
    setAlertFormError('');
    setAlertModalOpen(true);
  };

  const openCustomizeAlertModal = (alert: ComputedLowStockAlert) => {
    if (!canEdit) return;
    setAlertFormError('');
    if (alert.source === 'custom_alert' && alert.customAlertRef) {
      const ref = alert.customAlertRef;
      setEditingCustomAlert(ref);
      setAlertModalMode('manual');
      setEditingCatalogId('');
      setAlertCode(ref.code);
      setAlertItemName(ref.itemName);
      setAlertCategory(ref.category);
      setAlertLinkedProducts(ref.linkedProducts);
      setAlertCurrentStock(String(ref.currentStock));
      setAlertThresholdQty(String(ref.thresholdQty));
      setAlertReorderQty(String(ref.thresholdQty));
      setAlertUnit(ref.unit);
      setAlertUnitCost(String(ref.unitCost));
      setAlertWarehouse(ref.warehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME);
      setAlertNotes(ref.notes);
      setAlertActive(ref.active);
      setAlertModalOpen(true);
      return;
    }

    if (alert.source === 'catalog_raw_material') {
      const rm = state.rawMaterials.find((r) => r.id === alert.itemId);
      if (!rm) return;
      setEditingCustomAlert(null);
      setAlertModalMode('catalog_rm');
      setEditingCatalogId(rm.id);
      setAlertCode(rm.code);
      setAlertItemName(rm.name);
      setAlertCategory('raw_material');
      setAlertLinkedProducts(alert.usedInProducts.join(', '));
      setAlertCurrentStock(String(rm.currentStock));
      setAlertThresholdQty(String(rm.minStock));
      setAlertReorderQty(String(rm.reorderLevel));
      setAlertUnit(rm.unit);
      setAlertUnitCost(String(rm.purchasePrice));
      setAlertWarehouse(rm.warehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME);
      setAlertNotes('');
      setAlertActive(true);
      setAlertModalOpen(true);
      return;
    }

    const prod = state.products.find((p) => p.id === alert.itemId);
    if (!prod) return;
    setEditingCustomAlert(null);
    setAlertModalMode('catalog_prod');
    setEditingCatalogId(prod.id);
    setAlertCode(prod.code);
    setAlertItemName(prod.name);
    setAlertCategory('product');
    setAlertLinkedProducts('');
    setAlertCurrentStock(String(prod.currentStock));
    setAlertThresholdQty(String(prod.minStock));
    setAlertReorderQty(String(prod.minStock));
    setAlertUnit(prod.unit);
    setAlertUnitCost(String(prod.productionCost));
    setAlertWarehouse(prod.warehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME);
    setAlertNotes('');
    setAlertActive(true);
    setAlertModalOpen(true);
  };

  const handleSelectCatalogTarget = (mode: 'catalog_rm' | 'catalog_prod', id: string) => {
    setAlertModalMode(mode);
    setEditingCatalogId(id);
    if (mode === 'catalog_rm') {
      const rm = state.rawMaterials.find((r) => r.id === id);
      if (rm) {
        setAlertCurrentStock(String(rm.currentStock));
        setAlertThresholdQty(String(rm.minStock));
        setAlertReorderQty(String(rm.reorderLevel));
        setAlertUnit(rm.unit);
        setAlertWarehouse(rm.warehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME);
      }
    } else {
      const prod = state.products.find((p) => p.id === id);
      if (prod) {
        setAlertCurrentStock(String(prod.currentStock));
        setAlertThresholdQty(String(prod.minStock));
        setAlertReorderQty(String(prod.minStock));
        setAlertUnit(prod.unit);
        setAlertWarehouse(prod.warehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME);
      }
    }
  };

  const handleSaveAlertModal = (e: React.FormEvent) => {
    e.preventDefault();
    setAlertFormError('');

    const stockNum = Math.max(0, Number(alertCurrentStock));
    const minNum = Math.max(0, Number(alertThresholdQty));
    const reorderNum = Math.max(0, Number(alertReorderQty));

    if (!Number.isFinite(stockNum) || !Number.isFinite(minNum)) {
      setAlertFormError('Enter valid non-negative numbers for stock and threshold.');
      return;
    }

    if (alertModalMode === 'catalog_rm') {
      const rm = state.rawMaterials.find((r) => r.id === editingCatalogId);
      if (!rm) {
        setAlertFormError('Select a raw material to customize.');
        return;
      }
      const nextReorder = Number.isFinite(reorderNum) ? reorderNum : rm.reorderLevel;
      const updatedRm: RawMaterial = {
        ...rm,
        currentStock: stockNum,
        minStock: minNum,
        reorderLevel: nextReorder,
        warehouse: alertWarehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME,
        status: computeMaterialStatus(stockNum, nextReorder, minNum, rm.status),
        updatedAt: new Date().toISOString(),
      };
      onUpdateRawMaterial?.(updatedRm);
      setAlertBanner(`Updated alert threshold for raw material "${rm.name}".`);
      setAlertModalOpen(false);
      return;
    }

    if (alertModalMode === 'catalog_prod') {
      const prod = state.products.find((p) => p.id === editingCatalogId);
      if (!prod) {
        setAlertFormError('Select a finished product to customize.');
        return;
      }
      const updatedProd: Product = {
        ...prod,
        currentStock: stockNum,
        minStock: minNum,
        warehouse: alertWarehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME,
        status: computeProductStatus(stockNum, minNum, prod.status),
        updatedAt: new Date().toISOString(),
      };
      onUpdateProduct?.(updatedProd);
      setAlertBanner(`Updated alert threshold for product "${prod.name}".`);
      setAlertModalOpen(false);
      return;
    }

    // Manual custom alert
    if (!alertItemName.trim()) {
      setAlertFormError('Material / item name is required.');
      return;
    }
    const costNum = Math.max(0, Number(alertUnitCost) || 0);
    const nowIso = new Date().toISOString();
    const record: CustomLowStockAlert = {
      id: editingCustomAlert ? editingCustomAlert.id : `alt-${Date.now()}`,
      code:
        alertCode.trim() ||
        generateNextCode(
          'ALT-',
          (state.customLowStockAlerts || []).map((a) => a.code)
        ),
      itemName: alertItemName.trim(),
      category: alertCategory,
      linkedProducts: alertLinkedProducts.trim(),
      rawMaterialId: editingCustomAlert?.rawMaterialId,
      productId: editingCustomAlert?.productId,
      currentStock: stockNum,
      thresholdQty: minNum,
      unit: alertUnit.trim() || 'KG',
      unitCost: costNum,
      warehouse: alertWarehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME,
      notes: alertNotes.trim(),
      active: alertActive,
      updatedAt: nowIso,
    };

    if (editingCustomAlert) {
      onUpdateCustomAlert?.(record);
      setAlertBanner(`Updated custom low stock alert "${record.itemName}".`);
    } else {
      onAddCustomAlert?.(record);
      setAlertBanner(`Added custom low stock alert "${record.itemName}".`);
    }
    setAlertModalOpen(false);
  };

  const openRestockModal = (alert: ComputedLowStockAlert) => {
    if (!canEdit) return;
    const suggestedQty = Math.max(
      Math.ceil(alert.deficit + Math.max(10, alert.threshold * 0.25)),
      10
    );
    const linkedRm =
      alert.category === 'raw_material'
        ? state.rawMaterials.find((r) => r.id === alert.itemId)
        : undefined;
    setRestockTarget(alert);
    setRestockQty(String(suggestedQty));
    setRestockUnitPrice(String(alert.unitCost || 0));
    setRestockCounterparty(linkedRm?.supplierName || 'Main Material Supplier');
    setRestockWarehouse(alert.warehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME);
    setRestockPaymentStatus('Paid');
    setRestockPaidAmount(String(Math.round(suggestedQty * (alert.unitCost || 0) * 100) / 100));
    setRestockDate(getTodayISO());
    setRestockNotes(`Restock for ${alert.code} (${alert.name})`);
    setRestockError('');
  };

  const handleConfirmRestock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || !onQuickRestockPurchase) return;
    const qty = Number(restockQty);
    const price = Number(restockUnitPrice);
    if (!Number.isFinite(qty) || qty <= 0) {
      setRestockError('Restock quantity must be greater than zero.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setRestockError('Unit cost must be zero or greater.');
      return;
    }
    const err = onQuickRestockPurchase({
      alertId: restockTarget.id,
      source: restockTarget.source,
      itemId: restockTarget.itemId,
      itemType: restockTarget.category,
      itemName: restockTarget.name,
      quantity: qty,
      unit: restockTarget.unit,
      unitPrice: price,
      counterparty: restockCounterparty.trim() || 'Supplier Restock',
      warehouse: restockWarehouse || state.warehouses[0] || MAIN_WAREHOUSE_NAME,
      paymentStatus: restockPaymentStatus,
      paidAmount: Number(restockPaidAmount) || 0,
      date: restockDate || getTodayISO(),
      notes: restockNotes.trim(),
    });
    if (err) {
      setRestockError(err);
      return;
    }
    setAlertBanner(
      `Recorded purchase restock (+${formatNumber(qty, 2)} ${restockTarget.unit}) for "${restockTarget.name}".`
    );
    setRestockTarget(null);
  };

  const handleExportPDF = () => {
    exportTableToPDF(
      'Executive ERP Summary Report',
      `Filter: ${t(lang, datePreset)}`,
      ['KPI Indicator', 'Value'],
      [
        ['Total Products', metrics.totalProducts],
        ['Total Raw Materials', metrics.totalRawMaterials],
        ['Finished Goods Qty', metrics.totalFinishedGoodsQty],
        ['Total Stock Value (BDT)', formatNumber(metrics.totalStockValue)],
        ['Total Purchase (BDT)', formatNumber(metrics.totalPurchase)],
        ['Total Sales (BDT)', formatNumber(metrics.totalSales)],
        ['Total Production Qty', metrics.totalProductionQty],
        ['Production Pending', metrics.productionPendingCount],
        ['Production Completed', metrics.productionCompletedCount],
        ['Total Receivables (BDT)', formatNumber(metrics.totalReceivables)],
        ['Total Payables (BDT)', formatNumber(metrics.totalPayables)],
        ['Total Expenses (BDT)', formatNumber(metrics.totalExpenses)],
        ['Net Profit (BDT)', formatNumber(metrics.netProfit)],
      ],
      'ERP_Dashboard_Summary.pdf'
    );
  };

  const warehouseSummaries = useMemo(() => {
    const whList = state.warehouses.length ? state.warehouses : [MAIN_WAREHOUSE_NAME];
    return whList.map((whName) => {
      const rms = state.rawMaterials.filter((r) => r.warehouse === whName);
      const prods = state.products.filter((p) => p.warehouse === whName);
      const rmVal = rms.reduce((s, r) => s + r.currentStock * r.averageCost, 0);
      const prodVal = prods.reduce((s, p) => s + p.currentStock * p.productionCost, 0);
      return {
        name: whName,
        rmCount: rms.length,
        prodCount: prods.length,
        totalValue: rmVal + prodVal,
      };
    });
  }, [state.warehouses, state.rawMaterials, state.products]);

  const partyDuesList = useMemo(() => {
    const map = new Map<string, { counterparty: string; type: 'Customer' | 'Supplier'; totalDue: number; txCount: number }>();
    for (const tx of state.transactions) {
      const due = Math.max(0, (tx.totalAmount || 0) - (tx.paidAmount || 0));
      if (due <= 0 && tx.paymentStatus === 'Paid') continue;
      const key = (tx.counterparty || 'General Counterparty').trim();
      const partyType = tx.type === 'Sale' ? 'Customer' : 'Supplier';
      const existing = map.get(key) || { counterparty: key, type: partyType, totalDue: 0, txCount: 0 };
      existing.totalDue += due;
      existing.txCount += 1;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.totalDue - a.totalDue);
  }, [state.transactions]);

  const totalPartyDueAmount = useMemo(() => {
    return partyDuesList.reduce((sum, p) => sum + p.totalDue, 0);
  }, [partyDuesList]);

  const chartAxisTick = isDark ? '#cbd5e1' : '#475569';
  const chartGridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  const chartLegendColor = isDark ? '#e2e8f0' : '#334155';
  const doughnutBorder = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.85)';

  return (
    <div className={isCompact ? 'space-y-4' : 'space-y-6'}>
      {/* Toolbar: Date Filters & Export Actions */}
      <div className="liquid-glass-card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="liquid-glass-subsurface flex flex-wrap items-center gap-1 p-1" role="tablist" aria-label="Dashboard date range">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onDatePresetChange(preset)}
              className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                datePreset === preset
                  ? 'liquid-drop-tab-active'
                  : 'liquid-drop-tab'
              }`}
            >
              {t(lang, preset)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="dash-start-date">Start date</label>
              <input
                id="dash-start-date"
                type="date"
                value={customStart}
                onChange={(e) => onCustomRangeChange(e.target.value, customEnd)}
                className="liquid-input px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">to</span>
              <label className="sr-only" htmlFor="dash-end-date">End date</label>
              <input
                id="dash-end-date"
                type="date"
                value={customEnd}
                onChange={(e) => onCustomRangeChange(customStart, e.target.value)}
                className="liquid-input px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          {canExport ? (
            <>
              <button
                type="button"
                onClick={() => exportFullERPToExcel(state, metrics)}
                className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                {t(lang, 'exportExcel')}
              </button>
              <button
                type="button"
                onClick={handleExportPDF}
                className="liquid-drop-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5" />
                {t(lang, 'exportPDF')}
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/60 bg-white/40 px-3 py-1.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
              <Lock className="h-3 w-3" /> Export restricted in View Mode
            </span>
          )}
        </div>
      </div>

      {/* Primary Financial & Valuation Strip (4 Columns) */}
      {showKpiCards && (
        <>
          <section aria-label="Primary Financial KPIs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className={`liquid-glass-card liquid-glass-card-hover ${isCompact ? 'p-3.5' : 'p-4 sm:p-5'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'totalStockValue')}</div>
                <ModernIcon styleMode={iconStyle} tone="ocean" size="sm">
                  <BarChart3 className="h-3.5 w-3.5" />
                </ModernIcon>
              </div>
              <div className="mt-1.5 font-mono-num text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {fmtMoney(metrics.totalStockValue)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {metrics.totalRawMaterials} materials · {metrics.totalProducts} products
              </div>
            </div>

            <div className={`liquid-glass-card liquid-glass-card-hover ${isCompact ? 'p-3.5' : 'p-4 sm:p-5'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'totalSales')}</div>
                <ModernIcon styleMode={iconStyle} tone="emerald" size="sm">
                  <TrendingUp className="h-3.5 w-3.5" />
                </ModernIcon>
              </div>
              <div className="mt-1.5 font-mono-num text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {fmtMoney(metrics.totalSales)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Receivables · <span className="font-mono-num">{fmtMoney(metrics.totalReceivables)}</span>
              </div>
            </div>

            <div className={`liquid-glass-card liquid-glass-card-hover ${isCompact ? 'p-3.5' : 'p-4 sm:p-5'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'totalPurchase')}</div>
                <ModernIcon styleMode={iconStyle} tone="indigo" size="sm">
                  <ShoppingCart className="h-3.5 w-3.5" />
                </ModernIcon>
              </div>
              <div className="mt-1.5 font-mono-num text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {fmtMoney(metrics.totalPurchase)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Payables · <span className="font-mono-num">{fmtMoney(metrics.totalPayables)}</span>
              </div>
            </div>

            <div className={`liquid-glass-card liquid-glass-card-hover ${isCompact ? 'p-3.5' : 'p-4 sm:p-5'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t(lang, 'netProfit')}</div>
                <ModernIcon styleMode={iconStyle} tone="amber" size="sm">
                  <Wallet className="h-3.5 w-3.5" />
                </ModernIcon>
              </div>
              <div
                className={`mt-1.5 font-mono-num text-2xl font-semibold ${
                  metrics.netProfit > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {fmtMoney(metrics.netProfit)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Expenses · <span className="font-mono-num">{fmtMoney(metrics.totalExpenses)}</span>
              </div>
            </div>
          </section>

          {/* Complete 16-Metric Operational & Inventory Grid */}
          <section aria-label="Operational KPIs" className="liquid-glass-card overflow-hidden">
            <div className="grid grid-cols-2 divide-x divide-y divide-sky-900/10 dark:divide-slate-700/60 sm:grid-cols-4">
              <KpiCell label={t(lang, 'totalProducts')} value={String(metrics.totalProducts)} compact={isCompact} />
              <KpiCell label={t(lang, 'totalRawMaterials')} value={String(metrics.totalRawMaterials)} compact={isCompact} />
              <KpiCell label={t(lang, 'totalFinishedGoods')} value={formatNumber(metrics.totalFinishedGoodsQty, 0)} compact={isCompact} />
              <KpiCell label={t(lang, 'totalProduction')} value={`${formatNumber(metrics.totalProductionQty, 0)} PCS`} compact={isCompact} />
              <KpiCell label={t(lang, 'productionPending')} value={String(metrics.productionPendingCount)} tone="amber" compact={isCompact} />
              <KpiCell label={t(lang, 'productionCompleted')} value={String(metrics.productionCompletedCount)} tone="emerald" compact={isCompact} />
              <KpiCell label={t(lang, 'totalStockIn')} value={formatNumber(metrics.totalStockInQty, 1)} compact={isCompact} />
              <KpiCell label={t(lang, 'totalStockOut')} value={formatNumber(metrics.totalStockOutQty, 1)} compact={isCompact} />
              <KpiCell label={t(lang, 'totalStockDamage')} value={formatNumber(metrics.totalStockDamageQty, 0)} tone="red" compact={isCompact} />
              <KpiCell label={t(lang, 'totalWastage')} value={formatNumber(metrics.totalWastageQty, 0)} tone="amber" compact={isCompact} />
              <KpiCell label={t(lang, 'totalReceivables')} value={fmtMoney(metrics.totalReceivables)} compact={isCompact} />
              <KpiCell label={t(lang, 'totalPayables')} value={fmtMoney(metrics.totalPayables)} compact={isCompact} />
              <KpiCell label={t(lang, 'totalExpenses')} value={fmtMoney(metrics.totalExpenses)} compact={isCompact} />
              <KpiCell
                label={t(lang, 'lowStockAlerts')}
                value={String(metrics.lowStockAlerts)}
                tone={metrics.lowStockAlerts > 0 ? 'red' : 'emerald'}
                compact={isCompact}
              />
              <KpiCell label={t(lang, 'pendingPurchaseOrders')} value={String(metrics.pendingPurchaseOrders)} compact={isCompact} />
              <KpiCell label={t(lang, 'pendingProductionOrders')} value={String(metrics.pendingProductionOrders)} compact={isCompact} />
            </div>
          </section>
        </>
      )}

      {/* Active Warehouse & Factory Store Summary */}
      {showWarehousePanel && (
        <section aria-label="Active Warehouses" className="liquid-glass-card p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ModernIcon styleMode={iconStyle} tone="ocean" size="sm">
                <Warehouse className="h-3.5 w-3.5" />
              </ModernIcon>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Active Warehouses &amp; Factory Stores
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {warehouseSummaries.length === 1
                    ? 'Single Main Warehouse Mode active'
                    : `${warehouseSummaries.length} active locations tracked`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sheets_sync')}
              className="liquid-drop-glass px-3 py-1.5 text-xs font-semibold"
            >
              View Locations
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {warehouseSummaries.map((wh) => (
              <div
                key={wh.name}
                className="liquid-glass-subsurface flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">{wh.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {wh.rmCount} raw materials · {wh.prodCount} finished SKUs
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Stock Valuation
                  </div>
                  <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {fmtMoney(wh.totalValue)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* All Party Dues & Outstanding Balances Summary */}
      <section aria-label="Party Dues and Outstanding Balances" className="liquid-glass-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ModernIcon styleMode={iconStyle} tone="amber" size="sm">
              <Wallet className="h-3.5 w-3.5" />
            </ModernIcon>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                All Party Dues &amp; Outstanding Balances
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Customer receivables and supplier payables outstanding accounts
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total Due:
              </span>
              <span className="ml-1.5 font-mono-num text-sm font-bold text-amber-700 dark:text-amber-400">
                {fmtMoney(totalPartyDueAmount)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="liquid-drop-glass px-2.5 py-1.5 text-xs font-semibold"
              >
                Sales Bills
              </button>
              <button
                type="button"
                onClick={() => onNavigate('purchases')}
                className="liquid-drop-glass px-2.5 py-1.5 text-xs font-semibold"
              >
                Purchases
              </button>
            </div>
          </div>
        </div>

        {partyDuesList.length === 0 ? (
          <div className="liquid-glass-subsurface py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No outstanding party dues recorded. All accounts are fully settled.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">
                  <th className="pb-2.5 pl-2">Party / Counterparty Name</th>
                  <th className="pb-2.5">Party Type</th>
                  <th className="pb-2.5 text-center">Unsettled Invoices</th>
                  <th className="pb-2.5 pr-2 text-right">Outstanding Due Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                {partyDuesList.map((party) => (
                  <tr key={party.counterparty} className="hover:bg-white/40 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pl-2 font-medium text-slate-900 dark:text-slate-100">
                      {party.counterparty}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          party.type === 'Customer'
                            ? 'bg-sky-500/10 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
                            : 'bg-purple-500/10 text-purple-700 dark:bg-purple-400/15 dark:text-purple-300'
                        }`}
                      >
                        {party.type}
                      </span>
                    </td>
                    <td className="py-2.5 text-center font-mono-num text-slate-700 dark:text-slate-300">
                      {party.txCount}
                    </td>
                    <td className="py-2.5 pr-2 text-right font-mono-num font-semibold text-amber-700 dark:text-amber-400">
                      {fmtMoney(party.totalDue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Interactive Chart.js Analytics Grid (7 Dedicated Manufacturing & Financial Charts) */}
      {showCharts && (
        <section aria-label="Manufacturing and Financial Charts" className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="liquid-glass-card min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'chartMonthlySales')}</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">{charts.monthlyRangeLabel}</span>
              </div>
              <div className="h-60">
                <Bar
                  data={{
                    labels: charts.monthlyLabels,
                    datasets: [
                      {
                        label: 'Monthly Sales (৳)',
                        data: canSeeFinancials ? charts.monthlySales : charts.monthlySales.map(() => 0),
                        backgroundColor: '#0284c7',
                        borderRadius: 6,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      x: { ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                      y: { beginAtZero: true, ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                    },
                  }}
                />
              </div>
            </div>

            <div className="liquid-glass-card min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'chartMonthlyPurchase')}</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">{charts.monthlyRangeLabel}</span>
              </div>
              <div className="h-60">
                <Bar
                  data={{
                    labels: charts.monthlyLabels,
                    datasets: [
                      {
                        label: 'Monthly Purchase (৳)',
                        data: canSeeFinancials ? charts.monthlyPurchases : charts.monthlyPurchases.map(() => 0),
                        backgroundColor: isDark ? '#38bdf8' : '#334155',
                        borderRadius: 6,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      x: { ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                      y: { beginAtZero: true, ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                    },
                  }}
                />
              </div>
            </div>

            <div className="liquid-glass-card min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'chartProfitLoss')}</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Revenue vs Outflow</span>
              </div>
              <div className="h-60">
                <Line
                  data={{
                    labels: charts.monthlyLabels,
                    datasets: [
                      {
                        label: 'Sales Revenue (৳)',
                        data: canSeeFinancials ? charts.monthlySales : charts.monthlySales.map(() => 0),
                        borderColor: '#059669',
                        backgroundColor: 'rgba(16, 185, 129, 0.14)',
                        fill: true,
                        tension: 0.35,
                      },
                      {
                        label: 'Purchases + Expenses (৳)',
                        data: canSeeFinancials
                          ? charts.monthlyPurchases.map((p, i) => p + (charts.monthlyExpenses[i] || 0))
                          : charts.monthlyPurchases.map(() => 0),
                        borderColor: '#e11d48',
                        backgroundColor: 'rgba(225, 29, 72, 0.08)',
                        fill: true,
                        tension: 0.35,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: {
                        position: 'bottom',
                        labels: { boxWidth: 12, font: { size: 11 }, color: chartLegendColor },
                      },
                    },
                    scales: {
                      x: { ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                      y: { beginAtZero: true, ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                    },
                  }}
                />
              </div>
            </div>

            <div className="liquid-glass-card min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'chartRawConsumption')}</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Issued Qty by Material</span>
              </div>
              <div className="h-60">
                <Bar
                  data={{
                    labels: charts.rawConsumptionLabels.length ? charts.rawConsumptionLabels : ['No issues yet'],
                    datasets: [
                      {
                        label: 'Consumed Qty',
                        data: charts.rawConsumptionValues.length ? charts.rawConsumptionValues : [0],
                        backgroundColor: isDark ? '#0ea5e9' : '#0f172a',
                        borderRadius: 6,
                      },
                    ],
                  }}
                  options={{
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      x: { ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                      y: { ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                    },
                  }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="liquid-glass-card min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'chartFinishedStock')}</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Units on Hand</span>
              </div>
              <div className="h-60">
                <Bar
                  data={{
                    labels: charts.finishedStockLabels,
                    datasets: [
                      {
                        label: 'Available Qty',
                        data: charts.finishedStockValues,
                        backgroundColor: '#0284c7',
                        borderRadius: 6,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      x: { ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                      y: { beginAtZero: true, ticks: { color: chartAxisTick }, grid: { color: chartGridColor } },
                    },
                  }}
                />
              </div>
            </div>

            <div className="liquid-glass-card min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'chartProductionPerf')}</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Order Status Split</span>
              </div>
              <div className="flex h-60 items-center justify-center">
                <Doughnut
                  data={{
                    labels: ['Completed', 'In Progress', 'Planned'],
                    datasets: [
                      {
                        data: [
                          charts.productionStatusCounts.completed,
                          charts.productionStatusCounts.inProgress,
                          charts.productionStatusCounts.planned,
                        ],
                        backgroundColor: ['#059669', '#0284c7', '#d97706'],
                        borderWidth: 2,
                        borderColor: doughnutBorder,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: {
                        position: 'bottom',
                        labels: { boxWidth: 12, font: { size: 11 }, color: chartLegendColor },
                      },
                    },
                  }}
                />
              </div>
            </div>

            <div className="liquid-glass-card min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'chartWarehouseDist')}</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Valuation Share</span>
              </div>
              <div className="flex h-60 items-center justify-center">
                <Doughnut
                  data={{
                    labels: charts.warehouseLabels.map((l) =>
                      l.length > 30 ? `${l.slice(0, 28)}…` : l
                    ),
                    datasets: [
                      {
                        data: charts.warehouseValues,
                        backgroundColor: ['#0f172a', '#0284c7', '#0d9488', '#38bdf8', '#475569'],
                        borderWidth: 2,
                        borderColor: doughnutBorder,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: {
                        position: 'bottom',
                        labels: { boxWidth: 12, font: { size: 11 }, color: chartLegendColor },
                      },
                      tooltip: {
                        callbacks: {
                          title: (items) =>
                            charts.warehouseLabels[items[0]?.dataIndex ?? 0] || '',
                        },
                      },
                    },
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Low Stock Actionable Alerts Table (Product-Making Materials & Custom Alerts) */}
      {showLowStockAlerts && (
      <section aria-label="Low Stock Alerts" className="liquid-glass-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-white/60 px-4 py-4 dark:border-slate-700/60 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(lang, 'lowStockAlerts')}{' '}
                {settings.notifications.enableLowStockBadge ? `(${metrics.lowStockAlerts})` : ''}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Prioritizes product-making raw materials tied to active BOM formulas and customized stock thresholds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && onAddCustomAlert && (
              <button
                type="button"
                onClick={openAddCustomAlertModal}
                className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Add Custom Alert
              </button>
            )}
            {canEdit ? (
              <button
                type="button"
                onClick={() => {
                  const topTriggered = allAlerts.find((a) => a.triggered);
                  if (topTriggered && onQuickRestockPurchase) {
                    openRestockModal(topTriggered);
                  } else {
                    onNavigate('purchases');
                  }
                }}
                className="liquid-drop-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Create Purchase Restock
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('purchases')}
                className="liquid-drop-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                View Purchases
              </button>
            )}
          </div>
        </div>

        {/* Alert Category Filter Bar */}
        <div className="liquid-thead flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Low stock alert filters">
            {(
              [
                { id: 'all', label: 'All Triggered Alerts' },
                { id: 'product_making', label: 'Product-Making Raw Materials' },
                { id: 'finished_products', label: 'Finished Products' },
                { id: 'custom_rules', label: `Custom Alerts (${(state.customLowStockAlerts || []).length})` },
              ] as Array<{ id: AlertFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAlertFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  alertFilter === tab.id
                    ? 'liquid-drop-tab-active'
                    : 'liquid-drop-tab'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {alertBanner && (
          <div className="flex items-center justify-between gap-2 border-b border-emerald-200/70 bg-emerald-50/75 px-4 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200 sm:px-5">
            <span>{alertBanner}</span>
            <button
              type="button"
              onClick={() => setAlertBanner('')}
              aria-label="Dismiss alert notification"
              className="liquid-drop-icon p-1 text-emerald-700 dark:text-emerald-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {displayedAlerts.length === 0 ? (
          <div className="px-5 py-6 text-sm text-slate-600 dark:text-slate-300">
            {alertFilter === 'custom_rules'
              ? 'No customized low stock alerts added yet. Click "Add Custom Alert" to monitor a custom material or override a threshold.'
              : 'All monitored product-making raw materials and finished goods are above their reorder thresholds.'}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="liquid-thead text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Code</th>
                    <th className="px-4 py-3 font-semibold">Material / Item & Product Link</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 text-right font-semibold">Current Stock</th>
                    <th className="px-4 py-3 text-right font-semibold">Threshold</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
                  {displayedAlerts.map((item) => (
                    <tr key={`${item.source}-${item.id}`} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                      <td className="px-4 py-3 align-top font-mono-num font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {item.code}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</div>
                        {item.usedInProducts.length > 0 && (
                          <div className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                            Makes: {item.usedInProducts.join(' · ')}
                          </div>
                        )}
                        {item.notes && (
                          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{item.notes}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-slate-600 dark:text-slate-300">
                        <div>{item.kindLabel}</div>
                        {!item.triggered && (
                          <div className="mt-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            {item.active ? 'Above threshold' : 'Paused'}
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 align-top text-right font-mono-num font-semibold whitespace-nowrap ${
                          item.triggered ? 'text-red-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatNumber(item.stock, decimals)} {item.unit}
                      </td>
                      <td className="px-4 py-3 align-top text-right font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>
                          {formatNumber(item.threshold, decimals)} {item.unit}
                        </div>
                        {item.deficit > 0 && (
                          <div className="text-[11px] text-red-600 dark:text-rose-400">
                            Short {formatNumber(item.deficit, decimals)} {item.unit}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canEdit && onQuickRestockPurchase && (
                            <button
                              type="button"
                              onClick={() => openRestockModal(item)}
                              aria-label={`Restock ${item.name}`}
                              className="liquid-drop-emerald inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap"
                            >
                              <ShoppingCart className="h-3 w-3" />
                              Restock
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openCustomizeAlertModal(item)}
                              aria-label={`Customize ${item.name}`}
                              className="liquid-drop-glass inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap"
                            >
                              <Pencil className="h-3 w-3 text-sky-700 dark:text-sky-400" />
                              Customize
                            </button>
                          )}
                          {item.source !== 'custom_alert' && (
                            <button
                              type="button"
                              onClick={() => onNavigate(item.targetTab)}
                              className="liquid-drop-glass px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap"
                            >
                              Inspect
                            </button>
                          )}
                          {canEdit && item.source === 'custom_alert' && onDeleteCustomAlert && (
                            <button
                              type="button"
                              onClick={() => onDeleteCustomAlert(item.id)}
                              aria-label={`Delete alert ${item.name}`}
                              className="liquid-drop-danger p-1.5"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-sky-900/10 dark:divide-slate-700/60 md:hidden">
              {displayedAlerts.map((item) => (
                <div key={`m-${item.source}-${item.id}`} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">{item.code}</span>
                        <span>·</span>
                        <span>{item.kindLabel}</span>
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{item.name}</div>
                    </div>
                    <span
                      className={`shrink-0 font-mono-num text-xs font-semibold ${
                        item.triggered ? 'text-red-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatNumber(item.stock, decimals)} / {formatNumber(item.threshold, decimals)} {item.unit}
                    </span>
                  </div>
                  {item.usedInProducts.length > 0 && (
                    <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      Makes: {item.usedInProducts.join(' · ')}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canEdit && onQuickRestockPurchase && (
                      <button
                        type="button"
                        onClick={() => openRestockModal(item)}
                        className="liquid-drop-emerald inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                      >
                        <ShoppingCart className="h-3 w-3" />
                        Restock
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openCustomizeAlertModal(item)}
                        className="liquid-drop-glass inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                      >
                        <Pencil className="h-3 w-3 text-sky-700 dark:text-sky-400" />
                        Customize
                      </button>
                    )}
                    {item.source !== 'custom_alert' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.targetTab)}
                        className="liquid-drop-glass px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300"
                      >
                        Inspect
                      </button>
                    )}
                    {canEdit && item.source === 'custom_alert' && onDeleteCustomAlert && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomAlert(item.id)}
                        className="liquid-drop-danger px-3 py-1.5 text-xs font-semibold"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      )}

      {/* Add / Customize Low Stock Alert Modal */}
      {canEdit && alertModalOpen && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-alert-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-xl overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/60 px-5 py-4 dark:border-slate-700/70">
              <h3 id="custom-alert-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingCustomAlert
                  ? `Customize Alert · ${editingCustomAlert.itemName}`
                  : alertModalMode === 'manual'
                  ? 'Add Custom Low Stock Alert'
                  : 'Customize Stock & Reorder Threshold'}
              </h3>
              <button
                type="button"
                onClick={() => setAlertModalOpen(false)}
                aria-label="Close alert modal"
                className="liquid-drop-icon p-1.5 text-slate-600 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAlertModal} className="space-y-4 p-5">
              {!editingCustomAlert && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">Alert Target Mode</label>
                  <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => setAlertModalMode('manual')}
                      className={`px-3 py-2 text-xs font-semibold ${
                        alertModalMode === 'manual'
                          ? 'liquid-drop-tab-active'
                          : 'liquid-drop-tab'
                      }`}
                    >
                      Manual Custom Item
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectCatalogTarget(
                          'catalog_rm',
                          editingCatalogId || state.rawMaterials[0]?.id || ''
                        )
                      }
                      className={`px-3 py-2 text-xs font-semibold ${
                        alertModalMode === 'catalog_rm'
                          ? 'liquid-drop-tab-active'
                          : 'liquid-drop-tab'
                      }`}
                    >
                      Catalog Raw Material
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectCatalogTarget(
                          'catalog_prod',
                          state.products[0]?.id || ''
                        )
                      }
                      className={`px-3 py-2 text-xs font-semibold ${
                        alertModalMode === 'catalog_prod'
                          ? 'liquid-drop-tab-active'
                          : 'liquid-drop-tab'
                      }`}
                    >
                      Catalog Product
                    </button>
                  </div>
                </div>
              )}

              {alertModalMode === 'manual' ? (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="alert-code" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Alert Code
                      </label>
                      <input
                        id="alert-code"
                        type="text"
                        value={alertCode}
                        onChange={(e) => setAlertCode(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="alert-item-name" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Material / Item Name *
                      </label>
                      <input
                        id="alert-item-name"
                        type="text"
                        required
                        placeholder="e.g. Titanium Dioxide Pigment / UV Coating"
                        value={alertItemName}
                        onChange={(e) => setAlertItemName(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="alert-category" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Item Type
                      </label>
                      <select
                        id="alert-category"
                        value={alertCategory}
                        onChange={(e) => setAlertCategory(e.target.value as 'raw_material' | 'product')}
                        className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                      >
                        <option value="raw_material">Product-Making Raw Material</option>
                        <option value="product">Finished Product</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="alert-unit" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Unit
                      </label>
                      <input
                        id="alert-unit"
                        type="text"
                        value={alertUnit}
                        onChange={(e) => setAlertUnit(e.target.value)}
                        placeholder="KG / Roll / PCS / Liter"
                        className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  {alertCategory === 'raw_material' && (
                    <div>
                      <label htmlFor="alert-linked-products" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Used To Make Finished Products (comma-separated)
                      </label>
                      <input
                        id="alert-linked-products"
                        type="text"
                        value={alertLinkedProducts}
                        onChange={(e) => setAlertLinkedProducts(e.target.value)}
                        placeholder="PVC Wall Panel - Warm Oak, PVC Wall Panel - Marble Grey"
                        className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                      />
                      {state.products.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">Quick link:</span>
                          {state.products.slice(0, 4).map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                const parts = alertLinkedProducts
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean);
                                if (!parts.includes(p.name)) {
                                  setAlertLinkedProducts([...parts, p.name].join(', '));
                                }
                              }}
                              className="liquid-drop-tab px-2 py-0.5 text-[11px] font-medium"
                            >
                              + {p.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="alert-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Current Stock
                      </label>
                      <input
                        id="alert-stock"
                        type="number"
                        step="any"
                        min="0"
                        value={alertCurrentStock}
                        onChange={(e) => setAlertCurrentStock(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="alert-threshold" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Alert Threshold *
                      </label>
                      <input
                        id="alert-threshold"
                        type="number"
                        step="any"
                        min="0"
                        required
                        value={alertThresholdQty}
                        onChange={(e) => setAlertThresholdQty(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="alert-cost" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Est. Unit Cost (৳)
                      </label>
                      <input
                        id="alert-cost"
                        type="number"
                        step="any"
                        min="0"
                        value={alertUnitCost}
                        onChange={(e) => setAlertUnitCost(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="alert-wh" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Warehouse
                      </label>
                      <select
                        id="alert-wh"
                        value={alertWarehouse}
                        onChange={(e) => setAlertWarehouse(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                      >
                        {(state.warehouses.length ? state.warehouses : [MAIN_WAREHOUSE_NAME]).map((wh) => (
                          <option key={wh} value={wh}>
                            {wh}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="alert-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Supplier / Action Note
                      </label>
                      <input
                        id="alert-notes"
                        type="text"
                        value={alertNotes}
                        onChange={(e) => setAlertNotes(e.target.value)}
                        placeholder="Lead time or supplier contact"
                        className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={alertActive}
                      onChange={(e) => setAlertActive(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600"
                    />
                    Alert active (triggers when Current Stock is at or below Alert Threshold)
                  </label>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="alert-catalog-select" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                      {alertModalMode === 'catalog_rm' ? 'Raw Material' : 'Finished Product'}
                    </label>
                    <select
                      id="alert-catalog-select"
                      value={editingCatalogId}
                      onChange={(e) =>
                        handleSelectCatalogTarget(
                          alertModalMode as 'catalog_rm' | 'catalog_prod',
                          e.target.value
                        )
                      }
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    >
                      {alertModalMode === 'catalog_rm'
                        ? state.rawMaterials.map((rm) => (
                            <option key={rm.id} value={rm.id}>
                              {rm.code} · {rm.name} ({rm.currentStock} {rm.unit})
                            </option>
                          ))
                        : state.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.code} · {p.name} ({p.currentStock} {p.unit})
                            </option>
                          ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="cat-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Current Stock ({alertUnit})
                      </label>
                      <input
                        id="cat-stock"
                        type="number"
                        step="any"
                        min="0"
                        value={alertCurrentStock}
                        onChange={(e) => setAlertCurrentStock(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="cat-min" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Minimum Stock
                      </label>
                      <input
                        id="cat-min"
                        type="number"
                        step="any"
                        min="0"
                        value={alertThresholdQty}
                        onChange={(e) => setAlertThresholdQty(e.target.value)}
                        className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                      />
                    </div>
                    {alertModalMode === 'catalog_rm' && (
                      <div>
                        <label htmlFor="cat-reorder" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Reorder Alert Threshold
                        </label>
                        <input
                          id="cat-reorder"
                          type="number"
                          step="any"
                          min="0"
                          value={alertReorderQty}
                          onChange={(e) => setAlertReorderQty(e.target.value)}
                          className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {alertFormError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {alertFormError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setAlertModalOpen(false)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-4 py-2 text-xs font-semibold"
                >
                  Save Alert Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Restock Purchase Modal */}
      {canEdit && restockTarget && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restock-modal-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-lg overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/60 px-5 py-4 dark:border-slate-700/70">
              <div>
                <h3 id="restock-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Restock Purchase · {restockTarget.name}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Current: {formatNumber(restockTarget.stock, decimals)} {restockTarget.unit} · Threshold:{' '}
                  {formatNumber(restockTarget.threshold, decimals)} {restockTarget.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                aria-label="Close restock modal"
                className="liquid-drop-icon p-1.5 text-slate-600 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmRestock} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="restock-qty" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Restock Quantity ({restockTarget.unit}) *
                  </label>
                  <input
                    id="restock-qty"
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={restockQty}
                    onChange={(e) => {
                      setRestockQty(e.target.value);
                      if (restockPaymentStatus === 'Paid') {
                        const q = Number(e.target.value) || 0;
                        const p = Number(restockUnitPrice) || 0;
                        setRestockPaidAmount(String(Math.round(q * p * 100) / 100));
                      }
                    }}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="restock-price" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Unit Cost (BDT / ৳) *
                  </label>
                  <input
                    id="restock-price"
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={restockUnitPrice}
                    onChange={(e) => {
                      setRestockUnitPrice(e.target.value);
                      if (restockPaymentStatus === 'Paid') {
                        const q = Number(restockQty) || 0;
                        const p = Number(e.target.value) || 0;
                        setRestockPaidAmount(String(Math.round(q * p * 100) / 100));
                      }
                    }}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="restock-supplier" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Supplier / Vendor
                  </label>
                  <input
                    id="restock-supplier"
                    type="text"
                    value={restockCounterparty}
                    onChange={(e) => setRestockCounterparty(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="restock-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Purchase Date
                  </label>
                  <input
                    id="restock-date"
                    type="date"
                    value={restockDate}
                    onChange={(e) => setRestockDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="restock-wh" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Receiving Warehouse
                  </label>
                  <select
                    id="restock-wh"
                    value={restockWarehouse}
                    onChange={(e) => setRestockWarehouse(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {(state.warehouses.length ? state.warehouses : [MAIN_WAREHOUSE_NAME]).map((wh) => (
                      <option key={wh} value={wh}>
                        {wh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="restock-payment" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Payment Status
                  </label>
                  <select
                    id="restock-payment"
                    value={restockPaymentStatus}
                    onChange={(e) => {
                      const next = e.target.value as 'Paid' | 'Partial' | 'Pending';
                      setRestockPaymentStatus(next);
                      const tot = (Number(restockQty) || 0) * (Number(restockUnitPrice) || 0);
                      if (next === 'Paid') setRestockPaidAmount(String(Math.round(tot * 100) / 100));
                      if (next === 'Pending') setRestockPaidAmount('0');
                    }}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="Paid">Paid</option>
                    <option value="Partial">Partial</option>
                    <option value="Pending">Pending (Payable)</option>
                  </select>
                </div>
              </div>

              {restockPaymentStatus === 'Partial' && (
                <div>
                  <label htmlFor="restock-paid" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Paid Amount (BDT / ৳)
                  </label>
                  <input
                    id="restock-paid"
                    type="number"
                    step="any"
                    min="0"
                    value={restockPaidAmount}
                    onChange={(e) => setRestockPaidAmount(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
              )}

              <div>
                <label htmlFor="restock-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Purchase Notes
                </label>
                <input
                  id="restock-notes"
                  type="text"
                  value={restockNotes}
                  onChange={(e) => setRestockNotes(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="liquid-glass-subsurface flex items-center justify-between px-3.5 py-2.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">Total Purchase Value</span>
                <span className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatBDT((Number(restockQty) || 0) * (Number(restockUnitPrice) || 0), decimals)}
                </span>
              </div>

              {restockError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {restockError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="liquid-drop-emerald px-4 py-2 text-xs font-semibold"
                >
                  Confirm Restock Purchase
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const KpiCell: React.FC<{
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'amber' | 'red';
  compact?: boolean;
}> = ({ label, value, tone = 'default', compact = false }) => {
  const valueClass =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'amber'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'red'
      ? 'text-red-700 dark:text-rose-400'
      : 'text-slate-900 dark:text-slate-100';

  return (
    <div className={compact ? 'p-2.5' : 'p-3.5'}>
      <div className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`mt-1 whitespace-nowrap font-mono-num text-sm font-semibold sm:text-base ${valueClass}`}>{value}</div>
    </div>
  );
};
