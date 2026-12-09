import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Copy,
  Edit2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BillOfMaterials,
  BOMItem,
  BOMStatus,
  Language,
  Product,
  RawMaterial,
  UserRole,
} from '../types/erp';
import {
  calculateMaterialRequirements,
  canPerformRoleAction,
  computeBOMTotals,
  formatBDT,
  formatDateDDMMYYYY,
  formatNumber,
  generateNextCode,
  getTodayISO,
} from '../utils/erpCalculations';
import { t } from '../utils/i18n';
import { ConfirmDialog } from './ConfirmDialog';

interface BOMManagerProps {
  boms: BillOfMaterials[];
  products: Product[];
  rawMaterials: RawMaterial[];
  lang: Language;
  role: UserRole;
  onAdd: (bom: BillOfMaterials) => void;
  onUpdate: (bom: BillOfMaterials) => void;
  onDelete: (id: string) => void;
  onSyncCostToProduct?: (productId: string, unitCost: number) => void;
}

export const BOMManager: React.FC<BOMManagerProps> = ({
  boms,
  products,
  rawMaterials,
  lang,
  role,
  onAdd,
  onUpdate,
  onDelete,
  onSyncCostToProduct,
}) => {
  const [selectedBomId, setSelectedBomId] = useState<string>(boms[0]?.id || '');
  const [calcQty, setCalcQty] = useState<string>('500');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BillOfMaterials | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BillOfMaterials | null>(null);
  const [formError, setFormError] = useState('');
  const [syncedNotice, setSyncedNotice] = useState('');

  // Form states
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [version, setVersion] = useState('v1.0');
  const [effectiveDate, setEffectiveDate] = useState(getTodayISO());
  const [bomStatus, setBomStatus] = useState<BOMStatus>('Pending Approval');
  const [overheadCostPerUnit, setOverheadCostPerUnit] = useState('50');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<BOMItem[]>([]);

  const canEdit = canPerformRoleAction(role, 'edit_inventory') || canPerformRoleAction(role, 'manage_production');
  const canApprove = canPerformRoleAction(role, 'approve_bom');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const activeBom = useMemo(
    () => boms.find((b) => b.id === selectedBomId) || boms[0] || null,
    [boms, selectedBomId]
  );

  const requirementCalc = useMemo(() => {
    if (!activeBom) return null;
    const qty = Math.max(0, parseFloat(calcQty) || 0);
    return calculateMaterialRequirements(activeBom, qty, rawMaterials);
  }, [activeBom, calcQty, rawMaterials]);

  const formSummary = useMemo(
    () => computeBOMTotals(items, parseFloat(overheadCostPerUnit) || 0),
    [items, overheadCostPerUnit]
  );

  const openCreateModal = () => {
    if (!canEdit) return;
    setEditing(null);
    setFormError('');
    setProductId(products[0]?.id || '');
    setVersion('v1.0');
    setEffectiveDate(getTodayISO());
    setBomStatus('Pending Approval');
    setOverheadCostPerUnit('50');
    setNotes('');
    const firstRm = rawMaterials[0];
    setItems(
      firstRm
        ? [
            {
              id: `bi-${Date.now()}`,
              rawMaterialId: firstRm.id,
              rawMaterialCode: firstRm.code,
              rawMaterialName: firstRm.name,
              requiredQty: 1,
              unit: firstRm.unit,
              unitCost: firstRm.averageCost,
              wastagePercent: 2,
            },
          ]
        : []
    );
    setModalOpen(true);
  };

  const openEditModal = (bom: BillOfMaterials) => {
    if (!canEdit) return;
    setEditing(bom);
    setFormError('');
    setProductId(bom.productId);
    setVersion(bom.version);
    setEffectiveDate(bom.effectiveDate);
    setBomStatus(bom.status);
    setOverheadCostPerUnit(String(bom.overheadCostPerUnit));
    setNotes(bom.notes);
    setItems(bom.items.map((i) => ({ ...i })));
    setModalOpen(true);
  };

  const handleDuplicate = (bom: BillOfMaterials) => {
    if (!canEdit) return;
    const verMatch = bom.version.match(/^v(\d+)\.(\d+)$/);
    const nextVersion = verMatch ? `v${verMatch[1]}.${parseInt(verMatch[2], 10) + 1}` : `${bom.version}-copy`;
    const duplicated: BillOfMaterials = {
      ...bom,
      id: `bom-${Date.now()}`,
      bomCode: generateNextCode('BOM-', boms.map((b) => b.bomCode)),
      version: nextVersion,
      status: 'Draft',
      approvedBy: undefined,
      effectiveDate: new Date().toISOString().split('T')[0],
      items: bom.items.map((i, idx) => ({ ...i, id: `bi-${Date.now()}-${idx}` })),
    };
    onAdd(duplicated);
    setSelectedBomId(duplicated.id);
  };

  const handleApprove = (bom: BillOfMaterials) => {
    if (!canApprove) return;
    onUpdate({
      ...bom,
      status: 'Approved',
      approvedBy: `${role} (${new Date().toISOString().split('T')[0]})`,
    });
  };

  const addIngredientRow = () => {
    const firstRm = rawMaterials[0];
    if (!firstRm) return;
    setItems((prev) => [
      ...prev,
      {
        id: `bi-${Date.now()}-${prev.length}`,
        rawMaterialId: firstRm.id,
        rawMaterialCode: firstRm.code,
        rawMaterialName: firstRm.name,
        requiredQty: 1,
        unit: firstRm.unit,
        unitCost: firstRm.averageCost,
        wastagePercent: 2,
      },
    ]);
  };

  const updateIngredientRow = (index: number, patch: Partial<BOMItem>) => {
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (patch.rawMaterialId) {
          const rm = rawMaterials.find((r) => r.id === patch.rawMaterialId);
          if (rm) {
            return {
              ...row,
              rawMaterialId: rm.id,
              rawMaterialCode: rm.code,
              rawMaterialName: rm.name,
              unit: rm.unit,
              unitCost: rm.averageCost,
            };
          }
        }
        return { ...row, ...patch };
      })
    );
  };

  const removeIngredientRow = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const product = products.find((p) => p.id === productId);
    if (!product) {
      setFormError('Please select a finished product.');
      return;
    }
    if (items.length === 0) {
      setFormError('Add at least one raw material to the BOM.');
      return;
    }
    for (const item of items) {
      if (!Number.isFinite(item.requiredQty) || item.requiredQty <= 0) {
        setFormError(`Required quantity for ${item.rawMaterialName} must be greater than zero.`);
        return;
      }
    }

    const resolvedStatus: BOMStatus =
      bomStatus === 'Approved' && !canApprove ? 'Pending Approval' : bomStatus;

    const record: BillOfMaterials = {
      id: editing ? editing.id : `bom-${Date.now()}`,
      bomCode: editing ? editing.bomCode : generateNextCode('BOM-', boms.map((b) => b.bomCode)),
      productId: product.id,
      productCode: product.code,
      productName: product.name,
      version: version.trim() || 'v1.0',
      effectiveDate,
      status: resolvedStatus,
      approvedBy:
        resolvedStatus === 'Approved'
          ? editing?.approvedBy || `${role} (${getTodayISO()})`
          : undefined,
      overheadCostPerUnit: Math.max(0, parseFloat(overheadCostPerUnit) || 0),
      items,
      notes: notes.trim(),
    };

    if (editing) {
      onUpdate(record);
    } else {
      onAdd(record);
      setSelectedBomId(record.id);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="liquid-glass-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Bill of Materials (BOM) Engineering</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Define raw material recipes, wastage factors, version approvals, and batch requirements.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="liquid-drop-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            {t(lang, 'createBOM')}
          </button>
        )}
      </div>

      {/* BOM Registry Table */}
      <div className="liquid-table-wrap overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="liquid-thead text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">BOM Code</th>
                <th className="px-4 py-3 font-semibold">Finished Product</th>
                <th className="px-4 py-3 font-semibold">Version</th>
                <th className="px-4 py-3 font-semibold">Effective Date</th>
                <th className="px-4 py-3 text-right font-semibold">Ingredients</th>
                <th className="px-4 py-3 text-right font-semibold">Material + Wastage</th>
                <th className="px-4 py-3 text-right font-semibold">Est. Unit Cost</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                {(canEdit || canApprove || canDelete) && <th className="px-4 py-3 text-right font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
              {boms.map((bom) => {
                const totals = computeBOMTotals(bom.items, bom.overheadCostPerUnit);
                const isSelected = activeBom?.id === bom.id;
                return (
                  <tr
                    key={bom.id}
                    className={`transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45 ${isSelected ? 'bg-sky-50/80 dark:bg-sky-900/35' : ''}`}
                  >
                    <td className="px-4 py-3 font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedBomId(bom.id)}
                        className="text-blue-700 hover:underline dark:text-sky-400"
                      >
                        {bom.bomCode}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{bom.productName}</div>
                      <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">{bom.productCode}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-700 dark:text-slate-200">{bom.version}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600 dark:text-slate-300">
                      {formatDateDDMMYYYY(bom.effectiveDate)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {bom.items.length}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {formatBDT(totals.totalMaterialWithWastage)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatBDT(totals.estimatedUnitProductionCost)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <BOMStatusLabel status={bom.status} />
                    </td>
                    {(canEdit || canApprove || canDelete) && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {bom.status !== 'Approved' && canApprove && (
                            <button
                              type="button"
                              onClick={() => handleApprove(bom)}
                              className="liquid-drop-emerald px-2 py-1 text-[11px] font-medium text-white"
                            >
                              Approve
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDuplicate(bom)}
                              aria-label={`Duplicate ${bom.bomCode}`}
                              title="Duplicate as next version"
                              className="liquid-drop-icon p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(bom)}
                              aria-label={`Edit ${bom.bomCode}`}
                              className="liquid-drop-icon p-1.5 text-slate-500 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-400"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(bom)}
                              aria-label={`Delete ${bom.bomCode}`}
                              className="liquid-drop-icon p-1.5 text-slate-500 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Batch Material Requirement Calculator */}
      {activeBom && requirementCalc && (
        <section aria-label="Material Requirement Calculator" className="liquid-glass-card p-5">
          <div className="flex flex-col gap-3 border-b border-white/60 pb-4 dark:border-slate-700/70 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-blue-700 dark:text-sky-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Batch Material Requirement Calculator · {activeBom.bomCode} ({activeBom.productName})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Automatically computes raw material needs with expected wastage &amp; stock availability.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="bom-calc-qty" className="text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                Planned Production Qty:
              </label>
              <input
                id="bom-calc-qty"
                type="number"
                min="1"
                value={calcQty}
                onChange={(e) => setCalcQty(e.target.value)}
                className="liquid-input w-28 px-3 py-1.5 font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="liquid-thead text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-semibold">Raw Material</th>
                  <th className="px-3 py-2 text-right font-semibold">Base Qty</th>
                  <th className="px-3 py-2 text-right font-semibold">Wastage Qty</th>
                  <th className="px-3 py-2 text-right font-semibold">Total Required</th>
                  <th className="px-3 py-2 text-right font-semibold">In Stock</th>
                  <th className="px-3 py-2 text-right font-semibold">Shortage</th>
                  <th className="px-3 py-2 text-right font-semibold">Batch Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
                {requirementCalc.lines.map((line) => (
                  <tr key={line.rawMaterialId} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                    <td className="px-3 py-2.5">
                      <span className="font-mono-num text-slate-500 dark:text-slate-400">{line.rawMaterialCode}</span> ·{' '}
                      <span className="font-medium text-slate-900 dark:text-slate-100">{line.rawMaterialName}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {formatNumber(line.baseRequiredQty, 2)} {line.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-500 dark:text-slate-400">
                      {formatNumber(line.wastageQty, 2)} {line.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatNumber(line.totalRequiredQty, 2)} {line.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {formatNumber(line.availableStock, 2)} {line.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num">
                      {line.isShortage ? (
                        <span className="font-semibold text-rose-600 dark:text-rose-400">
                          Short {formatNumber(line.shortageQty, 2)} {line.unit}
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400">Available</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-medium text-slate-900 dark:text-slate-100">
                      {formatBDT(line.lineCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-white/60 pt-3 text-xs dark:border-slate-700/70">
            <div className="text-slate-600 dark:text-slate-300">
              {requirementCalc.hasAnyShortage ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Material shortage detected for this batch size. Raise a Purchase Order before starting production.
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  All raw materials are in sufficient stock for {calcQty} units.
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {onSyncCostToProduct && canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const totals = computeBOMTotals(activeBom.items, activeBom.overheadCostPerUnit);
                    onSyncCostToProduct(activeBom.productId, totals.estimatedUnitProductionCost);
                    setSyncedNotice(
                      `Updated ${activeBom.productName} production cost to ${formatBDT(totals.estimatedUnitProductionCost)}`
                    );
                    setTimeout(() => setSyncedNotice(''), 3500);
                  }}
                  className="liquid-drop-glass px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Sync Unit Cost to Product Master
                </button>
              )}
              <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100">
                Total Estimated Batch Cost: {formatBDT(requirementCalc.totalBatchCost)}
              </div>
            </div>
          </div>
          {syncedNotice && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-800 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200">
              {syncedNotice}
            </div>
          )}
        </section>
      )}

      {/* Create / Edit BOM Modal */}
      {canEdit && modalOpen && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="bom-modal-title">
          <div className="liquid-glass-modal liquid-modal-enter max-h-[92vh] w-full max-w-3xl overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="bom-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editing ? `Edit BOM (${editing.bomCode})` : t(lang, 'createBOM')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close BOM modal"
                className="liquid-drop-icon p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-700 shadow-sm dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="bom-product" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Finished Product *</label>
                  <select
                    id="bom-product"
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="bom-version" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Version</label>
                  <input
                    id="bom-version"
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="bom-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Effective Date</label>
                  <input
                    id="bom-date"
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Raw Materials Rows */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Raw Material Formula (Per 1 Unit)</span>
                  <button
                    type="button"
                    onClick={addIngredientRow}
                    className="liquid-drop-glass px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Plus className="h-3 w-3 inline mr-1" /> Add Material
                  </button>
                </div>

                <div className="liquid-glass-subsurface space-y-3 p-3">
                  {items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-2 items-center gap-2 border-b border-sky-900/10 pb-3 last:border-b-0 last:pb-0 dark:border-slate-700/60 sm:grid-cols-12 sm:border-b-0 sm:pb-0"
                    >
                      <div className="col-span-2 sm:col-span-4">
                        <span className="mb-0.5 block text-[10px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">Raw Material</span>
                        <select
                          aria-label={`Select raw material row ${idx + 1}`}
                          value={item.rawMaterialId}
                          onChange={(e) => updateIngredientRow(idx, { rawMaterialId: e.target.value })}
                          className="liquid-input w-full px-2 py-1.5 text-xs"
                        >
                          {rawMaterials.map((rm) => (
                            <option key={rm.id} value={rm.id}>{rm.code} · {rm.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-1 sm:col-span-2">
                        <span className="mb-0.5 block text-[10px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">Qty</span>
                        <input
                          type="number"
                          step="0.001"
                          aria-label={`Required qty row ${idx + 1}`}
                          value={item.requiredQty}
                          onChange={(e) => updateIngredientRow(idx, { requiredQty: parseFloat(e.target.value) || 0 })}
                          placeholder="Qty"
                          className="liquid-input w-full px-2 py-1.5 font-mono-num text-xs"
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-2">
                        <span className="mb-0.5 block text-[10px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">Unit</span>
                        <input
                          type="text"
                          aria-label={`Unit row ${idx + 1}`}
                          value={item.unit}
                          onChange={(e) => updateIngredientRow(idx, { unit: e.target.value })}
                          className="liquid-input w-full px-2 py-1.5 text-xs"
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-2">
                        <span className="mb-0.5 block text-[10px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">Unit Cost (BDT)</span>
                        <input
                          type="number"
                          step="0.01"
                          aria-label={`Unit cost row ${idx + 1}`}
                          value={item.unitCost}
                          onChange={(e) => updateIngredientRow(idx, { unitCost: parseFloat(e.target.value) || 0 })}
                          placeholder="Cost"
                          className="liquid-input w-full px-2 py-1.5 font-mono-num text-xs"
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-1">
                        <span className="mb-0.5 block text-[10px] font-medium text-slate-500 dark:text-slate-400 sm:hidden">Waste %</span>
                        <input
                          type="number"
                          step="0.1"
                          aria-label={`Wastage percent row ${idx + 1}`}
                          value={item.wastagePercent}
                          onChange={(e) => updateIngredientRow(idx, { wastagePercent: parseFloat(e.target.value) || 0 })}
                          placeholder="%"
                          title="Wastage %"
                          className="liquid-input w-full px-1.5 py-1.5 font-mono-num text-xs"
                        />
                      </div>
                      <div className="col-span-2 text-right sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => removeIngredientRow(idx)}
                          aria-label={`Remove material row ${idx + 1}`}
                          className="liquid-drop-icon p-1.5 text-slate-400 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="bom-overhead" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    Overhead &amp; Labor Cost / Unit (BDT)
                  </label>
                  <input
                    id="bom-overhead"
                    type="number"
                    step="0.01"
                    value={overheadCostPerUnit}
                    onChange={(e) => setOverheadCostPerUnit(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="bom-status" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    BOM Status
                  </label>
                  <select
                    id="bom-status"
                    value={bomStatus}
                    onChange={(e) => setBomStatus(e.target.value as BOMStatus)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Pending Approval">Pending Approval</option>
                    {canApprove && <option value="Approved">Approved</option>}
                    <option value="Archived">Archived</option>
                  </select>
                </div>
                <div className="liquid-glass-subsurface p-3 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Raw Material Cost:</span>
                    <span className="font-mono-num">{formatBDT(formSummary.materialCostPerUnit)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Expected Wastage Cost:</span>
                    <span className="font-mono-num">{formatBDT(formSummary.wastageCostPerUnit)}</span>
                  </div>
                  <div className="mt-1 flex justify-between border-t border-sky-900/10 pt-1 font-semibold text-slate-900 dark:border-slate-700/70 dark:text-slate-100">
                    <span>Estimated Unit Cost:</span>
                    <span className="font-mono-num">{formatBDT(formSummary.estimatedUnitProductionCost)}</span>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="bom-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Engineering Notes / Mixing Instructions
                </label>
                <textarea
                  id="bom-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Extrusion barrel temperature, line speed, or QC tolerances..."
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="liquid-drop-glass px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-4 py-2 text-xs font-medium text-white"
                >
                  {t(lang, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete BOM"
        message={`Remove BOM "${deleteTarget?.bomCode}" (${deleteTarget?.productName})?`}
        confirmLabel="Delete BOM"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDelete(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};

const BOMStatusLabel: React.FC<{ status: BOMStatus }> = ({ status }) => {
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" /> Approved
      </span>
    );
  }
  if (status === 'Pending Approval') {
    return <span className="font-medium text-amber-700 dark:text-amber-400">Pending Approval</span>;
  }
  if (status === 'Draft') {
    return <span className="font-medium text-slate-600 dark:text-slate-300">Draft</span>;
  }
  return <span className="font-medium text-slate-400 dark:text-slate-500">Archived</span>;
};
