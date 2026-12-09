import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BillOfMaterials, Language, MaterialStatus, RawMaterial, UserRole } from '../types/erp';
import {
  canPerformRoleAction,
  computeMaterialStatus,
  formatBDT,
  formatNumber,
  generateNextCode,
} from '../utils/erpCalculations';
import { MAIN_WAREHOUSE_NAME } from '../data/seedData';
import { t } from '../utils/i18n';
import { exportRowsToExcel, exportTableToPDF } from '../services/exportService';
import { ConfirmDialog } from './ConfirmDialog';

interface RawMaterialManagerProps {
  materials: RawMaterial[];
  boms?: BillOfMaterials[];
  categories: string[];
  warehouses: string[];
  lang: Language;
  role: UserRole;
  onAdd: (material: RawMaterial) => void;
  onUpdate: (material: RawMaterial) => void;
  onDelete: (id: string) => void;
  onAddCategory?: (category: string) => void;
}

const STANDARD_UNITS = [
  'KG',
  'Gram',
  'Liter',
  'Meter',
  'Feet',
  'Square Feet',
  'Cubic Feet',
  'PCS',
  'Box',
  'Roll',
  'Bundle',
  'Other',
];

export const RawMaterialManager: React.FC<RawMaterialManagerProps> = ({
  materials,
  boms = [],
  categories,
  warehouses,
  lang,
  role,
  onAdd,
  onUpdate,
  onDelete,
  onAddCategory,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editing, setEditing] = useState<RawMaterial | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RawMaterial | null>(null);
  const [formError, setFormError] = useState('');

  // Form states
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(categories[0] || 'Polymers & Resins');
  const [description, setDescription] = useState('');
  const [unitSelect, setUnitSelect] = useState('KG');
  const [customUnit, setCustomUnit] = useState('');
  const [minStock, setMinStock] = useState('100');
  const [maxStock, setMaxStock] = useState('5000');
  const [reorderLevel, setReorderLevel] = useState('250');
  const [purchasePrice, setPurchasePrice] = useState('100');
  const [averageCost, setAverageCost] = useState('100');
  const [supplierName, setSupplierName] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [warehouse, setWarehouse] = useState(warehouses[0] || MAIN_WAREHOUSE_NAME);
  const [openingStock, setOpeningStock] = useState('0');
  const [currentStock, setCurrentStock] = useState('0');
  const [statusOverride, setStatusOverride] = useState<MaterialStatus>('Active');
  const [imageUrl, setImageUrl] = useState('');

  const usedInMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const bom of boms) {
      if (bom.status === 'Archived') continue;
      for (const item of bom.items) {
        const list = map.get(item.rawMaterialId) || [];
        if (!list.includes(bom.productName)) {
          map.set(item.rawMaterialId, [...list, bom.productName]);
        }
      }
    }
    return map;
  }, [boms]);

  const canEdit = canPerformRoleAction(role, 'edit_inventory');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (categoryFilter !== 'ALL' && m.category !== categoryFilter) return false;
      if (warehouseFilter !== 'ALL' && m.warehouse !== warehouseFilter) return false;
      if (!q) return true;
      return (
        m.code.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.supplierName.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [materials, search, categoryFilter, warehouseFilter]);

  const totalValuation = useMemo(
    () => filtered.reduce((acc, rm) => acc + rm.currentStock * rm.averageCost, 0),
    [filtered]
  );

  const openCreateModal = () => {
    if (!canEdit) return;
    setEditing(null);
    setFormError('');
    setCode(generateNextCode('RM-', materials.map((m) => m.code)));
    setName('');
    setCategory(categories[0] || 'Polymers & Resins');
    setDescription('');
    setUnitSelect('KG');
    setCustomUnit('');
    setMinStock('100');
    setMaxStock('5000');
    setReorderLevel('250');
    setPurchasePrice('');
    setAverageCost('');
    setSupplierName('');
    setSupplierContact('');
    setWarehouse(warehouses[0] || MAIN_WAREHOUSE_NAME);
    setOpeningStock('0');
    setCurrentStock('0');
    setStatusOverride('Active');
    setImageUrl('');
    setModalOpen(true);
  };

  const openEditModal = (rm: RawMaterial) => {
    if (!canEdit) return;
    setEditing(rm);
    setFormError('');
    setCode(rm.code);
    setName(rm.name);
    setCategory(rm.category);
    setDescription(rm.description);
    if (STANDARD_UNITS.includes(rm.unit) && rm.unit !== 'Other') {
      setUnitSelect(rm.unit);
      setCustomUnit('');
    } else {
      setUnitSelect('Other');
      setCustomUnit(rm.unit);
    }
    setMinStock(String(rm.minStock));
    setMaxStock(String(rm.maxStock));
    setReorderLevel(String(rm.reorderLevel));
    setPurchasePrice(String(rm.purchasePrice));
    setAverageCost(String(rm.averageCost));
    setSupplierName(rm.supplierName);
    setSupplierContact(rm.supplierContact);
    setWarehouse(rm.warehouse);
    setOpeningStock(String(rm.openingStock));
    setCurrentStock(String(rm.currentStock));
    setStatusOverride(rm.status);
    setImageUrl(rm.imageUrl || '');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedUnit = unitSelect === 'Other' ? customUnit.trim() : unitSelect;
    if (!name.trim()) {
      setFormError('Material name is required.');
      return;
    }
    if (!resolvedUnit) {
      setFormError('Please specify a valid unit of measurement.');
      return;
    }
    const pPrice = parseFloat(purchasePrice);
    const avgCost = parseFloat(averageCost || purchasePrice);
    const curStock = parseFloat(currentStock);
    const minS = parseFloat(minStock) || 0;
    const maxS = parseFloat(maxStock) || 0;
    const reord = parseFloat(reorderLevel) || 0;
    const openS = parseFloat(openingStock) || 0;

    if (!Number.isFinite(pPrice) || pPrice < 0) {
      setFormError('Purchase price must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(curStock) || curStock < 0) {
      setFormError('Current stock must be a valid non-negative number.');
      return;
    }

    const nextStatus = computeMaterialStatus(
      curStock,
      reord,
      minS,
      statusOverride === 'Inactive' ? 'Inactive' : undefined
    );

    const record: RawMaterial = {
      id: editing ? editing.id : `rm-${Date.now()}`,
      code: code.trim() || (editing ? editing.code : generateNextCode('RM-', materials.map((m) => m.code))),
      name: name.trim(),
      category: category.trim() || 'General',
      description: description.trim(),
      unit: resolvedUnit,
      minStock: minS,
      maxStock: maxS,
      reorderLevel: reord,
      purchasePrice: pPrice,
      averageCost: Number.isFinite(avgCost) ? avgCost : pPrice,
      supplierName: supplierName.trim() || 'Direct Supplier',
      supplierContact: supplierContact.trim(),
      warehouse,
      openingStock: openS,
      currentStock: curStock,
      status: nextStatus,
      imageUrl: imageUrl.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };

    if (editing) {
      onUpdate(record);
    } else {
      onAdd(record);
    }
    setModalOpen(false);
  };

  const handleExportXLSX = () => {
    exportRowsToExcel(
      'Raw_Materials',
      filtered.map((rm) => ({
        Code: rm.code,
        Name: rm.name,
        Category: rm.category,
        Unit: rm.unit,
        Current_Stock: rm.currentStock,
        Reorder_Level: rm.reorderLevel,
        Purchase_Price_BDT: rm.purchasePrice,
        Average_Cost_BDT: rm.averageCost,
        Stock_Valuation_BDT: Number((rm.currentStock * rm.averageCost).toFixed(2)),
        Supplier: rm.supplierName,
        Warehouse: rm.warehouse,
        Status: rm.status,
      })),
      'Raw_Materials_Inventory.xlsx'
    );
  };

  const handleExportPDF = () => {
    exportTableToPDF(
      'Raw Material Inventory & Valuation',
      `Total Valuation: BDT ${formatNumber(totalValuation)}`,
      ['Code', 'Material Name', 'Unit', 'Stock', 'Reorder', 'Avg Cost (BDT)', 'Valuation (BDT)', 'Status'],
      filtered.map((rm) => [
        rm.code,
        rm.name,
        rm.unit,
        rm.currentStock,
        rm.reorderLevel,
        rm.averageCost,
        Number((rm.currentStock * rm.averageCost).toFixed(2)),
        rm.status,
      ]),
      'Raw_Materials_Report.pdf'
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="liquid-glass-card flex flex-col gap-3 p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full min-w-0 sm:min-w-[170px] sm:flex-1 sm:max-w-[230px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              aria-label="Search raw materials"
              className="liquid-input w-full py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:text-slate-100"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="liquid-input px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            aria-label="Filter by warehouse"
            className="liquid-input px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Warehouses</option>
            {warehouses.map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-2 text-xs text-slate-600 dark:text-slate-300">
            Valuation: <strong className="font-mono-num text-slate-900 dark:text-slate-100">{formatBDT(totalValuation)}</strong>
          </span>
          {canEdit && onAddCategory && (
            <button
              type="button"
              onClick={() => {
                setNewCategoryName('');
                setCatModalOpen(true);
              }}
              className="liquid-drop-glass inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Category
            </button>
          )}
          <button
            type="button"
            onClick={handleExportXLSX}
            className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            XLSX
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5 text-slate-700 dark:text-slate-200" />
            PDF
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreateModal}
              className="liquid-drop-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {t(lang, 'addRawMaterial')}
            </button>
          )}
        </div>
      </div>

      {/* Data Grid */}
      <div className="liquid-table-wrap overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No raw materials match the current filters.</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Clear your search or switch back to all categories.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="liquid-thead text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Code</th>
                  <th className="px-4 py-3 font-semibold">Material &amp; Supplier</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Warehouse</th>
                  <th className="px-4 py-3 text-right font-semibold">Current Stock</th>
                  <th className="px-4 py-3 text-right font-semibold">Reorder</th>
                  <th className="px-4 py-3 text-right font-semibold">Avg Cost</th>
                  <th className="px-4 py-3 text-right font-semibold">Valuation</th>
                  <th className="px-4 py-3 font-semibold">{t(lang, 'status')}</th>
                  {canEdit && <th className="px-4 py-3 text-right font-semibold">{t(lang, 'actions')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
                {filtered.map((rm) => {
                  const valuation = rm.currentStock * rm.averageCost;
                  return (
                    <tr key={rm.id} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                      <td className="px-4 py-3 font-mono-num font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {rm.code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/80 bg-white/70 shadow-sm dark:border-slate-700 dark:bg-slate-800/70">
                            {rm.imageUrl ? (
                              <img
                                src={rm.imageUrl}
                                alt={rm.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Layers className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{rm.name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rm.supplierName} {rm.supplierContact ? `· ${rm.supplierContact}` : ''}
                            </div>
                            {(usedInMap.get(rm.id)?.length || 0) > 0 && (
                              <div className="mt-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-400">
                                Makes: {usedInMap.get(rm.id)!.join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{rm.category}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{rm.warehouse}</td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatNumber(rm.currentStock, 2)} {rm.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatNumber(rm.reorderLevel, 0)} {rm.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {formatBDT(rm.averageCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatBDT(valuation)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusText status={rm.status} />
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(rm)}
                              aria-label={`Edit ${rm.name}`}
                              className="liquid-drop-icon p-1.5 text-slate-600 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-400"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(rm)}
                                aria-label={`Delete ${rm.name}`}
                                className="liquid-drop-icon p-1.5 text-slate-600 hover:text-rose-700 dark:text-slate-300 dark:hover:text-rose-400"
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
        )}
      </div>

      {/* Add / Edit Modal */}
      {canEdit && modalOpen && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="rm-modal-title">
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="rm-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editing ? `Edit Raw Material (${editing.code})` : t(lang, 'addRawMaterial')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="liquid-drop-icon p-1.5 text-slate-500 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-xs text-red-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="rm-name" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Material Name *</label>
                  <input
                    id="rm-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Polyethylene Wax PE-115"
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rm-code" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Material Code (Customizable)</label>
                  <input
                    id="rm-code"
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="RM-0001"
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rm-category" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Category *</label>
                  <select
                    id="rm-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rm-unit" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Unit of Measurement *</label>
                  <select
                    id="rm-unit"
                    value={unitSelect}
                    onChange={(e) => setUnitSelect(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {STANDARD_UNITS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rm-warehouse" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Warehouse Location</label>
                  <select
                    id="rm-warehouse"
                    value={warehouse}
                    onChange={(e) => setWarehouse(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {warehouses.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>

                {unitSelect === 'Other' && (
                  <div className="sm:col-span-2">
                    <label htmlFor="rm-custom-unit" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Custom Unit Name *</label>
                    <input
                      id="rm-custom-unit"
                      type="text"
                      value={customUnit}
                      onChange={(e) => setCustomUnit(e.target.value)}
                      placeholder="e.g., Drum / Metric Ton / Gallon"
                      className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="rm-purchase-price" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Purchase Price (BDT) *</label>
                  <input
                    id="rm-purchase-price"
                    type="number"
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rm-avg-cost" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Average Cost (BDT)</label>
                  <input
                    id="rm-avg-cost"
                    type="number"
                    step="0.01"
                    value={averageCost}
                    onChange={(e) => setAverageCost(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="rm-open-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Opening Stock</label>
                  <input
                    id="rm-open-stock"
                    type="number"
                    step="0.01"
                    value={openingStock}
                    onChange={(e) => setOpeningStock(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rm-curr-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Current Stock *</label>
                  <input
                    id="rm-curr-stock"
                    type="number"
                    step="0.01"
                    value={currentStock}
                    onChange={(e) => setCurrentStock(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="rm-min-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Min Stock Level</label>
                  <input
                    id="rm-min-stock"
                    type="number"
                    step="0.01"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rm-reorder" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Reorder Level</label>
                  <input
                    id="rm-reorder"
                    type="number"
                    step="0.01"
                    value={reorderLevel}
                    onChange={(e) => setReorderLevel(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="rm-max-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Max Stock Level</label>
                  <input
                    id="rm-max-stock"
                    type="number"
                    step="0.01"
                    value={maxStock}
                    onChange={(e) => setMaxStock(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rm-status" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Material Status</label>
                  <select
                    id="rm-status"
                    value={statusOverride}
                    onChange={(e) => setStatusOverride(e.target.value as MaterialStatus)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="Active">Active (Auto-evaluated)</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="rm-supplier" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Supplier Name</label>
                  <input
                    id="rm-supplier"
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Supplier company"
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rm-contact" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Supplier Contact</label>
                  <input
                    id="rm-contact"
                    type="text"
                    value={supplierContact}
                    onChange={(e) => setSupplierContact(e.target.value)}
                    placeholder="+880 1XXX-XXXXXX"
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

                <div>
                  <label htmlFor="rm-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Specification / Description</label>
                  <textarea
                    id="rm-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="rm-image-url" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Material Image (URL or Upload)</label>
                  <div className="mt-1 flex flex-wrap items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/80 bg-white/70 dark:border-slate-700 dark:bg-slate-800/70">
                      {imageUrl ? (
                        <img src={imageUrl} alt="Material preview" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                      ) : (
                        <Layers className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                    <input
                      id="rm-image-url"
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://... or /src/assets/images/..."
                      className="liquid-input w-full min-w-0 flex-1 px-3 py-2 text-xs sm:min-w-[200px]"
                    />
                    <label className="liquid-drop-glass px-3.5 py-2 text-xs font-semibold">
                      Upload File
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === 'string') setImageUrl(reader.result);
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-white/60 pt-4 dark:border-slate-700/70">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="liquid-drop-glass px-4 py-2 text-xs font-semibold"
                  >
                    {t(lang, 'cancel')}
                  </button>
                  <button
                    type="submit"
                    className="liquid-drop-primary px-4 py-2 text-xs font-semibold"
                  >
                    {t(lang, 'save')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Raw Material Category Modal */}
      {canEdit && catModalOpen && onAddCategory && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="rm-cat-modal-title">
          <div className="liquid-glass-modal liquid-modal-enter w-full max-w-md p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="rm-cat-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">Raw Material Categories</h3>
              <button type="button" onClick={() => setCatModalOpen(false)} aria-label="Close category modal" className="liquid-drop-icon p-1.5 text-slate-500 dark:text-slate-300">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="liquid-glass-subsurface mt-3 max-h-40 space-y-1 overflow-y-auto p-2.5 text-xs text-slate-700 dark:text-slate-200">
              {categories.map((c) => (
                <div key={c} className="px-1.5 py-0.5">{c}</div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newCategoryName.trim()) return;
                onAddCategory(newCategoryName.trim());
                setNewCategoryName('');
                setCatModalOpen(false);
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label htmlFor="rm-new-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-200">New Category Name *</label>
                <input
                  id="rm-new-cat"
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g., Pigments & Masterbatch"
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCatModalOpen(false)} className="liquid-drop-glass px-3.5 py-1.5 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="liquid-drop-primary px-3.5 py-1.5 text-xs font-semibold">
                  Add Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Raw Material"
        message={`Are you sure you want to permanently remove "${deleteTarget?.name}" (${deleteTarget?.code})?`}
        confirmLabel="Delete Material"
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

const StatusText: React.FC<{ status: MaterialStatus }> = ({ status }) => {
  if (status === 'Active') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" /> Active
      </span>
    );
  }
  if (status === 'Low Stock') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
        <AlertTriangle className="h-3.5 w-3.5" /> Low Stock
      </span>
    );
  }
  if (status === 'Out of Stock') {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-rose-400">
        <AlertTriangle className="h-3.5 w-3.5" /> Out of Stock
      </span>
    );
  }
  return <span className="font-medium text-slate-500 dark:text-slate-400">Inactive</span>;
};
