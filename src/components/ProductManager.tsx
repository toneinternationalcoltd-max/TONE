import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Edit2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Language, Product, ProductStatus, UserRole } from '../types/erp';
import {
  canPerformRoleAction,
  computeProductStatus,
  formatBDT,
  formatNumber,
  generateNextCode,
} from '../utils/erpCalculations';
import { t } from '../utils/i18n';
import { MAIN_WAREHOUSE_NAME } from '../data/seedData';
import { exportRowsToExcel, exportTableToPDF } from '../services/exportService';
import { ConfirmDialog } from './ConfirmDialog';

interface ProductManagerProps {
  products: Product[];
  categories: Record<string, string[]>;
  warehouses: string[];
  lang: Language;
  role: UserRole;
  onAdd: (product: Product) => void;
  onUpdate: (product: Product) => void;
  onDelete: (id: string) => void;
  onAddCategory: (category: string, subcategory: string) => void;
  onDeleteCategory?: (category: string, subcategory?: string) => void;
}

export const ProductManager: React.FC<ProductManagerProps> = ({
  products,
  categories,
  warehouses,
  lang,
  role,
  onAdd,
  onUpdate,
  onDelete,
  onAddCategory,
  onDeleteCategory,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [formError, setFormError] = useState('');

  // Category modal fields
  const [newCatName, setNewCatName] = useState('');
  const [newSubcatName, setNewSubcatName] = useState('');

  // Product form fields
  const categoryNames = Object.keys(categories);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(categoryNames[0] || 'PVC Wall Panels');
  const [subcategory, setSubcategory] = useState('');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('PCS');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');
  const [model, setModel] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [productionCost, setProductionCost] = useState('');
  const [minStock, setMinStock] = useState('100');
  const [openingStock, setOpeningStock] = useState('0');
  const [currentStock, setCurrentStock] = useState('0');
  const [warehouse, setWarehouse] = useState(warehouses[0] || MAIN_WAREHOUSE_NAME);
  const [statusOverride, setStatusOverride] = useState<ProductStatus>('Active');
  const [imageUrl, setImageUrl] = useState('');

  const canEdit = canPerformRoleAction(role, 'edit_inventory');
  const canDelete = canPerformRoleAction(role, 'delete_records');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const openCreateModal = () => {
    if (!canEdit) return;
    const defCat = categoryNames[0] || 'PVC Wall Panels';
    const defSub = (categories[defCat] && categories[defCat][0]) || '';
    setEditing(null);
    setFormError('');
    setCode(generateNextCode('PRD-', products.map((p) => p.code)));
    setName('');
    setCategory(defCat);
    setSubcategory(defSub);
    setDescription('');
    setUnit('PCS');
    setSize('');
    setColor('');
    setModel('');
    setSku('');
    setBarcode(String(8941200450000 + products.length + 11));
    setSellingPrice('');
    setProductionCost('');
    setMinStock('100');
    setOpeningStock('0');
    setCurrentStock('0');
    setWarehouse(warehouses[0] || MAIN_WAREHOUSE_NAME);
    setStatusOverride('Active');
    setImageUrl('/src/assets/images/pvc_wall_panel_1796462575893.jpg');
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    if (!canEdit) return;
    setEditing(p);
    setFormError('');
    setCode(p.code);
    setName(p.name);
    setCategory(p.category);
    setSubcategory(p.subcategory);
    setDescription(p.description);
    setUnit(p.unit);
    setSize(p.size);
    setColor(p.color);
    setModel(p.model);
    setSku(p.sku);
    setBarcode(p.barcode);
    setSellingPrice(String(p.sellingPrice));
    setProductionCost(String(p.productionCost));
    setMinStock(String(p.minStock));
    setOpeningStock(String(p.openingStock));
    setCurrentStock(String(p.currentStock));
    setWarehouse(p.warehouse);
    setStatusOverride(p.status);
    setImageUrl(p.imageUrl || '');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    const sellP = parseFloat(sellingPrice);
    const prodC = parseFloat(productionCost);
    const curS = parseFloat(currentStock);
    const minS = parseFloat(minStock) || 0;
    const openS = parseFloat(openingStock) || 0;

    if (!Number.isFinite(sellP) || sellP < 0) {
      setFormError('Selling price must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(prodC) || prodC < 0) {
      setFormError('Production cost must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(curS) || curS < 0) {
      setFormError('Current stock must be a valid non-negative number.');
      return;
    }

    const nextCode = code.trim() || (editing ? editing.code : generateNextCode('PRD-', products.map((p) => p.code)));
    const nextPid = editing ? editing.productId : generateNextCode('P-', products.map((p) => p.productId));

    const record: Product = {
      id: editing ? editing.id : `prd-${Date.now()}`,
      productId: nextPid,
      code: nextCode,
      name: name.trim(),
      category,
      subcategory: subcategory || 'Standard',
      description: description.trim(),
      imageUrl: imageUrl.trim() || undefined,
      unit: unit.trim() || 'PCS',
      size: size.trim(),
      color: color.trim(),
      model: model.trim(),
      sku: sku.trim() || `SKU-${nextCode}`,
      barcode: barcode.trim() || String(Date.now()).slice(-13),
      sellingPrice: sellP,
      productionCost: prodC,
      minStock: minS,
      openingStock: openS,
      currentStock: curS,
      warehouse,
      status: computeProductStatus(
        curS,
        minS,
        statusOverride === 'Discontinued' ? 'Discontinued' : undefined
      ),
      updatedAt: new Date().toISOString(),
    };

    if (editing) {
      onUpdate(record);
    } else {
      onAdd(record);
    }
    setModalOpen(false);
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim() || !newSubcatName.trim()) return;
    onAddCategory(newCatName.trim(), newSubcatName.trim());
    setNewCatName('');
    setNewSubcatName('');
    setCatModalOpen(false);
  };

  const subcategoriesForSelected = categories[category] || [];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="liquid-glass-card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full min-w-0 sm:min-w-[200px] sm:flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              aria-label="Search products"
              className="liquid-input w-full py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:text-slate-100"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter products by category"
            className="liquid-input px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Categories</option>
            {categoryNames.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <div className="liquid-glass-subsurface flex items-center gap-0.5 p-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`px-2.5 py-1 text-xs ${viewMode === 'table' ? 'liquid-drop-tab-active' : 'liquid-drop-tab'}`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Catalog card view"
              className={`px-2.5 py-1 text-xs ${viewMode === 'grid' ? 'liquid-drop-tab-active' : 'liquid-drop-tab'}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Categories
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                'Products',
                filtered.map((p) => ({
                  Code: p.code,
                  SKU: p.sku,
                  Barcode: p.barcode,
                  Name: p.name,
                  Category: p.category,
                  Subcategory: p.subcategory,
                  Unit: p.unit,
                  Stock: p.currentStock,
                  Production_Cost_BDT: p.productionCost,
                  Selling_Price_BDT: p.sellingPrice,
                  Warehouse: p.warehouse,
                  Status: p.status,
                })),
                'Product_Master.xlsx'
              )
            }
            className="liquid-drop-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            XLSX
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToPDF(
                'Finished Product Master Catalog',
                `Total SKUs: ${filtered.length}`,
                ['Code', 'SKU', 'Product Name', 'Category', 'Stock', 'Cost (BDT)', 'Price (BDT)', 'Status'],
                filtered.map((p) => [
                  p.code,
                  p.sku,
                  p.name,
                  `${p.category} / ${p.subcategory}`,
                  `${p.currentStock} ${p.unit}`,
                  p.productionCost,
                  p.sellingPrice,
                  p.status,
                ]),
                'Product_Master.pdf'
              )
            }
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
              {t(lang, 'addProduct')}
            </button>
          )}
        </div>
      </div>

      {/* Table or Grid View */}
      {viewMode === 'table' ? (
        <div className="liquid-table-wrap overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="liquid-thead text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Code / SKU</th>
                  <th className="px-4 py-3 font-semibold">Product</th>
                  <th className="px-4 py-3 font-semibold">Category / Subcategory</th>
                  <th className="px-4 py-3 font-semibold">Specs</th>
                  <th className="px-4 py-3 text-right font-semibold">Stock</th>
                  <th className="px-4 py-3 text-right font-semibold">Prod. Cost</th>
                  <th className="px-4 py-3 text-right font-semibold">Selling Price</th>
                  <th className="px-4 py-3 font-semibold">{t(lang, 'status')}</th>
                  {canEdit && <th className="px-4 py-3 text-right font-semibold">{t(lang, 'actions')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-900/10 dark:divide-slate-700/60">
                {filtered.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-white/60 dark:hover:bg-slate-800/45">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">{p.code}</div>
                      <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">{p.sku}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/80 bg-white/75 shadow-sm dark:border-slate-700 dark:bg-slate-800/70">
                          {p.imageUrl ? (
                            <img src={p.imageUrl} alt={p.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                          ) : (
                            <Box className="h-4 w-4 text-slate-400" />
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
                          <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">Barcode: {p.barcode}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {p.category} · <span className="text-slate-500 dark:text-slate-400">{p.subcategory}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {[p.size, p.color, p.model].filter(Boolean).join(' · ') || '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatNumber(p.currentStock, 0)} {p.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatBDT(p.productionCost)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatBDT(p.sellingPrice)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <ProductStatusText status={p.status} />
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            aria-label={`Edit ${p.name}`}
                            className="liquid-drop-icon p-1.5 text-slate-600 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-400"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              aria-label={`Delete ${p.name}`}
                              className="liquid-drop-icon p-1.5 text-slate-600 hover:text-rose-700 dark:text-slate-300 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {filtered.map((p) => (
            <div key={p.id} className="liquid-glass-card liquid-glass-card-hover flex flex-col overflow-hidden">
              <div className="aspect-[4/3] w-full bg-white/50 dark:bg-slate-800/60">
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt={p.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    <Box className="h-8 w-8" />
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {p.code} · {p.category} · {p.subcategory}
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{p.name}</h4>
                <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{p.description}</p>
                <div className="liquid-glass-subsurface mt-2.5 flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <BarcodeGraphic code={p.barcode} />
                  <span className="font-mono-num text-[11px] text-slate-600 dark:text-slate-300">{p.barcode}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/60 pt-3 text-xs dark:border-slate-700/70">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Selling Price</div>
                    <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">{formatBDT(p.sellingPrice)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500 dark:text-slate-400">In Stock</div>
                    <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">{p.currentStock} {p.unit}</div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/60 pt-2.5 text-xs dark:border-slate-700/70">
                  <ProductStatusText status={p.status} />
                  {canEdit && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        aria-label={`Edit ${p.name}`}
                        className="liquid-drop-icon p-1.5 text-slate-600 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-400"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={`Delete ${p.name}`}
                          className="liquid-drop-icon p-1.5 text-slate-600 hover:text-rose-700 dark:text-slate-300 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {canEdit && modalOpen && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="prd-modal-title">
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="prd-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editing ? `Edit Product (${editing.code})` : t(lang, 'addProduct')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close product modal"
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
                  <label htmlFor="prd-name" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Product Name *</label>
                  <input
                    id="prd-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., PVC Wall Panel - Walnut"
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="prd-code" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Product Code (Customizable)</label>
                  <input
                    id="prd-code"
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="PRD-0001"
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="prd-unit" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Unit</label>
                  <input
                    id="prd-unit"
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="prd-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Category</label>
                  <select
                    id="prd-cat"
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setCategory(nextCat);
                      setSubcategory((categories[nextCat] && categories[nextCat][0]) || '');
                    }}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {categoryNames.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="prd-subcat" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Subcategory</label>
                  <select
                    id="prd-subcat"
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {subcategoriesForSelected.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="prd-size" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Size / Dimensions</label>
                  <input
                    id="prd-size"
                    type="text"
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    placeholder="160mm x 2900mm x 12mm"
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="prd-color" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Color / Finish</label>
                  <input
                    id="prd-color"
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="Walnut / Charcoal"
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="prd-model" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Model</label>
                  <input
                    id="prd-model"
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="prd-sku" className="block text-xs font-medium text-slate-700 dark:text-slate-200">SKU</label>
                  <input
                    id="prd-sku"
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="prd-barcode" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Barcode</label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      id="prd-barcode"
                      type="text"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      className="liquid-input w-full px-3 py-2 font-mono-num text-xs"
                    />
                    <div className="shrink-0 rounded-xl border border-white/85 bg-white/85 px-2 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100">
                      <BarcodeGraphic code={barcode || '8941200000001'} />
                    </div>
                  </div>
                </div>
                <div>
                  <label htmlFor="prd-warehouse" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Warehouse</label>
                  <select
                    id="prd-warehouse"
                    value={warehouse}
                    onChange={(e) => setWarehouse(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    {warehouses.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="prd-cost" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Production Cost (BDT) *</label>
                  <input
                    id="prd-cost"
                    type="number"
                    step="0.01"
                    value={productionCost}
                    onChange={(e) => setProductionCost(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="prd-price" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Selling Price (BDT) *</label>
                  <input
                    id="prd-price"
                    type="number"
                    step="0.01"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="prd-open-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Opening Stock</label>
                  <input
                    id="prd-open-stock"
                    type="number"
                    step="0.01"
                    value={openingStock}
                    onChange={(e) => setOpeningStock(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="prd-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Current Stock *</label>
                  <input
                    id="prd-stock"
                    type="number"
                    step="0.01"
                    value={currentStock}
                    onChange={(e) => setCurrentStock(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="prd-min-stock" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Min Stock Level</label>
                  <input
                    id="prd-min-stock"
                    type="number"
                    step="0.01"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="liquid-input mt-1 w-full px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="prd-status" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Product Status</label>
                  <select
                    id="prd-status"
                    value={statusOverride}
                    onChange={(e) => setStatusOverride(e.target.value as ProductStatus)}
                    className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                  >
                    <option value="Active">Active (Auto-evaluated)</option>
                    <option value="Discontinued">Discontinued</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="prd-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Product Description</label>
                <textarea
                  id="prd-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="prd-image-url" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Product Image (URL or Upload)</label>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/80 bg-white/75 dark:border-slate-700 dark:bg-slate-800/75">
                    {imageUrl ? (
                      <img src={imageUrl} alt="Product preview" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    ) : (
                      <Box className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                  <input
                    id="prd-image-url"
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

      {/* Category & Subcategory Manager Modal */}
      {canEdit && catModalOpen && (
        <div className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="cat-modal-title">
          <div className="liquid-glass-modal liquid-modal-enter max-h-[90vh] w-full max-w-lg overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-white/60 pb-3 dark:border-slate-700/70">
              <h3 id="cat-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">Product Categories &amp; Subcategories</h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                aria-label="Close category modal"
                className="liquid-drop-icon p-1.5 text-slate-500 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="liquid-glass-subsurface mt-4 max-h-48 space-y-2 overflow-y-auto p-3 text-xs">
              {Object.entries(categories).map(([cat, subs]) => (
                <div key={cat} className="border-b border-white/60 pb-2 last:border-b-0 last:pb-0 dark:border-slate-700/70">
                  <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-100">
                    <span>{cat}</span>
                    {onDeleteCategory && (
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(cat)}
                        className="text-[11px] font-medium text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Remove Category
                      </button>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-slate-600 dark:text-slate-300">
                    {subs.map((sub) => (
                      <span key={sub} className="inline-flex items-center gap-1 rounded-lg border border-white/80 bg-white/80 px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                        {sub}
                        {onDeleteCategory && subs.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteCategory(cat, sub)}
                            aria-label={`Remove ${sub}`}
                            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleCreateCategory} className="mt-4 space-y-3 border-t border-white/60 pt-4 dark:border-slate-700/70">
              <div>
                <label htmlFor="new-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Category Name (Existing or New)</label>
                <input
                  id="new-cat"
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g., Acoustic Panels"
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="new-subcat" className="block text-xs font-medium text-slate-700 dark:text-slate-200">Subcategory Name</label>
                <input
                  id="new-subcat"
                  type="text"
                  required
                  value={newSubcatName}
                  onChange={(e) => setNewSubcatName(e.target.value)}
                  placeholder="e.g., PET Felt Slat"
                  className="liquid-input mt-1 w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="liquid-drop-glass px-3.5 py-1.5 text-xs font-semibold"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="liquid-drop-primary px-3.5 py-1.5 text-xs font-semibold"
                >
                  Add Category / Subcategory
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        message={`Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.code})?`}
        confirmLabel="Delete Product"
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

const ProductStatusText: React.FC<{ status: ProductStatus }> = ({ status }) => {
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
  return <span className="font-medium text-slate-500 dark:text-slate-400">Discontinued</span>;
};

const BarcodeGraphic: React.FC<{ code: string }> = ({ code }) => {
  const digits = (code || '8941200000001').split('');
  let x = 1;
  const rects: Array<{ x: number; w: number }> = [];
  digits.forEach((ch, idx) => {
    const val = (ch.charCodeAt(0) + idx) % 4;
    const w = val === 0 ? 1 : val === 1 ? 2 : val === 2 ? 1.5 : 2.5;
    rects.push({ x, w });
    x += w + 1.5;
  });
  return (
    <svg width={Math.max(48, Math.ceil(x))} height={18} viewBox={`0 0 ${Math.max(48, Math.ceil(x))} 18`} className="text-slate-900 dark:text-slate-100" aria-hidden="true">
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={1} width={r.w} height={16} fill="currentColor" />
      ))}
    </svg>
  );
};

