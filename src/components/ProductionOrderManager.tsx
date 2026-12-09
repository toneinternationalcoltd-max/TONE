import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit2,
  FileText,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BillOfMaterials,
  Language,
  Product,
  ProductionOrder,
  ProductionStatus,
  RawMaterial,
  UserRole,
} from '../types/erp';
import {
  calculateMaterialRequirements,
  canPerformRoleAction,
  formatBDT,
  formatDateDDMMYYYY,
  formatNumber,
  generateNextCode,
  getTodayISO,
} from '../utils/erpCalculations';
import { t } from '../utils/i18n';
import { exportTableToPDF } from '../services/exportService';
import { evaluateErpDecision, type ErpDecisionResult } from '../services/erpAiService';
import { ConfirmDialog } from './ConfirmDialog';

interface ProductionOrderManagerProps {
  orders: ProductionOrder[];
  products: Product[];
  boms: BillOfMaterials[];
  rawMaterials: RawMaterial[];
  warehouses: string[];
  lang: Language;
  role: UserRole;
  onCreateOrder: (order: ProductionOrder) => void;
  onUpdateOrder?: (order: ProductionOrder) => void;
  onStartProduction: (orderId: string) => string | null;
  onCompleteProduction: (
    orderId: string,
    actualProducedQty: number,
    wastageQty: number,
    completedDate: string
  ) => string | null;
  onCancelOrder: (orderId: string) => void;
  onDeleteOrder: (orderId: string) => void;
}

export const ProductionOrderManager: React.FC<ProductionOrderManagerProps> = ({
  orders,
  products,
  boms,
  rawMaterials,
  warehouses,
  lang,
  role,
  onCreateOrder,
  onUpdateOrder,
  onStartProduction,
  onCompleteProduction,
  onCancelOrder,
  onDeleteOrder,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProductionStatus>('ALL');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ProductionOrder | null>(null);
  const [jobCardOrder, setJobCardOrder] = useState<ProductionOrder | null>(null);
  const [finishOrder, setFinishOrder] = useState<ProductionOrder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductionOrder | null>(null);
  const [bannerError, setBannerError] = useState('');
  const [formError, setFormError] = useState('');
  const [triageTargetOrder, setTriageTargetOrder] = useState<ProductionOrder | null>(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState('');
  const [triageResult, setTriageResult] = useState<ErpDecisionResult | null>(null);

  // Create / Edit form fields
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [bomId, setBomId] = useState(boms[0]?.id || '');
  const [plannedQty, setPlannedQty] = useState('100');
  const [productionDate, setProductionDate] = useState(getTodayISO());
  const [startDate, setStartDate] = useState(getTodayISO());
  const [expectedCompletionDate, setExpectedCompletionDate] = useState(getTodayISO());
  const [supervisor, setSupervisor] = useState('Engr. Kamrul Hasan');
  const [assignedWorkers, setAssignedWorkers] = useState('Extrusion Shift A (6 Workers)');
  const [productionWarehouse, setProductionWarehouse] = useState(warehouses[1] || warehouses[0] || '');
  const [rawMaterialWarehouse, setRawMaterialWarehouse] = useState(warehouses[0] || '');
  const [notes, setNotes] = useState('');

  // Finish modal fields
  const [actualProduced, setActualProduced] = useState('100');
  const [wastageQty, setWastageQty] = useState('0');
  const [completedDate, setCompletedDate] = useState(getTodayISO());

  const canManage = canPerformRoleAction(role, 'manage_production');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const productBoms = useMemo(
    () => boms.filter((b) => b.productId === productId),
    [boms, productId]
  );

  const selectedBom = useMemo(
    () => boms.find((b) => b.id === bomId) || productBoms[0] || null,
    [boms, bomId, productBoms]
  );

  const previewRequirements = useMemo(() => {
    if (!selectedBom) return null;
    return calculateMaterialRequirements(selectedBom, parseFloat(plannedQty) || 0, rawMaterials);
  }, [selectedBom, plannedQty, rawMaterials]);

  const jobCardRequirements = useMemo(() => {
    if (!jobCardOrder) return null;
    const bom = boms.find((b) => b.id === jobCardOrder.bomId);
    if (!bom) return null;
    return calculateMaterialRequirements(bom, jobCardOrder.plannedQty, rawMaterials);
  }, [jobCardOrder, boms, rawMaterials]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        o.supervisor.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const openCreateModal = () => {
    if (!canManage) return;
    const firstProd = products[0];
    const matchingBom = boms.find((b) => b.productId === firstProd?.id) || boms[0];
    const today = getTodayISO();
    setEditingOrder(null);
    setProductId(firstProd?.id || '');
    setBomId(matchingBom?.id || '');
    setPlannedQty('100');
    setProductionDate(today);
    setStartDate(today);
    setExpectedCompletionDate(today);
    setSupervisor('Engr. Kamrul Hasan');
    setAssignedWorkers('Extrusion Shift A (6 Workers)');
    setProductionWarehouse(warehouses[1] || warehouses[0] || '');
    setRawMaterialWarehouse(warehouses[0] || '');
    setNotes('');
    setFormError('');
    setCreateOpen(true);
  };

  const openEditModal = (order: ProductionOrder) => {
    if (!canManage) return;
    setEditingOrder(order);
    setProductId(order.productId);
    setBomId(order.bomId);
    setPlannedQty(String(order.plannedQty));
    setProductionDate(order.productionDate);
    setStartDate(order.startDate);
    setExpectedCompletionDate(order.expectedCompletionDate);
    setSupervisor(order.supervisor);
    setAssignedWorkers(order.assignedWorkers);
    setProductionWarehouse(order.productionWarehouse);
    setRawMaterialWarehouse(order.rawMaterialWarehouse);
    setNotes(order.notes);
    setFormError('');
    setCreateOpen(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === productId);
    const bom = boms.find((b) => b.id === bomId);
    const qty = parseFloat(plannedQty);
    if (!prod || !bom) {
      setFormError('Please select a valid Product and BOM.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Planned quantity must be greater than zero.');
      return;
    }
    if (!supervisor.trim()) {
      setFormError('Production supervisor name is required.');
      return;
    }

    if (editingOrder && onUpdateOrder) {
      onUpdateOrder({
        ...editingOrder,
        productionDate,
        productId: prod.id,
        productName: prod.name,
        bomId: bom.id,
        bomVersion: bom.version,
        plannedQty: qty,
        startDate,
        expectedCompletionDate,
        supervisor: supervisor.trim(),
        assignedWorkers: assignedWorkers.trim(),
        productionWarehouse,
        rawMaterialWarehouse,
        notes: notes.trim(),
      });
      setCreateOpen(false);
      return;
    }

    const newOrder: ProductionOrder = {
      id: `po-${Date.now()}`,
      orderNumber: generateNextCode('PRO-2026-', orders.map((o) => o.orderNumber)),
      productionDate,
      productId: prod.id,
      productName: prod.name,
      bomId: bom.id,
      bomVersion: bom.version,
      plannedQty: qty,
      actualProducedQty: 0,
      wastageQty: 0,
      startDate,
      expectedCompletionDate,
      supervisor: supervisor.trim(),
      assignedWorkers: assignedWorkers.trim(),
      productionWarehouse,
      rawMaterialWarehouse,
      status: 'Planned',
      notes: notes.trim(),
    };

    onCreateOrder(newOrder);
    setCreateOpen(false);
  };

  const handleStartClick = (orderId: string) => {
    if (!canManage) return;
    setBannerError('');
    const err = onStartProduction(orderId);
    if (err) setBannerError(err);
  };

  const openFinishModal = (order: ProductionOrder) => {
    if (!canManage) return;
    setFinishOrder(order);
    setActualProduced(String(order.plannedQty));
    setWastageQty('0');
    setCompletedDate(getTodayISO());
    setFormError('');
  };

  const handleFinishSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishOrder) return;
    const actual = parseFloat(actualProduced);
    const waste = parseFloat(wastageQty) || 0;
    if (!Number.isFinite(actual) || actual <= 0) {
      setFormError('Actual produced quantity must be greater than zero.');
      return;
    }
    const err = onCompleteProduction(finishOrder.id, actual, Math.max(0, waste), completedDate);
    if (err) {
      setFormError(err);
      return;
    }
    setFinishOrder(null);
  };

  const runOrderTriage = async (order: ProductionOrder) => {
    setTriageTargetOrder(order);
    setTriageResult(null);
    setTriageError('');
    setTriageLoading(true);
    const bom = boms.find((b) => b.id === order.bomId);
    const req = bom ? calculateMaterialRequirements(bom, order.plannedQty, rawMaterials) : null;
    try {
      const result = await evaluateErpDecision(
        'production_order',
        order as unknown as Record<string, unknown>,
        {
          hasBomShortage: req?.hasAnyShortage ?? false,
          shortageItemsCount: req?.lines.filter((l) => l.isShortage).length ?? 0,
          estimatedBatchCostBdt: req?.totalBatchCost ?? 0,
        }
      );
      setTriageResult(result);
    } catch (err) {
      setTriageError(err instanceof Error ? err.message : 'Unable to evaluate production order.');
    } finally {
      setTriageLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="liquid-glass-card flex flex-col gap-3 p-3.5 sm:p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="liquid-glass-subsurface flex items-center gap-1 p-1">
            {(['ALL', 'Planned', 'In Progress', 'Completed', 'Cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3 ${
                  statusFilter === st ? 'liquid-drop-tab-active shadow-sm' : 'liquid-drop-tab text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'ALL' ? 'All Orders' : st}
              </button>
            ))}
          </div>
          <div className="relative w-full min-w-0 sm:w-52">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order, product..."
              aria-label="Search production orders"
              className="liquid-input w-full py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:text-slate-100"
            />
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="liquid-drop-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            {t(lang, 'createProductionOrder')}
          </button>
        )}
      </div>

      {bannerError && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-2.5 text-xs text-rose-700 shadow-sm dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError('')} aria-label="Dismiss error" className="text-rose-600 hover:text-rose-800 dark:text-rose-300 dark:hover:text-rose-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Orders Table */}
      <div className="liquid-table-wrap overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="liquid-thead text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Order No.</th>
                <th className="px-4 py-3 font-semibold">Product &amp; BOM</th>
                <th className="px-4 py-3 font-semibold">Schedule</th>
                <th className="px-4 py-3 font-semibold">Supervisor &amp; Team</th>
                <th className="px-4 py-3 font-semibold">Warehouses</th>
                <th className="px-4 py-3 text-right font-semibold">Planned</th>
                <th className="px-4 py-3 text-right font-semibold">Produced / Waste</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
              {filteredOrders.map((order) => (
                <tr key={order.id} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                  <td className="px-4 py-3 font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {order.orderNumber}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{order.productName}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">BOM {order.bomVersion}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-num text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <div>Start: {formatDateDDMMYYYY(order.startDate)}</div>
                    <div>Due: {formatDateDDMMYYYY(order.expectedCompletionDate)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800 dark:text-slate-100">{order.supervisor}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{order.assignedWorkers}</div>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300">
                    <div>RM: {order.rawMaterialWarehouse}</div>
                    <div>FG: {order.productionWarehouse}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                    {formatNumber(order.plannedQty, 0)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatNumber(order.actualProducedQty, 0)}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-amber-700 dark:text-amber-400">{formatNumber(order.wastageQty, 0)}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <OrderStatusText status={order.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => runOrderTriage(order)}
                        aria-label={`AI Triage ${order.orderNumber}`}
                        title={t(lang, 'aiTriage')}
                        className="liquid-drop-icon p-1.5 text-blue-700 hover:text-blue-800 dark:text-sky-400 dark:hover:text-sky-300"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setJobCardOrder(order)}
                        aria-label={`View job card ${order.orderNumber}`}
                        className="liquid-drop-glass inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        <FileText className="h-3 w-3" /> Job Card
                      </button>
                      {order.status === 'Planned' && canManage && onUpdateOrder && (
                        <button
                          type="button"
                          onClick={() => openEditModal(order)}
                          aria-label={`Edit ${order.orderNumber}`}
                          className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {order.status === 'Planned' && canManage && (
                        <button
                          type="button"
                          onClick={() => handleStartClick(order.id)}
                          className="liquid-drop-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          <Play className="h-3 w-3" /> Start
                        </button>
                      )}
                      {(order.status === 'In Progress' || order.status === 'Planned') && canManage && (
                        <button
                          type="button"
                          onClick={() => openFinishModal(order)}
                          className="liquid-drop-emerald inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Finish
                        </button>
                      )}
                      {order.status === 'Planned' && canManage && (
                        <button
                          type="button"
                          onClick={() => onCancelOrder(order.id)}
                          className="liquid-drop-glass px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(order)}
                          aria-label={`Delete ${order.orderNumber}`}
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

      {/* Create / Edit Production Order Modal */}
      {canManage && createOpen && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="po-create-title">
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="po-create-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingOrder ? `Edit Production Order (${editingOrder.orderNumber})` : t(lang, 'createProductionOrder')}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close create order modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="po-product" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Finished Product *</label>
                  <select
                    id="po-product"
                    value={productId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setProductId(pid);
                      const firstBom = boms.find((b) => b.productId === pid);
                      if (firstBom) setBomId(firstBom.id);
                    }}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="po-bom" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Bill of Materials (BOM) *</label>
                  <select
                    id="po-bom"
                    value={selectedBom?.id || ''}
                    onChange={(e) => setBomId(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {(productBoms.length > 0 ? productBoms : boms).map((b) => (
                      <option key={b.id} value={b.id}>{b.bomCode} ({b.version}) · {b.status}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="po-qty" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Planned Production Qty *</label>
                  <input
                    id="po-qty"
                    type="number"
                    min="1"
                    value={plannedQty}
                    onChange={(e) => setPlannedQty(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="po-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Order Date</label>
                  <input
                    id="po-date"
                    type="date"
                    value={productionDate}
                    onChange={(e) => setProductionDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="po-start" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Start Date</label>
                  <input
                    id="po-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="po-due" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Expected Completion</label>
                  <input
                    id="po-due"
                    type="date"
                    value={expectedCompletionDate}
                    onChange={(e) => setExpectedCompletionDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="po-supervisor" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Production Supervisor *</label>
                  <input
                    id="po-supervisor"
                    type="text"
                    value={supervisor}
                    onChange={(e) => setSupervisor(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="po-workers" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Assigned Workers</label>
                  <input
                    id="po-workers"
                    type="text"
                    value={assignedWorkers}
                    onChange={(e) => setAssignedWorkers(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="po-rm-wh" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Raw Material Warehouse</label>
                  <select
                    id="po-rm-wh"
                    value={rawMaterialWarehouse}
                    onChange={(e) => setRawMaterialWarehouse(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {warehouses.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="po-fg-wh" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Production Warehouse (Finished Goods)</label>
                  <select
                    id="po-fg-wh"
                    value={productionWarehouse}
                    onChange={(e) => setProductionWarehouse(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {warehouses.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
              </div>

              {previewRequirements && (
                <div className="liquid-glass-subsurface p-3 text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">Material Availability Check</div>
                  <div className="mt-2 space-y-1">
                    {previewRequirements.lines.map((l) => (
                      <div key={l.rawMaterialId} className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">{l.rawMaterialName}</span>
                        <span className={`font-mono-num ${l.isShortage ? 'font-semibold text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}>
                          Need {formatNumber(l.totalRequiredQty, 2)} {l.unit} (Avail: {formatNumber(l.availableStock, 2)})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="po-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Production Notes / Shift Instructions</label>
                <textarea
                  id="po-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Line assignment, priority dispatch notes, or quality target..."
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-4 py-2 text-xs font-medium text-white"
                >
                  {editingOrder ? 'Save Changes' : 'Create Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Job Card & Material Issue Slip Modal */}
      {jobCardOrder && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="po-jobcard-title">
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <div>
                <h3 id="po-jobcard-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Production Job Card · {jobCardOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {jobCardOrder.productName} · BOM {jobCardOrder.bomVersion} · Status: {jobCardOrder.status}
                </p>
              </div>
              <button type="button" onClick={() => setJobCardOrder(null)} aria-label="Close job card" className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="liquid-glass-subsurface mt-4 grid grid-cols-2 gap-3 p-3 text-xs text-slate-800 dark:text-slate-200 sm:grid-cols-3">
              <div><span className="text-slate-500 dark:text-slate-400">Order Date:</span> <strong className="font-mono-num">{formatDateDDMMYYYY(jobCardOrder.productionDate)}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Start Date:</span> <strong className="font-mono-num">{formatDateDDMMYYYY(jobCardOrder.startDate)}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Due Date:</span> <strong className="font-mono-num">{formatDateDDMMYYYY(jobCardOrder.expectedCompletionDate)}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Supervisor:</span> <strong>{jobCardOrder.supervisor}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Team:</span> <strong>{jobCardOrder.assignedWorkers}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Planned Qty:</span> <strong className="font-mono-num">{formatNumber(jobCardOrder.plannedQty, 0)}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">RM Source:</span> <strong>{jobCardOrder.rawMaterialWarehouse}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">FG Target:</span> <strong>{jobCardOrder.productionWarehouse}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Produced / Waste:</span> <strong className="font-mono-num">{jobCardOrder.actualProducedQty} / {jobCardOrder.wastageQty}</strong></div>
            </div>

            {jobCardOrder.notes && (
              <div className="liquid-glass-subsurface mt-3 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
                <strong>Notes:</strong> {jobCardOrder.notes}
              </div>
            )}

            {jobCardRequirements && (
              <div className="mt-4">
                <div className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-100">Material Issue Slip (BOM Breakdown)</div>
                <div className="liquid-table-wrap overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="liquid-thead text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Code</th>
                        <th className="px-3 py-2 font-semibold">Material</th>
                        <th className="px-3 py-2 text-right font-semibold">Base Qty</th>
                        <th className="px-3 py-2 text-right font-semibold">Wastage</th>
                        <th className="px-3 py-2 text-right font-semibold">Total Req.</th>
                        <th className="px-3 py-2 text-right font-semibold">Est. Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
                      {jobCardRequirements.lines.map((line) => (
                        <tr key={line.rawMaterialId}>
                          <td className="px-3 py-2 font-mono-num text-slate-600 dark:text-slate-300">{line.rawMaterialCode}</td>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{line.rawMaterialName}</td>
                          <td className="px-3 py-2 text-right font-mono-num text-slate-700 dark:text-slate-200">{formatNumber(line.baseRequiredQty, 2)} {line.unit}</td>
                          <td className="px-3 py-2 text-right font-mono-num text-slate-500 dark:text-slate-400">{formatNumber(line.wastageQty, 2)}</td>
                          <td className="px-3 py-2 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">{formatNumber(line.totalRequiredQty, 2)} {line.unit}</td>
                          <td className="px-3 py-2 text-right font-mono-num text-slate-800 dark:text-slate-100">{formatBDT(line.lineCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-2 text-right font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Estimated Batch Cost (incl. Overhead): {formatBDT(jobCardRequirements.totalBatchCost)}
                </div>
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
              <button
                type="button"
                onClick={() => setJobCardOrder(null)}
                className="liquid-drop-glass px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const rows = (jobCardRequirements?.lines || []).map((l) => [
                    l.rawMaterialCode,
                    l.rawMaterialName,
                    `${formatNumber(l.baseRequiredQty, 2)} ${l.unit}`,
                    formatNumber(l.wastageQty, 2),
                    `${formatNumber(l.totalRequiredQty, 2)} ${l.unit}`,
                    formatNumber(l.lineCost, 2),
                  ]);
                  exportTableToPDF(
                    `Production Job Card - ${jobCardOrder.orderNumber}`,
                    `${jobCardOrder.productName} | Planned: ${jobCardOrder.plannedQty} | Supervisor: ${jobCardOrder.supervisor}`,
                    ['Code', 'Raw Material', 'Base Qty', 'Wastage', 'Total Required', 'Est. Cost (BDT)'],
                    rows,
                    `${jobCardOrder.orderNumber}_Job_Card.pdf`
                  );
                }}
                className="liquid-drop-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white"
              >
                <FileText className="h-3.5 w-3.5" /> Export Job Card PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Production Modal */}
      {canManage && finishOrder && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="po-finish-title">
          <div className="liquid-glass-modal liquid-modal-enter w-full max-w-md p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="po-finish-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Finish Production · {finishOrder.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setFinishOrder(null)}
                aria-label="Close finish modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleFinishSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Completing this order will add the actual produced units of <strong>{finishOrder.productName}</strong> to <strong>{finishOrder.productionWarehouse}</strong>.
              </p>
              <div>
                <label htmlFor="fin-actual" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Actual Good Units Produced *</label>
                <input
                  id="fin-actual"
                  type="number"
                  min="1"
                  value={actualProduced}
                  onChange={(e) => setActualProduced(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                />
              </div>
              <div>
                <label htmlFor="fin-waste" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Wastage / Rejection Qty</label>
                <input
                  id="fin-waste"
                  type="number"
                  min="0"
                  value={wastageQty}
                  onChange={(e) => setWastageQty(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                />
              </div>
              <div>
                <label htmlFor="fin-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Completion Date</label>
                <input
                  id="fin-date"
                  type="date"
                  value={completedDate}
                  onChange={(e) => setCompletedDate(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setFinishOrder(null)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="liquid-drop-emerald px-4 py-2 text-xs font-medium text-white"
                >
                  Complete &amp; Receive Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Production Order"
        message={`Delete production order "${deleteTarget?.orderNumber}"?`}
        confirmLabel="Delete Order"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteOrder(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />

      {triageTargetOrder && (
        <div
          className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="po-triage-title"
        >
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-md overflow-y-auto p-5">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-700 dark:text-sky-400" />
                <h3 id="po-triage-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  AI Production Triage · {triageTargetOrder.orderNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTriageTargetOrder(null)}
                aria-label="Close AI production triage"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              {triageLoading && (
                <div className="liquid-glass-subsurface p-4 text-center text-slate-600 dark:text-slate-300">
                  Analyzing BOM shortage, planned quantity, and floor risk...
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
                        Supervisor Release Gate
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className={`font-semibold ${triageResult.approvalRequired.recommended ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {triageResult.approvalRequired.recommended ? 'Review Before Starting' : 'Ready for Floor Execution'}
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
                        Routing Recommendation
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
                        <span>Execution Risk Score</span>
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
                  onClick={() => setTriageTargetOrder(null)}
                  className="liquid-drop-glass px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const OrderStatusText: React.FC<{ status: ProductionStatus }> = ({ status }) => {
  if (status === 'Completed') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" /> Completed
      </span>
    );
  }
  if (status === 'In Progress') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-sky-400">
        <Play className="h-3.5 w-3.5" /> In Progress
      </span>
    );
  }
  if (status === 'Planned') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
        <Clock className="h-3.5 w-3.5" /> Planned
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-medium text-slate-500 dark:text-slate-400">
      <XCircle className="h-3.5 w-3.5" /> Cancelled
    </span>
  );
};
